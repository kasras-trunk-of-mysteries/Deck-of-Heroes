// What a character keeps from an adventure, cut out of its running text. Every number is worked out from the text by hand.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, extraOptions, newCharacter} from "../engine/index.ts";
import {TALES} from "../engine/chapters/tales.ts";
import {getDb} from "../tools/read-node.ts";
import type {Db} from "../engine/loader/load.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const hero = (gifts: string[], picks: any = {}, more: any = {}): any => derive({
	...newCharacter("2014", "t", "Test"), species: "human|phb", levels: Array.from({length: 5}, () => ({cls: "wizard|phb"})), abilities: {method: "dm", final: true, scores: {str: 10, dex: 14, con: 13, int: 17, wis: 10, cha: 8}},
	extras: gifts.map(g => `reward:${g}`), picks: Object.fromEntries(Object.entries(picks).map(([k, v]) => [`dm:reward:${k}`, v])), ...more,
} as any, db);
const score = (s: any, a: string) => s.abilities[a].score.value;

describe("rewards that stand only in an adventure's text", () => {
	it("can all be handed out, and each holds the words of its book", () => {
		const list = new Set(extraOptions(db, newCharacter("2014", "t", "T"), "reward").map(o => o.uid));
		expect(TALES.filter(t => !list.has(`${t.name}|${t.source}`.toLowerCase())).map(t => t.name)).toEqual([]);
		expect(JSON.stringify(db.need("reward", "power of deception|coa").entries)).toMatch(/expertise in the Charisma/);
		// The shop below this blessing is no part of it
		expect(JSON.stringify(db.need("reward", "unholy blessing of bhaal|coa").entries)).not.toMatch(/150 gp/);
	});
	it("raises and takes scores within their limits", () => {
		const sphere = "armillary sphere conjunction|toa";
		// 17 + 5 is 22, the most it allows; with 20 it is still 22
		expect([score(hero([sphere]), "int"), score(hero([sphere], {[`${sphere}:rolled`]: ["5"]}), "int")]).toEqual([17, 22]);
		expect(score(hero(["blessing of comeliness|coa"]), "cha")).toBe(20);
		const toll = "the sphinx's toll|llk", curse = "acererak's curse|tftyp";
		expect(score(hero([toll], {[`${toll}:toll`]: ["int"]}), "int")).toBe(16);
		const s = hero([curse], {[`${curse}:how`]: ["two"], [`${curse}:two`]: ["str", "wis"]});
		expect([score(s, "str"), score(s, "wis"), score(s, "int")]).toEqual([9, 9, 17]);
		expect(score(hero([curse], {[`${curse}:how`]: ["one"], [`${curse}:one`]: ["dex"]}), "dex")).toBe(12);
	});
	it("lets the Mysterious Equation do one thing of its table", () => {
		const e = "mysterious equation|kftgv", ask = (s: any) => s.choices.filter((c: any) => c.id.startsWith("dm:")).map((c: any) => c.id.split(":").at(-1));
		expect(ask(hero([e]))).toEqual(["effect"]);
		expect(ask(hero([e], {[`${e}:effect`]: ["language"]}))).toEqual(["effect", "language"]);
		// "to a maximum of 20"
		expect(score(hero([e], {[`${e}:effect`]: ["mind"]}), "int")).toBe(19);
	});
	it("spreads the Scrivener's Mark level by level", () => {
		const m = "the scrivener's mark|cm", at = (l?: string) => hero([m], l ? {[`${m}:level`]: [l]} : {}), names = (s: any) => s.spells.map((p: any) => p.ent.name);
		expect([at().languages.some((l: any) => l.name === "Sylvan"), names(at()).includes("Message"), names(at("2")).includes("Message")]).toEqual([true, false, true]);
		expect([at("2").attunement.max.value, at("3").attunement.max.value]).toEqual([3, 0]);
		expect(at("3").choices.find((c: any) => c.id.endsWith("mark|cm:spell")).options.length).toBe(5);
		const weak = (s: any) => s.defenses.filter((d: any) => d.kind === "vulnerable").map((d: any) => d.type);
		expect([weak(at("3")), weak(at("4"))]).toEqual([[], ["Bludgeoning", "Piercing", "Slashing"]]);
	});
	it("gives Expertise, senses and spells as the texts say", () => {
		const of = (s: any, n: string) => s.skills.find((k: any) => k.name === n).num.value;
		// Charisma 8 is −1, and twice the Proficiency Bonus of 3 at level 5
		expect([of(hero(["power of deception|coa"]), "Deception"), of(hero(["champion of moloch|imr"]), "Persuasion")]).toEqual([5, 5]);
		const eyes = "jeweled eyes|coa";
		expect(hero([eyes], {[`${eyes}:eyes`]: ["true"]}).senses.map((x: any) => [x.name, x.num.value])).toEqual([["Truesight", 30]]);
		const p = hero(["charm of the shadow glass|cm"]).spells.find((x: any) => x.ent.name === "Shatter");
		expect([p.free.max.value, p.free.back, p.dc]).toEqual([3, "never", 16]);
	});
});

describe("cards of the magic decks", () => {
	const c = (name: string, deck = "deck of many more things|bmt") => `${name}, ${deck}`;
	it("raise and lower scores as the card says", () => {
		const star = c("star", "deck of many things|dmg"), idiot = c("idiot", "deck of many things|dmg");
		expect(score(hero([star], {[`${star}:star`]: ["int"]}), "int")).toBe(19);
		expect([score(hero([idiot]), "int"), score(hero([idiot], {[`${idiot}:rolled`]: ["4"]}), "int")]).toEqual([17, 13]);
		// All by 1, and Balance needs both halves
		expect(["str", "dex", "con", "int", "wis", "cha"].map(a => score(hero([c("lance")]), a))).toEqual([11, 15, 14, 18, 11, 9]);
		const b = c("balance", "deck of many things|xdmg"), half = {[`${b}:shift`]: ["yes"], [`${b}:up`]: ["int"]};
		expect(score(hero([b], half), "int")).toBe(17);
		const s = hero([b], {...half, [`${b}:down`]: ["cha"]});
		expect([score(s, "int"), score(s, "cha")]).toEqual([19, 6]);
	});
	it("change Armor Class, speeds, Hit Points and saves", () => {
		const plain = hero([]), save = (s: any, a: string) => s.saves.find((x: any) => x.ability === a).num.value;
		// 15 + 2 for Dexterity 14. A wizard has no armor training, so the Shield card gives 12 + 2
		expect([plain.ac.value, hero([c("tree")]).ac.value, hero([c("shield")]).ac.value]).toEqual([12, 17, 14]);
		expect([hero([c("giant")]).hp.value - plain.hp.value, hero([c("path")]).speed.value - plain.speed.value]).toEqual([20, 10]);
		expect(save(hero([c("euryale", "deck of many things|dmg")]), "str") - save(plain, "str")).toBe(-2);
		expect(hero([c("celestial")]).speeds.map((x: any) => [x.name, x.num.value])).toEqual([["Fly", 30]]);
		// Wizards already have Wisdom saves, so the Student asks
		expect(hero([c("student", "deck of wonder|bmt")]).choices.some((x: any) => x.id.endsWith("bmt:save"))).toBe(true);
	});
	it("count castings that never come back", () => {
		const m = c("moon", "deck of many things|xdmg"), p = hero([m], {[`${m}:rolled`]: ["2"]}).spells.find((x: any) => x.ent.name === "Wish");
		expect([p.free.max.value, p.free.back, hero([m]).spells.some((x: any) => x.ent.name === "Wish")]).toEqual([2, "never", false]);
	});
});
describe("magic items whose sentences were read again", () => {
	const wear = (uid: string, picks: any = {}, more: string[] = []) => derive({...newCharacter("2014", "t", "Test"), species: "human|phb", levels: Array.from({length: 5}, () => ({cls: "fighter|phb"})), abilities: {method: "dm", final: true, scores: {str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10}}, table: {mixed: true}, gear: [uid, ...more].map(u => ({uid: u, qty: 1})), attuned: [uid], picks} as any, db) as any;
	const blow = (s: any, name: string) => s.attacks.find((a: any) => a.name === name);
	it("deal their own kind of damage", () => {
		expect(["Thunderbuss|bgg", "Lucent Destroyer|bgg", "Energy Longbow|xdmg"].map(u => blow(wear(u.toLowerCase()), u.split("|")[0]).damage[0].type)).toEqual(["Thunder", "Radiant", "Force"]);
	});
	it("are weapons when the text calls them one", () => {
		// +3 for proficiency, +2 for the ability, +1 for the weapon
		const a = blow(wear("prying blade|xmts"), "Prying Blade");
		expect([a.hit.value, a.damage[0].dice, a.damage[0].bonus.value]).toEqual([6, "1d6", 3]);
	});
	it("help a roll the sheet knows", () => {
		expect(wear("shield of the silver dragon|cos").initiative.value).toBe(4);
		expect(blow(wear("rakdos riteknife|ggr", {"item:rakdos riteknife|ggr:souls": ["3"]}), "Rakdos Riteknife").damage[0].more).toBe("3d4 Necrotic");
		expect(blow(wear("+1 arrow|dmg", {}, ["longbow|phb"]), "Longbow").notes.map((n: any) => n.text)).toContain("+1 to hit and to damage with +1 Arrow");
	});
});
