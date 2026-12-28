// Gear changed by the Dungeon Master. Every number is worked out by hand from the hero below: Strength 15 (+2), Dexterity 14 (+2), Proficiency Bonus 2 at level 1.
import {describe, expect, it} from "vitest";
import {damageText, derive, diceOf, dropGear, isWeapon, newCharacter, setMade, type Attack, type Character, type Made, type Sheet} from "../engine/index.ts";
import {fighter} from "./helpers.ts";
import {getDb} from "../tools/read-node.ts";

// Heroes are built while the tests are being listed, so the rules must be there before
const db = await getDb();

type Gear = Character["gear"][number];
const own = (...uids: string[]): Gear[] => uids.map(uid => ({uid, qty: 1}));
const hero = (gear: Gear[], more: Partial<Character> = {}) => fighter(1, {picks: {"fighter|xphb:gear": ["C"]}, gear, ...more});
const at = (c: Character, id: string) => { const l = derive(c, db).gear; return l.find(g => g.id === `${id}*`) ?? l.find(g => g.id === id)!; };
/** Changes one item as the screen does. */
function change (c: Character, id: string, m: Made): Character {
	const out = structuredClone(c), g = at(c, id);
	setMade(out, derive(c, db).gear, g, m, db.need("item", g.uid));
	return out;
}
const named = (s: Sheet, name: string): Attack => { const a = s.attacks.find(x => x.name === name); if (!a) throw new Error(`No attack "${name}": ${s.attacks.map(x => x.name).join(", ")}`); return a; };
const hits = (a: Attack) => a.damage.map(d => `${d.label}: ${damageText(d)} ${d.type}${d.more ? ` + ${d.more}` : ""}`);

describe("a longsword of the Dungeon Master's own", () => {
	const plain = hero(own("longsword|xphb"));
	const sword = change(plain, "own:0", {name: "Dawnbringer", dice: "2d6", two: "2d8", type: "R", hit: 1, damage: 2, more: "1d4", moreType: "F", crit: 19, text: "Glows when orcs are near.\n\nNever rusts."});
	it("is the book's before", () => { const a = named(derive(plain, db), "Longsword"); expect([a.hit.value, ...hits(a)]).toEqual([4, "One hand: 1d8 + 2 Slashing", "Two hands: 1d10 + 2 Slashing"]); });
	it("rolls what the DM said, with the hero's own numbers on top", () => {
		const a = named(derive(sword, db), "Dawnbringer");
		expect(a.hit.value).toBe(5); // +2 Strength, +2 proficiency, +1 its own
		expect(hits(a)).toEqual(["One hand: 2d6 + 4 Radiant + 1d4 Fire", "Two hands: 2d8 + 4 Radiant + 1d4 Fire"]);
		expect(a.hit.parts.at(-1)).toMatchObject({label: "Its own bonus", value: 1});
		expect(a.notes.map(n => n.text)).toContain("Critical Hit on a roll of 19 to 20");
	});
	it("still is a longsword to training, masteries and fighting styles", () => {
		const a = named(derive({...sword, picks: {...sword.picks, "fighter|xphb:mastery": ["longsword|xphb", "spear|xphb", "flail|xphb"], "fighter|xphb:L1:fighting style": ["dueling|xphb"]}}, db), "Dawnbringer");
		expect(a.trained).toBe(true);
		expect(a.mastery).toMatchObject({name: "Sap", known: true});
		// "you gain a +2 bonus to damage rolls with that weapon" with no other weapon in hand
		expect(hits(a)).toContain("One hand: 2d6 + 6 Radiant + 1d4 Fire");
	});
	it("keeps the DM's words, and the book's own for everything else", () => {
		const g = derive(sword, db).gear.find(x => x.made)!;
		expect(g.ent!.entries.slice(0, 2)).toEqual(["Glows when orcs are near.", "Never rusts."]);
		expect(db.need("item", "longsword|xphb").dmg1).toBe("1d8");
		expect(db.get("item", g.key)?.name).toBe("Longsword");
	});
	it("lies beside a plain one without changing it", () => {
		const s = derive(change(hero(own("longsword|xphb", "longsword|xphb")), "own:1", {name: "Dawnbringer", dice: "2d6"}), db);
		expect(hits(named(s, "Longsword"))[0]).toBe("One hand: 1d8 + 2 Slashing");
		expect(hits(named(s, "Dawnbringer"))[0]).toBe("One hand: 2d6 + 2 Slashing");
	});
	it("takes the numbers changed before along, and gives them back", () => {
		const tuned = {...plain, dm: {num: {"hit:longsword|xphb": 3}}};
		const c = change(tuned, "own:0", {name: "Dawnbringer"});
		expect(named(derive(c, db), "Dawnbringer").hit.value).toBe(7);
		const back = change(c, "own:0", {});
		expect(named(derive(back, db), "Longsword").hit.value).toBe(7);
		expect([back.made, back.gear[0].tag]).toEqual([undefined, undefined]);
	});
	it("writes down only what differs from the book", () => {
		const c = change(plain, "own:0", {name: "Longsword", dice: "d8", two: "1d10", type: "S", hit: 0, props: ["V"], crit: 20, weight: 3, attune: false, gives: {saves: 0}, text: "  "});
		expect(c.made).toBeUndefined();
		expect(change(plain, "own:0", {name: "Dawnbringer", dice: "1d8", hit: 1}).made).toEqual({own1: {name: "Dawnbringer", hit: 1}});
	});
	it("survives being saved, and older files know nothing of it", () => {
		expect(derive(JSON.parse(JSON.stringify(sword)), db).attacks).toEqual(derive(sword, db).attacks);
		expect(derive(plain, db).gear[0].made).toBeUndefined();
	});
});

describe("what else can be changed", () => {
	it("properties: Finesse uses the better ability, Reach adds 5 feet, Thrown needs a range", () => {
		const c = change(hero(own("longsword|xphb"), {abilities: {method: "dm", scores: {str: 10, dex: 18, con: 10, int: 10, wis: 10, cha: 10}}}), "own:0", {props: ["F", "R", "T"], range: "20/60"});
		const a = named(derive(c, db), "Longsword");
		expect([a.hit.value, a.reach, a.range]).toEqual([6, 10, "20/60"]); // +4 Dexterity, +2 proficiency
		expect(hits(a)).toEqual(["One hand: 1d8 + 4 Slashing", "Thrown: 1d8 + 4 Slashing"]);
		expect(a.properties).toEqual(["Finesse", "Reach", "Thrown"]);
	});
	it("a weapon that becomes Versatile rolls its own dice in two hands until told otherwise", () => {
		const c = hero(own("mace|xphb"));
		expect(hits(named(derive(change(c, "own:0", {props: ["V"]}), db), "Mace"))).toEqual(["One hand: 1d6 + 2 Bludgeoning", "Two hands: 1d6 + 2 Bludgeoning"]);
		expect(hits(named(derive(change(c, "own:0", {props: ["V"], two: "1d8"}), db), "Mace"))[1]).toBe("Two hands: 1d8 + 2 Bludgeoning");
	});
	it("a magic weapon's bonus is replaced, not added to", () => {
		const c = hero(own("+1 longsword|xdmg"));
		expect(named(derive(c, db), "+1 Longsword").hit.value).toBe(5);
		const s = derive(change(c, "own:0", {hit: 3}), db), a = named(s, "+1 Longsword");
		expect([a.hit.value, hits(a)[0]]).toEqual([7, "One hand: 1d8 + 3 Slashing"]); // damage keeps the book's +1
	});
	it("armor: Armor Class, Strength and weight", () => {
		const c = hero(own("chain mail|xphb"));
		expect(derive(c, db).ac.value).toBe(16);
		const s = derive(change(c, "own:0", {name: "Mail of the Hill King", ac: 17, weight: 20}), db);
		expect([s.ac.value, s.ac.parts[0].label, s.gear[0].weight]).toEqual([17, "Mail of the Hill King", 20]);
		expect(Math.round(derive(c, db).weight - s.weight)).toBe(35); // 55 pounds before
	});
	it("a shield worn by hand stays the one in hand when it is changed", () => {
		const c = hero(own("shield|xphb", "shield|xphb"), {worn: {shield: true}});
		const two = change(c, "own:1", {name: "Bulwark", ac: 3});
		expect(derive(two, db).ac.value).toBe(15); // 10 + 2 Dexterity + 3, the better of the two
		expect(derive({...two, worn: {shield: "shield|xphb"}}, db).ac.value).toBe(14);
		expect(derive({...two, worn: {shield: false}}, db).ac.value).toBe(12);
	});
	it("gifts to whoever carries it: saves, checks, Armor Class, speed", () => {
		const c = hero(own("longsword|xphb")), was = derive(c, db), s = derive(change(c, "own:0", {gives: {saves: 1, ac: 1, checks: 2, speed: 10}}), db);
		expect(s.ac.value - was.ac.value).toBe(1);
		expect(s.speed.value - was.speed.value).toBe(10);
		expect(s.saves.find(x => x.ability === "wis")!.num.value - was.saves.find(x => x.ability === "wis")!.num.value).toBe(1);
		expect(s.initiative.value - was.initiative.value).toBe(2);
	});
	it("powers wait for attunement once the DM asks for it", () => {
		const c = change(hero(own("longsword|xphb")), "own:0", {attune: true, hit: 2, more: "1d6", moreType: "F", gives: {saves: 1}});
		const off = named(derive(c, db), "Longsword");
		expect([off.hit.value, hits(off)[0]]).toEqual([4, "One hand: 1d8 + 2 Slashing"]);
		const key = derive(c, db).attunement.items[0].uid, on = derive({...c, attuned: [key]}, db);
		expect([named(on, "Longsword").hit.value, hits(named(on, "Longsword"))[0]]).toEqual([6, "One hand: 1d8 + 2 Slashing + 1d6 Fire"]);
		expect(on.saves.find(x => x.ability === "wis")!.num.value).toBe(1);
	});
	it("attunement taken away: the magic works at once", () => {
		const c = hero(own("ring of protection|xdmg"));
		expect(derive(c, db).ac.value).toBe(12);
		expect(derive(change(c, "own:0", {attune: false}), db).ac.value).toBe(13);
	});
});

describe("stacks, starting gear and dropping", () => {
	it("one javelin of eight", () => {
		const c = change({...hero([]), gear: [{uid: "javelin|xphb", qty: 8}]}, "own:0", {name: "Stormpoint", more: "1d6", moreType: "L", one: true});
		const s = derive(c, db);
		expect(s.gear.map(g => [g.name, g.qty])).toEqual([["Javelin", 7], ["Stormpoint", 1]]);
		expect(s.gear.map(g => g.weight)).toEqual([14, 2]);
		// Dropping the changed one leaves seven plain ones
		const less = structuredClone(c); dropGear(less, at(c, "own:0"));
		expect([derive(less, db).gear.map(g => [g.name, g.qty]), less.made]).toEqual([[["Javelin", 7]], undefined]);
		// Dropping plain ones leaves the changed one
		let last = c;
		for (let i = 0; i < 7; i++) { const n = structuredClone(last); dropGear(n, derive(last, db).gear.find(g => !g.made)!); last = n; }
		expect(derive(last, db).gear.map(g => [g.name, g.qty])).toEqual([["Stormpoint", 1]]);
	});
	it("starting gear, which has no place in the list of its own", () => {
		const c = fighter(1, {picks: {"fighter|xphb:gear": ["A"]}});
		const g = derive(c, db).gear.find(x => x.name === "Greatsword")!;
		const s = derive(change(c, g.id, {name: "Oathkeeper", dice: "3d6"}), db);
		expect(hits(named(s, "Oathkeeper"))).toEqual(["Two hands: 3d6 + 2 Slashing"]);
		expect(s.gear.filter(x => x.made).length).toBe(1);
	});
	it("changes stay with their item when something before it is dropped", () => {
		const c = change(hero(own("mace|xphb", "longsword|xphb")), "own:1", {name: "Dawnbringer"}), less = structuredClone(c);
		dropGear(less, at(c, "own:0"));
		expect(derive(less, db).gear.map(g => g.name)).toEqual(["Dawnbringer"]);
		dropGear(less, derive(less, db).gear[0]);
		expect([less.gear, less.made]).toEqual([[], undefined]);
	});
	it("bought things give the money back", () => {
		const c = change({...hero([]), coins: 5000, gear: [{uid: "longsword|xphb", qty: 2, paid: 3000}]}, "own:0", {name: "Dawnbringer", one: true});
		const less = structuredClone(c), was = derive(c, db).coins;
		dropGear(less, at(c, "own:0"));
		expect(derive(less, db).coins - was).toBe(1500);
	});
	it("reads dice the way people write them", () => {
		expect(["1d8", "d8", " 2 D 6 ", "10", "x", "2d", "0d6", "1d0", ""].map(diceOf)).toEqual(["1d8", "1d8", "2d6", "10", undefined, undefined, undefined, undefined, undefined]);
	});
});

describe("every item of the book can be changed", () => {
	// Three trinkets are weapons only by their own words: "this +1 shortsword"
	const called = ["prying blade|xmts", "pirate's cutlass|xmts", "dowsing dagger|xmts"];
	const all = db.all("item").filter(x => !x._isGroup && !x._isVariant);
	it.each(["2014", "2024"] as const)("%s: without an error, and back again without a trace", edition => {
		// Twenty-five to a hero, so that it stays quick
		for (let from = 0; from < all.length; from += 25) {
			const some = all.slice(from, from + 25);
			const c: Character = {...newCharacter(edition, "x", ""), levels: [{cls: edition === "2024" ? "fighter|xphb" : "fighter|phb"}], gear: some.map(i => ({uid: i._uid, qty: 1})), table: {mixed: true}};
			const m = structuredClone(c), was = derive(c, db).gear;
			for (const [n, i] of some.entries()) setMade(m, was, was.find(g => g.id === `own:${n}`)!, {name: `Changed ${n}`, hit: 9, gives: {saves: 7}}, i);
			const s = derive(m, db);
			for (const [n, i] of some.entries()) {
				expect(s.gear.find(g => g.id === `own:${n}`)!.name, i._uid).toBe(`Changed ${n}`);
				expect(s.attacks.some(a => a.name === `Changed ${n}`), i._uid).toBe(isWeapon(i) || called.includes(i._uid));
				setMade(m, s.gear, s.gear.find(g => g.id === `own:${n}`)!, {}, i);
			}
			expect(m, some[0]._uid).toEqual(c);
		}
	}, 60_000);
});
