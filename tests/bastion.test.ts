// Bastions: which rooms a hero may choose, what they cost and give, and what a Bastion turn does. Numbers worked out from the books by hand.
import {expect, test} from "vitest";
import {aid, askOf, attackDice, attackOn, basicPrices, bastionEvents, begin, defenders, derive, hauntings, join, joinsBy, lineOn, longRest, newCharacter, newPlay, ordersOf, passDays, type Character, type Play} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

const db = await getDb();
const hero = (cls: string, n: number, picks: Record<string, string[]>, more: Partial<Character> = {}): Character => ({...newCharacter("2024", "t", "Test"), levels: Array.from({length: n}, () => ({cls})), species: "human|xphb", background: "sage|xphb",
	abilities: {method: "array", scores: {str: 10, dex: 12, con: 13, int: 15, wis: 14, cha: 8}}, picks: {bastion: ["yes"], ...picks}, ...more});
const wizard = (n: number, picks: Record<string, string[]>, more?: Partial<Character>) => hero("wizard|xphb", n, picks, more);
const rooms = (c: Character) => derive(c, db).bastion!.rooms;
const option = (c: Character, id: string, uid: string) => derive(c, db).choices.find(x => x.id === id)!.options.find(o => o.id === uid)!;
const fresh = (more: Partial<Play> = {}): Play => ({...newPlay("t", "2026-01-01"), ...more});

test("a Bastion comes at level 5, and rooms at 5, 9, 13 and 17", () => {
	expect(derive(wizard(4, {}), db).choices.some(c => c.step === "bastion")).toBe(false);
	const counts = (n: number) => derive(wizard(n, {}), db).choices.filter(c => /^bastion:L/.test(c.id)).map(c => [c.id, c.count]);
	expect(counts(5)).toEqual([["bastion:L5", 2]]);
	expect(counts(17)).toEqual([["bastion:L5", 2], ["bastion:L9", 2], ["bastion:L13", 1], ["bastion:L17", 1]]);
	expect(derive(wizard(5, {bastion: ["no"]}), db).bastion).toBeNull();
});
test("a room asks for its level, its focus and its order", () => {
	const c = wizard(5, {});
	expect(option(c, "bastion:L5", "arcane study|xdmg").blocked).toBeUndefined();
	expect(option(c, "bastion:L5", "sanctuary|xdmg").blocked).toMatch(/Holy Symbol/);
	expect(option(hero("cleric|xphb", 5, {}), "bastion:L5", "sanctuary|xdmg").blocked).toBeUndefined();
	expect(option(c, "bastion:L5", "archive|xdmg").blocked).toBe("Needs level 13");
	expect(option(c, "bastion:L5", "harper hideout|frhof").blocked).toMatch(/Harpers/);
	expect(option({...c, groups: [{id: "g", uid: "harpers|frhof"}]}, "bastion:L5", "harper hideout|frhof").blocked).toBeUndefined();
});
test("the same room once, except where the book allows more", () => {
	const c = wizard(9, {"bastion:L5": ["library|xdmg", "garden|xdmg"]});
	expect(option(c, "bastion:L9", "library|xdmg").blocked).toBe("Already in your Bastion");
	expect(option(c, "bastion:L9", "garden|xdmg#2").blocked).toBeUndefined();
	expect(rooms({...c, picks: {...c.picks, "bastion:L9": ["garden|xdmg#2"]}}).filter(r => r.ent.name === "Garden").length).toBe(2);
});
test("prices from the book's tables come off the purse", () => {
	const {add, grow} = basicPrices(db);
	expect(add).toEqual({cramped: {cost: 500, days: 20}, roomy: {cost: 1000, days: 45}, vast: {cost: 3000, days: 125}});
	expect(grow).toEqual({cramped: {to: "roomy", cost: 500, days: 25}, roomy: {to: "vast", cost: 2000, days: 80}});
	const plain = wizard(5, {"bastion:L5": ["garden|xdmg", "library|xdmg"], "bastion:cramped": ["bedroom|xdmg"]});
	const built = {...plain, bastion: {built: [{id: "b1", what: "grow" as const, room: "garden|xdmg", to: "vast" as const, paid: 2000}, {id: "b2", what: "grow" as const, room: "bastion:cramped", to: "roomy" as const, paid: 500, days: 25}, {id: "b3", what: "wall" as const, squares: 4, paid: 1000, days: 40}]}};
	expect(derive(plain, db).coins - derive(built, db).coins).toBe(350000);
	const [bed, garden] = [rooms(built)[0], rooms(built).find(r => r.uid === "garden|xdmg")!];
	expect([bed.space, bed.work?.[0].days, garden.space, garden.hirelings]).toEqual(["cramped", 25, "vast", 2]);
	expect(derive(built, db).bastion!.walls).toBe(0);
});
test("rooms give their charms after a night at home", () => {
	const c = wizard(17, {"bastion:L5": ["arcane study|xdmg", "sanctum|xdmg"], "bastion:L13": ["museum|efa"], "bastion:museum|efa:charm": ["charm of khyber|efa"]}), s = derive(c, db);
	const identify = s.spells.find(x => x.uid === "identify|xphb" && x.free)!;
	expect([identify.free!.max.value, identify.free!.back]).toEqual([1, "Long Rest in your Bastion"]);
	const spent = fresh({uses: Object.fromEntries([`free:identify|xphb|arcane study|xdmg`].map(k => [k, 1]))});
	expect(longRest(s, spent, "2024")!.not.map(x => x.name)).toEqual(["Identify without a slot"]);
	expect(longRest(s, spent, "2024", true, true)!.back.map(x => x.name)).toEqual(["Identify without a slot"]);
	expect(s.resources.find(r => r.name === "Charm of Khyber")?.max.value).toBe(1);
});
test("every special room has orders with a time, and every table a price", () => {
	const all = db.all("facility").filter(e => e.facilityType === "special");
	expect(all.length).toBe(64);
	for (const e of all) { const l = ordersOf(e); expect(l.length, e.name).toBeGreaterThan(0); for (const o of l) { expect(o.days % 7, `${e.name} ${o.name}`).toBe(0); expect(e.orders, e.name).toContain(o.order.toLowerCase()); } }
	const at = (uid: string, id: string) => ordersOf(db.need("facility", uid)).find(o => o.id === id)!;
	expect(at("order of the gauntlet tournament field|frhof", "empower-hold-tournament")).toMatchObject({days: 14, cost: 2000});
	expect(at("teleportation circle|xdmg", "recruit-spellcaster").days).toBe(7);
	expect(at("rookery|rhw", "craft-mist-talisman").days).toBe(21);
	expect(at("soup kitchen|au", "recruit-kitchen-operation").cost).toBe(50);
	expect(at("liminal space|rhw", "recruit-stranger").cost).toBe(1000);
});
test("a Bastion turn: orders take their days, and the Armory counts the defenders", () => {
	const c = wizard(9, {"bastion:L5": ["armory|xdmg", "barrack|xdmg"], "bastion:L9": ["smithy|xdmg"]}), s = derive(c, db), b = s.bastion!;
	const [armory, barrack] = b.rooms.filter(r => r.special), recruit = barrack.orders[0];
	let p = begin(fresh(), {name: "Barrack", sort: "order", room: barrack.id, order: recruit.id, days: recruit.days});
	expect(askOf(barrack, recruit, b, p).stop).toBe("Busy for 7 more days");
	expect(passDays(s, p, "2024", 6).ready).toEqual([]);
	const t = passDays(s, p, "2024", 7, {turn: true});
	expect([t.ready.length, t.play.day]).toEqual([1, 7]);
	p = join(t.play, joinsBy(barrack, t.ready[0], 0)!);
	expect(defenders(p)).toBe(4);
	// 100 + 4 × 100 = 500, halved by the Smithy
	expect(askOf(armory, armory.orders[0], b, p).gold).toBe(250);
	const stock = passDays(s, begin(p, {name: "Armory", sort: "order", room: armory.id, order: armory.orders[0].id, days: 7}), "2024", 7).play;
	expect(stock.marks).toEqual(["stocked"]);
	expect(attackDice(b, stock, 6)).toMatchObject({dice: 6, faces: 8});
	expect(attackDice(b, p, 6)).toMatchObject({dice: 6, faces: 6});
	const hit = attackOn(b, stock, [1, 5, 1, 3, 2, 6], () => 0);
	expect([defenders(hit.play), hit.play.marks]).toEqual([2, []]);
	// Nobody at home: a random special room is shut for one turn, and open after it
	const empty = attackOn(b, fresh(), [1, 1, 1, 1, 1, 1], () => 1);
	expect(empty.play.shut).toEqual([b.rooms.filter(r => r.special)[1].id]);
	expect(passDays(s, empty.play, "2024", 7, {turn: true}).play.shut).toEqual([]);
	expect(passDays(s, empty.play, "2024", 7).play.shut.length).toBe(1);
});
test("walls, lieutenants and the Construct Forge", () => {
	const c = wizard(17, {"bastion:L5": ["war room|xdmg", "construct forge|efa"], "bastion:L9": ["infirmary|rhw"]}, {bastion: {closed: true, built: [{id: "w", what: "wall", squares: 40, paid: 10000}]}}), b = derive(c, db).bastion!;
	const p = join(fresh(), {name: "Lieutenants", n: 3, guards: false, shields: true});
	expect(attackDice(b, p, 6).dice).toBe(1);
	expect(attackDice(b, p, 3).dice).toBe(0);
	const forge = b.rooms.find(r => r.uid === "construct forge|efa");
	if (forge) expect(askOf(forge, forge.orders[0], b, p).rows!.find(r => r.name === "Shield Guardian")).toMatchObject({days: 63, gold: 25000});
	expect(aid(join(p, {name: "Bastion Defenders", n: 3, guards: true}), [2, 3, 4])).toMatchObject({share: 0.5});
	expect(defenders(aid(join(p, {name: "Bastion Defenders", n: 3, guards: true}), [2, 3, 4]).play)).toBe(2);
	expect(aid(p, [6, 4]).share).toBe(1);
});
test("every roll leads to an event with its text", () => {
	for (const list of [bastionEvents(db), hauntings(db)]) for (let i = 1; i <= 100; i++) expect(lineOn(list, i)?.entries.length, String(i)).toBeGreaterThan(0);
	expect([50, 51, 72, 100].map(n => lineOn(bastionEvents(db), n).name)).toEqual(["All Is Well", "Attack", "Friendly Visitors", "Treasure"]);
	expect(lineOn(hauntings(db), 86).name).toBe("Spatial Warp");
});
test("gold from a game goes into the purse", () => {
	const c = wizard(5, {});
	expect(derive({...c, purse: 12345}, db).coins - derive(c, db).coins).toBe(12345);
});
