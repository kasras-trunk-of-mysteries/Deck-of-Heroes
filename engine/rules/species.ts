// Species traits from every book but the 2024 Player's Handbook, where the data's fields leave something out.
import {cap, num, sum} from "../model.ts";
import {SKILLS, type Build, type Owner, type Rule} from "../derive/build.ts";
import {adv, askOne, askSkillOrTool, hooks, least1, plus, trait} from "./kit.ts";

const legacy = (uid: string): Rule => trait(uid, ["If you don't keep any of those elements or you choose this lineage at character creation, you gain proficiency in two skills of your choice."], {
	gain: (b, o) => b.askProf(`${o.id}:legacy`, "skill", Object.keys(SKILLS), 2, o),
});
/** The one trait a weapon comes from, for whoever taps it. */
const partNamed = (entries: any[], name: string): any[] => { const e = entries.find(x => x?.name === name); return e ? e.entries : entries; };
const natural = (uid: string, n: number, quote: string): Rule => trait(uid, [quote], {gain: (b, o) => b.addArmorFormula(o, 10 + n, ["dex"])});
const enhance = (b: Build, o: Owner) => {
	const all = (o.ent.entries as any[]).filter(e => e?.name || e?.items).flatMap(e => (e.items ? e.items : [e]));
	const named = (list: string[]) => list.map(n => ({id: n.toLowerCase(), label: n, kind: "species" as const, uid: o.src.uid, part: n}));
	const early = ["Manta Glide", "Nimble Climber", "Underwater Adaptation"], late = ["Grappling Appendage", "Carapace", "Acid Spit"];
	const got = [...b.pick({id: `${o.id}:first`, kind: "option", title: "Animal Enhancement", ask: "Choose how your body was altered.", count: 1, options: named(early), owner: o})];
	if (b.level >= 5) got.push(...b.pick({id: `${o.id}:second`, kind: "option", title: "Second Animal Enhancement", ask: "Choose a second alteration.", count: 1, options: named([...early.filter(n => !got.includes(n.toLowerCase())), ...late]), owner: o}));
	if (got.includes("nimble climber")) b.moveAs("Climb", 1, o.src);
	if (got.includes("underwater adaptation")) b.moveAs("Swim", 1, o.src);
	if (got.includes("carapace")) b.acBonus.push({value: 1, src: o.src, when: s => !/^HA/.test(String(s.armor?.type))});
	if (got.includes("grappling appendage")) hooks(b).unarmed.push({dice: "1d6", src: o.src, when: "with a grappling appendage"});
	if (got.includes("acid spit")) b.onFinish(() => { b.show(o, {label: "Acid damage", num: num(b.level >= 17 ? 4 : b.level >= 11 ? 3 : 2, `Character level ${b.level}`), unit: "d10"}); b.show(o, {label: "Save DC", num: b.dc("con")}); });
	void all;
};

/** Proficiencies that last until the next long rest. They are chosen like any other, and may be chosen anew after each rest. */
const daily = (quote: string) => ({swap: {count: 9, when: "rest" as const, quote}});
const TRANCE = "Whenever you finish this trance, you can gain two proficiencies that you don't have, each one with a weapon or a tool of your choice selected from the Player's Handbook.";
const LADEN = "Whenever you finish this trance, you can change your season, and you can gain two proficiencies that you don't have, each one with a weapon or a tool of your choice selected from the Player's Handbook.";
const ASTRAL = "Whenever you finish this trance, you gain proficiency in one skill of your choice and with one weapon or tool of your choice, selected from the Player's Handbook.";
const GITH = "Whenever you finish a long rest, you gain proficiency in one skill of your choice and with one weapon or tool of your choice, selected from the Player's Handbook, as you momentarily project your consciousness into the Astral Plane.";
const SKILL_TODAY = "In addition, when you finish a Long Rest, you gain proficiency in one skill of your choice.";
const VERSATILE = "Whenever you finish a Long Rest, you can replace it with another skill or tool proficiency.";
const SEASON = ["Choose your eladrin's season: autumn, winter, spring, or summer.", "When finishing a long rest, you can change your season."];
const season = (b: Build, o: Owner): void => { askOne(b, o, "season", "Your season", "Choose the season your eladrin is in. From level 3 it adds something to your Fey Step.", [
	["autumn", "Autumn", "Up to two creatures near you may be charmed", () => {}],
	["winter", "Winter", "One creature beside you may be frightened", () => {}],
	["spring", "Spring", "A willing creature you touch teleports instead of you", () => {}],
	["summer", "Summer", "Creatures beside you take fire damage", () => {}],
], SEASON[1]); };
const summer = (b: Build): boolean => b.level >= 3 && b.char.picks["sp:season"]?.[0] === "summer";

const CLAWS = "You gain a natural attack that deals 1d6 necrotic damage and restores the same number of hit points to you.";
const LONG = "Long Rest";
export const SPECIES: Rule[] = [
	...["sea elf|mpmm", "shadar-kai|mpmm"].map(u => trait(`${u}#trance`, [TRANCE], {gain: (b, o) => b.askArms(`${o.id}:trance`, 2, o, daily(TRANCE))})),
	trait("eladrin|mpmm", [LADEN, ...SEASON], {gain: (b, o) => { b.askArms(`${o.id}:trance`, 2, o, daily(LADEN)); season(b, o); }}),
	trait("eladrin|mpmm#fey step", ["takes fire damage equal to your proficiency bonus."], {finish: (b, o) => { if (summer(b)) b.show(o, {label: "Fire damage in summer", num: b.pbNum()}); }}),
	trait("elf (eladrin)|mtf", SEASON, {gain: season}),
	trait("elf (eladrin)|mtf#fey step", ["takes fire damage equal to your Charisma modifier (minimum of 1 damage)."], {finish: (b, o) => { if (summer(b)) b.show(o, {label: "Fire damage in summer", num: least1(b, "cha")}); }}),
	// Once a lineage is chosen, the data leaves out how often: "You can shift a number of times equal to your proficiency bonus" stands only in the text shared by all four
	...["beasthide", "longtooth", "swiftstride", "wildhunt"].map(l => trait(`shifter; ${l}|mpmm#shifting (${l})`, ["you regain all expended uses when you finish a long rest."], {uses: b => [{max: b.pbNum(), back: LONG}], finish: (b, o) => b.show(o, plus(`Temporary Hit Points when you shift${l === "beasthide" ? ", and 1d6 more" : ""}`, {label: "Twice your Proficiency Bonus", value: 2 * b.pb}))})),
	trait("astral elf|aag#astral trance", [ASTRAL], {gain: (b, o) => { b.askProf(`${o.id}:trance:skill`, "skill", Object.keys(SKILLS), 1, o, daily(ASTRAL)); b.askArms(`${o.id}:trance`, 1, o, daily(ASTRAL)); }}),
	// The data's fields offer only tools, and don't say that it can change
	trait("githyanki|mpmm", [GITH], {replaces: ["skillProficiencies", "toolProficiencies"], gain: (b, o) => { b.askProf("sp:skill", "skill", Object.keys(SKILLS), 1, o, daily(GITH)); b.askArms("sp:tool", 1, o, daily(GITH)); }}),
	trait("khoravar|efa#skill versatility", ["You gain proficiency in one skill or with one tool of your choice.", VERSATILE], {gain: (b, o) => askSkillOrTool(b, o, "versatility", "Skill Versatility", "Choose one skill or tool to be proficient with. You can choose anew after every long rest.", 1, {swap: VERSATILE})}),
	trait("kalashtar|efa#severed from dreams", [SKILL_TODAY], {gain: (b, o) => b.askProf(`${o.id}:dreams`, "skill", Object.keys(SKILLS), 1, o, daily(SKILL_TODAY))}),
	// The data's fields stop at the 1st-level spells of these two marks
	trait("dwarf (mark of warding)|erlw#wards and seals", ["Starting at 3rd level, you can also cast the arcane lock spell with it.", "Once you cast any of these spells with this trait, you can't cast that spell with it again until you finish a long rest."], {
		finish: (b, o) => { for (const uid of ["alarm|phb", "mage armor|phb"]) for (const s of b.spells) if (s.uid === uid && s.from.uid === o.src.uid) s.free = {max: num(1, "Uses", o.src), back: LONG}; },
		gain: (b, o) => { if (b.level >= 3) b.addSpell({uid: "arcane lock|phb", how: "always", ability: "int", from: o.src, free: {max: num(1, "Uses", o.src), back: LONG}}); },
	}),
	trait("half-elf (variant; mark of storm)|erlw#headwinds", ["Starting at 3rd level, you can cast the gust of wind spell once with this trait, and you regain the ability to cast it when you finish a long rest."], {
		gain: (b, o) => { if (b.level >= 3) b.addSpell({uid: "gust of wind|phb", how: "always", ability: "cha", from: o.src, free: {max: num(1, "Uses", o.src), back: LONG}}); },
	}),
	trait("vedalken|ggr#tireless precision", ["Whenever you make an ability check with the chosen skill or tool, roll a d4 and add the number rolled to the check's total."], {
		finish: (b, o) => {
			for (const k of b.char.picks["sp:skill"] ?? []) b.note(`skill:${k}`, "Roll 1d4 and add it", o.src);
			for (const t of b.char.picks["sp:tool"] ?? []) b.note("checks", `Roll 1d4 and add it to checks with ${b.db.get("item", t)?.name ?? t}`, o.src);
		},
	}),
	trait("tauren; taunka lineage|wow", ["Your shaggy hide gives you a +1 bonus to Armor Class and Resistance to Cold damage."], {gain: (b, o) => { b.acBonus.push({value: 1, src: o.src, when: () => true}); b.addResist("Cold", o.src); }}),
	trait("worgen|wow#darkflight", ["Your Speed increases by 10 feet.", "You have Resistance to Necrotic damage."], {
		gain: (b, o) => b.addResist("Necrotic", o.src, "in your bestial form"),
		finish: (b, o) => b.show(o, plus("Speed in your bestial form", {label: "Increased Speed", value: 10, src: o.src})),
	}),
	...["dragonborn|phb", "dragonborn (ravenite)|egw", "dragonborn (draconblood)|egw"].map(u => trait(`${u}#breath weapon`, ["A creature takes 2d6 damage on a failed save, and half as much damage on a successful one.", "The damage increases to 3d6 at 6th level, 4d6 at 11th level, and 5d6 at 16th level."], {
		finish: (b, o) => b.show(o, {label: "Damage", unit: "d6", num: num(b.level >= 16 ? 5 : b.level >= 11 ? 4 : b.level >= 6 ? 3 : 2, `Character level ${b.level}`)}),
	})),
	trait("giff|aag#hippo build", ["You have advantage on Strength-based ability checks and Strength saving throws."], {gain: (b, o) => { b.note("checks", "Advantage on Strength checks", o.src); b.note("save:str", "Advantage", o.src); }}),
	trait("dwarf (kaladesh)|psk#artisan's expertise", ["Your proficiency bonus is doubled for any ability check you make that uses either of the chosen proficiencies."], {
		finish: (b, o) => { for (const c of b.choices) if (c.id.startsWith("sp:tool")) for (const u of c.picked) { const had = b.tools.get(u); if (had) had.expert = o.src; } },
	}),
	trait("grimlock|dmg#blindsight", ["You have no eyes, and cannot be blinded."], {gain: (b, o) => b.addDefense("condition", "Blinded", o.src)}),
	trait("variant; gifted aetherborn|psk#drain life", [CLAWS], {
		gain: (b, o) => { const w = {_kind: "item", _uid: `${o.ent._uid}:drain`, name: "Drain Life", source: "PSK", weapon: true, weaponCategory: "simple", type: "M", property: [], dmg1: "1d6", dmgType: "N", _own: true, _tells: partNamed(o.ent.entries, "Drain Life")} as any; b.weaponsQuiet.add(w._uid); hooks(b).extra.push(w); },
	}),
	...["firbolg|mpmm", "firbolg|vgm"].map(u => trait(`${u}#speech of beast and leaf`, ["You have advantage on all Charisma checks you make to influence them."], {gain: (b, o) => b.note("checks", "Advantage on Charisma checks to influence beasts and plants", o.src)})),
	...["dhampir|vrgr", "hexblood|vrgr", "reborn|vrgr"].map(u => legacy(`${u}#ancestral legacy`)),
	trait("dhampir|vrgr#vampiric bite", ["You add your Constitution modifier, instead of your Strength modifier, to the attack and damage rolls when you attack with this bite.", "It deals 1d4 piercing damage on a hit.", "Your fanged bite is a natural weapon, which counts as a simple melee weapon with which you are proficient."], {
		gain: (b, o) => { const w = {_kind: "item", _uid: `${o.ent._uid}:bite`, name: "Vampiric Bite", source: "VRGR", weapon: true, weaponCategory: "simple", type: "M", property: [], dmg1: "1d4", dmgType: "P", _own: true, _tells: partNamed(o.ent.entries, "Vampiric Bite")} as any; b.weaponsQuiet.add(w._uid); hooks(b).extra.push(w); hooks(b).ability.push(i => (i !== "unarmed" && i._uid === w._uid ? {use: "con", src: o.src} : null)); },
	}),
	trait("dhampir|rhw#vampiric bite", ["You deal Piercing damage equal to 1d4 plus your Constitution modifier instead of the normal damage of an Unarmed Strike."], {finish: (b, o) => b.show(o, plus("Bite damage 1d4", b.modPart("con")))}),
	trait("aven (ibis-headed)|psa#kefnet's blessing", ["You can add half your proficiency bonus, rounded down, to any Intelligence check you make that doesn't already include your proficiency bonus."], {gain: (b, o) => { b.halfSkill.push({on: (_s, a) => a === "int", up: false, src: o.src}); }}),
	trait("autognome|aag#mechanical nature", ["You have resistance to poison damage and immunity to disease, and you have advantage on saving throws against being paralyzed or poisoned."], {gain: (b, o) => b.note("saves", "Advantage against being paralyzed or poisoned", o.src)}),
	trait("mechagnome|wow#mechanical nature", ["you have Advantage on saving throws to avoid or end the Paralyzed or Poisoned condition."], {gain: (b, o) => b.note("saves", "Advantage to avoid or end the Paralyzed or Poisoned condition", o.src)}),
	trait("plasmoid|aag#natural resilience", ["you have advantage on saving throws against being poisoned."], {gain: (b, o) => b.note("saves", "Advantage against being poisoned", o.src)}),
	trait("plasmoid|aag#amorphous", ["You have advantage on ability checks you make to initiate or escape a grapple."], {gain: (b, o) => b.note("checks", "Advantage to start or escape a grapple", o.src)}),
	natural("lizardfolk|dmg#natural armor", 3, "Your scales function as natural armor, granting you a +3 bonus to Armor Class."),
	trait("troglodyte|dmg#natural armor", ["Your thick hide grants you a +1 bonus to Armor Class."], {gain: (b, o) => { b.acBonus.push({value: 1, src: o.src, when: () => true}); }}),
	trait("simic hybrid|ggr#animal enhancement", ["You can use this trait a number of times equal to your Constitution modifier (minimum of once), and you regain all expended uses of it when you finish a long rest.", "You choose one animal enhancement now and a second enhancement at 5th level.", "At 1st level, choose one of the following options:", "Choose one of the options you didn't take at 1st level, or one of the following options:", "You gain a +1 bonus to AC when you're not wearing heavy armor.", "You have a climbing speed equal to your walking speed.", "You can breathe air and water, and you have a swimming speed equal to your walking speed.", "This damage increases by 1d10 when you reach 11th level (3d10) and 17th level (4d10).", "You can use this trait a number of times equal to your Constitution modifier (minimum of once)", "bludgeoning damage equal to 1d6 + your Strength modifier", "a DC equal to 8 + your Constitution modifier + your proficiency bonus."], {gain: enhance, uses: (b, o) => (b.level >= 5 && b.char.picks[`${o.id}:second`]?.includes("acid spit") ? [{name: "Acid Spit", max: least1(b, "con"), back: "Long Rest"}] : [])}),
	{
		kind: "species", uid: "simic hybrid|ggr", quotes: ["You can speak, read, and write Common and your choice of Elvish or Vedalken."], replaces: ["languageProficiencies"],
		gain: (b, o) => { b.addLanguage("Common", o.src); for (const l of b.pick({id: "sp:language", kind: "language", title: "Simic Hybrid: language", ask: "Choose one.", count: 1, options: ["Elvish", "Vedalken"].map(n => ({id: n, label: n, blocked: b.languages.has(n.toLowerCase()) ? "You already know this" : undefined})), owner: o})) b.addLanguage(l, o.src); },
	},
	trait("verdan|ai#size", ["At 1st level, you are a Small creature.", "When you reach 5th level, you become a Medium creature."], {gain: b => { b.sizeNow = b.level >= 5 ? "M" : "S"; }}),
	trait("loxodon|ggr#keen smell", ["you have advantage on Wisdom (Perception), Wisdom (Survival), and Intelligence (Investigation) checks that involve smell."], {gain: (b, o) => adv(b, o, ["skill:perception", "skill:survival", "skill:investigation"], "Advantage on checks that involve smell")}),
	trait("loxodon|ggr#trunk", ["it can lift a number of pounds equal to five times your Strength score."], {finish: (b, o) => b.show(o, {label: "Pounds your trunk lifts", num: num(5 * b.score("str"), "5 × Strength score")})}),
	...["kuo-toa|dmg#slippery"].map(u => trait(u, ["You have advantage on ability checks and saving throws made to escape a grapple."], {gain: (b, o) => b.note("checks", "Advantage on checks and saves to escape a grapple", o.src)})),
	trait("hadozee|aag#hadozee dodge", ["Add your proficiency bonus to the number rolled, and reduce the damage you take by an amount equal to that total (minimum of 0 damage)."], {finish: (b, o) => b.show(o, plus("Damage reduced by 1d6", {label: "Proficiency Bonus", value: b.pb}))}),
	...["goliath|mpmm", "goliath|vgm"].map(u => trait(`${u}#stone's endurance`, ["Add your Constitution modifier to the number rolled"], {finish: (b, o) => b.show(o, plus("Damage reduced by 1d12", b.modPart("con")))})),
	...["goblin|vgm", "goblin|erlw", "goblin|ggr"].map(u => trait(`${u}#fury of the small`, ["The extra damage equals your level."], {finish: (b, o) => b.show(o, {label: "Extra damage", num: num(b.level, "Your level")})})),
	...["goblin|mpmm", "boggart|lfl", "goblin|wow"].map(u => trait(`${u}#fury of the small`, [u.endsWith("wow") ? "The extra damage equals your Proficiency Bonus" : "The extra damage equals your proficiency bonus."], {finish: (b, o) => b.show(o, {label: "Extra damage", num: b.pbNum()})})),
	trait("vulpera|wow#nose for trouble", ["you reduce the damage you take by your level (to a minimum of 0 damage)."], {finish: (b, o) => b.show(o, {label: "Damage reduced by", num: num(b.level, "Your level")})}),
	trait("earthen|wow#azerite surge", ["Both the damage and the healing increase by 1d10 when you reach character levels 5 (2d10), 11 (3d10), and 17 (4d10)."], {finish: (b, o) => b.show(o, {label: "Damage and healing", num: num(b.level >= 17 ? 4 : b.level >= 11 ? 3 : b.level >= 5 ? 2 : 1, `Character level ${b.level}`), unit: "d10"})}),
	trait("forsaken|wow#touch of the grave", ["you can roll a number of d4s equal to your Proficiency Bonus."], {finish: (b, o) => b.show(o, {label: "Extra damage", num: b.pbNum(), unit: "d4"})}),
	trait("kenku|vgm#expert forgery", ["You have advantage on all checks made to produce forgeries or duplicates of existing objects."], {gain: (b, o) => b.note("checks", "Advantage to make forgeries or duplicates", o.src)}),
];
export {cap, sum};
