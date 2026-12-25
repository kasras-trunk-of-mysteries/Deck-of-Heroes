// What the Dungeon Master may open, and what a campaign's setting brings along. Worked out by hand from the texts.
import {describe, expect, it} from "vitest";
import {beyond, closed, derive, newCharacter, trinketsFor, type Character, type Choice, type Sheet} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

const db = await getDb();
const scores = {str: 8, dex: 14, con: 13, int: 10, wis: 12, cha: 15};
const hero = (n: number, more: Partial<Character> = {}, cls = "sorcerer|phb"): Character => ({...newCharacter(/xphb/.test(cls) ? "2024" : "2014", "t", "Test"), levels: Array.from({length: n}, () => ({cls})), species: "human|phb", background: "mage of high sorcery|dsotdq",
	abilities: {method: "array", scores}, ...more});
const ask = (s: Sheet, id: string): Choice => { const c = s.choices.find(c => c.id === id); if (!c) throw new Error(`no choice ${id}: ${s.choices.map(c => c.id).join(", ")}`); return c; };
const open = (c: Choice) => c.options.filter(o => !o.blocked).map(o => o.label);
const krynn = (moon: string, more: Record<string, string[]> = {}, dm?: Character["dm"], n = 7) => hero(n, {picks: {world: ["dragonlance"], "bg:feat:spells": [moon], ...more}, ...(dm ? {dm} : {})});

describe("a Mage of High Sorcery", () => {
	it("may join the order of the moon that was chosen, and no other", () => {
		for (const [moon, robes] of [["nuitari", "Black"], ["lunitari", "Red"], ["solinari", "White"]]) {
			const c = ask(derive(krynn(moon), db), "world:feat4");
			expect(open(c).filter(l => /^Adept/.test(l))).toEqual([`Adept of the ${robes} Robes`]);
		}
	});
	it("gets everything the red robes give", () => {
		const s = derive(krynn("lunitari", {"world:feat4": ["adept of the red robes|dsotdq"]}), db);
		// "You learn one 2nd-level spell of your choice. The 2nd-level spell must be from the illusion or transmutation school of magic."
		const c = s.choices.find(c => c.id.startsWith("world:feat4") && c.options.some(o => o.kind === "spell"))!;
		const spells = c.options.filter(o => !o.blocked).map(o => db.need("spell", o.uid ?? o.id));
		expect(spells.length).toBeGreaterThan(10);
		expect(new Set(spells.map(x => `${x.level}${x.school}`))).toEqual(new Set(["2I", "2T"]));
		// "a number of times equal to your proficiency bonus": +3 at level 7
		expect(s.resources.find(l => /Magical Balance/.test(l.name))!.max.value).toBe(3);
	});
	it("can't take a feat of the fourth level before it", () => expect(derive(krynn("lunitari", {}, undefined, 3), db).choices.some(c => c.id === "world:feat4")).toBe(false));
});

describe("languages", () => {
	it("offers Ansalon's own, and the rare ones with the DM's word", () => {
		const c = ask(derive(krynn("lunitari"), db), "bg:language");
		for (const l of ["Solamnic", "Khur", "Abanasinian"]) expect(open(c)).toContain(l);
		const draconic = c.options.find(o => o.label === "Draconic")!;
		expect(draconic).toMatchObject({askDm: true});
		expect(draconic.blocked).toMatch(/DM's permission/);
	});
	it("speaks Draconic once the DM allows it", () => {
		const s = derive(krynn("lunitari", {"bg:language": ["Draconic", "Goblin"]}, {allow: ["bg:language>Draconic"]}), db);
		expect(ask(s, "bg:language").picked).toEqual(["Draconic", "Goblin"]);
		expect(ask(s, "bg:language").lost ?? []).toEqual([]);
		expect(JSON.stringify(s.languages)).toContain("Draconic");
	});
	it("keeps the Player's Handbook's own list where no world is chosen", () => {
		const c = ask(derive(hero(1, {background: "sage|phb"}), db), "bg:language");
		// The standard languages of the Player's Handbook, without Common, which every hero speaks
		for (const l of ["Dwarvish", "Elvish", "Giant", "Gnomish", "Goblin", "Halfling", "Orc"]) expect(open(c)).toContain(l);
		expect(open(c)).not.toContain("Solamnic");
	});
	it("trades a species' language in Dragonlance", () => expect(ask(derive(krynn("lunitari"), db), "world:exchange").optional).toBe(true));
});

describe("the DM's word", () => {
	it("opens a feat that is closed", () => {
		const id = "adept of the white robes|dsotdq", shut = derive(krynn("lunitari", {"world:feat4": [id]}), db), given = derive(krynn("lunitari", {"world:feat4": [id]}, {allow: [`world:feat4>${id}`]}), db);
		expect(ask(shut, "world:feat4").picked).toEqual([]);
		expect(ask(given, "world:feat4").picked).toEqual([id]);
		expect(given.features.map(f => f.name)).toContain("Adept of the White Robes");
	});
	it("gives a spell from another class's list, and one more than the rules", () => {
		const base = hero(1, {background: "sage|phb"}), c = derive(base, db).choices.find(c => /spells$/.test(c.id) && c.options.some(o => o.id === "sleep|phb"))!;
		expect(c.count).toBe(2);
		expect(c.options.some(o => o.id === "cure wounds|phb")).toBe(false);
		const more = beyond(db, c, e => !closed(db, e, base));
		expect(more.map(o => o.id)).toContain("cure wounds|phb");
		const picks = {[c.id]: ["sleep|phb", "shield|phb", "cure wounds|phb"]};
		// Without the DM's word the third one is refused
		expect(ask(derive({...base, picks}, db), c.id).picked).not.toContain("cure wounds|phb");
		const s = derive({...base, picks, dm: {allow: [`${c.id}>cure wounds|phb`], num: {[`count:${c.id}`]: 1}}}, db);
		expect(ask(s, c.id).picked).toEqual(["sleep|phb", "shield|phb", "cure wounds|phb"]);
		expect(s.spells.map(x => x.uid)).toContain("cure wounds|phb");
	});
	it("lets a hero attune to an item made for others", () => {
		const c = hero(5, {background: "sage|phb", gear: [{uid: "holy avenger|dmg", qty: 1}]}), key = Object.keys(c.gear)[0] && c.gear[0].uid;
		expect(derive(c, db).attunement.items.find(a => a.uid === key)!.blocked).toBeTruthy();
		const a = derive({...c, dm: {allow: [`attune>${key}`]}}, db).attunement.items.find(a => a.uid === key)!;
		expect([a.blocked, !!a.allowed]).toEqual([undefined, true]);
	});
});

describe("trinkets", () => {
	it("come from the table of the background first, and every roll finds a line", () => {
		const t = trinketsFor(db, krynn("lunitari"));
		expect(t[0].name).toMatch(/Mage of High Sorcery/);
		for (const x of t) { const sides = Number(x.die.replace(/^1?d/, "")); for (let n = 1; n <= sides; n++) expect(x.rows.filter(r => r.on[0] <= n && n <= r.on[1]), `${x.name} ${n}`).toHaveLength(1); }
	});
});
