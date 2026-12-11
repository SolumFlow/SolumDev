import type { Meta, StoryObj } from "@storybook/react-vite";
import { OverviewCard } from "./OverviewCard";

const meta = {
	component: OverviewCard,
	decorators: [
		(Story) => (
			<div className="w-[520px] bg-background p-6 text-[13px]">
				<Story />
			</div>
		),
	],
	args: {
		title: "Running",
		count: 2,
		children: (
			<ul className="m-0 list-none p-0 [&>li]:border-border [&>li]:border-b [&>li]:px-3 [&>li]:py-2 [&>li:last-child]:border-b-0">
				<li>Faster search</li>
				<li>Price lists per customer</li>
			</ul>
		),
	},
} satisfies Meta<typeof OverviewCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithHeading: Story = {};

export const WithoutHeading: Story = {
	args: { title: undefined, count: undefined },
};

export const Light: Story = {
	globals: { theme: "light" },
};
