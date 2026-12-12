import { describe, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const list = mock(async () => ({
	reports: [{ id: "r-1", key: "morning", title: "Morning", reply: null }],
}));
withLocalHostService("org-1", { "sessionReports.list": list as never });

describe("reports list", () => {
	test("asks for the undelivered answers of one project", async () => {
		const result = (await command.run({
			ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
			args: {} as never,
			options: { answered: true, project: "p-1" } as never,
			signal: new AbortController().signal,
		})) as { data?: unknown };
		expect(list).toHaveBeenLastCalledWith({ answered: true, projectId: "p-1" });
		expect(result.data).toEqual([
			{ id: "r-1", key: "morning", title: "Morning", reply: null },
		]);
	});
});
