// Factions, guilds, houses, gods and patrons: what each step gives, worked out from the books' own words.
import {expect, test} from "vitest";
import {derive, newCharacter, type Character, type GroupInfo} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

const db = await getDb();
const join = (c: Character, uid: string, score?: number, which?: string): Character => ({...c, groups: [...(c.groups ?? []), {id: uid, uid, score, which}]});
const names = (c: Character) => derive(c, db).features.map(f => f.name);
const fighter: Character = {...newCharacter("2024", "t", "Test"), levels: [{cls: "fighter|xphb"}], species: "human|xphb", background: "soldier|xphb", abilities: {method: "array", scores: {str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8}}};

test("every group can be joined, at its lowest and at its highest", () => {
	const all = db.all("group");
	expect(all.length).toBe(238);
	for (const e of all) for (const edition of ["2014", "2024"] as const) {
		const g = e as unknown as GroupInfo, base = {...fighter, edition};
		const low = derive(join(base, e._uid), db), high = derive(join(base, e._uid, 99), db);
		expect(low.groups[0].uid).toBe(e._uid);
		expect(high.groups[0].ranks.filter(r => !r.reached && !r.under), e._uid).toEqual([]);
		expect(high.choices.flatMap(c => c.lost)).toEqual([]);
		// Every step reached is on the sheet, or the entry it points to is
		for (const r of g.ranks) if (!r.under) expect(high.features.some(f => f.uid === (r.ref?.uid ?? `${e._uid}#${r.title.toLowerCase()}`)), `${e._uid} ${r.title}`).toBe(true);
	}
});
test("a score brings the steps it reaches and no more", () => {
	expect(names(join(fighter, "harpers|frhof", 9)).filter(n => /^Harpers: Renown/.test(n))).toEqual(["Harpers: Renown 3+", "Harpers: Renown 5+"]);
	const s = derive(join(fighter, "bejeweled conclave|au", 30), db);
	expect(s.spells.find(x => x.uid === "enthrall|xphb")!.ability).toBeNull();
	const c = s.choices.find(x => x.kind === "ability" && x.id.includes("bejeweled"))!;
	const done = derive({...join(fighter, "bejeweled conclave|au", 30), picks: {[c.id]: ["cha"]}}, db).spells.find(x => x.uid === "enthrall|xphb")!;
	expect([done.how, done.ability, done.free?.max.value, done.free?.back]).toEqual(["always", "cha", 1, "Long Rest"]);
});
test("piety starts at 1, and the last reward lifts a score above 20", () => {
	const c = join(fighter, "heliod|mot");
	expect(derive(c, db).groups[0].score!.value).toBe(1);
	expect(names(join(fighter, "heliod|mot", 2))).toContain("Heliod's Devotee");
	expect(derive(join(fighter, "heliod|mot", 49), db).choices.some(x => x.id.includes("champion of the sun"))).toBe(true);
});
test("dragonmarked houses count background and marks", () => {
	const agent = {...fighter, background: "house agent|efa"}, heir = {...fighter, background: "house cannith heir|efa"};
	expect(derive(join(agent, "house cannith|efa"), db).groups[0].score!.value).toBe(3);
	expect(derive(join(heir, "house cannith|efa"), db).groups[0].score!.value).toBe(5);
	expect(derive(join(heir, "house orien|efa"), db).groups[0].score!.value).toBe(0);
	expect(derive(heir, db).pointed).toEqual(["house cannith|efa"]);
	const marked = {...join(heir, "house cannith|efa"), extras: ["feat:greater mark of making|efa"]};
	expect(derive(marked, db).groups[0].score!.value).toBe(7);
	expect(derive({...join(heir, "house cannith|efa"), extras: ["feat:aberrant dragonmark|efa"]}, db).groups[0].score!.value).toBe(3);
});
test("the peoples of Azeroth start with renown", () => {
	const orc = {...fighter, species: "orc|wow"};
	expect(derive(orc, db).pointed).toEqual(["orgrimmar|wow"]);
	expect(derive(join(orc, "orgrimmar|wow"), db).groups[0].score!.value).toBe(3);
	expect(derive(join(orc, "stormwind|wow"), db).groups[0].score!.value).toBe(0);
	const hj = derive(join(fighter, "huojin|wow", 25), db);
	expect(hj.abilities.con.score.value).toBe(derive(fighter, db).abilities.con.score.value + 2);
	expect(hj.notes.some(n => n.on === "initiative" && n.text === "Advantage")).toBe(true);
});
test("a company position grows at levels 5, 11 and 17", () => {
	const at = (n: number) => derive(join({...fighter, levels: Array.from({length: n}, () => ({cls: "fighter|xphb"}))}, "documancer|ai"), db);
	expect([1, 4, 5, 10, 11, 16, 17, 20].map(n => at(n).groups[0].score!.value)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
	expect(at(1).tools.map(t => t.name)).toContain("Calligrapher's Supplies");
	expect(at(11).tools.map(t => t.name)).toContain("Forgery Kit");
});
test("Strixhaven: student dice, wages, friends, rivals and beloveds", () => {
	const s = derive({...fighter, groups: [{id: "a", uid: "dead languages society|scc"}, {id: "b", uid: "biblioplex|scc"}, {id: "c", uid: "mina lee|scc", score: 2, beloved: true}, {id: "d", uid: "greta gorunn|scc", score: -2}]}, db);
	expect(s.resources.find(r => r.name === "Student Die")).toMatchObject({die: "d4", back: "Long Rest", max: {value: 1}});
	expect(s.skills.filter(k => k.notes.some(n => /Student Die/.test(n.text))).map(k => k.name.toLowerCase()).sort()).toEqual(["athletics", "history"]);
	expect(s.resources.find(r => r.name === "Beloved Inspiration")?.max.value).toBe(1);
	expect(s.features.map(f => f.name)).toEqual(expect.arrayContaining(["Bond Boon", "Bond Bane", "Job: Biblioplex"]));
});
test("a trinket is a line of its table, by die or by hand", () => {
	const c = derive(join(fighter, "zhentarim|frhof"), db).choices.find(x => x.roll)!;
	expect([c.optional, c.options.length > 5, c.options.every((o, i) => o.on![0] === i + 1)]).toEqual([true, true, true]);
	const f = derive({...join(fighter, "zhentarim|frhof"), picks: {[c.id]: ["2"]}}, db).features.find(x => /trinket/i.test(x.uid))!;
	expect(JSON.stringify(f.entries)).toContain(c.options[1].label.slice(0, 20));
});
