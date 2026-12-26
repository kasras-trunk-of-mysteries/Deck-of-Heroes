// Where a spell comes from, as exactly as the books say it: which feature brings it, and which part of that feature's table it stands in,
// such as a moon phase, a land or a lineage. All of it is read from the entries themselves.
import type {Ent} from "../loader/copy.ts";
import type {GrantedSpell, Src} from "../model.ts";
import {plain, sentences, textBits} from "../text.ts";
import type {Build} from "./build.ts";
import {rootOf} from "./free.ts";
import {matches} from "./spellfilter.ts";

/** One place where an entry names a spell. */
interface Spot { /** Under this heading inside the entry. */ head?: string; table: boolean; /** The column, row or table it stands in, where the entry has several. */ part?: string }

const LINK = /\{@spell ([^|}]+)/g;
const names = (x: any): string[] => [...JSON.stringify(x ?? "").matchAll(LINK)].map(m => plain(m[1]).replace(/#\w$/, "").toLowerCase());
/** "Full Moon Spell" is the Full Moon, "Spells (Blood)" is Blood, and "Level 3" or "Spells (All)" is nothing of its own. */
const called = (s: string): string | undefined => plain(s).replace(/\b(?:1st-level|expanded|prepared|known|spells?|cantrips?|level|all)\b|[()]|\b\d+(?:st|nd|rd|th)?\b/gi, " ").replace(/\s+/g, " ").trim() || undefined;
const COUNTS = /\blevel\b|^\d*d\d+$|proficiency/i;

/** Every place in these entries that names this spell. */
function spots (entries: any, spell: string): Spot[] {
	const out: Spot[] = [], tables: any[] = [];
	const find = (x: any): void => { if (Array.isArray(x)) x.forEach(find); else if (x && typeof x === "object") { if (x.type === "table" && names(x.rows).length) tables.push(x); for (const v of Object.values(x)) find(v); } };
	find(entries);
	const walk = (x: any, head?: string): void => {
		if (typeof x === "string") { if (names(x).includes(spell)) out.push({head, table: false}); return; }
		if (Array.isArray(x)) { x.forEach(y => walk(y, head)); return; }
		if (!x || typeof x !== "object") return;
		if (x.type !== "table") { for (const [k, v] of Object.entries(x)) if (k !== "name") walk(v, x.name ? plain(x.name) : head); return; }
		const rows: any[][] = (x.rows ?? []).map((r: any) => (Array.isArray(r) ? r : r.row ?? [])), cols = (x.colLabels ?? []).map(String), full = new Set(rows.flatMap(r => r.flatMap((c, i) => (names(c).length ? [i] : []))));
		for (const r of rows) for (const [i, cell] of r.entries()) if (names(cell).includes(spell)) {
			const column = full.size > 1 ? called(cols[i] ?? "") : undefined, row = i && !COUNTS.test(plain(cols[0] ?? "")) && typeof r[0] === "string" ? called(r[0]) : undefined;
			out.push({head, table: true, part: column ?? row ?? (tables.length > 1 ? called(x.caption ?? "") : undefined)});
		}
	};
	walk(entries);
	return out;
}

const same = (a: string, b: string): boolean => a.toLowerCase().includes(b.toLowerCase()) || b.toLowerCase().includes(a.toLowerCase());
/** Of all the places, the one that fits what the player chose there. `group`: the list the player took, such as a land. */
function partOf (found: Spot[], group?: string): string | undefined {
	const table = found.filter(s => s.table);
	if (group) return !table.length || table.some(s => s.part && same(s.part, group)) || !table.some(s => !s.part) && table.every(s => !s.part) ? group : table.find(s => s.part)?.part;
	const parts = [...new Set(table.map(s => s.part))];
	return parts.length === 1 ? parts[0] : undefined;
}

/** The feature among these that names the spell: one with a table of them before one that only speaks of it, then the one of the level that gives it, then the earliest. */
function naming (list: Ent[], spell: string, since?: number): {ent: Ent; found: Spot[]} | undefined {
	return list.map(ent => ({ent, found: spots(ent.entries, spell)})).filter(f => f.found.length).sort((a, b) => Number(b.found.some(s => s.table)) - Number(a.found.some(s => s.table)) || Number(b.ent.level === since) - Number(a.ent.level === since) || a.ent.level - b.ent.level)[0];
}
const TAKES = /\b(?:learn|choose|add|select|pick|know)s?\b[^.]{0,80}?\b(?:spells?|cantrips?)\b(?!')|\b(?:spells?|cantrips?)\b[^.]*\bof your choice\b/i, HAS = /\balways have\b[^.]*\bspells?\b/i;
/** "Whenever you gain access to a new level of spell slots", "When you reach a Warlock level": it goes on giving at later levels. */
const LATER = /\bwhenever you gain access to a new level\b|\bwhen(?:ever)? you reach\b[^.]*\blevel\b/i;
/** The feature that gives a spell without naming it: the player picks from a list, or the text points at another table. */
function letting (list: Ent[], s: GrantedSpell, since: number | undefined, chosen?: boolean): Ent | undefined {
	// What a caster learns comes from casting itself
	if (s.caster && !s.through) { const own = list.find(e => /^(?:Spellcasting|Pact Magic)$/.test(e.name)); if (own) return own; }
	// The 2014 lists say level 1 for what comes with the subclass, whenever that is
	const at = Math.max(since ?? 1, Math.min(...list.map(e => e.level))), rule = chosen ? TAKES : HAS;
	const able = list.filter(e => since == null || e.level <= at).flatMap(ent => {
		const said = textBits(ent.entries).flatMap(t => sentences(t.text)), fits = said.filter(x => rule.test(x));
		if (!fits.length) return [];
		const rank = ent.level === at ? 2 : said.some(x => LATER.test(x)) ? 1 : 0;
		return [{ent, score: rank * 8 + (s.ent.level === 0 && fits.some(x => /\bcantrips?\b/i.test(x)) ? 4 : 0) + (/\{@filter [^}]*\|spells\|/.test(JSON.stringify(ent.entries)) ? 2 : 0) + (fits.some(x => /your choice|\blearn\b/i.test(x)) ? 1 : 0)}];
	}).sort((x, y) => y.score - x.score);
	return able.length > 1 && able[0].score === able[1].score ? undefined : able[0]?.ent;
}

/** Says of every spell where it comes from. Done last, when all features are known. */
export function tellWhence (b: Build): void {
	// The page a subclass begins with only leads to its features, so it is asked last
	const under = (from: Src): Ent[] => { const all = b.features.filter(f => f.root === from.uid).map(f => f.ent), name = b.db.get(from.kind!, from.uid!)?.name; return [...new Set(all)].sort((x, y) => Number(x.name === name) - Number(y.name === name)); };
	for (const s of b.spells) {
		const spell = s.ent.name.toLowerCase();
		let from = s.from, {group, since, chosen} = s;
		if (s.caster && from.kind === "class") {
			// Chosen from the class's list. If it isn't on it, something widened the list
			const cls = b.db.get("class", from.uid ?? "");
			if (!cls || matches(s.ent, {classes: [cls.name]}, b.edition)) continue;
			const more = b.expanded.find(x => (!x.cls || x.cls === s.caster) && (x.uid ? x.uid === s.uid : matches(s.ent, x.filter!, b.edition)));
			if (!more) continue;
			s.through = more.from.label;
			from = more.from; group = more.group; since = more.since; chosen = !more.uid;
		}
		const kind = from.kind ?? "", ent = from.uid ? b.db.get(kind as any, from.uid) : undefined;
		if (kind === "class" || kind === "subclass") {
			// Some rules name themselves instead of the class: "Mystic Arcanum"
			if (kind === "class" && ent && ent.name !== from.label) { s.root = ent.name; s.part = group; continue; }
			const all = under(from), named = chosen || s.caster && from === s.from ? undefined : naming(all, spell, since), f = named?.ent ?? letting(all, s, since, chosen || !!s.caster);
			if (f) s.via = {name: f.name, kind: f._kind, uid: f._uid};
			s.part = partOf(named?.found ?? [], group);
		} else if (kind === "classFeature" || kind === "subclassFeature") {
			const root = b.features.find(f => f.root && f.uid === from.uid)?.root ?? rootOf(from)!, up = b.db.get("class", root) ?? b.db.get("subclass", root);
			if (up) s.root = up.name;
			s.part = partOf(ent ? spots(ent.entries, spell) : [], group);
		} else if (ent) {
			const found = spots(ent.entries, spell), heads = [...new Set(found.map(x => x.head).filter(Boolean))];
			// A species has its spells from one of its traits
			if (kind === "species" && heads.length === 1 && heads[0] !== ent.name) s.via = {name: heads[0]!, kind: "species", uid: from.uid!};
			s.part = partOf(found, group);
		} else s.part = group;
	}
}

/** "Lunar Sorcery, Lunar Embodiment: Full Moon". The same words aren't said twice: "Life Domain Spells" already names the domain. */
export function whence (s: Pick<GrantedSpell, "from" | "root" | "through" | "via" | "part">): string {
	const steps = [s.root, s.from.label, s.through, s.via?.name].filter(Boolean) as string[];
	const in_ = (long: string, x: string) => new RegExp(`(?<![\\w'])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`, "i").test(long);
	const said = steps.filter((x, i) => !steps.some((y, j) => j !== i && in_(y, x) && (y.length > x.length || j < i)));
	const part = s.part && !said.some(x => in_(x, s.part!)) ? s.part : "";
	return said.join(", ") + (part ? `: ${part}` : "");
}
