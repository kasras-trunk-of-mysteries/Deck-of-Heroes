// What a list doesn't offer, but a Dungeon Master may: any spell where the rules ask for a spell, any language where they ask for a language.
// The rules never lead here. An option from here counts only while the Dungeon Master's word for it is saved with the hero.
import type {Ent} from "../loader/copy.ts";
import type {Db, Kind} from "../loader/load.ts";
import {ABILITIES, ABILITY_NAME, cap, type Ability, type Choice, type Option} from "../model.ts";
import {plain} from "../text.ts";
import {SKILLS} from "./build.ts";
import {FEAT_CATEGORY, printed} from "./feats.ts";

type Asked = Pick<Choice, "kind" | "options">;
const DAMAGE = ["Acid", "Bludgeoning", "Cold", "Fire", "Force", "Lightning", "Necrotic", "Piercing", "Poison", "Psychic", "Radiant", "Slashing", "Thunder"];
const isTool = (i: Ent): boolean => /^(AT|INS|GS|T)$/.test(String(i.type ?? "").split("|")[0]) && !i._isVariant && !i._isGroup;

/** Every answer of this kind that the book knows, by the ids the question itself uses. */
function all (db: Db, c: Asked, open: (e: Ent) => boolean): Option[] {
	const of = (kind: Kind, ok: (e: Ent) => boolean = () => true): Ent[] => db.all(kind).filter(e => ok(e) && open(e));
	const entry = (kind: Kind, e: Ent, note?: string): Option => ({id: e._uid, label: e.name, kind, uid: e._uid, note});
	const skills = (at = "") => Object.keys(SKILLS).map((s): Option => ({id: at + s, label: cap(s), note: ABILITY_NAME[SKILLS[s]], kind: "skill", uid: of("skill").find(e => e.name.toLowerCase() === s)?._uid}));
	const tools = (at = "") => byName(of("item", isTool)).map((i): Option => ({id: at + i.name.toLowerCase(), label: i.name, kind: "item", uid: i._uid, note: at ? "Tool" : undefined}));
	switch (c.kind) {
		case "cantrip": return of("spell", s => s.level === 0).map(s => entry("spell", s));
		case "spell": return of("spell", s => s.level > 0).map(s => entry("spell", s));
		case "feat": { const split = new Set(db.all("feat").flatMap(f => (f._versionBase ? `${f._versionBase.name}|${f._versionBase.source}`.toLowerCase() : []))); return of("feat", f => !split.has(f._uid)).map(f => ({...entry("feat", f, FEAT_CATEGORY[f.category] ?? "Feat"), label: printed(f), book: db.bookName(f.source)})); }
		case "language": return byName(of("language")).map(l => ({...entry("language", l, l.typicalSpeakers?.map(plain).join(", ")), id: l.name, book: db.bookName(l.source)}));
		case "skill": return skills();
		case "tool": return tools();
		case "skillOrTool": return [...skills("skill:"), ...tools("tool:")];
		case "creature": return of("creature").map(e => entry("creature", e));
		case "mastery": return of("item", i => !!i.weapon && !!i._isBase && !!i.mastery).map(i => entry("item", i));
		case "option": return c.options.some(o => o.kind === "optionalfeature") ? of("optionalfeature").map(f => ({...entry("optionalfeature", f), book: db.bookName(f.source)})) : [];
		case "ability": case "save": case "points": return ABILITIES.map((a: Ability) => ({id: a, label: ABILITY_NAME[a], max: c.options[0]?.max}));
		case "damage": { const small = c.options[0]?.id === c.options[0]?.id.toLowerCase(); return DAMAGE.map(t => ({id: small ? t.toLowerCase() : t, label: t})); }
		default: return [];
	}
}
/** One of each name, the newest book first. */
function byName (list: Ent[]): Ent[] {
	const m = new Map<string, Ent>();
	for (const e of list) { const k = e.name.toLowerCase(), had = m.get(k); if (!had || /^X?PHB$/.test(e.source) && !/^X?PHB$/.test(had.source)) m.set(k, e); }
	return [...m.values()];
}

const OPEN_KINDS = new Set(["cantrip", "spell", "feat", "language", "skill", "tool", "skillOrTool", "creature", "mastery", "ability", "save", "damage"]);
/** Whether there is anything of this kind beyond the question's own list. */
export const hasBeyond = (c: Asked): boolean => OPEN_KINDS.has(c.kind) || (c.kind === "option" && c.options.some(o => o.kind === "optionalfeature"));
const WHY = "It isn't on this list";
/** Everything this question leaves out. Empty where a list has nothing beyond it, such as the subclasses of a class. */
export function beyond (db: Db, c: Asked, open: (e: Ent) => boolean): Option[] {
	const have = new Set(c.options.map(o => o.id)), named = new Set(c.kind === "language" || c.kind === "tool" ? c.options.map(o => o.label.toLowerCase()) : []);
	return all(db, c, open).filter(o => !have.has(o.id) && !named.has(o.label.toLowerCase())).map(o => ({...o, blocked: WHY})).sort((a, b) => a.label.localeCompare(b.label));
}
/** The option behind an id that the Dungeon Master allowed although the question doesn't list it. */
export function stranger (db: Db, c: Asked, id: string, open: (e: Ent) => boolean): Option | undefined {
	const o = all(db, c, open).find(x => x.id === id) ?? all(db, c, () => true).find(x => x.id === id);
	return o && {...o, allowed: WHY};
}
