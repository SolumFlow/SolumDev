import { createInterface } from "node:readline/promises";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import { plannerPaths } from "../config/planner-config";
import { acceptTrust, proposeTrust, type TrustRefusal } from "./trust-producer";
import { PRODUCER_COMMANDS, trustFilePath } from "./trusted-producers";

const REFUSALS: Record<TrustRefusal, string> = {
	"unknown-project": `This build knows no planning script for that project. Known: ${Object.keys(PRODUCER_COMMANDS).join(", ")}.`,
	"unknown-commit": "Git does not know that commit in this repository.",
	"script-at-repository-root":
		"The script stands at the top of the repository. Trusting its folder would trust everything.",
	"not-in-commit": "That commit does not hold the script's folder.",
	"not-only-plain-files":
		"The folder holds a link or a submodule. The planner runs plain files only.",
	"too-large": "The folder is too large to be a set of scripts.",
	"script-not-in-folder": "The script is not in its folder at that commit.",
	"import-outside-folder":
		"The script, or a module it imports, loads code from outside the folder.",
	"already-trusted": "You already trust exactly this folder. Nothing changed.",
};

const [projectId, ...rest] = process.argv.slice(2);
const option = (name: string) => {
	const at = rest.indexOf(name);
	return at >= 0 ? rest[at + 1] : undefined;
};

if (!projectId || projectId.startsWith("-")) {
	console.log(
		"Usage: bun run planner:trust <project> [--repo <path>] [--commit <ref>]\n" +
			"Shows the version of a project's planning script and trusts it after you type yes.",
	);
	process.exit(2);
}

const paths = plannerPaths(resolveAppHomeDir(), process.env);
const proposal = await proposeTrust({
	plannerDir: paths.dir,
	repoPath: option("--repo") ?? process.cwd(),
	projectId,
	commands: PRODUCER_COMMANDS,
	ref: option("--commit"),
});
if ("refused" in proposal) {
	console.log(REFUSALS[proposal.refused]);
	process.exit(proposal.refused === "already-trusted" ? 0 : 1);
}

const kilobytes = Math.ceil(
	proposal.files.reduce((sum, file) => sum + file.size, 0) / 1024,
);
console.log(`Project   ${proposal.projectId}`);
console.log(`Script    ${proposal.path} ${proposal.args.join(" ")}`);
console.log(
	`Commit    ${proposal.commit}\n          ${proposal.committedAt}  ${proposal.subject}`,
);
console.log(
	`Folder    ${proposal.dir} (${proposal.files.length} files, ${kilobytes} kB)`,
);
console.log(`Content   ${proposal.tree}`);
console.log("");
if (proposal.current && proposal.changed) {
	console.log(
		`Changed since the version you trusted on ${proposal.current.trustedAt}:`,
	);
	for (const line of proposal.changed) console.log(`  ${line}`);
} else {
	console.log(
		proposal.current
			? "You trusted another version before; git cannot compare the two."
			: "This project has no trusted version yet. The files:",
	);
	for (const file of proposal.files) console.log(`  ${file.path}`);
}
console.log("");
console.log(
	"The planner will run this folder, exactly as it is at this commit, under your account.\n" +
		"The scripts in it start git and the other programs they name, with your logins.\n" +
		"A later commit does not run until you trust it here again.",
);
const prompt = createInterface({
	input: process.stdin,
	output: process.stdout,
});
const answer = await prompt.question("Trust this version? Type yes: ");
prompt.close();
if (answer.trim().toLowerCase() !== "yes") {
	console.log("Nothing written.");
	process.exit(1);
}
await acceptTrust(paths.dir, proposal, new Date());
console.log(`Written to ${trustFilePath(paths.dir)}.`);
