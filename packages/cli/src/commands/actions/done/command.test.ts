import { describe, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const call = mock(async () => ({}));
withLocalHostService("org-1", { "sessionActions.complete": call as never });

describe("actions done", () => {
	test("calls the host for that action id", async () => {
		await command.run({
			ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
			args: { id: "a-1" } as never,
			options: { note: "Closed the task" } as never,
			signal: new AbortController().signal,
		});
		expect(call).toHaveBeenLastCalledWith({
			id: "a-1",
			notify: false,
			note: "Closed the task",
		});
	});
});
