import type { AppRouter } from "@superset/host-service";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { useCallback, useEffect, useRef, useState } from "react";
import { getHostEventBus } from "renderer/lib/host-event-bus";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	type ChoiceNotice,
	noticeOfAnswer,
	noticesBetween,
} from "./utils/choiceNotices";

type ProposalsOutput = inferRouterOutputs<AppRouter>["proposals"];
type Command = inferRouterInputs<AppRouter>["proposals"]["decide"]["command"];

export type ProposalsAnswer = ProposalsOutput["list"];
export type LinkedActions = NonNullable<ProposalsAnswer["linked"]>;
export type RoundSummary = NonNullable<ProposalsAnswer["round"]>;
export type ListedProposal = NonNullable<
	ProposalsAnswer["list"]
>["proposals"][number];
export type Proposal = ListedProposal["proposal"];
export type WaitingChoice = NonNullable<ListedProposal["pending"]>;
export type DecideAnswer = ProposalsOutput["decide"];
export type ProposalChoice = Pick<
	Command,
	"decision" | "answer" | "reason" | "revisitAt" | "revisitWhen"
>;

export interface ProposalsState {
	answer: ProposalsAnswer;
	notices: ChoiceNotice[];
	choose: (proposal: Proposal, choice: ProposalChoice) => void;
	undo: (proposalId: string) => void;
	/** Reads again and offers the choices that still wait. */
	retry: () => Promise<void>;
	acknowledgeLostChoices: () => void;
	dismissNotice: (proposalId: string) => void;
}

const REFETCH_MS = 30_000;

function queryKeyOf(hostUrl: string | null) {
	return ["proposals", hostUrl] as const;
}

/** Null while the host has nothing to show: an older host, or proposals switched off. */
export function useProposals(): ProposalsState | null {
	const { activeHostUrl } = useLocalHostService();
	const queryClient = useQueryClient();
	const { data } = useQuery({
		queryKey: queryKeyOf(activeHostUrl),
		enabled: !!activeHostUrl,
		queryFn: async (): Promise<ProposalsAnswer | null> => {
			if (!activeHostUrl) return null;
			try {
				return await getHostServiceClientByUrl(
					activeHostUrl,
				).proposals.list.query();
			} catch (error) {
				if (isMissingProcedureError(error)) return null;
				throw error;
			}
		},
		refetchInterval: REFETCH_MS,
		refetchOnWindowFocus: true,
		refetchOnReconnect: true,
	});
	const [notices, setNotices] = useState<ChoiceNotice[]>([]);

	const addNotices = useCallback((added: ChoiceNotice[]) => {
		if (added.length === 0) return;
		setNotices((current) => [
			...current.filter(
				(one) => !added.some((other) => other.proposalId === one.proposalId),
			),
			...added,
		]);
	}, []);

	const refresh = useCallback(
		() =>
			queryClient.invalidateQueries({ queryKey: queryKeyOf(activeHostUrl) }),
		[activeHostUrl, queryClient],
	);

	useEffect(() => {
		if (!activeHostUrl) return;
		const bus = getHostEventBus(activeHostUrl);
		const removeListener = bus.on("proposals:changed", "*", () => {
			void refresh();
		});
		const releaseBus = bus.retain();
		return () => {
			removeListener();
			releaseBus();
		};
	}, [activeHostUrl, refresh]);

	const list = data?.list ?? null;
	const previous = useRef<{ hostUrl: string | null; list: typeof list }>({
		hostUrl: null,
		list: null,
	});
	useEffect(() => {
		const before = previous.current;
		previous.current = { hostUrl: activeHostUrl, list };
		if (!before.list || !list?.allowed) return;
		if (before.hostUrl !== activeHostUrl) return;
		if (before.list.accountId !== list.accountId) return;
		addNotices(noticesBetween(before.list.proposals, list.proposals));
	}, [activeHostUrl, list, addNotices]);

	const run = useCallback(
		async <R>(
			call: (
				client: ReturnType<typeof getHostServiceClientByUrl>["proposals"],
			) => Promise<R>,
		): Promise<R | null> => {
			if (!activeHostUrl) return null;
			try {
				return await call(getHostServiceClientByUrl(activeHostUrl).proposals);
			} catch (error) {
				toast.error(errorMessage(error));
				return null;
			} finally {
				void refresh();
			}
		},
		[activeHostUrl, refresh],
	);

	const dismissNotice = useCallback((proposalId: string) => {
		setNotices((current) =>
			current.filter((notice) => notice.proposalId !== proposalId),
		);
	}, []);

	const choose = useCallback(
		(proposal: Proposal, choice: ProposalChoice) => {
			dismissNotice(proposal.proposalId);
			void run(async (client) => {
				const answer = await client.decide.mutate({
					command: {
						...choice,
						commandId: crypto.randomUUID(),
						proposalId: proposal.proposalId,
						expectedRevision: proposal.revision,
						generation: proposal.generation,
					},
					send: false,
				});
				const notice = noticeOfAnswer(proposal, answer);
				if (notice) addNotices([notice]);
				if (answer.kind !== "pending") return;
				queryClient.setQueryData<ProposalsAnswer | null>(
					queryKeyOf(activeHostUrl),
					(current) =>
						current?.list
							? {
									...current,
									list: {
										...current.list,
										proposals: current.list.proposals.map((listed) =>
											listed.proposal.proposalId === proposal.proposalId
												? { ...listed, pending: answer.pending }
												: listed,
										),
									},
								}
							: current,
				);
			});
		},
		[activeHostUrl, addNotices, dismissNotice, queryClient, run],
	);

	const undo = useCallback(
		(proposalId: string) => {
			void run(async (client) => {
				const { withdrawn } = await client.withdrawPending.mutate({
					proposalId,
				});
				const title = list?.proposals.find(
					(one) => one.proposal.proposalId === proposalId,
				)?.proposal.title;
				if (!withdrawn && title) {
					addNotices([{ proposalId, title, kind: "too-late-to-undo" }]);
				}
			});
		},
		[addNotices, list, run],
	);
	const isLinked = !!data?.linked;
	const retry = useCallback(async () => {
		if (!isLinked) {
			await run((client) => client.retryPending.mutate());
			return;
		}
		const answer = await run((client) => client.list.query({ fresh: true }));
		if (answer) queryClient.setQueryData(queryKeyOf(activeHostUrl), answer);
	}, [activeHostUrl, isLinked, queryClient, run]);
	const acknowledgeLostChoices = useCallback(() => {
		void run((client) => client.acknowledgeLostChoices.mutate());
	}, [run]);

	if (!data || (data.mode === "off" && data.problem === null)) return null;
	return {
		answer: data,
		notices,
		choose,
		undo,
		retry,
		acknowledgeLostChoices,
		dismissNotice,
	};
}
