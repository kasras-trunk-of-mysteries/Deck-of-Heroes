// Castings without a spell slot whose limit isn't one spell once per rest: shared between several spells, tied to a phase, a condition or another pool.
// Everything plainer is read from the text by derive/free.ts.
import {cap, num, sum, type GrantedSpell} from "../model.ts";
import type {Build, Owner, Rule} from "../derive/build.ts";
import {payWith, sameRoot} from "../derive/free.ts";
import {matches} from "../derive/spellfilter.ts";
import {textBits} from "../text.ts";
import {cls, feat, least1, level, option, sub} from "./kit.ts";
import {table} from "./subclasses.ts";

const LONG = "Long Rest";
const gift = (uid: string, quotes: string[], r: Partial<Rule>): Rule => ({kind: "reward", uid, quotes, ...r});
const pool = (o: Owner, name = o.src.label): string => `${o.id}:${name.toLowerCase()}`;
/** Spells with a level that the hero has ready, from anywhere. */
const ready = (b: Build, ok: (s: GrantedSpell) => boolean = () => true): GrantedSpell[] => b.spells.filter(s => s.ent.level > 0 && s.how !== "book" && s.how !== "ritual" && ok(s));
/** A spell the hero can cast through this feature only. */
const only = (b: Build, o: Owner, name: string, more: Partial<GrantedSpell>): void => { const uid = b.spellUid(name); if (b.db.get("spell", uid)) b.addSpell({uid, how: "innate", ability: o.ability ?? b.castingAbility(o), from: o.src, ...more}); };
const channel = (b: Build): string | undefined => b.resources.find(r => r.name === "Channel Divinity")?.id;
/** The hero's uses of another feature are known once every feature is done. */
const last = (b: Build, run: () => void): void => b.onFinish(() => b.onFinish(run));

/** The moon of a Lunar sorcerer: which spells and schools belong to which phase, read from the features' own table and list. */
const PHASE = ["Full Moon", "New Moon", "Crescent Moon"];
const phaseId = (name: string): string => name.toLowerCase().replace(" ", "-");
function moon (b: Build, o: Owner): void {
	const n = level(b, o), first = table(o.ent.entries, "Sorcerer Level").find(r => r[0] === "1st")!;
	const lines = (feature: string, at: number, name: string): string => (n < at ? "" : textBits(b.db.all("subclassFeature").find(f => f.name === feature && f.subclassSource === o.ent.subclassSource && f.subclassShortName === o.ent.subclassShortName && f.level === at)?.entries).filter(x => x.head.at(-1) === name).map(x => x.text).join(" "));
	const boost = b.features.find(f => f.name === "Waxing and Waning"), points = b.resources.find(r => r.name === "Sorcery Points")?.id;
	b.phases.push({
		id: `${o.cls}:moon`, name: "Moon phase", from: o.src, back: LONG,
		options: PHASE.map((name, i) => ({id: phaseId(name), label: name, gives: [
			`${cap(first[i + 1])} once without a spell slot`,
			...(n >= 6 ? [`Metamagic costs 1 Sorcery Point less on ${lines("Lunar Boons", 6, name).replace(/^\w/, c => c.toLowerCase())}`] : []),
			...(n >= 14 ? [lines("Lunar Empowerment", 14, name)] : []),
			...(n >= 18 ? [lines("Lunar Phenomenon", 18, name)] : []),
		]})),
		// "As a bonus action, you can spend 1 sorcery point to change your current Lunar Embodiment phase to a different one."
		...(boost && points && {change: {pool: points, n: 1, label: "1 Sorcery Point", when: "as a Bonus Action"}}),
	});
	const spell = (i: number): GrantedSpell[] => ready(b, s => s.ent.name.toLowerCase() === first[i + 1].toLowerCase() && sameRoot(o, s));
	for (const [i, name] of PHASE.entries()) if (n >= 6) for (const s of spell(i)) s.free = {max: num(1, "Uses", o.src), back: LONG, phase: phaseId(name)};
		else payWith(b, o, spell(i), pool(o, MOON), "With your moon phase", {phase: phaseId(name)});
}
const MOON = "Moon phase spell without a slot";

/** "Once you use this feature": casting Command starts it, and while it lasts Command is free. */
const majesty = (s: "phb" | "xphb", quotes: string[]): Rule => sub(`bard|${s}`, s === "phb" ? "glamour|xge" : "glamour|xphb", 6, "mantle of majesty", quotes, {
	casts: true, uses: (_b, o) => [{max: num(1, "Uses", o.src), back: LONG}],
	finish: (b, o) => {
		if (!ready(b, s => s.ent.name === "Command" && sameRoot(o, s)).length) only(b, o, "command", {});
		const mine = ready(b, s => s.ent.name === "Command" && sameRoot(o, s));
		payWith(b, o, mine, pool(o), "With Mantle of Majesty");
		for (const x of mine) x.use = "While Mantle of Majesty lasts";
	},
});


export const FREECASTS: Rule[] = [
	sub("sorcerer|phb", "lunar|dsotdq", 1, "lunar embodiment", ["Whenever you finish a long rest, you can choose what lunar phase manifests its power through your magic: Full Moon, New Moon, or Crescent Moon.", "While in the chosen phase, you can cast one 1st-level spell of the associated phase in the Lunar Spells table once without expending a spell slot."], {
		casts: true, uses: (b, o) => (level(b, o) < 6 ? [{name: MOON, max: num(1, "Uses", o.src), back: LONG}] : []), finish: (b, o) => last(b, () => moon(b, o)),
	}),
	sub("sorcerer|phb", "lunar|dsotdq", 6, "waxing and waning", ["As a bonus action, you can spend 1 sorcery point to change your current Lunar Embodiment phase to a different one.", "You can now cast one 1st-level spell from each lunar phase of the Lunar Spells table once without expending a spell slot, provided your current phase is the same as the lunar phase spell."], {casts: true, uses: () => [], by: "Lunar Embodiment sets up the phases"}),
	sub("druid|xphb", "land|xphb", 6, "natural recovery", ["You can cast one of the level 1+ spells that you have prepared from your Circle Spells feature without expending a spell slot, and you must finish a Long Rest before you do so again.", "The spell slots can have a combined level that is equal to or less than half your Druid level (round up), and none of them can be level 6+."], {
		casts: true, uses: (_b, o) => [{name: "Circle spell without a slot", max: num(1, "Uses", o.src), back: LONG}, {name: "Recover spell slots", max: num(1, "Uses", o.src), back: LONG}],
		finish: (b, o) => {
			b.show(o, {label: "Combined slot levels", num: num(Math.ceil(level(b, o) / 2), "Half your Druid level, rounded up")});
			payWith(b, o, ready(b, s => sameRoot(o, s)), pool(o, "Circle spell without a slot"), "With Natural Recovery");
		},
	}),
	majesty("phb", ["As a bonus action, you cast command, without expending a spell slot, and you take on an appearance of unearthly beauty for 1 minute or until your concentration ends (as if you were concentrating on a spell).", "During this time, you can cast command as a bonus action on each of your turns, without expending a spell slot."]),
	majesty("xphb", ["As a Bonus Action, you cast Command without expending a spell slot, and you take on an unearthly appearance for 1 minute or until your Concentration ends.", "During this time, you can cast Command as a Bonus Action without expending a spell slot."]),
	sub("cleric|phb", "knowledge|phb", 6, "channel divinity: read thoughts", ["During that time, you can use your action to end this effect and cast the suggestion spell on the creature without expending a spell slot."], {casts: true, finish: (b, o) => only(b, o, "suggestion", {use: "Ends Read Thoughts"})}),
	sub("cleric|xphb", "knowledge|frhof", 3, "mind magic", ["Choose one spell from the Divination school on the Knowledge Domain Spells table that you have prepared.", "As part of that action, you cast that spell without expending a spell slot or needing Material components."], {
		casts: true, finish: (b, o) => last(b, () => { const id = channel(b); if (id) payWith(b, o, ready(b, s => s.ent.school === "D" && sameRoot(o, s)), id, "With Channel Divinity"); }),
	}),
	sub("cleric|xphb", "war|xphb", 6, "war god's blessing", ["You can expend a use of your Channel Divinity to cast Shield of Faith or Spiritual Weapon rather than expending a spell slot."], {
		casts: true, finish: (b, o) => last(b, () => { const id = channel(b); if (id) payWith(b, o, ready(b, s => /^(?:Shield of Faith|Spiritual Weapon)$/.test(s.ent.name)), id, "With Channel Divinity"); }),
	}),
	sub("demon hunter|wow", "demon hunter|wow", 3, "soul fragments", ["Whenever you finish a Long Rest, you gain a number of soul fragments equal to your Wisdom modifier (minimum of one fragment);", "The number of soul fragments you gain when you finish a Long Rest increases when you reach Ranger levels 13 (Wisdom modifier plus one soul fragment) and 17 (Wisdom modifier plus two soul fragments)."], {
		uses: (b, o) => { const more = level(b, o) >= 17 ? 2 : level(b, o) >= 13 ? 1 : 0; return [{name: "Soul Fragments", max: more ? sum([...least1(b, "wis").parts, {label: `Level ${level(b, o)}`, value: more, src: o.src}]) : least1(b, "wis"), back: LONG}]; },
	}),
	cls("cleric|xphb", 10, "divine intervention", ["As a Magic action, choose any Cleric spell of level 5 or lower that doesn't require a Reaction to cast.", "As part of the same action, you cast that spell without expending a spell slot or needing Material components."], {
		casts: true, uses: (_b, o) => [{max: num(1, "Uses", o.src), back: LONG}],
		finish: (b, o) => last(b, () => payWith(b, o, ready(b, s => s.ent.level <= 5 && s.ent.time?.[0]?.unit !== "reaction" && matches(s.ent, {classes: ["cleric"]}, b.edition)), pool(o), "With Divine Intervention")),
	}),
	sub("warlock|xphb", "archfey|xphb", 14, "bewitching magic", ["Immediately after you cast an Enchantment or Illusion spell using an action and a spell slot, you can cast Misty Step as part of the same action and without expending a spell slot."], {casts: true, finish: (b, o) => only(b, o, "misty step", {use: "Right after an Enchantment or Illusion spell cast with an action and a slot"})}),
	sub("wizard|phb", "transmutation|phb", 14, "master transmuter", ["Your transmuter's stone is destroyed and can't be remade until you finish a long rest.", "You cast the raise dead spell on a creature you touch with the transmuter's stone, without expending a spell slot or needing to have the spell in your spellbook."], {
		casts: true, uses: (_b, o) => [{max: num(1, "Uses", o.src), back: LONG}], finish: (b, o) => only(b, o, "raise dead", {pay: [{pool: pool(o), n: 1, label: "With your transmuter's stone"}]}),
	}),
	sub("wizard|xphb", "transmuter|au", 14, "master transmuter", ["After you use the stone in this way, it crumbles to dust.", "You cast the Raise Dead spell without expending a spell slot, using the stone in place of the required Material components."], {casts: true, finish: (b, o) => only(b, o, "raise dead", {use: "Uses up your Transmuter's Stone"})}),
	// The data counts Moonbeam as free once a day. The text only lets the hero change one casting of it
	sub("bard|xphb", "moon|frhof", 6, "blessing of moonlight", ["You always have the Moonbeam spell prepared.", "Once you use this feature to modify a casting of Moonbeam, you can't use it again until you finish a Long Rest."], {
		casts: true, uses: (_b, o) => [{max: num(1, "Uses", o.src), back: LONG}], finish: (b, o) => { for (const s of ready(b, s => s.ent.name === "Moonbeam" && sameRoot(o, s))) delete s.free; },
	}),
	feat("greater mark of healing|efa", ["You can now use the Healing Touch benefit of your Mark of Healing feat to cast Cure Wounds without using a spell slot a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest."], {
		casts: true, uses: () => [], finish: b => last(b, () => { for (const s of ready(b, s => s.ent.name === "Cure Wounds" && !!s.from.uid?.startsWith("mark of healing|"))) s.free = {max: b.pbNum(), back: LONG}; }),
	}),
	option("chains of carceri|phb", ["You must finish a long rest before you can use this invocation on the same creature again."], {
		casts: true, uses: () => [], finish: (b, o) => { for (const s of ready(b, s => sameRoot(o, s))) { delete s.free; s.use = "At will, on each creature once per Long Rest"; } },
	}),
	gift("boon of spell recall|dmg", ["You can cast any spell you know or have prepared without expending a spell slot."], {
		casts: true, uses: (_b, o) => [{max: num(1, "Uses", o.src), back: LONG}], finish: (b, o) => last(b, () => payWith(b, o, ready(b), pool(o), "With Boon of Spell Recall")),
	}),
	gift("charm of restoration|xdmg", ["This Charm has 3 charges.", "You can expend some of its charges to cast one of the following spells: Greater Restoration (2 charges) or Lesser Restoration (1 charge)."], {
		casts: true, uses: (_b, o) => [{name: "Charm of Restoration: charges", max: num(3, "Charges", o.src), back: "never"}],
		finish: (b, o) => { for (const s of ready(b, s => sameRoot(o, s))) { delete s.free; const n = s.ent.name === "Greater Restoration" ? 2 : 1; s.pay = [{pool: pool(o, "Charm of Restoration: charges"), n, label: `For ${n} ${n === 1 ? "charge" : "charges"}`}]; } },
	}),
];
