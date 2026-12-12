import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { projects, workspaces } from "../../../db/schema";
import {
	expectedAgentOf,
	isRecordedAgentLive,
	liveAgentStart,
} from "../../../terminal-agents/recorded-agent-start";
import { sendToAgent } from "../../../terminal-agents/send-to-agent";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { showDesktopNotification } from "../notifications/show-desktop-notification";
import { createdBySchema } from "../session-actions/actions-file";
import { resolveCommonGitDir } from "../session-actions/resolve-common-git-dir";
import { allCommonGitDirs } from "../session-actions/session-actions";
import { SESSION_GONE_KINDS } from "../session-status/send-session-message";
import { toTerminalSessionError } from "../terminal/errors";
import { formatReportReply } from "./format-report-reply";
import {
	DECISION_ID_PATTERN,
	type Report,
	reportInputSchema,
} from "./report-schema";
import { readReports, reportsDirPath, updateReports } from "./reports-file";

export type ListedReport = Report & { sessionActive: boolean };

function workspaceRow(ctx: HostServiceContext, workspaceId: string) {
	return ctx.db
		.select({
			projectId: workspaces.projectId,
			name: workspaces.name,
			branch: workspaces.branch,
		})
		.from(workspaces)
		.where(eq(workspaces.id, workspaceId))
		.get();
}

async function dirOfWorkspace(
	ctx: HostServiceContext,
	workspaceId: string,
): Promise<string> {
	let root: string;
	try {
		root = ctx.runtime.filesystem.resolveWorkspaceRoot(workspaceId);
	} catch {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Workspace not found: ${workspaceId}`,
		});
	}
	const commonDir = await resolveCommonGitDir(root);
	if (!commonDir) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `The workspace has no git directory: ${root}`,
		});
	}
	return reportsDirPath(commonDir);
}

async function dirsToRead(
	ctx: HostServiceContext,
	projectId: string | undefined,
): Promise<string[]> {
	if (!projectId) return (await allCommonGitDirs(ctx)).map(reportsDirPath);
	const project = ctx.db
		.select({ repoPath: projects.repoPath })
		.from(projects)
		.where(eq(projects.id, projectId))
		.get();
	const commonDir = project
		? await resolveCommonGitDir(project.repoPath)
		: null;
	return commonDir ? [reportsDirPath(commonDir)] : [];
}

async function findReportDir(
	ctx: HostServiceContext,
	id: string,
): Promise<string> {
	for (const dir of await dirsToRead(ctx, undefined)) {
		if ((await readReports(dir)).some((report) => report.id === id)) return dir;
	}
	throw new TRPCError({
		code: "NOT_FOUND",
		message: `No report with id ${id}`,
	});
}

function reportIn(reports: Report[], id: string): Report {
	const report = reports.find((candidate) => candidate.id === id);
	if (!report) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `No report with id ${id}`,
		});
	}
	return report;
}

async function notifyReport(
	ctx: HostServiceContext,
	report: Report,
): Promise<boolean> {
	const workspace = workspaceRow(ctx, report.workspaceId);
	const from = workspace?.name || workspace?.branch || "a session";
	try {
		const { shown } = await showDesktopNotification(ctx, {
			title: `Report from ${from}`.slice(0, 200),
			body: report.title,
			sound: false,
			target: {
				workspaceId: report.workspaceId,
				terminalId: report.terminalId,
				view: "for-you",
				tab: "report",
			},
		});
		return shown;
	} catch {
		return false;
	}
}

/** False when the reporting session is gone; the reply stays with the report. */
async function deliverReply(
	ctx: HostServiceContext,
	report: Report,
	text: string,
): Promise<boolean> {
	if (!isRecordedAgentLive(ctx.terminalAgentStore, report)) return false;
	const sent = await sendToAgent({
		terminalId: report.terminalId,
		workspaceId: report.workspaceId,
		text,
		submit: true,
		expectedAgent: expectedAgentOf(report),
		db: ctx.db,
		eventBus: ctx.eventBus,
		terminalAgentStore: ctx.terminalAgentStore,
		chatRuntime: () => ctx.runtime.chat?.(),
	});
	if (!("error" in sent)) return true;
	if (SESSION_GONE_KINDS.has(sent.kind)) return false;
	throw toTerminalSessionError(sent);
}

/** Reports a session writes for the user, such as the foreman's morning report. */
export const sessionReportsRouter = router({
	/** A second report with the same key replaces the first until the user answered it. */
	publish: protectedProcedure
		.input(
			z.object({
				workspaceId: z.string().min(1),
				terminalId: z.string().min(1),
				createdBy: createdBySchema.optional(),
				report: reportInputSchema,
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const dir = await dirOfWorkspace(ctx, input.workspaceId);
			const now = Date.now();
			const agent = liveAgentStart(ctx.terminalAgentStore, input.terminalId);
			const { report, replaced } = await updateReports(dir, async (reports) => {
				const same = reports.find((report) => report.key === input.report.key);
				if (same?.reply) {
					throw new TRPCError({
						code: "CONFLICT",
						message: `The user already answered the report ${input.report.key}`,
					});
				}
				const next: Report = {
					...input.report,
					id: same?.id ?? randomUUID(),
					projectId: workspaceRow(ctx, input.workspaceId)?.projectId ?? null,
					workspaceId: input.workspaceId,
					terminalId: input.terminalId,
					agent: agent ?? null,
					createdBy: input.createdBy ?? "agent",
					// Strictly newer than the last one, so the newest are kept even within one ms.
					createdAt:
						same?.createdAt ?? Math.max(now, (reports[0]?.createdAt ?? 0) + 1),
					updatedAt: now,
					readAt: null,
					reply: null,
				};
				return { write: [next], result: { report: next, replaced: !!same } };
			});
			const notified = replaced ? false : await notifyReport(ctx, report);
			return { id: report.id, replaced, notified };
		}),

	/** Newest first. `answered` gives the replies that never reached the reporting session. */
	list: queryProcedure
		.input(
			z
				.object({
					projectId: z.string().min(1).optional(),
					answered: z.boolean().optional(),
				})
				.optional(),
		)
		.query(async ({ ctx, input }) => {
			const found: ListedReport[] = [];
			for (const dir of await dirsToRead(ctx, input?.projectId)) {
				for (const report of await readReports(dir)) {
					if (input?.answered && report.reply?.delivered !== false) continue;
					found.push({
						...report,
						sessionActive: isRecordedAgentLive(ctx.terminalAgentStore, report),
					});
				}
			}
			return { reports: found.sort((a, b) => b.createdAt - a.createdAt) };
		}),

	markRead: protectedProcedure
		.input(z.object({ id: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			const dir = await findReportDir(ctx, input.id);
			await updateReports(dir, async (reports) => {
				const report = reportIn(reports, input.id);
				return {
					write: report.readAt ? [] : [{ ...report, readAt: Date.now() }],
					result: undefined,
				};
			});
			return { read: true as const };
		}),

	/** The user's answer: decisions to undo and a message, sent once to the reporting session. */
	reply: protectedProcedure
		.input(
			z.object({
				id: z.string().min(1),
				undo: z
					.array(z.string().regex(DECISION_ID_PATTERN))
					.max(50)
					.default([]),
				text: z.string().trim().max(4000).default(""),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const dir = await findReportDir(ctx, input.id);
			const answered = await updateReports(dir, async (reports) => {
				const report = reportIn(reports, input.id);
				if (report.reply) {
					throw new TRPCError({
						code: "CONFLICT",
						message: "This report is already answered",
					});
				}
				const known = new Set(
					report.sections.decisions.map((decision) => decision.id),
				);
				const unknown = input.undo.filter((id) => !known.has(id));
				if (unknown.length > 0) {
					throw new TRPCError({
						code: "BAD_REQUEST",
						message: `The report has no decision ${unknown.join(", ")}; it may have changed`,
					});
				}
				const delivered = await deliverReply(
					ctx,
					report,
					formatReportReply(report, input),
				);
				const next: Report = {
					...report,
					readAt: report.readAt ?? Date.now(),
					reply: {
						text: input.text,
						undo: input.undo,
						at: Date.now(),
						delivered,
					},
				};
				return { write: [next], result: next };
			});
			return { delivered: answered.reply?.delivered ?? false };
		}),
});
