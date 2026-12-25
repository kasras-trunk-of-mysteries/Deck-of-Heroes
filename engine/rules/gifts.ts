// Blessings, charms, dark gifts and secrets a Dungeon Master hands out, where their text changes the hero for good or for as long as they last.
import {num, sum, type Ability} from "../model.ts";
import {SKILLS, type Build, type Owner, type Rule} from "../derive/build.ts";
import type {Ent} from "../loader/copy.ts";
import {matches} from "../derive/spellfilter.ts";
import {adv, hooks, plus} from "./kit.ts";

type Extra = Omit<Rule, "kind" | "uid" | "quotes">;
const gift = (uid: string, quotes: string[], r: Extra): Rule => ({kind: "reward", uid, quotes, ...r});
const secret = (uid: string, quotes: string[], r: Extra): Rule => ({kind: "charoption", uid, quotes, ...r});

/** Raises a score that may go past 20, which only these gifts allow. */
const past = (uid: string, a: Ability, by: number, quote: string): Rule => gift(uid, [quote], {gain: (b, o) => b.raise(a, by, 22, o.src)});
const becomes = (uid: string, a: Ability, to: number, quote: string): Rule => gift(uid, [quote], {gain: (b, o) => b.raise(a, 30, to, o.src)});
const NAME: Record<string, Ability> = {Strength: "str", Dexterity: "dex", Constitution: "con", Intelligence: "int", Wisdom: "wis", Charisma: "cha"};
/** Theros: the last piety reward of each god. */
const champion = (god: string, one: string, two: string): Rule => gift(`champion of ${god}|mot`, [`You can increase your ${one} or ${two} score by 2 and also increase your maximum for that score by 2.`], {
	gain: (b, o) => b.abilityField([{choose: {from: [NAME[one], NAME[two]], amount: 2}, max: 22}], o),
});
const expert = (b: Build, o: Owner, skills: string[]) => { for (const s of skills) { b.trainSkill(s, o.src); b.defer(1, () => b.expertSkill(s, o.src)); } };
/** Azeroth: what a loyal companion grants. The Dungeon Master only gives the blessing while the companion is that loyal. */
const pal = (kind: string, quote: string, gain: (b: Build, o: Owner) => void): Rule => gift(`blessing of the ${kind} companion|wow`, [quote], {gain});
/** A spell the data's own field leaves out, usable a number of times until the gift is gone. */
const casts = (uid: string, spell: string, quotes: string[], times: number, more?: Extra): Rule => gift(uid, quotes, {...more, gain: (b, o) => { b.spellField([{innate: {_: {limited: {[times]: [spell]}}}}], o); more?.gain?.(b, o); }});
/** Theros: a god's devotee casts one spell as often as an ability modifier says. */
const devotee = (god: string, spell: string, a: Ability, quotes: string[]): Rule => gift(`${god}'s devotee|mot`, quotes, {gain: (b, o) => { b.spellField([{ability: a, innate: {_: {daily: {[a]: [spell]}}}}], o); }});
/** A cantrip or spell whose ability is chosen when the gift is received. */
const ANY = {choose: ["int", "wis", "cha"]};

/** Asks for one of the hero's own spells, once they are all known. */
const oneSpell = (b: Build, o: Owner, ask: string, ok: (s: Ent) => boolean, use: (uid: string) => void): void => b.defer(47, () => {
	const list = [...new Map(b.spells.map(s => s.ent).filter(ok).map(s => [s._uid, s])).values()];
	if (list.length) for (const uid of b.pick({id: `${o.id}:spell`, kind: "spell", title: `${o.src.label}: spell`, ask, count: 1, options: b.spellOptions(list, () => undefined), owner: o, step: "spells"})) use(uid);
});

export const GIFTS: Rule[] = [
	gift("boon of quick casting|dmg", ["Choose one of your spells of 1st through 3rd level that has a casting time of 1 action.", "That spell's casting time is now 1 bonus action for you."], {
		gain: (b, o) => oneSpell(b, o, "Choose the spell you can now cast as a bonus action.", s => s.level >= 1 && s.level <= 3 && s.time?.[0]?.unit === "action", uid => b.note("spells", `${b.db.need("spell", uid).name} takes a bonus action to cast`, o.src)),
	}),
	gift("boon of spell mastery|dmg", ["Choose one 1st-level sorcerer, warlock, or wizard spell that you can cast.", "You can now cast that spell at its lowest level without expending a spell slot."], {
		gain: (b, o) => oneSpell(b, o, "Choose the spell you can now cast without a spell slot.", s => s.level === 1 && matches(s, {classes: ["sorcerer", "warlock", "wizard"]}, b.edition), uid => b.onFinish(() => { for (const s of b.spells) if (s.uid === uid && s.how !== "book") s.use = "At will, at level 1"; })),
	}),
	past("blessing of health|dmg", "con", 2, "Your Constitution score increases by 2, up to a maximum of 22."),
	past("blessing of health|xdmg", "con", 2, "Your Constitution score increases by 2, up to a maximum of 22."),
	past("blessing of understanding|dmg", "wis", 2, "Your Wisdom score increases by 2, up to a maximum of 22."),
	past("blessing of understanding|xdmg", "wis", 2, "Your Wisdom score increases by 2, up to a maximum of 22."),
	past("blessing of bloody might|bmt", "str", 2, "Your Strength score increases by 2, to a maximum of 22."),
	past("blessing of lonely genius|bmt", "int", 2, "Your Intelligence score increases by 2, to a maximum of 22."),
	past("dark gift of zantras, the kingmaker|cos", "cha", 4, "This dark gift increases the beneficiary's Charisma by 4, up to a maximum of 22."),
	becomes("i'jin|toa", "dex", 23, "The host's Dexterity score becomes 23, unless it is already higher."),
	becomes("kubazan|toa", "str", 23, "The host's Strength score becomes 23, unless it is already higher."),
	becomes("unkh|toa", "con", 23, "The host's Constitution score becomes 23, unless it is already higher."),
	becomes("vlagomir's spark|idrotf", "str", 23, "For every 3 additional feet of height you gain, your Strength increases by 1, to a maximum of 23."),
	// The belt's own text sets the score, and the gift grants the belt's benefit
	gift("dark gift of great taar haak, the five-headed destroyer|cos", ["This dark gift grants its beneficiary the benefit of a belt of fire giant strength."], {
		gain: (b, o) => b.raise("str", 30, b.db.need("item", "belt of fire giant strength|dmg").ability.static.str, o.src),
	}),
	champion("affliction", "Dexterity", "Wisdom"), champion("the hunt", "Dexterity", "Wisdom"), champion("deception", "Dexterity", "Charisma"), champion("destiny", "Strength", "Wisdom"), champion("the sun", "Strength", "Wisdom"),
	champion("harvests", "Constitution", "Wisdom"), champion("the dead", "Constitution", "Wisdom"), champion("horizons", "Constitution", "Intelligence"), champion("slaughter", "Strength", "Constitution"),
	champion("storms", "Intelligence", "Wisdom"), champion("the passage", "Intelligence", "Wisdom"), champion("the forge", "Strength", "Intelligence"), champion("the polis", "Intelligence", "Charisma"),
	champion("the sea", "Dexterity", "Intelligence"), champion("victory", "Strength", "Charisma"),

	// ------------------------------------------------------------------ Dungeon Master's Guide
	gift("boon of fortitude|dmg", ["Your hit point maximum increases by 40."], {gain: (b, o) => { b.hp.push({label: o.src.label, value: 40, src: o.src}); }}),
	gift("dark gift of yog the invincible|cos", ["This dark gift increases the beneficiary's hit point maximum by 30."], {gain: (b, o) => { b.hp.push({label: o.src.label, value: 30, src: o.src}); }}),
	gift("blessing of protection|dmg", ["You gain a +1 bonus to AC and saving throws."], {gain: (b, o) => { b.acBonus.push({value: 1, src: o.src, when: () => true}); b.saveBonus.push({on: "all", part: () => ({label: o.src.label, value: 1, src: o.src})}); }}),
	gift("blessing of protection|xdmg", ["You gain a +1 bonus to AC and saving throws."], {gain: (b, o) => { b.acBonus.push({value: 1, src: o.src, when: () => true}); b.saveBonus.push({on: "all", part: () => ({label: o.src.label, value: 1, src: o.src})}); }}),
	gift("blessing of weapon enhancement|dmg", ["One nonmagical weapon in your possession becomes a +1 weapon whenever you wield it."], {gain: (b, o) => b.byHand(o, "One nonmagical weapon of yours counts as a +1 weapon while you wield it. Tap that weapon's numbers and add 1 to its attack and its damage.")}),
	gift("blessing of weapon enhancement|xdmg", ["One nonmagical weapon in your possession becomes a +1 Weapon while you wield it."], {gain: (b, o) => b.byHand(o, "One nonmagical weapon of yours counts as a +1 weapon while you wield it. Tap that weapon's numbers and add 1 to its attack and its damage.")}),
	gift("boon of perfect health|dmg", ["You are immune to all diseases and poisons, and you have advantage on Constitution saving throws."], {gain: (b, o) => {
		b.addDefense("immune", "Poison", o.src); b.addDefense("condition", "Poisoned", o.src); b.addDefense("condition", "Disease", o.src); adv(b, o, ["save:con"]);
	}}),
	gift("boon of resilience|dmg", ["You have resistance to bludgeoning, piercing, and slashing damage from nonmagical weapons."], {gain: (b, o) => { for (const t of ["Bludgeoning", "Piercing", "Slashing"]) b.addResist(t, o.src, "from nonmagical weapons"); }}),
	gift("boon of skill proficiency|dmg", ["You gain proficiency in all skills."], {gain: (b, o) => { for (const s of Object.keys(SKILLS)) b.trainSkill(s, o.src); }}),
	gift("boon of undetectability|dmg", ["You gain a +10 bonus to Dexterity (Stealth) checks"], {gain: (b, o) => { b.skillBonus.push({on: s => s === "stealth", part: () => ({label: o.src.label, value: 10, src: o.src})}); }}),
	gift("boon of high magic|dmg", ["You gain one 9th-level spell slot, provided that you already have one."], {gain: (b, o) => { b.slotMore.push({level: 9, value: 1, src: o.src}); }}),
	gift("boon of planar travel|dmg", ["You can now use an action to cast the plane shift spell (no spell slot or components required), targeting yourself only, and travel to the chosen plane, or from that plane back to the Material Plane.", "Once you use this boon, you can't use it again until you finish a short rest."], {gain: (b, o) => { b.spellField([{innate: {_: {rest: {1: ["plane shift"]}}}}], o); }}),
	gift("boon of the unfettered|dmg", ["You have advantage on ability checks made to resist being grappled."], {gain: (b, o) => b.note("checks", "Advantage to resist being grappled", o.src)}),

	// ------------------------------------------------------------------ Curse of Strahd
	gift("dark gift of tarakamedes, the grave wyrm|cos", ["The beneficiary of this dark gift grows skeletal wings and gains a flying speed of 50 feet."], {gain: (b, o) => b.moveFixed("Fly", 50, o.src)}),
	gift("dark gift of yrrga, the eye of shadows|cos", ["This dark gift grants its beneficiary the benefits of truesight out to a range of 60 feet."], {gain: (b, o) => b.addSense("Truesight", 60, o.src)}),
	gift("dark gift of seriach, the hell hound whisperer|cos", ["The beneficiary gains the ability to speak and understand Infernal, if he or she doesn't already know the language."], {gain: (b, o) => b.addLanguage("Infernal", o.src)}),
	// The ring and the spell are named here, and their own texts say what they do
	casts("dark gift of delban, the star of ice and hate|cos", "cone of cold", ["This dark gift allows its beneficiary to cast the cone of cold spell as an action.", "After it has been used seven times, the dark gift vanishes.", "Until it vanishes, the beneficiary also gains the benefits of a ring of warmth."], 7, {gain: (b, o) => { for (const t of b.db.need("item", "ring of warmth|dmg").resist) b.addResist(t[0].toUpperCase() + t.slice(1), o.src); }}),
	gift("dark gift of savnok the inscrutable|cos", ["This dark gift takes the form of a mind blank spell cast on the beneficiary."], {gain: (b, o) => { b.addDefense("immune", "Psychic", o.src); b.addDefense("condition", "Charmed", o.src); }}),

	casts("dark gift of fekre, queen of poxes|cos", "contagion", ["This dark gift allows its beneficiary to cast the contagion spell as an action.", "After it has been used three times, the dark gift vanishes."], 3),
	casts("dark gift of khirad, the star of secrets|cos", "scrying", ["This gift allows its beneficiary to cast the scrying spell as an action.", "After it has been used three times, the dark gift vanishes."], 3),
	casts("dark gift of norganas, the finger of oblivion|cos", "finger of death", ["This dark gift allows its beneficiary to cast the finger of death spell as an action.", "After it has been used three times, the dark gift vanishes."], 3),
	casts("dark gift of shami-amourae, the lady of delights|cos", "suggestion", ["This dark gift allows its beneficiary to cast the suggestion spell as an action", "After it has been used three times, the dark gift vanishes."], 3),
	casts("dark gift of sykane, the soul hungerer|cos", "raise dead", ["This dark gift allows its beneficiary to cast the raise dead spell as an action.", "After it has been used three times, the dark gift vanishes."], 3),
	casts("dark gift of zrin-hala, the howling storm|cos", "lightning bolt", ["This dark gift allows its beneficiary to cast the lightning bolt spell as an action.", "After it has been used three times, the dark gift vanishes."], 3),

	// ------------------------------------------------------------------ Charms
	gift("charm of khyber|efa", ["While you have this Charm, you have Darkvision with a range of 120 feet."], {gain: (b, o) => b.addSense("Darkvision", 120, o.src)}),
	gift("charm of many tongues|bgdia", ["You can speak and understand all languages, you gain proficiency in the Deception and Persuasion skills, and you can add double your normal proficiency bonus when using those skills."], {
		gain: (b, o) => { b.addLanguage("All languages (spoken)", o.src); expert(b, o, ["deception", "persuasion"]); },
	}),
	gift("charm of the crystal heart|toa", ["This charm grants you immunity to piercing and slashing damage from nonmagical attacks, but you gain vulnerability to bludgeoning damage."], {gain: (b, o) => {
		for (const t of ["Piercing", "Slashing"]) b.addDefense("immune", t, o.src, "from nonmagical attacks");
		b.addDefense("vulnerable", "Bludgeoning", o.src);
	}}),
	gift("dragon queen's will|dsotdq", ["This charm grants you a +4 bonus on Wisdom saving throws.", "Once used three times, the charm vanishes.", "You also permanently gain the ability to speak Draconic if you couldn't already."], {
		gain: (b, o) => { b.addLanguage("Draconic", o.src); b.note("save:wis", "+4, three times in all", o.src); }, uses: (_b, o) => [{max: num(3, "Then the charm vanishes", o.src), back: "never"}],
	}),
	gift("eyes of the impossible|tofw", ["This charm grants you advantage on Charisma (Persuasion) checks made to interact with evil creatures."], {gain: (b, o) => b.note("skill:persuasion", "Advantage with evil creatures", o.src)}),
	gift("habbakuk's blessing|dsotdq", ["This charm grants you advantage on Wisdom (Survival) checks made to notice the Wash's waters filling chasms."], {gain: (b, o) => b.note("skill:survival", "Advantage to notice the Wash's waters filling chasms", o.src)}),
	gift("psionic reach|ftd", ["In addition, you learn the telekinesis spell.", "Once you cast this spell in this way, you can't do so again until you finish a long rest.", "The spellcasting ability is Intelligence, Wisdom, or Charisma when you cast the spell with this gift (choose when you gain the gift)."], {
		gain: (b, o) => { b.spellField([{ability: ANY, prepared: {_: {daily: {1: ["telekinesis"]}}}}], o); },
	}),
	gift("draconic rebirth|ftd", ["You replace the racial traits of your original race with the traits of a chromatic, gem, or metallic dragonborn (detailed in this book).", "You can keep any skill proficiencies you gained from your previous race, or you gain proficiency in two skills of your choice."], {
		gain: (b, o) => { if (!/^dragonborn \((?:chromatic|gem|metallic)/.test(b.species?._uid ?? "")) b.byHand(o, "Change your species to a chromatic, gem or metallic dragonborn, of the family of the dragon that gave you this gift."); },
	}),

	// ------------------------------------------------------------------ Tomb of Annihilation: a god's spirit living in the hero
	gift("nangnang|toa", ["It gains a climbing speed equal to its walking speed."], {gain: (b, o) => b.moveAs("Climb", 1, o.src)}),
	gift("obo'laka|toa", ["The host can attune to one additional magic item."], {gain: (b, o) => { b.attuneMax = sum([...b.attuneMax.parts, {label: o.src.label, value: 1, src: o.src}]); }}),
	gift("papazotl|toa", ["The host can't be surprised, gains advantage on all Wisdom checks, and never takes damage from falling."], {gain: (b, o) => { b.note("checks", "Advantage on Wisdom checks", o.src); b.note("initiative", "You can't be surprised", o.src); }}),
	gift("shagambi|toa", ["The host can make one extra attack when taking the Attack action on its turn."], {gain: (b, o) => b.onFinish(() => { b.attackCount = sum([...b.attackCount.parts, {label: o.src.label, value: 1, src: o.src}]); })}),

	// ------------------------------------------------------------------ Critical Role: fragments, each with a benefit and a drawback
	gift("fragment of pity|crcotn", ["You have disadvantage on death saving throws."], {gain: (b, o) => b.note("death", "Disadvantage on Death Saving Throws", o.src)}),
	gift("fragment of deception|crcotn", ["You have disadvantage on Wisdom checks."], {gain: (b, o) => b.note("checks", "Disadvantage on Wisdom checks", o.src)}),
	gift("fragment of loathing|crcotn", ["You have disadvantage on Charisma checks."], {gain: (b, o) => b.note("checks", "Disadvantage on Charisma checks", o.src)}),
	gift("final breath|vrgr", ["The character has disadvantage on attack rolls brought on by brief, sporadic bouts of confusion."], {gain: (b, o) => b.note("attack", "Disadvantage on attack rolls until the curse is lifted", o.src)}),
	gift("fragment of attachment|crcotn", ["You can't be frightened while within 10 feet of an ally.", "You have disadvantage on Wisdom and Charisma saving throws while you aren't within 10 feet of an ally."], {gain: (b, o) => { b.addDefense("condition", "Frightened", o.src, "within 10 feet of an ally"); for (const a of ["wis", "cha"]) b.note(`save:${a}`, "Disadvantage while no ally is within 10 feet", o.src); }}),

	// ------------------------------------------------------------------ Mythic Odysseys of Theros
	devotee("erebos", "bane", "wis", ["You can call on Erebos's favor to cast bane with this trait, requiring no material components, a number of times equal to your Wisdom modifier (minimum of once).", "Wisdom is your spellcasting ability for this spell."]),
	devotee("heliod", "bless", "wis", ["You can call on Heliod's favor and cast bless with this trait, requiring no material components.", "You can cast the spell in this way a number of times equal to your Wisdom modifier (minimum of once).", "Wisdom is your spellcasting ability for this spell."]),
	devotee("mogis", "wrathful smite", "con", ["You can call on Mogis's favor and cast wrathful smite with this trait.", "You can cast the spell in this way a number of times equal to your Constitution modifier (minimum of once).", "Constitution is your spellcasting ability for this spell."]),
	devotee("phenax", "disguise self", "cha", ["You can call on Phenax's blessing and cast disguise self with this trait.", "You can cast the spell in this way a number of times equal to your Charisma modifier (minimum of once).", "Charisma is your spellcasting ability for this spell."]),
	gift("heliod's disciple|mot", ["you have advantage on saving throws against being blinded, and you have resistance to fire damage."], {gain: (b, o) => { b.note("saves", "Advantage against being blinded", o.src); b.addResist("Fire", o.src); }}),
	gift("pharika's votary|mot", ["You have advantage on saving throws against being poisoned, and you are immune to disease."], {gain: (b, o) => { b.note("saves", "Advantage against being poisoned", o.src); b.addDefense("condition", "Disease", o.src); }}),
	gift("mogis's disciple|mot", ["You have advantage on saving throws against being charmed or frightened."], {gain: (b, o) => b.note("saves", "Advantage against being charmed or frightened", o.src)}),
	gift("thassa's disciple|mot", ["you have advantage on saving throws against being charmed or restrained."], {gain: (b, o) => b.note("saves", "Advantage against being charmed or restrained", o.src)}),
	gift("keranos's disciple|mot", ["granting you advantage on initiative rolls."], {gain: (b, o) => b.note("initiative", "Advantage", o.src)}),
	gift("klothys's disciple|mot", ["You can't be surprised, provided you aren't incapacitated."], {gain: (b, o) => b.note("initiative", "You can't be surprised", o.src)}),
	gift("ephara's votary|mot", ["You gain advantage on Charisma (Persuasion) checks while you are within a city."], {gain: (b, o) => b.note("skill:persuasion", "Advantage while within a city", o.src)}),
	gift("kruphix's disciple|mot", ["While your spectral hand is within 5 feet of you, you gain a +2 bonus to your AC against ranged attacks."], {gain: (b, o) => { b.acSometimes.push({label: "against ranged attacks, with your mage hand beside you", part: () => ({label: o.src.label, value: 2, src: o.src})}); }}),
	gift("karametra's devotee|mot", ["spectral plants cover you, providing you with a +1 bonus to AC for 1 minute."], {gain: (b, o) => { b.acSometimes.push({label: "with Karametra's protection", part: () => ({label: o.src.label, value: 1, src: o.src})}); }}),

	// ------------------------------------------------------------------ Heroes of Azeroth
	gift("blessing of argent fortitude|wow", ["This Blessing gives you Immunity to the Poisoned condition and Poison damage."], {gain: (b, o) => { b.addDefense("immune", "Poison", o.src); b.addDefense("condition", "Poisoned", o.src); }}),
	gift("blessing of argent will|wow", ["This Blessing gives you Advantage on saving throws to avoid or end the Charmed condition caused by a Fiend or Undead."], {gain: (b, o) => b.note("saves", "Advantage to avoid or end the Charmed condition caused by a Fiend or Undead", o.src)}),
	gift("wildguard blessing|wow", ["This Blessing gives you Advantage on saving throws against spells."], {gain: (b, o) => b.note("saves", "Advantage against spells", o.src)}),
	gift("sight of the earth-warder|wow", ["This Blessing gives you Advantage on Initiative rolls and Wisdom (Perception) checks."], {gain: (b, o) => adv(b, o, ["initiative", "skill:perception"])}),
	gift("strike of the earth-warder|wow", ["giving you a +1 bonus to attack rolls and damage rolls made with them and increasing the saving throw DC of your Grapple and Shove options by 1."], {gain: (b, o) => { hooks(b).fists.push({label: o.src.label, value: 1, src: o.src}); }}),
	pal("aquatic", "which gives you a Swim Speed equal to your Speed.", (b, o) => b.moveAs("Swim", 1, o.src)),
	pal("beast", "which gives you proficiency and Expertise in Animal Handling and Survival.", (b, o) => expert(b, o, ["animal handling", "survival"])),
	pal("dragonkin", "which gives you Advantage on saving throws to avoid or end the Frightened condition.", (b, o) => b.note("saves", "Advantage to avoid or end the Frightened condition", o.src)),
	pal("elemental", "which gives you Advantage on saving throws to avoid or end the Exhaustion condition.", (b, o) => b.note("saves", "Advantage to avoid or end the Exhaustion condition", o.src)),
	pal("flying", "which increases your Speed by 5 feet.", (b, o) => b.moreSpeed(5, o.src)),
	pal("humanoid", "which gives you proficiency and Expertise in the Persuasion skill.", (b, o) => expert(b, o, ["persuasion"])),
	pal("magic", "which gives you proficiency and Expertise in the Arcana skill.", (b, o) => expert(b, o, ["arcana"])),
	pal("undead", "which gives you Advantage on Death Saving Throws.", (b, o) => b.note("death", "Advantage on Death Saving Throws", o.src)),
	gift("blessing of dumathoin|pabtso", ["You gain darkvision.", "If you already had darkvision, you can see in color in the dark."], {
		// The text names no range, so none is made up
		gain: (b, o) => { if (!b.senses.has("Darkvision")) b.byHand(o, "You gain darkvision. The book gives no range: ask your Dungeon Master how far you see."); },
	}),

	gift("yuan-ti pureblood transformation|toa", ["You can see in dim light within 60 feet of you as if it were bright light, and in darkness as if it were dim light.", "You can cast animal friendship an unlimited number of times with this trait, but you can target only snakes with it.", "Starting at 3rd level, you can also cast suggestion with this trait.", "Once you cast it, you can't do so again until you finish a long rest.", "You know the poison spray cantrip.", "Charisma is your spellcasting ability for these spells."], {
		// The data's field gives both spells once a day and at any level, which isn't what the text says
		replaces: ["additionalSpells"],
		gain: (b, o) => { b.addSense("Darkvision", 60, o.src); b.spellField([{ability: "cha", known: {_: ["poison spray#c"]}, innate: {_: {will: ["animal friendship"]}, 3: {daily: {1: ["suggestion"]}}}}], o); },
	}),

	// ------------------------------------------------------------------ Supernatural gifts, dark gifts and secrets
	gift("frightful presence|ftd", ["Once you use this ability a number of times equal to your proficiency bonus, you can't use it again until you finish a long rest."], {uses: (b, o) => [{max: num(b.pb, "Proficiency Bonus", o.src), back: "Long Rest"}]}),
	gift("blessing of the solipsistic mind|pabtso", ["You regain the ability to focus your inner mind when you finish a long rest."], {uses: (b, o) => [{max: num(1, "Uses", o.src), back: "Long Rest"}]}),
	secret("anvilwrought|mot", ["You are immune to disease."], {gain: (b, o) => b.addDefense("condition", "Disease", o.src)}),
	secret("midwinter child|idrotf", ["I have resistance to cold damage."], {gain: (b, o) => b.addResist("Cold", o.src)}),
	secret("littlest yeti|idrotf", ["I speak Yeti and have advantage on Charisma checks made to influence yeti or improve their attitudes."], {gain: (b, o) => { b.addLanguage("Yeti", o.src); b.note("checks", "Advantage on Charisma checks to influence yeti", o.src); }}),
	secret("doppelganger|idrotf", ["I have none of the traits of the race I'm imitating, but I retain my class features, background, and alignment.", "I have darkvision out to a range of 60 feet.", "I can innately cast detect thoughts, requiring no components.", "My spellcasting ability is Intelligence.", "The spell's Wisdom save DC is 8 + my proficiency bonus + my Intelligence modifier."], {
		gain: (b, o) => { b.addSense("Darkvision", 60, o.src); b.spellField([{ability: "int", innate: {_: ["detect thoughts"]}}], o); b.byHand(o, "You have none of the traits of the species you are imitating. Leave out what your species gives you."); },
		finish: (b, o) => b.show(o, {label: "Detect Thoughts save DC", num: b.dc("int")}),
	}),
	secret("gathered whispers|vrgr", ["You learn the message cantrip if you don't already know it, and require no components to cast it.", "Your spellcasting ability for this spell is Intelligence, Wisdom, or Charisma (your choice when you gain this Dark Gift)."], {gain: (b, o) => { b.spellField([{ability: ANY, known: {_: ["message#c"]}}], o); }}),
	secret("living shadow|vrgr", ["You learn the mage hand cantrip if you don't already know it, and require no components to cast it.", "Your spellcasting ability for this spell is Intelligence, Wisdom, or Charisma (your choice when you gain this Dark Gift)."], {gain: (b, o) => { b.spellField([{ability: ANY, known: {_: ["mage hand#c"]}}], o); }}),
	secret("mist walker|vrgr", ["You can cast the misty step spell, requiring no spell slot, and you must finish a long rest before you can cast it this way again.", "Your spellcasting ability for this spell is Intelligence, Wisdom, or Charisma (your choice when you gain this Dark Gift).", "If you have spell slots of 2nd level or higher, you can cast this spell with them."], {gain: (b, o) => { b.spellField([{ability: ANY, prepared: {_: {daily: {1: ["misty step"]}}}}], o); }}),
	secret("second skin|vrgr", ["Casting alter self in this way requires no spell slot, and you must finish a long rest before you can cast it this way again.", "Your spellcasting ability for this spell is Intelligence, Wisdom, or Charisma (your choice when you gain this Dark Gift).", "If you have spell slots of 2nd level or higher, you can cast this spell with them."], {gain: (b, o) => { b.spellField([{ability: ANY, prepared: {_: {daily: {1: ["alter self"]}}}}], o); }}),
	secret("echoing soul|vrgr", ["You can speak, read, and write one additional language of your choice."], {gain: (b, o) => b.askLanguage(`${o.id}:language`, ["standard", "rare", "exotic"], 1, o)}),
	secret("symbiotic being|vrgr", ["Choose one of the following skills: Arcana, Deception, History, Intimidation, Insight, Investigation, Nature, Religion, Perception, or Persuasion.", "You gain proficiency in that skill if you don't already have it, representing the symbiote's counsel and guidance."], {
		gain: (b, o) => b.askProf(`${o.id}:skill`, "skill", ["arcana", "deception", "history", "intimidation", "insight", "investigation", "nature", "religion", "perception", "persuasion"], 1, o),
	}),
	secret("spirit medium|vrgr", ["You have advantage on any Arcana or Religion check you make to remember or research information about spirits and the afterlife.", "Add your proficiency bonus to any ability check you make using this type of divining tool."], {
		gain: (b, o) => { for (const s of ["arcana", "religion"]) b.note(`skill:${s}`, "Advantage about spirits and the afterlife", o.src); b.trainTool("divining tool", o.src); },
	}),
	secret("pious|mot", ["You have advantage on any Intelligence (Religion) check pertaining to your chosen god.", "You begin with a piety score of 3 with your chosen god."], {
		gain: (b, o) => b.note("skill:religion", "Advantage about your chosen god", o.src), finish: (b, o) => b.show(o, {label: "Piety at the start", num: num(3, "Starting Piety", o.src)}),
	}),
	secret("watchers|vrgr", ["You have disadvantage on Charisma (Deception), Charisma (Performance), and Charisma (Persuasion) checks made against creatures that can see the watchers, and you have disadvantage on saving throws made against the scrying spell."], {
		gain: (b, o) => { for (const s of ["deception", "performance", "persuasion"]) b.note(`skill:${s}`, "Disadvantage against creatures that can see the watchers", o.src); b.note("saves", "Disadvantage against the Scrying spell", o.src); },
	}),
	secret("iconoclast|mot", ["You can cast protection from evil and good with this trait, targeting only yourself and requiring no material components.", "Wisdom is your spellcasting ability for this trait.", "Wisdom is your spellcasting ability for any spell that you cast through these traits.", "You instead gain the following traits at the character level listed in each one.", "You can cast dispel magic with this trait.", "You can cast dispel evil and good with this trait, requiring no material components.", "You can cast antimagic field with this trait, requiring no material components."], {
		gain: (b, o) => { b.spellField([{ability: "wis", innate: {_: {daily: {1: ["protection from evil and good"]}}, 5: {daily: {1: ["dispel magic"]}}, 11: {daily: {1: ["dispel evil and good"]}}, 17: {daily: {1: ["antimagic field"]}}}}], o); },
	}),
	secret("oracle|mot", ["You can speak, read, and write Celestial, the language of the gods.", "you gain the following traits when you reach the specified piety score.", "Wisdom is your spellcasting ability for any spell that you cast through these traits.", "You can cast augury as a ritual with this trait.", "You can cast divination as a ritual with this trait.", "You can cast commune as a ritual with this trait.", "You also can't be surprised, provided you aren't incapacitated.", "You can increase your Intelligence or Wisdom score by 2, as well as increasing your maximum for the chosen score by 2."], {
		gain: (b, o) => {
			b.addLanguage("Celestial", o.src);
			const got = b.pick({id: `${o.id}:piety`, kind: "option", title: "Oracle: your piety score", ask: "Your oracle traits depend on your piety score, which your Dungeon Master keeps. Leave it unmarked while it is below 3.", count: 1, optional: true, owner: o,
				options: ["3", "10", "25", "50"].map(n => ({id: n, label: `Piety ${n} or more`}))});
			const has = Number(got[0] ?? 0);
			const spells = [[3, "augury"], [10, "divination"], [25, "commune"]].filter(x => has >= Number(x[0])).map(x => String(x[1]));
			if (spells.length) b.spellField([{ability: "wis", innate: {_: {daily: {"1e": spells}}}}], o);
			if (has >= 25) b.note("initiative", "You can't be surprised", o.src);
			if (has >= 50) b.abilityField([{choose: {from: ["int", "wis"], amount: 2}, max: 22}], o);
		},
	}),
	secret("touch of death|vrgr", ["This damage increases by 1d10 when you reach 5th level (2d10), 11th level (3d10), and 17th level (4d10)."], {
		finish: (b, o) => b.show(o, {label: "Extra Necrotic damage", num: num(b.level >= 17 ? 4 : b.level >= 11 ? 3 : b.level >= 5 ? 2 : 1, `Character level ${b.level}`), unit: "d10"}),
	}),
	secret("unscarred|mot", ["Add your Constitution modifier to the number rolled, and reduce the damage by that total."], {finish: (b, o) => b.show(o, plus("Added to the d12", b.modPart("con")))}),
];
