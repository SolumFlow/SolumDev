import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { projects } from "../../../db/schema";
import type { HostServiceContext } from "../../../types";
import { protectedProcedure, queryProcedure, router } from "../../index";
import { resolveCommonGitDir } from "../session-actions/resolve-common-git-dir";
import {
	PLAN_MARK_KINDS,
	planMarksFilePath,
	readPlanMarks,
	updatePlanMarks,
} from "./plan-marks-file";

async function marksPathFor(
	ctx: Pick<HostServiceContext, "db">,
	projectId: string,
): Promise<string> {
	const project = ctx.db
		.select({ repoPath: projects.repoPath })
		.from(projects)
		.where(eq(projects.id, projectId))
		.get();
	if (!project) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `Project not found: ${projectId}`,
		});
	}
	const commonDir = await resolveCommonGitDir(project.repoPath);
	if (!commonDir) {
		throw new TRPCError({
			code: "NOT_FOUND",
			message: `The project has no git directory: ${project.repoPath}`,
		});
	}
	return planMarksFilePath(commonDir);
}

const markInput = z.object({
	projectId: z.string().min(1),
	plan: z.string().trim().min(1).max(200),
});

const setInput = markInput.extend({
	mark: z.enum(PLAN_MARK_KINDS).default("done"),
});

function changed(ctx: HostServiceContext, projectId: string) {
	ctx.eventBus.broadcastPlanMarksChanged({ projectId, occurredAt: Date.now() });
}

/** Marks the user set on a plan in the app, kept beside the repository's own files. */
export const planMarksRouter = router({
	list: queryProcedure
		.input(z.object({ projectId: z.string().min(1) }))
		.query(async ({ ctx, input }) => ({
			marks: await readPlanMarks(await marksPathFor(ctx, input.projectId)),
		})),

	set: protectedProcedure.input(setInput).mutation(async ({ ctx, input }) => {
		const path = await marksPathFor(ctx, input.projectId);
		await updatePlanMarks(path, (marks) => [
			...marks.filter((mark) => mark.plan !== input.plan),
			{ plan: input.plan, mark: input.mark, by: "tim", at: Date.now() },
		]);
		changed(ctx, input.projectId);
		return { ok: true as const };
	}),

	clear: protectedProcedure
		.input(markInput)
		.mutation(async ({ ctx, input }) => {
			const path = await marksPathFor(ctx, input.projectId);
			await updatePlanMarks(path, (marks) =>
				marks.filter((mark) => mark.plan !== input.plan),
			);
			changed(ctx, input.projectId);
			return { ok: true as const };
		}),
});
