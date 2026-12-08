import type { AppRouter } from "@superset/host-service";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useCallback, useEffect, useMemo } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useQuestionAnswersStore } from "../../stores/questionAnswersStore";

type RouterOutputs = inferRouterOutputs<AppRouter>;
export type SessionQuestionSet =
	RouterOutputs["sessionQuestions"]["list"]["sets"][number];

const SESSION_QUESTIONS_QUERY_KEY = "session-questions";
const FALLBACK_REFETCH_MS = 30_000;

export function sessionQuestionsQueryKey(hostUrl: string | null) {
	return [SESSION_QUESTIONS_QUERY_KEY, hostUrl] as const;
}

/**
 * Open questions of every local session, oldest first. Sets whose answers
 * are queued, sent or could not be delivered are left out, so counts drop
 * at once and the answers panel shows what happened instead.
 */
function useOpenSessionQuestionSets(): SessionQuestionSet[] {
	const { activeHostUrl } = useLocalHostService();
	const queued = useQuestionAnswersStore((state) => state.bySetId);
	const { data } = useQuery({
		queryKey: sessionQuestionsQueryKey(activeHostUrl),
		enabled: !!activeHostUrl,
		queryFn: () => {
			if (!activeHostUrl) return { sets: [] };
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessionQuestions.list.query();
		},
		refetchInterval: FALLBACK_REFETCH_MS,
		placeholderData: (previous) => previous,
	});
	return useMemo(
		() =>
			(data?.sets ?? []).filter((set) => {
				const status = queued[set.id]?.status;
				return status === undefined || status === "failed";
			}),
		[data, queued],
	);
}

/** Open questions per workspace, from the same cached list. */
export function useOpenQuestionCounts(): ReadonlyMap<string, number> {
	const sets = useOpenSessionQuestionSets();
	return useMemo(() => {
		const counts = new Map<string, number>();
		for (const set of sets) {
			counts.set(
				set.workspaceId,
				(counts.get(set.workspaceId) ?? 0) + set.questions.length,
			);
		}
		return counts;
	}, [sets]);
}

export function useSessionQuestions(): {
	sets: SessionQuestionSet[];
	answer: (set: SessionQuestionSet, answers: string[]) => void;
	withdraw: (setId: string) => Promise<void>;
} {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const queue = useQuestionAnswersStore((state) => state.queue);
	const sets = useOpenSessionQuestionSets();
	useEffect(() => {
		if (!activeHostUrl) return;
		const bus = getHostEventBus(activeHostUrl);
		const removeListener = bus.on("questions:changed", "*", () => {
			void queryClient.invalidateQueries({
				queryKey: sessionQuestionsQueryKey(activeHostUrl),
			});
		});
		const releaseBus = bus.retain();
		return () => {
			removeListener();
			releaseBus();
		};
	}, [activeHostUrl, queryClient]);
	const answer = useCallback(
		(set: SessionQuestionSet, answers: string[]) => {
			if (!activeHostUrl) return;
			const hostUrl = activeHostUrl;
			queue(
				{
					setId: set.id,
					workspaceId: set.workspaceId,
					headers: set.questions.map((question) => question.header),
					answers,
				},
				async () => {
					try {
						return await getHostServiceClientByUrl(
							hostUrl,
						).sessionQuestions.answer.mutate({ id: set.id, answers });
					} finally {
						void queryClient.invalidateQueries({
							queryKey: sessionQuestionsQueryKey(hostUrl),
						});
					}
				},
			);
		},
		[activeHostUrl, queue, queryClient],
	);
	const withdraw = useCallback(
		async (setId: string) => {
			if (!activeHostUrl) return;
			await getHostServiceClientByUrl(
				activeHostUrl,
			).sessionQuestions.cancel.mutate({ id: setId });
			await queryClient.invalidateQueries({
				queryKey: sessionQuestionsQueryKey(activeHostUrl),
			});
		},
		[activeHostUrl, queryClient],
	);
	return { sets, answer, withdraw };
}
