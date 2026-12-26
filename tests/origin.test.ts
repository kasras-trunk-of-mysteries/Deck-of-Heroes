// "Customizing Your Origin" (Tasha's Cauldron of Everything), with the examples the book itself gives.
import {beforeAll, expect, it} from "vitest";
import {ABILITIES, derive, newCharacter, type Character, type Db, type Sheet} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {choice, fill, scores, twice} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (species: string, picks: Record<string, string[]> = {}, origin = true): Character => ({
	...newCharacter("2014", "x", ""), species, levels: [{cls: "wizard|phb"}], abilities: {method: "array", scores: scores(10, 10, 10, 10, 10, 10)}, picks, table: {origin},
});
const lineage = (base: string, name: string) => db.all("species").find(s => s._versionBase === undefined && s.name === `${base} (${name})` || (s.name.includes(name) && s.source === "PHB" && s.name.includes(base)))!;
const at = (s: Sheet) => ABILITIES.map(a => s.abilities[a].score.value).join(" ");

it("a dwarf's Constitution +2 and Wisdom +1 become Intelligence +2 and Charisma +1", () => {
	const dwarf = lineage("Dwarf", "Hill")._uid;
	expect(at(derive(hero(dwarf), db))).toBe("10 10 12 10 11 10");
	const s = derive(hero(dwarf, {"sp:own": ["ability"], "sp:own:ability": ["int"], "sp:own:ability1": ["cha"]}), db);
	expect(at(s)).toBe("10 10 10 12 10 11");
	// "you can't apply those increases to the same ability score"
	expect(choice(s, "sp:own:ability1").options.map(o => o.id)).not.toContain("int");
});
it("a high elf trades the longsword for an instrument, Perception for Performance, and Elvish for Sylvan", () => {
	const elf = lineage("Elf", "High")._uid;
	const plain = derive(hero(elf), db);
	expect(plain.weapons.map(w => w.name)).toContain("Longsword");
	const s = derive(hero(elf, {"sp:own": ["weapon:longsword|phb", "skill:perception", "language:elvish"], "sp:own:training": ["lute|phb"], "sp:own:skill": ["performance"], "sp:own:language": ["Sylvan"]}), db);
	expect(s.weapons.map(w => w.name)).not.toContain("Longsword");
	expect(s.weapons.map(w => w.name)).toContain("Shortsword");
	expect(s.tools.map(t => t.name)).toContain("Lute");
	expect(s.skills.find(k => k.name === "Performance")!.trained).toBeTruthy();
	expect(s.skills.find(k => k.name === "Perception")!.trained).toBeFalsy();
	expect(s.languages.map(l => l.name)).toEqual(expect.arrayContaining(["Common", "Sylvan"]));
	expect(s.languages.map(l => l.name)).not.toContain("Elvish");
	// Longswords are martial, so a martial weapon may take their place
	expect(choice(s, "sp:own:training").options.map(o => o.label)).toEqual(expect.arrayContaining(["Greatsword", "Dagger", "Lute"]));
});
it("a simple weapon or tool can't become a martial weapon", () => {
	const dwarf = lineage("Dwarf", "Hill")._uid;
	const s = derive(hero(dwarf, {"sp:own": ["weapon:handaxe|phb"]}), db);
	const names = choice(s, "sp:own:training2").options.map(o => o.label);
	expect(names).toEqual(expect.arrayContaining(["Dagger", "Lute"]));
	expect(names).not.toContain("Greatsword");
});
it("nothing changes unless the table uses the rule", () => {
	for (const e of db.all("species").filter(s => s.source === "PHB")) {
		const off = derive(hero(e._uid, {}, false), db), on = derive(hero(e._uid), db);
		expect(off.choices.some(c => c.id.startsWith("sp:own"))).toBe(false);
		expect(at(on)).toBe(at(off));
	}
});
it("every species can swap everything it brings, and its increases still add up to the same", () => {
	let n = 0;
	for (const e of db.all("species").filter(s => s.ability && s.edition !== "one")) {
		const base = {...hero(e._uid), table: {origin: true, mixed: true}};
		const own = derive(base, db).choices.find(c => c.id === "sp:own");
		if (!own) continue;
		n++;
		const plain = fill(base, db).sheet, s = fill({...base, picks: {"sp:own": own.options.map(o => o.id)}}, db).sheet;
		const total = (x: Sheet) => ABILITIES.reduce((t, a) => t + x.abilities[a].score.parts.filter(p => p.src?.kind === "species").reduce((n, p) => n + p.value, 0), 0);
		expect(total(plain), e._uid).not.toBe(0);
		expect(total(s), e._uid).toBe(total(plain));
		expect(twice(s)).toEqual([]);
	}
	expect(n).toBeGreaterThan(100);
}, 180_000);
