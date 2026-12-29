// What a hero's features add to the dice of a spell. Each stands beside the dice and can be switched off or on:
// some hold for one roll only, others while something else is true.
import type {Kind} from "../loader/load.ts";
import type {Ability, GrantedSpell, Sheet} from "../model.ts";
import type {SpellThrow} from "../derive/spelldice.ts";

/** One roll of a spell, as far as a feature asks about it. */
export interface Casting {
	spell: GrantedSpell;
	throw_: SpellThrow;
	/** The level of the slot. 0 for a cantrip. */
	slot: number;
	/** Whether a spell slot is spent. */
	paid: boolean;
	/** Which ray of several this is, from 1. */
	nth: number;
	sheet: Sheet;
}
export interface Boost {
	/** The start of the feature's uid. Several books and subclasses may have it. */
	uid: string;
	kind: Kind;
	quote: string;
	/** What is added: dice or a number. Nothing if it has no part in this roll. */
	adds: (c: Casting, uid: string) => string | undefined;
	/** Whether it comes along unless the player says no. */
	on: (c: Casting) => boolean;
}

const mod = (a: Ability, least = 0) => (c: Casting): string | undefined => { const n = Math.max(least, c.sheet.abilities[a].mod); return n > 0 ? String(n) : undefined; };
/** A spell of this class: from its list or its features, not from a feat or an item. */
const of = (c: Casting, name: string): boolean => (c.spell.caster ?? c.spell.root ?? c.spell.from.uid ?? "").toLowerCase().includes(name);
const deals = (c: Casting, ...types: string[]): boolean => !c.throw_.heal && c.throw_.hurts.some(h => !h.type || types.some(t => h.type.includes(t)));
const heals = (c: Casting): boolean => c.throw_.heal === "back";
const hurts = (c: Casting): boolean => !c.throw_.heal;
const school = (c: Casting, ...s: string[]): boolean => s.includes(c.spell.ent.school);
const always = (): boolean => true, never = (): boolean => false, first = (c: Casting): boolean => c.nth === 1;
const cantrip = (name: string, a: Ability) => (c: Casting) => (hurts(c) && !c.spell.ent.level && of(c, name) ? mod(a)(c) : undefined);

/** The type a sorcerer chose, by the feature that asked for it. */
function kin (c: Casting, uid: string): string | undefined {
	const own = c.sheet.resist.find(x => x.from.uid === uid)?.type; if (own) return own;
	const dragon = c.sheet.choices.find(x => /:dragon$/.test(x.id) && x.title === "Dragon Ancestor");
	return dragon?.options.find(o => o.id === dragon.picked[0])?.note;
}

export const BOOSTS: Boost[] = [
	{uid: "agonizing blast|phb", kind: "optionalfeature", quote: "add your Charisma modifier to the damage it deals on a hit.", adds: c => (/^eldritch blast\|/.test(c.spell.uid) ? mod("cha")(c) : undefined), on: always},
	// The pick names the cantrip it was chosen for
	{uid: "agonizing blast|xphb", kind: "optionalfeature", quote: "You can add your Charisma modifier to that spell's damage rolls.", adds: c => (hurts(c) && c.sheet.choices.some(x => x.picked.includes(`agonizing blast|xphb>${c.spell.uid}`)) ? mod("cha")(c) : undefined), on: always},
	{uid: "potent spellcasting|cleric|phb", kind: "subclassFeature", quote: "add your Wisdom modifier to the damage you deal with any cleric cantrip.", adds: cantrip("cleric", "wis"), on: always},
	{uid: "potent spellcasting|cleric|xphb", kind: "classFeature", quote: "Add your Wisdom modifier to the damage you deal with any Cleric cantrip.", adds: cantrip("cleric", "wis"), on: always},
	{uid: "potent spellcasting|druid|xphb", kind: "classFeature", quote: "Add your Wisdom modifier to the damage you deal with any Druid cantrip.", adds: cantrip("druid", "wis"), on: always},
	{uid: "blessed strikes|cleric|phb", kind: "subclassFeature", quote: "When a creature takes damage from one of your cantrips or weapon attacks, you can also deal 1d8 radiant damage to that creature.", adds: c => (hurts(c) && !c.spell.ent.level ? "1d8 Radiant" : undefined), on: first},
	{uid: "empowered evocation|wizard|phb", kind: "subclassFeature", quote: "you can add your Intelligence modifier to one damage roll of any wizard evocation spell you cast.", adds: c => (hurts(c) && school(c, "V") && of(c, "wizard") ? mod("int")(c) : undefined), on: first},
	{uid: "empowered evocation|wizard|xphb", kind: "subclassFeature", quote: "Whenever you cast a Wizard spell from the Evocation school, you can add your Intelligence modifier to one damage roll of that spell.", adds: c => (hurts(c) && school(c, "V") && of(c, "wizard") ? mod("int")(c) : undefined), on: first},
	{uid: "elemental affinity|sorcerer|phb", kind: "subclassFeature", quote: "you can add your Charisma modifier to one damage roll of that spell.", adds: (c, u) => { const t = kin(c, u); return t && deals(c, t) ? mod("cha")(c) : undefined; }, on: first},
	{uid: "elemental affinity|sorcerer|xphb", kind: "subclassFeature", quote: "when you cast a spell that deals damage of that type, you can add your Charisma modifier to one damage roll of that spell.", adds: (c, u) => { const t = kin(c, u); return t && deals(c, t) ? mod("cha")(c) : undefined; }, on: first},
	{uid: "radiant soul|warlock|phb", kind: "subclassFeature", quote: "when you cast a spell that deals radiant or fire damage, you can add your Charisma modifier to one radiant or fire damage roll of that spell against one of its targets.", adds: c => (deals(c, "Radiant", "Fire") ? mod("cha")(c) : undefined), on: first},
	{uid: "radiant soul|warlock|xphb", kind: "subclassFeature", quote: "when a spell you cast deals Radiant or Fire damage, you can add your Charisma modifier to that spell's damage against one of the spell's targets.", adds: c => (deals(c, "Radiant", "Fire") ? mod("cha")(c) : undefined), on: first},
	{uid: "alchemical savant|artificer|tce", kind: "subclassFeature", quote: "That roll must restore hit points or be a damage roll that deals acid, fire, necrotic, or poison damage, and the bonus equals your Intelligence modifier (minimum of +1).", adds: c => (of(c, "artificer") && (heals(c) || deals(c, "Acid", "Fire", "Necrotic", "Poison")) ? mod("int", 1)(c) : undefined), on: first},
	{uid: "alchemical savant|artificer|efa", kind: "subclassFeature", quote: "That roll must restore Hit Points or be a damage roll that deals Acid, Fire, or Poison damage.", adds: c => (of(c, "artificer") && (heals(c) || deals(c, "Acid", "Fire", "Poison")) ? mod("int", 1)(c) : undefined), on: first},
	{uid: "arcane firearm|artificer|tce", kind: "subclassFeature", quote: "roll a d8, and you gain a bonus to one of the spell's damage rolls equal to the number rolled.", adds: c => (hurts(c) && of(c, "artificer") ? "1d8" : undefined), on: never},
	{uid: "arcane firearm|artificer|efa", kind: "subclassFeature", quote: "roll 1d8, and you gain a bonus to one of the spell's damage rolls equal to the number rolled.", adds: c => (hurts(c) && of(c, "artificer") ? "1d8" : undefined), on: never},
	{uid: "guided precision|artificer|efa", kind: "subclassFeature", quote: "you can add your Intelligence modifier to one damage roll of the spell or attack.", adds: c => (hurts(c) && /cartographer/i.test(`${c.spell.from.uid} ${c.spell.root} ${c.spell.through}`) ? mod("int")(c) : undefined), on: first},
	{uid: "strange modifications|artificer|efa", kind: "subclassFeature", quote: "you can add your Intelligence modifier to one damage roll of that spell.", adds: c => (hurts(c) && of(c, "artificer") && school(c, "V", "N") ? mod("int")(c) : undefined), on: never},
	{uid: "spiritual focus|bard|phb", kind: "subclassFeature", quote: "roll a d6, and you gain a bonus to one damage or healing roll of the spell equal to the number rolled.", adds: c => (of(c, "bard") && (hurts(c) || heals(c)) && (c.sheet.classes.find(x => /^bard\|/i.test(x.uid))?.level ?? 0) >= 6 ? "1d6" : undefined), on: never},
	{uid: "empowered channeling|bard|xphb", kind: "subclassFeature", quote: "You gain a bonus equal to the number rolled to one of the spell's damage rolls or to the total Hit Points the spell restores.", adds: c => (c.paid && of(c, "bard") && (hurts(c) || heals(c)) ? "1d6" : undefined), on: first},
	{uid: "enhanced bond|druid|phb", kind: "subclassFeature", quote: "roll a d8, and you gain a bonus equal to the number rolled to one damage or healing roll of the spell.", adds: c => (heals(c) || deals(c, "Fire") ? "1d8" : undefined), on: never},
	{uid: "shadowform|cleric|xphb", kind: "subclassFeature", quote: "When you cast a spell using a spell slot that deals Psychic or Necrotic damage, you can add 1d6 to one damage roll of the spell.", adds: c => (c.paid && deals(c, "Psychic", "Necrotic") ? "1d6" : undefined), on: never},
	{uid: "lightbringer's aura|paladin|xphb", kind: "subclassFeature", quote: "the creature regains an extra 1d6 Hit Points.", adds: c => (heals(c) ? "1d6" : undefined), on: never},
	{uid: "disciple of life|cleric|phb", kind: "subclassFeature", quote: "the creature regains additional hit points equal to 2 + the spell's level.", adds: c => (heals(c) && c.slot ? String(2 + c.slot) : undefined), on: always},
	{uid: "disciple of life|cleric|xphb", kind: "subclassFeature", quote: "The additional Hit Points equal 2 plus the spell slot's level.", adds: c => (heals(c) && c.paid && c.slot ? String(2 + c.slot) : undefined), on: always},
	{uid: "potent cantrips|spellcaster sidekick|tce", kind: "classFeature", quote: "The sidekick can add its spellcasting ability modifier to the damage it deals with any cantrip.", adds: c => (hurts(c) && !c.spell.ent.level && c.spell.ability ? mod(c.spell.ability)(c) : undefined), on: always},
	{uid: "arcane overload|au", kind: "feat", quote: "to one damage roll of that spell.", adds: c => (hurts(c) && school(c, "V") ? String(c.sheet.pb.value) : undefined), on: never},
];

/** "Don't roll those dice for the healing; instead use the highest number possible for each die." */
export const MOST_HEALED: {uid: string; kind: Kind; quote: string}[] = [
	{uid: "supreme healing|cleric|phb", kind: "subclassFeature", quote: "you instead use the highest number possible for each die."},
	{uid: "supreme healing|cleric|xphb", kind: "subclassFeature", quote: "instead use the highest number possible for each die."},
];
