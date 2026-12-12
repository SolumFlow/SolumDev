import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { projects, workspaces } from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { resolveCommonGitDir } from "../session-actions/resolve-common-git-dir";
import {
	readVoormanAssessment,
	voormanAssessmentPath,
} from "./voorman-assessment-file";
import {
	addVoormanRequest,
	canAnswer,
	REQUEST_KINDS,
	readVoormanRequests,
	requestResultSchema,
	requestTargetSchema,
	updateVoormanRequests,
	type VoormanRequest,
	voormanRequestsPath,
} from "./voorman-requests-file";

const whereSchema = z
	.object({
		projectId: z.string().min(1).optional(),
		workspaceId: z.string().min(1).optional(),
	})
	.refine((value) => value.projectId || value.workspaceId, {
		message: "Give a projectId or a workspaceId",
	});

async function commonDirOf(
	ctx: HostServiceContext,
	where: z.infer<typeof whereSchema>,
): Promise<{ projectId: string; commonDir: string }> {
	const projectId =
		where.projectId ??
		ctx.db
			.select({ projectId: workspaces.projectId })
			.from(workspaces)
			.where(eq(workspaces.id, where.workspaceId ?? ""))
			.get()?.projectId;
	const project = projectId
		? ctx.db
				.select({ repoPath: projects.repoPath })
				.from(projects)
				.where(eq(projects.id, projectId))
				.get()
		: undefined;
	const commonDir = project
		? await resolveCommonGitDir(project.repoPath)
		: null;
	if (!projectId || !commonDir) {
		throw new TRPCError({ code: "NOT_FOUND", message: "Project not found" });
	}
	return { projectId, commonDir };
}

function changed(ctx: HostServiceContext, projectId: string): void {
	ctx.eventBus.broadcastPlanProgressChanged({
		projectId,
		occurredAt: Date.now(),
	});
}

export const voormanBoardRouter = router({
	/** The voorman's last round and the requests he has not closed, plus the last closed ones. */
	read: queryProcedure.input(whereSchema).query(async ({ ctx, input }) => {
		const { commonDir } = await commonDirOf(ctx, input);
		const [assessment, requests] = await Promise.all([
			readVoormanAssessment(voormanAssessmentPath(commonDir)),
			readVoormanRequests(voormanRequestsPath(commonDir)),
		]);
		const open = requests.filter(
			(item) => item.status === "open" || item.status === "taken",
		);
		const closed = requests
			.filter((item) => item.status === "done" || item.status === "refused")
			.slice(-100);
		return {
			assessment,
			requests: [...open, ...closed].sort(
				(a, b) => a.requestedAt - b.requestedAt,
			),
		};
	}),

	/**
	 * Asks the voorman to do something in his next round. The same id, or the
	 * same open request from another window, adds nothing.
	 */
	request: protectedProcedure
		.input(
			z.object({
				where: whereSchema,
				id: z.string().min(8).max(100),
				kind: z.enum(REQUEST_KINDS),
				target: requestTargetSchema,
				more: z.array(requestTargetSchema).max(20).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { projectId, commonDir } = await commonDirOf(ctx, input.where);
			const request = await updateVoormanRequests(
				voormanRequestsPath(commonDir),
				(requests) => addVoormanRequest(requests, input, Date.now()),
			);
			changed(ctx, projectId);
			return request;
		}),

	/** The voorman says what became of a request. */
	answer: protectedProcedure
		.input(
			z.object({
				where: whereSchema,
				id: z.string().min(1),
				status: z.enum(["taken", "done", "refused"]),
				answer: z.string().trim().max(500).optional(),
				results: z.array(requestResultSchema).max(21).optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const { projectId, commonDir } = await commonDirOf(ctx, input.where);
			const request = await updateVoormanRequests(
				voormanRequestsPath(commonDir),
				(requests) => {
					const found = requests.find((item) => item.id === input.id);
					if (!found) {
						throw new TRPCError({
							code: "NOT_FOUND",
							message: `No request ${input.id}`,
						});
					}
					if (found.status === input.status) {
						return { requests, result: found };
					}
					if (!canAnswer(found.status, input.status)) {
						throw new TRPCError({
							code: "CONFLICT",
							message: `Request ${input.id} is already ${found.status}`,
						});
					}
					const next: VoormanRequest = {
						...found,
						status: input.status,
						answer: input.answer ?? found.answer ?? null,
						...(input.results ? { results: input.results } : {}),
						answeredAt: Date.now(),
					};
					return {
						requests: requests.map((item) => (item === found ? next : item)),
						result: next,
					};
				},
			);
			changed(ctx, projectId);
			return request;
		}),
});
