import type { ProposalService } from "./proposal-service";

export const RETRY_MS = 30_000;

export interface ChoiceSender {
	/** Offers the waiting choices at this time, or earlier when that was planned. */
	wake(at: number): void;
	stop(): void;
}

interface ChoiceSenderOptions {
	open: () => Promise<Pick<
		ProposalService,
		"retryPending" | "nextAttemptAt"
	> | null>;
	onSent: () => void;
	now?: () => number;
	/** Returns how to cancel. */
	schedule?: (run: () => Promise<void>, delayMs: number) => () => void;
}

function scheduleTimer(run: () => Promise<void>, delayMs: number): () => void {
	const timer = setTimeout(() => void run(), delayMs);
	timer.unref();
	return () => clearTimeout(timer);
}

/** Sends waiting choices from the host: no window has to be open, and a restart picks them up. */
export function startChoiceSender({
	open,
	onSent,
	now = Date.now,
	schedule = scheduleTimer,
}: ChoiceSenderOptions): ChoiceSender {
	let planned: { at: number; cancel: () => void } | null = null;
	let stopped = false;

	const wake = (at: number) => {
		if (stopped || (planned && planned.at <= at)) return;
		planned?.cancel();
		planned = { at, cancel: schedule(run, Math.max(0, at - now())) };
	};

	const run = async () => {
		planned = null;
		try {
			const service = await open();
			if (!service || stopped) return;
			const results = await service.retryPending();
			if (results.length > 0) onSent();
			const next = await service.nextAttemptAt(RETRY_MS);
			if (next !== null) wake(next);
		} catch (error) {
			console.warn("[proposals] waiting choices were not sent", error);
			wake(now() + RETRY_MS);
		}
	};

	wake(now());
	return {
		wake,
		stop: () => {
			stopped = true;
			planned?.cancel();
			planned = null;
		},
	};
}
