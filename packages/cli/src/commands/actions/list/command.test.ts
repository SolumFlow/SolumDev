import { describe, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const list = mock(async () => ({
	actions: [{ id: "a-1", status: "done", title: "Publish", note: "ok" }],
}));
withLocalHostService("org-1", { "sessionActions.list": list as never });

describe("actions list", () => {
	test("asks for the undelivered replies of one plan", async () => {
		const result = (await command.run({
			ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
			args: {} as never,
			options: { answered: true, plan: "release" } as never,
			signal: new AbortController().signal,
		})) as { data?: unknown };
		expect(list).toHaveBeenLastCalledWith({ answered: true, plan: "release" });
		expect(result.data).toEqual([
			{ id: "a-1", status: "done", title: "Publish", note: "ok" },
		]);
	});
});
