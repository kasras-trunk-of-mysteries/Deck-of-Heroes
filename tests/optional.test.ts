// Optional rules of a table. Every number is worked out from the text of the rule by hand.
import {expect, test} from "vitest";
import {derive, halfSlots, longRest, newCharacter, newPlay, pools, rulesToRead, ruleText, shortRest, TABLE_RULES, type Character, type Play} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

const db = await getDb();
const hero = (classes: [string, number][], rules: string[], more: Partial<Character> = {}): Character => ({...newCharacter("2014", "t", "Test"), levels: classes.flatMap(([cls, n]) => Array.from({length: n}, () => ({cls}))), species: "human|phb", background: "soldier|phb",
	abilities: {method: "dm", final: true, scores: {str: 15, dex: 14, con: 14, int: 13, wis: 12, cha: 8}}, table: {rules}, ...more});
const sheet = (c: Character) => derive(c, db);
const fresh = (more: Partial<Play> = {}): Play => ({...newPlay("t", "2026-01-01"), ...more});
const skill = (c: Character, n: string) => sheet(c).skills.find(s => s.name === n)!;

test("every switch has its text", () => {
	for (const r of TABLE_RULES) expect(ruleText(db, r.id).entries.length, r.id).toBeGreaterThan(0);
	const read = rulesToRead(db).map(e => e._uid);
	expect(read).toContain("flanking|dmg");
	expect(read).toContain("injuries|dmg");
	expect(read.some(u => TABLE_RULES.some(r => r.id.startsWith(u)))).toBe(false);
	expect(read.some(u => u.startsWith("downtime"))).toBe(false);
});
test("spell points by the book's table", () => {
	const on = ["spell points|dmg"], at = (...l: [string, number][]) => { const p = sheet(hero(l, on)).points; return p && [p.max.value, p.top]; };
	expect(at(["wizard|phb", 1])).toEqual([4, 1]);
	expect(at(["wizard|phb", 9])).toEqual([57, 5]);
	expect(at(["cleric|phb", 20])).toEqual([133, 9]);
	expect(at(["paladin|phb", 10])).toEqual([27, 3]);
	expect(at(["wizard|phb", 3], ["cleric|phb", 2])).toEqual([27, 3]);
	expect(at(["warlock|phb", 5])).toBeUndefined();
	expect(at(["fighter|phb", 5])).toBeUndefined();
	const s = sheet(hero([["wizard|phb", 11]], on));
	expect(s.points!.cost).toEqual([2, 3, 5, 6, 7, 9, 10, 11, 13]);
	expect(s.slotNums).toEqual([]);
	expect(pools(s, fresh({uses: {points: 9, made6: 1}})).filter(x => /points/.test(x.name)).map(x => [x.max, x.spent])).toEqual([[73, 9], [1, 1]]);
	expect(longRest(s, fresh({uses: {points: 9, made6: 1}}), "2014")!.play.uses).toEqual({points: 0, made6: 0});
	// Pact Magic stays as it is
	const both = sheet(hero([["warlock|phb", 3], ["wizard|phb", 2]], on));
	expect([both.points!.max.value, both.slotNums.map(x => [x.pact, x.level, x.num.value])]).toEqual([6, [[true, 2, 2]]]);
});
test("Hero Points: 5, and half the level more", () => {
	const at = (n: number) => sheet(hero([["fighter|phb", n]], ["hero points|dmg"])).resources.find(r => r.id === "hero-points")!.max.value;
	expect([at(1), at(4), at(5), at(20)]).toEqual([5, 7, 7, 15]);
});
test("proficiency dice take the place of the bonus", () => {
	const s = sheet(hero([["rogue|phb", 5]], ["proficiency dice|dmg"], {picks: {"rogue|phb:L1:expertise": ["stealth", "acrobatics"]}, gear: [{uid: "dagger|phb", qty: 1}]}));
	const hit = s.attacks.find(a => a.name === "Dagger")!.hit;
	expect([hit.value, hit.die]).toEqual([2, "1d6"]);
	expect([s.saves.find(x => x.ability === "dex")!.num.value, s.saves.find(x => x.ability === "dex")!.num.die, s.saves.find(x => x.ability === "str")!.num.die]).toEqual([2, "1d6", undefined]);
	for (const k of s.skills) expect(k.num.die, k.name).toBe(k.expert ? "2d6" : k.trained ? "1d6" : undefined);
	expect(sheet(hero([["fighter|phb", 17]], ["proficiency dice|dmg"])).saves.find(x => x.ability === "str")!.num.die).toBe("1d12");
});
test("encumbrance at 5 and 10 times Strength", () => {
	const at = (n: number, on = ["encumbrance|phb"]) => sheet({...hero([["wizard|phb", 1]], on, {picks: {}}), abilities: {method: "dm", final: true, scores: {str: 10, dex: 14, con: 14, int: 13, wis: 12, cha: 8}}, gear: [{uid: "iron pot|phb", qty: n}]});
	const base = at(0).weight, pots = (lb: number) => Math.ceil((lb - base) / 10);
	expect(at(pots(45)).speed.value).toBe(at(pots(45)).weight > 50 ? 20 : 30);
	expect(at(pots(60)).speed.value).toBe(20);
	expect(at(pots(120)).speed.value).toBe(10);
	expect(at(pots(120)).notes.some(n => n.on === "save:dex" && /Disadvantage/.test(n.text))).toBe(true);
	expect(at(pots(120), []).speed.value).toBe(30);
});
test("abilities in place of skills", () => {
	const on = ["skill variants|dmg#ability check proficiency"], c = hero([["fighter|phb", 1]], on);
	const ask = sheet(c).choices.filter(x => x.id.startsWith("rule:skills"));
	expect(ask.map(x => [x.id, x.count])).toEqual([["rule:skills:class", 1], ["rule:skills:background", 1]]);
	expect(ask[0].options.map(o => o.id)).toEqual(["str", "dex", "wis"]);
	expect(sheet(c).choices.some(x => x.kind === "skill")).toBe(false);
	const done = {...c, picks: {"rule:skills:class": ["dex"], "rule:skills:background": ["cha"]}};
	// Dexterity 14 gives +2, Charisma 8 gives -1, and the bonus at level 1 is 2
	expect([skill(done, "Stealth").num.value, skill(done, "Persuasion").num.value, skill(done, "Athletics").num.value]).toEqual([4, 1, 2]);
	const rogue = hero([["rogue|phb", 1]], on, {picks: {"rule:skills:class": ["dex"], "rule:skills:background": ["cha"], "rule:skills:expert": ["dex"]}});
	expect(sheet(rogue).choices.find(x => x.id === "rule:skills:expert")!.count).toBe(1);
	expect(skill(rogue, "Stealth").num.value).toBe(6);
});
test("background or personality in place of skills", () => {
	const back = sheet(hero([["fighter|phb", 5]], ["skill variants|dmg#background proficiency"]));
	expect([back.skills.some(s => s.trained), back.tools.length]).toEqual([false, 0]);
	expect(back.notes.find(n => n.on === "checks")!.text).toContain("your past as a Soldier");
	const trait = sheet(hero([["fighter|phb", 5]], ["skill variants|dmg#personality trait proficiency"]));
	expect([trait.skills.some(s => s.trained), trait.tools.length > 0]).toEqual([false, true]);
});
test("Honor and Sanity", () => {
	const on = TABLE_RULES.filter(r => /honor and sanity/.test(r.id)).map(r => r.id), c = hero([["fighter|phb", 4]], on);
	const s = sheet({...c, abilities: {...c.abilities, scores: {...c.abilities.scores, hon: 11, san: 14}}});
	expect(s.extra.map(x => [x.name, x.score.value, x.mod])).toEqual([["Honor", 11, 0], ["Sanity", 14, 2]]);
	const asi = sheet({...c, picks: {"fighter|phb:L4:ability score improvement": ["scores"]}}).choices.find(x => /ability scores/.test(x.title) && x.options.some(o => o.id === "san"))!;
	const up = sheet({...c, abilities: {...c.abilities, scores: {...c.abilities.scores, hon: 11, san: 14}}, picks: {"fighter|phb:L4:ability score improvement": ["scores"], [asi.id]: ["san", "san"]}});
	expect(up.extra[1].score.value).toBe(16);
	expect(asi.options.some(o => o.id === "hon")).toBe(false);
	expect(sheet(hero([["fighter|phb", 4]], [])).extra).toEqual([]);
});
test("rewards past level 20", () => {
	const c = hero([["fighter|phb", 20]], ["alternatives to epic boons|dmg"], {picks: {"rule:boons": ["score1", "score2", "feat1"]}});
	const ask = sheet(c).choices.filter(x => x.id.startsWith("rule:boons:"));
	expect(ask.map(x => x.count)).toEqual([2, 2, 1]);
	const s = sheet({...c, abilities: {method: "dm", final: true, scores: {str: 20, dex: 14, con: 14, int: 13, wis: 12, cha: 8}}, picks: {...c.picks, [ask[0].id]: ["str", "str"], [ask[1].id]: ["str", "str"], "rule:boons:feat1": ["alert|phb"]}});
	expect(s.abilities.str.score.value).toBe(24);
	expect(s.features.some(f => f.name === "Alert")).toBe(true);
});
test("rests at harder and easier tables", () => {
	const at = (rules: string[]) => sheet(hero([["fighter|phb", 9]], rules)), hurt = fresh({hurt: 30, dice: {10: 9}});
	expect(longRest(at([]), hurt, "2014")!.play).toMatchObject({hurt: 0, dice: {10: 5}});
	expect(longRest(at(["healing|dmg#slow natural healing"]), hurt, "2014")!.play).toMatchObject({hurt: 30, dice: {10: 5}});
	expect(longRest(at(["healing|dmg#healing surges"]), hurt, "2014")!.play).toMatchObject({hurt: 0, dice: {10: 0}});
	// Level 9 divided by four is 2
	expect(shortRest(at(["healing|dmg#healing surges"]), hurt).play.dice).toEqual({10: 7});
	expect(shortRest(at([]), hurt).play.dice).toEqual({10: 9});
	// A wizard of level 11 has 4+3+3+3+2+1 = 16 slots. An hour's rest brings back 8 of them, none above level 5
	const w = sheet(hero([["wizard|phb", 11]], ["rest variants|dmg#epic heroism"])), out = fresh({slots: {1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1}});
	expect(halfSlots(w, out, longRest(w, out, "2014")!).play.slots).toEqual({1: 4, 2: 3, 3: 0, 4: 0, 5: 0, 6: 1});
});
const cursed = (uid: string, scores: Record<string, number>, n = 5) => sheet({...hero([["fighter|phb", n]], []), abilities: {method: "dm", final: true, scores: {str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 12, ...scores}}, extras: [`curse:${uid}`]});
test("a werebear: Strength 19, its own claws and the curse in its bite", () => {
	const s = cursed("werebear lycanthropy|mm", {str: 14, dex: 16});
	expect([s.abilities.str.score.value, s.abilities.dex.score.value]).toEqual([19, 16]);
	// Level 5 gives +3, Strength 19 gives +4. The curse: 8 + 3 + Constitution 2
	const bite = s.attacks.find(a => a.name.startsWith("Bite"))!, claw = s.attacks.find(a => a.name.startsWith("Claw"))!;
	expect([bite.hit.value, bite.damage[0].dice, bite.damage[0].bonus.value, claw.damage[0].dice]).toEqual([7, "2d10", 4, "2d8"]);
	expect(bite.notes[0].text).toContain("DC 13 Constitution");
	expect(s.attacks.some(a => /axe/i.test(a.name))).toBe(false);
	expect(s.defenses.filter(d => d.kind === "immune").map(d => d.type)).toEqual(["Bludgeoning", "Piercing", "Slashing"]);
	expect(s.acOther.map(x => [x.label, x.num.value])).toContainEqual(["in bear or hybrid form", 14]);
	// A score that is higher already stays
	expect(cursed("werebear lycanthropy|mm", {str: 20}).abilities.str.score.value).toBe(20);
});
test("a wererat bites with the better of Strength and Dexterity, a weretiger pounces against Strength", () => {
	expect(cursed("wererat lycanthropy|mm", {str: 18}).attacks.find(a => a.name.startsWith("Bite"))!.hit.value).toBe(7);
	expect(cursed("wererat lycanthropy|mm", {}).abilities.dex.score.value).toBe(15);
	const f = cursed("weretiger lycanthropy|mm", {}).features.find(x => x.name.startsWith("Pounce"))!;
	expect(f.numbers[0].num.value).toBe(14);
	expect(JSON.stringify(f.entries)).toContain("{@dc 14}");
});
test("a vampire: 18 in three scores, Charm against Charisma, uses that run out", () => {
	const s = cursed("vampirism: vampire|mm", {});
	expect(["str", "dex", "con"].map(a => s.abilities[a as "str"].score.value)).toEqual([18, 18, 18]);
	expect(s.features.find(f => f.name === "Charm")!.numbers[0].num.value).toBe(12);
	expect(s.resources.filter(r => r.from.kind === "curse").map(r => [r.name, r.max.value])).toEqual([["Legendary Resistance", 3], ["Children of the Night", 1]]);
	expect(s.resist.some(r => r.type === "Necrotic")).toBe(true);
	expect(db.all("curse").map(e => e.name)).toHaveLength(10);
});
