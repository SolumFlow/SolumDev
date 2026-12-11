import type { Meta, StoryObj } from "@storybook/react-vite";
import { CheckBadges } from "./CheckBadges";

const NOW = Date.parse("2026-12-11T00:40:00Z");

const meta = {
	component: CheckBadges,
	decorators: [
		(Story) => (
			<div className="w-[320px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: { now: NOW, checks: null },
} satisfies Meta<typeof CheckBadges>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoneYet: Story = {};

export const Unreadable: Story = { args: { checks: "unreadable" } };

export const QueuedAndPassed: Story = {
	args: {
		checks: [
			{
				name: "typecheck",
				state: "queued",
				position: 3,
				since: "2026-12-10T23:26:35Z",
				stale: false,
			},
			{
				name: "test:unit",
				state: "passed",
				position: undefined,
				since: "2026-12-10T18:18:50Z",
				stale: false,
			},
		],
	},
};

export const RunningAndFailed: Story = {
	args: {
		checks: [
			{
				name: "test:unit",
				state: "failed",
				position: undefined,
				since: "2026-12-11T00:17:25Z",
				detail: "5 rood",
				stale: false,
			},
			{
				name: "e2e",
				state: "running",
				position: undefined,
				since: "2026-12-11T00:27:39Z",
				stale: false,
			},
		],
	},
};

export const RunningWithoutWord: Story = {
	args: {
		checks: [
			{
				name: "e2e",
				state: "running",
				position: undefined,
				since: "2026-12-10T18:33:54Z",
				detail: "verbinding verbroken; loopt door op de testserver",
				stale: true,
			},
		],
	},
};
