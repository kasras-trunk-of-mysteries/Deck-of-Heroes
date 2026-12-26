// Lists on screen: a hero may have the same thing twice, and that must never stop a page.
import {readdirSync, readFileSync} from "node:fs";
import {expect, it} from "vitest";
import {keyed} from "../ui/src/lib/keyed.ts";

it("tells two of the same apart, and keeps the first one's key", () => {
	expect(keyed(["dagger", "rope", "dagger", "dagger"], x => x).map(x => x.nth)).toEqual(["dagger", "rope", "dagger (2)", "dagger (3)"]);
	expect(keyed(undefined, x => x)).toEqual([]);
});

/** Written down in the program itself, so nothing in them can come twice. */
const FIXED = /^\{#each (?:THEMES|PLACES|KINDS|GIFTS|OWN_KINDS|SHELVES|\[true, false\]|TABLE_RULES\.filter\(r => r\.sort === sort\)) as /;
it("has no list with a key of its own making", () => {
	const loose: string[] = [];
	for (const f of readdirSync("ui/src", {recursive: true}) as string[]) {
		if (!f.endsWith(".svelte")) continue;
		for (const l of readFileSync(`ui/src/${f}`, "utf8").split(/(?=\{#each )/).slice(1).flatMap(x => /^\{#each [^\n]*?\)\}/.exec(x)?.[0] ?? [])) {
			// The key is the bracket right behind the name: "as x (x.id)}", "as [a, b], i (a)}"
			const own = /^\{#each .* as (?:\w+|\[[^\]]*\]|\{[^}]*\})(?:, \w+)? \(.*\)\}$/.test(l);
			if (own && !l.startsWith("{#each keyed(") && !FIXED.test(l)) loose.push(`${f}: ${l}`);
		}
	}
	expect(loose).toEqual([]);
});
