// What magic items do to the sheet. Every number is worked out by hand from the heroes below and the item's own words.
// The fighter of 2024, level 5: Strength 16 (+3), Dexterity 14 (+2), Constitution 14 (+2), Intelligence 10, Wisdom 12 (+1), Charisma 8 (-1), Proficiency Bonus 3.
// The wizard of 2024, level 5: Strength 10, Dexterity 14 (+2), Constitution 14 (+2), Intelligence 16 (+3), Wisdom 12 (+1), Charisma 12 (+1), Proficiency Bonus 3.
import {describe, expect, it} from "vitest";
import {damageText, derive, newCharacter, type Attack, type Character, type Sheet} from "../engine/index.ts";
import {ITEMS} from "../engine/rules/items.ts";
import {itemLines} from "../engine/derive/worn.ts";
import {scores} from "./helpers.ts";
import {getDb} from "../tools/read-node.ts";

const db = await getDb();

const make = (cls: string, level: number, s: ReturnType<typeof scores>): Character => ({...newCharacter("2024", "x", ""), species: "human|xphb", levels: Array.from({length: level}, () => ({cls})), abilities: {method: "dm", scores: s}, table: {mixed: true}});
const FIGHTER = make("fighter|xphb", 5, scores(16, 14, 14, 10, 12, 8)), WIZARD = make("wizard|xphb", 5, scores(10, 14, 14, 16, 12, 12));
/** The sheet with these things on. A star after the name leaves it unattuned. */
function wears (c: Character, uids: string[], more: Partial<Character> = {}): Sheet {
	const own = uids.map(u => u.replace(/\*$/, ""));
	return derive({...c, ...more, gear: own.map(uid => ({uid, qty: 1})), attuned: uids.filter(u => !u.endsWith("*"))}, db);
}
const attack = (s: Sheet, name: string): Attack => { const a = s.attacks.find(x => x.name === name); if (!a) throw new Error(`No "${name}": ${s.attacks.map(x => x.name).join(", ")}`); return a; };
const hits = (a: Attack) => [a.hit.value, ...a.damage.map(d => `${d.label}: ${damageText(d)} ${d.type}${d.more ? ` + ${d.more}` : ""}`), ...a.extras.map(x => `${x.dice} ${x.type} ${x.when}`)];
const notes = (s: Sheet, on: string) => s.notes.filter(n => n.on === on).map(n => n.text);
const cast = (s: Sheet) => [s.casters[0].attack.value, s.casters[0].dc.value];
const save = (s: Sheet, a: string) => s.saves.find(x => x.ability === a)!.num.value;
const skill = (s: Sheet, n: string) => s.skills.find(x => x.name === n)!.num.value;
const resists = (s: Sheet) => s.resist.map(x => x.type).sort();
const cannot = (s: Sheet) => s.defenses.map(x => `${x.kind} ${x.type}`).sort();
const speeds = (s: Sheet) => Object.fromEntries(s.speeds.map(x => [x.name, x.num.value]));

describe("what is always there while an item is worn", () => {
	it("adds to Armor Class and to every saving throw", () => {
		// "You gain a +1 bonus to Armor Class and saving throws while wearing this ring."
		const s = wears(FIGHTER, ["ring of protection|xdmg", "cloak of protection|xdmg"]), bare = wears(FIGHTER, []);
		expect(s.ac.value - bare.ac.value).toBe(2);
		expect(save(bare, "str")).toBe(6); // +3 Strength, +3 proficiency
		expect([save(s, "str"), save(s, "int")]).toEqual([8, 2]);
	});
	it("counts only what is attuned", () => {
		expect(wears(FIGHTER, ["ring of protection|xdmg*"]).ac.value).toBe(wears(FIGHTER, []).ac.value);
		expect(resists(wears(FIGHTER, ["ring of fire resistance|dmg*"]))).toEqual([]);
	});
	it("counts bracers of defense only without armor and shield", () => {
		// 10 + 2 Dexterity + 2; chain mail is 16 and the bracers fall silent
		expect(wears(FIGHTER, ["bracers of defense|xdmg"]).ac.value).toBe(14);
		expect(wears(FIGHTER, ["bracers of defense|xdmg", "chain mail|xphb"]).ac.value).toBe(16);
	});
	it("gives a robe of the archmagi its Armor Class, spell numbers and Advantage", () => {
		// 15 + 2 Dexterity; +2 on top of 3 + 3 and 8 + 3 + 3
		const s = wears(WIZARD, ["robe of the archmagi|xdmg"]);
		expect(s.ac.value).toBe(17);
		expect(cast(s)).toEqual([8, 16]);
		expect(notes(s, "saves")).toContain("Advantage on saving throws against spells and other magical effects");
	});
	it("gives wands and rods to the spells they are for, and to nobody else's", () => {
		expect(cast(wears(WIZARD, ["+2 wand of the war mage|xdmg"]))).toEqual([8, 14]); // attack rolls only
		expect(cast(wears(WIZARD, ["+2 rod of the pact keeper|xdmg"]))[1]).toBe(14); // "the saving throw DCs of your Warlock spells"
	});
	it("sets a score that is lower, and leaves a higher one alone", () => {
		expect(wears(FIGHTER, ["belt of hill giant strength|xdmg"]).abilities.str.score.value).toBe(21);
		expect(wears(FIGHTER, ["gauntlets of ogre power|xdmg", "belt of hill giant strength|xdmg"]).abilities.str.score.value).toBe(21);
		expect(wears(FIGHTER, ["headband of intellect|xdmg"]).abilities.int.score.value).toBe(19);
	});
	it("raises a score, but not above the item's own limit", () => {
		// Constitution 14 + 2, and with it a Hit Point more on each of five levels
		const bare = wears(FIGHTER, []), s = wears(FIGHTER, ["ioun stone, fortitude|xdmg"]);
		expect(s.abilities.con.score.value).toBe(16);
		expect(s.hp.value - bare.hp.value).toBe(5);
		expect(wears({...FIGHTER, abilities: {method: "dm", scores: scores(16, 14, 20, 10, 12, 8)}}, ["ioun stone, fortitude|xdmg"]).abilities.con.score.value).toBe(20);
	});
	it("adds dice and changes the kind of damage", () => {
		// +3 Strength, +3 proficiency. "While the sword is ablaze, it deals an extra 2d6 Fire damage"
		expect(hits(attack(wears(FIGHTER, ["frost brand longsword|xdmg"]), "Frost Brand Longsword"))).toEqual([6, "One hand: 1d8 + 3 Slashing + 1d6 Cold", "Two hands: 1d10 + 3 Slashing + 1d6 Cold"]);
		expect(hits(attack(wears(FIGHTER, ["sun blade|xdmg"]), "Sun Blade"))).toEqual([8, "One hand: 1d8 + 5 Radiant", "Two hands: 1d10 + 5 Radiant", "1d8 Radiant against an Undead"]);
		expect(hits(attack(wears(FIGHTER, ["dwarven thrower|xdmg"], {species: "dwarf|xphb"}), "Dwarven Thrower"))).toEqual([9, "One hand: 1d8 + 6 Bludgeoning", "Two hands: 1d10 + 6 Bludgeoning", "Thrown: 1d8 + 6 Bludgeoning + 1d8 Force", "2d8 Force when thrown, against a Giant"]);
	});
	it("treats a magic weapon as the plain one it is", () => {
		const s = wears({...FIGHTER, picks: {"fighter|xphb:mastery": ["longsword|xphb", "spear|xphb", "flail|xphb"]}}, ["+1 longsword|xdmg"]);
		expect(attack(s, "+1 Longsword")).toMatchObject({trained: true, mastery: {name: "Sap", known: true}});
		expect(attack(s, "+1 Longsword").hit.value).toBe(7);
	});
	it("doesn't count what lasts only for a while or helps somebody else", () => {
		const bare = wears(FIGHTER, []);
		for (const uid of ["winged boots|xdmg", "wings of flying|xdmg", "boots of speed|xdmg", "rod of alertness|xdmg", "war horn of valor|bgg", "nimbus coronet|bgg", "flying chariot|mot", "potion of fire resistance|xdmg", "potion of giant strength (hill)|xdmg"]) {
			const s = wears(FIGHTER, [uid]);
			expect([uid, s.ac.value, s.speed.value, speeds(s), resists(s), cannot(s), s.abilities.str.score.value]).toEqual([uid, bare.ac.value, 30, {}, [], [], 16]);
		}
	});
});

describe("items that ask something", () => {
	it("a manual counts once it has been read", () => {
		const uid = "manual of bodily health|xdmg", id = `item:${uid}:read`;
		expect(wears(FIGHTER, [uid]).choices.find(c => c.id === id)).toMatchObject({optional: true});
		expect(wears(FIGHTER, [uid]).abilities.con.score.value).toBe(14);
		expect(wears(FIGHTER, [uid], {picks: {[id]: ["yes"]}}).abilities.con.score.value).toBe(16);
	});
	it("a ring of elemental command wakes once its bearer has helped slay an elemental", () => {
		const uid = "ring of fire elemental command|dmg", woken = {picks: {[`item:${uid}:slain`]: ["yes"]}};
		expect([resists(wears(FIGHTER, [uid])), cannot(wears(FIGHTER, [uid]))]).toEqual([["Fire"], []]);
		expect(cannot(wears(FIGHTER, [uid], woken))).toEqual(["immune Fire"]);
		const air = "ring of air elemental command|dmg";
		expect(speeds(wears(FIGHTER, [air], {picks: {[`item:${air}:slain`]: ["yes"]}}))).toEqual({Fly: 30});
		expect(speeds(wears(FIGHTER, [air]))).toEqual({});
	});
	it("living gloves count proficiency twice", () => {
		const uid = "living gloves|erlw";
		expect(skill(wears(WIZARD, [uid]), "Sleight of Hand")).toBe(2);
		expect(skill(wears(WIZARD, [uid], {picks: {[`item:${uid}:proficiency`]: ["skill:sleight of hand"]}}), "Sleight of Hand")).toBe(8); // +2, twice +3
	});
	it("a book of vile darkness gives with one hand and takes with the other", () => {
		const uid = "book of vile darkness|xdmg", s = wears(WIZARD, [uid], {picks: {[`item:${uid}:read`]: ["yes"], [`item:${uid}:up`]: ["int"], [`item:${uid}:down`]: ["str"]}});
		expect([s.abilities.int.score.value, s.abilities.str.score.value]).toEqual([18, 8]);
		expect(cast(s)).toEqual([7, 15]);
	});
	it("a talisman of pure good helps good clerics and paladins only", () => {
		const cleric = make("cleric|xphb", 5, scores(10, 12, 14, 10, 16, 12)), uid = "talisman of pure good|dmg";
		const as = (alignment: string) => cast(wears(cleric, [uid], {details: {...cleric.details, alignment}}))[0];
		expect([as("Lawful Good"), as("Lawful Evil")]).toEqual([8, 6]);
	});
	it("a resistance chosen anew after each Long Rest is offered as such", () => {
		const uid = "wyrmreaver gauntlets|bgg", id = `item:${uid}:resist`, s = wears(FIGHTER, [uid], {picks: {[id]: ["cold"]}});
		expect(resists(s)).toEqual(["Cold"]);
		expect(s.choices.find(c => c.id === id)!.swap).toMatchObject({when: "rest"});
		expect(attack(s, "Unarmed Strike").damage[0].more).toBe("1d6 Force");
	});
});

describe("items that lean on who bears them, or on each other", () => {
	it("belt of dwarvenkind: more for those who are no dwarves", () => {
		const man = wears(FIGHTER, ["belt of dwarvenkind|xdmg"]), dwarf = wears({...FIGHTER, species: "dwarf|xphb"}, ["belt of dwarvenkind|xdmg"]);
		expect([man.abilities.con.score.value, dwarf.abilities.con.score.value]).toEqual([16, 16]);
		expect([man.senses.map(x => x.num.value), dwarf.senses.map(x => x.num.value)]).toEqual([[60], [120]]);
		expect(resists(man)).toEqual(["Poison"]);
	});
	it("hammer of thunderbolts: 2024 needs the belt of a giant, 2014 raises any Strength", () => {
		expect(wears(FIGHTER, ["hammer of thunderbolts|xdmg"]).abilities.str.score.value).toBe(16);
		expect(wears(FIGHTER, ["belt of fire giant strength|xdmg", "hammer of thunderbolts|xdmg"]).abilities.str.score.value).toBe(29);
		expect(wears(FIGHTER, ["belt of storm giant strength|xdmg", "hammer of thunderbolts|xdmg"]).abilities.str.score.value).toBe(30); // 29 + 4, at most 30
		expect(wears(FIGHTER, ["hammer of thunderbolts|dmg"]).abilities.str.score.value).toBe(20);
	});
	it("a dragon mask turns a second resistance into immunity", () => {
		expect(cannot(wears(FIGHTER, ["red dragon mask|rotos"]))).toEqual([]);
		expect(cannot(wears(FIGHTER, ["red dragon mask|rotos", "ring of fire resistance|xdmg"]))).toEqual(["immune Fire"]);
	});
	it("Hazirawn hits harder for the one it is attuned to", () => {
		// +3 Strength, +3 proficiency, +1; attuned +2 and 2d6 instead of 1d6
		expect(hits(attack(wears(FIGHTER, ["hazirawn|hotdq*"]), "Hazirawn"))).toEqual([7, "Two hands: 2d6 + 4 Slashing + 1d6 Necrotic"]);
		expect(hits(attack(wears(FIGHTER, ["hazirawn|hotdq"]), "Hazirawn"))).toEqual([8, "Two hands: 2d6 + 5 Slashing + 2d6 Necrotic"]);
	});
	it("a rod of lordly might is a mace, an axe, a spear and a burning sword", () => {
		const s = wears(FIGHTER, ["rod of lordly might|xdmg"]);
		expect(hits(attack(s, "Rod of Lordly Might"))).toEqual([9, "One hand: 1d6 + 6 Bludgeoning"]);
		expect(hits(attack(s, "Rod of Lordly Might (battleaxe)"))).toEqual([9, "One hand: 1d8 + 6 Slashing", "Two hands: 1d10 + 6 Slashing"]);
		expect(hits(attack(s, "Rod of Lordly Might (longsword)"))).toEqual([6, "One hand: 1d8 + 3 Slashing + 2d6 Fire", "Two hands: 1d10 + 3 Slashing + 2d6 Fire"]);
		expect(new Set(s.attacks.map(a => a.id)).size).toBe(s.attacks.length);
	});
	it("bracers of archery teach the bow, also to a wizard", () => {
		const bow = (uids: string[]) => attack(wears(WIZARD, uids), "Longbow");
		expect([bow(["longbow|xphb"]).trained, bow(["longbow|xphb"]).hit.value]).toEqual([false, 2]);
		expect(hits(bow(["longbow|xphb", "bracers of archery|xdmg"]))).toEqual([5, "Shot: 1d8 + 4 Piercing"]);
	});
	it("a grimoire infinitus prepares more spells", () => {
		const n = (uid?: string) => wears(WIZARD, uid ? [uid] : []).casters[0].prepared;
		expect(n()).toBe(9); // Wizard table, level 5
		expect([n("grimoire infinitus (dormant)|egw"), n("grimoire infinitus (awakened)|egw"), n("grimoire infinitus (exalted)|egw")]).toEqual([10, 11, 12]);
	});
	it("a shield of the tortoise halves the speed", () => { expect(wears(FIGHTER, ["shield of the tortoise|bmt"]).speed.value).toBe(15); });
});

it("every item can be worn by everybody without an error, and no choice comes twice", () => {
	const all = db.all("item").filter(x => !x._isGroup && !x._isVariant);
	for (const hero of [FIGHTER, WIZARD]) for (let from = 0; from < all.length; from += 20) {
		const some = all.slice(from, from + 20).map(i => i._uid), s = wears(hero, some);
		const ids = s.choices.map(c => c.id);
		expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
		for (const n of [s.ac, s.hp, s.speed, s.initiative, ...s.saves.map(x => x.num), ...s.skills.map(x => x.num), ...s.attacks.map(a => a.hit)]) expect(Number.isFinite(n.value), some.join()).toBe(true);
		expect(new Set(s.attacks.map(a => a.id)).size).toBe(s.attacks.length);
	}
}, 120_000);
it("what a rule leaves to the reader is a sentence the reader understands but doubts", () => {
	for (const r of ITEMS) for (const q of r.holds ?? []) {
		const l = itemLines(db.need("item", r.uid), {db, coreSource: "xphb"}).find(x => x.s.full.includes(q));
		expect([r.uid, q, !!l?.effects, l?.doubt]).toEqual([r.uid, q, true, true]);
	}
});
