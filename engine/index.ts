// What the app needs from the rules engine.
import type {Ent} from "./loader/copy.ts";
import type {Db} from "./loader/load.ts";
import {shelfOf} from "./loader/load.ts";
import type {Character, Sheet} from "./model.ts";
import type {Rule} from "./derive/build.ts";
import {derive as deriveWith, type Book} from "./derive/derive.ts";
import {FEATS_2024} from "./rules/2024/feats.ts";
import {ORIGINS_2024} from "./rules/2024/origins.ts";
import {FIGHTER_2024} from "./rules/2024/fighter.ts";
import {READY} from "./ledger/ready.ts";

export * from "./model.ts";
export {missing, SIZE, lineageName, speciesName, traitLevel} from "./derive/derive.ts";
export {coins, price} from "./derive/gear.ts";
export {printed} from "./derive/feats.ts";
export {damageText, isArmor, isShield, armorKind, DAMAGE} from "./derive/combat.ts";
export {SKILLS} from "./derive/build.ts";
export {plain, textBits, sentences, tagText, fingerprint} from "./text.ts";
export {loadRules, DATA_VERSION, type Db, type Kind, type ReadJson} from "./loader/load.ts";
export type {Ent} from "./loader/copy.ts";

export const RULES: Rule[] = [...FEATS_2024, ...ORIGINS_2024, ...FIGHTER_2024];
const ruleMap = new Map<string, Rule>();
for (const r of RULES) {
	const key = `${r.kind}:${r.uid}`;
	if (ruleMap.has(key)) throw new Error(`Two rules for ${key}`);
	ruleMap.set(key, r);
}

/** Whether an entry belongs to an edition: the 2024 rulebooks, or everything before them. */
export function editionOf (db: Db, source: string): "2014" | "2024" {
	if (["XPHB", "XDMG", "XMM"].includes(source)) return "2024";
	const published = db.books.get(source)?.published ?? "";
	return published >= "2024-09-17" ? "2024" : "2014";
}

/** Why an entry can't be used yet, or nothing if it can. Nothing unreviewed is ever offered as if it were checked. */
export function closed (db: Db, e: Ent, char: Pick<Character, "edition">): string | undefined {
	const shelf = shelfOf(e.source);
	if (shelf !== "core") return "Not part of the standard rules";
	if (editionOf(db, e.source) !== char.edition) return `Belongs to the ${editionOf(db, e.source)} rules`;
	if (!READY.sources.includes(e.source)) return "Not reviewed yet";
	if (e._kind === "class" && !READY.classes.includes(e._uid)) return "Not reviewed yet";
	if (e._kind === "subclass" && !READY.subclasses.includes(e._uid)) return "Not reviewed yet";
	return undefined;
}

export const derive = (char: Character, db: Db): Sheet => {
	const book: Book = {rules: ruleMap, allowed: e => !closed(db, e, char)};
	return deriveWith(char, db, book);
};
