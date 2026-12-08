import { describe, expect, mock, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import command from "./command";

const cancel = mock(async () => ({ cancelled: true }));
withLocalHostService("org-1", { "sessionQuestions.cancel": cancel as never });

describe("questions cancel", () => {
	test("withdraws the questions with that id", async () => {
		const result = (await command.run({
			ctx: { config: { organizationId: "org-1" }, bearer: "bearer" } as never,
			args: { id: "q-1" } as never,
			options: {} as never,
			signal: new AbortController().signal,
		})) as { data?: unknown };
		expect(cancel).toHaveBeenLastCalledWith({ id: "q-1" });
		expect(result.data).toEqual({ id: "q-1", cancelled: true });
	});
});
