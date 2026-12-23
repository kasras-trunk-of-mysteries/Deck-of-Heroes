// Companions, familiars, animal shapes and sidekicks, with numbers worked out by hand from the book's text.
import {beforeAll, describe, expect, it} from "vitest";
import {companionBlock, creaturesIn, derive, masterOf, newCharacter, ONLY_NAMED, plain, statBlock, type Character, type Db, type Sheet} from "../engine/index.ts";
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

describe("Tasha's optional subclass features", () => {
	const picks = {"ranger|phb:subclass": ["beast master|ranger|phb|phb"]}, id = "ranger|phb:beast master|ranger|phb|phb:L3:instead";
	it("replace the old feature only when chosen", () => {
		const names = (p = {}) => derive(hero("2014", "ranger|phb", 5, {picks: {...picks, ...p}}), db).features.map(f => f.name);
		expect(names()).toContain("Ranger's Companion");
		expect(names()).not.toContain("Primal Companion");
		const taken = names({[id]: ["primal companion|ranger|phb|beast master|phb|3|tce"]});
		expect(taken).toContain("Primal Companion");
		expect(taken).not.toContain("Ranger's Companion");
	});
	it("never come on top of what they replace, for any subclass", () => {
		const bad: string[] = [];
		for (const s of db.all("subclass")) {
			const cls = `${s.className}|${s.classSource}`.toLowerCase();
			const f = derive(hero("2014", cls, 20, {table: {mixed: true}, picks: {[`${cls}:subclass`]: [s._uid]}}), db).features.map(x => x.name);
			for (const [a, z] of [["Blessed Strikes", "Divine Strike"], ["Blessed Strikes", "Potent Spellcasting"], ["Primal Companion", "Ranger's Companion"]]) if (f.includes(a) && f.includes(z)) bad.push(`${s._uid}: ${a}`);
		}
		expect(bad).toEqual([]);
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
	it("keeps its own attacks and raises them", () => {
		// Wolf: Bite +4, 2d4 + 2, DC 11. Level 5: one more Proficiency Bonus. Attacker: +2. Dexterity 15 raised to 17: +1 to hit and damage
		const s = side("warrior", 5, "wolf|mm", {"warrior sidekick|tce:L1:martial role:role": ["attacker"], "warrior sidekick|tce:L4:ability score improvement": ["scores"], "warrior sidekick|tce:L4:ability score improvement:ability": ["dex", "dex"]});
		const bite = s.attacks[0];
		expect(bite.name).toBe("Bite");
		expect(bite.hit.value).toBe(4 + 1 + 2 + 1);
		expect([bite.damage[0].dice, bite.damage[0].bonus.value, bite.damage[0].type]).toEqual(["2d4", s.abilities.dex.mod, "Piercing"]);
		expect(bite.notes[0].text).toContain("DC 12 Strength saving throw");
		expect(s.abilities.dex.mod).toBe(3);
	});
	it("can read every attack of every possible sidekick", () => {
		const bad: string[] = [];
		const options = derive(hero("2014", "warrior sidekick|tce", 1, {table: {mixed: true}}), db).choices[0].options;
		expect(options.length).toBeGreaterThan(600);
		for (const o of options) {
			const s = derive({...hero("2014", "warrior sidekick|tce", 1, {table: {mixed: true}}), picks: {"warrior sidekick|tce:creature": [o.id]}}, db), e = db.need("creature", o.id);
			const printed = (e.action ?? []).filter((a: any) => /@atk.*@hit.*\{@h\}/.test(JSON.stringify(a.entries))).length;
			const read = s.attacks.filter(a => a.id.startsWith("own:"));
			if (read.length < printed || read.some(a => !Number.isFinite(a.hit.value) || a.damage.some(d => !Number.isFinite(d.bonus.value)))) bad.push(`${o.id} ${read.length}/${printed}`);
			if (s.hp.value !== e.hp.average || s.ac.value < 5) bad.push(`${o.id} HP ${s.hp.value}, AC ${s.ac.value}`);
		}
		expect(bad).toEqual([]);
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

describe("what the hero's features add to a companion", () => {
	const lv = (cls: string, n: number) => Array.from({length: n}, () => ({cls}));
	const scores = {str: 10, dex: 14, con: 14, int: 16, wis: 14, cha: 10};
	const block = (edition: "2014" | "2024", more: object, find: (c: any) => boolean, form?: string) => {
		const char = {...newCharacter(edition, "t", "Test"), abilities: {method: "array", scores}, table: {mixed: true}, ...more} as any;
		const s = derive(char, db), c = s.companions.find(find)!;
		return companionBlock(db, char, s, c, form ?? c.forms[0]);
	};
	const n = (x: any): number => (typeof x === "string" ? parseInt(x) : x.value);
	it("Armor Class, Hit Points and speeds", () => {
		// Steel Defender: AC 15, +2 at level 15
		const def = (l: number) => block("2014", {levels: lv("artificer|tce", l), picks: {"artificer|tce:subclass": ["battle smith|artificer|tce|tce"]}}, c => /^steel defender/.test(c.id));
		expect([n(def(14).ac), n(def(15).ac)]).toEqual([15, 17]);
		// The drake flies as fast as it walks from level 7, and is Large at 15
		const drake = (l: number) => block("2014", {levels: lv("ranger|phb", l), picks: {"ranger|phb:subclass": ["drakewarden|ranger|phb|ftd"]}}, c => /^drake companion/.test(c.id));
		expect(drake(6).speed).toBe("40 ft.");
		expect(drake(7).speed).toBe("40 ft., Fly 40 ft.");
		expect([drake(6).line, drake(7).line, drake(15).line].map(l => l.split(" ")[0])).toEqual(["Small", "Medium", "Large"]);
		expect(drake(15).changes.join()).toContain("extra 2d6");
		// Undead Thralls: a skeleton has 13 Hit Points, and a level 6 Necromancer adds 6
		const bones = block("2014", {levels: lv("wizard|phb", 6), picks: {"wizard|phb:subclass": ["necromancy|wizard|phb|phb"], "wizard|phb:spells": ["animate dead|phb"], "wizard|phb:spellbook": ["animate dead|phb"]}, extras: ["feat:magic initiate|phb"]}, c => c.id === "spell:animate dead|phb", "skeleton|mm");
		expect(n(bones.hp)).toBe(19);
		// Familiar Friend: twice the character level
		const cat = block("2024", {levels: lv("wizard|xphb", 5), extras: ["feat:familiar friend|au"], picks: {"familiar:form": ["cat|xmm"]}}, c => c.group === "familiar", "cat|xmm");
		expect(n(cat.hp)).toBe(Number(db.need("creature", "cat|xmm").hp.average) + 10);
	});
	it("a draconic familiar is always a pseudodragon", () => {
		const char = {...newCharacter("2014", "t", "Test"), abilities: {method: "array", scores}, levels: lv("fighter|phb", 3), extras: ["reward:draconic familiar|ftd"], table: {mixed: true}} as any;
		const s = derive(char, db);
		expect(s.companions.find(c => c.group === "familiar")?.forms).toEqual(["pseudodragon|mm"]);
		expect(s.choices.some(c => c.id === "familiar:form")).toBe(false);
	});
});
