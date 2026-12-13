const SECRET_PATTERNS: RegExp[] = [
	/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
	/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
	/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}\b/g,
	/\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g,
	/\bAKIA[0-9A-Z]{16}\b/g,
	/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
	/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
	/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:@/]+:[^\s@/]+@/g,
	/\b(?:password|passwd|secret|token|api[_-]?key|authorization)\s*[:=]\s*["']?[^\s"',;]{6,}/gi,
	/\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/g,
];

export const REDACTED = "[redacted]";

/** Removes what looks like a token, key or password before text from a project is kept. */
export function redactSecrets(text: string): string {
	let out = text;
	for (const pattern of SECRET_PATTERNS) out = out.replace(pattern, REDACTED);
	return out;
}
