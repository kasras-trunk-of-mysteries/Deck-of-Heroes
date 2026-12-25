// Things made at this table: every kind of form, with numbers worked out by hand from what the form says.
import {beforeAll, expect, it} from "vitest";
import {bringOver, derive, dropOwn, entriesOf, renameOwn, wearing, extraOptions, GAINS, gainWords, newCharacter, type Character, type Db, type Gain, type Own, type OwnKind, type Sheet} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {choice, fill, scores, twice} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const wearAs = <T>(c: Character, run: () => T): T => wearing(db, c, run);
const own = (tag: string, kind: OwnKind, name: string, more: Partial<Own> = {}): Own => ({tag, kind, name, f: {}, ...more});
const g = (k: string, more: Partial<Gain> = {}): Gain => ({k, id: k, ...more});
const hero = (level: number, more: Partial<Character> = {}, edition: "2014" | "2024" = "2024", cls = "fighter"): Character => ({
	...newCharacter(edition, "x", ""), levels: Array.from({length: level}, () => ({cls: cls.includes("|") ? cls : `${cls}|${edition === "2024" ? "xphb" : "phb"}`})), abilities: {method: "array", scores: scores(15, 14, 13, 12, 10, 8)}, ...more,
});
const skill = (s: Sheet, n: string) => s.skills.find(k => k.name === n)!;

it("a species: its size, speed, traits and what they give", () => {
	const cat = own("my1", "species", "Moon Cat", {text: "Small and proud.", f: {size: "S", speed: 35, type: "fey"}, gains: [g("score", {of: "dex", n: 2}), g("sense", {of: "darkvision", n: 60})], parts: [
		{id: "a", name: "Soft Paws", text: "Nobody hears you.", gains: [g("skill", {of: "stealth"}), g("move", {of: "climb", n: 0})]}, {id: "b", name: "Nine Lives", at: 5, gains: [g("hplevel", {n: 1})]}]});
	const low = derive(hero(3, {species: "my1|own", own: [cat]}), db), high = derive(hero(5, {species: "my1|own", own: [cat]}), db);
	expect(low.species!.name).toBe("Moon Cat");
	expect([low.size, low.speed.value, low.creatureType]).toEqual(["Small", 35, "Fey"]);
	expect(low.abilities.dex.score.value).toBe(16);
	expect(low.senses.find(x => x.name === "Darkvision")!.num.value).toBe(60);
	// Dexterity 16 is +3, Proficiency Bonus +2
	expect(skill(low, "Stealth").num.value).toBe(5);
	expect(low.speeds.find(x => x.name === "Climb")!.num.value).toBe(35);
	expect(low.features.map(f => f.name)).toContain("Soft Paws");
	expect(low.features.map(f => f.name)).not.toContain("Nine Lives");
	// d10: 10 + 4 × 6, Constitution +1 × 5, and 5 for the trait of level 5
	expect(high.hp.value).toBe(10 + 24 + 5 + 5);
	expect(high.features.find(f => f.name === "Nine Lives")!.open ?? []).toEqual([]);
});
it("a species started from one of the book keeps the book's traits and rules", () => {
	const c = hero(1, {species: "my1|own", own: [own("my1", "species", "Ash Dwarf", {like: "dwarf|xphb", gains: [g("resist", {of: "fire"})]})]});
	const s = derive(c, db), book = derive(hero(1, {species: "dwarf|xphb"}), db);
	expect(s.hp.value).toBe(book.hp.value);
	expect(s.resist.map(r => r.type).sort()).toEqual(["Fire", "Poison"]);
	expect(s.senses).toHaveLength(book.senses.length);
	expect(s.features.map(f => f.name).filter(n => n !== "Ash Dwarf")).toEqual(expect.arrayContaining(book.features.filter(f => f.kind === "species").map(f => f.name)));
});
it("a lineage stands beside the book's own", () => {
	const c = hero(1, {species: "elf|xphb", own: [own("my1", "species", "Star Elf", {like: "elf|xphb", f: {of: "elf|xphb"}, gains: [g("speed", {n: 5})]})]});
	expect(choice(derive(c, db), "sp:lineage").options.map(o => o.label)).toContain("Star Elf");
	c.picks["sp:lineage"] = ["my1|own"];
	expect(derive(c, db).speed.value).toBe(35);
});
it("a background, in both editions", () => {
	const bg = own("my1", "background", "Lamplighter", {f: {raise: ["str", "dex", "con"], skills: ["insight", "stealth"], tools: ["smith's tools"], languages: 1, feat: "alert|xphb"}, gains: [g("gold", {n: 12}), g("item", {of: "torch|xphb", n: 5})], parts: [{id: "a", name: "Friend of the Night", text: "The watch knows you.", gains: [g("language", {of: "Thieves' Cant"})]}]});
	const s = derive(hero(1, {background: "my1|own", own: [bg], picks: {"bg:ability": ["str", "str", "con"]}}), db);
	expect([s.abilities.str.score.value, s.abilities.con.score.value]).toEqual([17, 14]);
	expect(skill(s, "Stealth").trained?.label).toBe("Lamplighter");
	expect(s.tools.map(t => t.name)).toEqual(["Smith's Tools"]);
	expect(s.features.map(f => f.name)).toEqual(expect.arrayContaining(["Alert", "Friend of the Night"]));
	expect(s.languages.map(l => l.name)).toContain("Thieves' Cant");
	expect(s.gear.find(x => x.uid === "torch|xphb")!.qty).toBe(5);
	expect(s.coins).toBe(1200);
	const old = derive(hero(1, {background: "my1|own", own: [bg]}, "2014"), db);
	expect(old.abilities.str.score.value).toBe(15);
	expect(skill(old, "Insight").trained).toBeTruthy();
});
it("a feat is offered in every list of feats and does what its lines say", () => {
	const f = own("my1", "feat", "Iron Stare", {text: "You glare.", gains: [g("score", {of: "any", n: 1}), g("dc", {of: "cha"}), g("uses", {per: "pb", back: "Long Rest", text: "d6"}), g("initiative", {per: "wis"}), g("note", {of: "saves", text: "Advantage against being Frightened"})]});
	const c = hero(4, {own: [f]});
	const slot = "fighter|xphb:L4:ability score improvement";
	const id = derive(c, db).choices.find(x => x.kind === "feat" && x.id.startsWith(slot))!.id;
	expect(choice(derive(c, db), id).options.map(o => o.label)).toContain("Iron Stare");
	c.picks[id] = ["my1|own"];
	const ask = derive(c, db).choices.find(x => x.id.includes("my1|own") && x.id.endsWith(":ability"))!;
	c.picks[ask.id] = ["cha"];
	const s = derive(c, db), it = s.features.find(x => x.name === "Iron Stare")!;
	expect(s.abilities.cha.score.value).toBe(9);
	// 8 + Charisma −1 + Proficiency Bonus 2
	expect(it.numbers.map(n => [n.label, n.num.value])).toEqual([["Uses", 2], ["Save DC", 9]].sort((a, b) => (a[0] === "Save DC" ? -1 : b[0] === "Save DC" ? 1 : 0)));
	expect(s.resources.find(r => r.name === "Iron Stare")).toMatchObject({die: "d6", back: "Long Rest", max: {value: 2}});
	expect(s.initiative.value).toBe(2 + 0);
	expect(s.notes.map(n => n.text)).toContain("Advantage against being Frightened");
	expect(it.open ?? []).toEqual([]);
});
it("words alone change nothing: only the lines that were added count", () => {
	const c = hero(1, {extras: ["feat:my1|own"], own: [own("my1", "feat", "Loud", {text: "You gain proficiency in Stealth and resistance to fire damage. Your Strength score increases by 2."})]});
	const s = derive(c, db);
	expect([skill(s, "Stealth").trained, s.resist.length, s.abilities.str.score.value]).toEqual([null, 0, 15]);
});
it("a spell joins the lists of its classes", () => {
	const s = own("my1", "spell", "Snow Lance", {text: "One creature takes 3d8 Cold damage.", f: {level: 1, school: "V", lists: ["Wizard"], range: "In feet", feet: 90, time: "Bonus Action", lasts: "1 minute", focus: true, damage: "cold", save: "dex"}});
	const wiz = derive(hero(1, {own: [s]}, "2024", "wizard"), db), cleric = derive(hero(1, {own: [s]}, "2024", "cleric"), db);
	expect(choice(wiz, "wizard|xphb:book").options.map(o => o.label)).toContain("Snow Lance");
	expect(choice(cleric, "cleric|xphb:spells").options.map(o => o.label)).not.toContain("Snow Lance");
	const any = derive(hero(1, {own: [{...s, f: {...s.f, lists: []}}]}, "2024", "cleric"), db);
	expect(choice(any, "cleric|xphb:spells").options.map(o => o.label)).toContain("Snow Lance");
	const e = derive(hero(1, {own: [s], extras: ["spell:my1|own"]}, "2024", "wizard"), db).spells.find(x => x.uid === "my1|own")!.ent;
	expect([e.time[0].unit, e.range.distance.amount, e.duration[0].concentration, e.entries[0]]).toEqual(["bonus", 90, true, "One creature takes {@damage 3d8} Cold damage."]);
});
it("a weapon, armor and a ring", () => {
	const list = [
		own("my1", "item", "Starblade", {f: {what: "M", martial: true, dice: "1d10", damage: "R", props: ["F"], plus: 1, rarity: "rare", attune: true, weight: 2, price: 500}, gains: [g("saves", {of: "all", n: 1})]}),
		own("my2", "item", "Bark Coat", {f: {what: "LA", ac: 13, weight: 8, price: 20}}),
	];
	const c = hero(1, {own: list, gear: [{uid: "my1|own", qty: 1}, {uid: "my2|own", qty: 1}], worn: {armor: "my2|own"}, attuned: ["my1|own"]});
	const s = derive(c, db), a = s.attacks.find(x => x.name === "Starblade")!;
	// Strength +2, Proficiency Bonus 2, and +1 for the blade itself
	expect([a.hit.value, a.damage[0].dice, a.damage[0].bonus.value, a.damage[0].type]).toEqual([5, "1d10", 3, "Radiant"]);
	expect(s.ac.value).toBe(13 + 2);
	expect(s.saves.find(x => x.ability === "wis")!.num.value).toBe(1);
	expect(derive({...c, attuned: []}, db).saves.find(x => x.ability === "wis")!.num.value).toBe(0);
	expect(s.weight).toBeCloseTo(10);
});
it("a maneuver stands among the maneuvers", () => {
	const c = hero(3, {picks: {"fighter|xphb:subclass": ["battle master|fighter|xphb|xphb"]}, own: [own("my1", "optionalfeature", "Mocking Bow", {f: {types: ["MV:B"]}, gains: [g("speed", {n: 10})]})]});
	const id = derive(c, db).choices.find(x => x.options.some(o => o.uid === "my1|own"))!.id;
	expect(id).toContain("maneuvers");
	c.picks[id] = ["my1|own"];
	expect(derive(c, db).speed.value).toBe(10);
});
it("a language, a skill and a tool can be learned like any other", () => {
	const c = hero(1, {own: [own("my1", "language", "Old Tidal"), own("my2", "skill", "Piloting", {f: {ability: "dex"}}), own("my3", "item", "Star Charts", {f: {what: "T"}})], background: "acolyte|phb"}, "2014");
	const s = derive(c, db);
	expect(s.choices.find(x => x.kind === "language")!.options.map(o => o.label)).toContain("Old Tidal");
	const sk = s.choices.find(x => x.kind === "skill")!;
	expect(sk.options.map(o => o.label)).toContain("Piloting");
	c.picks[sk.id] = ["piloting"];
	// Dexterity +2 and Proficiency Bonus 2
	expect(skill(derive(c, db), "Piloting").num.value).toBe(4);
	expect(extraOptions(db, c, "tool").map(o => o.label)).not.toContain("Star Charts");
	// And none of it leaks into the next hero
	expect(derive(hero(1), db).skills).toHaveLength(18);
	expect(db.get("skill", "piloting|phb")).toBeUndefined();
});
it("a subclass for a class of the book: features at their levels, spells always prepared", () => {
	const sub = own("my1", "subclass", "Lantern Knight", {f: {cls: "fighter|xphb", always: [{at: 3, uid: "light|xphb"}, {at: 7, uid: "fireball|xphb"}]}, parts: [{id: "a", name: "Lit Blade", at: 3, text: "Your blade glows.", gains: [g("damage", {of: "melee", n: 2})]}, {id: "b", name: "Bright Heart", at: 7, gains: [g("save", {of: "wis"})]}]});
	const c = hero(6, {own: [sub], picks: {"fighter|xphb:subclass": ["my1|fighter|xphb|own"]}, gear: [{uid: "longsword|xphb", qty: 1}]});
	expect(choice(derive(hero(3, {own: [sub]}), db), "fighter|xphb:subclass").options.map(o => o.label)).toContain("Lantern Knight");
	const six = derive(c, db), seven = derive({...c, levels: hero(7).levels}, db);
	expect(six.classes[0].subclass!.name).toBe("Lantern Knight");
	expect(six.attacks.find(a => a.name === "Longsword")!.damage[0].bonus.value).toBe(2 + 2);
	expect(six.saves.find(x => x.ability === "wis")!.trained).toBeNull();
	expect(seven.saves.find(x => x.ability === "wis")!.trained?.label).toBe("Bright Heart");
	expect(six.spells.map(x => x.ent.name)).toEqual(["Light"]);
	expect(seven.spells.map(x => x.ent.name).sort()).toEqual(["Fireball", "Light"]);
});
it("a subclass with spells like an Eldritch Knight's", () => {
	const sub = own("my1", "subclass", "Rune Fencer", {f: {cls: "fighter|xphb", casts: "eldritch knight|fighter|xphb|xphb", lists: ["Cleric"]}, parts: [{id: "a", name: "Runes", at: 3}]});
	const s = derive(hero(3, {own: [sub], picks: {"fighter|xphb:subclass": ["my1|fighter|xphb|own"]}}), db);
	expect(s.slots[0]).toBe(2);
	expect(s.casters).toHaveLength(1);
	expect(s.choices.find(x => x.kind === "cantrip")!.options.map(o => o.label)).toContain("Sacred Flame");
	expect(s.choices.find(x => x.kind === "cantrip")!.options.map(o => o.label)).not.toContain("Fire Bolt");
});
const HUNTER = own("my1", "class", "Blood Hunter", {text: "Hunts monsters with its own blood.", f: {hd: 10, saves: ["dex", "int"], main: ["dex"], armor: ["light", "medium", "shield"], weapons: ["simple", "martial"], tools: ["alchemist's supplies"], skills: ["athletics", "arcana", "insight"], skillCount: 2, subAt: [3, 7], path: "Order", betterAt: [4, 8]},
	parts: [{id: "a", name: "Crimson Rite", at: 1, text: "Your weapon burns.", gains: [g("damage", {of: "all", n: 1})]}, {id: "b", name: "Extra Attack", at: 5, gains: [g("attacks", {n: 2})]}]});
for (const edition of ["2024", "2014"] as const) it(`a whole class, ${edition}`, () => {
	const order = own("my2", "subclass", "Order of the Moth", {f: {cls: "my1|own"}, parts: [{id: "a", name: "Wings", at: 3, gains: [g("move", {of: "fly", n: 30})]}]});
	const c = hero(5, {own: [HUNTER, order], gear: [{uid: `longsword|${edition === "2024" ? "xphb" : "phb"}`, qty: 1}]}, edition, "my1|own");
	const s = derive(c, db);
	expect(s.classes[0].name).toBe("Blood Hunter");
	// 10 + 4 × 6 + Constitution 1 × 5
	expect(s.hp.value).toBe(39);
	expect(s.saves.filter(x => x.trained).map(x => x.ability)).toEqual(["dex", "int"]);
	expect(s.armor.map(a => a.name)).toEqual(["Light armor", "Medium armor", "Shields"]);
	expect(s.tools.map(t => t.name)).toEqual(["Alchemist's Supplies"]);
	expect(choice(s, "my1|own:skill")).toMatchObject({count: 2});
	expect(s.attacksPerAction.value).toBe(2);
	expect(s.attacks.find(a => a.name === "Longsword")!.damage[0].bonus.value).toBe(2 + 1);
	const sub = choice(s, "my1|own:subclass");
	expect([sub.title, sub.options.map(o => o.label)]).toEqual(["Order", ["Order of the Moth"]]);
	expect(derive({...c, picks: {"my1|own:subclass": [sub.options[0].id]}}, db).speeds.find(x => x.name === "Fly")!.num.value).toBe(30);
	expect(s.choices.some(x => x.level === 4 && x.kind === "feat")).toBe(true);
	const done = fill(hero(12, {own: [HUNTER, order]}, edition, "my1|own"), db).sheet;
	expect(twice(done)).toEqual([]);
	expect(done.unfinished).toEqual([]);
});
it("a class that casts like a Sorcerer from the Druid's list, with Wisdom", () => {
	const c = own("my1", "class", "Tide Caller", {f: {hd: 6, saves: ["con", "wis"], main: ["wis"], casts: "sorcerer|xphb", lists: ["Druid"], with: "wis", skillCount: 2}});
	const s = derive(hero(5, {own: [c]}, "2024", "my1|own"), db), book = derive(hero(5, {}, "2024", "sorcerer"), db);
	expect(s.slots).toEqual(book.slots);
	expect([s.casters[0].name, s.casters[0].ability, s.casters[0].prepared, s.casters[0].cantrips]).toEqual(["Tide Caller", "wis", book.casters[0].prepared, book.casters[0].cantrips]);
	const names = choice(s, "my1|own:spells").options.map(o => o.label);
	expect(names).toContain("Entangle");
	expect(names).not.toContain("Shield");
	// Any skill, since the form names none
	expect(choice(s, "my1|own:skill").options).toHaveLength(18);
});
it("a creature: beside the beasts of the book, and as a companion", () => {
	const wolf = own("my1", "creature", "Ember Wolf", {like: "wolf|xmm", f: {hp: 20}, parts: [{id: "a", name: "Warm Fur", what: "trait", text: "It is never cold."}]});
	const bird = own("my2", "creature", "Paper Bird", {f: {size: "T", type: "beast", ac: 13, hp: 3, speed: 5, fly: 60, dex: 16, cr: "0"}, parts: [{id: "a", name: "Peck", what: "action", hit: 5, dice: "1d4", damage: "Piercing"}]});
	const c = hero(2, {own: [wolf, bird], extras: ["feat:my3|own"]}, "2024", "druid");
	c.own!.push(own("my3", "feat", "Friend of Paper", {gains: [g("creature", {of: "my2|own"})]}));
	const s = derive(c, db);
	const forms = s.choices.find(x => x.id.endsWith(":forms"))!;
	expect(forms.options.map(o => o.label)).toEqual(expect.arrayContaining(["Ember Wolf", "Paper Bird"]));
	expect(forms.options.find(o => o.label === "Paper Bird")!.blocked).toContain("Fly Speed");
	expect(s.companions.find(x => x.title === "Friend of Paper")!.forms).toEqual(["my2|own"]);
});
it("one more answer to any question, also to the one about the world", () => {
	const c = hero(1, {picks: {world: ["own:my1"]}, own: [own("my1", "choice", "The Drowned Coast", {text: "Our own world.", f: {at: "world"}, gains: [g("anyfeat", {of: "O"}), g("skill", {of: "survival"})]})]});
	const s = derive(c, db);
	expect(choice(s, "world").picked).toEqual(["own:my1"]);
	expect(skill(s, "Survival").trained?.label).toBe("The Drowned Coast");
	expect(s.choices.some(x => x.kind === "feat" && x.from.label === "The Drowned Coast")).toBe(true);
	expect(s.features.map(f => f.name)).toContain("The Drowned Coast");
});
it("a gift from the Dungeon Master", () => {
	const s = derive(hero(1, {extras: ["reward:my1|own"], own: [own("my1", "reward", "Kiss of the Sea", {gains: [g("move", {of: "swim", n: 40}), g("spell", {of: "fog cloud|xphb", n: 1, with: "cha"})]})]}), db);
	expect(s.speeds.find(x => x.name === "Swim")!.num.value).toBe(40);
	expect(s.spells.find(x => x.ent.name === "Fog Cloud")).toMatchObject({ability: "cha", free: {max: {value: 1}, back: "Long Rest"}});
});
it("every effect works on its own, reads as a sentence, and never asks twice", () => {
	const sample: Record<string, string> = {ability: "con", abilityAll: "con", skill: "stealth", skillAll: "stealth", tool: "smith's tools", language: "Giant", armor: "heavy", weapon: "longsword|xphb", damage: "fire", condition: "charmed", sense: "blindsight", move: "fly", spell: "shield|xphb", class: "wizard", feat: "alert|xphb", featKind: "O", optionalfeature: "archery|phb", item: "torch|xphb", creature: "cat|xmm", size: "L", where: "saves", attack: "all", slot: "1"};
	const kit = {gear: [{uid: "longsword|xphb", qty: 1}]};
	const withFeat = (gains: Gain[]) => hero(3, {...kit, extras: ["feat:my1|own"], own: [own("my1", "feat", "Test", {gains})]}, "2024", "wizard");
	// The feat's own words always differ, so they are left out: the numbers and lists of the sheet have to
	const numbers = (s: Sheet) => JSON.stringify({...s, features: s.features.map(f => ({name: f.name, numbers: f.numbers}))}, (k, v) => (k === "ent" || k === "entries" ? undefined : v));
	const without = numbers(derive(withFeat([]), db));
	for (const k of GAINS) for (const of of [k.of ? sample[k.of] : undefined, ...(k.any ? ["any"] : [])]) {
		const line = g(k.k, {of, text: k.k === "note" ? "Something" : undefined});
		expect(gainWords(line, db), k.k).toMatch(/^[A-Z+−\d].{4,}$/);
		expect(gainWords(line, db), k.k).not.toMatch(/undefined|\?/);
		expect(twice(fill(withFeat([line]), db).sheet), k.k).toEqual([]);
		expect(numbers(derive(withFeat([line]), db)) === without, `${k.k} ${of} changed nothing`).toBe(false);
	}
});
it("a form that is only half filled in breaks nothing", () => {
	for (const kind of ["class", "subclass", "species", "background", "feat", "spell", "item", "optionalfeature", "creature", "language", "skill", "deity", "reward", "choice"] as OwnKind[]) for (const edition of ["2014", "2024"] as const) {
		const half = own("my1", kind, "", {f: kind === "subclass" ? {cls: `fighter|${edition === "2014" ? "phb" : "xphb"}`} : kind === "choice" ? {at: "world"} : {}, gains: GAINS.map(k => g(k.k)), parts: [{id: "a", name: ""}]});
		const c = hero(3, {own: [half], species: "my1|own", background: "my1|own", extras: ["feat:my1|own", "reward:my1|own", "spell:my1|own", "optionalfeature:my1|own"], gear: [{uid: "my1|own", qty: 1}], picks: {world: ["own:my1"]}}, edition);
		if (kind === "class") c.levels = [{cls: "my1|own"}, {cls: "my1|own"}, {cls: "my1|own"}];
		expect(() => derive(c, db), `${kind} ${edition}`).not.toThrow();
	}
});
it("what belongs together moves to another hero together", () => {
	const order = own("my2", "subclass", "Order of the Moth", {f: {cls: "my1|own"}});
	const got = bringOver([HUNTER, order], "my2", [own("my1", "feat", "Other")]);
	expect(got.own.map(o => [o.tag, o.name])).toEqual([["my1", "Other"], ["my2", "Order of the Moth"], ["my3", "Blood Hunter"]]);
	expect(got.own[1].f.cls).toBe("my3|own");
	expect(got.tag).toBe("my2");
});
it("a new name follows into the choices, but never takes the book's own along", () => {
	const c = hero(1, {own: [own("my1", "skill", "Arcan", {f: {ability: "dex"}}), own("my2", "feat", "Sailor", {gains: [g("skill", {of: "arcan"})]})], picks: {a: ["arcan", "arcana"], b: ["skill:arcan"]}});
	const say = (name: string) => { derive(c, db); wearAs(c, () => renameOwn(c, db, c.own![0], name)); };
	say("Arcana"); say("Arcanaa");
	// For a moment it was called like the book's skill, and from then on the two can't be told apart by name
	expect(c.picks.a).toContain("arcana");
	expect(c.own![1].gains![0].of).toMatch(/^arcana/);
	say("Tides");
	expect(c.own![0].name).toBe("Tides");
});
it("taking something away takes it from everywhere", () => {
	const c = hero(2, {species: "my1|own", own: [own("my1", "species", "Cat"), own("my2", "feat", "Claw"), own("my3", "item", "Bell")], picks: {x: ["my2|own", "alert|xphb"], y: ["own:my2"]}, extras: ["feat:my2|own"], gear: [{uid: "my3|own", qty: 1}]});
	for (const t of ["my1", "my2", "my3"]) dropOwn(c, t);
	expect([c.species, c.own, c.picks, c.extras, c.gear]).toEqual([undefined, undefined, {x: ["alert|xphb"]}, [], []]);
});
it("started from an entry of the book, only what was answered differs from it", () => {
	for (const [kind, k, l] of [["spell", "spell", ["fireball|xphb", "shield|xphb", "wall of fire|phb"]], ["item", "item", ["longsword|xphb", "plate armor|xphb", "bag of holding|xdmg", "trident|phb"]], ["creature", "creature", ["wolf|xmm", "adult red dragon|mm"]], ["species", "species", ["elf|xphb", "centaur|mpmm"]], ["background", "background", ["sage|xphb", "acolyte|phb"]], ["feat", "feat", ["alert|xphb", "grappler|phb"]], ["optionalfeature", "optionalfeature", ["agonizing blast|xphb"]]] as const) for (const uid of l) {
		const base = db.need(k, uid), [{ent}] = entriesOf(own("my1", kind, base.name, {like: uid}), db, "2024");
		for (const key of Object.keys(base)) if (!key.startsWith("_") && !["source", "page", "edition", "srd", "srd52", "basicRules", "basicRules2024", "reprintedAs"].includes(key)) expect(ent[key], `${uid} ${key}`).toEqual(base[key]);
		// And saying the same as the book changes nothing that is played with
		const [{ent: same}] = entriesOf(own("my1", kind, base.name, {like: uid, f: kind === "spell" ? {level: base.level, school: base.school} : kind === "item" ? {weight: base.weight} : {}}), db, "2024");
		expect([same.level, same.school, same.weight, same.type]).toEqual([base.level, base.school, base.weight, base.type]);
	}
});
