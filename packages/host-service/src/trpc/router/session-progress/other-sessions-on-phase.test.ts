import { describe, expect, test } from "bun:test";
import {
	otherSessionsOnPhase,
	type ReportOfWorkspace,
} from "./other-sessions-on-phase";
import type { TerminalProgress } from "./terminal-progress-file";

const agent = { agentId: "claude", launchId: "1-1", startedAt: 1 };

function report(
	terminalId: string,
	fields: Partial<TerminalProgress> = {},
	liveAgent: ReportOfWorkspace["liveAgent"] | null = agent,
): ReportOfWorkspace {
	return {
		workspaceName: `ws-${terminalId}`,
		liveAgent: liveAgent ?? undefined,
		progress: {
			version: 1,
			terminalId,
			workspaceId: `ws-${terminalId}`,
			agent,
			plan: "Plate als centraal editorsysteem",
			phase: { current: 5, total: 21 },
			state: "working",
			ref: null,
			step: "Uploader bouwen",
			needs: null,
			role: null,
			earlier: [],
			updatedAt: "2026-12-13T17:50:00Z",
			...fields,
		},
	};
}

const own = {
	terminalId: "t-new",
	plan: "plate als centraal editorsysteem ",
	phase: 5,
};

describe("otherSessionsOnPhase", () => {
	test("a living session on the same plan and phase claims it", () => {
		expect(otherSessionsOnPhase(own, [report("t-old")])).toEqual([
			{
				workspaceId: "ws-t-old",
				workspaceName: "ws-t-old",
				terminalId: "t-old",
				step: "Uploader bouwen",
				updatedAt: "2026-12-13T17:50:00Z",
			},
		]);
	});

	test("its own report, another phase or plan, or an ended agent claims nothing", () => {
		expect(
			otherSessionsOnPhase(own, [
				report("t-new"),
				report("t-phase", { phase: { current: 6 } }),
				report("t-plan", { plan: "Offerte versturen" }),
				report("t-ended", {}, null),
				report(
					"t-later",
					{},
					{ agentId: "claude", launchId: "2-2", startedAt: 2 },
				),
			]),
		).toEqual([]);
	});
});
