// Words of the game, looking ahead over 20 levels, and laying two cards side by side.
import {beforeAll, describe, expect, it} from "vitest";
import {addTerms, derive, glossary, lookUp, newCharacter, TERM_BOOKS, type Db} from "../engine/index.ts";
import {getDb, readJson} from "../tools/read-node.ts";
import {ahead, classOf, names} from "../ui/src/lib/ahead.ts";
import {sideFacts} from "../ui/src/lib/facts.ts";
import {pieces} from "../ui/src/lib/rich.ts";

let db: Db;
beforeAll(async () => {
	db = await getDb();
	addTerms(db, Object.fromEntries(await Promise.all(Object.entries(TERM_BOOKS).map(async ([k, f]) => [k, await readJson(f)]))) as any);
});

describe("words of the game", () => {
	it("explains each word in the hero's own edition", () => {
		for (const [ed, src] of [["2014", /\|(?:phb|mm|dmg)$/], ["2024", /\|(?:xphb|xdmg)$/]] as const) {
			const g = glossary(db, ed);
			expect(g.length).toBeGreaterThan(100);
			for (const w of g) { expect(w.uid, w.name).toMatch(src); expect(JSON.stringify(db.need(w.kind, w.uid).entries).length, w.name).toBeGreaterThan(30); }
		}
	});
	it("knows the conditions, actions and rules a turn is made of", () => {
		for (const w of ["Blinded", "Charmed", "Deafened", "Exhaustion", "Frightened", "Grappled", "Incapacitated", "Invisible", "Paralyzed", "Petrified", "Poisoned", "Prone", "Restrained", "Stunned", "Unconscious", "Dash", "Dodge", "Disengage", "Help", "Hide", "Ready",
			"Advantage", "Disadvantage", "Armor Class", "Hit Points", "Temporary Hit Points", "Initiative", "Speed", "Concentration", "Opportunity Attack", "Bonus Action", "Reaction", "Short Rest", "Long Rest", "Death Saving Throw", "Cover", "Difficult Terrain", "Saving Throw", "Proficiency Bonus", "Spell Slot", "Hit Dice", "Stable"])
			for (const ed of ["2014", "2024"] as const) expect(lookUp(db, ed, w), `${ed} ${w}`).toBeTruthy();
	});
	it("links a word once per paragraph and changes no letter of the text", () => {
		const s = "While prone, you have disadvantage on attack rolls. A prone creature can stand up.";
		const l = pieces(s, db, "2014");
		expect(l.map((x: any) => x.text ?? x.t ?? x).join("")).toBe(s);
		expect(l.filter((x: any) => /prone/i.test(x.text ?? x.t ?? "") && x.uid).length).toBe(1);
	});
});

describe("levels 1 to 20", () => {
	it("brings every feature of every class and subclass exactly at its level", () => {
		const bad: string[] = [];
		for (const cls of db.all("class").filter(c => c.classFeatures)) {
			const l = ahead(db, cls);
			const want = db.all("classFeature").filter(f => f.className === cls.name && f.classSource === cls.source && !f._isStub);
			const listed = new Set((cls.classFeatures as any[]).map(r => String(typeof r === "string" ? r : r.classFeature).split("|")[0].toLowerCase()));
			for (const f of want.filter(x => listed.has(x.name.toLowerCase()))) if (!l[f.level - 1].gains.some(g => g.name === f.name)) bad.push(`${cls._uid} ${f.level}: ${f.name}`);
		}
		for (const sub of db.all("subclass").filter(x => x.subclassFeatures?.length)) {
			const l = ahead(db, classOf(db, sub), sub), own = l.flatMap(x => x.gains.filter(g => g.sub));
			if (!own.length) bad.push(`${sub._uid}: nothing of its own`);
			for (const g of own) if (!g.entries?.length) bad.push(`${sub._uid}: ${g.name} has no text`);
		}
		expect(bad).toEqual([]);
	});
	it("says which book an optional feature is from and what it replaces", () => {
		expect(ahead(db, db.need("class", "barbarian|xphb"))[2].gains.find(g => g.name === "Totems")?.optional).toMatch(/^optional, from .*Warcraft.*, instead of Primal Knowledge$/);
		const asked = (edition: "2014" | "2024", uid: string) => derive({...newCharacter(edition, "x", "2026-01-01"), levels: Array.from({length: 4}, () => ({cls: uid}))} as any, db).choices.find(c => c.id.endsWith(":variants"))?.ask;
		expect(asked("2024", "barbarian|xphb")).toMatch(/Warcraft/);
		expect(asked("2014", "barbarian|phb")).toMatch(/^Extra features from Tasha's Cauldron of Everything\./);
	});
	it("matches the 2024 Fighter's table", () => {
		const l = ahead(db, db.need("class", "fighter|xphb"));
		expect(names(l[0])).toBe("Fighting Style, Second Wind, Weapon Mastery");
		expect(names(l[1])).toBe("Action Surge, Tactical Mind");
		expect(names(l[4])).toBe("Extra Attack, Tactical Shift");
		expect(l[4].table).toContain("Proficiency Bonus +3");
	});
});

it("compares the same questions for two cards of one kind", () => {
	for (const [k, a, b] of [["class", "fighter|xphb", "wizard|xphb"], ["species", "elf|xphb", "dwarf|xphb"], ["spell", "fireball|xphb", "lightning bolt|xphb"], ["item", "longsword|xphb", "greataxe|xphb"], ["feat", "alert|xphb", "tough|xphb"]] as const) {
		const [x, y] = [sideFacts(db, db.need(k, a)), sideFacts(db, db.need(k, b))];
		expect(x.length, k).toBeGreaterThan(0);
		expect(x.some(([label]) => y.some(([l]) => l === label)), k).toBe(true);
	}
	const facts = Object.fromEntries(sideFacts(db, db.need("spell", "fireball|xphb")));
	expect(JSON.stringify(facts)).toMatch(/150 feet/);
});
