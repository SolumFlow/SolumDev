import { spawn } from "node:child_process";

export const DEFAULT_SECRET_VAULT = "Solumdev";
const OP_TIMEOUT_MS = 60_000;

export interface SecretTarget {
	vault: string;
	item: string;
	field: string;
}

export type OpRunner = (
	args: string[],
	stdin: string | null,
) => Promise<OpResult>;

export interface OpResult {
	exitCode: number;
	stderr: string;
}

export function secretReference({ vault, item, field }: SecretTarget): string {
	return `op://${vault}/${item}/${field}`;
}

/**
 * The item as a JSON template, so the value goes over stdin and never into argv.
 * `op` reads it with `--template /dev/stdin`: its `-` form ignores stdin unless
 * it is a pipe, and Node gives a child a socket.
 */
export function secretItemTemplate(
	target: SecretTarget,
	value: string,
): string {
	return JSON.stringify({
		title: target.item,
		category: "API_CREDENTIAL",
		fields: [
			{
				id: target.field,
				type: "CONCEALED",
				label: target.field,
				value,
			},
		],
	});
}

export function createOpRunner(
	binary: string,
	env: NodeJS.ProcessEnv | Record<string, string>,
	timeoutMs = OP_TIMEOUT_MS,
): OpRunner {
	return (args, stdin) =>
		new Promise((resolve, reject) => {
			const child = spawn(binary, args, {
				env,
				stdio: ["pipe", "ignore", "pipe"],
			});
			let stderr = "";
			const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
			child.stderr.on("data", (chunk: Buffer) => {
				stderr += chunk.toString("utf8");
			});
			child.on("error", (error) => {
				clearTimeout(timer);
				reject(error);
			});
			child.on("close", (code) => {
				clearTimeout(timer);
				resolve({ exitCode: code ?? 1, stderr: stderr.trim() });
			});
			child.stdin.end(stdin ?? "");
		});
}

/**
 * Saves the value as a new 1Password item and returns only its `op://`
 * reference. Refuses when the item exists, so the reference stays unique.
 */
export async function storeSecretIn1Password(
	target: SecretTarget,
	value: string,
	runOp: OpRunner,
): Promise<string> {
	const existing = await runOp(
		["item", "get", target.item, "--vault", target.vault, "--format", "json"],
		null,
	);
	if (existing.exitCode === 0) {
		throw new Error(
			`An item named "${target.item}" already exists in the vault "${target.vault}"`,
		);
	}
	const created = await runOp(
		[
			"item",
			"create",
			"--vault",
			target.vault,
			"--format",
			"json",
			"--template",
			"/dev/stdin",
		],
		secretItemTemplate(target, value),
	);
	if (created.exitCode !== 0) {
		throw new Error(
			created.stderr.split(value).join("[hidden]") ||
				`1Password stopped with code ${created.exitCode}`,
		);
	}
	return secretReference(target);
}
