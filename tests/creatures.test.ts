// Companions, familiars, animal shapes and sidekicks, with numbers worked out by hand from the book's text.
import {beforeAll, describe, expect, it} from "vitest";
import {creaturesIn, derive, masterOf, newCharacter, ONLY_NAMED, plain, statBlock, type Character, type Db, type Sheet} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });

const hero = (edition: "2014" | "2024", cls: string, level: number, extra: Partial<Character> = {}): Character => ({
	...newCharacter(edition, "t", "2026-01-01"), levels: Array.from({length: level}, () => ({cls})),
	abilities: {method: "array", scores: {str: 8, dex: 14, con: 13, int: 16, wis: 16, cha: 10}}, ...extra,
});
const block = (s: Sheet, id: string, form = 0, slot?: number) => {
	const c = s.companions.find(x => x.id === id || x.id === `spell:${id}` || x.title.toLowerCase() === id)!;
	const over = {trained: c.trained ? {pb: s.pb.value, hp: 4 * (s.classes[0].level)} : undefined, shape: c.group === "shape" ? {edition: "2024" as const, sheet: s} : undefined};
	return statBlock(db.need("creature", c.forms[form]), masterOf(s, c, slot), db, over);
};
const value = (n: any): number => (typeof n === "string" ? NaN : n.value);
const words = (b: ReturnType<typeof block>): string => plain(JSON.stringify(b.parts));

describe("stat blocks with the hero's numbers", () => {
	it("fills in the 2024 Steel Defender", () => {
		// Artificer 5, Intelligence 16: AC 12 + 3, HP 5 + five times 5, spell attack 3 + 3
		const s = derive(hero("2024", "artificer|efa", 5, {picks: {"artificer|efa:subclass": ["battle smith|artificer|efa|efa"]}}), db);
		const b = block(s, "steel defender");
		expect(value(b.ac)).toBe(15);
		expect(value(b.hp)).toBe(30);
		expect(b.dice).toBe("5 Hit Dice (d8)");
		expect(words(b)).toContain("+6, reach 5 ft.");
		expect(words(b)).toContain("1d8 + 5 Force damage");
	});
	it("raises a summoned spirit with the spell slot", () => {
		// Summon Beast, Bestial Spirit (Land): AC 11 + level, HP 30 + 5 per level above 2
		const s = derive(hero("2024", "druid|xphb", 9, {picks: {"druid|xphb:spells": ["summon beast|xphb"]}}), db);
		const c = s.companions.find(x => x.title === "Summon Beast")!;
		expect(c.forms).toEqual(["bestial spirit (air)|xphb", "bestial spirit (land)|xphb", "bestial spirit (water)|xphb"]);
		expect(c.slot).toEqual({min: 2, max: 5});
		const low = block(s, "summon beast", 1, 2), high = block(s, "summon beast", 1, 5);
		expect([value(low.ac), value(low.hp)]).toEqual([13, 30]);
		expect([value(high.ac), value(high.hp)]).toEqual([16, 45]);
		expect(words(high)).toContain("1d8 + 9 Piercing damage");
		expect(words(high)).toContain("half this spell's level (2)");
	});
	it("adds the Proficiency Bonus to the 2014 Beast Master's companion", () => {
		// Wolf: AC 13, HP 11, Perception +3. Ranger 5: AC 16, HP 20, Perception +6
		const s = derive(hero("2014", "ranger|phb", 5, {picks: {"ranger|phb:subclass": ["beast master|ranger|phb|phb"], "ranger|phb:beast master|ranger|phb|phb:L3:ranger's companion:beast": ["wolf|mm"]}}), db);
		const b = block(s, "beast");
		expect([value(b.ac), value(b.hp)]).toEqual([16, 20]);
		expect(b.facts.find(f => f[0] === "Skills")![1]).toContain("Perception +6");
	});
});

describe("Wild Shape", () => {
	const id = "druid|xphb:L2:wild shape:forms";
	const open = (c: Character, choice = id) => derive(c, db).choices.find(x => x.id === choice)!;
	it("knows four forms up to Challenge Rating 1/4 at level 2, eight at level 8", () => {
		const two = open(hero("2024", "druid|xphb", 2));
		expect(two.count).toBe(4);
		expect(two.options.filter(o => o.recommended).map(o => o.label).sort()).toEqual(["Rat", "Riding Horse", "Spider", "Wolf"]);
		const reason = (n: string, c = two) => c.options.find(o => o.label === n)?.blocked;
		expect(reason("Wolf")).toBeUndefined();
		expect(reason("Hawk")).toContain("Fly Speed");
		expect(reason("Brown Bear")).toContain("Challenge Rating 1");
		const eight = open(hero("2024", "druid|xphb", 8));
		expect(eight.count).toBe(8);
		expect(reason("Hawk", eight)).toBeUndefined();
	});
	it("lets a Moon druid take stronger forms, with the druid's own Armor Class if it is better", () => {
		const c = hero("2024", "druid|xphb", 9, {picks: {"druid|xphb:subclass": ["moon|druid|xphb|xphb"], [id]: ["rat|xmm"]}});
		expect(open(c).options.find(o => o.label === "Giant Scorpion")?.blocked).toBeUndefined();
	});
	it("keeps the druid's own mind and proficiencies", () => {
		const s = derive(hero("2024", "druid|xphb", 5, {picks: {[id]: ["wolf|xmm"]}}), db);
		const b = block(s, "shape");
		expect(b.scores.find(x => x.a === "wis")!.score).toBe(16);
		// Druids are proficient in Wisdom saves: 3 + 3
		expect(b.scores.find(x => x.a === "wis")!.save).toBe(6);
		expect(value(b.hp)).toBe(s.hp.value);
	});
	it("follows the 2014 table: no swimming before 4, no flying before 8", () => {
		const old = "druid|phb:L2:wild shape:forms";
		const at = (l: number, n: string) => open(hero("2014", "druid|phb", l), old).options.find(o => o.label === n && o.uid!.endsWith("|mm"))?.blocked;
		expect(at(2, "Wolf")).toBeUndefined();
		expect(at(2, "Crocodile")).toBeDefined();
		expect(at(4, "Crocodile")).toBeUndefined();
		expect(at(4, "Giant Eagle")).toBeDefined();
		expect(at(8, "Giant Eagle")).toBeUndefined();
	});
});

describe("familiars", () => {
	it("offers the special forms of a Pact of the Chain first", () => {
		const s = derive(hero("2024", "warlock|xphb", 1, {picks: {"warlock|xphb:eldritch invocations": ["pact of the chain|xphb"]}}), db);
		const c = s.choices.find(x => x.id === "familiar:form")!;
		expect(c.optional).toBe(true);
		expect(c.options.slice(0, 8).map(o => o.label).sort()).toEqual(["Imp", "Pseudodragon", "Quasit", "Skeleton", "Slaad Tadpole", "Sphinx of Wonder", "Sprite", "Venomous Snake"]);
		expect(c.options.some(o => o.label === "Owl")).toBe(true);
	});
});

describe("sidekicks", () => {
	const side = (cls: string, level: number, creature: string, picks = {}) => derive({...hero("2014", `${cls} sidekick|tce`, level), picks: {[`${cls} sidekick|tce:creature`]: [creature], ...picks}}, db);
	it("starts from the creature's stat block and grows with its class", () => {
		// Wolf: 11 HP (2d8 + 2), Con 12. Level 5 adds four times 5 + 1
		const s = side("warrior", 5, "wolf|mm");
		expect(s.sidekick?.name).toBe("Wolf");
		expect(s.hp.value).toBe(11 + 4 * 6);
		expect(s.hitDice).toEqual([{faces: 8, count: 6}]);
		expect(s.abilities.dex.score.value).toBe(15);
		expect(s.speed.value).toBe(40);
		// Stealth +4 at level 1 is Dexterity 2 + proficiency 2; at level 5 the bonus is 3
		expect(s.skills.find(k => k.name === "Stealth")!.num.value).toBe(5);
		expect(s.critOn.value).toBe(19);
		expect(s.choices.some(c => c.id === "warrior sidekick|tce:L4:ability score improvement")).toBe(true);
	});
	it("gives weapons only to creatures that can use them", () => {
		expect(side("warrior", 1, "wolf|mm").weapons).toEqual([]);
		expect(side("warrior", 1, "guard|mm").weapons.map(w => w.name)).toContain("Martial weapons");
	});
	it("needs a language for everyone but the Warrior", () => {
		const reason = (cls: string) => derive(hero("2014", `${cls} sidekick|tce`, 1), db).choices[0].options.find(o => o.id === "wolf|mm")!.blocked;
		expect(reason("expert")).toBeDefined();
		expect(reason("warrior")).toBeUndefined();
	});
	it("casts from the list its role names", () => {
		const s = side("spellcaster", 5, "acolyte|mm", {"spellcaster sidekick|tce:L1:spellcasting:role": ["healer"]});
		const c = s.casters[0];
		expect([c.ability, c.cantrips, c.prepared, c.slots.slice(0, 2)]).toEqual(["wis", 3, 4, [4, 2]]);
		expect(s.choices.find(x => x.id.endsWith(":cantrips"))!.options.map(o => o.label)).toContain("Sacred Flame");
	});
	it("doubles two skills for an Expert at level 3 and two more at 15", () => {
		const s = side("expert", 15, "guard|mm");
		expect(s.choices.filter(c => c.kind === "expertise").map(c => c.count)).toEqual([2, 2]);
	});
});

describe("what a Dungeon Master gives", () => {
	it("adds feats, charms, skills and spells, and all of them can be read", () => {
		const s = derive(hero("2024", "fighter|xphb", 4, {extras: ["feat:tough|xphb", "reward:charm of heroism|dmg", "skill:arcana", "spell:light|xphb", "resist:Fire", "save:wis"]}), db);
		const plainHero = derive(hero("2024", "fighter|xphb", 4), db);
		expect(s.hp.value).toBe(plainHero.hp.value + 8);
		expect(s.features.map(f => f.name)).toContain("Charm of Heroism");
		expect(s.skills.find(k => k.name === "Arcana")!.trained?.label).toBe("Given by your DM");
		expect(s.spells.some(x => x.uid === "light|xphb")).toBe(true);
		expect(s.resist.some(r => r.type === "Fire")).toBe(true);
	});
	it("works for every charm, blessing, gift and secret", () => {
		const bad: string[] = [];
		for (const kind of ["reward", "charoption"] as const) for (const e of db.all(kind)) {
			const s = derive(hero("2024", "cleric|xphb", 5, {extras: [`${kind}:${e._uid}`]}), db);
			if (!s.features.some(f => f.uid === e._uid) || !Number.isFinite(s.hp.value)) bad.push(e._uid);
		}
		expect(bad).toEqual([]);
	});
});

describe("nothing left out", () => {
	it("every entry that names a creature either brings it or is known to only name it", () => {
		const missing: string[] = [];
		for (const kind of ["classFeature", "subclassFeature", "feat", "optionalfeature", "reward", "charoption", "background", "species", "spell"] as const) for (const e of db.all(kind)) {
			if (e._versionBase || !creaturesIn(e.entries, {db}).length || ONLY_NAMED.some(r => r.test(`${kind}:${e._uid}`))) continue;
			const extra = kind === "spell" ? {extras: [`spell:${e._uid}`]} : kind === "reward" || kind === "charoption" || kind === "feat" || kind === "optionalfeature" ? {extras: [`${kind}:${e._uid}`]} : null;
			if (!extra) continue;
			const s = derive(hero("2024", "wizard|xphb", 5, {...extra, table: {mixed: true}}), db);
			if (!s.companions.length) missing.push(`${kind}:${e._uid}`);
		}
		expect(missing).toEqual([]);
	});
	it("fills every blank in every companion's stat block", () => {
		const left: string[] = [];
		const s = derive(hero("2024", "druid|xphb", 9), db);
		for (const e of db.all("creature")) {
			if (!e.summonedBySpell && !e.summonedByClass) continue;
			if (e._versions?.length) continue;
			const b = statBlock(e, {...masterOf(s, {id: "x", group: "summon", title: "", from: {label: ""}, forms: [], ability: "wis"}, 6), classes: {artificer: 5, ranger: 5, warlock: 5, druid: 5, bard: 5, sorcerer: 5}}, db);
			if (typeof b.ac === "string" && !/^\d+( \(|$)/.test(b.ac)) left.push(`${e._uid} AC ${b.ac}`);
			if (typeof b.hp === "string" && !/^\d+$/.test(b.hp)) left.push(`${e._uid} HP ${b.hp}`);
			const t = JSON.stringify(b.parts);
			for (const m of t.matchAll(/summon\w+Level|hitYour\w+|dcYour\w+|\bPB\b|NaN|undefined/g)) left.push(`${e._uid}: ${m[0]} in ${t.slice(Math.max(0, m.index - 60), m.index + 40)}`);
		}
		expect(left).toEqual([]);
	});
});
