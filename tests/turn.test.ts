// What a hero can do on a turn, sorted by the text. The expected places were read from the books by hand.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, newCharacter, spellRoll, turnOf, type When} from "../engine/index.ts";
import {whenOf} from "../engine/derive/when.ts";
import type {Db} from "../engine/loader/load.ts";
import {getDb} from "../tools/read-node.ts";
import {scores} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });

describe("one sentence", () => {
	const SAYS: [When | null, string][] = [
		["bonus", "As a Bonus Action, you can use it to regain Hit Points equal to 1d10 plus your Fighter level."],
		["bonus", "On your turn, you can enter a rage as a bonus action."],
		["bonus", "You can expend 1 Focus Point to make two Unarmed Strikes as a Bonus Action."],
		["action", "As a Magic action, you present your Holy Symbol and censure Undead creatures."],
		["action", "Using the device requires your action."],
		["action", "When you take the Attack action on your turn, you can replace one of your attacks with an exhalation of magical energy in either a 15-foot Cone or a 30-foot Line that is 5 feet wide (choose the shape each time)."],
		["reaction", "Starting at 5th level, when an attacker that you can see hits you with an attack, you can use your reaction to halve the attack's damage against you."],
		["reaction", "When an attack roll hits you and its damage includes Bludgeoning, Piercing, or Slashing damage, you can take a Reaction to reduce the attack's total damage against you."],
		["free", "Once per turn, you can deal an extra 1d6 damage to one creature you hit with an attack if you have advantage on the attack roll."],
		["free", "When you are reduced to 0 hit points but not killed outright, you can drop to 1 hit point instead."],
		["free", "On your turn, you can take one additional action, except the Magic action."],
		["check", "You can use your Dexterity modifier instead of your Strength modifier for the attack and damage rolls of your Unarmed Strikes and Monk weapons."],
		// Someone else pays, or nothing is offered at all
		[null, "Each creature can use its reaction to move away."],
		[null, "Once you use this feature, you can't use it again until you finish a Short or Long Rest."],
		[null, "Your walking speed increases by 10 feet."],
		[null, "Whenever you finish a Long Rest, you can replace one of your known forms with another eligible form."],
	];
	for (const [when, s] of SAYS) it(`${when ?? "nothing"}: ${s.slice(0, 70)}`, () => { expect(whenOf(s)).toBe(when); });
});

const hero = (cls: string, n: number, more: any = {}) => {
	const ed = /xphb/.test(cls) ? "2024" as const : "2014" as const;
	return {ed, s: derive({...newCharacter(ed, "t", "2026"), levels: Array.from({length: n}, () => ({cls})), abilities: {method: "dice", scores: scores(10, 16, 14, 18, 16, 10)}, table: {mixed: true}, ...more} as any, db)};
};
const names = (t: ReturnType<typeof turnOf>, when: When) => t.moves.filter(m => m.when === when).map(m => m.name);

describe("whole heroes", () => {
	it("sorts a 2024 Monk's features", () => {
		const {s, ed} = hero("monk|xphb", 5), t = turnOf(s, db, ed);
		expect(names(t, "bonus")).toEqual(expect.arrayContaining(["Bonus Unarmed Strike", "Flurry of Blows", "Patient Defense", "Step of the Wind"]));
		expect(names(t, "reaction")).toEqual(expect.arrayContaining(["Deflect Attacks", "Slow Fall"]));
		expect(names(t, "free")).toEqual(expect.arrayContaining(["Stunning Strike", "Uncanny Metabolism"]));
		// Flurry of Blows is paid from the Focus Points: five at level 5
		expect(t.moves.find(m => m.name === "Flurry of Blows")!.uses).toMatchObject({name: "Focus Points", max: {value: 5}});
	});
	it("lists a wizard's prepared spells, and rituals that only lie in the book as slow", () => {
		const {s, ed} = hero("wizard|phb", 5, {picks: {"wizard|phb:book": ["shield|phb", "fireball|phb", "misty step|phb", "detect magic|phb", "sleep|phb"], "wizard|phb:spells": ["shield|phb", "fireball|phb", "misty step|phb"]}});
		expect(s.spells.filter(x => x.how === "prepared").map(x => x.uid).sort()).toEqual(["fireball|phb", "misty step|phb", "shield|phb"]);
		const t = turnOf(s, db, ed), at = (n: string) => t.spells.find(x => x.spell.ent.name === n);
		// Intelligence 18: 8 + 4 + 3
		expect(at("Fireball")).toMatchObject({when: "action", dc: 15, save: "Dexterity", roll: "8d6 Fire damage"});
		expect(at("Misty Step")!.when).toBe("bonus");
		expect(at("Shield")!.when).toBe("reaction");
		expect(at("Sleep")).toBeUndefined();
		expect(t.slow.map(x => x.ent.name)).toEqual(["Detect Magic"]);
	});
	it("gives cantrips the dice of the hero's level", () => {
		const roll = (uid: string, level: number, mod = 4) => spellRoll(db.need("spell", uid), level, mod);
		expect([1, 5, 11, 17].map(l => roll("fire bolt|xphb", l))).toEqual(["1d10 Fire damage", "2d10 Fire damage", "3d10 Fire damage", "4d10 Fire damage"]);
		expect(roll("cure wounds|xphb", 1)).toBe("2d8 + 4 Hit Points");
		expect(roll("green-flame blade|tce", 5)).toContain("1d8 + 4 Fire damage to secondary creature");
	});
	it("counts dice that only begin at a later level from there on", () => {
		const roll = (uid: string, level: number) => spellRoll(db.need("spell", uid), level, 3);
		// "At 5th level, the melee attack deals an extra 1d8 thunder damage to the target on a hit, and the damage the target takes for moving increases to 2d8."
		expect([1, 4, 5, 11].map(l => roll("booming blade|tce", l))).toEqual(["1d8 Thunder damage on moving", "1d8 Thunder damage on moving", "2d8 Thunder damage on moving, 1d8 Thunder damage on hit", "3d8 Thunder damage on moving, 2d8 Thunder damage on hit"]);
		// "The second creature takes fire damage equal to your spellcasting ability modifier."
		expect([1, 5].map(l => roll("green-flame blade|tce", l))).toEqual(["3 Fire damage to secondary creature", "1d8 + 3 Fire damage to secondary creature, 1d8 Fire damage on hit"]);
		// "the attack deals extra Radiant damage when you reach levels 5 (1d6), 11 (2d6), and 17 (3d6)"
		expect([1, 4, 5, 17].map(l => roll("true strike|xphb", l))).toEqual([undefined, undefined, "1d6 Extra Radiant damage", "3d6 Extra Radiant damage"]);
	});
	it("can say of every spell at every level what it rolls", () => {
		const bad: string[] = [];
		for (const e of db.all("spell")) for (let level = 0; level <= 20; level++) for (const mod of [null, -1, 0, 5]) {
			try { const r = spellRoll(e, level, mod); if (r != null && (!r.trim() || /undefined|NaN|\{|\bnull\b/.test(r))) bad.push(`${e._uid} at level ${level}: "${r}"`); } catch (x) { bad.push(`${e._uid} at level ${level}: ${(x as Error).message}`); }
		}
		expect(bad).toEqual([]);
	});
	it("shows no spell attack for cantrips that swing the weapon", () => {
		const {s, ed} = hero("wizard|xphb", 5, {picks: {"wizard|xphb:cantrips": ["booming blade|tce", "fire bolt|xphb"]}}), t = turnOf(s, db, ed);
		expect(t.spells.find(x => x.spell.uid === "booming blade|tce")).toMatchObject({hit: undefined, weapon: true});
		// Intelligence +4 and Proficiency Bonus +3
		expect(t.spells.find(x => x.spell.uid === "fire bolt|xphb")!.hit!.value).toBe(7);
	});
	it("knows what anyone can do in each edition", () => {
		const common = (cls: string, w: When) => { const {s, ed} = hero(cls, 1); return turnOf(s, db, ed).common.filter(c => c.when === w).map(c => c.ent.name); };
		expect(common("fighter|xphb", "action")).toEqual(expect.arrayContaining(["Attack", "Dash", "Disengage", "Dodge", "Help", "Hide", "Influence", "Magic", "Ready", "Search", "Study", "Utilize"]));
		expect(common("fighter|phb", "action")).toEqual(expect.arrayContaining(["Attack", "Dash", "Disengage", "Dodge", "Help", "Hide", "Ready", "Search", "Use an Object"]));
		expect(common("fighter|xphb", "reaction")).toContain("Opportunity Attack");
	});
});
