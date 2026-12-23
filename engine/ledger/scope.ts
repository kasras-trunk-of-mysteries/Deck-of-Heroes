// Which entries the finished parts of the app rely on, and how each one is handled.
import type {Ent} from "../loader/copy.ts";
import type {Db} from "../loader/load.ts";
import {classFeatureUid, subclassFeatureUid} from "../loader/load.ts";
import type {Rule} from "../derive/build.ts";
import {plain, sentences, textBits} from "../text.ts";
import {READY} from "./ready.ts";

/** Every entry offered to the player that carries rules. Spells and gear are listed separately, since they are only shown or priced. */
export function inScope (db: Db): Ent[] {
	const from = (e: Ent) => READY.sources.includes(e.source);
	const out: Ent[] = [];
	for (const c of db.all("class")) {
		if (!READY.classes.includes(c._uid)) continue;
		out.push(c);
		for (const r of c.classFeatures) out.push(db.need("classFeature", classFeatureUid(typeof r === "string" ? r : r.classFeature)));
	}
	for (const s of db.all("subclass")) {
		if (!READY.subclasses.includes(s._uid)) continue;
		out.push(s);
		const seen = new Set<string>();
		const add = (uid: string) => {
			if (seen.has(uid)) return;
			seen.add(uid);
			const f = db.need("subclassFeature", uid);
			out.push(f);
			JSON.stringify(f.entries, (k, v) => { if (k === "subclassFeature" && typeof v === "string") add(subclassFeatureUid(v)); return v; });
		};
		for (const r of s.subclassFeatures) add(subclassFeatureUid(r));
		const types = (s.optionalfeatureProgression || []).flatMap((p: any) => p.featureType);
		out.push(...db.all("optionalfeature").filter(f => from(f) && f.featureType.some((t: string) => types.includes(t))));
	}
	for (const k of ["species", "background", "feat"] as const) out.push(...db.all(k).filter(from));
	return [...new Set(out)];
}

/** Fields the engine applies by itself. */
export const APPLIED = new Set([
	"ability", "skillProficiencies", "toolProficiencies", "languageProficiencies", "skillToolLanguageProficiencies", "expertise", "savingThrowProficiencies", "armorProficiencies", "weaponProficiencies",
	"resist", "darkvision", "senses", "additionalSpells", "feats", "speed", "size", "creatureTypes", "startingEquipment", "prerequisite", "repeatable", "category",
	"hd", "proficiency", "startingProficiencies", "multiclassing", "classFeatures", "subclassFeatures", "featProgression", "optionalfeatureProgression", "itemMasteries", "itemMasteriesProgression",
	"classTableGroups", "subclassTableGroups", "casterProgression", "spellcastingAbility", "cantripProgression", "preparedSpellsProgression", "primaryAbility", "subclassTitle", "entries", "featureType", "_versions",
]);
/** Fields that carry no rule: page numbers, art flags, search tags, and names of the entry itself. */
export const NO_RULE = new Set([
	"name", "source", "page", "srd52", "basicRules2024", "edition", "hasFluff", "hasFluffImages", "referenceSources", "otherSources", "shortName", "className", "classSource", "subclassShortName", "subclassSource",
	"level", "header", "sizeEntry", "traitTags", "languageTags", "repeatableHidden", "fromFeature", "heightAndWeight", "age", "soundClip", "alias", "isBaseRace", "reprintedAs", "type",
	// How often prepared spells change is a quoted swap rule; which dice a power spends is in its text
	"preparedSpellsChange", "consumes",
]);

/** Words that hint at something lasting. Kept wide on purpose: a sentence too many costs a second look, one too few would hide a rule. */
const PERMANENT = [
	/\byou (?:also )?(?:gain|have|learn|know|are|count|choose|add|ignore|can add|can't be|don't)\b/i,
	/\b(?:proficien\w*|expertise|training|bonus|doubled?|twice|half|reduced?|ignores?|immun\w+|resist\w*|advantage|disadvantage|maximum|minimum|increases?|additional|extra|replace|instead|equal to|counts? as|becomes?|regain all|discount|of your choice|your choice|always have|for which you qualify)\b/i,
	/\b(?:Armor Class|AC|hit points?|speed|reach|darkvision|carrying capacity|saving throws?|ability scores?|spell list|spells? prepared|critical hit|number of times|use this feature)\b/i,
];
export const soundsPermanent = (s: string): boolean => PERMANENT.some(r => r.test(s));

export interface Line { text: string; head: string }
export const linesOf = (e: Ent): Line[] =>
	textBits(e.entries).filter(b => !b.table).flatMap(b => sentences(b.text).map(text => ({text, head: b.head.join(" > ")})));

/** All text of an entry in one string, tables and odd fields included, for checking quotes. */
export function allText (e: Ent): string {
	const out: string[] = [];
	const walk = (x: any): void => {
		if (typeof x === "string") out.push(plain(x));
		else if (Array.isArray(x)) x.forEach(walk);
		else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) if (!k.startsWith("_")) walk(v);
	};
	walk(e);
	return out.join("\n");
}

export type Status = "hand-written" | "calculated" | "choice" | "reference";
/** How one entry is handled, worked out from what actually applies to it. */
export function statusOf (e: Ent, rules: Map<string, Rule[]>): Status {
	if (rules.has(`${e._kind}:${e._uid}`)) return "hand-written";
	const applied = Object.keys(e).filter(k => APPLIED.has(k) && !["entries", "prerequisite", "category", "featureType", "_versions", "repeatable"].includes(k));
	if (JSON.stringify(applied.map(k => e[k])).includes("choose")) return "choice";
	return applied.length ? "calculated" : "reference";
}
