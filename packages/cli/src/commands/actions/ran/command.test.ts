import { describe, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const recordRun = mock(async () => ({ recorded: true }));
withLocalHostService("org-1", {
	"sessionActions.recordRun": recordRun as never,
});

describe("actions ran", () => {
	test("reports the exit code of the action's command", async () => {
		const result = (await command.run({
			ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
			args: { id: "a-1" } as never,
			options: { exit: 2 } as never,
			signal: new AbortController().signal,
		})) as { message?: string };
		expect(recordRun).toHaveBeenLastCalledWith({ id: "a-1", exitCode: 2 });
		expect(result.message).toContain("error 2");
	});
});
