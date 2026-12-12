import { beforeEach, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const link = mock(async (_input: unknown) => ({ linked: true }));
withLocalHostService("org-1", {
	"sessionProgress.linkPullRequest": link as never,
});

async function invoke(options: Record<string, unknown>) {
	return command.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: {} as never,
		options: options as never,
		signal: new AbortController().signal,
	});
}

beforeEach(() => link.mockClear());

test("links one PR to every phase it serves", async () => {
	await invoke({
		workspace: "ws-1",
		plan: "plate",
		phases: "4, 8",
		pr: 522,
		repo: "SolumFlow/platform",
	});
	expect(link.mock.calls[0]?.[0]).toEqual({
		workspaceId: "ws-1",
		plan: "plate",
		phases: [4, 8],
		number: 522,
		repo: "SolumFlow/platform",
	});
});

test("refuses phases that are not numbers", async () => {
	await expect(
		invoke({ workspace: "ws-1", plan: "plate", phases: "four", pr: 522 }),
	).rejects.toThrow("Not a list of phases");
	expect(link).not.toHaveBeenCalled();
});
