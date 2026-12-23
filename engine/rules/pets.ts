// What the hero's own features add to the creatures that travel with them or answer their spells.
import type {Companion, PetBonus} from "../model.ts";
import type {Build, Owner, Rule} from "../derive/build.ts";
import {feat, level, option, sub} from "./kit.ts";

/** Creatures called or made by a spell of one school. */
const calledBy = (b: Build, c: Companion, school: string): boolean => c.id.startsWith("spell:") && b.db.get("spell", c.from.uid ?? "")?.school === school;
const isFrom = (c: Companion, feature: string): boolean => c.id.startsWith(`${feature}|`);
export const strengthen = (b: Build, o: Owner, p: Omit<PetBonus, "from">): void => { b.petBonus.push({...p, from: o.src}); };

export const PETS: Rule[] = [
	sub("artificer|tce", "battle smith|tce", 15, "improved defender", ["Your steel defender gains a +2 bonus to Armor Class."], {gain: (b, o) => strengthen(b, o, {who: c => isFrom(c, "steel defender"), ac: 2})}),
	sub("artificer|efa", "reanimator|rhw", 9, "improved reanimation", ["The damage of your Reanimated Companion's Death Burst increases to 4d4.", "Necrotic damage dealt by your companion ignores Resistance."], {
		gain: (b, o) => strengthen(b, o, {who: c => c.from.kind === "subclassFeature" && /^reanimated companion\|/.test(c.id), note: "Its Death Burst deals 4d4, and its Necrotic damage ignores Resistance."}),
	}),
	sub("ranger|phb", "drakewarden|ftd", 7, "bond of fang and scale", ["When you summon your drake, it grows wings on its back and gains a flying speed equal to its walking speed.", "The drake grows to Medium size.", "The drake's Bite attack deals an extra 1d6 damage of the type chosen for the drake's Draconic Essence.", "You gain resistance to the damage type chosen for the drake's Draconic Essence."], {
		gain: (b, o) => { b.addResist("Your drake's Draconic Essence type", o.src, "while your drake is summoned"); strengthen(b, o, {who: c => isFrom(c, "drake companion"), fly: "walk", ...(level(b, o) < 15 ? {size: "M", note: "Its Bite deals an extra 1d6 damage of its Draconic Essence type. It can't fly while you ride it."} : {})}); },
	}),
	sub("ranger|phb", "drakewarden|ftd", 15, "perfected bond", ["The drake's Bite attack deals an extra 1d6 damage of the type chosen for its Draconic Essence (for a total of 2d6 extra damage).", "The drake grows to Large size.", "it is no longer prohibited from using the flying speed of Bond of Fang and Scale."], {
		gain: (b, o) => strengthen(b, o, {who: c => isFrom(c, "drake companion"), size: "L", note: "Its Bite deals an extra 2d6 damage of its Draconic Essence type. It can fly while you ride it."}),
	}),
	sub("wizard|phb", "necromancy|phb", 6, "undead thralls", ["you add the animate dead spell to your spellbook if it is not there already.", "The creature's hit point maximum is increased by an amount equal to your wizard level.", "The creature adds your proficiency bonus to its weapon damage rolls."], {
		gain: (b, o) => {
			b.addSpell({uid: b.spellUid("animate dead"), how: "book", ability: "int", from: o.src, caster: o.cls});
			strengthen(b, o, {who: c => calledBy(b, c, "N"), kinds: ["undead"], hp: level(b, o), note: `Add ${b.pb} to its weapon damage rolls.`});
		},
	}),
	sub("wizard|xphb", "necromancer|au", 6, "undead thralls", ["the Undead's Hit Point maximum and current Hit Points increase by a number equal to your Intelligence modifier plus half your Wizard level (round down).", "the Undead deals extra Necrotic damage equal to your Intelligence modifier (minimum of 1 Necrotic damage)."], {
		finish: (b, o) => strengthen(b, o, {who: c => calledBy(b, c, "N"), kinds: ["undead"], hp: b.mod("int") + Math.floor(level(b, o) / 2), note: `While you hold your spellbook. Its attacks also deal ${Math.max(1, b.mod("int"))} extra Necrotic damage within 60 feet of you.`}),
	}),
	sub("druid|phb", "shepherd|xge", 6, "mighty summoner", ["The creature appears with more hit points than normal: 2 extra hit points per Hit Die it has."], {
		gain: (b, o) => strengthen(b, o, {who: c => c.id.startsWith("spell:"), kinds: ["beast", "fey"], perDie: 2}),
	}),
	sub("wizard|phb", "conjuration|phb", 14, "durable summons", ["any creature that you summon or create with a conjuration spell has 30 temporary hit points."], {
		gain: (b, o) => strengthen(b, o, {who: c => calledBy(b, c, "C"), note: "It arrives with 30 temporary Hit Points."}),
	}),
	sub("wizard|xphb", "conjurer|au", 6, "durable summons", ["that creature gains Temporary Hit Points equal to twice your Wizard level when it first appears."], {
		gain: (b, o) => strengthen(b, o, {who: c => calledBy(b, c, "C"), note: `When you use a spell slot, it arrives with ${2 * level(b, o)} Temporary Hit Points.`}),
	}),
	sub("warlock|xphb", "great old one|xphb", 14, "create thrall", ["the spell's duration becomes 1 minute for that casting, and when summoned, the Aberration has a number of Temporary Hit Points equal to your Warlock level plus your Charisma modifier."], {
		finish: (b, o) => strengthen(b, o, {who: c => /^spell:summon aberration\|/.test(c.id), note: `If you cast it without Concentration, it lasts 1 minute and arrives with ${level(b, o) + b.mod("cha")} Temporary Hit Points.`}),
	}),
	feat("familiar friend|au", ["your familiar's Hit Point maximum and current Hit Points are increased by an amount equal to twice your character level."], {gain: (b, o) => strengthen(b, o, {who: c => c.group === "familiar", hp: 2 * b.level})}),
	...(["tce", "xphb"] as const).map(s => option(`investment of the chain master|${s}`, [s === "tce" ? "The familiar gains either a flying speed or a swimming speed (your choice) of 40 feet." : "The familiar gains either a Fly Speed or a Swim Speed (your choice) of 40 feet."], {
		gain: (b, o) => strengthen(b, o, {who: c => c.group === "familiar", note: "It gains a Fly Speed or a Swim Speed of 40 feet, whichever you choose. If it calls for a saving throw, it uses your spell save DC."}),
	})),
];
