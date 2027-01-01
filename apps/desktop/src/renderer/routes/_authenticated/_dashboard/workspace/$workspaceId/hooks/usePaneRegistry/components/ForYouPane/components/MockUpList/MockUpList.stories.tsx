import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import type {
	JustAnsweredSet,
	SessionQuestionSet,
} from "renderer/routes/_authenticated/_dashboard/hooks/useSessionQuestions";
import { useForYouFocusStore } from "renderer/routes/_authenticated/_dashboard/stores/forYouFocusStore";
import { useQuestionAnswersStore } from "renderer/routes/_authenticated/_dashboard/stores/questionAnswersStore";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	CALENDAR_PLAN,
	CALENDAR_QUESTIONS,
	INVOICE_PLAN,
	NOW,
	PAYMENT_MOCK_UP,
	REMINDER_QUESTIONS,
	SEARCH_MOCK_UP,
	WEEK_MOCK_UP,
} from "../../fixtures";
import { buildForYouModel } from "../../utils/buildForYouModel";
import { MockUpRow } from "../MockUpRow";
import { QuestionRow } from "../QuestionRow";
import { MockUpList } from "./MockUpList";

const NAMES = new Map([
	["ws-invoices", "invoice-reminders"],
	["ws-calendar", "calendar-sync"],
	["ws-search", "search-index"],
]);

const listOf = (sets: SessionQuestionSet[]) => {
	const { mockUps, oldQuestions } = buildForYouModel(
		[INVOICE_PLAN, CALENDAR_PLAN],
		[],
		sets,
	);
	return { mockUps, oldQuestions };
};
const THREE = [SEARCH_MOCK_UP, WEEK_MOCK_UP, PAYMENT_MOCK_UP];
const NONE_ANSWERED: JustAnsweredSet[] = [];

const answer = (set: SessionQuestionSet, answers: string[], delayMs: number) =>
	useQuestionAnswersStore.getState().queue(
		{
			setId: set.id,
			workspaceId: set.workspaceId,
			headers: ["Mock-up"],
			answers,
			fromWindow: true,
		},
		async () => ({ status: "sent" }),
		delayMs,
	);

const meta = {
	component: MockUpList,
	decorators: [
		(Story) => (
			<div className="@container w-[900px] bg-background p-5 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		loaded: true,
		...listOf(THREE),
		justAnswered: NONE_ANSWERED,
		workspaceNames: NAMES,
		now: NOW,
		renderMockUp: (set, meta, row) => (
			<MockUpRow
				set={set}
				sessionName={NAMES.get(set.workspaceId) ?? set.workspaceId}
				now={NOW}
				meta={meta}
				chip={row.chip}
				open={row.open}
				onToggle={row.onToggle}
				onSend={(answers) => answer(set, answers, 60_000)}
				onChooseAgain={() => {}}
				onOpenLink={() => {}}
				onOpenSession={() => {}}
				onWithdraw={async () => {}}
			/>
		),
		renderQuestions: (set, meta, row) => (
			<QuestionRow
				set={set}
				sessionName={NAMES.get(set.workspaceId) ?? set.workspaceId}
				failed={false}
				meta={meta}
				chip={row.chip}
				open={row.open}
				onToggle={row.onToggle}
				onSend={() => {}}
				onOpenLink={() => {}}
			/>
		),
		renderSessionChip: (workspaceId) => (
			<span className="rounded-md bg-muted px-1.5 py-0.5 text-[11.5px]">
				{NAMES.get(workspaceId)}
			</span>
		),
		onOpenPlan: fn(),
		onWithdraw: async () => {},
	},
	beforeEach: () => {
		const { bySetId, dismiss } = useQuestionAnswersStore.getState();
		for (const id of Object.keys(bySetId)) dismiss(id);
		useForYouFocusStore.getState().clear();
	},
} satisfies Meta<typeof MockUpList>;

export default meta;
type Story = StoryObj<typeof meta>;

const heads = (canvasElement: HTMLElement) =>
	within(canvasElement)
		.getAllByRole("button")
		.filter(
			(button) => button.closest("h3") && button.hasAttribute("aria-expanded"),
		);
const open = (canvasElement: HTMLElement) =>
	heads(canvasElement).map((head) => head.getAttribute("aria-expanded"));

export const NewestOnTopAndOpen: Story = {
	play: async ({ canvasElement }) => {
		const titles = heads(canvasElement).map((head) => head.textContent ?? "");
		await expect(titles[0]).toMatch(/^Invoice with a partial payment/);
		await expect(titles[1]).toMatch(/^Week view with shared calendars/);
		await expect(titles[2]).toMatch(/^Search with a preview/);
		await expect(open(canvasElement)).toEqual(["true", "false", "false"]);
	},
};

export const OneRowOpenAtATime: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(heads(canvasElement)[1] as HTMLElement);
		await expect(open(canvasElement)).toEqual(["false", "true", "false"]);
		await userEvent.click(heads(canvasElement)[1] as HTMLElement);
		await expect(open(canvasElement)).toEqual(["false", "false", "false"]);
	},
};

/** The list without what was answered, as the data hook gives it. */
function LiveList(args: ComponentProps<typeof MockUpList>) {
	const queued = useQuestionAnswersStore((state) => state.bySetId);
	return (
		<MockUpList
			{...args}
			mockUps={args.mockUps.filter(({ set }) => !queued[set.id])}
		/>
	);
}

export const AnsweringOpensTheNextAndCanBeUndone: Story = {
	render: (args) => <LiveList {...args} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: /^1?\s*Build it/ }),
		);
		await expect(
			canvas.getByText("On its way to invoice-reminders: “Build it”."),
		).toBeVisible();
		await expect(open(canvasElement)).toEqual(["true", "false"]);
		await expect(heads(canvasElement)[0]).toHaveTextContent(/^Week view/);
		await expect(heads(canvasElement)[0]).toHaveFocus();
		await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
		await expect(heads(canvasElement)).toHaveLength(3);
		await expect(open(canvasElement)).toEqual(["true", "false", "false"]);
	},
};

export const AnswerArrived: Story = {
	args: listOf([WEEK_MOCK_UP]),
	play: async ({ canvasElement }) => {
		answer(PAYMENT_MOCK_UP, ["Build it"], 0);
		await waitFor(() =>
			expect(
				within(canvasElement).getByText(
					"Arrived at invoice-reminders: “Build it”.",
				),
			).toBeVisible(),
		);
	},
};

export const AnsweredInTheSession: Story = {
	render: function Answering(args) {
		const [done, setDone] = useState(false);
		const answered = {
			...PAYMENT_MOCK_UP,
			status: "answered" as const,
			answeredFrom: "session" as const,
			answers: ["Build it"],
		};
		const [justAnswered] = useState([answered]);
		const [rest] = useState(() =>
			args.mockUps.filter(({ set }) => set.id !== PAYMENT_MOCK_UP.id),
		);
		return (
			<>
				<button type="button" onClick={() => setDone(true)}>
					Answer in the session
				</button>
				<MockUpList
					{...args}
					mockUps={done ? rest : args.mockUps}
					justAnswered={done ? justAnswered : NONE_ANSWERED}
				/>
			</>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Answer in the session" }),
		);
		await expect(
			canvas.getByText("Answered in the session: “Build it”"),
		).toBeVisible();
		await expect(heads(canvasElement)).toHaveLength(2);
	},
};

export const OldQuestionsUnderOneLine: Story = {
	args: listOf([...THREE, CALENDAR_QUESTIONS, REMINDER_QUESTIONS]),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText("Second reminder")).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "2 old questions" }),
		);
		await expect(canvas.getByText("Second reminder")).toBeVisible();
		await expect(heads(canvasElement)).toHaveLength(5);
	},
};

export const OpenedFromALink: Story = {
	args: listOf([...THREE, CALENDAR_QUESTIONS]),
	play: async ({ canvasElement }) => {
		useForYouFocusStore
			.getState()
			.focus({ kind: "item", id: SEARCH_MOCK_UP.id });
		await waitFor(() =>
			expect(open(canvasElement)).toEqual(["false", "false", "true"]),
		);
		useForYouFocusStore
			.getState()
			.focus({ kind: "item", id: CALENDAR_QUESTIONS.id });
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("button", { name: /Shared calendars/ }),
			).toHaveAttribute("aria-expanded", "true"),
		);
		await expect(useForYouFocusStore.getState().request).toBeNull();
	},
};

/** The host has not answered yet, so the list does not say that nothing waits. */
export const Loading: Story = {
	args: { ...listOf([]), loaded: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("status", { name: "Loading" })).toBeVisible();
		await expect(canvas.queryByText("No mock-up waits on you.")).toBeNull();
	},
};

export const Empty: Story = {
	args: listOf([]),
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("No mock-up waits on you."),
		).toBeVisible();
	},
};

export const Narrow: Story = {
	args: listOf([...THREE, CALENDAR_QUESTIONS]),
	decorators: [
		(Story) => (
			<div className="@container w-[420px] bg-background p-3 text-[13px]">
				<Story />
			</div>
		),
	],
};
