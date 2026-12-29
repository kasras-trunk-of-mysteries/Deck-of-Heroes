// Weapons that stand in no list of gear, because a feature makes them, can be tapped like any other: each needs a text to show.
import {beforeAll, expect, it} from "vitest";
import {derive, itemAt, keyOf, newCharacter, textBits, type Db} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (edition: "2014" | "2024", cls: string, level: number, sub: string, more = {}) => derive({...newCharacter(edition, "t", "T"), levels: Array.from({length: level}, () => ({cls})), picks: {[`${cls}:subclass`]: [sub]}, ...more} as any, db);
/** Every attack with something to tap leads to an entry with words in it. */
const texts = (s: ReturnType<typeof derive>) => new Map(s.attacks.filter(a => a.uid).map(a => { const e = s.gear.find(g => g.key === a.uid)?.ent ?? s.shaped.find(x => keyOf(x) === a.uid) ?? itemAt(db, a.uid!); expect(e, a.name).toBeTruthy(); return [a.name, textBits(e!.entries).map(x => x.text).join(" ")]; }));

it("a Soulknife's blade shows the feature it comes from", () => {
	expect(texts(hero("2014", "rogue|phb", 3, "soulknife|rogue|phb|tce")).get("Psychic Blade")).toContain("shimmering blades of psychic energy");
	// One level earlier there is no blade
	expect(texts(hero("2014", "rogue|phb", 2, "soulknife|rogue|phb|tce")).has("Psychic Blade")).toBe(false);
});
it("a bite shows its own trait and not the whole species", () => {
	const t = texts(hero("2014", "fighter|phb", 1, "", {species: "dhampir|vrgr"})).get("Vampiric Bite")!;
	expect(t).toContain("fanged bite is a natural weapon"); expect(t).not.toContain("Spider Climb");
});
it("every subclass at level 20 has a text for each of its attacks", () => {
	let made = 0;
	for (const sub of db.all("subclass")) {
		const cls = `${sub.className}|${sub.classSource}`.toLowerCase();
		if (!db.get("class", cls)) continue;
		const s = hero(sub.classSource === "XPHB" ? "2024" : "2014", cls, 20, sub._uid);
		texts(s); made += s.shaped.length;
		for (const e of s.shaped) expect(textBits(e.entries).length, e.name).toBeGreaterThan(0);
	}
	expect(made).toBeGreaterThan(8);
}, 120000);
