// What the app needs from the rules engine.
import type {Ent} from "./loader/copy.ts";
import {extraList} from "./derive/extras.ts";
import type {Db} from "./loader/load.ts";
import type {Character, Sheet} from "./model.ts";
import type {Rule} from "./derive/build.ts";
import {derive as deriveWith, type Book} from "./derive/derive.ts";
import {FEATS_2024} from "./rules/2024/feats.ts";
import {ORIGINS_2024} from "./rules/2024/origins.ts";
import {FIGHTER_2024} from "./rules/2024/fighter.ts";
import {OLDER_BOOKS} from "./rules/2024/older.ts";
import {CLASSES} from "./rules/classes.ts";
import {SUBCLASSES} from "./rules/subclasses.ts";
import {FEATS_OLDER, OPTIONS} from "./rules/feats.ts";
import {SPECIES} from "./rules/species.ts";
import {ODD} from "./rules/odd.ts";
import {MULTICLASS} from "./rules/multiclass.ts";
import {CREATURES} from "./rules/creatures.ts";
import {GIFTS} from "./rules/gifts.ts";
import {TALE_RULES} from "./rules/tales.ts";
import {CARD_RULES} from "./rules/cards.ts";
import {FREECASTS} from "./rules/freecasts.ts";
import {ITEMS} from "./rules/items.ts";
import {PETS} from "./rules/pets.ts";
import {WORLD_RULES} from "./derive/worlds.ts";
import {TRINKET_RULES} from "./derive/trinkets.ts";
import {GROUP_RULES} from "./derive/groups.ts";
import {BASTION_RULES} from "./derive/bastion.ts";
import {DAY_RULES} from "./days.ts";
import {CURSE_RULES} from "./derive/cursed.ts";
import {OPTIONAL_RULES} from "./derive/optional.ts";
import {FACILITIES} from "./rules/facilities.ts";
import {GROUPS} from "./rules/groups.ts";
import {Ledger} from "./ledger/open.ts";
import {entryKind, OWN, wearing} from "./own.ts";

export * from "./model.ts";
export {missing, SIZE, lineageName, speciesName, traitLevel} from "./derive/derive.ts";
export {coins, price} from "./derive/gear.ts";
export {bookOf, changed, diceOf, dropGear, setMade} from "./derive/made.ts";
export {printed} from "./derive/feats.ts";
export {spellDice, spellstrike, type SpellDice, type Spellstrike, type SpellThrow} from "./derive/spelldice.ts";
export {BOOSTS, MOST_HEALED} from "./rules/boosts.ts";
export {hurts, readDice, riders, shareOut, waysToHit, type Hurt, type Rider} from "./derive/toss.ts";
export {damageText, isArmor, isShield, isWeapon, armorKind, DAMAGE} from "./derive/combat.ts";
export {SKILLS} from "./derive/build.ts";
export {multiclassNeeds} from "./rules/multiclass.ts";
export {isMagic} from "./derive/magic.ts";
export {swaps} from "./derive/classes.ts";
export {companionBlock, creaturesIn, masterOf, ONLY_NAMED} from "./derive/companions.ts";
export {crOf, crText, creatureLine, spellBlock, statBlock, type StatBlock, type Master, type Overlay} from "./derive/creature.ts";
export {EXTRA_KINDS, extraName} from "./derive/extras.ts";
export {EXTRA_ABILITIES, extrasOf, playsWith, pointTables, rulesToRead, ruleText, TABLE_RULES, type TableRule} from "./derive/optional.ts";
export {worldOf, WORLDS} from "./derive/worlds.ts";
export type {Joined, Membership} from "./derive/groups.ts";
export {alwaysOf, basicPrices, bastionEvents, hauntings, hasRoom, ordersOf, SPACES, spaceWords, WALL, type Bastion, type BastionMade, type Built, type Order, type Room, type Space} from "./derive/bastion.ts";
export type {GroupInfo, GroupSort} from "./chapters/index.ts";
export {GAINS, gainKind, gainReady, gainWords, CONDITIONS, type Among, type GainKind} from "./derive/gains.ts";
export {answersOf, bringOver, dropOwn, entriesOf, entryKind, freshTag, lay, nameOfOwn, optionId, OWN, renameOwn, SPELL_LASTS, SPELL_RANGES, SPELL_TIMES, wearing} from "./own.ts";
export {DAMAGE_TYPES} from "./derive/readers.ts";
export {FEAT_CATEGORY} from "./derive/feats.ts";
export {plain, textBits, sentences, tagText, fingerprint} from "./text.ts";
export {chaptersOf, marksOf, pageAt, passages, soft, tomes, Words, type Page, type Passage, type Tome} from "./loader/books.ts";
export {LEFT, loadMore, measured, MORE} from "./loader/more.ts";
export {loadRules, DATA_VERSION, type Db, type Kind, type ReadJson} from "./loader/load.ts";
export type {Ent} from "./loader/copy.ts";
export {bundleOf, doseOf, given, itemAt, putIn, readingOf, severalIn, shelfOf, SHELVES, suppliesOf, useUp, type Shelf, type Supply} from "./derive/supplies.ts";
export {beyond, hasBeyond} from "./derive/beyond.ts";
export {trinketsFor, type Trinkets} from "./derive/trinkets.ts";
export * from "./play.ts";
export {whence} from "./derive/whence.ts";
export * from "./days.ts";
export {spellRoll, turnOf, WHENS, type Move, type SpellMove, type Turn, type When} from "./derive/turn.ts";
export {addTerms, glossary, isRule, lookUp, FORM, IN_TEXT, TERM_BOOKS} from "./loader/terms.ts";

export const RULES: Rule[] = [...TALE_RULES, ...CARD_RULES, ...ITEMS, ...FREECASTS, ...TRINKET_RULES, ...OPTIONAL_RULES, ...CURSE_RULES, ...BASTION_RULES, ...DAY_RULES, ...FACILITIES, ...FEATS_2024, ...ORIGINS_2024, ...OLDER_BOOKS, ...CLASSES, ...SUBCLASSES, ...FEATS_OLDER, ...OPTIONS, ...SPECIES, ...ODD, ...MULTICLASS, ...CREATURES, ...GIFTS, ...PETS, ...FIGHTER_2024, ...WORLD_RULES, ...GROUP_RULES, ...GROUPS];
const ruleMap = new Map<string, Rule>();
for (const r of RULES) {
	const key = `${r.kind}:${r.uid}`;
	if (ruleMap.has(key)) throw new Error(`Two rules for ${key}`);
	ruleMap.set(key, r);
}

/** Whether an entry belongs to an edition: the 2024 rulebooks, or everything before them. */
export function editionOf (db: Db, source: string): "2014" | "2024" {
	if (["XPHB", "XDMG", "XMM"].includes(source.toUpperCase())) return "2024";
	// Ids are written small, the books' own names aren't
	const published = (db.books.get(source) ?? [...db.books].find(([k]) => k.toLowerCase() === source.toLowerCase())?.[1])?.published ?? "";
	return published >= "2024-09-17" ? "2024" : "2014";
}

const reprint = (e: Ent): string[] => (e.reprintedAs ?? []).map((r: any) => String(r.uid ?? r).toLowerCase());
const newer = new WeakMap<Ent, boolean>();
/** Whether a 2024 book prints this entry anew, directly or by way of another reprint. */
export function superseded (db: Db, e: Ent): boolean {
	const had = newer.get(e);
	if (had != null) return had;
	newer.set(e, false);
	// A 2014 subclass made ready for the 2024 class carries no reprint note of its own, so its original is asked
	const first = e._kind === "subclass" && e.classSource === "XPHB" ? db.get("subclass", e._uid.replace("|xphb|", "|phb|")) ?? e : e;
	const base = e._versionBase ? db.get(e._kind, `${e._versionBase.name}|${e._versionBase.source}`.toLowerCase()) ?? e : first;
	const out = reprint(base).some(u => {
		const n = db.get(e._kind, u) ?? (e._kind === "species" ? db.get("species", u) : undefined);
		return editionOf(db, u.split("|").at(-1)!.toUpperCase()) === "2024" || (n ? editionOf(db, n.source) === "2024" || superseded(db, n) : false);
	});
	newer.set(e, out);
	return out;
}

/** Why an entry isn't on the table for this hero, or nothing if it is. Mixing editions puts everything on the table. */
export function closed (db: Db, e: Ent, char: Pick<Character, "edition" | "table">): string | undefined {
	if (char.table?.mixed || e._mine) return undefined;
	const own = editionOf(db, e.source);
	if (char.edition === "2014") return own === "2024" ? "Belongs to the 2024 rules" : undefined;
	if (own === "2024") return undefined;
	return superseded(db, e) ? "The 2024 books have a newer version" : undefined;
}

export const ledger = new Ledger(RULES);
export const openSentences = (e: Ent, entries: any, b: {db: Db; coreSource: string}): string[] => ledger.open(e, entries, b);

/** Something made from an entry of the book keeps the rules written for that entry. */
function rulesFor (char: Character): Map<string, Rule> {
	const like = (char.own ?? []).filter(o => o.like);
	if (!like.length) return ruleMap;
	const out = new Map(ruleMap);
	for (const o of like) for (const [k, r] of ruleMap) { const at = `${entryKind(o.kind)}:${o.like}`; if (k === at || k.startsWith(`${at}#`)) out.set(`${entryKind(o.kind)}:${o.tag}|${OWN}${k.slice(at.length)}`, r); }
	return out;
}
export const derive = (char: Character, db: Db): Sheet => {
	const book: Book = {rules: rulesFor(char), allowed: e => !closed(db, e, char), open: openSentences, edition: e => (e._mine ? char.edition : editionOf(db, e.source))};
	return wearing(db, char, () => deriveWith(char, db, book));
};

/** What the Dungeon Master could give this hero of one kind. */
export const extraOptions = (db: Db, char: Character, kind: string): import("./model.ts").Option[] => extraList(db, kind, e => !!closed(db, e, char), char.edition === "2024");
export {tableRoll} from "./derive/tables.ts";
export {keyOf} from "./derive/magic.ts";
