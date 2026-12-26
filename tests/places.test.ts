// The places to play: each of them has to say everything the screens ask for, or a colour falls back to nothing and a word disappears.
import {existsSync, readdirSync, readFileSync} from "node:fs";
import {describe, expect, it} from "vitest";
import {elsewhere, PLACES, placeOf, tableOf, windowOf} from "../ui/src/lib/places.ts";

const css = readFileSync("ui/src/places.css", "utf8");
const block = (selector: string): string => css.split(`\n${selector} {`)[1]?.split("\n}")[0] ?? "";
const names = (text: string): Set<string> => new Set(text.match(/--[a-z][a-z-]*(?=:)/g));
const common = names(block("[data-place]"));

describe.each(PLACES)("$name", p => {
	const own = block(`[data-place="${p.id}"]`);
	it("says everything the tavern says", () => {
		const has = names(own);
		expect(has.size).toBeGreaterThan(40);
		expect([...names(block('[data-place="tavern"]'))].filter(n => !has.has(n) && !common.has(n))).toEqual([]);
	});
	it("has its pictures", () => {
		const urls = [...own.matchAll(/url\(["']?([^"')]+)/g)].map(m => m[1]).filter(u => !u.startsWith("data:"));
		expect(urls.length).toBeGreaterThan(3);
		expect([...urls, tableOf(p.id)].map(u => u.slice(u.indexOf("tex/"))).filter(u => !existsSync(`ui/public/${u}`))).toEqual([]);
	});
	it("gives the window the colour of its table", () => {
		expect(own).toContain(`--night: ${p.night};`);
		for (const c of Object.values(windowOf(p))) expect(c).toMatch(/^#[0-9a-f]{6}$/);
	});
});

it("goes somewhere else, and home when a place is unknown", () => {
	for (const p of PLACES) for (let i = 0; i < 40; i++) expect(elsewhere(p.id)).not.toBe(p.id);
	expect(placeOf("nowhere").id).toBe("tavern");
	expect(placeOf(undefined).id).toBe("tavern");
});

it("asks for no colour that no place knows", () => {
	const known = names(css), asked = new Map<string, string>();
	for (const f of readdirSync("ui/src", {recursive: true}) as string[]) {
		if (!/\.(svelte|css|ts)$/.test(f)) continue;
		const text = readFileSync(`ui/src/${f}`, "utf8");
		for (const n of [...names(text), ...(text.match(/--[a-z][a-z-]*(?==)/g) ?? [])]) known.add(n);
		// With a second value behind the comma it knows what to do without
		for (const m of text.matchAll(/var\((--[a-z][a-z-]*)\)/g)) asked.set(m[1], f);
	}
	expect([...asked].filter(([n]) => !known.has(n))).toEqual([]);
});
