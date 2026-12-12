import { beforeEach, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const answer = mock(
	async (input: { id: string; status: string } & Record<string, unknown>) => ({
		id: input.id,
		status: input.status,
	}),
);
withLocalHostService("org-1", { "voormanBoard.answer": answer as never });

const invoke = (
	args: Record<string, unknown>,
	options: Record<string, unknown>,
) =>
	command.run({
		ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
		args: args as never,
		options: { workspace: "ws-1", ...options } as never,
		signal: new AbortController().signal,
	});

beforeEach(() => answer.mockClear());

test("a refusal needs a reason; a done answer goes to the project of the workspace", async () => {
	await expect(
		invoke({ id: "request-1" }, { status: "refused" }),
	).rejects.toThrow("A refusal needs a reason");
	expect(answer).not.toHaveBeenCalled();
	await invoke({ id: "request-1" }, { status: "done", note: "Merged #531" });
	expect(answer.mock.calls[0]?.[0]).toEqual({
		where: { workspaceId: "ws-1" },
		id: "request-1",
		status: "done",
		answer: "Merged #531",
	});
});
