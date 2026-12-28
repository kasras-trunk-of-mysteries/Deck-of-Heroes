// Magic items whose sentences ask something of the player, lean on another item or on who carries them, or are only true at times.
// Everything else is read from the wording itself, see derive/worn.ts. What stands in `quotes` is done here, what stands in `holds` is left to the reader.
import {ABILITIES, ABILITY_NAME, cap, num, signed, sum, type Ability, type Extra, type Option, type Src} from "../model.ts";
import type {Build, Owner, Rule} from "../derive/build.ts";
import type {Ent} from "../loader/copy.ts";
import {keyOf} from "../derive/magic.ts";
import {itemLines, asWeapon, notNow, onIt} from "../derive/worn.ts";
import {hooks, isMelee, weaponName} from "./kit.ts";

const item = (uid: string, quotes: string[], r: Omit<Rule, "kind" | "uid" | "quotes"> = {}): Rule => ({kind: "item", uid, quotes, ...r});
/** Both editions of an item, each with its own words. */
const both = (name: string, dmg: string[], xdmg: string[], r: Omit<Rule, "kind" | "uid" | "quotes">): Rule[] => [item(`${name}|dmg`, dmg, r), item(`${name}|xdmg`, xdmg, r)];

/** Something that only the table knows. Nobody has to answer, and until then it doesn't count. */
const asked = (b: Build, o: Owner, id: string, title: string, ask: string, yes: string): boolean =>
	b.pick({id: `${o.id}:${id}`, kind: "list", title: `${o.src.label}: ${title}`, ask, count: 1, optional: true, owner: o, options: [{id: "yes", label: yes}]}).length > 0;
/** Alignment is written down by the player. Where it isn't, the item asks. */
const aligned = (b: Build, o: Owner, how: "good" | "evil"): boolean => {
	const a = b.char.details.alignment;
	return a?.trim() ? new RegExp(`\\b${how}\\b`, "i").test(a) : asked(b, o, how, "alignment", `This only works for someone ${how}. Mark it if your alignment is ${how}.`, `I'm ${how}`);
};
const abilities = (b: Build, from: readonly Ability[]): Option[] => from.map(a => ({id: a, label: ABILITY_NAME[a], note: `${b.score(a) || "–"}`}));
const mine = (o: Owner) => (x: Ent | "unarmed"): boolean => x !== "unarmed" && keyOf(x) === keyOf(o.ent);
/** More dice on the hits of this item, or of whatever the test lets through. */
const extra = (b: Build, o: Owner, e: Omit<Extra, "from">, on: (x: Ent | "unarmed") => boolean = mine(o)): void => { hooks(b).extras.push(x => (on(x) ? {...e, from: o.src} : null)); };
const deals = (b: Build, o: Owner, type: string): void => { hooks(b).own.push(x => (mine(o)(x) ? {type, src: o.src} : null)); };
/** Attunement to a second item: "if you are attuned to both the hand and the eye". */
const alsoAttuned = (b: Build, uid: string): boolean => !!b.char.attuned?.includes(uid);
/** What one item does when another "functions as" it. */
function borrow (b: Build, o: Owner, uid: string, which: (says: string) => boolean): void {
	const e = b.db.get("item", uid);
	if (e) for (const l of itemLines(e, b)) for (const x of l.effects ?? []) if (which(x.says)) x.run(b, o, o.ent);
}
/** A weapon the book describes without giving it a line in the weapon table. */
function ownWeapon (b: Build, o: Owner, w: Partial<Ent>): void {
	hooks(b).extra.push({_uid: o.ent._uid, name: o.ent.name, source: o.ent.source, entries: o.ent.entries, weaponCategory: "magic", property: [], ...w, _key: keyOf(o.ent)} as Ent);
	b.trainWeapon(o.ent.name.toLowerCase(), o.ent.name, o.src);
}

// ---------------------------------------------------------------- books that change whoever reads them

const reading = (name: string, a: Ability): Rule[] => {
	const early = (b: Build, o: Owner): void => { if (asked(b, o, "read", "finished?", "It works once you have studied it for 48 hours within 6 days.", "I've read it to the end")) b.raise(a, 2, 30, o.src); };
	return [
		item(`${name}|dmg`, [`your ${ABILITY_NAME[a]} score increases by 2, as does your maximum for that score.`], {replaces: ["ability"], early}),
		item(`${name}|xdmg`, [`your ${ABILITY_NAME[a]} increases by 2, to a maximum of 30.`], {replaces: ["ability"], early}),
	];
};
const eighty = (b: Build, o: Owner): boolean => asked(b, o, "read", "finished?", "It gives you its gifts once you have studied it for 80 hours.", "I've read it to the end");
const vile = (dmg: boolean) => (b: Build, o: Owner): void => {
	if (!eighty(b, o)) return;
	const now = (a: Ability) => b.score(a);
	const [up] = b.pick({id: `${o.id}:up`, kind: "ability", title: `${o.src.label}: what grows`, ask: "One ability score increases by 2, to a maximum of 24.", count: 1, owner: o, options: abilities(b, ABILITIES)}) as Ability[];
	const [down] = b.pick({id: `${o.id}:down`, kind: "ability", title: `${o.src.label}: what it costs`, ask: "Another ability score decreases by 2, to a minimum of 3.", count: 1, owner: o, options: abilities(b, ABILITIES).map(x => (x.id === up ? {...x, blocked: "It must be another one than the score that grows"} : x))}) as Ability[];
	if (up) b.raise(up, 2, 24, o.src);
	if (down) b.scores[down].push({label: o.src.label, value: -Math.max(0, Math.min(2, now(down) - 3)), src: o.src});
	if (!dmg) return;
	b.note("skill:persuasion", "Advantage on checks made to interact with evil creatures", o.src);
	b.note("skill:intimidation", "Advantage on checks made to interact with non-evil creatures", o.src);
};
const VILE = ["ne ability score of your choice increases by 2, to a maximum of 24.", "Another ability score of your choice decreases by 2, to a minimum of 3."], MARK = "The mark of darkness grants you advantage on Charisma (Persuasion) checks made to interact with evil creatures and Charisma (Intimidation) checks made to interact with non-evil creatures.";

const BOOKS: Rule[] = [
	...reading("manual of bodily health", "con"), ...reading("manual of gainful exercise", "str"), ...reading("manual of quickness of action", "dex"),
	...reading("tome of clear thought", "int"), ...reading("tome of leadership and influence", "cha"), ...reading("tome of understanding", "wis"),
	item("book of exalted deeds|dmg", ["your Wisdom score increases by 2, to a maximum of 24.", "While present, the halo gives you advantage on Charisma (Persuasion) checks made to interact with good creatures and Charisma (Intimidation) checks made to interact with evil creatures.", "In addition, fiends and undead within the halo's bright light make attack rolls against you with disadvantage."], {replaces: ["ability"], early: (b, o) => {
		if (!eighty(b, o)) return;
		b.raise("wis", 2, 24, o.src);
		b.note("skill:persuasion", "Advantage on checks made to interact with good creatures, while your halo shines", o.src);
		b.note("skill:intimidation", "Advantage on checks made to interact with evil creatures, while your halo shines", o.src);
		b.note("ac", "Fiends and Undead in the bright light of your halo have Disadvantage on attack rolls against you", o.src);
	}}),
	item("book of exalted deeds|xdmg", ["your Wisdom increases by 2, to a maximum of 24.", "While present, the halo gives you Advantage on Charisma (Persuasion) checks.", "In addition, Fiends and Undead within the halo's Bright Light make attack rolls against you with Disadvantage."], {replaces: ["ability"], early: (b, o) => {
		if (!eighty(b, o)) return;
		b.raise("wis", 2, 24, o.src);
		b.note("skill:persuasion", "Advantage while your halo shines", o.src);
		b.note("ac", "Fiends and Undead in the Bright Light of your halo have Disadvantage on attack rolls against you", o.src);
	}}),
	item("book of vile darkness|dmg", [...VILE, MARK], {replaces: ["ability"], early: vile(true)}),
	item("book of vile darkness (variant)|kftgv", [...VILE, MARK], {replaces: ["ability"], early: vile(true)}),
	item("book of vile darkness|xdmg", VILE, {replaces: ["ability"], early: vile(false)}),
	item("nether scroll of azumar|cm", [], {holds: ["Your Intelligence score increases by 2, to a maximum of 22.", "You gain advantage on saving throws against spells and other magical effects."], when: (b, o) => asked(b, o, "read", "understood?", "It takes 30 days of study and a DC 25 Intelligence (Arcana) check to understand this scroll.", "I've passed the check")}),
	item("grimoire infinitus (dormant)|egw", ["When you prepare wizard spells using the grimoire, the number of wizard spells you can prepare increases by 1."], {study: prepares(1)}),
	item("grimoire infinitus (awakened)|egw", ["When you prepare wizard spells using the grimoire, the number of wizard spells you can prepare increases by 1.", "When you prepare wizard spells using the grimoire as your spellbook, the number of spells you can prepare increases by 1 again."], {study: prepares(2)}),
	item("grimoire infinitus (exalted)|egw", ["When you prepare wizard spells using the grimoire, the number of wizard spells you can prepare increases by 1.", "When you prepare wizard spells using the grimoire as your spellbook, the number of spells you can prepare increases by 1 again.", "You can now use your Arcane Recovery feature twice between long rests, rather than once."], {study: prepares(3), finish: (b, o) => {
		const r = b.resources.find(x => x.name === "Arcane Recovery");
		if (r && r.max.value === 1) r.max = sum([...r.max.parts, {label: o.src.label, value: 1, src: o.src}]);
	}}),
	...["+1", "+2", "+3"].map(n => item(`${n} arcane grimoire|tce`, ["when you use your Arcane Recovery feature, you can increase the number of spell slot levels you regain by 1."], {finish: (b, o) => {
		for (const f of b.features) if (f.name === "Arcane Recovery") for (const x of f.numbers) if (x.label === "Combined slot levels") x.num = sum([...x.num.parts, {label: o.src.label, value: 1, src: o.src}]);
	}})),
	item("arcanist's bestiary|au", ["When you become attuned to the book, you gain proficiency in one of the following skills of your choice: Arcana, History, Nature, or Religion.", "Whenever you finish a Long Rest, you can change your choice."], {
		gain: (b, o) => b.askProf(`${o.id}:skill`, "skill", ["arcana", "history", "nature", "religion"], 1, o, {swap: {count: 1, when: "rest", quote: "Whenever you finish a Long Rest, you can change your choice."}}),
	}),
];
function prepares (n: number): (b: Build, src: Src) => void {
	return (b, src) => { for (const c of b.classLevels.keys()) if (c.startsWith("wizard|")) b.morePrepared.set(c, [...b.morePrepared.get(c) ?? [], {label: src.label, value: n, src}]); };
}

// ---------------------------------------------------------------- scores and who may use it

const casting = (b: Build, o: Owner): void => {
	const has = [...new Set(b.casters.map(c => c.ability))], from = has.length ? has : ["int", "wis", "cha"] as Ability[];
	const [a] = from.length === 1 ? from : b.pick({id: `${o.id}:ability`, kind: "ability", title: `${o.src.label}: spellcasting ability`, ask: "Your spellcasting ability increases by 2. Choose which one you cast with.", count: 1, owner: o, options: abilities(b, from)}) as Ability[];
	if (a) b.raise(a, 2, 30, o.src);
};
const giantStrength = (b: Build): boolean => b.scores.str.some(p => p.src?.kind === "item" && /giant strength|ogre power/i.test(p.src.uid ?? ""));
const dwarf = (b: Build): boolean => /\b(?:dwarf|duergar)\b/i.test(b.species?.name ?? "");
/** The four rings of 2014 keep half of their powers until their bearer has fought for them. */
const ring = (of: string, an: string, quotes: string[]): Rule => item(`ring of ${of} elemental command|dmg`, [], {holds: quotes, when: (b, o) => asked(b, o, "slain", "its other powers", `They wake once you have helped slay ${an} elemental while attuned to the ring.`, `I've helped slay ${an} elemental`)});
/** "If you already have resistance to cold damage from another source, you instead have immunity to cold damage." */
const absorb = (types: string[]) => (b: Build, o: Owner): void => { for (const t of types) if (b.resistFrom.some(r => r.type === t && r.from.uid !== o.src.uid)) b.addDefense("immune", t, o.src); };
const legendary = (b: Build, o: Owner, n: number): void => b.resource(`${o.id}:legendary`, "Legendary Resistance", num(n, "Uses", o.src), "At dawn", o.src);
const mask = (uid: string, type: string, quote: string, more: Partial<Rule> = {}, quotes: string[] = []): Rule => item(uid, [quote, "(1/Day) If you fail a saving throw, you can choose to succeed instead.", ...quotes], {finish: absorb([type]), ...more, gain: (b, o) => { legendary(b, o, 1); more.gain?.(b, o); }});

const SCORES: Rule[] = [
	item("orb of the veil|egw", ["Your Wisdom score increases by 2, as does your maximum for that score."], {replaces: ["ability"], early: (b, o) => b.raise("wis", 2, 30, o.src)}),
	item("hammer of thunderbolts|dmg", ["your Strength score increases by 4 and can exceed 20, but not 30."], {replaces: ["ability"], early: (b, o) => b.raise("str", 4, 30, o.src)}),
	item("hammer of thunderbolts|xdmg", ["The Strength score bestowed by your Belt of Giant Strength or Gauntlets of Ogre Power increases by 4, to a maximum of 30."], {replaces: ["ability"], early: (b, o) => { if (giantStrength(b)) b.raise("str", 4, 30, o.src); }}),
	item("shard of xeluan|kftgv", ["Your Strength score increases by 4 while the shard is on your person.", "The shard can't raise your Strength score above 22."], {replaces: ["ability"], early: (b, o) => b.raise("str", 4, 22, o.src)}),
	item("ashen band of endless destruction|icc", ["your spellcasting ability increases by 2 (to a maximum of 30).", "You can also add a +3 bonus to one damage roll of each spell you cast."], {replaces: ["ability", "bonusSpellDamage"], early: casting, gain: (b, o) => b.note("spells", "+3 to one damage roll of each spell", o.src)}),
	item("ashen band of endless wisdom|icc", ["Your spellcasting ability also increases by 2 (to a maximum of 30)."], {replaces: ["ability"], early: casting}),
	item("belt of dwarvenkind|dmg", ["If you aren't a dwarf, you gain the following additional benefits while wearing the belt:"], {holds: ["You have advantage on saving throws against poison, and you have resistance against poison damage.", "You have darkvision out to a range of 60 feet.", "You can speak, read, and write Dwarvish."], when: b => !dwarf(b)}),
	item("belt of dwarvenkind|xdmg", ["If you aren't a dwarf or duergar, you gain the following additional benefits while wearing the belt:"], {holds: ["You have Darkvision with a range of 60 feet.", "You have Resistance to Poison damage.", "You also have Advantage on saving throws you make to avoid or end the Poisoned condition."], when: b => !dwarf(b)}),
	item("axe of the dwarvish lords|dmg", ["If you are a dwarf attuned to the axe, you gain the following benefits:", "The axe also functions as a belt of dwarvenkind, a dwarven thrower, and a sword of sharpness.", "You gain proficiency with artisan's tools related to blacksmithing, brewing, and stonemasonry."], {
		replaces: ["grantsProficiency"], holds: ["You have immunity to poison damage.", "The range of your darkvision increases by 60 feet."], when: dwarf,
		early: (b, o) => {
			// The belt gives those who are no dwarves more than it gives a dwarf
			borrow(b, o, "belt of dwarvenkind|dmg", s => !dwarf(b) || /^con\+2|persuasion/.test(s));
			if (dwarf(b)) { extra(b, o, {dice: "1d8", type: "Slashing", when: "when thrown"}); extra(b, o, {dice: "2d8", type: "Slashing", when: "when thrown, against a giant", instead: true}); }
			borrow(b, o, "longsword of sharpness|dmg", s => s.startsWith("extra:"));
		},
		gain: (b, o) => { if (dwarf(b)) for (const t of ["smith's tools", "brewer's supplies", "mason's tools"]) b.trainTool(`${t}|${b.coreSource}`, o.src); },
	}),
	ring("air", "an air", ["You have resistance to lightning damage.", "You have a flying speed equal to your walking speed and can hover."]),
	ring("earth", "an earth", ["You have resistance to acid damage."]),
	ring("fire", "a fire", ["You are immune to fire damage."]),
	ring("water", "a water", ["You can breathe underwater and have a swimming speed equal to your walking speed."]),
	mask("black dragon mask|hotdq", "Acid", "If you already have damage resistance to acid from another source, you gain immunity to acid damage."),
	mask("blue dragon mask|rotos", "Lightning", "If you already have resistance to lightning damage from another source, you instead have immunity to lightning damage."),
	mask("green dragon mask|rotos", "Poison", "If you already have resistance to poison damage from another source, you instead have immunity to poison damage."),
	mask("red dragon mask|rotos", "Fire", "If you already have resistance to fire damage from another source, you instead have immunity to fire damage."),
	mask("white dragon mask|rotos", "Cold", "If you already have resistance to cold damage from another source, you instead have immunity to cold damage.", {
		gain: (b, o) => extra(b, o, {dice: "1d8", type: "Cold", when: "while you have half your Hit Points or fewer"}, x => x === "unarmed" || isMelee(x)),
	}, ["While your current hit points are equal to or less than half your hit point maximum, you deal an extra 1d8 cold damage with your melee attacks."]),
	item("mask of the dragon queen|rot", ["you gain the Damage Absorption from each of the five dragon masks, and you gain five uses of the Legendary Resistance property."], {
		gain: (b, o) => { for (const t of FIVE) b.addResist(t, o.src); legendary(b, o, 5); }, finish: absorb(["Acid", "Cold", "Fire", "Lightning", "Poison"]),
	}),
	item("nightbringer|mcv2dc", ["If you have an evil alignment, you also gain the following benefits when attuned to Nightbringer:", "You are immune to the charmed and frightened conditions, and you gain immunity to one of the following damage types (choose when you attune to the weapon): acid, cold, fire, lightning, or poison."], {
		replaces: ["immune", "conditionImmune"], holds: ["You have darkvision with a range of 60 feet.", "If you already have darkvision, its range increases by 60 feet."], when: (b, o) => aligned(b, o, "evil"),
		gain: (b, o) => {
			if (!evil(b, o)) return;
			for (const c of ["Charmed", "Frightened"]) b.addDefense("condition", c, o.src);
			for (const t of ofFive(b, o, "immune", "immunity", "Choose the damage type you are immune to while attuned to it.")) b.addDefense("immune", cap(t), o.src);
		},
	}),
	item("statuette of saint markovia|cos", ["This golden statuette grants any good-aligned creature that carries it a +1 bonus to saving throws."], {
		replaces: ["bonusSavingThrow"], gain: (b, o) => { if (aligned(b, o, "good")) b.saveBonus.push({on: "all", part: () => ({label: o.src.label, value: 1, src: o.src})}); },
	}),
	item("dekella, bident of thassa|mot", ["If you are a worshiper of Thassa, you gain all the following benefits for which you have the required piety:"], {holds: ["You can breathe underwater, and you gain a swimming speed of 60 feet."], when: (b, o) => asked(b, o, "piety", "Blessing of the Deep", "Thassa's own worshipers with a piety score of 10 or more swim like her creatures.", "I worship Thassa, piety 10 or more")}),
	item("eye of vecna|dmg", ["You have truesight.", "If you are attuned to both the hand and eye, you gain the following additional benefits:", "You are immune to disease and poison.", "You experience premonitions of danger and, unless you are incapacitated, can't be surprised."], {
		gain: (b, o) => {
			b.note("checks", "You have Truesight", o.src);
			if (!alsoAttuned(b, "hand of vecna|dmg")) return;
			b.addDefense("condition", "Disease", o.src); b.addDefense("condition", "Poisoned", o.src); b.addDefense("immune", "Poison", o.src);
			b.note("initiative", "You can't be surprised", o.src);
		},
	}),
	item("hand of vecna|dmg", ["Any melee spell attack you make with the hand, and any melee weapon attack made with a weapon held by it, deals an extra 2d8 cold damage on a hit.", "You are immune to disease and poison."], {replaces: ["conditionImmune"], gain: hand}),
	item("hand of vecna|xdmg", ["Any melee spell attack you make with the hand and any melee attack made with a weapon held by it deals an extra 2d8 Cold damage on a hit."], {gain: hand}),
];
const FIVE = ["Acid", "Cold", "Fire", "Lightning", "Poison"];
/** Already answered by \`aligned\` when the item was looked at. */
function evil (b: Build, o: Owner): boolean { const a = b.char.details.alignment; return a?.trim() ? /\bevil\b/i.test(a) : !!b.char.picks[`${o.id}:evil`]?.length; }
function ofFive (b: Build, o: Owner, id: string, what: string, ask: string, quote?: string): string[] {
	return b.pick({id: `${o.id}:${id}`, kind: "damage", title: `${o.src.label}: ${what}`, ask, count: 1, owner: o, options: FIVE.map(t => ({id: t.toLowerCase(), label: t})), swap: quote ? {count: 1, when: "rest", quote} : undefined});
}
function hand (b: Build, o: Owner): void { extra(b, o, {dice: "2d8", type: "Cold", when: "if the Hand of Vecna holds the weapon"}, x => x !== "unarmed" && isMelee(x)); }

// ---------------------------------------------------------------- weapons

const beheads = (uid: string, quote: string, dice: string): Rule => item(uid, [quote], {gain: (b, o) => extra(b, o, {dice, type: "Slashing", when: "on a roll of 20, if it can't lose a head"})});
/** Another form of the same rod, with dice of its own. */
const forms = (b: Build, o: Owner, likes: string[], plus: number, e: Omit<Extra, "from">): void => { for (const like of likes) { const w = asWeapon(b, o.ent, like, plus, like); if (w) extra(b, o, e, x => x !== "unarmed" && keyOf(x) === w._key); } };

const WEAPONS: Rule[] = [
	item("hazirawn|hotdq", ["Even if you aren't attuned to the sword, you gain a +1 bonus to attack and damage rolls made with this weapon.", "If you are not attuned to Hazirawn, you deal an extra 1d6 necrotic damage when you hit with the weapon.", "While you are attuned to this weapon, its bonus on attack and damage rolls increases to +2, and a hit deals an extra 2d6 necrotic damage (instead of 1d6)."], {
		gain: (b, o) => { const one = {label: `${o.src.label}, attuned`, value: 1, src: o.src}; hooks(b).hit.push(x => (mine(o)(x) ? one : null)); hooks(b).damage.push(x => (mine(o)(x) ? one : null)); extra(b, o, {dice: "2d6", type: "Necrotic"}); },
		unattuned: (b, o) => { const one = {label: o.src.label, value: 1, src: o.src}; hooks(b).hit.push(x => (mine(o)(x) ? one : null)); hooks(b).damage.push(x => (mine(o)(x) ? one : null)); extra(b, o, {dice: "1d6", type: "Necrotic"}); },
	}),
	item("blood spear|cos", ["Any creature can wield the spear, but only the character chosen by Kavan to wield it gains a +2 bonus to attack and damage rolls made with this magic weapon."], {gain: (b, o) => { if (!asked(b, o, "chosen", "chosen by Kavan?", "Only the one Kavan has chosen gets +2 to attack and damage rolls with it.", "Kavan has chosen me")) notNow(b, o.ent, "bonusWeapon"); }}),
	item("scourge of shadow|coa", ["While attuned to the Scourge of Shadow, you gain advantage on initiative rolls, and you add your Charisma and Dexterity modifiers to the roll.", "You may use either your Strength, Dexterity, or Charisma modifier for the attack and damage rolls (the same modifier must be used for both attack and damage).", "You're protected by a field of shadow that makes you resistant to radiant and necrotic damage.", "While in dim light or darkness you gain blindsight out to 60 feet and Dexterity (Stealth) checks are made with advantage."], {
		gain: (b, o) => {
			b.note("initiative", "Advantage", o.src);
			b.addResist("Radiant", o.src); b.addResist("Necrotic", o.src);
			b.note("checks", "Blindsight 60 feet while in dim light or darkness", o.src); b.note("skill:stealth", "Advantage while in dim light or darkness", o.src);
			hooks(b).ability.push(x => (mine(o)(x) ? {use: "cha", src: o.src} : null));
		},
		finish: (b, o) => { b.initiative.push({...b.modPart("cha"), src: o.src}); },
	}),
	item("staff of the forgotten one|toa", ["Your proficiency bonus to Intelligence (Arcana) and Intelligence (History) checks is doubled.", "You can wield the staff as a +3 quarterstaff that deals an extra 10 (3d6) necrotic damage on a hit."], {
		gain: (b, o) => { extra(b, o, {dice: "3d6", type: "Necrotic"}); b.defer(48, () => { for (const s of ["arcana", "history"]) b.expertSkill(s, o.src); }); },
	}),
	item("sword of zariel|bgdia", ["You sprout a beautiful pair of feathered wings that grant you a flying speed of 90 feet and the ability to hover."], {gain: (b, o) => b.moveFixed("Fly", 90, o.src)}),
	item("snicker-snack|wbtw", ["While attuned to Snicker-Snack, you have proficiency with greatswords, and you can use your Charisma modifier instead of your Strength modifier for attack and damage rolls made with the weapon.", "Such a creature instead takes an extra 6d8 slashing damage from the hit."], {
		early: (b, o) => b.trainWeapon(`greatsword|${b.coreSource}`, "Greatsword", o.src),
		gain: (b, o) => { hooks(b).ability.push(x => (mine(o)(x) ? {use: "cha", src: o.src} : null)); extra(b, o, {dice: "6d8", type: "Slashing", when: "on a roll of 20, if it can't lose a head"}); },
	}),
	beheads("blade of avernus|bgdia", "Such a creature instead takes an extra 6d8 slashing damage from the hit.", "6d8"),
	beheads("vorpal sword|dmg", "Such a creature instead takes an extra 6d8 slashing damage from the hit.", "6d8"),
	beheads("vorpal sword|xdmg", "Such a creature instead takes an extra 30 Slashing damage from the hit.", "30"),
	item("sunsword|cos", [], {holds: ["You gain a +2 bonus to attack and damage rolls made with this weapon, which deals radiant damage instead of slashing damage.", "When you hit an undead with it, that target takes an extra 1d8 radiant damage."]}),
	item("hammer of runic focus|bmt", [], {holds: ["While you're inside that area, your hammer glows with matching runes, and you gain a +3 bonus to attack and damage rolls made with this hammer."]}),
	item("duskcrusher|egw", ["While the radiant head is active, you gain a +2 bonus to attack and damage rolls made with this magic weapon, and attacks with the weapon deal radiant damage instead of bludgeoning damage."], {by: "It is only a weapon while the head is there, so its line on the sheet always has both"}),
	item("dyrrn's tentacle whip|erlw", ["You gain a +2 bonus to attack and damage rolls made with this magic whip, but attack rolls made against aberrations with this weapon have disadvantage."], {gain: (b, o) => onIt(b, o, o.ent, "Disadvantage against Aberrations")}),
	item("bloodshed blade|bgg", ["You can add your Constitution modifier (minimum of +1) to the damage rolls of attacks made with this weapon."], {replaces: ["bonusWeaponDamage"], gain: (b, o) => { hooks(b).damage.push(x => (mine(o)(x) ? {label: `Constitution modifier${b.mod("con") < 1 ? ", at least 1" : ""}`, value: Math.max(1, b.mod("con")), src: o.src} : null)); }}),
	item("gambler's blade|llk", ["Choose a magical bonus of +1 to +3.", "This sword gains that bonus to its attack and damage rolls.", "For each point of bonus you choose for the sword, you take a corresponding penalty (−1 to −3) to your death saving throws.", "You can change this magical bonus each day at dawn."], {
		gain: (b, o) => {
			const n = Number(b.pick({id: `${o.id}:stake`, kind: "list", title: `${o.src.label}: today's stake`, ask: "Choose its bonus. Your Death Saving Throws suffer by as much.", count: 1, owner: o, options: [1, 2, 3].map(x => ({id: String(x), label: `+${x}`, note: `−${x} to Death Saving Throws`})), swap: {count: 1, when: "rest", quote: "You can change this magical bonus each day at dawn."}})[0] ?? 0);
			if (!n) return;
			const p = {label: o.src.label, value: n, src: o.src};
			hooks(b).hit.push(x => (mine(o)(x) ? p : null)); hooks(b).damage.push(x => (mine(o)(x) ? p : null));
			b.note("death", `−${n}`, o.src);
		},
	}),
	...([["three keyholes dagger", ["You have a +1 bonus to attack rolls and damage rolls made with this magic weapon."]], ["ten keyholes dagger", ["Your bonus to attack rolls and damage rolls made with this magic weapon increases to +2."]], ["many keyholes dagger", ["Your bonus to attack rolls and damage rolls made with this magic weapon increases to +2.", "Your bonus to attack rolls and damage rolls made with this magic weapon increases to +3."]]] as [string, string[]][])
		.map(([n, q]) => item(`${n}|au`, q, {by: "The data gives each of the three daggers its own bonus", gain: (b, o) => onIt(b, o, o.ent, "Can turn into another weapon when you take the Attack action")})),
	item("lute of thunderous thumping|xdmg", ["If you're a Bard, you can use your Charisma modifier instead of your Strength modifier when making a melee attack roll with the lute, provided you sing or hum while making the attack."], {finish: (b, o) => {
		const more = b.mod("cha") - b.mod("str");
		if (more > 0 && [...b.classLevels.keys()].some(u => u.startsWith("bard|"))) onIt(b, o, o.ent, `${signed(more)} to hit while you sing or hum, because you may use Charisma`);
	}}),
	...["dmg", "xdmg"].map(s => item(`defender|${s}`, [s === "dmg" ? "The first time you attack with the sword on each of your turns, you can transfer some or all of the sword's bonus to your Armor Class, instead of using the bonus on any attacks that turn." : "The first time you attack with the weapon on each of your turns, you can transfer some or all of the weapon's bonus to your Armor Class."], {replaces: ["bonusAc"], gain: (b, o) => onIt(b, o, o.ent, "On each of your turns you may move some or all of its bonus to your Armor Class")})),
	item("sword of kas|dmg", ["when you use an action to attack with the sword, you can transfer some or all of its attack bonus to your Armor Class instead."], {gain: (b, o) => onIt(b, o, o.ent, "You may move some or all of its attack bonus to your Armor Class")}),
	item("sword of kas|xdmg", ["When you take an action to attack with the sword, you can transfer some or all of its attack bonus to your Armor Class instead."], {gain: (b, o) => onIt(b, o, o.ent, "You may move some or all of its attack bonus to your Armor Class")}),
	item("true-ice shards (dagger)|coa", ["When using the magic dagger, you gain a +3 bonus to your AC, as long as it is used as your offhand weapon, and it does 1d6 cold damage instead of its regular damage."], {
		replaces: ["bonusAc"], gain: (b, o) => b.acSometimes.push({label: `With ${o.src.label} in your other hand`, part: () => ({label: o.src.label, value: 3, src: o.src})}),
	}),
	item("ruby rod of asmodeus|coa", ["All damage dealt with it is converted to necrotic, and when you hit a good aligned creature, that creature takes an extra 2d12 necrotic damage."], {gain: (b, o) => { deals(b, o, "Necrotic"); extra(b, o, {dice: "2d12", type: "Necrotic", when: "against a good aligned creature"}); }}),
	item("witchlight vane|wbtw", ["In addition, the vane deals an extra 1d8 radiant damage on a hit."], {gain: (b, o) => extra(b, o, {dice: "1d8", type: "Radiant"})}),
	item("rod of lordly might|dmg", ["If you press button 1, the rod becomes a flame tongue as a fiery blade sprouts from the end opposite the rod's flanged head (you choose the type of sword)."], {gain: (b, o) => forms(b, o, ["longsword", "shortsword"], 0, {dice: "2d6", type: "Fire"})}),
	item("rod of lordly might|xdmg", ["the blade functions as a magic Longsword or Shortsword (your choice) that deals an extra 2d6 Fire damage on a hit."], {
		holds: ["transforming the rod into a magic Battleaxe that grants a +3 bonus to attack rolls and damage rolls made with it.", "transforming the rod into a magic Spear that grants a +3 bonus to attack rolls and damage rolls made with it."],
		gain: (b, o) => forms(b, o, ["longsword", "shortsword"], 0, {dice: "2d6", type: "Fire"}),
	}),
	item("warrior's passkey|bmt", ["While holding the key, you can use a bonus action to transform it into a magic longsword.", "You are considered proficient with the sword, and you have a +1 bonus to attack and damage rolls made with it."], {
		replaces: ["grantsProficiency"], gain: (b, o) => { asWeapon(b, o.ent, "longsword", 1); b.trainWeapon(o.ent.name.toLowerCase(), o.ent.name, o.src); },
	}),
	...["awakened", "exalted"].map(s => item(`infiltrator's key (${s})|egw`, [], {holds: ["While the key is in the form of a dagger, you gain a +1 bonus to attack and damage rolls made with it, and it returns to your hand immediately after it is used to make a ranged attack."]})),
	item("infiltrator's key (dormant)|egw", [], {replaces: ["bonusWeapon"], by: "Asleep, the key has no dagger form yet"}),
	item("bracer of flying daggers|wdh", ["As an action, you can pull up to two magic daggers from the bracer and immediately hurl them, making a ranged attack with each dagger."], {gain: (b, o) => { asWeapon(b, o.ent, "dagger", 0, "", "only thrown, up to two with one action"); }}),
	item("boomerang shield|bmt", ["You can make a ranged weapon attack with this magic shield.", "It has a normal range of 20 feet and a long range of 60 feet, and it uses your Strength or Dexterity for the attack roll (your choice).", "If you're proficient with shields, you are proficient with attacks made using this shield.", "On a hit, it deals 1d6 slashing damage."], {gain: (b, o) => {
		ownWeapon(b, o, {type: "R", property: ["T", "F"], range: "20/60", dmg1: "1d6", dmgType: "S"});
		if (!b.armor.has("shield")) b.weapons.delete(o.ent.name.toLowerCase());
	}}),
	item("arcane propulsion arm|erlw", ["The prosthetic is a magic melee weapon with which you're proficient."], {gain: (b, o) => b.trainWeapon(o.ent.name.toLowerCase(), o.ent.name, o.src)}),
	item("claws of the umber hulk|pota", ["You can use a claw as a melee weapon while wearing it.", "You have proficiency with it, and it deals 1d8 slashing damage on a hit (your Strength modifier applies to the attack and damage rolls, as normal)."], {replaces: ["grantsProficiency"], gain: (b, o) => ownWeapon(b, o, {type: "M", dmg1: "1d8", dmgType: "S"})}),
	...["+1", "+2", "+3"].map(n => item(`${n} moon sickle|tce`, ["When you cast a spell that restores hit points, you can roll a d4 and add the number rolled to the amount of hit points restored, provided you are holding the sickle."], {gain: (b, o) => b.note("spells", "+1d4 Hit Points when a spell of yours heals, while you hold it", o.src)})),
	item("niko's mace|uthftlh", ["While holding the Mace, you can expend 1 of its charges to cast Summon Celestial (+9 to hit with spell attacks)."], {replaces: ["bonusWeaponAttack"], by: "The +9 belongs to the summoned Celestial's spell, not to the mace"}),
	item("orcsplitter|pota", ["You can't be surprised by orcs while you're not incapacitated.", "You and any of your friends within 30 feet of you can't be frightened while you're not incapacitated."], {gain: (b, o) => { b.note("initiative", "Orcs can't surprise you", o.src); b.addDefense("condition", "Frightened", o.src, "while you aren't Incapacitated"); }}),
	item("bow of melodies|bmt", ["If you're proficient in Performance, you gain a +1 bonus to the attack roll.", "If you have expertise in Performance, you gain a +2 bonus instead.", "On a hit, the target takes extra thunder damage equal to your Charisma modifier."], {finish: (b, o) => {
		const s = b.skills.get("performance"), n = s?.expert ? 2 : s ? 1 : 0, cha = b.mod("cha");
		if (n) onIt(b, o, o.ent, `+${n} to hit with the Melody of Precision`);
		if (cha > 0) onIt(b, o, o.ent, `${cha} extra Thunder damage with the Melody of Reverberation`);
	}}),
	item("canian fork|coa", ["You're also vulnerable to radiant damage and each time you receive magical healing, you must make a DC 15 Constitution saving throw."], {gain: (b, o) => b.addDefense("vulnerable", "Radiant", o.src)}),
	item("doomhammer|wow", ["While your Rage is active, your Speed is doubled, and you can take an extra Attack action (one attack only) on each of your turns."], {gain: (b, o) => b.note("speed", "Doubled while your Rage is active", o.src)}),
];

// ---------------------------------------------------------------- worn and carried

const WORN: Rule[] = [
	...both("bracers of archery", ["While wearing these bracers, you have proficiency with the longbow and shortbow, and you gain a +2 bonus to damage rolls on ranged attacks made with such weapons."], ["While wearing these bracers, you have proficiency with the Longbow and Shortbow, and you gain a +2 bonus to damage rolls made with such weapons."], {
		replaces: ["bonusWeaponDamage", "grantsProficiency"],
		early: (b, o) => { for (const w of ["Longbow", "Shortbow"]) b.trainWeapon(`${w.toLowerCase()}|${b.coreSource}`, w, o.src); },
		gain: (b, o) => { hooks(b).damage.push(x => (["longbow", "shortbow"].includes(weaponName(x)) ? {label: o.src.label, value: 2, src: o.src} : null)); },
	}),
	item("butcher's bib|egw", ["Your weapon attacks that deal slashing damage score a critical hit on a roll of 19 or 20 on the d20."], {replaces: ["critThreshold"], gain: (b, o) => { hooks(b).notes.push(x => (x.dmgType === "S" ? {on: "attack", text: "Critical Hit on a roll of 19 to 20", from: o.src} : null)); }}),
	...both("demon armor", ["the armor's clawed gauntlets turn unarmed strikes with your hands into magic weapons that deal slashing damage, with a +1 bonus to attack and damage rolls and a damage die of 1d8."], ["the armor's clawed gauntlets allow your Unarmed Strikes to deal 1d8 Slashing damage instead of the usual Bludgeoning damage, and you gain a +1 bonus to the attack and damage rolls of your Unarmed Strikes."], {
		replaces: ["bonusWeapon"], gain: (b, o) => { hooks(b).unarmed.push({dice: "1d8", type: "Slashing", src: o.src}); hooks(b).fists.push({label: o.src.label, value: 1, src: o.src}); },
	}),
	item("wyrmreaver gauntlets|bgg", ["While you are wearing these gauntlets, your unarmed strike deals an additional 1d6 force damage on a hit.", "whenever you finish a long rest, choose one of the following damage types: acid, cold, fire, lightning, or poison.", "You have resistance to the chosen damage type until you finish another long rest."], {
		replaces: ["resist"], gain: (b, o) => {
			extra(b, o, {dice: "1d6", type: "Force"}, x => x === "unarmed");
			for (const t of ofFive(b, o, "resist", "resistance", "Choose the damage type you resist until your next Long Rest.", "whenever you finish a long rest, choose one of the following damage types: acid, cold, fire, lightning, or poison.")) b.addResist(cap(t), o.src);
		},
	}),
	item("living gloves|erlw", ["While attuned to these gloves, you gain one of the following proficiencies (your choice when you attune to the gloves):", "When you make an ability check using the chosen proficiency, you add double your proficiency bonus to the check, instead of your normal proficiency bonus."], {
		replaces: ["grantsProficiency"], gain: (b, o) => b.defer(23, () => {
			const tools = [b.db.get("item", `thieves' tools|${b.coreSource}`), ...b.toolList("AT"), ...b.toolList("INS")].filter(x => !!x);
			const [got] = b.pick({id: `${o.id}:proficiency`, kind: "skillOrTool", title: `${o.src.label}: proficiency`, ask: "Choose what the gloves are good at. Your Proficiency Bonus counts twice there.", count: 1, owner: o, options: [...b.skillOptions(["sleight of hand"]).map(x => ({...x, id: `skill:${x.id}`, blocked: undefined})), ...b.toolOptions(tools).map(x => ({...x, id: `tool:${x.id}`, blocked: undefined}))]});
			if (!got) return;
			const name = got.slice(got.indexOf(":") + 1);
			if (got.startsWith("skill:")) { b.trainSkill(name, o.src); b.expertSkill(name, o.src); } else { b.trainTool(b.toolUid(name), o.src); const t = b.tools.get(name); if (t) t.expert ??= o.src; }
		}),
	}),
	...([["dormant", 1, ["You gain a +1 bonus to AC while wearing the jewel."]], ["awakened", 2, ["You gain a +1 bonus to AC while wearing the jewel.", "The bonus that the jewel confers to your AC increases to +2."]], ["exalted", 3, ["You gain a +1 bonus to AC while wearing the jewel.", "The bonus that the jewel confers to your AC increases to +2.", "The bonus that the jewel confers to your AC increases to +3."]]] as [string, number, string[]][])
		.map(([s, n, q]) => item(`jewel of three prayers (${s})|crcotn`, q, {replaces: ["bonusAc"], holds: s === "exalted" ? ["You gain the ability to breathe water, and you gain a swimming speed equal to your walking speed."] : undefined, gain: (b, o) => { b.acBonus.push({value: n, src: o.src, when: () => true}); }})),
	...([["dormant", 1], ["awakened", 2], ["exalted", 3]] as [string, number][]).map(([s, n]) => item(`hide of the feral guardian (${s})|egw`, ["While you are transformed by an effect that replaces any of your game statistics with those of another creature, you have a +1 bonus to melee attack and damage rolls, and you retain the benefits of this armor.",
		...n > 1 ? ["your bonus to melee attack and damage rolls increases by 1 (to +2)."] : [], ...n > 2 ? ["your bonus to melee attack and damage rolls increases by 1 (to +3)."] : []], {replaces: ["bonusWeapon"], gain: (b, o) => b.note("attack", `+${n} to melee attack and damage rolls while you are transformed into another creature, and the armor still protects you`, o.src)})),
	...both("cloak of the bat", ["In an area of dim light or darkness, you can grip the edges of the cloak with both hands and use it to fly at a speed of 40 feet."], ["In an area of Dim Light or Darkness, you can grip the edges of the cloak and use it to gain a Fly Speed of 40 feet."], {gain: (b, o) => b.note("speed", "Fly 40 feet in dim light or darkness, while you hold the cloak's edges", o.src)}),
	item("eyes of minute seeing|xdmg", ["your vision improves significantly out to a range of 1 foot, granting you Darkvision within that range and Advantage on Intelligence (Investigation) checks made to examine something within that range."], {gain: (b, o) => b.note("skill:investigation", "Advantage to examine something within 1 foot, where you also have Darkvision", o.src)}),
	item("fish suit|aag", ["While worn, it enables you to breathe in an airless environment and renders you immune to the harmful effects of any gas that surrounds you.", "The suit also grants you a swimming speed equal to your walking speed while underwater, or a flying speed equal to your walking speed in an environment with no gravity."], {
		gain: (b, o) => { b.addDefense("immune", "Harmful effects of any gas around you", o.src); b.moveAs("Swim", 1, o.src); b.note("speed", "Fly as fast as you walk where there is no gravity", o.src); },
	}),
	item("ventilating lungs|erlw", ["you have advantage on saving throws against harmful gases such as those created by a cloudkill spell, a stinking cloud spell, inhaled poisons, and gaseous breath weapons."], {gain: (b, o) => b.note("saves", "Advantage on saving throws against harmful gases", o.src)}),
	item("loadstone|tftyp", ["Until the curse is broken with remove curse or similar magic, your speed is reduced by 5 feet, and your maximum load and maximum lift capacities are halved."], {gain: (b, o) => { if (asked(b, o, "curse", "its curse", "It wakes when you Dash or Disengage with the stone on you.", "The curse has woken")) b.moreSpeed(-5, o.src); }}),
	item("shield of the tortoise|bmt", ["Your speed is halved.", "When you roll initiative, treat the roll on your d20 as a 1.", "You can't change your initiative by any means."], {
		gain: (b, o) => b.note("initiative", "Your d20 counts as a 1, and nothing can change your initiative", o.src),
		finish: (b, o) => { const now = b.speed.reduce((t, p) => t + p.value, 0); b.speed.push({label: `${o.src.label}: halved`, value: Math.floor(now / 2) - now, src: o.src}); },
	}),
	item("chronolometer|ai", ["The first time you attune to the chronolometer, you choose one language you don't know.", "You subsequently know that language while attuned to the device."], {gain: (b, o) => b.askLanguage(`${o.id}:language`, ["standard", "exotic", "rare"], 1, o)}),
	item("netherese ring of protection|pabtso", ["The wearer receives a +4 bonus to saving throws or checks made to avoid dropping or being disarmed of any item held in that hand."], {gain: (b, o) => b.note("saves", "+4 to saving throws and checks to avoid dropping or being disarmed of what that hand holds", o.src)}),
	item("scholar's anchoring bangle|au", ["When you take the Study action and make an Intelligence check using a skill in which you have proficiency, you can treat a d20 roll of 9 or lower as a 10."], {gain: (b, o) => b.note("checks", "A d20 roll of 9 or lower counts as a 10 when you take the Study action with a skill you are proficient in", o.src)}),
	item("talisman of the sphere|dmg", ["When you make an Intelligence (Arcana) check to control a sphere of annihilation while you are holding this talisman, you double your proficiency bonus on the check."], {gain: (b, o) => b.note("skill:arcana", "Twice your Proficiency Bonus to control a sphere of annihilation", o.src)}),
	...([["talisman of pure good", "If you are a good cleric or paladin, you can use the talisman as a holy symbol, and you gain a +2 bonus to spell attack rolls while you wear or hold it.", "good"], ["talisman of ultimate evil", "If you are an evil cleric or paladin, you can use the talisman as a holy symbol, and you gain a +2 bonus to spell attack rolls while you wear or hold it.", "evil"]] as [string, string, "good" | "evil"][])
		.map(([n, q, how]) => item(`${n}|dmg`, [q], {replaces: ["bonusSpellAttack"], gain: (b, o) => { if ([...b.classLevels.keys()].some(u => /^(?:cleric|paladin)\|/.test(u)) && aligned(b, o, how)) b.spellAttack.push({label: o.src.label, value: 2, src: o.src}); }})),
	item("staff of light and shadow|wow", ["While attuned to the staff, you can switch the staff from one state to the other at dawn.", "While attuned to the staff, you have Resistance to Necrotic damage.", "While attuned to the staff, you have Resistance to Radiant Damage."], {replaces: ["resist"], gain: (b, o) => {
		const [now] = b.pick({id: `${o.id}:state`, kind: "list", title: `${o.src.label}: its state`, ask: "At dawn you may switch the staff between its two states.", count: 1, owner: o, options: [{id: "Necrotic", label: "Anathema", note: "Resistance to Necrotic damage"}, {id: "Radiant", label: "Benediction", note: "Resistance to Radiant damage"}], swap: {count: 1, when: "rest", quote: "While attuned to the staff, you can switch the staff from one state to the other at dawn."}});
		if (now) b.addResist(now, o.src);
	}}),
	item("staff of light and shadow (anathema)|wow", [], {holds: ["While attuned to the staff, you have Resistance to Necrotic damage."]}),
	item("staff of light and shadow (benediction)|wow", ["While attuned to the staff, you have Resistance to Radiant Damage."], {gain: (b, o) => b.addResist("Radiant", o.src)}),
	item("gavel of the venn rune|skt", ["At the start of every combat, attack rolls against you have disadvantage before the start of your first turn, provided that the gavel is on your person."], {gain: (b, o) => b.note("ac", "Attack rolls against you have Disadvantage until your first turn of a fight starts", o.src)}),
	item("mind carapace armor|vgm", ["Only one creature can attune to it: either a specific mind flayer or one of its thralls.", "To its intended wearer, the armor grants advantage on Intelligence, Wisdom, and Charisma saving throws and makes its wearer immune to the frightened condition."], {gain: (b, o) => {
		for (const a of ["int", "wis", "cha"]) b.note(`save:${a}`, "Advantage", o.src);
		b.addDefense("condition", "Frightened", o.src);
	}}),
	...["studious", "resistant", "all-seeing"].map(s => item(`${s} blade of the guardian|au`, ["Each subject has Advantage on its Initiative rolls.", ...s === "studious" ? [] : ["The DM chooses Fire as the damage type it grants Resistance to, since that's thematically appropriate."]], {
		gain: (b, o) => { b.note("initiative", "Advantage while the weapon is within your reach", o.src); if (s !== "studious") b.addResist("Fire", o.src, "while the weapon is within your reach"); },
	})),
	item("talarith|bam", ["While the reigar wears the talarith, any weapon wielded by the reigar deals an extra 1d6 force damage when it hits."], {gain: (b, o) => extra(b, o, {dice: "1d6", type: "Force", when: "if you are a reigar"}, x => x !== "unarmed")}),
	item("gloves of soul catching|cm", ["After making a successful unarmed strike while wearing these gloves, you can use the gloves to deal an extra 2d10 force damage to the target, and you regain a number of hit points equal to the force damage dealt."], {gain: (b, o) => extra(b, o, {dice: "2d10", type: "Force", when: "with the gloves, and you regain as many Hit Points"}, x => x === "unarmed")}),
	item("blood fury tattoo|tce", ["When you hit a creature with a weapon attack, you can expend a charge to deal an extra 4d6 necrotic damage to the target, and you regain a number of hit points equal to the necrotic damage dealt."], {gain: (b, o) => extra(b, o, {dice: "4d6", type: "Necrotic", when: "for 1 charge, and you regain as many Hit Points"}, x => x !== "unarmed")}),
	item("maddgoth's helm|wdmm", ["While you wear this helm and are inside Maddgoth's castle, on its roof, or in its courtyard, you have immunity to all damage."], {replaces: ["immune"], gain: (b, o) => b.addDefense("immune", "All damage", o.src, "in, on or in front of Maddgoth's castle")}),
	item("quarterstaff of the acrobat|xdmg", [], {replaces: ["bonusAc"], holds: ["While holding this weapon, you have Advantage on Dexterity (Acrobatics) checks."], by: "The +5 to Armor Class is a Reaction against one attack"}),
	item("travel alchemical kit|ai", ["You gain proficiency with a poisoner's kit as part of this upgrade."], {replaces: ["grantsProficiency"], gain: (b, o) => b.trainTool(`poisoner's kit|${b.coreSource}`, o.src)}),
	...["+1", "+2", "+3"].map(n => item(`${n} all-purpose tool|tce`, ["Whatever form the tool takes, you are proficient with it."], {gain: (b, o) => b.note("checks", "You are proficient with whatever artisan's tool it has become", o.src)})),
	item("manifold tool|efa", ["Whatever form the tool takes, you have proficiency with it when you use it."], {replaces: ["grantsProficiency"], gain: (b, o) => b.note("checks", "You are proficient with whatever tool it has become", o.src)}),
];

// ---------------------------------------------------------------- numbers of the data that aren't there all the time

/** The data lists what an item can ever give. Its sentence says that this is for minutes, for somebody else, or only after something has happened. */
const passing = (uid: string, fields: string[], ...quotes: string[]): Rule => item(uid, quotes, {replaces: fields, by: "The data lists it as if it were always there; the sentence says when it is"});
const PASSING: Rule[] = [
	passing("amethyst lodestone|ftd", ["modifySpeed"], "For the duration, you gain a flying speed equal to your walking speed, and you can hover."),
	passing("boots of speed|dmg", ["modifySpeed"], "If you do, the boots double your walking speed, and any creature that makes an opportunity attack against you has disadvantage on the attack roll."),
	passing("boots of speed|xdmg", ["modifySpeed"], "If you do, the boots double your Speed, and any creature that makes an Opportunity Attack against you has Disadvantage on the attack roll."),
	passing("crown of whirling comets|bmt", ["modifySpeed"], "For the duration, you gain a flying speed equal to your walking speed, and you can hover."),
	passing("eagle whistle|tftyp", ["modifySpeed"], "While you blow an eagle whistle continuously, you can fly twice as fast as your walking speed."),
	passing("medal of the conch|crcotn", ["modifySpeed"], "When you use an action to rub this medal, you gain a swimming speed equal to your walking speed for 1 hour."),
	passing("nimbus coronet|bgg", ["modifySpeed", "resist"], "While in cloud form, you have a flying speed of 60 feet and resistance to bludgeoning, piercing, and slashing damage."),
	passing("winged boots|xdmg", ["modifySpeed"], "While wearing the boots, you can take a Magic action to expend 1 charge, gaining a Fly Speed of 30 feet for 1 hour."),
	passing("wings of flying|dmg", ["modifySpeed"], "This turns the cloak into a pair of bat wings or bird wings on your back for 1 hour or until you repeat the command word as an action."),
	passing("wings of flying|xdmg", ["modifySpeed"], "The wings lasts for 1 hour or until you end the effect early as a Magic action."),
	passing("wingwear|pota", ["modifySpeed"], "While you wear the suit, you can use a bonus action and expend 1 charge to gain a flying speed of 30 feet until you land."),
	passing("pennant of the vind rune|skt", ["modifySpeed"], "You gain a bonus to speed of 5 feet while you wear the armor"),
	passing("banner of the krig rune|skt", ["bonusAc", "bonusWeaponAttack", "conditionImmune"], "This benefit lasts for 10 minutes or until the banner is furled."),
	passing("armor of invulnerability|xdmg", ["immune"], "You can take a Magic action to give yourself Immunity to Bludgeoning, Piercing, and Slashing damage for 10 minutes or until you are no longer wearing the armor."),
	passing("platinum scarf|ftd", ["immune", "bonusAc"], "For 1 hour or until you dismiss it (no action required), the scale becomes a +1 shield, which you or another creature can use."),
	passing("shield of the blazing dreadnought|bgg", ["immune"], "You can use a bonus action to activate the shield, causing glowing lava to flow through the shield's grooves for 1 minute."),
	...["dormant", "awakened", "exalted"].map(s => passing(`stormgirdle (${s})|egw`, ["immune"], "You have immunity to lightning damage and thunder damage.")),
	passing("rod of alertness|dmg", ["bonusAc", "bonusSavingThrow"], "While in that bright light, you and any creature that is friendly to you gain a +1 bonus to AC and saving throws and can sense the location of any invisible hostile creature that is also in the bright light."),
	passing("rod of alertness|xdmg", ["bonusAc", "bonusSavingThrow"], "While in that Bright Light, you and your allies gain a +1 bonus to Armor Class and saving throws and can sense the location of any Invisible creature that is also in the Bright Light."),
	passing("flying chariot|mot", ["bonusAc"], "The chariot's riders and creatures pulling the chariot gain a +1 bonus to their AC."),
	passing("tasha's creeping keelboat|ditlcot", ["bonusAc"], "The boat moves according to your spoken directions while you are riding it, and creatures of your choice gain a +1 bonus to their Armor Class while on the boat."),
	passing("war horn of valor|bgg", ["bonusAc"], "You and all affected creatures gain a +1 bonus to AC until the start of your next turn."),
	passing("gauntlets of rage|coa", ["conditionImmune"], "While furious, you can't cast spells, can't verbally communicate, and are immune to the charmed and frightened conditions."),
	passing("ghost step tattoo|tce", ["conditionImmune", "resist"], "As a bonus action while the tattoo is on your skin, you can expend 1 of the tattoo's charges to become incorporeal until the end of your next turn."),
	passing("glowrune pigment|bgg", ["conditionImmune"], "The painted creature is immune to being knocked prone and has advantage on Strength and Constitution saving throws."),
	passing("ring of red fury|crcotn", ["conditionImmune"], "As a bonus action, you can use the ring to gain the following benefits, which last for 1 minute or until you are incapacitated:"),
	passing("elemental essence shard (earth)|tce", ["resist"], "You gain resistance to a damage type of your choice until the start of your next turn."),
	passing("moon card|bmt", ["resist"], "For that duration, you have resistance to bludgeoning, piercing, and slashing damage, and when you hit a target with a weapon or an unarmed strike, the target takes an extra 1d6 force damage."),
	passing("staff of the spirit aegis|aud", ["resist"], "The creatures have Resistance to Cold, Necrotic, and Psychic damage, and they have Advantage on saving throws to avoid or end the Frightened condition."),
	passing("glimmering moonbow|bmt", ["resist"], "While semi-incorporeal, you have resistance to bludgeoning, piercing, and slashing damage."),
	passing("ruidium shield|crcotn", ["bonusAc"], "If the Apotheon is killed or redeemed, all the ruidium in Exandria is destroyed instantly, and a ruidium shield becomes a +2 shield."),
	passing("ruidium armor|crcotn", ["bonusAc"], "If the Apotheon is killed or redeemed, all the ruidium in Exandria is destroyed instantly, and ruidium armor becomes +1 armor."),
	passing("ruidium weapon|crcotn", ["bonusWeapon"], "If the Apotheon is killed or redeemed, all the ruidium in Exandria is destroyed instantly, and a ruidium weapon becomes a +2 weapon."),
	passing("fate cutter shears|bmt", ["critThreshold"], "Until the target finishes a long rest, attack rolls against it score a critical hit on a roll of 19 or 20 on the d20."),
	passing("shield of the uven rune|wdmm", ["bonusWeapon"], "It has the properties of a +1 weapon."),
];

/** Found when every sentence of a magic item that mentions something the sheet counts was read (2026-12-28). */
const ALSO: Rule[] = [
	item("shield of the silver dragon|cos", ["granting a +2 bonus to initiative if the bearer isn't incapacitated."], {gain: (b, o) => { b.initiative.push({label: o.src.label, value: 2, src: o.src}); }}),
	// Weapons the text only calls "this +1 shortsword"
	item("prying blade|xmts", ["this +1 shortsword grants its wielder advantage on Strength (Athletics) checks to climb or to escape while restrained."], {gain: (b, o) => { asWeapon(b, o.ent, "shortsword", 1); b.note("skill:athletics", "Advantage to climb, or to escape while restrained", o.src); }}),
	item("pirate's cutlass|xmts", ["This +1 shortsword is a terrifying weapon with a serrated edge."], {gain: (b, o) => { asWeapon(b, o.ent, "shortsword", 1); }}),
	item("dowsing dagger|xmts", ["this +1 dagger can detect the presence of fresh water within 200 feet of the wielder."], {gain: (b, o) => { asWeapon(b, o.ent, "dagger", 1); }}),
	// Damage of another kind
	item("thunderbuss|bgg", ["It requires no ammunition, its damage is thunder instead of piercing, and it doesn't have the loading property."], {gain: (b, o) => deals(b, o, "Thunder")}),
	item("lucent destroyer|bgg", ["It requires no ammunition, its damage is radiant instead of piercing, and it doesn't have the loading property."], {gain: (b, o) => deals(b, o, "Radiant")}),
	item("energy bow|xdmg", ["An arrow produced by this weapon deals Force damage instead of Piercing damage on a hit"], {gain: (b, o) => deals(b, o, "Force")}),
	// More damage that isn't always there
	item("mind blade|vgm", ["In the hands of its intended wielder, the mind blade is a magic weapon that deals an extra 2d6 psychic damage to any target it hits."], {gain: (b, o) => extra(b, o, {dice: "2d6", type: "Psychic", when: "if the blade was made for you"})}),
	item("rakdos riteknife|ggr", ["For each soul imprisoned in the dagger, your attacks with it deal an extra 1d4 necrotic damage on a hit."], {gain: (b, o) => {
		const [n] = b.pick({id: `${o.id}:souls`, kind: "list", title: `${o.src.label}: souls`, ask: "How many souls are imprisoned in the dagger?", count: 1, optional: true, owner: o, options: [1, 2, 3, 4, 5].map(x => ({id: String(x), label: `${x} ${x === 1 ? "soul" : "souls"}`, note: `${x}d4 Necrotic on every hit`}))});
		if (n) extra(b, o, {dice: `${n}d4`, type: "Necrotic"});
	}}),
	item("dragontooth dagger|rot", ["Against enemies of the Cult of the Dragon, the dagger's bonus to attack and damage rolls increases to 2, and the extra acid damage increases to 2d6."], {gain: (b, o) => { extra(b, o, {dice: "2d6", type: "Acid", when: "against enemies of the Cult of the Dragon", instead: true}); onIt(b, o, o.ent, "Another +1 to hit and to damage against enemies of the Cult of the Dragon"); }}),
	item("winter's dark bite|hftt", ["But when used against a thessalhydra, it works as a +3 greatsword.", "While in the Upside Down, it works as a +4 greatsword."], {gain: (b, o) => onIt(b, o, o.ent, "+3 instead of +1 against a thessalhydra, and +4 in the Upside Down")}),
	item("hew|lmop", ["This +1 battleaxe deals maximum damage when the wielder hits a plant creature or an object made of wood."], {gain: (b, o) => { onIt(b, o, o.ent, "Maximum damage to plant creatures and things made of wood"); }}),
	item("hew|pabtso", ["Hew is a +1 battleaxe that deals maximum damage when the wielder attacks a Plant creature or an object made of wood."], {gain: (b, o) => { onIt(b, o, o.ent, "Maximum damage to Plant creatures and things made of wood"); }}),
	item("mace of smiting|dmg", ["The bonus increases to +3 when you use the mace to attack a construct."], {gain: (b, o) => onIt(b, o, o.ent, "+3 instead of +1 against a construct")}),
	item("mace of smiting|xdmg", ["The bonus increases to +3 when you use the weapon to attack a Construct."], {gain: (b, o) => onIt(b, o, o.ent, "+3 instead of +1 against a Construct")}),
	// Rolls that are better or worse at times
	item("whelm|dmg", ["This causes you to have disadvantage on attack rolls, saving throws, and ability checks while you can see the daytime sky."], {gain: (b, o) => { for (const x of ["attack", "saves", "checks"]) b.note(x, "Disadvantage while you can see the daytime sky", o.src); }}),
	item("shard of the ise rune|skt", ["you have advantage on Dexterity (Stealth) checks made while in snowy terrain."], {gain: (b, o) => b.note("skill:stealth", "Advantage in snowy terrain", o.src)}),
	item("bob|toa", ["grants its bearer advantage on Strength (Athletics) checks made to swim."], {gain: (b, o) => b.note("skill:athletics", "Advantage to swim", o.src)}),
	item("finder's goggles|erlw", ["When you make a Wisdom (Insight) check, you can roll a d4 and add the number rolled to the check."], {gain: (b, o) => b.note("skill:insight", "Add 1d4", o.src)}),
	item("uncommon glamerweave|erlw", ["When you make a Charisma (Performance) or Charisma (Persuasion) check while wearing the glamerweave, you can roll a d4 and add the number rolled to the check."], {gain: (b, o) => { for (const s of ["performance", "persuasion"]) b.note(`skill:${s}`, "Add 1d4", o.src); }}),
];

export const ITEMS: Rule[] = [...BOOKS, ...SCORES, ...WEAPONS, ...WORN, ...PASSING, ...ALSO];
