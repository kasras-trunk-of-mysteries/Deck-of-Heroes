// Whole heroes, worked out by hand from the books. The comments show the sums.
import {beforeAll, describe, expect, it} from "vitest";
import {derive, newCharacter, type Ability, type Character, type Sheet} from "../engine/index.ts";
import type {Db} from "../engine/loader/load.ts";
import {getDb} from "../tools/read-node.ts";
import {scores} from "./helpers.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
type Levels = [string, number][];
/** Only what the levels bring: no species, background or feats that would blur the sums. */
const bare = (edition: "2014" | "2024", levels: Levels, s: Record<Ability, number>, more: Partial<Character> = {}): Sheet =>
	derive({...newCharacter(edition, "t", "2026"), levels: levels.flatMap(([cls, n]) => Array.from({length: n}, () => ({cls}))), abilities: {method: "dice", scores: s}, ...more} as Character, db);
const slots = (s: Sheet) => s.slots.join("/").replace(/(\/0)+$/, "");
const saves = (s: Sheet) => s.saves.filter(x => x.trained).map(x => x.ability).join(" ");
const uses = (s: Sheet, name: string) => s.resources.filter(r => r.name === name).map(r => r.max.value);

describe("multiclass spell slots", () => {
	it("adds full, half and third casters, each edition rounding its own way", () => {
		expect(slots(bare("2014", [["wizard|phb", 5], ["cleric|phb", 3]], scores(10, 14, 14, 16, 14, 10)))).toBe("4/3/3/2"); // 5 + 3 = 8
		expect(slots(bare("2014", [["paladin|phb", 5], ["sorcerer|phb", 3]], scores(14, 10, 14, 10, 10, 16)))).toBe("4/3/2"); // 2 + 3 = 5
		expect(slots(bare("2024", [["paladin|xphb", 5], ["sorcerer|xphb", 3]], scores(14, 10, 14, 10, 10, 16)))).toBe("4/3/3"); // 3 + 3 = 6
		const ek = {picks: {"fighter|phb:subclass": ["eldritch knight|fighter|phb|phb"]}};
		expect(slots(bare("2014", [["fighter|phb", 7], ["wizard|phb", 3]], scores(14, 14, 14, 16, 10, 10), ek))).toBe("4/3/2"); // 2 + 3 = 5
		expect(slots(bare("2014", [["artificer|tce", 5], ["wizard|phb", 1]], scores(10, 14, 14, 16, 10, 10)))).toBe("4/3"); // 3 + 1 = 4
	});
	it("uses a lone half caster's own table", () => {
		expect(slots(bare("2014", [["paladin|phb", 5], ["fighter|phb", 1]], scores(14, 10, 14, 10, 10, 16)))).toBe("4/2");
	});
	it("keeps Pact Magic apart", () => {
		const s = bare("2024", [["warlock|xphb", 3], ["sorcerer|xphb", 3]], scores(10, 14, 14, 10, 10, 16));
		expect(slots(s)).toBe("4/2");
		expect(s.casters.find(c => c.pact)?.slots.join("/")).toMatch(/^0\/2(\/0)*$/);
	});
});

describe("features that don't add up", () => {
	it("only the first Unarmored Defense counts in 2014", () => {
		const s = scores(14, 14, 18, 10, 13, 10);
		expect(bare("2014", [["barbarian|phb", 1], ["monk|phb", 1]], s).ac.value).toBe(16); // 10 + 2 + 4
		expect(bare("2014", [["monk|phb", 1], ["barbarian|phb", 1]], s).ac.value).toBe(13); // 10 + 2 + 1
		// The 2024 rules only say to use one way at a time, so the hero may use the better one
		expect(bare("2024", [["monk|xphb", 1], ["barbarian|xphb", 1]], s).ac.value).toBe(16);
	});
	it("two Extra Attacks are still two attacks, and a Fighter's own third is not lost", () => {
		const s = scores(16, 14, 14, 10, 10, 10);
		expect(bare("2024", [["fighter|xphb", 5], ["barbarian|xphb", 5]], s).attacksPerAction.value).toBe(2);
		expect(bare("2014", [["fighter|phb", 11], ["barbarian|phb", 5]], s).attacksPerAction.value).toBe(3);
	});
	it("Channel Divinity: one pool in 2014, a pool per class in 2024", () => {
		const s = scores(14, 10, 14, 10, 16, 14);
		expect(uses(bare("2014", [["cleric|phb", 6], ["paladin|phb", 4]], s), "Channel Divinity")).toEqual([2]);
		expect(uses(bare("2024", [["cleric|xphb", 6], ["paladin|xphb", 3]], s), "Channel Divinity")).toEqual([3, 2]);
	});
});

describe("what a second class brings", () => {
	it("saving throws and the big first Hit Die only from the first class", () => {
		const s = scores(14, 10, 14, 14, 10, 10);
		const wf = bare("2014", [["wizard|phb", 1], ["fighter|phb", 1]], s), fw = bare("2014", [["fighter|phb", 1], ["wizard|phb", 1]], s);
		expect([wf.hp.value, fw.hp.value]).toEqual([16, 18]); // 6+2 + 6+2, and 10+2 + 4+2
		expect([saves(wf), saves(fw)]).toEqual(["int wis", "str con"]);
	});
	it("no heavy armor for a Wizard who becomes a Fighter", () => {
		const armor = (l: Levels) => bare("2014", l, scores(14, 10, 14, 14, 10, 10)).armor.map(a => a.name);
		expect(armor([["wizard|phb", 1], ["fighter|phb", 1]])).toEqual(["Light armor", "Medium armor", "Shields"]);
		expect(armor([["fighter|phb", 1], ["wizard|phb", 1]])).toContain("Heavy armor");
	});
});

describe("mistakes of the old builder", () => {
	it("2024 Draconic Resilience is 10 + Dexterity + Charisma, and the 2014 one 13 + Dexterity", () => {
		const s = scores(8, 14, 14, 10, 10, 16);
		const now = bare("2024", [["sorcerer|xphb", 5]], s, {picks: {"sorcerer|xphb:subclass": ["draconic|sorcerer|xphb|xphb"]}});
		expect([now.ac.value, now.hp.value]).toEqual([15, 37]); // 8 + 4 × 6 = 32, + 3 at level 3 and 1 for each level after
		const then = bare("2014", [["sorcerer|phb", 5]], s, {picks: {"sorcerer|phb:subclass": ["draconic|sorcerer|phb|phb"]}});
		expect([then.ac.value, then.hp.value]).toEqual([15, 37]); // 13 + 2, and 32 + 5
	});
	it("a Monk fights with Dexterity", () => {
		const s = bare("2024", [["monk|xphb", 5]], scores(8, 18, 14, 10, 14, 10), {gear: [{uid: "quarterstaff|xphb", qty: 1}]} as any);
		const staff = s.attacks.find(a => a.uid === "quarterstaff|xphb")!;
		expect([staff.hit.value, staff.damage[0].dice, staff.damage[0].bonus.value]).toEqual([7, "1d8", 4]); // 4 + 3; the Martial Arts die is a d8 at level 5
	});
});

it("a level 6 Lunar Sorcerer from a real table comes out the same, number for number", () => {
	const v = (s: string) => s.split(", ").map(x => (x.includes("|") ? x : `${x}|phb`));
	const S = "sorcerer|phb";
	const s = derive({...newCharacter("2014", "t", "2026"), levels: Array.from({length: 6}, () => ({cls: S})), species: "human (variant)|phb", background: "mage of high sorcery|dsotdq",
		abilities: {method: "dice", scores: scores(11, 16, 17, 13, 11, 17)},
		picks: {
			[`${S}:subclass`]: ["lunar|sorcerer|phb|dsotdq"], [`${S}:skill`]: ["insight", "persuasion"], "sp:ability": ["con", "dex"], "sp:skill": ["deception"], "sp:language": ["Elvish"], "sp:feat": ["telekinetic|tce"], "sp:feat>telekinetic|tce:ability": ["cha"],
			"bg:language": ["Draconic", "Dwarvish"], "bg:feat:spells": ["lunitari"], "bg:feat:spellAbility": ["cha"], "bg:feat:spell": ["minor illusion|phb"], "bg:feat:spell2": ["disguise self|phb", "feather fall|phb"],
			[`${S}:gear:way`]: ["gold"], [`${S}:L4:ability score improvement`]: ["scores"], [`${S}:L4:ability score improvement:ability`]: ["cha", "cha"], [`${S}:metamagic`]: v("quickened spell, twinned spell"),
			"dm:feat:adept of the red robes|dsotdq:spellAbility": ["cha"], "dm:feat:adept of the red robes|dsotdq:spell": ["mirror image|phb"],
			[`${S}:cantrips`]: v("fire bolt, ray of frost, mind sliver|tce, light, prestidigitation"), [`${S}:spells`]: v("ice knife|xge, fireball, lightning bolt, misty step, counterspell, magic missile, suggestion"),
		},
		dm: {allow: ["bg:language>Draconic"]}, extras: ["feat:adept of the red robes|dsotdq", "armor:medium"], gear: [{uid: "mithral breastplate|dmg", qty: 1}]} as any, db);
	expect(s.choices.filter(c => !c.optional && (c.picked.length !== c.count || c.lost.length)).map(c => c.id)).toEqual([]);
	expect(Object.values(s.abilities).map(a => a.score.value)).toEqual([11, 17, 18, 13, 11, 20]);
	expect([s.ac.value, s.hp.value, s.initiative.value, s.pb.value]).toEqual([16, 50, 3, 3]); // 14 + 2; 6 + 4 + 5 × (4 + 4)
	expect(s.saves.map(x => x.num.value)).toEqual([0, 3, 7, 1, 0, 8]);
	expect([s.casters[0].dc.value, s.casters[0].attack.value, slots(s)]).toEqual([16, 8, "4/3/3"]);
	expect([uses(s, "Sorcery Points"), uses(s, "Lunar Boons"), uses(s, "Magical Balance")]).toEqual([[6], [3], [3]]);
	expect(s.spells.filter(x => x.free).map(x => x.ent.name).sort()).toEqual(["Color Spray", "Disguise Self", "Feather Fall", "Mirror Image", "Ray of Sickness", "Shield"]);
});
