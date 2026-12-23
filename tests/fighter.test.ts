// 2024 Fighter. Expected numbers are worked out by hand from the rules text, never copied from the engine.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, missing, type Character, type Db, type Sheet} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {choice, fighter, scores, SUB} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const sheet = (c: Character): Sheet => derive(c, db);
const attack = (s: Sheet, name: string) => s.attacks.find(a => a.name === name)!;
const skill = (s: Sheet, name: string) => s.skills.find(x => x.name === name)!;
const save = (s: Sheet, a: string) => s.saves.find(x => x.ability === a)!;
const resource = (s: Sheet, name: string) => s.resources.find(r => r.name === name);
const number = (s: Sheet, feature: string, label: string) => s.features.find(f => f.name === feature)?.numbers.find(n => n.label === label)?.num.value;

/** Soldier, +2 Strength and +1 Constitution: Strength 17, Dexterity 14, Constitution 14. */
const soldier = {background: "soldier|xphb", picks: {"bg:ability": ["str", "str", "con"], "bg:tool": ["dice set"]}};

describe("level 1", () => {
	it("Orc Soldier in chain mail with Defense", () => {
		const s = sheet(fighter(1, {species: "orc|xphb", ...soldier, picks: {
			...soldier.picks, "fighter|xphb:skill": ["perception", "survival"], "fighter|xphb:L1:fighting style": ["defense|xphb"],
			"fighter|xphb:gear": ["A"], "bg:gear": ["A"], "lang:start": ["Orc", "Giant"], "fighter|xphb:mastery": ["greatsword|xphb", "flail|xphb", "javelin|xphb"],
		}}));
		expect(missing(s)).toBe(0);
		expect(s.abilities.str.score.value).toBe(17);
		expect(s.abilities.con.score.value).toBe(14);
		expect(s.hp.value).toBe(10 + 2);
		expect(s.ac.value).toBe(16 + 1); // Dexterity never counts in heavy armor
		expect(s.pb.value).toBe(2);
		expect(s.speed.value).toBe(30); // Strength 17 is enough for chain mail's 13
		expect(s.initiative.value).toBe(2);
		expect(s.senses).toMatchObject([{name: "Darkvision", num: {value: 120}}]);
		expect(save(s, "str").num.value).toBe(3 + 2);
		expect(save(s, "con").num.value).toBe(2 + 2);
		expect(save(s, "dex").num.value).toBe(2);
		expect(skill(s, "Athletics").num.value).toBe(3 + 2);
		expect(skill(s, "Perception").num.value).toBe(0 + 2);
		expect(s.passivePerception.value).toBe(12);
		expect(skill(s, "Stealth").notes[0].text).toContain("Disadvantage");
		expect(s.languages.map(l => l.name)).toEqual(["Common", "Orc", "Giant"]);
		expect(s.tools.map(t => t.name)).toEqual(["Dice Set"]);
		const gs = attack(s, "Greatsword");
		expect(gs.hit.value).toBe(3 + 2);
		expect(gs.damage[0]).toMatchObject({dice: "2d6", bonus: {value: 3}, type: "Slashing"});
		expect(gs.mastery).toMatchObject({name: "Graze", known: true, num: {num: {value: 3}}});
		const jav = attack(s, "Javelin");
		expect(jav.damage.map(d => d.label)).toEqual(["One hand", "Thrown"]);
		expect(jav.hit.value).toBe(5); // a thrown melee weapon still uses Strength
		expect(attack(s, "Shortbow").hit.value).toBe(2 + 2);
		expect(attack(s, "Unarmed Strike").damage[0].bonus.value).toBe(1 + 3);
		// 4 GP from the class package and 14 GP from Soldier
		expect(s.coins).toBe(1800);
		expect(resource(s, "Second Wind")!.max.value).toBe(2);
		expect(resource(s, "Adrenaline Rush")).toMatchObject({max: {value: 2}, back: "Short or Long Rest"});
		expect(resource(s, "Relentless Endurance")).toMatchObject({max: {value: 1}, back: "Long Rest"});
		expect(s.carry.value).toBe(17 * 15);
	});

	it("offers only what the book offers", () => {
		const s = sheet(fighter(1, {species: "human|xphb", ...soldier}));
		expect(choice(s, "fighter|xphb:skill")).toMatchObject({count: 2});
		expect(choice(s, "fighter|xphb:skill").options.map(o => o.id).sort()).toEqual(["acrobatics", "animal handling", "athletics", "history", "insight", "intimidation", "perception", "persuasion", "survival"]);
		// Soldier already gives Athletics and Intimidation
		expect(choice(s, "fighter|xphb:skill").options.filter(o => o.blocked).map(o => o.id).sort()).toEqual(["athletics", "intimidation"]);
		expect(choice(s, "fighter|xphb:mastery").count).toBe(3);
		expect(choice(s, "sp:feat").options.filter(o => o.uid!.endsWith("|xphb") || o.uid!.includes("|xphb#")).map(o => o.label)).toEqual(["Alert", "Crafter", "Healer", "Lucky", "Magic Initiate (Cleric)", "Magic Initiate (Druid)", "Magic Initiate (Wizard)", "Musician", "Savage Attacker", "Skilled", "Tavern Brawler", "Tough"]);
		expect(choice(s, "sp:feat").options.find(o => o.blocked)?.label).toBe("Savage Attacker"); // from Soldier
		expect(choice(s, "sp:feat").options.find(o => o.recommended)?.label).toBe("Skilled");
		expect(choice(s, "fighter|xphb:L1:fighting style").options.filter(o => o.uid!.endsWith("|xphb")).map(o => o.label)).toEqual(["Archery", "Blind Fighting", "Defense", "Dueling", "Great Weapon Fighting", "Interception", "Protection", "Thrown Weapon Fighting", "Two-Weapon Fighting", "Unarmed Fighting"]);
		expect(choice(s, "lang:start").options.filter(o => !o.blocked).map(o => o.id)).toEqual(["Common Sign Language", "Draconic", "Dwarvish", "Elvish", "Giant", "Gnomish", "Goblin", "Halfling", "Orc"]);
		expect(choice(s, "sp:size").options.map(o => o.label)).toEqual(["Small", "Medium"]);
	});

	it("drops a pick that no longer fits and says why", () => {
		const s = sheet(fighter(1, {...soldier, picks: {...soldier.picks, "fighter|xphb:skill": ["athletics", "perception"]}}));
		expect(choice(s, "fighter|xphb:skill").picked).toEqual(["perception"]);
		expect(choice(s, "fighter|xphb:skill").lost).toEqual([{id: "athletics", why: "You already have this from Soldier"}]);
	});
});

describe("armor and shields", () => {
	const gear = (uids: string[], more: Partial<Character> = {}) => sheet(fighter(1, {gear: uids.map(uid => ({uid, qty: 1})), ...more}));
	it("light, medium, heavy and none", () => {
		expect(gear([]).ac.value).toBe(12);
		expect(gear(["studded leather armor|xphb"]).ac.value).toBe(14);
		expect(gear(["half plate armor|xphb"], {abilities: {method: "array", scores: scores(10, 18, 10, 10, 10, 10)}}).ac.value).toBe(17); // Dexterity counts for 2 at most
		expect(gear(["plate armor|xphb", "shield|xphb"]).ac.value).toBe(20);
		expect(gear(["plate armor|xphb"], {abilities: {method: "array", scores: scores(15, 8, 10, 10, 10, 10)}}).ac.value).toBe(18); // low Dexterity doesn't hurt in heavy armor
	});
	it("slows the hero down when armor is too heavy", () => {
		const s = gear(["chain mail|xphb"], {species: "human|xphb", abilities: {method: "array", scores: scores(12, 14, 13, 8, 10, 15)}});
		expect(s.speed.value).toBe(20);
		expect(s.warnings[0].text).toContain("needs Strength 13");
	});
	it("Defense needs armor, and can be taken off", () => {
		const picks = {"fighter|xphb:L1:fighting style": ["defense|xphb"]};
		expect(gear([], {picks}).ac.value).toBe(12);
		expect(gear(["shield|xphb"], {picks}).ac.value).toBe(14);
		expect(gear(["chain mail|xphb"], {picks}).ac.value).toBe(17);
		expect(gear(["chain mail|xphb"], {picks, worn: {armor: "none"}}).ac.value).toBe(12);
	});
	it("Medium Armor Master raises the Dexterity limit to 3, at Dexterity 16 or more", () => {
		const base = {gear: [{uid: "breastplate|xphb", qty: 1}]};
		const feat = {"fighter|xphb:L4:ability score improvement": ["medium armor master|xphb"], "fighter|xphb:L4:ability score improvement>medium armor master|xphb:ability": ["dex"]};
		const at = (dex: number) => sheet(fighter(4, {...base, abilities: {method: "array", scores: scores(13, dex, 13, 8, 10, 12)}, picks: feat})).ac.value;
		expect(at(15)).toBe(14 + 3); // the feat itself raises 15 to 16
		expect(at(14)).toBe(14 + 2);
	});
});

describe("fighting styles", () => {
	const with_ = (style: string, uids: [string, number][]) => sheet(fighter(1, {gear: uids.map(([uid, qty]) => ({uid, qty})), picks: {"fighter|xphb:L1:fighting style": [`${style}|xphb`]}}));
	it("Archery helps bows but not thrown melee weapons", () => {
		const s = with_("archery", [["longbow|xphb", 1], ["handaxe|xphb", 1], ["dart|xphb", 1]]);
		expect(attack(s, "Longbow").hit.value).toBe(2 + 2 + 2);
		expect(attack(s, "Handaxe").hit.value).toBe(2 + 2);
		expect(attack(s, "Dart").hit.value).toBe(2 + 2 + 2); // Finesse, and a Ranged weapon
	});
	it("a Lance is one-handed only in the saddle", () => {
		const a = with_("dueling", [["lance|xphb", 1]]).attacks[0];
		expect(a.properties).toContain("Two-Handed (unless mounted)");
		expect(a.damage.map(d => [d.label, d.dice, d.bonus.value - a.damage[0].bonus.value, d.when])).toEqual([["Two hands", "1d10", 0, undefined], ["One hand", "1d10", 0, "while mounted"], ["One hand", "1d10", 2, "while mounted, with no other weapon in hand"]]);
	});
	it("Dueling is a second line, only one-handed", () => {
		const s = with_("dueling", [["longsword|xphb", 1], ["greatsword|xphb", 1]]);
		expect(attack(s, "Longsword").damage.map(d => [d.label, d.dice, d.bonus.value, !!d.when])).toEqual([["One hand", "1d8", 2, false], ["One hand", "1d8", 4, true], ["Two hands", "1d10", 2, false]]);
		expect(attack(s, "Greatsword").damage).toHaveLength(1);
	});
	it("Thrown Weapon Fighting only counts when thrown", () => {
		const s = with_("thrown weapon fighting", [["handaxe|xphb", 1]]);
		expect(attack(s, "Handaxe").damage.map(d => [d.label, d.bonus.value])).toEqual([["One hand", 2], ["Thrown", 4]]);
	});
	it("Two-Weapon Fighting adds the modifier to the extra attack", () => {
		const extra = (s: Sheet) => attack(s, "Shortsword").damage.find(d => d.label.startsWith("Extra"))!.bonus.value;
		const gear: [string, number][] = [["shortsword|xphb", 1], ["scimitar|xphb", 1]];
		expect(extra(with_("two-weapon fighting", gear))).toBe(2);
		expect(extra(with_("defense", gear))).toBe(0);
	});
	it("Unarmed Fighting", () => {
		expect(attack(with_("unarmed fighting", []), "Unarmed Strike").damage.map(d => [d.dice, d.bonus.value, d.when])).toEqual([["1d6", 2, undefined], ["1d8", 2, "with no weapon or Shield in hand"]]);
	});
	it("a Blowgun's fixed damage gets no modifier", () => {
		expect(attack(with_("defense", [["blowgun|xphb", 1]]), "Blowgun").damage[0]).toMatchObject({dice: "1", bonus: {value: 0}});
	});
	it("Heavy weapons warn below 13", () => {
		const s = sheet(fighter(1, {abilities: {method: "array", scores: scores(12, 12, 12, 12, 12, 12)}, gear: [{uid: "maul|xphb", qty: 1}, {uid: "longbow|xphb", qty: 1}]}));
		expect(attack(s, "Maul").notes[0].text).toContain("Strength 13");
		expect(attack(s, "Longbow").notes[0].text).toContain("Dexterity 13");
	});
});

describe("levels", () => {
	it("Hit Points, proficiency and features grow as the tables say", () => {
		// Constitution 13 is +1: 11 at level 1, then 6 + 1 each level
		for (const [level, hp, pb, attacks, wind, masteries] of [[1, 11, 2, 1, 2, 3], [4, 32, 2, 1, 3, 4], [5, 39, 3, 2, 3, 4], [9, 67, 4, 2, 3, 4], [10, 74, 4, 2, 4, 5], [11, 81, 4, 3, 4, 5], [13, 95, 5, 3, 4, 5], [16, 116, 5, 3, 4, 6], [17, 123, 6, 3, 4, 6], [20, 144, 6, 4, 4, 6]]) {
			const s = sheet(fighter(level));
			expect([level, s.hp.value, s.pb.value, s.attacksPerAction.value, resource(s, "Second Wind")!.max.value, choice(s, "fighter|xphb:mastery").count]).toEqual([level, hp, pb, attacks, wind, masteries]);
		}
	});
	it("Action Surge and Indomitable gain uses, and appear once", () => {
		const uses = (level: number, name: string) => sheet(fighter(level)).resources.filter(r => r.name === name).map(r => r.max.value);
		expect([1, 2, 16, 17].map(l => uses(l, "Action Surge"))).toEqual([[], [1], [1], [2]]);
		expect([8, 9, 12, 13, 16, 17].map(l => uses(l, "Indomitable"))).toEqual([[], [1], [1], [2], [2], [3]]);
		expect(sheet(fighter(17)).features.filter(f => f.name === "Indomitable")).toHaveLength(1);
		expect(number(sheet(fighter(17)), "Indomitable", "Reroll bonus")).toBe(17);
	});
	it("rolled Hit Points replace the fixed value, and a level gives at least 1", () => {
		const c = fighter(3);
		c.levels[1].hp = 2;
		expect(sheet(c).hp.value).toBe(10 + 2 + 6 + 3);
		c.abilities.scores = scores(15, 14, 5, 8, 10, 12); // Constitution 5 is −3
		expect(sheet(c).hp.value).toBe(7 + 1 + 3);
	});
	it("feat slots at 4, 6, 8, 12, 14, 16 and the Epic Boon at 19", () => {
		const ids = sheet(fighter(20)).choices.filter(c => c.kind === "feat").map(c => c.id);
		expect(ids).toEqual(["fighter|xphb:L1:fighting style", ...[4, 6, 8, 12, 14, 16].map(l => `fighter|xphb:L${l}:ability score improvement`), "fighter|xphb:L19:epic boon"]);
	});
	it("feat prerequisites are checked as of the level the feat is taken", () => {
		const s = sheet(fighter(20));
		const at4 = choice(s, "fighter|xphb:L4:ability score improvement").options;
		expect(at4.find(o => o.label === "Boon of Fortitude")!.blocked).toBe("Needs level 19");
		expect(at4.find(o => o.label === "Actor")!.blocked).toBe("Needs Charisma 13");
		expect(at4.find(o => o.label === "Inspiring Leader")!.blocked).toBe("Needs Wisdom 13 or Charisma 13");
		expect(at4.find(o => o.label === "War Caster")!.blocked).toBe("Needs the Spellcasting or Pact Magic feature");
		expect(at4.find(o => o.label === "Blessed Warrior")!.blocked).toBeTruthy();
		expect(at4.find(o => o.label === "Archery")!.blocked).toBeUndefined(); // the Fighter has the Fighting Style feature
		const at19 = choice(s, "fighter|xphb:L19:epic boon").options;
		expect(at19.find(o => o.label === "Boon of Fortitude")!.blocked).toBeUndefined();
		expect(at19.find(o => o.recommended)!.label).toBe("Boon of Combat Prowess");
	});
	it("Ability Score Improvement stops at 20, Epic Boons at 30", () => {
		const L = (n: number) => `fighter|xphb:L${n}:ability score improvement`;
		const asi = (n: number, a: string[]) => ({[L(n)]: ["ability score improvement|xphb"], [`${L(n)}>ability score improvement|xphb:ability`]: a});
		const c = fighter(19, {abilities: {method: "array", scores: scores(17, 10, 10, 10, 10, 10)}, picks: {...asi(4, ["str", "str"]), ...asi(6, ["str", "str"]), "fighter|xphb:L19:epic boon": ["boon of fortitude|xphb"], "fighter|xphb:L19:epic boon>boon of fortitude|xphb:ability": ["str"]}});
		const s = sheet(c);
		expect(s.abilities.str.score.value).toBe(21);
		expect(s.hp.value).toBe(10 + 18 * 6 + 40);
		expect(choice(s, `${L(8)}`).options.find(o => o.label === "Ability Score Improvement")!.blocked).toBeUndefined();
	});
	it("a rise in Constitution counts for every level", () => {
		const L = "fighter|xphb:L4:ability score improvement";
		const s = sheet(fighter(8, {picks: {[L]: ["durable|xphb"]}})); // Constitution 13 to 14
		expect(s.hp.value).toBe(10 + 7 * 6 + 8 * 2);
	});
});

describe("feats with sums", () => {
	const L4 = "fighter|xphb:L4:ability score improvement";
	const take = (feat: string, level = 4, more: Record<string, string[]> = {}, rest: Partial<Character> = {}) => sheet(fighter(level, {...rest, picks: {[L4]: [`${feat}|xphb`], ...Object.fromEntries(Object.entries(more).map(([k, v]) => [`${L4}>${feat}|xphb:${k}`, v]))}}));
	it("Tough, Alert, Speedy", () => {
		expect(take("tough", 8).hp.value).toBe(10 + 7 * 6 + 8 + 16);
		expect(take("alert", 5).initiative.value).toBe(2 + 3);
		expect(take("speedy", 4, {ability: ["dex"]}, {species: "human|xphb"}).speed.value).toBe(40);
		expect(take("athlete", 4, {ability: ["dex"]}, {species: "goliath|xphb"}).speeds).toMatchObject([{name: "Climb", num: {value: 35}}]);
	});
	it("Great Weapon Master adds the Proficiency Bonus to Heavy weapons only", () => {
		const s = take("great weapon master", 5, {}, {gear: [{uid: "greataxe|xphb", qty: 1}, {uid: "longsword|xphb", qty: 1}]});
		expect(attack(s, "Greataxe").damage.map(d => d.bonus.value)).toEqual([3, 6]); // Strength 16
		expect(attack(s, "Longsword").damage.map(d => d.bonus.value)).toEqual([3, 3]);
	});
	it("Resilient gives the save and raises the score", () => {
		const s = take("resilient", 4, {ability: ["wis"]});
		expect(s.abilities.wis.score.value).toBe(11);
		expect(save(s, "wis").num.value).toBe(0 + 2);
		expect(choice(s, `${L4}>resilient|xphb:ability`).options.filter(o => o.blocked).map(o => o.id)).toEqual(["str", "con"]);
	});
	it("Observant gives proficiency, or Expertise if the hero already has it", () => {
		const base = {abilities: {method: "array" as const, scores: scores(15, 14, 13, 8, 13, 12)}};
		const plain = take("observant", 5, {ability: ["wis"], skill: ["perception"]}, base);
		expect(skill(plain, "Perception").num.value).toBe(2 + 3);
		const c = fighter(5, {...base, picks: {"fighter|xphb:skill": ["perception", "survival"], [L4]: ["observant|xphb"], [`${L4}>observant|xphb:ability`]: ["wis"], [`${L4}>observant|xphb:skill`]: ["perception"]}});
		expect(skill(sheet(c), "Perception").num.value).toBe(2 + 6);
		expect(sheet(c).passivePerception.value).toBe(18);
	});
	it("save DCs come from the text", () => {
		// Shield Master raises Strength 15 to 16: 8 + 3 + 3 at level 5
		expect(number(take("shield master", 5), "Shield Master", "Save DC")).toBe(14);
		// Telekinetic uses the ability it raised: Charisma 12 to 13 is still +1
		expect(number(take("telekinetic", 5, {ability: ["cha"]}), "Telekinetic", "Save DC")).toBe(12);
	});
	it("Fey-Touched casts with the ability it raised", () => {
		const s = take("fey-touched", 4, {ability: ["cha"], spell: ["magic missile|xphb"]});
		expect(s.spells.map(x => x.uid)).toEqual(["misty step|xphb"]); // Magic Missile is an Evocation, which the feat doesn't allow
		expect(choice(s, `${L4}>fey-touched|xphb:spell`).options.every(o => ["D", "E"].includes(db.need("spell", o.uid!).school))).toBe(true);
		const t = take("fey-touched", 4, {ability: ["cha"], spell: ["command|xphb"]});
		expect(t.spells.map(x => [x.uid, x.ability, x.free?.back])).toEqual([["misty step|xphb", "cha", "Long Rest"], ["command|xphb", "cha", "Long Rest"]]);
	});
	it("Ritual Caster's spells follow the Proficiency Bonus", () => {
		const at = (level: number) => choice(take("ritual caster", level, {ability: ["cha"]}, {abilities: {method: "array", scores: scores(15, 10, 12, 8, 14, 13)}}), `${L4}>ritual caster|xphb:spell`);
		expect([4, 5, 9, 13, 17].map(l => at(l).count)).toEqual([2, 3, 4, 5, 6]);
		expect(at(4).options.every(o => { const x = db.need("spell", o.uid!); return x.level === 1 && x.meta?.ritual; })).toBe(true);
	});
	it("Crafter takes a fifth off, and Lucky gives points", () => {
		expect(resource(take("lucky", 9), "Luck Points")!.max.value).toBe(4);
		expect(take("crafter").features.some(f => f.name === "Crafter")).toBe(true);
	});
});

describe("subclasses", () => {
	const as = (name: string, level: number, picks: Record<string, string[]> = {}, rest: Partial<Character> = {}) => sheet(fighter(level, {...rest, picks: {"fighter|xphb:subclass": [SUB(name)], ...picks}}));
	it("are chosen at level 3, the handbook's own first", () => {
		expect(sheet(fighter(2)).choices.some(c => c.kind === "subclass")).toBe(false);
		expect(choice(sheet(fighter(3)), "fighter|xphb:subclass").options.map(o => o.label)).toEqual(["Battle Master", "Champion", "Eldritch Knight", "Psi Warrior", "Arcane Archer", "Banneret", "Cavalier", "Echo Knight", "Rune Knight", "Samurai"]);
	});
	it("Battle Master: dice, maneuvers and save DC", () => {
		const id = `fighter|xphb:${SUB("battle master")}:maneuvers`;
		for (const [level, dice, die, known] of [[3, 4, "d8", 3], [7, 5, "d8", 5], [10, 5, "d10", 7], [15, 6, "d10", 9], [18, 6, "d12", 9]]) {
			const s = as("battle master", level as number);
			expect(resource(s, "Superiority Dice")).toMatchObject({max: {value: dice}, die, back: "Short or Long Rest"});
			expect(choice(s, id).count).toBe(known);
		}
		const s = as("battle master", 3);
		expect(choice(s, id).options.filter(o => o.uid!.endsWith("|xphb"))).toHaveLength(20);
		expect(number(s, "Combat Superiority", "Save DC")).toBe(8 + 2 + 2);
		expect(resource(as("battle master", 7), "Know Your Enemy")!.max.value).toBe(1);
		// "Each time you learn new maneuvers, you can also replace one": at 7, 10 and 15 only
		expect([4, 6, 7, 8, 10, 11, 15, 16].filter(l => choice(as("battle master", l), id).swap)).toEqual([7, 10, 15]);
	});
	it("Champion: critical hits, Advantage and a second style", () => {
		expect([2, 3, 14, 15].map(l => as("champion", l).critOn.value)).toEqual([20, 19, 19, 18]);
		const s = as("champion", 7, {"fighter|xphb:L1:fighting style": ["defense|xphb"]});
		expect(s.notes.filter(n => n.on === "initiative" || n.on === "skill:athletics")).toHaveLength(2);
		const extra = choice(s, `fighter|xphb:${SUB("champion")}:L7:fighting style`);
		expect(extra.options.find(o => o.label === "Defense")!.blocked).toBe("You already have this feat");
		expect(extra.swap).toBeUndefined(); // only the level 1 style can be swapped
		expect(choice(s, "fighter|xphb:L1:fighting style").swap).toMatchObject({count: 1, when: "level"});
		expect(number(as("champion", 18), "Survivor", "Heals each turn")).toBe(6);
	});
	it("Eldritch Knight: cantrips, prepared spells and slots", () => {
		const id = `fighter|xphb:${SUB("eldritch knight")}`;
		for (const [level, cantrips, spells, slots, top] of [[3, 2, 3, [2, 0, 0, 0], 1], [7, 2, 5, [4, 2, 0, 0], 2], [10, 3, 7, [4, 3, 0, 0], 2], [13, 3, 9, [4, 3, 2, 0], 3], [20, 3, 13, [4, 3, 3, 1], 4]] as const) {
			const s = as("eldritch knight", level);
			expect(choice(s, `${id}:cantrips`).count).toBe(cantrips);
			expect(choice(s, `${id}:spells`).count).toBe(spells);
			expect(s.slots).toEqual(slots);
			expect(Math.max(...choice(s, `${id}:spells`).options.map(o => db.need("spell", o.uid!).level))).toBe(top);
		}
		const s = as("eldritch knight", 5, {}, {abilities: {method: "array", scores: scores(15, 10, 13, 14, 12, 8)}});
		expect(s.casters[0]).toMatchObject({ability: "int", dc: {value: 8 + 2 + 3}, attack: {value: 5}});
		expect(choice(s, `${id}:spells`).options.filter(o => o.recommended).map(o => o.label)).toEqual(["Burning Hands", "Jump", "Shield"]);
		expect(choice(s, `${id}:cantrips`).options.filter(o => o.recommended).map(o => o.label)).toEqual(["Ray of Frost", "Shocking Grasp"]);
		expect(choice(s, "fighter|xphb:L4:ability score improvement").options.find(o => o.label === "War Caster")!.blocked).toBeUndefined();
	});
	it("Psi Warrior: energy dice, save DC and Telekinesis", () => {
		for (const [level, n, die] of [[3, 4, "d6"], [5, 6, "d8"], [9, 8, "d8"], [11, 8, "d10"], [13, 10, "d10"], [17, 12, "d12"]]) {
			expect(resource(as("psi warrior", level as number), "Psionic Energy Dice")).toMatchObject({max: {value: n}, die});
		}
		const s = as("psi warrior", 18, {}, {abilities: {method: "array", scores: scores(15, 13, 14, 16, 10, 8)}});
		expect(number(s, "Telekinetic Thrust", "Save DC")).toBe(8 + 3 + 6);
		expect(number(s, "Bulwark of Force", "Creatures shielded")).toBe(3);
		expect(number(as("psi warrior", 15), "Bulwark of Force", "Creatures shielded")).toBe(1); // Intelligence 8 still shields one
		expect(s.resist.map(r => r.type)).toContain("Psychic");
		expect(s.spells).toMatchObject([{uid: "telekinesis|xphb", ability: "int", free: {max: {value: 1}}}]);
	});
});

describe("species", () => {
	const be = (species: string, level = 1, picks: Record<string, string[]> = {}) => sheet(fighter(level, {species: `${species}|xphb`, picks}));
	it("Dwarf", () => {
		const s = be("dwarf", 5);
		expect(s.hp.value).toBe(10 + 4 * 6 + 5 + 5);
		expect(s.resist.map(r => r.type)).toEqual(["Poison"]);
		expect(resource(s, "Stonecunning")!.max.value).toBe(3);
	});
	it("Elf lineages", () => {
		const elf = (l: string, level: number, more = {}) => be("elf", level, {"sp:lineage": [`elf; ${l} lineage|xphb`], "sp:spellAbility": ["int"], ...more});
		expect(elf("drow", 1).senses[0].num.value).toBe(120);
		expect(elf("wood elf", 1).speed.value).toBe(35);
		expect([1, 3, 5].map(l => elf("wood elf", l).spells.map(x => x.ent.name))).toEqual([["Druidcraft"], ["Druidcraft", "Longstrider"], ["Druidcraft", "Longstrider", "Pass without Trace"]]);
		expect(elf("high elf", 1).spells.map(x => x.ent.name)).toEqual(["Prestidigitation"]);
		expect(elf("high elf", 5, {"sp:spell": ["light|xphb"]}).spells.map(x => [x.ent.name, x.how, x.ability])).toEqual([["Detect Magic", "always", "int"], ["Misty Step", "always", "int"], ["Light", "cantrip", "int"]]);
	});
	it("a species waits for its lineage instead of guessing", () => {
		for (const name of ["elf", "gnome", "tiefling", "dragonborn", "goliath"]) {
			const s = be(name, 5);
			expect([s.spells.length, s.resist.length, choice(s, "sp:lineage").picked.length], name).toEqual([0, 0, 0]);
		}
	});
	it("Tiefling: the Abyssal legacy sees 60 feet, as its text says", () => {
		const s = be("tiefling", 1, {"sp:lineage": ["tiefling; abyssal legacy|xphb"]});
		expect(s.senses[0].num.value).toBe(60);
		expect(s.resist.map(r => r.type)).toEqual(["Poison"]);
	});
	it("Dragonborn breath grows and its wings wait for level 5", () => {
		const s = (l: number) => be("dragonborn", l, {"sp:lineage": ["dragonborn (gold)|xphb"]});
		expect([1, 5, 11, 17].map(l => number(s(l), "Breath Weapon", "Damage"))).toEqual([1, 2, 3, 4]);
		expect(number(s(1), "Breath Weapon", "Save DC")).toBe(8 + 1 + 2);
		expect([4, 5].map(l => s(l).features.some(f => f.name === "Draconic Flight"))).toEqual([false, true]);
		expect(s(1).resist.map(r => r.type)).toEqual(["Fire"]);
	});
	it("Goliath carries like someone Large", () => {
		expect(be("goliath").carry.value).toBe(15 * 30);
		expect(be("goliath").speed.value).toBe(35);
	});
	it("Forest Gnome talks to animals as often as the Proficiency Bonus", () => {
		const s = be("gnome", 5, {"sp:lineage": ["gnome; forest gnome lineage|xphb"], "sp:spellAbility": ["wis"]});
		expect(s.spells.find(x => x.ent.name === "Speak with Animals")!.free!.max.value).toBe(3);
		expect(s.notes.filter(n => n.text === "Advantage").map(n => n.on)).toEqual(["save:int", "save:wis", "save:cha"]);
	});
	it("Aasimar's revelation waits for level 3", () => {
		expect([2, 3].map(l => resource(be("aasimar", l), "Celestial Revelation")?.max.value)).toEqual([undefined, 1]);
	});
});

describe("backgrounds and gear", () => {
	it("Scribe gets three flasks of oil and twelve sheets of parchment", () => {
		const s = sheet(fighter(1, {background: "scribe|xphb", picks: {"bg:gear": ["A"]}}));
		expect(Object.fromEntries(s.gear.map(g => [g.name, g.qty]))).toMatchObject({Oil: 3, Parchment: 12});
		expect(s.coins).toBe(2300);
	});
	it("Artisan's tools are the ones the hero is proficient with", () => {
		const s = sheet(fighter(1, {background: "artisan|xphb", picks: {"bg:tool": ["smith's tools"], "bg:gear": ["A"]}}));
		expect(s.gear.map(g => g.name)).toContain("Smith's Tools");
		expect(s.choices.some(c => c.id.endsWith(":kind"))).toBe(false);
	});
	it("Wayfarer's gaming set can be any", () => {
		const s = sheet(fighter(1, {background: "wayfarer|xphb", picks: {"bg:gear": ["A"]}}));
		expect(s.choices.find(c => c.id.endsWith(":kind"))!.options.map(o => o.label)).toEqual(["Dice Set", "Dragonchess Set", "Playing Cards", "Three-Dragon Ante Set"]);
	});
	it("Sage's Magic Initiate offers Wizard spells", () => {
		const s = sheet(fighter(1, {background: "sage|xphb"}));
		expect(choice(s, "bg:feat:spell").count + choice(s, "bg:feat:spell2").count).toBe(3);
		const names = [...choice(s, "bg:feat:spell").options, ...choice(s, "bg:feat:spell2").options].map(o => o.label);
		expect(names).toContain("Fire Bolt");
		expect(names).toContain("Magic Missile");
		expect(names).not.toContain("Sacred Flame");
		expect(choice(s, "bg:feat:spell").swap).toMatchObject({count: 1, when: "level"});
	});
	it("bought gear costs money, gifts don't", () => {
		const s = sheet(fighter(1, {picks: {"fighter|xphb:gear": ["C"]}, gear: [{uid: "longsword|xphb", qty: 1, paid: 1500}, {uid: "shield|xphb", qty: 1}]}));
		expect(s.coins).toBe(15500 - 1500);
		expect(s.ac.value).toBe(14);
	});
});
