// What a character keeps from an adventure, found in the running text of its rooms and events (`chapters/tales.ts` cuts the sentences out).
import {ABILITIES, ABILITY_NAME, num, type Ability} from "../model.ts";
import {type Build, type Owner, type Rule} from "../derive/build.ts";
import {parseSpellFilter} from "../derive/spellfilter.ts";
import {adv, askOne} from "./kit.ts";

type Extra = Omit<Rule, "kind" | "uid" | "quotes">;
const tale = (uid: string, quotes: string[], r: Extra): Rule => ({kind: "reward", uid, quotes, ...r});
const once = (b: Build, o: Owner) => num(1, "Uses", o.src);
/** A spell of its own, as often as the text says, and then the charm is gone. `n: 0`: at will. */
const cast = (b: Build, o: Owner, spell: string, n: number, how: "limited" | "daily" | "rest" = "limited", ability?: Ability): void => { b.spellField([{...(ability && {ability}), innate: {_: n ? {[how]: {[n]: [spell]}} : {will: [spell]}}}], o); };
/** Takes from a score for good. No score falls below 1. */
const lose = (b: Build, a: Ability, by: number, o: Owner): void => { const n = Math.min(by, b.score(a) - 1); if (n > 0) b.scores[a].push({label: o.src.label, value: -n, src: o.src}); };
const which = (b: Build, o: Owner, id: string, ask: string, count = 1, from: Ability[] = ABILITIES): Ability[] =>
	b.pick({id: `${o.id}:${id}`, kind: "ability", title: `${o.src.label}: ability`, ask, count, owner: o, options: from.map(a => ({id: a, label: ABILITY_NAME[a], note: String(b.score(a) || "")}))}) as Ability[];
const expert = (b: Build, o: Owner, s: string): void => { b.trainSkill(s, o.src); b.defer(1, () => b.expertSkill(s, o.src)); };

export const TALE_RULES: Rule[] = [
	tale("armillary sphere conjunction|toa", ["The Intelligence score of the creature seated in the armillary chair permanently increases by 1d4 + 1, up to a maximum of 22."], {gain: (b, o) => {
		const [n] = b.pick({id: `${o.id}:rolled`, kind: "list", title: "Armillary Sphere: your roll", ask: "Roll 1d4 + 1. What did you get?", count: 1, owner: o, options: [2, 3, 4, 5].map(x => ({id: String(x), label: `Intelligence +${x}`}))});
		if (n) b.raise("int", Number(n), 22, o.src);
	}}),
	tale("acererak's curse|tftyp", ["On a failed save, the character must permanently decrease one ability score by 2, or two ability scores by 1 each."], {gain: (b, o) => {
		askOne(b, o, "how", "Acererak's Curse", "What did the curse take from you?", [
			["one", "One ability score by 2", "", () => { for (const a of which(b, o, "one", "Choose the score that decreases by 2.")) lose(b, a, 2, o); }],
			["two", "Two ability scores by 1 each", "", () => { for (const a of which(b, o, "two", "Choose the two scores that decrease by 1.", 2)) lose(b, a, 1, o); }],
		]);
	}}),
	tale("the sphinx's toll|llk", ["either one character's Intelligence score permanently decreases by 1, or two characters each have another ability score of their choice permanently decrease by 1."], {
		gain: (b, o) => { for (const a of which(b, o, "toll", "Choose the score that decreases by 1. It is Intelligence if you pay the toll alone, and another one if two of you share it.")) lose(b, a, 1, o); },
	}),
	tale("rigorath's rare knowledge|bgdia", ["a permanent +1 increase to each character's Intelligence or Wisdom score."], {
		// The text names no limit of its own, so the ordinary one holds
		gain: (b, o) => { for (const a of which(b, o, "knowledge", "Choose the score that increases by 1.", 1, ["int", "wis"])) b.raise(a, 1, 20, o.src); },
	}),
	tale("a lizard language and common tongue grammar|gos", ["Intensive study of this book allows the reader to learn Draconic, the native language of the lizardfolk."], {gain: (b, o) => b.addLanguage("Draconic", o.src)}),
	tale("heart of a yuan-ti|tftyp", ["gains the permanent ability to understand the speech of snakes and yuan-ti."], {gain: (b, o) => b.addLanguage("Snakes and yuan-ti (understood)", o.src)}),
	tale("curse of beshaba|oow", ["While under the curse, a character has disadvantage on saving throws."], {gain: (b, o) => adv(b, o, ["saves"], "Disadvantage while cursed")}),
	tale("champion of moloch|imr", ["You gain proficiency in the Persuasion skill and you double your proficiency bonus for checks made with that skill for the duration of the adventure."], {gain: (b, o) => expert(b, o, "persuasion")}),
	tale("mystryl's flask|idrotf", ["Any creature that drinks all of it gains the ability to cast the minor illusion cantrip at will, using Intelligence as its spellcasting ability."], {gain: (b, o) => { b.spellField([{ability: "int", known: {_: ["minor illusion#c"]}}], o); }}),
	tale("mazikoth's psyche|wbtw", ["The creature gains proficiency in one of the following skills (its choice): Arcana, Deception, History, Insight, Intimidation, or Survival."], {
		gain: (b, o) => b.askProf(`${o.id}:skill`, "skill", ["arcana", "deception", "history", "insight", "intimidation", "survival"], 1, o),
	}),
	tale("starlight spellcasting|lox", ["On a successful save, the creature gains the ability to cast one spell of their choice from the cleric spell list or the wizard spell list.", "The chosen spell, which must be of 7th level or lower, uses the caster's spellcasting ability and requires no material components.", "Once the spell is cast, it fades from memory."], {
		gain: (b, o) => b.askSpells(`${o.id}:spell`, [parseSpellFilter("level=1;2;3;4;5;6;7|class=Cleric;Wizard")], 1, false, o, uid => b.addSpell({uid, how: "innate", ability: b.casters[0]?.ability ?? null, from: o.src, free: {max: once(b, o), back: "never"}}), {
			ask: "Choose one spell of the cleric or wizard list, up to level 7. You can cast it once, then it fades.",
		}),
	}),
	tale("mysterious equation|kftgv", ["You gain proficiency in one tool of your choice.", "You gain proficiency in one of the following skills of your choice: Deception, History, Insight, Investigation, Medicine, or Performance.", "You learn a new language of your choice.", "Your Intelligence score permanently increases by 2 (to a maximum of 20)."], {gain: (b, o) => {
		askOne(b, o, "effect", "Mysterious Equation", "Roll 1d8. What did the equation unlock?", [
			["inspiration", "1 to 3: Inspiration", "Nothing that stays", () => {}],
			["tool", "4 or 5: A tool", "Proficiency in one tool of your choice", () => b.askProf(`${o.id}:tool`, "tool", b.toolList().map(i => i.name.toLowerCase()), 1, o)],
			["skill", "6: A skill", "Proficiency in Deception, History, Insight, Investigation, Medicine or Performance", () => b.askProf(`${o.id}:skill`, "skill", ["deception", "history", "insight", "investigation", "medicine", "performance"], 1, o)],
			["language", "7: A language", "One new language of your choice", () => b.askLanguage(`${o.id}:language`, ["standard", "exotic", "rare"], 1, o)],
			["mind", "8: A sharper mind", "Intelligence +2, up to 20", () => b.raise("int", 2, 20, o.src)],
		]);
	}}),
	tale("the scrivener's mark|cm", ["On a failed save, the level of that character's mark increases by 1.", "You can speak, read, and write Sylvan, and magic can't put you to sleep.", "You can cast the message cantrip at will, no components required.", "Choose one of the following spells: blur, invisibility, mirror image, phantasmal force, or silence.",
		"You can cast the chosen spell once (save DC 15), no components required, and you regain the ability to cast this spell after you finish a long rest.", "You can't attune or be attuned to magic items.", "You gain vulnerability to bludgeoning, piercing, and slashing damage"], {gain: (b, o) => {
		const [got] = b.pick({id: `${o.id}:level`, kind: "list", title: "The Scrivener's Mark: its level", ask: "How far has the writing spread? Your Dungeon Master tells you when its level increases.", count: 1, owner: o, fallback: ["1"], optional: true, options: [1, 2, 3, 4, 5].map(n => ({id: String(n), label: `Level ${n}`, note: `${Math.min(n * 20, 80)} percent of your skin`}))}), n = Number(got ?? 1);
		b.addLanguage("Sylvan", o.src); b.note("saves", "Magic can't put you to sleep", o.src);
		if (n >= 2) b.spellField([{known: {_: ["message#c"]}}], o);
		if (n >= 3) {
			const list = ["blur", "invisibility", "mirror image", "phantasmal force", "silence"].flatMap(s => b.db.get("spell", b.spellUid(s)) ?? []);
			b.askSpells(`${o.id}:spell`, list, 1, false, o, uid => b.addSpell({uid, how: "innate", ability: null, from: o.src, free: {max: once(b, o), back: "Long Rest"}}), {ask: "Choose the spell the mark lets you cast once per Long Rest."});
			// A drawback, and the Dungeon Master may still overrule it on the Gear page
			b.attuneMax = {value: 0, parts: [{label: o.src.label, value: 0, src: o.src}]};
		}
		if (n >= 4) for (const t of ["Bludgeoning", "Piercing", "Slashing"]) b.addDefense("vulnerable", t, o.src);
	}}),

	// ------------------------------------------------------------------ charms
	tale("charm of the shadow glass|cm", ["This charm allows you to cast the shatter spell (save DC 16) as an action, no components required.", "The next time you finish a short or long rest after casting the spell, you gain temporary hit points equal to double your proficiency bonus.", "Once it is used three times, this charm goes away."], {
		gain: (b, o) => cast(b, o, "shatter", 3), finish: (b, o) => b.show(o, {label: "Temporary Hit Points after a rest", num: num(2 * b.pb, "2 × Proficiency Bonus", o.src)}),
	}),
	tale("guidance of the remembered|jttrc", ["You can cast speak with dead during a long rest to contact the spirit of a friend or family member without that spirit's corpse.", "Once you use this charm, it vanishes from you."], {gain: (b, o) => cast(b, o, "speak with dead", 1)}),
	tale("ninuno's mark|jttrc", ["This charm allows you to cast either augury or speak with plants once per day.", "Once used three times, this charm vanishes from you."], {
		gain: (b, o) => { for (const s of ["augury", "speak with plants"]) b.addSpell({uid: b.spellUid(s), how: "innate", ability: null, from: o.src, use: "Uses the charm"}); }, uses: (_b, o) => [{max: num(3, "Then the charm vanishes", o.src), back: "never"}],
	}),
	tale("seasoul touched|jttrc", ["this charm allows you to cast the gaseous form spell as an action, with no spell components required.", "Once used three times, the charm goes away."], {gain: (b, o) => cast(b, o, "gaseous form", 3)}),

	// ------------------------------------------------------------------ Chains of Asmodeus
	tale("deathstalker's blessing|coa", ["You have advantage on attack rolls against any creature that hasn't taken a turn in combat yet.", "any creature that hasn't taken a turn in combat has disadvantage on saving throws against your spells.", "The blessing applies only while in the Nine Hells."], {
		gain: (b, o) => { b.note("attack", "Advantage in the Nine Hells against anyone who hasn't taken a turn in the fight yet", o.src); b.note("spells", "In the Nine Hells, anyone who hasn't taken a turn in the fight yet has disadvantage on saves against them", o.src); },
	}),
	tale("unholy blessing of bhaal|coa", ["You may use an action to transform yourself into the Slayer.", "After you use this blessing, you can't use it again until you have finished a long rest."], {uses: (b, o) => [{max: once(b, o), back: "Long Rest"}]}),
	tale("blessing of power|coa", ["Your attacks ignore the damage resistance of any creature you damage.", "Unfortunately, your parents, siblings, and children become cursed."], {gain: (b, o) => b.note("attack", "Your attacks ignore damage resistance", o.src)}),
	tale("power of deception|coa", ["You gain expertise in the Charisma (Deception) skill.", "When speaking the truth, you have disadvantage on all Charisma (Persuasion) checks."], {gain: (b, o) => { expert(b, o, "deception"); b.note("skill:persuasion", "Disadvantage when speaking the truth", o.src); }}),
	tale("gift of nightmares|coa", ["You gain advantage on Intelligence saving throws, Intelligence checks, and are considered proficient when doing an Intelligence (Arcana, History, Investigation, Nature, or Religion) check for 1 hour.", "Once this ability is used it can't be used again until you finish a long rest."], {uses: (b, o) => [{max: once(b, o), back: "Long Rest"}]}),
	tale("blessing of comeliness|coa", ["If your Charisma score was less than 20, it becomes 20.", "every time a creature with a Charisma score higher than you speaks to you, you must make a DC 20 Wisdom saving throw."], {gain: (b, o) => b.raise("cha", 30, 20, o.src)}),
	tale("clover tattoo|coa", ["This tattoo has 3 charges and regains expended charges at dusk.", "As an action you may expend 1 charge to gain advantage on your next ability check.", "However, if you fail that ability check this item loses all charges and you have disadvantage on all ability checks until dusk."], {uses: (_b, o) => [{max: num(3, "Charges", o.src), back: "At dusk"}]}),
	tale("tattoo of knowledge|coa", ["As an action you may cast either of the following spells.", "Once one of them is cast, neither can be cast again until you finish a long rest."], {
		gain: (b, o) => { for (const s of ["contact other plane", "scrying"]) b.addSpell({uid: b.spellUid(s), how: "innate", ability: null, from: o.src, use: "Uses the tattoo", ...(s === "scrying" && {dc: 20})}); }, uses: (b, o) => [{max: once(b, o), back: "Long Rest"}],
	}),
	tale("infernal fury|coa", ["When making a melee weapon attack using Strength, you gain a +4 bonus to the damage roll.", "When making a spell attack, you gain a +4 bonus to the damage roll.", "You can't activate infernal fury again until after you finish a long rest."], {
		uses: (b, o) => [{max: once(b, o), back: "Long Rest"}], finish: (b, o) => b.show(o, {label: "Added to damage during the fury", num: num(4, "Infernal Fury", o.src), plus: true}),
	}),
	tale("pride points|coa", ["They can spend a Pride Point to gain advantage on a single Charisma (Deception, Intimidation, or Persuasion) check."], {gain: (b, o) => adv(b, o, ["skill:deception", "skill:intimidation", "skill:persuasion"], "Advantage once for a Pride Point")}),
	tale("jeweled eyes|coa", ["they're immune to nonmagical fire or cold damage", "Finally, no terrain is ever considered difficult for them.", "When you use a ranged weapon to make a long ranged attack, you don't have disadvantage on the attack roll.", "the recipient can cast Clairvoyance at will.", "The recipient gains truesight out to a range of 30 feet."], {gain: (b, o) => {
		for (const t of ["Fire", "Cold"]) b.addDefense("immune", t, o.src, "from nonmagical sources");
		b.note("speed", "No terrain is difficult for you", o.src);
		// Three kinds do what a wondrous item does. Its own text says what that is, and it stands beside the choice
		const like = (name: string) => () => { const e = b.db.get("item", `${name}|dmg`); if (e) b.feature({uid: `${o.ent._uid}#${name}`, kind: "reward", name: e.name, ent: o.ent, from: o.src.label, level: b.level, parent: o.ent._uid, entries: e.entries ?? []}); };
		askOne(b, o, "eyes", "Jeweled Eyes", "Which eyes did you buy?", [
			["archer", "Eyes of the Archer", "No disadvantage on attacks at long range", () => b.note("attack", "No disadvantage at long range", o.src)],
			["charming", "Eyes of Charming", "Like the magic item, without attunement", like("eyes of charming")],
			["eagle", "Eyes of the Eagle", "Like the magic item, without attunement", () => { like("eyes of the eagle")(); b.note("skill:perception", "Advantage when it relies on sight", o.src); }],
			["far", "Eyes of Far Sight", "Clairvoyance at will", () => cast(b, o, "clairvoyance", 0)],
			["minute", "Eyes of Minute Seeing", "Like the magic item, without attunement", like("eyes of minute seeing")],
			["true", "Eyes of True Seeing", "Truesight 30 feet", () => b.addSense("Truesight", 30, o.src)],
		]);
	}}),
];
