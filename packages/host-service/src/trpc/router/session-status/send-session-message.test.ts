import { expect, test } from "bun:test";
import { createDeliveryOnce, sendSessionMessage } from "./send-session-message";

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

test("one request id delivers once, also when asked again", async () => {
	const once = createDeliveryOnce(() => 0);
	let sends = 0;
	const deliver = async () => {
		sends += 1;
		return { status: "sent" } as const;
	};
	await once("r-1", deliver);
	await once("r-1", deliver);
	await once("r-2", deliver);
	expect(sends).toBe(2);
});

test("a failed delivery may be asked again", async () => {
	const once = createDeliveryOnce(() => 0);
	await expect(
		once("r-1", async () => {
			throw new Error("boom");
		}),
	).rejects.toThrow("boom");
	expect(await once("r-1", async () => ({ status: "sent" }))).toEqual({
		status: "sent",
	});
});
