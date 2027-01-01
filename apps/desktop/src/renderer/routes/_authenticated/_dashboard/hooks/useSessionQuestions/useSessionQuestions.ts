import type { AppRouter } from "@superset/host-service";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useCallback, useEffect, useMemo } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { reportRendererError } from "renderer/lib/report-renderer-error";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	type QueuedAnswer,
	useQuestionAnswersStore,
} from "../../stores/questionAnswersStore";
import { useQuestionDraftsStore } from "../../stores/questionDraftsStore";

type RouterOutputs = inferRouterOutputs<AppRouter>;
type QuestionList = RouterOutputs["sessionQuestions"]["list"];
export type SessionQuestionSet = QuestionList["sets"][number];
export type JustAnsweredSet = QuestionList["justAnswered"][number];

/** The user put these questions aside: they stay open but count nowhere as waiting. */
export function isParked(set: { parkedAt?: number }): boolean {
	return set.parkedAt !== undefined;
}

/** A question window of a session, and not a card from before those. */
export function isMockUp(set: { source?: "dialog" }): boolean {
	return set.source === "dialog";
}

const SESSION_QUESTIONS_QUERY_KEY = "session-questions";
const FALLBACK_REFETCH_MS = 30_000;

export function sessionQuestionsQueryKey(hostUrl: string | null) {
	return [SESSION_QUESTIONS_QUERY_KEY, hostUrl] as const;
}

/** Answered or on its way, so the counts drop at once. */
function isOutOfTheList(
	set: SessionQuestionSet,
	answer: QueuedAnswer | undefined,
): boolean {
	if (!answer || answer.status === "failed") return false;
	const undelivered =
		answer.status === "session-gone" || answer.status === "session-only";
	return !(undelivered && isMockUp(set));
}

const NO_SETS: SessionQuestionSet[] = [];
const NONE_ANSWERED: JustAnsweredSet[] = [];

/**
 * Open questions of every local session, oldest first. A card whose answers
 * could not be delivered is left out, because a notice shows what happened; a
 * mock-up stays, because its own row does.
 */
export function useOpenSessionQuestionSets({
	poll = true,
}: {
	/** False for a reader that lives beside one that polls. */
	poll?: boolean;
} = {}): {
	sets: SessionQuestionSet[];
	justAnswered: JustAnsweredSet[];
	loaded: boolean;
} {
	const { activeHostUrl } = useLocalHostService();
	const queued = useQuestionAnswersStore((state) => state.bySetId);
	const { data, isError } = useQuery({
		queryKey: sessionQuestionsQueryKey(activeHostUrl),
		enabled: !!activeHostUrl,
		queryFn: (): Promise<QuestionList> | QuestionList => {
			if (!activeHostUrl) return { sets: [], justAnswered: [] };
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessionQuestions.list.query();
		},
		refetchInterval: poll ? FALLBACK_REFETCH_MS : false,
		staleTime: poll ? 0 : FALLBACK_REFETCH_MS,
		placeholderData: (previous) => previous,
	});
	const sets = useMemo(
		() =>
			data?.sets.filter((set) => !isOutOfTheList(set, queued[set.id])) ??
			NO_SETS,
		[data, queued],
	);
	return {
		sets,
		// Absent from a host that predates it.
		justAnswered: data?.justAnswered ?? NONE_ANSWERED,
		loaded: data !== undefined || isError,
	};
}

export function useSessionQuestions(): {
	sets: SessionQuestionSet[];
	/** Mock-ups the user answered in the session a moment ago. */
	justAnswered: JustAnsweredSet[];
	/** The list was read once, or could not be read. */
	loaded: boolean;
	answer: (set: SessionQuestionSet, answers: string[]) => void;
	withdraw: (setId: string) => Promise<void>;
	/** Keeps the answers chosen so far on the host. */
	saveDraft: (setId: string, answers: (string | null)[]) => void;
} {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const queue = useQuestionAnswersStore((state) => state.queue);
	const { sets, justAnswered, loaded } = useOpenSessionQuestionSets();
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
					fromWindow: isMockUp(set),
				},
				async () => {
					try {
						const result = await getHostServiceClientByUrl(
							hostUrl,
						).sessionQuestions.answer.mutate({ id: set.id, answers });
						useQuestionDraftsStore.getState().clear(set.id);
						return result;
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
	const saveDraft = useCallback(
		(setId: string, answers: (string | null)[]) => {
			if (!activeHostUrl) return;
			getHostServiceClientByUrl(activeHostUrl)
				.sessionQuestions.saveDraft.mutate({ id: setId, answers })
				.catch(reportRendererError);
		},
		[activeHostUrl],
	);
	return { sets, justAnswered, loaded, answer, withdraw, saveDraft };
}
