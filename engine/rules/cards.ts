// Cards of the magic decks that change a hero for good. The Dungeon Master hands them out once they are drawn (`chapters/cards.ts`).
import {ABILITIES, ABILITY_NAME, num, type Ability} from "../model.ts";
import {SKILLS, type Build, type Owner, type Rule} from "../derive/build.ts";
import {parseSpellFilter} from "../derive/spellfilter.ts";
import {askOne} from "./kit.ts";

type Extra = Omit<Rule, "kind" | "uid" | "quotes">;
const DMG = "deck of many things|dmg", XDMG = "deck of many things|xdmg", MORE = "deck of many more things|bmt", SEVERAL = "deck of several things|llk", WONDER = "deck of wonder|bmt";
const card = (name: string, deck: string, quotes: string[], r: Extra): Rule => ({kind: "reward", uid: `${name}, ${deck}`, quotes, ...r});
const ANY = {choose: ["int", "wis", "cha"]};

const which = (b: Build, o: Owner, id: string, ask: string, from: readonly Ability[] = ABILITIES): Ability | undefined =>
	b.pick({id: `${o.id}:${id}`, kind: "ability", title: `${o.src.label}: ability`, ask, count: 1, owner: o, options: from.map(a => ({id: a, label: ABILITY_NAME[a], note: String(b.score(a) || "")}))})[0] as Ability | undefined;
/** A number the text has rolled. Until it is written down nothing happens. */
const rolled = (b: Build, o: Owner, dice: string, from: number, to: number): number =>
	Number(b.pick({id: `${o.id}:rolled`, kind: "list", title: `${o.src.label}: your roll`, ask: `Roll ${dice}. What did you get?`, count: 1, owner: o, options: Array.from({length: to - from + 1}, (_, i) => ({id: String(from + i), label: String(from + i)}))})[0] ?? 0);
const lose = (b: Build, a: Ability, by: number, o: Owner): void => { const n = Math.min(by, b.score(a) - 1); if (n > 0) b.scores[a].push({label: o.src.label, value: -n, src: o.src}); };
const raises = (name: string, a: Ability, quote: string): Rule => card(name, MORE, [quote], {gain: (b, o) => b.raise(a, 2, 22, o.src)});
const expert = (b: Build, o: Owner, s: string): void => { b.trainSkill(s, o.src); b.defer(1, () => b.expertSkill(s, o.src)); };
/** Castings that are rolled for once and never come back. */
const casts = (name: string, deck: string, spell: string, dice: string, to: number, quotes: string[], ability?: any): Rule => card(name, deck, quotes, {gain: (b, o) => {
	const n = rolled(b, o, dice, 1, to);
	if (n) b.spellField([{...(ability && {ability}), innate: {_: {limited: {[n]: [spell]}}}}], o);
}});
const saves = (deck: string, n: number, quote: string): Rule => card("euryale", deck, [quote], {gain: (b, o) => { b.saveBonus.push({on: "all", part: () => ({label: o.src.label, value: n, src: o.src})}); }});
const resists = (name: string, types: string[], quote: string): Rule => card(name, WONDER, [quote, "This resistance lasts for 1d12 days."], {
	gain: (b, o) => { askOne(b, o, "type", o.src.label, "Which kind of damage did your Dungeon Master choose? The resistance lasts for 1d12 days.", types.map(t => [t.toLowerCase(), t, "", () => b.addResist(t, o.src)])); },
});

export const CARD_RULES: Rule[] = [
	card("star", DMG, ["Increase one of your ability scores by 2.", "The score can exceed 20 but can't exceed 24."], {gain: (b, o) => { const a = which(b, o, "star", "Choose the score that increases by 2, up to 24."); if (a) b.raise(a, 2, 24, o.src); }}),
	card("star", XDMG, ["Increase one of your ability scores by 2, to a maximum of 24."], {gain: (b, o) => { const a = which(b, o, "star", "Choose the score that increases by 2, up to 24."); if (a) b.raise(a, 2, 24, o.src); }}),
	card("star", SEVERAL, ["Increase one of your ability scores by 1 for the duration of the adventure.", "The score can exceed 20 but can't exceed 24."], {gain: (b, o) => { const a = which(b, o, "star", "Choose the score that increases by 1, up to 24."); if (a) b.raise(a, 1, 24, o.src); }}),
	card("throne", DMG, ["You gain proficiency in the Persuasion skill, and you double your proficiency bonus on checks made with that skill."], {gain: (b, o) => expert(b, o, "persuasion")}),
	card("throne", SEVERAL, ["You gain proficiency in the Persuasion skill and you double your proficiency bonus on checks made with that skill for the duration of the adventure."], {gain: (b, o) => expert(b, o, "persuasion")}),
	card("throne", XDMG, ["You gain proficiency and Expertise in your choice of History, Insight, Intimidation, or Persuasion."], {gain: (b, o) => {
		askOne(b, o, "skill", "Throne", "Choose the skill you gain proficiency and Expertise in.", ["History", "Insight", "Intimidation", "Persuasion"].map(s => [s.toLowerCase(), s, "", () => expert(b, o, s.toLowerCase())]));
	}}),
	card("idiot", DMG, ["Permanently reduce your Intelligence by 1d4 + 1 (to a minimum score of 1)."], {gain: (b, o) => lose(b, "int", rolled(b, o, "1d4 + 1", 2, 5), o)}),
	card("idiot", SEVERAL, ["Reduce your Intelligence by 1d4 + 1 (to a minimum score of 1) for the duration of the adventure."], {gain: (b, o) => lose(b, "int", rolled(b, o, "1d4 + 1", 2, 5), o)}),
	card("puzzle", XDMG, ["Permanently reduce your Intelligence or Wisdom by 1d4 + 1 (to a minimum score of 1)."], {gain: (b, o) => {
		const a = which(b, o, "puzzle", "Choose the score that is reduced.", ["int", "wis"]), n = rolled(b, o, "1d4 + 1", 2, 5);
		if (a) lose(b, a, n, o);
	}}),
	saves(DMG, -2, "You take a −2 penalty on saving throws while cursed in this way."), saves(XDMG, -2, "You take a -2 penalty to saving throws while cursed in this way."), saves(SEVERAL, -1, "You take a −1 penalty on saving throws for the duration of the adventure."),
	casts("moon", DMG, "wish", "1d3", 3, ["You are granted the ability to cast the wish spell 1d3 times."]), casts("moon", XDMG, "wish", "1d3", 3, ["You gain the ability to cast Wish 1d3 times."]),
	card("moon", SEVERAL, ["You are granted the ability to cast any spell of 5th level or lower, and can use that ability 1d3 times for the duration of the adventure."], {uses: (b, o) => [{max: num(rolled(b, o, "1d3", 1, 3), "Rolled with 1d3", o.src), back: "never"}]}),
	card("balance", XDMG, ["You can increase one of your ability scores by 2, to a maximum of 22, provided you also decrease another one of your ability scores by 2.", "You can't decrease an ability that has a score of 5 or lower."], {gain: (b, o) => {
		askOne(b, o, "shift", "Balance", "Do you shift your ability scores?", [["no", "No", "Then this card has no effect", () => {}], ["yes", "Yes", "One score +2, up to 22, and another one −2", () => {
			const up = which(b, o, "up", "Choose the score that increases by 2, up to 22."), down = which(b, o, "down", "Choose the score that decreases by 2.", ABILITIES.filter(a => a !== up && b.score(a) > 5));
			if (up && down) { b.raise(up, 2, 22, o.src); lose(b, down, 2, o); }
		}]]);
	}}),
	card("comet", XDMG, ["If you reduce your foe to 0 Hit Points during that combat, you have Advantage on Death Saving Throws for 1 year."], {gain: (b, o) => b.note("death", "Advantage for 1 year, if you defeated the foe you chose", o.src)}),
	card("comet", SEVERAL, ["If you single-handedly defeat the next hostile monster or group of monsters you encounter, you have advantage on ability checks made using one skill of your choice for the duration of the adventure."], {gain: (b, o) => {
		for (const s of b.pick({id: `${o.id}:skill`, kind: "skill", title: "Comet: skill", ask: "Choose the skill you have advantage with.", count: 1, options: b.skillOptions(Object.keys(SKILLS)).map(x => ({...x, blocked: undefined})), owner: o})) b.note(`skill:${s}`, "Advantage until the adventure ends", o.src);
	}}),
	card("sun", XDMG, ["In addition, you gain 10 Temporary Hit Points daily at dawn until you die."], {finish: (b, o) => b.show(o, {label: "Temporary Hit Points at dawn", num: num(10, "Sun", o.src)})}),
	card("sun", SEVERAL, ["You gain proficiency in the skill of your choice for the duration of the adventure."], {gain: (b, o) => b.askProf(`${o.id}:skill`, "skill", Object.keys(SKILLS), 1, o)}),
	card("jester", SEVERAL, ["You gain proficiency in a skill of your choice for the duration of the adventure, or you can draw two additional cards beyond your declared draws."], {gain: (b, o) => b.askProf(`${o.id}:skill`, "skill", Object.keys(SKILLS), 1, o)}),

	// ------------------------------------------------------------------ Deck of Many More Things
	raises("expert", "dex", "Your Dexterity score increases by 2, to a maximum of 22."), raises("mage", "int", "Your Intelligence score increases by 2, to a maximum of 22."), raises("priest", "wis", "Your Wisdom score increases by 2, to a maximum of 22."),
	raises("tavern", "cha", "Your Charisma score increases by 2 to a maximum of 22."), raises("warrior", "str", "Your Strength score increases by 2 to a maximum of 22."),
	card("lance", MORE, ["All your ability scores increase by 1, to a maximum of 20."], {gain: (b, o) => { for (const a of ABILITIES) if (b.score(a)) b.raise(a, 1, 20, o.src); }}),
	card("aberration", MORE, ["You gain telepathy within a range of 90 feet."], {gain: (b, o) => b.addSense("Telepathy", 90, o.src)}),
	card("book", MORE, ["You gain the ability to speak, read, and write 1d6 + 2 languages of your choice."], {gain: (b, o) => { const n = rolled(b, o, "1d6 + 2", 3, 8); if (n) b.askLanguage(`${o.id}:languages`, ["standard", "exotic", "rare", "secret"], n, o); }}),
	casts("bridge", MORE, "time stop", "1d3", 3, ["You gain the ability to cast the Time Stop spell 1d3 times.", "Use your Intelligence, Wisdom, or Charisma as the spellcasting ability (your choice)."], ANY),
	casts("door", MORE, "gate", "1d4", 4, ["You gain the ability to cast the Gate spell 1d4 times, requiring no material components.", "Use your Intelligence, Wisdom, or Charisma as the spellcasting ability (your choice)."], ANY),
	card("cavern", MORE, ["You gain a climbing speed equal to your walking speed."], {gain: (b, o) => b.moveAs("Climb", 1, o.src)}),
	card("celestial", MORE, ["You sprout a pair of softly luminescent, feathered wings from your back and gain a flying speed of 30 feet."], {gain: (b, o) => b.moveFixed("Fly", 30, o.src)}),
	card("elemental", MORE, ["You become immune to one of the following damage types (choose immediately upon drawing this card): acid, cold, fire, lightning, or thunder."], {gain: (b, o) => {
		askOne(b, o, "type", "Elemental", "Choose the damage you become immune to.", ["Acid", "Cold", "Fire", "Lightning", "Thunder"].map(t => [t.toLowerCase(), t, "", () => b.addDefense("immune", t, o.src)]));
	}}),
	card("giant", MORE, ["your hit point maximum and current hit points both increase by 20."], {gain: (b, o) => { b.hp.push({label: o.src.label, value: 20, src: o.src}); }}),
	card("path", MORE, ["Your walking speed increases by 10 feet."], {gain: (b, o) => b.moreSpeed(10, o.src)}),
	card("plant", MORE, ["You gain the ability to cast Speak with Plants without using a spell slot; you must finish a long rest before you can cast it this way again.", "If you have spell slots of 3rd level or higher, you can cast this spell using them.", "Use your Intelligence, Wisdom, or Charisma as the spellcasting ability (your choice)."], {
		gain: (b, o) => { b.spellField([{ability: ANY, prepared: {_: {daily: {1: ["speak with plants"]}}}}], o); },
	}),
	card("shield", MORE, ["If you lack proficiency with any armor, your base AC instead now equals 12 + your Dexterity modifier while you aren't wearing armor."], {gain: (b, o) => b.onFinish(() => { if (!b.armor.size) b.addArmorFormula(o, 12, ["dex"]); })}),
	card("ship", MORE, ["You gain proficiency in three skills chosen by the DM."], {gain: (b, o) => b.askProf(`${o.id}:skills`, "skill", Object.keys(SKILLS), 3, o)}),
	card("tomb", MORE, ["At any time you choose within 1 year of drawing this card, you can cast the True Resurrection spell once without expending a spell slot or requiring material components.", "Use your Intelligence, Wisdom, or Charisma as the spellcasting ability (your choice)."], {
		gain: (b, o) => { b.spellField([{ability: ANY, innate: {_: {limited: {1: ["true resurrection"]}}}}], o); },
	}),
	card("tree", MORE, ["Your base AC now equals 15 + your Dexterity modifier while you aren't wearing armor, but you have vulnerability to fire damage."], {gain: (b, o) => { b.addArmorFormula(o, 15, ["dex"]); b.addDefense("vulnerable", "Fire", o.src); }}),
	card("well", MORE, ["You learn three cantrips of your choice from any spell list."], {
		// The text names no ability, so the hero's own spellcasting ability is used where there is one
		gain: (b, o) => b.askSpells(`${o.id}:cantrips`, [parseSpellFilter("level=0")], 3, true, o, uid => b.addSpell({uid, how: "cantrip", ability: b.casters[0]?.ability ?? null, from: o.src})),
	}),

	// ------------------------------------------------------------------ Deck of Wonder
	card("crown", WONDER, ["You learn the Friends cantrip.", "Use your Intelligence, Wisdom, or Charisma as the spellcasting ability (your choice)."], {gain: (b, o) => { b.spellField([{ability: ANY, known: {_: ["friends#c"]}}], o); }}),
	casts("lock", WONDER, "knock", "1d3", 3, ["You gain the ability to cast Knock 1d3 times.", "Use your Intelligence, Wisdom, or Charisma as the spellcasting ability (your choice)."], ANY),
	card("student", WONDER, ["You gain proficiency in Wisdom saving throws.", "If you already have this proficiency, you instead gain proficiency in Intelligence or Charisma saving throws (your choice)."], {gain: (b, o) => b.defer(23, () => {
		if (!b.saves.has("wis")) b.saves.set("wis", o.src); else b.askSave(`${o.id}:save`, ["int", "cha"], o);
	})}),
	card("destiny", WONDER, ["The first time after drawing this card that you would drop to 0 hit points from taking damage, you instead drop to 1 hit point."], {uses: (_b, o) => [{max: num(1, "Uses", o.src), back: "never"}]}),
	resists("chaos", ["Acid", "Cold", "Fire", "Lightning", "Thunder"], "You gain resistance to one of the following damage types (chosen by the DM): acid, cold, fire, lightning, or thunder."),
	resists("order", ["Force", "Necrotic", "Poison", "Psychic", "Radiant"], "You gain resistance to one of the following damage types (chosen by the DM): force, necrotic, poison, psychic, or radiant."),
];
