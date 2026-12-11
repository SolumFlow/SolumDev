export type FrontmatterValue = string | number | (string | number)[] | null;

export interface ParsedPlanFile {
	/** Flat keys of the `---` block; nested keys are skipped. */
	fields: Record<string, FrontmatterValue>;
	/** The first `# ` heading after the block, used when there is no title. */
	heading: string | null;
	hasFrontmatter: boolean;
}

function unquote(raw: string): string {
	const value = raw.trim();
	if (value.length >= 2) {
		const first = value[0];
		const last = value[value.length - 1];
		if ((first === '"' || first === "'") && first === last) {
			const inner = value.slice(1, -1);
			return first === '"'
				? inner.replace(/\\"/g, '"')
				: inner.replace(/''/g, "'");
		}
	}
	return value;
}

function scalar(raw: string): string | number | null {
	const value = raw.trim();
	if (value === "" || value === "null" || value === "~") return null;
	if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
	return unquote(value);
}

function splitList(inner: string): string[] {
	const items: string[] = [];
	let current = "";
	let quote: string | null = null;
	for (const char of inner) {
		if (quote) {
			if (char === quote) quote = null;
			current += char;
		} else if (char === '"' || char === "'") {
			quote = char;
			current += char;
		} else if (char === ",") {
			items.push(current);
			current = "";
		} else {
			current += char;
		}
	}
	if (current.trim()) items.push(current);
	return items;
}

function parseValue(raw: string): FrontmatterValue {
	const value = raw.trim();
	if (value.startsWith("[") && value.endsWith("]")) {
		return splitList(value.slice(1, -1))
			.map(scalar)
			.filter((item): item is string | number => item !== null);
	}
	return scalar(value);
}

/**
 * Reads the frontmatter of a plan or phase file: plain `key: value` lines,
 * quoted strings, numbers and `[a, b]` lists. Anything else is left out, so
 * an odd line never hides the rest of the plan.
 */
export function parsePlanFrontmatter(content: string): ParsedPlanFile {
	const lines = content.replace(/^﻿/, "").split(/\r?\n/);
	const fields: Record<string, FrontmatterValue> = {};
	let bodyStart = 0;
	let hasFrontmatter = false;
	if (lines[0]?.trim() === "---") {
		const end = lines.findIndex(
			(line, index) => index > 0 && line.trim() === "---",
		);
		if (end > 0) {
			hasFrontmatter = true;
			bodyStart = end + 1;
			for (const line of lines.slice(1, end)) {
				const match = /^([A-Za-z_][\w-]*):(.*)$/.exec(line);
				if (!match?.[1]) continue;
				fields[match[1]] = parseValue(match[2] ?? "");
			}
		}
	}
	const headingLine = lines
		.slice(bodyStart)
		.find((line) => /^#\s+\S/.test(line));
	return {
		fields,
		heading: headingLine ? headingLine.replace(/^#\s+/, "").trim() : null,
		hasFrontmatter,
	};
}
