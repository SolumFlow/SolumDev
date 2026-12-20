import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { relativePathSchema } from "../planner/contract/planning-snapshot-schema";
import { readAccountFile, updateAccountFile } from "../proposals/account-files";
import { safeIdSchema } from "../proposals/proposal-schema";

const bindingSchema = z
	.object({
		accountId: safeIdSchema,
		projectId: safeIdSchema,
		repositoryId: safeIdSchema,
		repositoryPath: z.string().refine(isAbsolute, "Not an absolute path"),
		allowedPaths: z.array(relativePathSchema).min(1).max(200),
		checks: z.array(z.string().min(1).max(200)).max(50),
		/** False while another route still does the work of this customer. */
		handedOver: z.boolean(),
	})
	.strict();

const bindingsSchema = z.object({ bindings: z.array(bindingSchema) }).strict();
const confirmedSchema = z.object({ hash: z.string() });

export type RepositoryBinding = z.infer<typeof bindingSchema>;

export type RepositoryBindings =
	| { kind: "ok"; bindings: RepositoryBinding[] }
	| { kind: "missing" | "invalid" }
	/** The file changed since the user last looked at it. */
	| { kind: "unconfirmed"; hash: string };

const bindingsPath = (dir: string) => join(dir, "repository-bindings.json");
const confirmedPath = (dir: string) =>
	join(dir, "confirmed-repository-bindings.json");

/** Which customer project belongs to which repository: the user's file, never the order's word. */
export async function readRepositoryBindings(
	dir: string,
): Promise<RepositoryBindings> {
	let raw: string;
	try {
		raw = await readFile(bindingsPath(dir), "utf8");
	} catch (error) {
		return {
			kind:
				(error as NodeJS.ErrnoException).code === "ENOENT"
					? "missing"
					: "invalid",
		};
	}
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		return { kind: "invalid" };
	}
	const parsed = bindingsSchema.safeParse(json);
	if (!parsed.success) return { kind: "invalid" };
	const hash = createHash("sha256").update(raw).digest("hex");
	const confirmed = await readAccountFile(confirmedPath(dir), confirmedSchema);
	return confirmed.kind === "ok" && confirmed.value.hash === hash
		? { kind: "ok", bindings: parsed.data.bindings }
		: { kind: "unconfirmed", hash };
}

/** `hash` is of the content the user saw, so a change in between stays unconfirmed. */
export function confirmRepositoryBindings(
	dir: string,
	hash: string,
): Promise<void> {
	return updateAccountFile(
		confirmedPath(dir),
		confirmedSchema,
		{ hash },
		() => ({ value: { hash }, result: undefined }),
	);
}
