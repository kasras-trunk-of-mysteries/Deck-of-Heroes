// Subclass features of both editions that exist only as prose. Grouped by class. What isn't here is either read straight from the text,
// comes from a data field, or only matters while playing.
import {ABILITY_NAME, cap, num, sum, type Ability} from "../model.ts";
import {type Build, type Owner, type Rule} from "../derive/build.ts";
import type {Ent} from "../loader/copy.ts";
import {plain} from "../text.ts";
import {adv, askOne, askSkillOrTool, column, columnText, die, hooks, isMelee, isRanged, least1, level, levelPart, pbPart, plus, prop, steps, sub, swapGranted, weaponName} from "./kit.ts";

const LONG = "Long Rest", SHORT = "Short or Long Rest", BOTH = "Long Rest, one on a Short Rest";
const NONMAGIC = "from nonmagical attacks";
const ANOTHER = "When you finish a Long Rest, you can replace a language learned from this benefit with another language you have heard, seen signed, or read in the past 24 hours.";
const BPS = ["Bludgeoning", "Piercing", "Slashing"];

/** A weapon that comes from a feature instead of the shop. */
const made = (o: Owner, e: Partial<Ent>): Ent => ({_kind: "item", _uid: `${o.ent._uid}:${e.name}`, source: o.ent.source, weapon: true, weaponCategory: "simple", type: "M", property: [], _own: true, _tells: o.ent.entries, ...e} as Ent);
const conjure = (b: Build, o: Owner, e: Partial<Ent>, use?: {ability: Ability; note?: string}): void => {
	const w = made(o, e);
	hooks(b).extra.push(w);
	b.trainWeapon(w._uid, w.name, o.src);
	b.weapons.delete(w._uid);
	b.weaponsQuiet.add(w._uid);
	if (use) hooks(b).ability.push(i => (i !== "unarmed" && i._uid === w._uid ? {use: use.ability, src: o.src} : null));
	if (use?.note) hooks(b).notes.push(i => (i._uid === w._uid ? {on: "attack", text: use.note!, from: o.src} : null));
};
/** A spell a feature writes into the wizard's book. */
export const inBook = (b: Build, o: Owner, name: string): void => { const uid = b.spellUid(name); if (!b.spells.some(s => s.uid === uid && s.how === "book")) b.addSpell({uid, how: "book", ability: "int", from: o.src, caster: o.cls}); };
const PSI: [number, string][] = [[3, "d6"], [5, "d8"], [11, "d10"], [17, "d12"]];
/** Twice the Proficiency Bonus in dice (Tasha's), for Psi Warrior and Soulknife alike. */
const psiDice: Partial<Rule> = {
	uses: (b, o) => [{name: "Psionic Energy Dice", max: num(b.pb * 2, "Twice your Proficiency Bonus", o.src), back: LONG, die: die(b, o, PSI)}, {name: "Regain a die as a Bonus Action", max: num(1, "Uses", o.src), back: SHORT}],
};
const PSI_QUOTES = ["You have a number of these dice equal to twice your proficiency bonus, and they fuel various psionic powers you have, which are detailed below.", "You regain all your expended Psionic Energy dice when you finish a long rest.", "you can regain one expended Psionic Energy die, but you can't do so again until you finish a short or long rest.", "the size of your Psionic Energy dice increases: at 5th level (d8), 11th level (d10), and 17th level (d12)."];
/** The rows of a table inside a feature, as plain words. */
export function table (entries: any, first: string): string[][] {
	let out: string[][] = [];
	JSON.stringify(entries, (_k, v) => { if (v?.type === "table" && plain(String(v.colLabels?.[0] ?? "")) === first) out = v.rows.map((r: any[]) => r.map(c => plain(String(c)))); return v; });
	return out;
}
const byTable = (b: Build, o: Owner, first: string, col: number): string => table(o.ent.entries, first).filter(r => parseInt(r[0], 10) <= level(b, o)).at(-1)![col];
/** Skill, or a language instead (Cavalier and Samurai). */
const skillOrLanguage = (skills: string[]) => (b: Build, o: Owner) => {
	const got = b.pick({id: `${o.id}:kind`, kind: "list", title: `${o.src.label}: skill or language`, ask: "Choose one.", count: 1, owner: o, options: [{id: "skill", label: `A skill: ${skills.map(cap).join(", ")}`}, {id: "language", label: "A language"}]})[0];
	if (got === "skill") b.askProf(`${o.id}:skill`, "skill", skills, 1, o);
	if (got === "language") b.askLanguage(`${o.id}:language`, ["standard", "rare", "exotic"], 1, o);
};
/** Trains two skills chosen from a list and doubles both. */
const masterTwo = (from: string[]) => (b: Build, o: Owner) => {
	b.defer(20, () => {
		for (const s of b.pick({id: `${o.id}:skill`, kind: "skill", title: `${o.src.label}: skills`, ask: "Choose two skills. You are proficient in both, and your Proficiency Bonus counts double for them.", count: 2, options: b.skillOptions(from).map(x => ({...x, blocked: b.skills.get(x.id)?.expert ? "You already have Expertise in it" : undefined})), owner: o})) { b.trainSkill(s, o.src); b.expertSkill(s, o.src); }
	});
};
/** A resistance chosen from a list, changed whenever the text allows it. */
const chosenResist = (types: string[], swap?: {when: "level" | "rest"; quote: string}) => (b: Build, o: Owner) => {
	for (const t of b.pick({id: `${o.id}:resist`, kind: "damage", title: `${o.src.label}: damage type`, ask: "Choose the damage type you resist.", count: 1, options: types.map(t => ({id: t.toLowerCase(), label: t})), owner: o, swap: swap ? {count: 1, ...swap} : undefined})) b.addResist(cap(t), o.src);
};
const knowsOr = (b: Build, o: Owner, language: string) => {
	if (b.languages.has(language.toLowerCase())) b.askLanguage(`${o.id}:language`, ["standard", "rare", "exotic"], 1, o);
	else b.pick({id: `${o.id}:language`, kind: "language", title: `${o.src.label}: language`, ask: `${language}, or another language you prefer.`, count: 1, owner: o, fallback: [language], optional: true, options: b.db.all("language").filter(l => l.source === b.coreSource.toUpperCase() && l.type !== "secret" && !b.languages.has(l.name.toLowerCase())).map(l => ({id: l.name, label: l.name, kind: "language" as const, uid: l._uid}))}).forEach(l => b.addLanguage(l, o.src));
};
const auraRange = (from: number, near: number, far: number) => (b: Build, o: Owner) => b.show(o, {label: "Aura, in feet", num: steps(b, o, [[from, near], [18, far]])});
const ALL_DAMAGE = ["Acid", "Bludgeoning", "Cold", "Fire", "Force", "Lightning", "Necrotic", "Piercing", "Poison", "Psychic", "Radiant", "Slashing", "Thunder"];
const bladesong = (b: Build, o: Owner) => {
	b.acSometimes.push({label: "with Bladesong", part: () => ({label: "Intelligence modifier (at least +1)", value: Math.max(1, b.mod("int")), src: o.src})});
	b.note("skill:acrobatics", "Advantage during Bladesong", o.src);
	b.onFinish(() => b.note("save:con", `+${Math.max(1, b.mod("int"))} to keep Concentration during Bladesong`, o.src));
};

export const SUBCLASSES: Rule[] = [
	sub("artificer|tce", "armorer|tce", 9, "armor modifications", ["In addition, the maximum number of items you can infuse at once increases by 2, but those extra items must be part of your Arcane Armor."], {
		finish: (b, o) => b.show(o, {label: "Infused items at once", num: sum([{label: "Artificer table", value: column(b, o, "Infused Items").value}, {label: "Armor Modifications, only for your Arcane Armor", value: 2, src: o.src}])}),
	}),
	sub("sorcerer|phb", "aberrant mind|tce", 1, "psionic spells", ["Whenever you gain a sorcerer level, you can replace one spell you gained from this feature with another spell of the same level.", "The new spell must be a divination or an enchantment spell from the sorcerer, warlock, or wizard spell list."], {gain: (b, o) => swapGranted(b, o, ["D", "E"], ["sorcerer", "warlock", "wizard"])}),
	sub("sorcerer|phb", "clockwork soul|tce", 1, "clockwork magic", ["Whenever you gain a sorcerer level, you can replace one spell you gained from this feature with another spell of the same level.", "The new spell must be an abjuration or a transmutation spell from the sorcerer, warlock, or wizard spell list."], {gain: (b, o) => swapGranted(b, o, ["A", "T"], ["sorcerer", "warlock", "wizard"])}),
	// ------------------------------------------------------------------ Always true, though the lines around them are about a moment in play
	sub("cleric|phb", "twilight|tce", 1, "eyes of night", ["You have darkvision out to a range of 300 feet."], {gain: (b, o) => b.addSense("Darkvision", 300, o.src)}),
	sub("ranger|phb", "fey wanderer|tce", 7, "beguiling twist", ["You have advantage on saving throws against being charmed or frightened."], {gain: (b, o) => b.note("saves", "Advantage against being charmed or frightened", o.src)}),
	sub("ranger|xphb", "fey wanderer|xphb", 7, "beguiling twist", ["You have Advantage on saving throws to avoid or end the Charmed or Frightened condition."], {gain: (b, o) => b.note("saves", "Advantage to avoid or end the Charmed or Frightened condition", o.src)}),
	sub("ranger|phb", "gloom stalker|xge", 3, "dread ambusher", ["You can give yourself a bonus to your initiative rolls equal to your Wisdom modifier."], {gain: (b, o) => b.onFinish(() => b.initiative.push({...b.modPart("wis"), src: o.src}))}),
	sub("rogue|phb", "scout|xge", 13, "ambush master", ["You have advantage on initiative rolls."], {gain: (b, o) => b.note("initiative", "Advantage", o.src)}),
	sub("paladin|xphb", "glory|xphb", 7, "aura of alacrity", ["Your Speed increases by 10 feet."], {gain: (b, o) => b.moreSpeed(10, o.src)}),
	sub("sorcerer|phb", "lunar|dsotdq", 14, "lunar empowerment", ["You have advantage on Dexterity (Stealth) checks.", "You have resistance to necrotic and radiant damage."], {
		gain: (b, o) => { b.note("skill:stealth", "Advantage in the New Moon phase", o.src); for (const t of ["Necrotic", "Radiant"]) b.addResist(t, o.src, "in the Crescent Moon phase"); },
	}),
	sub("rogue|phb", "scout|xge", 9, "superior mobility", ["If you have a climbing or swimming speed, this increase applies to that speed as well."], {
		gain: (b, o) => b.onFinish(() => { for (const k of ["Climb", "Swim"]) { const n = b.speedFixed.get(k); if (n) b.speedFixed.set(k, sum([...n.parts, {label: o.src.label, value: 10, src: o.src}])); } }),
	}),
	sub("monk|phb", "ascendant dragon|ftd", 17, "ascendant aspect", ["You gain blindsight out to 10 feet."], {gain: (b, o) => b.addSense("Blindsight", 10, o.src)}),
	sub("monk|phb", "ascendant dragon|ftd", 3, "draconic disciple", ["You learn to speak, read, and write Draconic or one other language of your choice."], {gain: (b, o) => b.askLanguage(`${o.id}:language`, ["standard", "rare", "exotic"], 1, o, {title: "Tongue of Dragons: language", ask: "Choose Draconic or another language."})}),
	sub("wizard|phb", "scribes|tce", 14, "one with the word", ["While the book is on your person, you have advantage on all Intelligence (Arcana) checks, as the spellbook helps you remember magical lore."], {gain: (b, o) => b.note("skill:arcana", "Advantage while your spellbook is with you", o.src)}),
	...([["transmutation", 10, "shapechanger", "polymorph", "you add the polymorph spell to your spellbook, if it is not there already."]] as const).map(([s, l, n, spell, quote]) => sub("wizard|phb", `${s}|phb`, l, n, [quote], {gain: (b, o) => inBook(b, o, spell)})),
	sub("paladin|xphb", "noble genies|frhof", 7, "aura of elemental shielding", ["Choose one of the following damage types: Acid, Cold, Fire, Lightning, or Thunder.", "You and your allies have Resistance to that damage type while in your Aura of Protection."], {
		gain: (b, o) => b.addResist("Acid, Cold, Fire, Lightning or Thunder", o.src, "one of them at a time; you may change it each turn"),
	}),
	// ------------------------------------------------------------------ Artificer
	sub("artificer|efa", "alchemist|efa", 3, "experimental elixir", ["you can make an additional elixir at the end of each Long Rest: a total of three at level 5, four at level 9, and five at level 15."], {finish: (b, o) => b.show(o, {label: "Elixirs", num: steps(b, o, [[3, 2], [5, 3], [9, 4], [15, 5]])})}),
	sub("artificer|tce", "alchemist|tce", 3, "experimental elixir", ["you can make more elixirs at the end of a long rest: two at 6th level and three at 15th level."], {finish: (b, o) => b.show(o, {label: "Elixirs", num: steps(b, o, [[3, 1], [6, 2], [15, 3]])})}),
	...(["efa", "tce"] as const).map(s => sub(`artificer|${s}`, `alchemist|${s}`, 5, "alchemical savant", [s === "efa" ? "The bonus equals your Intelligence modifier (minimum bonus of +1)." : "the bonus equals your Intelligence modifier (minimum of +1)."], {finish: (b, o) => b.show(o, plus("Bonus", least1(b, "int").parts[0]))})),
	sub("artificer|efa", "armorer|efa", 3, "armor model", ["choose one of the following armor models: Dreadnaught, Guardian, or Infiltrator.", "you can add your Intelligence modifier, instead of your Strength or Dexterity modifier, to the attack and damage rolls.", "You can change the armor's model whenever you finish a Short or Long Rest if you have Smith's Tools in hand."], {choose: {}}),
	sub("artificer|tce", "armorer|tce", 3, "armor model", ["choose one of the following armor models: Guardian or Infiltrator.", "you can add your Intelligence modifier, instead of Strength or Dexterity, to the attack and damage rolls.", "You can change the armor's model whenever you finish a short or long rest, provided you have smith's tools in hand."], {choose: {}}),
	sub("artificer|efa", "armorer|efa", 3, "dreadnaught", ["The demolisher counts as a Simple Melee weapon with the Reach property, and it deals 1d10 Force damage on a hit."], {gain: (b, o) => conjure(b, o, {name: "Force Demolisher", dmg1: "1d10", dmgType: "O", property: ["R|xphb"]}, {ability: "int"})}),
	sub("artificer|efa", "armorer|efa", 3, "guardian", ["The pulse counts as a Simple Melee weapon and deals 1d8 Thunder damage on a hit."], {gain: (b, o) => conjure(b, o, {name: "Thunder Pulse", dmg1: "1d8", dmgType: "T"}, {ability: "int"})}),
	sub("artificer|efa", "armorer|efa", 3, "infiltrator", ["The launcher counts as a Simple Ranged weapon with a normal range of 90 feet and a long range of 300 feet, and it deals 1d6 Lightning damage on a hit."], {gain: (b, o) => conjure(b, o, {name: "Lightning Launcher", type: "R", dmg1: "1d6", dmgType: "L", range: "90/300"}, {ability: "int"})}),
	sub("artificer|tce", "armorer|tce", 3, "thunder gauntlets", ["it deals 1d8 thunder damage on a hit."], {gain: (b, o) => conjure(b, o, {name: "Thunder Gauntlets", dmg1: "1d8", dmgType: "T"}, {ability: "int"})}),
	sub("artificer|tce", "armorer|tce", 3, "lightning launcher", ["It counts as a simple ranged weapon, with a normal range of 90 feet and a long range of 300 feet, and it deals 1d6 lightning damage on a hit."], {gain: (b, o) => conjure(b, o, {name: "Lightning Launcher", type: "R", dmg1: "1d6", dmgType: "L", range: "90/300"}, {ability: "int"})}),
	sub("artificer|efa", "armorer|efa", 9, "improved armorer", ["You gain a +1 bonus to attack and damage rolls made with the special weapon of your Arcane Armor model."], {
		gain: (b, o) => { const mine = (i: any) => i?._own && ["Force Demolisher", "Thunder Pulse", "Lightning Launcher"].includes(i.name); const part = {label: "Improved Armorer", value: 1, src: o.src}; hooks(b).hit.push(i => (mine(i) ? part : null)); hooks(b).damage.push(i => (mine(i) ? part : null)); },
	}),
	sub("artificer|efa", "artillerist|efa", 3, "tools of the trade", ["You gain proficiency with Martial Ranged weapons."], {gain: (b, o) => { b.weaponField([{all: {fromFilter: "type=martial weapon;ranged weapon"}}], o); b.trainTool("woodcarver's tools|xphb", o.src); b.replaceKnown(o, "tool"); }}),
	sub("artificer|tce", "artillerist|tce", 3, "eldritch cannon", ["the cannon has an AC of 18 and a number of hit points equal to five times your artificer level."], {finish: (b, o) => b.show(o, {label: "Cannon Hit Points", num: sum([levelPart(b, o, 5)])})}),
	...(["efa", "tce"] as const).map(s => sub(`artificer|${s}`, `battle smith|${s}`, 3, "battle ready", [s === "efa" ? "you can use your Intelligence modifier, instead of your Strength or Dexterity modifier, for the attack and damage rolls." : "you can use your Intelligence modifier, instead of Strength or Dexterity modifier, for the attack and damage rolls."], {
		gain: (b, o) => { b.weaponField([{martial: true}], o); hooks(b).ability.push(i => (i !== "unarmed" ? {use: "int", src: o.src, when: i.rarity && !["none", "unknown"].includes(i.rarity) ? undefined : "if the weapon is magic"} : null)); },
	})),
	sub("artificer|efa", "reanimator|rhw", 3, "reanimator's skill set", ["The Lightning damage of this feature increases by 1d4 when you reach Artificer levels 11 (3d4) and 17 (4d4)."], {finish: (b, o) => b.show(o, {label: "Lightning damage", num: steps(b, o, [[3, 2], [11, 3], [17, 4]]), unit: "d4"})}),

	// ------------------------------------------------------------------ Barbarian
	sub("barbarian|phb", "ancestral guardian|xge", 6, "spirit shield", ["you can reduce the damage by more: by 3d6 at 10th level and by 4d6 at 14th level."], {finish: (b, o) => b.show(o, {label: "Damage reduced by", num: steps(b, o, [[6, 2], [10, 3], [14, 4]]), unit: "d6"})}),
	sub("barbarian|phb", "beast|tce", 3, "form of the beast", ["It counts as a simple melee weapon for you, and you add your Strength modifier to the attack and damage rolls when you attack with it, as normal.", "It deals 1d8 piercing damage on a hit.", "It deals 1d6 slashing damage on a hit.", "You grow a lashing, spiny tail, which deals 1d8 piercing damage on a hit and has the reach property.", "You choose the weapon's form each time you rage:", "Your mouth transforms into a bestial muzzle or great mandibles (your choice)."], {
		gain: (b, o) => { for (const [name, dmg1, dmgType, property] of [["Bite", "1d8", "P", []], ["Claws", "1d6", "S", []], ["Tail", "1d8", "P", ["R|phb"]]] as const) conjure(b, o, {name, dmg1, dmgType, property: [...property]}, {ability: "str", note: "While raging. You choose one form each time you rage"}); },
	}),
	sub("barbarian|xphb", "wild heart|xphb", 6, "aspect of the wilds", ["You gain one of the following options of your choice.", "Whenever you finish a Long Rest, you can change your choice.", "You have Darkvision with a range of 60 feet.", "If you already have Darkvision, its range increases by 60 feet.", "You have a Climb Speed equal to your Speed.", "You have a Swim Speed equal to your Speed."], {
		gain: (b, o) => askOne(b, o, "aspect", "Aspect of the Wilds", "Choose the animal whose gift you carry.", [
			["owl", "Owl", "Darkvision 60 feet, or 60 feet more if you have it already", () => b.onFinish(() => (b.senses.has("Darkvision") ? b.widenSense("Darkvision", 60, o.src) : b.addSense("Darkvision", 60, o.src)))],
			["panther", "Panther", "A Climb Speed equal to your Speed", () => b.moveAs("Climb", 1, o.src)],
			["salmon", "Salmon", "A Swim Speed equal to your Speed", () => b.moveAs("Swim", 1, o.src)],
		], "Whenever you finish a Long Rest, you can change your choice."),
	}),
	sub("barbarian|phb", "beast|tce", 6, "bestial soul", ["When you finish a short or long rest, choose one of the following benefits, which lasts until you finish your next short or long rest:", "You gain a swimming speed equal to your walking speed, and you can breathe underwater.", "You gain a climbing speed equal to your walking speed, and you can climb difficult surfaces, including upside down on ceilings, without needing to make an ability check.", "When you jump, you can make a Strength (Athletics) check and extend your jump by a number of feet equal to the check's total."], {
		gain: (b, o) => askOne(b, o, "adapt", "Bestial Soul", "Choose how your body adapts. You can choose anew after every rest.", [
			["swim", "Swim", "Swim as fast as you walk, and breathe underwater", () => b.moveAs("Swim", 1, o.src)],
			["climb", "Climb", "Climb as fast as you walk, even on ceilings, without a check", () => b.moveAs("Climb", 1, o.src)],
			["jump", "Jump", "Add a Strength (Athletics) check to the length of a jump", () => b.note("skill:athletics", "Once per turn, add the total of a check to a jump, in feet", o.src)],
		], "When you finish a short or long rest, choose one of the following benefits, which lasts until you finish your next short or long rest:"),
	}),
	sub("barbarian|phb", "berserker|phb", 6, "mindless rage", ["you can't be charmed or frightened while raging."], {gain: (b, o) => { for (const c of ["Charmed", "Frightened"]) b.addDefense("condition", c, o.src, "while raging"); }}),
	sub("barbarian|xphb", "berserker|xphb", 6, "mindless rage", ["You have Immunity to the Charmed and Frightened conditions while your Rage is active."], {gain: (b, o) => { for (const c of ["Charmed", "Frightened"]) b.addDefense("condition", c, o.src, "while raging"); }}),
	sub("barbarian|phb", "giant|bgg", 3, "giant power", ["When you choose this path, you learn to speak, read, and write Giant or one other language of your choice if you already know Giant.", "you learn a cantrip of your choice: either druidcraft or thaumaturgy."], {gain: (b, o) => b.defer(22, () => (b.languages.has("giant") ? b.askLanguage(`${o.id}:language`, ["standard", "exotic"], 1, o) : b.addLanguage("Giant", o.src)))}),
	sub("barbarian|phb", "storm herald|xge", 3, "sea", ["The damage increases when you reach certain levels in this class, increasing to 2d6 at 10th level, 3d6 at 15th level, and 4d6 at 20th level."], {finish: (b, o) => b.show(o, {label: "Lightning damage", num: steps(b, o, [[3, 1], [10, 2], [15, 3], [20, 4]]), unit: "d6"})}),
	sub("barbarian|phb", "storm herald|xge", 3, "tundra", ["The temporary hit points increase when you reach certain levels in this class, increasing to 3 at 5th level, 4 at 10th level, 5 at 15th level, and 6 at 20th level."], {finish: (b, o) => b.show(o, {label: "Temporary Hit Points", num: steps(b, o, [[3, 2], [5, 3], [10, 4], [15, 5], [20, 6]])})}),
	sub("barbarian|phb", "storm herald|xge", 3, "desert", ["The damage increases when you reach certain levels in this class, increasing to 3 at 5th level, 4 at 10th level, 5 at 15th level, and 6 at 20th level."], {finish: (b, o) => b.show(o, {label: "Fire damage", num: steps(b, o, [[3, 2], [5, 3], [10, 4], [15, 5], [20, 6]])})}),
	sub("barbarian|phb", "totem warrior|phb", 6, "bear", ["Your carrying capacity (including maximum load and maximum lift) is doubled, and you have advantage on Strength checks made to push, pull, lift, or break objects."], {gain: (b, o) => { b.carryTimes *= 2; b.note("checks", "Advantage on Strength checks to push, pull, lift or break objects", o.src); }}),
	sub("barbarian|phb", "zealot|xge", 3, "divine fury", ["The extra damage is necrotic or radiant; you choose the type of damage when you gain this feature."], {
		gain: (b, o) => { b.pick({id: `${o.id}:type`, kind: "damage", title: "Divine Fury: damage type", ask: "Choose the damage your fury deals.", count: 1, options: ["Necrotic", "Radiant"].map(t => ({id: t.toLowerCase(), label: t})), owner: o}); },
		finish: (b, o) => b.show(o, plus("Extra damage 1d6", {label: "Half your Barbarian level", value: Math.floor(level(b, o) / 2)})),
	}),
	sub("barbarian|xphb", "zealot|xphb", 3, "warrior of the gods", ["You have a pool of four d12s that you can spend to heal yourself.", "The pool's maximum number of dice increases by one when you reach Barbarian levels 6 (5 dice), 12 (6 dice), and 17 (7 dice)."], {uses: (b, o) => [{max: steps(b, o, [[3, 4], [6, 5], [12, 6], [17, 7]]), back: LONG, die: "d12"}]}),

	// ------------------------------------------------------------------ Bard
	sub("bard|phb", "creation|tce", 14, "creative crescendo", ["The number of items equals your Charisma modifier (minimum of two items)."], {finish: (b, o) => b.show(o, {label: "Items", num: num(Math.max(2, b.mod("cha")), "Charisma modifier, at least two")})}),
	sub("bard|xphb", "dance|xphb", 3, "unarmored defense", ["Your base Armor Class equals 10 plus your Dexterity and Charisma modifiers."], {gain: (b, o) => b.addArmorFormula(o, 10, ["dex", "cha"], true)}),
	sub("bard|xphb", "dance|xphb", 3, "bardic damage", ["You can use Dexterity instead of Strength for the attack rolls of your Unarmed Strikes.", "you can deal Bludgeoning damage equal to a roll of your Bardic Inspiration die plus your Dexterity modifier, instead of the strike's normal damage."], {
		gain: (b, o) => b.onFinish(() => { hooks(b).ability.push(i => (i === "unarmed" ? {use: "dex", src: o.src} : null)); hooks(b).unarmed.push({dice: `1${die(b, o, [[1, "d6"], [5, "d8"], [10, "d10"], [15, "d12"]])}`, src: o.src, when: "without armor or a Shield"}); }),
	}),
	sub("bard|phb", "glamour|xge", 3, "mantle of inspiration", ["increasing to 8 at 5th level, 11 at 10th level, and 14 at 15th level."], {finish: (b, o) => b.show(o, {label: "Temporary Hit Points", num: steps(b, o, [[3, 5], [5, 8], [10, 11], [15, 14]])})}),
	sub("bard|xphb", "lore|xphb", 6, "magical discoveries", ["You learn two spells of your choice.", "whenever you gain a Bard level, you can replace one of the spells with another spell that meets these requirements."], {by: "The subclass's own spell field asks for both"}),
	sub("bard|xphb", "moon|frhof", 3, "primal lore", ["You learn Druidic and one cantrip from the Druid spell list.", "Additionally, choose one of the following skills: Animal Handling, Insight, Medicine, Nature, Perception, or Survival.", "You have proficiency in that skill.", "Whenever you gain a Bard level, you can replace this cantrip with another cantrip of your choice from the Druid spell list."], {
		gain: (b, o) => { b.addLanguage("Druidic", o.src); b.askProf(`${o.id}:skill`, "skill", ["animal handling", "insight", "medicine", "nature", "perception", "survival"], 1, o); },
	}),
	sub("bard|xphb", "spirits|rhw", 3, "channeler", ["You gain a Gaming Set (playing cards).", "You have proficiency with this Gaming Set"], {gain: (b, o) => b.trainTool("playing cards|xphb", o.src)}),
	sub("bard|phb", "whispers|xge", 3, "psychic blades", ["increasing to 3d6 at 5th level, 5d6 at 10th level, and 8d6 at 15th level."], {finish: (b, o) => b.show(o, {label: "Psychic damage", num: steps(b, o, [[3, 2], [5, 3], [10, 5], [15, 8]]), unit: "d6"})}),
	sub("bard|phb", "swords|xge", 3, "bonus proficiencies", ["you gain proficiency with medium armor and the scimitar."], {gain: (b, o) => { b.trainArmor("medium", o.src); b.trainWeapon("scimitar|phb", "Scimitar", o.src); }}),

	// ------------------------------------------------------------------ Cleric
	sub("cleric|phb", "arcana|scag", 1, "arcane initiate", ["you gain proficiency in the Arcana skill, and you gain two cantrips of your choice from the wizard spell list."], {gain: (b, o) => b.trainSkill("arcana", o.src)}),
	sub("cleric|phb", "arcana|scag", 17, "arcane mastery", ["you choose four spells from the Wizard spell list, one from each of the following levels: 6th, 7th, 8th, and 9th.", "You add them to your list of domain spells.", "Like your other domain spells, they are always prepared and count as cleric spells for you."], {by: "The domain's own spell field asks for them"}),
	sub("cleric|xphb", "arcana|au", 17, "magical mastery", ["You learn four Wizard spells, one from each of levels 6, 7, 8, and 9.", "You thereafter always have those spells prepared.", "Whenever you gain a Cleric level, you can replace one of these spells with another Wizard spell of the same level."], {by: "The domain's own spell field asks for them"}),
	sub("cleric|xphb", "arcana|au", 3, "student of arcana", ["You gain proficiency in the Arcana skill or one skill of your choice from the skills available to Clerics at level 1.", "Whenever you gain a Cleric level, you can replace one of these cantrips with another Wizard cantrip."], {gain: (b, o) => b.askProf(`${o.id}:skill`, "skill", ["arcana", ...b.classSkills("cleric", o)!], 1, o)}),
	sub("cleric|phb", "death|dmg", 1, "bonus proficiency", ["he or she gains proficiency with martial weapons."], {gain: (b, o) => b.trainWeapon("martial", "Martial weapons", o.src)}),
	sub("cleric|phb", "death|dmg", 1, "reaper", ["the cleric learns one necromancy cantrip of his or her choice from any spell list."], {by: "The domain's own spell field asks for it"}),
	sub("cleric|phb", "forge|xge", 6, "soul of the forge", ["While wearing heavy armor, you gain a +1 bonus to AC."], {gain: (b, o) => b.acBonus.push({value: 1, src: o.src, when: s => /^HA/.test(String(s.armor?.type))})}),
	sub("cleric|phb", "forge|xge", 17, "saint of forge and fire", ["You gain immunity to fire damage,", "While wearing heavy armor, you have resistance to bludgeoning, piercing, and slashing damage from nonmagical attacks."], {gain: (b, o) => { b.addDefense("immune", "Fire", o.src); for (const t of BPS) b.addResist(t, o.src, `${NONMAGIC}, in heavy armor`); }}),
	sub("cleric|phb", "knowledge|phb", 1, "blessings of knowledge", ["You also become proficient in your choice of two of the following skills: Arcana, History, Nature, or Religion.", "Your proficiency bonus is doubled for any ability check you make that uses either of those skills."], {gain: masterTwo(["arcana", "history", "nature", "religion"])}),
	sub("cleric|xphb", "knowledge|frhof", 3, "blessings of knowledge", ["You gain proficiency with one type of Artisan's Tools of your choice and in two of the following skills of your choice: Arcana, History, Nature, or Religion.", "You have Expertise in those two skills."], {gain: (b, o) => { b.askProf(`${o.id}:tool`, "tool", b.toolList("AT").map(i => i.name.toLowerCase()), 1, o); masterTwo(["arcana", "history", "nature", "religion"])(b, o); }}),
	sub("cleric|xphb", "knowledge|frhof", 6, "unfettered mind", ["you gain proficiency in Intelligence saving throws.", "If you already have this proficiency, you instead gain saving throw proficiency with one ability in which you lack it.", "you can simultaneously contact a number of creatures equal to your Wisdom modifier (minimum of one)."], {
		gain: (b, o) => { if (b.saves.has("int")) b.askSave(`${o.id}:save`, Object.keys(ABILITY_NAME) as Ability[], o); else b.saves.set("int", o.src); },
		finish: (b, o) => b.show(o, {label: "Creatures at once", num: least1(b, "wis")}),
	}),
	sub("cleric|phb", "tempest|phb", 17, "stormborn", ["you have a flying speed equal to your current walking speed whenever you are not underground or indoors."], {gain: (b, o) => b.moveAs("Fly (outdoors)", 1, o.src)}),
	sub("cleric|phb", "war|phb", 17, "avatar of battle", ["you gain resistance to bludgeoning, piercing, and slashing damage from nonmagical attacks."], {gain: (b, o) => { for (const t of BPS) b.addResist(t, o.src, NONMAGIC); }}),
	sub("cleric|phb", "war|phb", 1, "war priest", ["You can use this feature a number of times equal to your Wisdom modifier (a minimum of once)."], {uses: b => [{max: least1(b, "wis"), back: LONG}]}),

	// ------------------------------------------------------------------ Druid
	sub("druid|phb", "dreams|xge", 2, "balm of the summer court", ["You have a pool of fey energy represented by a number of d6s equal to your druid level.", "You regain all expended dice when you finish a long rest."], {uses: (b, o) => [{max: sum([levelPart(b, o)]), back: LONG, die: "d6"}]}),
	sub("druid|phb", "land|phb", 2, "bonus cantrip", ["You learn one additional druid cantrip of your choice."], {gain: (b, o) => b.askSpells(`${o.id}:cantrip`, [{levels: [0], classes: ["druid"]}], 1, true, o, uid => b.addSpell({uid, how: "cantrip", ability: "wis", from: o.src}))}),
	sub("druid|phb", "land|phb", 10, "nature's ward", ["you can't be charmed or frightened by elementals or fey, and you are immune to poison and disease."], {gain: (b, o) => { b.addDefense("immune", "Poison", o.src); b.addDefense("condition", "Poisoned", o.src); b.addDefense("condition", "Disease", o.src); for (const c of ["Charmed", "Frightened"]) b.addDefense("condition", c, o.src, "by elementals or fey"); }}),
	sub("druid|xphb", "land|xphb", 10, "nature's ward", ["You are immune to the Poisoned condition, and you have Resistance to a damage type associated with your current land choice in the Circle Spells feature, as shown in the Nature's Ward table."], {
		gain: (b, o) => { b.addDefense("condition", "Poisoned", o.src); const land = (b.char.picks[`${o.cls}:land|druid|xphb|xphb:spells`] ?? [])[0] ?? ""; for (const [name, type] of table(o.ent.entries, "Land Type")) if (land.includes(name.toLowerCase())) b.addResist(type, o.src); },
	}),
	sub("druid|phb", "land|phb", 2, "natural recovery", ["The spell slots can have a combined level that is equal to or less than half your druid level (rounded up), and none of the slots can be 6th level or higher."], {
		uses: (_b, o) => [{max: num(1, "Uses", o.src), back: LONG}], finish: (b, o) => b.show(o, {label: "Combined slot levels", num: num(Math.ceil(level(b, o) / 2), "Half your Druid level, rounded up")}),
	}),
	sub("druid|phb", "moon|phb", 2, "circle forms", ["you can use your Wild Shape to transform into a beast with a challenge rating as high as 1", "you can transform into a beast with a challenge rating as high as your druid level divided by 3, rounded down."], {finish: (b, o) => b.show(o, {label: "Highest Challenge Rating", num: num(level(b, o) >= 6 ? Math.floor(level(b, o) / 3) : 1, level(b, o) >= 6 ? "Druid level ÷ 3" : "Below level 6")})}),
	sub("druid|xphb", "moon|xphb", 3, "circle forms", ["The maximum Challenge Rating for the form equals your Druid level divided by 3 (round down).", "your AC equals 13 plus your Wisdom modifier if that total is higher than the Beast's AC.", "You gain a number of Temporary Hit Points equal to three times your Druid level."], {
		finish: (b, o) => { b.show(o, {label: "Highest Challenge Rating", num: num(Math.floor(level(b, o) / 3), "Druid level ÷ 3")}); b.show(o, {label: "AC in a form", num: sum([{label: "Base", value: 13}, b.modPart("wis")])}); b.show(o, {label: "Temporary Hit Points", num: sum([levelPart(b, o, 3)])}); },
	}),
	sub("druid|xphb", "moon|xphb", 6, "improved circle forms", ["You can add your Wisdom modifier to your Constitution saving throws."], {finish: (b, o) => { if (b.mod("wis") > 0) b.note("save:con", `+${b.mod("wis")} in a Wild Shape form`, o.src); }}),
	sub("druid|phb", "spores|tce", 2, "halo of spores", ["The necrotic damage increases to 1d6 at 6th level, 1d8 at 10th level, and 1d10 at 14th level."], {finish: (b, o) => b.show(o, {label: "Necrotic damage", num: num(1, "Dice"), unit: die(b, o, [[2, "d4"], [6, "d6"], [10, "d8"], [14, "d10"]])})}),
	sub("druid|phb", "spores|tce", 2, "symbiotic entity", ["you gain 4 temporary hit points for each level you have in this class."], {finish: (b, o) => b.show(o, {label: "Temporary Hit Points", num: sum([levelPart(b, o, 4)])})}),
	sub("druid|phb", "spores|tce", 14, "fungal body", ["you can't be blinded, deafened, frightened, or poisoned, and any critical hit against you counts as a normal hit instead, unless you're incapacitated."], {gain: (b, o) => { for (const c of ["Blinded", "Deafened", "Frightened", "Poisoned"]) b.addDefense("condition", c, o.src, "unless incapacitated"); b.addDefense("condition", "Critical Hits", o.src, "unless incapacitated"); }}),

	// ------------------------------------------------------------------ Fighter
	sub("fighter|phb", "arcane archer|xge", 3, "arcane archer lore", ["You choose to gain proficiency in either the Arcana or the Nature skill, and you choose to learn either the prestidigitation or the druidcraft cantrip."], {gain: (b, o) => b.askProf(`${o.id}:skill`, "skill", ["arcana", "nature"], 1, o)}),
	sub("fighter|phb", "arcane archer|xge", 3, "arcane shot", ["You have two uses of this ability, and you regain all expended uses of it when you finish a short or long rest."], {uses: (_b, o) => [{max: num(2, "Uses", o.src), back: SHORT}], finish: (b, o) => b.show(o, {label: "Save DC", num: b.dc("int")})}),
	sub("fighter|phb", "arcane archer|xge", 3, "arcane shot options", ["your Arcane Shot save DC is calculated as follows:"], {quiet: true, by: "Arcane Shot shows the DC"}),
	sub("fighter|xphb", "arcane archer|au", 3, "arcane archer lore", ["You know either the Druidcraft or the Prestidigitation cantrip.", "You gain proficiency in the Arcana and Nature skills.", "If you already have one of these proficiencies, you instead gain proficiency in a different skill of your choice from the skills available to Fighters at level 1"], {
		gain: (b, o) => { const had = ["arcana", "nature"].filter(s => b.skills.has(s)).length; for (const s of ["arcana", "nature"]) b.trainSkill(s, o.src); if (had) b.askProf(`${o.id}:instead`, "skill", b.classSkills("fighter", o)!, had, o); },
	}),
	sub("fighter|xphb", "arcane archer|au", 3, "arcane shot", ["You can use this feature a number of times equal to your Intelligence modifier (minimum of once).", "Your Arcane Shot Die is a d6.", "The die becomes a d8 at level 10, a d10 at level 15, and a d12 at level 18.", "Your Arcane Shot Die changes when you reach certain Fighter levels."], {uses: (b, o) => [{max: least1(b, "int"), back: SHORT, die: die(b, o, [[3, "d6"], [10, "d8"], [15, "d10"], [18, "d12"]])}]}),
	sub("fighter|xphb", "banneret|frhof", 3, "knightly envoy", ["You learn one language from the language tables in the Player's Handbook or chapter 2 of this book.", ANOTHER], {gain: (b, o) => b.askLanguage(`${o.id}:language`, ["standard", "rare"], 1, o, {swap: {count: 1, when: "rest", quote: ANOTHER}})}),
	sub("fighter|xphb", "banneret|frhof", 3, "group recovery", ["up to a number of allies equal to your Charisma modifier (minimum of one).", "Each of those allies regains Hit Points equal to 1d4 plus your Fighter level."], {
		uses: (_b, o) => [{max: num(1, "Uses", o.src), back: SHORT}], finish: (b, o) => { b.show(o, {label: "Allies", num: least1(b, "cha")}); b.show(o, plus("Heals 1d4", levelPart(b, o))); },
	}),
	sub("fighter|xphb", "banneret|frhof", 10, "rallying surge", ["up to a number of allies equal to your Charisma modifier (minimum of one)."], {finish: (b, o) => b.show(o, {label: "Allies", num: least1(b, "cha")})}),
	sub("fighter|phb", "purple dragon knight (banneret)|scag", 3, "rallying cry", ["Each one regains hit points equal to your fighter level, provided that the creature can see or hear you."], {finish: (b, o) => b.show(o, {label: "Heals", num: sum([levelPart(b, o)])})}),
	sub("fighter|phb", "purple dragon knight (banneret)|scag", 7, "royal envoy", ["you gain proficiency in the Persuasion skill.", "If you are already proficient in it, you gain proficiency in one of the following skills of your choice: Animal Handling, Insight, Intimidation, or Performance.", "Your proficiency bonus is doubled for any ability check you make that uses Persuasion."], {
		gain: (b, o) => { if (b.skills.has("persuasion")) b.askProf(`${o.id}:skill`, "skill", ["animal handling", "insight", "intimidation", "performance"], 1, o); b.trainSkill("persuasion", o.src); b.expertSkill("persuasion", o.src); },
	}),
	sub("fighter|phb", "battle master|phb", 3, "combat superiority", ["You have four superiority dice, which are d8s.", "You regain all of your expended superiority dice when you finish a short or long rest.", "You gain another superiority die at 7th level and one more at 15th level.", "The saving throw DC is calculated as follows:"], {
		uses: (b, o) => [{name: "Superiority Dice", max: steps(b, o, [[3, 4], [7, 5], [15, 6]]), back: SHORT, die: die(b, o, [[3, "d8"], [10, "d10"], [18, "d12"]])}],
		finish: (b, o) => b.show(o, {label: "Save DC", num: b.dc(b.mod("dex") > b.mod("str") ? "dex" : "str")}),
	}),
	...([[7, "at 7th level"], [15, "at 15th level"]] as const).map(([l, t]) => sub("fighter|phb", "battle master|phb", l, "additional superiority die", [`You gain another superiority die ${t}.`], {quiet: true, by: "Combat Superiority counts it"})),
	sub("fighter|phb", "cavalier|xge", 3, "bonus proficiency", ["you gain proficiency in one of the following skills of your choice: Animal Handling, History, Insight, Performance, or Persuasion.", "Alternatively, you learn one language of your choice."], {gain: skillOrLanguage(["animal handling", "history", "insight", "performance", "persuasion"])}),
	sub("fighter|phb", "cavalier|xge", 3, "unwavering mark", ["the attack's weapon deals extra damage to the target equal to half your fighter level."], {uses: b => [{max: least1(b, "str"), back: LONG}], finish: (b, o) => b.show(o, plus("Extra damage", {label: "Half your Fighter level", value: Math.floor(level(b, o) / 2)}))}),
	sub("fighter|phb", "samurai|xge", 3, "bonus proficiency", ["you gain proficiency in one of the following skills of your choice: History, Insight, Performance, or Persuasion.", "Alternatively, you learn one language of your choice."], {gain: skillOrLanguage(["history", "insight", "performance", "persuasion"])}),
	sub("fighter|phb", "samurai|xge", 3, "fighting spirit", ["increasing to 10 at 10th level and 15 at 15th level.", "You can use this feature three times, and you regain all expended uses of it when you finish a long rest."], {uses: (_b, o) => [{max: num(3, "Uses", o.src), back: LONG}], finish: (b, o) => b.show(o, {label: "Temporary Hit Points", num: steps(b, o, [[3, 5], [10, 10], [15, 15]])})}),
	sub("fighter|phb", "samurai|xge", 7, "elegant courtier", ["you gain a bonus to the check equal to your Wisdom modifier.", "Your self-control also causes you to gain proficiency in Wisdom saving throws.", "If you already have this proficiency, you instead gain proficiency in Intelligence or Charisma saving throws (your choice)."], {
		gain: (b, o) => { b.skillBonus.push({on: s => s === "persuasion", part: () => ({...b.modPart("wis"), src: o.src})}); if (b.saves.has("wis")) b.askSave(`${o.id}:save`, ["int", "cha"], o); else b.saves.set("wis", o.src); },
	}),
	sub("fighter|phb", "champion|phb", 7, "remarkable athlete", ["you can add half your proficiency bonus (round up) to any Strength, Dexterity, or Constitution check you make that doesn't already use your proficiency bonus.", "the distance you can cover increases by a number of feet equal to your Strength modifier."], {
		gain: (b, o) => { b.halfSkill.push({on: (_s, a) => ["str", "dex", "con"].includes(a), up: true, initiative: true, src: o.src}); },
	}),
	sub("fighter|phb", "champion|phb", 18, "survivor", ["you regain hit points equal to 5 + your Constitution modifier if you have no more than half of your hit points left."], {finish: (b, o) => b.show(o, {label: "Heals each turn", num: sum([{label: "Base", value: 5}, b.modPart("con")])})}),
	{kind: "subclass", uid: "eldritch knight|fighter|phb|phb", quotes: [], quiet: true, schools: {of: ["A", "V"], names: "Abjuration or Evocation", any: [[3, 1], [8, 2], [14, 3], [20, 4]]}},
	sub("fighter|phb", "eldritch knight|phb", 3, "spellcasting", ["two of which you must choose from the abjuration and evocation spells on the wizard spell list.", "Each of these spells must be an abjuration or evocation spell of your choice", "The spells you learn at 8th, 14th, and 20th level can come from any school of magic."], {by: "The spell list marks which spells may still come from another school"}),
	sub("fighter|phb", "echo knight|egw", 3, "manifest echo", ["Your echo has AC 14 + your proficiency bonus, 1 hit point, and immunity to all conditions."], {finish: (b, o) => b.show(o, {label: "Echo's AC", num: sum([{label: "Base", value: 14}, {label: "Proficiency Bonus", value: b.pb}])})}),
	sub("fighter|phb", "psi warrior|tce", 3, "psionic power", PSI_QUOTES, psiDice),
	sub("fighter|phb", "rune knight|tce", 3, "giant's might", ["Once on each of your turns, one of your attacks with a weapon or an unarmed strike can deal an extra 1d6 damage to a target on a hit."], {uses: b => [{max: b.pbNum(), back: LONG}], finish: (b, o) => b.show(o, {label: "Extra damage", num: num(1, "Dice"), unit: die(b, o, [[3, "d6"], [10, "d8"], [18, "d10"]])})}),

	// ------------------------------------------------------------------ Monk
	sub("monk|xphb", "elements|xphb", 17, "elemental epitome", ["You gain Resistance to one of the following damage types of your choice: Acid, Cold, Fire, Lightning, or Thunder."], {by: "Chosen each time in play"}),
	sub("monk|phb", "kensei|xge", 3, "path of the kensei", ["Choose two types of weapons to be your kensei weapons: one melee weapon and one ranged weapon.", "Each of these weapons can be any simple or martial weapon that lacks the heavy and special properties.", "The longbow is also a valid choice.", "You gain proficiency with these weapons if you don't already have it.", "Weapons of the chosen types are monk weapons for you.", "When you reach 6th, 11th, and 17th level in this class, you can choose another type of weapon", "You gain proficiency with your choice of calligrapher's supplies or painter's supplies."], {
		gain: (b, o) => {
			const l = b.finalLevel(o.cls!);
			const ok = b.db.all("item").filter(i => i._isBase && i.weapon && i.source === b.coreSource.toUpperCase() && ((!prop(i, "H") && !prop(i, "S")) || i.name.toLowerCase() === "longbow"));
			const opt = (list: Ent[]) => list.map(i => ({id: i._uid, label: i.name, kind: "item" as const, uid: i._uid}));
			const got = [
				...b.pick({id: `${o.id}:melee`, kind: "tool", title: "Kensei weapon: melee", ask: "Choose a melee weapon as your kensei weapon.", count: 1, options: opt(ok.filter(isMelee)), owner: o}),
				...b.pick({id: `${o.id}:ranged`, kind: "tool", title: "Kensei weapon: ranged", ask: "Choose a ranged weapon as your kensei weapon.", count: 1, options: opt(ok.filter(isRanged)), owner: o}),
			];
			const more = l >= 17 ? 3 : l >= 11 ? 2 : l >= 6 ? 1 : 0;
			if (more) got.push(...b.pick({id: `${o.id}:more`, kind: "tool", title: "More kensei weapons", ask: `Choose ${more} more.`, count: more, options: opt(ok).map(x => ({...x, blocked: got.includes(x.id) ? "Already a kensei weapon" : undefined})), owner: o}));
			for (const u of got) b.trainWeapon(u, b.db.need("item", u).name, o.src);
			b.askProf(`${o.id}:tool`, "tool", ["calligrapher's supplies", "painter's supplies"], 1, o);
			b.onFinish(() => { const mine = (i: any) => i !== "unarmed" && got.includes(`${weaponName(i)}|${b.coreSource}`); hooks(b).ability.push(i => (mine(i) ? {use: "dex", src: o.src} : null)); hooks(b).die.push(i => (mine(i) ? {dice: columnText(b, o, "Martial Arts"), src: o.src} : null)); });
		},
	}),
	sub("monk|xphb", "mercy|xphb", 3, "implements of mercy", ["You gain proficiency in the Insight and Medicine skills and proficiency with the Herbalism Kit."], {gain: (b, o) => { b.trainSkill("insight", o.src); b.trainSkill("medicine", o.src); b.trainTool("herbalism kit|xphb", o.src); }}),
	sub("monk|xphb", "mystic brews|wow", 3, "bonus proficiencies", ["You gain proficiency in the Performance skill, or if you already have it, you gain proficiency in one skill of your choice from the skills available to Monks at level 1."], {gain: (b, o) => { if (b.skills.has("performance")) b.askProf(`${o.id}:skill`, "skill", b.classSkills("monk", o)!, 1, o); else b.trainSkill("performance", o.src); }}),
	sub("monk|xphb", "mystic brews|wow", 6, "mystic brew", ["The maximum number of dice equals your Wisdom modifier plus half your Monk level (round down)."], {finish: (b, o) => b.show(o, {label: "Most dice", num: sum([b.modPart("wis"), {label: "Half your Monk level", value: Math.floor(level(b, o) / 2)}])})}),
	sub("monk|xphb", "open hand|xphb", 6, "wholeness of body", ["You regain a number of Hit Points equal to the number rolled plus your Wisdom modifier (minimum of 1 Hit Point regained)."], {uses: b => [{max: least1(b, "wis"), back: LONG}], finish: (b, o) => b.show(o, {label: `Heals 1${columnText(b, o, "Martial Arts").replace(/^1/, "")}`, num: sum([b.modPart("wis")]), plus: true})}),
	sub("monk|phb", "sun soul|xge", 3, "radiant sun bolt", ["The special attack is a ranged spell attack with a range of 30 feet.", "You are proficient with it, and you add your Dexterity modifier to its attack and damage rolls.", "Its damage is radiant, and its damage die is a d4.", "This die changes as you gain monk levels, as shown in the Martial Arts column of the Monk table."], {gain: (b, o) => b.onFinish(() => conjure(b, o, {name: "Radiant Sun Bolt", type: "R", dmg1: columnText(b, o, "Martial Arts"), dmgType: "R", range: "30"}, {ability: "dex", note: "A ranged spell attack made with the Attack action"}))}),
	sub("monk|phb", "sun soul|xge", 6, "searing arc strike", ["The maximum number of ki points (2 plus any additional points) that you can spend on the spell equals half your monk level."], {finish: (b, o) => b.show(o, {label: "Most Ki Points", num: num(Math.floor(level(b, o) / 2), "Half your Monk level")})}),
	sub("monk|phb", "astral self|tce", 3, "arms of the astral self", ["You can use your Wisdom modifier in place of your Strength modifier when making Strength checks and Strength saving throws.", "When you make an unarmed strike with the arms on your turn, your reach for it is 5 feet greater than normal.", "The unarmed strikes you make with the arms can use your Wisdom modifier in place of your Strength or Dexterity modifier for the attack and damage rolls, and their damage type is force."], {gain: (b, o) => { b.onFinish(() => conjure(b, o, {name: "Astral Arms", dmg1: columnText(b, o, "Martial Arts"), dmgType: "O", property: ["F", "R"]}, {ability: "wis", note: "An unarmed strike, while your astral arms are out. The longer reach is for your own turn"})); b.note("save:str", "May use Wisdom while your astral arms are present", o.src); }}),
	sub("monk|phb", "four elements|phb", 3, "disciple of the elements", ["At 5th level, you may spend up to 3 ki points; this increases to 4 ki points at 9th level, 5 at 13th level, and 6 at 17th level."], {finish: (b, o) => { if (level(b, o) >= 5) b.show(o, {label: "Most Ki Points on one spell", num: steps(b, o, [[5, 3], [9, 4], [13, 5], [17, 6]])}); }}),

	// ------------------------------------------------------------------ Paladin
	sub("paladin|phb", "ancients|phb", 7, "aura of warding", ["You and friendly creatures within 10 feet of you have resistance to damage from spells.", "At 18th level, the range of this aura increases to 30 feet."], {gain: (b, o) => b.addResist("All damage from spells", o.src), finish: auraRange(7, 10, 30)}),
	sub("paladin|xphb", "ancients|xphb", 7, "aura of warding", ["you and your allies have Resistance to Necrotic, Psychic, and Radiant damage while in your Aura of Protection."], {gain: (b, o) => { for (const t of ["Necrotic", "Psychic", "Radiant"]) b.addResist(t, o.src, "in your Aura of Protection"); }}),
	sub("paladin|phb", "devotion|phb", 7, "aura of devotion", ["you and friendly creatures within 10 feet of you can't be charmed while you are conscious.", "At 18th level, the range of this aura increases to 30 feet."], {gain: (b, o) => b.addDefense("condition", "Charmed", o.src, "while conscious"), finish: auraRange(7, 10, 30)}),
	sub("paladin|xphb", "devotion|xphb", 7, "aura of devotion", ["You and your allies have Immunity to the Charmed condition while in your Aura of Protection."], {gain: (b, o) => b.addDefense("condition", "Charmed", o.src, "in your Aura of Protection")}),
	sub("paladin|phb", "glory|tce", 3, "inspiring smite", ["The total number of temporary hit points equals 2d8 + your level in this class, divided among the chosen creatures however you like."], {finish: (b, o) => b.show(o, plus("Temporary Hit Points 2d8", levelPart(b, o)))}),
	sub("paladin|phb", "glory|tce", 7, "aura of alacrity", ["When you reach 18th level in this class, the range of the aura increases to 10 feet."], {gain: (b, o) => b.moreSpeed(10, o.src), finish: auraRange(7, 5, 10)}),
	sub("paladin|phb", "oathbreaker|dmg", 7, "aura of hate", ["gains a bonus to melee weapon damage rolls equal to the paladin's Charisma modifier (minimum of +1).", "At 18th level, the range of this aura increases to 30 feet."], {gain: (b, o) => { hooks(b).damage.push((i, how) => (isMelee(i) && how !== "thrown" ? {label: "Aura of Hate", value: Math.max(1, b.mod("cha")), src: o.src} : null)); }, finish: auraRange(7, 10, 30)}),
	sub("paladin|phb", "oathbreaker|dmg", 15, "supernatural resistance", ["the paladin gains resistance to bludgeoning, piercing, and slashing damage from nonmagical weapons."], {gain: (b, o) => { for (const t of BPS) b.addResist(t, o.src, "from nonmagical weapons"); }}),
	sub("paladin|phb", "redemption|xge", 15, "protective spirit", ["You regain hit points equal to 1d6 + half your paladin level"], {finish: (b, o) => b.show(o, plus("Heals 1d6", {label: "Half your Paladin level", value: Math.floor(level(b, o) / 2)}))}),
	sub("paladin|phb", "redemption|xge", 20, "emissary of redemption", ["You have resistance to all damage dealt by other creatures (their attacks, spells, and other effects)."], {gain: (b, o) => b.addResist("All damage dealt by other creatures", o.src)}),
	sub("paladin|phb", "watchers|tce", 7, "aura of the sentinel", ["you all gain a bonus to initiative equal to your proficiency bonus.", "At 18th level, the range of this aura increases to 30 feet."], {finish: (b, o) => { b.initiative.push({label: "Proficiency Bonus", value: b.pb, src: o.src}); b.flag("proficient initiative", o.src); auraRange(7, 10, 30)(b, o); }}),

	// ------------------------------------------------------------------ Ranger
	sub("ranger|phb", "drakewarden|ftd", 3, "draconic gift", ["You learn to speak, read, and write Draconic or one other language of your choice.", "You learn the thaumaturgy cantrip, which is a ranger spell for you."], {gain: (b, o) => b.defer(22, () => knowsOr(b, o, "Draconic"))}),
	sub("ranger|xphb", "fey wanderer|xphb", 3, "otherworldly glamour", ["You also gain proficiency in one of these skills of your choice: Deception, Performance, or Persuasion."], {gain: (b, o) => b.askProf(`${o.id}:skill`, "skill", ["deception", "performance", "persuasion"], 1, o)}),
	sub("ranger|phb", "gloom stalker|xge", 3, "umbral sight", ["If you already have darkvision from your race, its range increases by 30 feet.", "you gain darkvision out to a range of 60 feet."], {gain: (b, o) => { const had = b.senses.get("Darkvision"); if (had) had.num = sum([...had.num.parts, {label: o.src.label, value: 30, src: o.src}]); else b.addSense("Darkvision", 60, o.src); }}),
	sub("ranger|xphb", "gloom stalker|xphb", 3, "umbral sight", ["You gain Darkvision with a range of 60 feet.", "If you already have Darkvision when you gain this feature, its range increases by 60 feet."], {gain: (b, o) => { const had = b.senses.get("Darkvision"); if (had) had.num = sum([...had.num.parts, {label: o.src.label, value: 60, src: o.src}]); else b.addSense("Darkvision", 60, o.src); }}),
	...([["ranger|phb", "gloom stalker|xge"], ["ranger|xphb", "gloom stalker|xphb"]] as const).map(([c, s]) => sub(c, s, 7, "iron mind", ["You gain proficiency in Wisdom saving throws.", "If you already have this proficiency, you instead gain proficiency in Intelligence or Charisma saving throws (your choice)."], {
		gain: (b, o) => { if (b.saves.has("wis")) b.askSave(`${o.id}:save`, ["int", "cha"], o); else b.saves.set("wis", o.src); },
	})),
	...(["hunter's prey", "defensive tactics"] as const).map((n, i) => sub("ranger|xphb", "hunter|xphb", i ? 7 : 3, n, ["You gain one of the following feature options of your choice."], {choose: {}})),
	sub("ranger|xphb", "hollow warden|rhw", 15, "ancient might", ["Your Hit Points instead change to a number equal to twice your Ranger level."], {finish: (b, o) => b.show(o, {label: "Hit Points", num: sum([levelPart(b, o, 2)])})}),

	// ------------------------------------------------------------------ Rogue
	sub("rogue|xphb", "assassin|xphb", 3, "assassin's tools", ["You gain a Disguise Kit and a Poisoner's Kit, and you have proficiency with them."], {gain: (b, o) => { b.trainTool("disguise kit|xphb", o.src); b.trainTool("poisoner's kit|xphb", o.src); }}),
	{kind: "subclass", uid: "arcane trickster|rogue|phb|phb", quotes: [], quiet: true, schools: {of: ["E", "I"], names: "Enchantment or Illusion", any: [[3, 1], [8, 2], [14, 3], [20, 4]]}},
	sub("rogue|phb", "arcane trickster|phb", 3, "spellcasting", ["two of which you must choose from the enchantment and illusion spells on the wizard spell list.", "Each of these spells must be an enchantment or illusion spell of your choice", "The spells you learn at 8th, 14th, and 20th level can come from any school of magic."], {by: "The spell list marks which spells may still come from another school"}),
	...(["tce", "rhw"] as const).map(s => sub(s === "tce" ? "rogue|phb" : "rogue|xphb", `phantom|${s}`, 3, "whispers of the dead", [s === "tce" ? "Whenever you finish a short or long rest, you can choose one skill or tool proficiency that you lack and gain it" : "Whenever you finish a Short or Long Rest, you can choose one skill or tool proficiency that you lack and gain it", s === "tce" ? "You lose this proficiency when you use this feature to choose a different proficiency that you lack." : "You lose this proficiency when you use this benefit again to choose a different proficiency."], {
		gain: (b, o) => askSkillOrTool(b, o, "now", "Whispers of the Dead", "Choose the proficiency the dead lend you today.", 1, {optional: true, swap: s === "tce" ? "Whenever you finish a short or long rest, you can choose one skill or tool proficiency that you lack and gain it, as a ghostly presence shares its knowledge with you." : "Whenever you finish a Short or Long Rest, you can choose one skill or tool proficiency that you lack and gain it, as a ghostly presence shares its knowledge with you."}),
	})),
	...(["tce", "rhw"] as const).map(s => sub(s === "tce" ? "rogue|phb" : "rogue|xphb", `phantom|${s}`, 3, "wails from the grave", [s === "tce" ? "Roll half the number of Sneak Attack dice for your level (round up)" : "Roll half the number of Sneak Attack damage dice for your level (round up)"], {finish: (b, o) => b.show(o, {label: "Necrotic damage", num: num(Math.ceil(column(b, o, "Sneak Attack").value / 2), "Half your Sneak Attack dice, rounded up"), unit: "d6"})})),
	sub("rogue|xphb", "phantom|rhw", 9, "tokens of the departed", ["You gain two soul trinkets.", "The maximum number of soul trinkets you can have increases when you reach Rogue levels 13 (three trinkets) and 17 (four trinkets)."], {finish: (b, o) => b.show(o, {label: "Most soul trinkets", num: steps(b, o, [[9, 2], [13, 3], [17, 4]])})}),
	sub("rogue|xphb", "scion of the three|frhof", 3, "dread allegiance", ["Choose one of the Dead Three: Bane, Bhaal, or Myrkul.", "You gain Resistance to one type of damage and the ability to cast a cantrip, as detailed in the table below; Intelligence is your spellcasting ability for this cantrip.", "When you finish a Long Rest, you can change your choice."], {
		gain: (b, o) => {
			const rows = table(o.ent.entries, "God");
			const got = b.pick({id: `${o.id}:god`, kind: "option", title: "Dread Allegiance", ask: "Choose the god who marks you.", count: 1, options: rows.map(r => ({id: r[0].toLowerCase(), label: r[0], note: `Resistance to ${r[1]}, and ${r[2]}`})), owner: o, swap: {count: 1, when: "rest", quote: "When you finish a Long Rest, you can change your choice."}})[0];
			const row = rows.find(r => r[0].toLowerCase() === got);
			if (row) { b.addResist(row[1], o.src); b.addSpell({uid: `${row[2].toLowerCase()}|xphb`, how: "cantrip", ability: "int", from: o.src}); }
		},
	}),
	{kind: "subclass", uid: "scion of the three|rogue|xphb|frhof", quotes: [], quiet: true, replaces: ["additionalSpells"]},
	sub("rogue|phb", "thief|phb", 13, "use magic device", ["You ignore all class, race, and level requirements on the use of magic items."], {gain: (b, o) => b.flag("any magic item", o.src)}),
	sub("rogue|xphb", "thief|xphb", 13, "use magic device", ["You can attune to up to four magic items at once."], {gain: (b, o) => { if (b.attuneMax.value < 4) b.attuneMax = num(4, "Use Magic Device", o.src); }}),
	sub("rogue|phb", "scout|xge", 3, "survivalist", ["you gain proficiency in the Nature and Survival skills if you don't already have it.", "Your proficiency bonus is doubled for any ability check you make that uses either of those proficiencies."], {gain: (b, o) => { for (const s of ["nature", "survival"]) { b.trainSkill(s, o.src); b.expertSkill(s, o.src); } }}),
	sub("rogue|phb", "soulknife|tce", 3, "psionic power", PSI_QUOTES, psiDice),
	sub("rogue|xphb", "soulknife|xphb", 3, "psionic power", ["The Soulknife Energy Dice table shows the number of these dice you have when you reach certain Rogue levels, and the table shows the die size.", "You regain one of your expended Psionic Energy Dice when you finish a Short Rest, and you regain all of them when you finish a Long Rest."], {
		uses: (b, o) => [{name: "Psionic Energy Dice", max: num(Number(byTable(b, o, "Rogue Level", 2)), `Rogue ${level(b, o)}, Soulknife Energy Dice table`, o.src), back: BOTH, die: byTable(b, o, "Rogue Level", 1).toLowerCase()}],
	}),
	sub("rogue|phb", "soulknife|tce", 3, "psychic blades", ["This magic blade is a simple melee weapon with the finesse and thrown properties.", "It has a normal range of 60 feet and no long range, and on a hit, it deals psychic damage equal to 1d6 plus the ability modifier you used for the attack roll.", "The damage die of this bonus attack is 1d4, instead of 1d6."], {gain: (b, o) => conjure(b, o, {name: "Psychic Blade", dmg1: "1d6", dmgType: "Y", property: ["F|phb", "T|phb"], range: "60"}, {ability: "dex", note: "As a Bonus Action afterwards, a second blade with a d4"})}),

	// ------------------------------------------------------------------ Sorcerer
	sub("sorcerer|phb", "draconic|phb", 1, "dragon ancestor", ["you choose one type of dragon as your ancestor.", "your proficiency bonus is doubled if it applies to the check."], {
		gain: (b, o) => { const rows = table(o.ent.entries, "Dragon"); b.pick({id: `${o.id}:dragon`, kind: "option", title: "Dragon Ancestor", ask: "Choose your ancestor.", count: 1, options: rows.map(r => ({id: r[0].toLowerCase(), label: r[0], note: r[1]})), owner: o}); },
	}),
	sub("sorcerer|phb", "draconic|phb", 1, "draconic resilience", ["your hit point maximum increases by 1 and increases by 1 again whenever you gain a level in this class."], {finish: (b, o) => { b.hp.push({label: `Draconic Resilience: 1 × Sorcerer level ${level(b, o)}`, value: level(b, o), src: o.src}); }}),
	sub("sorcerer|xphb", "draconic|xphb", 3, "draconic resilience", ["Your Hit Point maximum increases by 3, and it increases by 1 whenever you gain another Sorcerer level."], {finish: (b, o) => { b.hp.push({label: "Draconic Resilience: 1 per Sorcerer level", value: level(b, o), src: o.src}); }}),
	sub("sorcerer|xphb", "draconic|xphb", 6, "elemental affinity", ["Choose one of those types: Acid, Cold, Fire, Lightning, or Poison.", "You have Resistance to that damage type, and when you cast a spell that deals damage of that type, you can add your Charisma modifier to one damage roll of that spell."], {
		gain: chosenResist(["Acid", "Cold", "Fire", "Lightning", "Poison"]), finish: (b, o) => b.show(o, plus("Added to the damage", b.modPart("cha"))),
	}),
	sub("sorcerer|phb", "draconic|phb", 6, "elemental affinity", ["you can add your Charisma modifier to one damage roll of that spell."], {finish: (b, o) => b.show(o, plus("Added to the damage", b.modPart("cha")))}),
	sub("sorcerer|phb", "storm|xge", 18, "wind soul", ["you gain immunity to lightning and thunder damage.", "You also gain a magical flying speed of 60 feet."], {gain: (b, o) => { b.moveFixed("Fly", 60, o.src); b.addDefense("immune", "Lightning", o.src); b.addDefense("immune", "Thunder", o.src); }}),
	...([["sorcerer|phb", "storm|xge", 6, "heart of the storm", "equal to half your sorcerer level."], ["sorcerer|phb", "pyromancer (psk)|psk", 1, "heart of fire", "equal to half your sorcerer level (minimum of 1)."]] as const).map(([c, s, l, n, q]) => sub(c, s, l, n, [q], {finish: (b, o) => b.show(o, {label: "Damage", num: num(Math.max(1, Math.floor(level(b, o) / 2)), "Half your Sorcerer level")})})),
	sub("sorcerer|xphb", "shadow|rhw", 3, "power of shadow", ["You have Darkvision with a range of 120 feet and Blindsight with a range of 10 feet.", "your Hit Points instead change to a number equal to your Charisma modifier plus your Sorcerer level."], {gain: (b, o) => { b.addSense("Darkvision", 120, o.src); b.addSense("Blindsight", 10, o.src); }, finish: (b, o) => b.show(o, {label: "Hit Points", num: sum([b.modPart("cha"), levelPart(b, o)])})}),

	// ------------------------------------------------------------------ Warlock
	sub("warlock|phb", "celestial|xge", 1, "healing light", ["You have a pool of d6s that you spend to fuel this healing.", "The number of dice in the pool equals 1 + your warlock level.", "The maximum number of dice you can spend at once equals your Charisma modifier (minimum of one die)."], {uses: (b, o) => [{max: sum([{label: "Base", value: 1}, levelPart(b, o)]), back: LONG, die: "d6"}], finish: (b, o) => b.show(o, {label: "Most dice at once", num: least1(b, "cha")})}),
	sub("warlock|xphb", "celestial|xphb", 3, "healing light", ["You have a pool of d6s to fuel this healing.", "The number of dice in the pool equals 1 plus your Warlock level."], {uses: (b, o) => [{max: sum([{label: "Base", value: 1}, levelPart(b, o)]), back: LONG, die: "d6"}], finish: (b, o) => b.show(o, {label: "Most dice at once", num: least1(b, "cha")})}),
	sub("warlock|phb", "celestial|xge", 6, "radiant soul", ["You have resistance to radiant damage, and when you cast a spell that deals radiant or fire damage, you can add your Charisma modifier to one radiant or fire damage roll of that spell against one of its targets."], {gain: (b, o) => b.addResist("Radiant", o.src), finish: (b, o) => b.show(o, plus("Added to the damage", b.modPart("cha")))}),
	sub("warlock|phb", "fiend|phb", 10, "fiendish resilience", ["you can choose one damage type when you finish a short or long rest.", "You gain resistance to that damage type until you choose a different one with this feature.", "Damage from magical weapons or silver weapons ignores this resistance."], {gain: chosenResist(ALL_DAMAGE, {when: "rest", quote: "you can choose one damage type when you finish a short or long rest."})}),
	sub("warlock|xphb", "fiend|xphb", 10, "fiendish resilience", ["Choose one damage type, other than Force, whenever you finish a Short or Long Rest.", "You have Resistance to that damage type until you choose a different one with this feature."], {gain: chosenResist(ALL_DAMAGE.filter(t => t !== "Force"), {when: "rest", quote: "Choose one damage type, other than Force, whenever you finish a Short or Long Rest."})}),
	sub("warlock|phb", "genie|tce", 6, "elemental gift", ["You now have resistance to a damage type determined by your patron's kind: bludgeoning (dao), thunder (djinni), fire (efreeti), or cold (marid)."], {
		gain: (b, o) => { const kind = b.char.picks[`${o.cls}:genie|warlock|phb|tce:spells`]?.[0] ?? b.char.picks[`${o.cls}:genie|warlock|xphb|tce:spells`]?.[0]; const t = ({dao: "Bludgeoning", djinni: "Thunder", efreeti: "Fire", marid: "Cold"} as Record<string, string>)[kind ?? ""]; if (t) b.addResist(t, o.src); },
	}),
	...([["phb", "You also have resistance to psychic damage, and whenever a creature deals psychic damage to you, that creature takes the same amount of damage that you do."], ["xphb", "You also have Resistance to Psychic damage, and whenever a creature deals Psychic damage to you, that creature takes the same amount of damage that you take."]] as const).map(([s, q]) => sub(`warlock|${s}`, `great old one|${s}`, 10, "thought shield", [q], {gain: (b, o) => b.addResist("Psychic", o.src)})),
	sub("warlock|phb", "hexblade|xge", 1, "hex warrior", ["You gain proficiency with medium armor, shields, and martial weapons.", "you can touch one weapon that you are proficient with and that lacks the two-handed property.", "you can use your Charisma modifier, instead of Strength or Dexterity, for the attack and damage rolls.", "this benefit extends to every pact weapon you conjure with that feature, no matter the weapon's type."], {
		gain: (b, o) => { b.trainArmor("medium", o.src); b.trainArmor("shield", o.src); b.trainWeapon("martial", "Martial weapons", o.src); hooks(b).ability.push(i => (i === "unarmed" ? null : prop(i, "2H") ? {use: "cha", src: o.src, when: "as your pact weapon"} : {use: "cha", src: o.src, when: "with the weapon you touched after your Long Rest"})); },
	}),
	sub("warlock|xphb", "undead|rhw", 10, "necrotic husk", ["Your Hit Points then change to twice your Warlock level, and you gain 1 Exhaustion level."], {finish: (b, o) => b.show(o, {label: "Hit Points", num: sum([levelPart(b, o, 2)])})}),

	// ------------------------------------------------------------------ Wizard
	...([["abjuration", "phb", 2, "The ward has a hit point maximum equal to twice your wizard level + your Intelligence modifier."], ["abjurer", "xphb", 3, "The ward has a Hit Point maximum equal to twice your Wizard level plus your Intelligence modifier."]] as const).map(([n, s, l, q]) => sub(`wizard|${s}`, `${n}|${s}`, l, "arcane ward", [q], {uses: (_b, o) => [{name: "Create the ward", max: num(1, "Uses", o.src), back: LONG}], finish: (b, o) => b.show(o, {label: "Ward Hit Points", num: sum([levelPart(b, o, 2), b.modPart("int")])})})),
	sub("wizard|xphb", "abjurer|xphb", 10, "spell breaker", ["you can add your Proficiency Bonus to its ability check."], {finish: (b, o) => b.show(o, plus("Added to the ability check of Dispel Magic", pbPart(b)))}),
	sub("wizard|xphb", "abjurer|xphb", 14, "spell resistance", ["You have Advantage on saving throws against spells, and you have Resistance to the damage of spells."], {gain: (b, o) => { b.note("saves", "Advantage against spells", o.src); b.addResist("All damage from spells", o.src); }}),
	sub("wizard|phb", "abjuration|phb", 14, "spell resistance", ["you have advantage on saving throws against spells.", "you have resistance against the damage of spells."], {gain: (b, o) => { b.note("saves", "Advantage against spells", o.src); b.addResist("All damage from spells", o.src); }}),
	sub("wizard|phb", "bladesinging|tce", 2, "bladesong", ["You gain a bonus to your AC equal to your Intelligence modifier (minimum of +1)."], {gain: bladesong, uses: b => [{max: b.pbNum(), back: LONG}]}),
	sub("wizard|xphb", "bladesinger|frhof", 3, "bladesong", ["You gain a bonus to your AC equal to your Intelligence modifier (minimum of +1), and your Speed increases by 10 feet.", "you can use your Intelligence modifier for the attack and damage rolls instead of using Strength or Dexterity."], {
		gain: (b, o) => { bladesong(b, o); hooks(b).ability.push(i => (i === "unarmed" ? null : {use: "int", src: o.src, when: "during Bladesong"})); }, uses: b => [{max: least1(b, "int"), back: LONG}],
	}),
	sub("wizard|phb", "bladesinging|tce", 2, "training in war and song (bladesinging)", ["you gain proficiency with light armor, and you gain proficiency with one type of one-handed melee weapon of your choice."], {
		gain: (b, o) => { b.trainArmor("light", o.src); b.weaponField([{choose: {from: b.db.all("item").filter(i => i._isBase && i.weapon && isMelee(i) && !prop(i, "2H") && i.source === b.coreSource.toUpperCase()).map(i => i._uid), count: 1}}], o); },
	}),
	sub("wizard|xphb", "bladesinger|frhof", 3, "training in war and song", ["You gain proficiency with all Melee Martial weapons that don't have the Two-Handed or Heavy property."], {
		gain: (b, o) => { for (const i of b.db.all("item")) if (i._isBase && i.weapon && i.weaponCategory === "martial" && isMelee(i) && !prop(i, "2H") && !prop(i, "H")) b.weaponsQuiet.add(i._uid); b.trainWeapon("bladesinger", "Martial melee weapons that aren't Two-Handed or Heavy", o.src); },
	}),
	sub("wizard|xphb", "enchanter|au", 3, "enchanting conversationalist", ["You gain proficiency in one of the following skills of your choice: Deception, Intimidation, or Persuasion.", "you gain a bonus to the check equal to your Intelligence modifier (minimum of +1)."], {
		gain: (b, o) => { b.askProf(`${o.id}:skill`, "skill", ["deception", "intimidation", "persuasion"], 1, o); const mine = () => b.char.picks[`${o.id}:skill`] ?? []; b.skillBonus.push({on: s => mine().includes(s), part: () => ({label: "Intelligence modifier (at least +1)", value: Math.max(1, b.mod("int")), src: o.src})}); },
	}),
	sub("wizard|phb", "war|xge", 10, "durable magic", ["you have a +2 bonus to AC and all saving throws."], {gain: (b, o) => { b.acSometimes.push({label: "while concentrating", part: () => ({label: "Durable Magic", value: 2, src: o.src})}); b.note("saves", "+2 while concentrating on a spell", o.src); }}),
	sub("wizard|phb", "war|xge", 6, "power surge", ["You can store a maximum number of power surges equal to your Intelligence modifier (minimum of one).", "The extra damage equals half your wizard level."], {finish: (b, o) => { b.show(o, {label: "Most surges", num: least1(b, "int")}); b.show(o, {label: "Extra damage", num: num(Math.floor(level(b, o) / 2), "Half your Wizard level")}); }}),
];
export {adv};
