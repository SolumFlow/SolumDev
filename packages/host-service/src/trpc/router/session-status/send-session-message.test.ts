import { expect, test } from "bun:test";
import { sendSessionMessage } from "./send-session-message";

test("sends nothing when no agent runs in the terminal", async () => {
	let sent = false;
	const result = await sendSessionMessage({
		agentRunning: false,
		send: async () => {
			sent = true;
			return { success: true };
		},
	});
	expect(result.status).toBe("session-gone");
	expect(sent).toBe(false);
});

test("reports a session that ended while sending as gone", async () => {
	const result = await sendSessionMessage({
		agentRunning: true,
		send: async () => ({ kind: "SESSION_EXITED", error: "Terminal exited" }),
	});
	expect(result).toEqual({
		status: "session-gone",
		message: "Terminal exited",
	});
});

test("sends the message to a running agent", async () => {
	const result = await sendSessionMessage({
		agentRunning: true,
		send: async () => ({ success: true }),
	});
	expect(result).toEqual({ status: "sent" });
});

test("throws on any other failure", async () => {
	await expect(
		sendSessionMessage({
			agentRunning: true,
			send: async () => ({
				kind: "TERMINAL_START_FAILED",
				error: "spawn failed",
			}),
		}),
	).rejects.toThrow("spawn failed");
});
