// The Omniscient Grimoire promises everything. So every file of the release is opened, and every word of it is looked up on the page that shows it.
import fs from "node:fs";
import path from "node:path";
import {render} from "svelte/server";
import {beforeAll, describe, expect, it} from "vitest";
import {chaptersOf, LEFT, loadMore, loadRules, MORE, pageAt, passages, plain, tomes, Words, type Db, type Ent, type Kind, type Tome} from "../engine/index.ts";
import {readJson, RULES_DIR} from "../tools/read-node.ts";
import {facts} from "../ui/src/lib/facts.ts";
import {game} from "../ui/src/lib/game.svelte.ts";
import {branches, meant} from "../ui/src/lib/rich.ts";
import Entries from "../ui/src/text/Entries.svelte";
import Reading from "../ui/src/text/Reading.svelte";

let db: Db, shelf: Tome[];
const opened = new Set<string>();
const read = async (f: string) => { opened.add(f); return readJson(f); };
beforeAll(async () => { db = await loadRules(read); await loadMore(db, read); shelf = await tomes(read); game.db = db; game.stage = "grimoire"; });

const tight = (s: string): string => s.replace(/[\s\u00a0“”"]+/g, "");
const NAMED: Record<string, string> = {amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " "};
const words = (html: string): string => tight(html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, "").replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (_, d, x, n) => (d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : NAMED[n] ?? `&${n};`)));

/** Keys of a chapter that are no words: layout, addresses, switches. A key that is in neither list fails the test. */
const LAYOUT = new Set("_line _kind _uid _nth _called chapter otherSources parentEntity path reprintedAs section sectionIndex attackType type style colStyles rowStyles source page id tag prop data href hrefThumbnail width height isStriped roll srd srd52 basicRules basicRules2024 columns start nameDot collapsed slotSize skipMarks skipItalics attributes isNameGenerator alias classSource shortName className pantheon set expectsLightBackground expectsDarkBackground".split(" "));
const SAID = new Set("attackEntries hitEntries name entries entry items rows row colLabels colLabelRows caption footnotes by from tables blocks wrappeds spells headerEntries footerEntries".split(" "));
const strange = new Map<string, string>();
function leaves (x: any, out: string[] = []): string[] {
	if (typeof x === "string" || typeof x === "number") { const t = plain(String(x)); if (t) out.push(t); } else if (Array.isArray(x)) for (const y of x) leaves(y, out);
	else if (x && typeof x === "object") {
		if (x.type === "image" || x.type === "gallery") { if (x.title) out.push(plain(x.title)); return out; }
		if (x.type === "statblock") { out.push(x.displayName ?? x.name); return out; }
		if (x.type === "spellcasting") { leaves([x.headerEntries, x.footerEntries, Object.values(x.spells ?? {}).map((l: any) => l.spells)], out); return out; }
		for (const [k, v] of Object.entries(x)) if (SAID.has(k)) leaves(v, out); else if (!LAYOUT.has(k)) strange.set(`${x.type ?? "?"}.${k}`, JSON.stringify(v).slice(0, 100));
	}
	return out;
}

it("every file of the release is opened, or left out for a reason", () => {
	const files: string[] = [];
	const walk = (dir: string): void => { for (const f of fs.readdirSync(path.join(RULES_DIR, "data", dir), {withFileTypes: true})) { const at = dir ? `${dir}/${f.name}` : f.name; if (f.isDirectory()) walk(at); else if (f.name.endsWith(".json")) files.push(at); } };
	walk("");
	const known = new Set(shelf.map(t => t.file));
	expect(files.filter(f => !opened.has(f) && !known.has(f) && !LEFT[f])).toEqual([]);
	expect([...known].filter(f => !files.includes(f))).toEqual([]);
});
it("every list in the files of the further kinds is in the Grimoire", async () => {
	const odd: string[] = [];
	for (const f of new Set(MORE.map(m => m[1]))) for (const [k, v] of Object.entries(await readJson(f))) if (Array.isArray(v) && !MORE.some(m => m[1] === f && m[2] === k)) odd.push(`${f}: ${k}`);
	expect(odd).toEqual([]);
});
it("every entry has its facts, and none of them is a slip", () => {
	const bad: string[] = [];
	for (const kind of db.kinds()) for (const e of db.all(kind)) try { for (const [k, v] of facts(db, e)) if (/undefined|\[object|NaN|\{@/.test(v)) bad.push(`${kind} ${e._uid} ${k}: ${v.slice(0, 80)}`); } catch (x) { bad.push(`${kind} ${e._uid}: ${(x as Error).message}`); }
	expect(bad).toEqual([]);
});
describe("the page of a further entry shows all of it", () => {
	for (const kind of [...new Set(MORE.map(m => m[0])), "lore"] as Kind[]) it(kind, () => {
		const bad: Record<string, string[]> = {};
		for (const e of db.all(kind)) {
			// "Ability Checks; Typical Difficulty Classes" is a table and the passage it stands in. The page names both, one after the other
			const page = words(render(Reading, {props: {kind, uid: e._uid}}).body), say = [...String(e.name).split("; "), ...leaves([e.entries, ...[e._page].flat().map(x => (x.name === e.name && x.type !== "statblock" ? {...x, name: undefined} : x))])];
			const lost = [...new Set(say.filter(s => !page.includes(tight(s))))];
			if (lost.length || /undefined|\[object|NaN|\{[@=]/.test(page)) bad[e._uid] = [...lost, ...(page.match(/.{20}(?:undefined|\[object|NaN|\{[@=]).{20}/g) ?? [])].slice(0, 5);
		}
		expect(bad).toEqual({});
	});
});
describe("a chapter shows every word of the book", () => {
	// Eight heaps, so that no single test runs long
	for (let heap = 0; heap < 8; heap++) it(`heap ${heap + 1}`, async () => {
		const bad: Record<string, string[]> = {};
		for (const [i, t] of shelf.entries()) if (i % 8 === heap) {
			const file = await readJson(t.file);
			chaptersOf(file).forEach((chapter: Ent, c: number) => {
				const p = pageAt(t, file, `${t.id}/${c}/0`), page = words(render(Entries, {props: {entries: p.entries}}).body);
				const lost = [...new Set(leaves(chapter.entries ?? chapter.tables ?? chapter).filter(s => !page.includes(tight(s))))];
				const slip = page.match(/.{0,30}(?:undefined|\[object|\{[@=]).{0,30}/g) ?? [];
				if (lost.length || slip.length) bad[`${t.id}/${c}`] = [...lost, ...slip].slice(0, 4);
			});
		}
		expect(bad).toEqual({});
		expect(Object.fromEntries(strange)).toEqual({});
	}, 60000);
});
it("every chapter of every book has a title that can be read", () => {
	const titles = shelf.flatMap(t => t.chapters.map(c => `${t.name}: ${c}`));
	expect(titles.length).toBeGreaterThan(1000);
	expect(titles.filter(t => /undefined|null|: $|: :|\{@/.test(t))).toEqual([]);
});

it("each statement of a book that shows an entry leads to that entry", async () => {
	const lost = new Set<string>();
	const go = (x: any): void => { if (Array.isArray(x)) x.forEach(go); else if (x && typeof x === "object") { if (x.type === "statblock" && !meant(db, x) && !branches(db, x).length) lost.add(`${x.tag ?? x.prop} ${x.name}|${x.source}`); Object.values(x).forEach(go); } };
	for (const t of shelf) go(chaptersOf(await readJson(t.file)));
	// The release's own slip: the DM's screen points at a rule of its own that no list holds. Its passage of that name can be read all the same
	expect([...lost]).toEqual(["variantrule Death Saving Throws|XScreen"]);
});
describe("searching", () => {
	it("a passage is found by words from any place in it, and leads back to its page", async () => {
		const t = shelf.find(x => x.id === "dsotdq")!, file = await readJson(t.file), list = passages(t, file), w = new Words(list.map(p => p.text));
		const hit = w.find(["solamnia"])[0], p = pageAt(t, file, list[hit.row].id);
		expect(leaves(p.entries).join(" ")).toMatch(/Solamnia/);
		expect(p.name).toBe(list[hit.row].name);
		expect(w.around(hit.at, hit.row).hit.toLowerCase().startsWith("solamnia")).toBe(true);
	});
	it("finds the beginnings of words, whole phrases, and curly quotes typed straight", () => {
		const w = new Words(["The dragon’s hoard lies here.", "A snapdragon grows.", "Here be dragons and hoards."]);
		expect(w.find(["dragon's"]).map(h => h.row)).toEqual([0]);
		expect(w.find(["dragon", "hoard"]).map(h => [h.row, h.whole])).toEqual([[0, false], [2, false]]);
		expect(w.find(["be", "dragons"]).map(h => [h.row, h.whole, h.len])).toEqual([[2, true, 10]]);
		expect(w.find(["napdragon"])).toEqual([]);
	});
});
