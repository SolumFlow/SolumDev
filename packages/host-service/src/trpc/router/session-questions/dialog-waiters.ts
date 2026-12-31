/** Time between two polls of one hook; a hook that stays away longer is gone. */
const DEFAULT_GRACE_MS = 3000;

interface WaitOptions {
	timeoutMs: number;
	signal?: AbortSignal;
	/** The window began or stopped to have a hook that can answer it. */
	onAttendedChanged?: () => void;
}

interface Offer {
	answers: string[];
	settle: (taken: boolean) => void;
}

/**
 * The hooks that hold a question window of Claude open to an answer from the
 * app. An answer counts as delivered only when such a hook took it.
 */
export class DialogWaiters {
	private readonly waiting = new Map<
		string,
		Set<(answers: string[] | null) => void>
	>();
	private readonly grace = new Map<string, ReturnType<typeof setTimeout>>();
	private readonly offers = new Map<string, Offer>();

	constructor(private readonly graceMs = DEFAULT_GRACE_MS) {}

	isAttended(setId: string): boolean {
		return this.waiting.has(setId) || this.grace.has(setId);
	}

	/** The answers for this window, or null when the caller must ask again. */
	wait(setId: string, options: WaitOptions): Promise<string[] | null> {
		if (options.signal?.aborted) return Promise.resolve(null);
		const wasAttended = this.isAttended(setId);
		this.endGrace(setId);
		return new Promise((resolve) => {
			const finish = (answers: string[] | null) => {
				const hooks = this.waiting.get(setId);
				if (!hooks?.delete(finish)) return;
				clearTimeout(timer);
				options.signal?.removeEventListener("abort", onAbort);
				if (hooks.size === 0) {
					this.waiting.delete(setId);
					this.startGrace(setId, options.onAttendedChanged);
				}
				resolve(answers);
			};
			const onAbort = () => finish(null);
			const timer = setTimeout(onAbort, options.timeoutMs);
			options.signal?.addEventListener("abort", onAbort, { once: true });
			const hooks = this.waiting.get(setId) ?? new Set();
			hooks.add(finish);
			this.waiting.set(setId, hooks);
			if (!wasAttended) options.onAttendedChanged?.();
			const offer = this.offers.get(setId);
			if (offer) {
				finish(offer.answers);
				offer.settle(true);
			}
		});
	}

	/** True when a hook took the answers; it waits for one that is between two polls. */
	deliver(setId: string, answers: string[]): Promise<boolean> {
		const [first] = this.waiting.get(setId) ?? [];
		if (first) {
			first(answers);
			return Promise.resolve(true);
		}
		if (!this.grace.has(setId)) return Promise.resolve(false);
		return new Promise((resolve) => {
			this.offers.set(setId, {
				answers,
				settle: (taken) => {
					this.offers.delete(setId);
					resolve(taken);
				},
			});
		});
	}

	/** Lets the hooks of a closed window go at once. */
	release(setId: string): void {
		for (const finish of [...(this.waiting.get(setId) ?? [])]) finish(null);
		this.endGrace(setId);
	}

	dispose(): void {
		for (const setId of [...this.waiting.keys(), ...this.grace.keys()]) {
			this.release(setId);
			this.offers.get(setId)?.settle(false);
		}
	}

	private startGrace(setId: string, onGone?: () => void): void {
		const timer = setTimeout(() => {
			this.grace.delete(setId);
			this.offers.get(setId)?.settle(false);
			onGone?.();
		}, this.graceMs);
		timer.unref?.();
		this.grace.set(setId, timer);
	}

	private endGrace(setId: string): void {
		clearTimeout(this.grace.get(setId));
		this.grace.delete(setId);
	}
}
