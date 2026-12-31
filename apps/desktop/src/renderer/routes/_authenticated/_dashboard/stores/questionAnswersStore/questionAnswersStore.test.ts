import { afterEach, describe, expect, test } from "bun:test";
import {
	type AnswerSendResult,
	reachesSession,
	useQuestionAnswersStore,
} from "./questionAnswersStore";

const entry = {
	setId: "s1",
	workspaceId: "w1",
	headers: ["Limit"],
	answers: ["50"],
};
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => useQuestionAnswersStore.getState().dismiss("s1"));

describe("question answers store", () => {
	test("sends after the undo window and marks the answers sent", async () => {
		let calls = 0;
		const send = async (): Promise<AnswerSendResult> => {
			calls++;
			return { status: "sent" };
		};
		useQuestionAnswersStore.getState().queue(entry, send, 0);
		expect(useQuestionAnswersStore.getState().bySetId.s1?.status).toBe(
			"pending",
		);
		await flush();
		await flush();
		expect(calls).toBe(1);
		expect(useQuestionAnswersStore.getState().bySetId.s1?.status).toBe("sent");
	});

	test("undo within the window sends nothing", async () => {
		let calls = 0;
		useQuestionAnswersStore.getState().queue(
			entry,
			async () => {
				calls++;
				return { status: "sent" };
			},
			0,
		);
		useQuestionAnswersStore.getState().undo("s1");
		await flush();
		expect(calls).toBe(0);
		expect(useQuestionAnswersStore.getState().bySetId.s1).toBeUndefined();
	});

	test.each([
		"session-gone",
		"session-only",
	] as const)("keeps the answers of a session that did not get them: %s", async (status) => {
		useQuestionAnswersStore
			.getState()
			.queue(entry, async () => ({ status, message: "No agent" }), 0);
		await flush();
		await flush();
		const queued = useQuestionAnswersStore.getState().bySetId.s1;
		expect(queued?.status).toBe(status);
		expect(queued?.answers).toEqual(["50"]);
	});
});

test("answers that went to the foreman do not make the stopped session go on", () => {
	expect(reachesSession({ ...entry, status: "sent" })).toBe(true);
	expect(reachesSession({ ...entry, status: "pending" })).toBe(true);
	expect(reachesSession({ ...entry, status: "sent", to: "voorman" })).toBe(
		false,
	);
	expect(
		reachesSession({ ...entry, status: "session-gone", message: "" }),
	).toBe(false);
});
