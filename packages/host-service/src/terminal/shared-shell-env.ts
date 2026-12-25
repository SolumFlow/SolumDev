type ShellEnv = Record<string, string>;

const MAX_AGE_MS = 5 * 60_000;
const RETRY_DELAY_MS = 10_000;

/**
 * One login-shell environment for every caller. Reading it starts a full login
 * shell, so callers share one read, and an aged value is returned at once while
 * a single read replaces it.
 */
export class SharedShellEnv {
	private value: ShellEnv | null = null;
	private readAt = 0;
	private pending: Promise<ShellEnv> | null = null;
	private failure: { error: unknown; at: number } | null = null;

	constructor(
		private readonly read: () => Promise<ShellEnv>,
		private readonly now: () => number = Date.now,
	) {}

	async get(): Promise<ShellEnv> {
		if (this.value) {
			if (this.now() - this.readAt >= MAX_AGE_MS && !this.mustWait()) {
				this.refresh().catch((error) => {
					console.warn(
						"[shared-shell-env] shell environment not refreshed; the previous one stays in use",
						error,
					);
				});
			}
			return { ...this.value };
		}
		if (!this.pending && this.failure && this.mustWait()) {
			throw this.failure.error;
		}
		return { ...(await this.refresh()) };
	}

	clear(): void {
		this.value = null;
		this.pending = null;
		this.failure = null;
	}

	private mustWait(): boolean {
		return (
			this.failure !== null && this.now() - this.failure.at < RETRY_DELAY_MS
		);
	}

	private refresh(): Promise<ShellEnv> {
		if (this.pending) return this.pending;
		const pending = this.read().then(
			(env) => {
				if (this.pending === pending) {
					this.value = env;
					this.readAt = this.now();
					this.failure = null;
					this.pending = null;
				}
				return env;
			},
			(error) => {
				if (this.pending === pending) {
					this.failure = { error, at: this.now() };
					this.pending = null;
				}
				throw error;
			},
		);
		this.pending = pending;
		return pending;
	}
}
