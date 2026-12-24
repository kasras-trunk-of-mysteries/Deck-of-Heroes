// What a class and a subclass bring at each level, for looking ahead and for laying two of them side by side.
import {cap, plain, swaps, type Db, type Ent} from "../../../engine/index.ts";
import {tableCell} from "./facts.ts";
import {classUid, subclassUid} from "./refs.ts";

export interface Gain { name: string; entries: any[]; /** Brought by the subclass. */ sub?: boolean; /** Only if the table wants it: which book offers it, and in place of what. */ optional?: string }
export interface Level { level: number; gains: Gain[]; /** Numbers of the class table that change here. */ table: string[] }

const rowsOf = (g: any): any[][] => g.rows ?? g.rowsSpellProgression;
/** Every cell that differs from the level before. A new column of spell slots is a new level of spells. */
function changes (groups: any[], i: number): string[] {
	return groups.flatMap(g => g.colLabels.flatMap((label: string, c: number) => {
		const now = plain(tableCell(rowsOf(g)[i][c])), was = i ? plain(tableCell(rowsOf(g)[i - 1][c])) : "–";
		if (now === was || now === "–") return [];
		if (g.rowsSpellProgression) return was === "–" ? [`Level ${/\d/.exec(plain(label))?.[0] ?? c + 1} spells`] : [];
		return [`${plain(label)} ${now}`];
	}));
}

/** The class a subclass belongs to. */
export const classOf = (db: Db, sub: Ent): Ent => db.need("class", `${sub.className}|${sub.classSource}`);

const choice = (db: Db, f: Ent): string | undefined => (f.isClassFeatureVariant ? [`optional, from ${db.bookName(f.source)}`, swaps(db, f) && `instead of ${swaps(db, f)}`].filter(Boolean).join(", ") : undefined);

export function ahead (db: Db, cls: Ent, sub?: Ent): Level[] {
	const levels: Level[] = Array.from({length: 20}, (_, i) => ({
		level: i + 1, gains: [],
		table: [...(i % 4 === 0 ? [`Proficiency Bonus +${2 + i / 4}`] : []), ...changes(cls.classTableGroups ?? [], i), ...changes(sub?.subclassTableGroups ?? [], i)],
	}));
	for (const r of cls.classFeatures as any[]) {
		const f = db.need("classFeature", classUid(typeof r === "string" ? r : r.classFeature));
		// Where the subclass's own features are known, they take the place of "Subclass feature"
		if (sub && typeof r !== "string" && r.gainSubclassFeature) continue;
		levels[f.level - 1].gains.push({name: f.name, entries: f.entries, optional: choice(db, f)});
	}
	for (const r of (sub?.subclassFeatures ?? []) as string[]) {
		const f = db.need("subclassFeature", subclassUid(r));
		// The entry that opens a level only introduces the features gained there
		const parts = (f.entries as any[]).filter(x => x?.type === "refSubclassFeature").map(x => db.need("subclassFeature", subclassUid(x.subclassFeature)));
		for (const p of parts.length ? parts : [f]) levels[f.level - 1].gains.push({name: p.name, entries: p.entries, sub: true, optional: choice(db, p)});
	}
	return levels;
}

/** The level at which a class asks for its subclass. */
export const subclassLevel = (cls: Ent): number => { const r = (cls.classFeatures as any[]).find(x => typeof x !== "string" && x.gainSubclassFeature); return r ? Number(classUid(r.classFeature).split("|")[3]) : 0; };
export const names = (l: Level): string => l.gains.map(g => cap(g.name) + (g.optional ? " (optional)" : "")).join(", ");
