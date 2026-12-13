import { expect, test } from "bun:test";
import type { HostDb } from "../../db";
import { hostProjectIdsOf, hostProjectOf } from "./host-session-reports";

const hostWith = (rows: { id: string; repoPath: string }[]) =>
	({
		select: () => ({ from: () => ({ all: () => rows }) }),
	}) as unknown as HostDb;

const host = hostWith([
	{ id: "host-1", repoPath: "/repos/shop" },
	{ id: "host-2", repoPath: "/repos/blog" },
]);

test("a linked project is the host project whose main clone has its name", () => {
	expect(hostProjectOf(host, "shop")).toEqual({
		id: "host-1",
		repoPath: "/repos/shop",
	});
	expect(hostProjectOf(host, "docs")).toBeNull();
});

test("the app gets the host project of each linked project, and none for the rest", () => {
	expect(hostProjectIdsOf(host, ["shop", "docs", "blog"])).toEqual({
		shop: "host-1",
		blog: "host-2",
	});
});
