import { expect, test } from "bun:test";
import { FIXTURE_ACCOUNT, FIXTURE_PROPOSALS } from "./fixture-proposals";
import { decisionCommandSchema, parseProposals } from "./proposal-schema";

const [first] = FIXTURE_PROPOSALS;

test("an invalid proposal and one of another account fall out and are counted", () => {
	const { proposals, dropped } = parseProposals(
		[
			first,
			{ ...first, revision: 0 },
			{ ...first, accountId: "someone-else" },
			{ ...first, taskUrl: "http://example.test/task" },
			{ ...first, question: [first?.question, first?.question] },
		],
		FIXTURE_ACCOUNT,
	);

	expect(proposals).toHaveLength(1);
	expect(dropped).toBe(4);
});

test("a source this person may not see loses its name and address", () => {
	const { proposals } = parseProposals(
		[
			{
				...first,
				evidence: [
					{
						kind: "internal",
						label: "Secret title",
						url: "https://example.test/secret",
						visible: false,
					},
				],
			},
		],
		FIXTURE_ACCOUNT,
	);

	expect(JSON.stringify(proposals)).not.toContain("ecret");
	expect(proposals[0]?.evidence).toHaveLength(1);
});

test("later takes exactly one condition and the other choices take none", () => {
	const valid = (extra: object) =>
		decisionCommandSchema.safeParse({
			commandId: "6f1f7a53-5e0f-4a52-9d1c-0a2f3f7f1b11",
			proposalId: "p",
			expectedRevision: 1,
			generation: 1,
			...extra,
		}).success;

	expect(valid({ decision: "later" })).toBe(false);
	expect(valid({ decision: "later", revisitAt: "2027-01-19" })).toBe(true);
	expect(valid({ decision: "later", revisitWhen: "after the pilot" })).toBe(
		true,
	);
	expect(
		valid({ decision: "later", revisitAt: "2027-01-19", revisitWhen: "x" }),
	).toBe(false);
	expect(valid({ decision: "plan", revisitAt: "2027-01-19" })).toBe(false);
	expect(valid({ decision: "decline" })).toBe(true);
});
