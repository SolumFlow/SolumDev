import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { dirname, join, posix } from "node:path";
import { runGit } from "../../trpc/router/plan-progress/run-git";

export const MAX_FOLDER_FILES = 500;
export const MAX_FOLDER_BYTES = 20 * 1024 * 1024;

export interface FolderFile {
	/** Relative to the folder. */
	path: string;
	blob: string;
	executable: boolean;
	size: number;
}

export interface PinnedFolder {
	/** The folder, relative to the repository. */
	dir: string;
	/** The script, relative to the folder. */
	script: string;
	tree: string;
	files: FolderFile[];
}

export type FolderRefusal =
	| "script-at-repository-root"
	| "not-in-commit"
	| "not-only-plain-files"
	| "too-large"
	| "script-not-in-folder"
	| "import-outside-folder";

const HASH = /^[0-9a-f]{40,64}$/;

/**
 * The folder of a script at one commit, as git names its content. The tree hash covers
 * every file in the folder, so the same hash is the same code.
 */
export async function readPinnedFolder(
	repoPath: string,
	commit: string,
	scriptPath: string,
): Promise<PinnedFolder | { refused: FolderRefusal }> {
	const dir = posix.dirname(scriptPath);
	if (dir === "." || dir.startsWith("..") || dir.startsWith("/")) {
		return { refused: "script-at-repository-root" };
	}
	let tree: string;
	let listing: string;
	try {
		tree = (
			await runGit(repoPath, ["rev-parse", "--verify", `${commit}:${dir}`])
		)
			.toString("utf8")
			.trim();
		if (!HASH.test(tree)) return { refused: "not-in-commit" };
		listing = (
			await runGit(repoPath, ["ls-tree", "-r", "-l", "-z", tree])
		).toString("utf8");
	} catch {
		return { refused: "not-in-commit" };
	}
	const files: FolderFile[] = [];
	let bytes = 0;
	for (const entry of listing.split("\0")) {
		if (!entry) continue;
		const tab = entry.indexOf("\t");
		const [mode, type, blob, size] = entry.slice(0, tab).split(/\s+/);
		const path = entry.slice(tab + 1);
		if (type !== "blob" || (mode !== "100644" && mode !== "100755") || !blob) {
			return { refused: "not-only-plain-files" };
		}
		bytes += Number(size);
		files.push({
			path,
			blob,
			executable: mode === "100755",
			size: Number(size),
		});
	}
	if (files.length > MAX_FOLDER_FILES || bytes > MAX_FOLDER_BYTES) {
		return { refused: "too-large" };
	}
	const script = posix.relative(dir, scriptPath);
	if (!files.some((file) => file.path === script)) {
		return { refused: "script-not-in-folder" };
	}
	return { dir, script, tree, files };
}

/** The content of each file, read from git in one process. */
export async function readFolderContent(
	repoPath: string,
	folder: PinnedFolder,
): Promise<Map<string, Buffer>> {
	const out = await runGit(
		repoPath,
		["cat-file", "--batch"],
		folder.files.map((file) => `${file.blob}\n`).join(""),
	);
	const content = new Map<string, Buffer>();
	let at = 0;
	for (const file of folder.files) {
		const end = out.indexOf(0x0a, at);
		const [blob, type, size] = out
			.subarray(at, end)
			.toString("utf8")
			.split(" ");
		if (blob !== file.blob || type !== "blob") {
			throw new Error(`git did not return ${file.path} as a blob`);
		}
		const start = end + 1;
		const stop = start + Number(size);
		content.set(file.path, out.subarray(start, stop));
		at = stop + 1;
	}
	return content;
}

const IMPORT_PATTERNS = [
	/\bimport\s+(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g,
	/\bexport\s+[\s\S]*?\s+from\s+["']([^"']+)["']/g,
	/\bimport\s*\(\s*([^)]*)\)/g,
	/\brequire\s*\(\s*([^)]*)\)/g,
];
const MODULE = /\.(mjs|cjs|js)$/;

/**
 * True when the script and every module it imports load `node:` modules and files of the
 * folder only. What those files start as other programs is not checked: the owner of the
 * machine trusts the folder as a whole.
 */
export function importsStayInFolder(
	content: ReadonlyMap<string, Buffer>,
	script: string,
): boolean {
	const seen = new Set<string>();
	const queue = [script];
	while (queue.length > 0) {
		const file = queue.pop() as string;
		if (seen.has(file)) continue;
		seen.add(file);
		const source = content.get(file)?.toString("utf8");
		if (source === undefined) return false;
		for (const pattern of IMPORT_PATTERNS) {
			for (const match of source.matchAll(pattern)) {
				const specifier = (match[1] ?? "").trim();
				const literal = /^["']([^"']+)["']$/.exec(specifier)?.[1] ?? specifier;
				if (literal.startsWith("node:")) continue;
				if (!literal.startsWith("./") && !literal.startsWith("../")) {
					return false;
				}
				const target = posix.normalize(
					posix.join(posix.dirname(file), literal),
				);
				if (target.startsWith("..") || !content.has(target)) return false;
				if (MODULE.test(target)) queue.push(target);
			}
		}
	}
	return true;
}

/**
 * Writes the folder into a new directory only this user can read, at the path it has in the
 * repository, and returns the directory and the script in it. The caller removes it.
 */
export async function placePinnedFolder(
	parent: string,
	folder: PinnedFolder,
	content: ReadonlyMap<string, Buffer>,
): Promise<{ root: string; script: string }> {
	await mkdir(parent, { recursive: true, mode: 0o700 });
	await chmod(parent, 0o700);
	const root = await mkdtemp(join(parent, `${folder.tree.slice(0, 12)}-`));
	try {
		for (const file of folder.files) {
			const target = join(root, folder.dir, file.path);
			await mkdir(dirname(target), { recursive: true, mode: 0o700 });
			await writeFile(target, content.get(file.path) ?? Buffer.alloc(0), {
				mode: file.executable ? 0o700 : 0o600,
			});
		}
	} catch (error) {
		await rm(root, { recursive: true, force: true });
		throw error;
	}
	return { root, script: join(root, folder.dir, folder.script) };
}

/** The directory where `branch` is checked out, or null when no worktree holds it. */
export async function checkoutOfBranch(
	repoPath: string,
	branch: string,
): Promise<string | null> {
	let listing: string;
	try {
		listing = (
			await runGit(repoPath, ["worktree", "list", "--porcelain"])
		).toString("utf8");
	} catch {
		return null;
	}
	for (const block of listing.split("\n\n")) {
		const lines = block.split("\n");
		if (lines.includes(`branch refs/heads/${branch}`)) {
			const path = lines.find((line) => line.startsWith("worktree "));
			if (path) return path.slice("worktree ".length);
		}
	}
	return null;
}
