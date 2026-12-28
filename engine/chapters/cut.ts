// Some things a player can choose stand only in the running text of a book: factions, patrons, positions in a company.
// This cuts them out of their chapter by its headings, word for word, and gives them the shape of any other entry.
// A heading that isn't where it is expected stops the build, so nothing goes missing in silence.
import type {Ent} from "../loader/copy.ts";

/** What a hero gets from a score on. `at` 0 is for every member. */
export interface Rank { at: number; name: string; /** What it is called in a list: "Renown 10+", "Renown 10+: Researcher". */ title: string; entries: any[]; /** Named by the book as an entry of its own. */ ref?: {kind: "reward" | "optionalfeature" | "feat"; uid: string}; /** Only at this score, not from it on. */ once?: boolean; /** Counts at this score and below, like a rival's. */ under?: boolean }
export type Cutting = Omit<Rank, "title">;
export const named = (x: any): boolean => !!x && typeof x === "object" && !Array.isArray(x) && typeof x.name === "string";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The first section with this name, however deep it lies. */
export function below (x: any, name: string): any {
	if (Array.isArray(x)) { for (const y of x) { const got = below(y, name); if (got) return got; } return undefined; }
	if (!x || typeof x !== "object") return undefined;
	if (named(x) && x.type !== "table" && !String(x.type).startsWith("statblock") && same(x.name, name)) return x;
	for (const [k, v] of Object.entries(x)) if (v && typeof v === "object" && k !== "data") { const got = below(v, name); if (got) return got; }
	return undefined;
}
/** Every section with this name. */
export function every (x: any, name: string, out: any[] = []): any[] {
	if (Array.isArray(x)) { for (const y of x) every(y, name, out); return out; }
	if (!x || typeof x !== "object") return out;
	if (named(x) && x.type !== "table" && !String(x.type).startsWith("statblock") && same(x.name, name)) out.push(x);
	for (const [k, v] of Object.entries(x)) if (v && typeof v === "object" && k !== "data") every(v, name, out);
	return out;
}
/** The section at the end of a path of headings. A name can stand in several places, so each is tried until the whole path fits. */
export function at (data: any, path: string[], file: string, holding?: string): any {
	let deepest = 0;
	const go = (x: any, i: number): any => {
		if (i === path.length) return holding && !below(x.entries, holding) ? undefined : x;
		deepest = Math.max(deepest, i);
		for (const y of every(i ? x.entries ?? x.items : x, path[i])) { const got = go(y, i + 1); if (got) return got; }
		return undefined;
	};
	const got = go(data, 0);
	if (!got) throw new Error(`${file}: there is no heading "${path[deepest]}"${deepest ? ` under "${path.slice(0, deepest).join(" > ")}"` : ""}`);
	return got;
}
/** The named parts directly below a section. Blocks without a name are only the book's page layout, so they are looked through. */
export function parts (x: any): any[] {
	const out: any[] = [];
	for (const e of x.entries ?? x.items ?? []) { if (named(e)) out.push(e); else if (e && typeof e === "object" && ["entries", "section"].includes(e.type)) out.push(...parts(e)); }
	return out;
}
/** What a section says before its first named part. */
export function opening (x: any): any[] {
	const out: any[] = [];
	for (const e of x.entries ?? []) {
		if (named(e) && e.type !== "quote" && e.type !== "image") break;
		if (typeof e === "string" || e.type === "list") out.push(e);
		else if (["entries", "section"].includes(e.type)) { const inner = opening(e); out.push(...inner); if (parts(e).length) break; }
	}
	return out;
}
/** Every table below a section that passes. */
export function tables (x: any, ok: (t: any) => boolean): any[] {
	const out: any[] = [];
	const walk = (y: any): void => { if (Array.isArray(y)) return y.forEach(walk); if (!y || typeof y !== "object") return; if (y.type === "table") { if (ok(y)) out.push(y); return; } Object.values(y).forEach(walk); };
	walk(x);
	return out;
}
const cell = (c: any): any => (c && typeof c === "object" && c.type === "cell" ? c.entry ?? (c.roll ? String(c.roll.exact ?? `${c.roll.min}-${c.roll.max}`) : "") : c);
export const rowsOf = (t: any): any[][] => (t.rows ?? []).map((r: any) => (Array.isArray(r) ? r : r.row).map(cell));

/** A table "Renown Score | Reward". A score without a plus is reached once. */
export function rankTable (t: any): Cutting[] {
	const all = rowsOf(t).map(([score, ...rest]) => {
		const at = Number(/\d+/.exec(String(score))?.[0]);
		if (!Number.isFinite(at)) throw new Error(`"${t.caption}": no score in "${score}"`);
		const more = rest.length > 1 && t.colLabels?.[2] ? `{@b ${t.colLabels[2]}:} ${rest[1]}` : "";
		return {at, name: "", entries: [rest[0], ...(more ? [more] : [])], once: !String(score).includes("+") || undefined};
	});
	// Two rows with one score are one step
	return all.filter((r, i) => { const first = all.find(x => x.at === r.at)!; if (first === r) return true; first.entries.push(...r.entries); return false; });
}
/** Named parts that open with "Prerequisite: Renown 3 or higher in the Azorius Senate". */
export function rankParts (list: any[], score = /\b(?:Renown|Piety)\s+(\d+)/i): Cutting[] {
	return list.flatMap(p => {
		const first = (p.entries ?? []).find((e: any) => typeof e === "string") as string | undefined, got = /Prerequisites?:/i.test(first ?? "") ? score.exec(first!) : null;
		return got ? [{at: Number(got[1]), name: p.name, entries: p.entries}] : [];
	});
}
/** Every named part counts for all members. */
export const perkParts = (x: any): Cutting[] => {
	const list = [...parts(x), ...(x.entries ?? []).filter((e: any) => e?.type === "list").flatMap((l: any) => l.items.filter(named))];
	return list.map(p => ({at: 0, name: p.name, entries: p.entries ?? [p.entry]}));
};
/** "The Cartographer: Franchise Rank | Features", with each feature described below by its name. */
export function rankFeatures (x: any): Cutting[] {
	const [t] = tables(x, y => /Rank/.test(y.colLabels?.[0]) && y.colLabels?.[1] === "Features");
	if (!t) throw new Error(`"${x.name}": no table of ranks and features`);
	const plain = (s: string) => s.replace(/\{@\w+ ([^|}]*)[^}]*\}/g, "$1");
	return rowsOf(t).flatMap(([rank, features]) => plain(String(features)).split(", ").map(name => {
		const p = below(x.entries, name);
		if (!p) throw new Error(`"${x.name}": no feature "${name}"`);
		return {at: Number(rank), name: p.name, entries: p.entries};
	}));
}
export const titleOf = (r: Cutting, word: string): string => (r.at ? `${word} ${r.at}${r.once ? "" : r.under ? " or less" : "+"}${r.name ? `: ${r.name}` : ""}` : r.name);
export type Cut = Omit<Ent, "_kind" | "_uid">;
