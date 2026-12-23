// Small tools the hand-written rules share.
import {num, sum, type Ability, type Num, type Part} from "../model.ts";
import type {Build, Owner, Rule} from "../derive/build.ts";
import {tableValue} from "../derive/classes.ts";
import {cell, hooksOf} from "../derive/derive.ts";
import type {Ent} from "../loader/copy.ts";

type Extra = Omit<Rule, "kind" | "uid" | "quotes">;
/** A class feature: `cls("bard|phb", 2, "jack of all trades", [...])`. The book it is printed in only matters when it isn't the class's own. */
export const cls = (c: string, level: number, name: string, quotes: string[], r: Extra = {}, src = c.split("|")[1]): Rule => ({kind: "classFeature", uid: `${name}|${c}|${level}|${src}`, quotes, ...r});
/** A subclass feature: `sub("fighter|phb", "samurai|xge", 7, "elegant courtier", [...])`. */
export const sub = (c: string, s: string, level: number, name: string, quotes: string[], r: Extra = {}, src = s.split("|")[1]): Rule => ({kind: "subclassFeature", uid: `${name}|${c}|${s}|${level}|${src}`, quotes, ...r});
export const feat = (uid: string, quotes: string[], r: Extra = {}): Rule => ({kind: "feat", uid, quotes, ...r});
export const option = (uid: string, quotes: string[], r: Extra = {}): Rule => ({kind: "optionalfeature", uid, quotes, ...r});
export const trait = (uid: string, quotes: string[], r: Extra = {}): Rule => ({kind: "species", uid, quotes, ...r});

export const level = (b: Build, o: Owner): number => b.clsLevel(o);
/** A number that steps up at certain levels: `steps(b, o, [[1, 2], [6, 3]])`. */
export function steps (b: Build, o: Owner, by: [number, number][]): Num {
	const l = level(b, o);
	const [at, n] = by.filter(([x]) => x <= l).at(-1) ?? by[0];
	return num(n, `Level ${at}${at < l ? " and up" : ""}`, o.src);
}
export const die = (b: Build, o: Owner, by: [number, string][]): string => (by.filter(([x]) => x <= level(b, o)).at(-1) ?? by[0])[1];
/** The class table's own number for this level. */
export function column (b: Build, o: Owner, label: string): Num {
	const c = b.db.need("class", o.cls!);
	const v = cell(tableValue(c.classTableGroups, new RegExp(`^${label}$`), level(b, o)));
	return num(/unlimited/i.test(v) ? 99 : Number(/\d+/.exec(v)?.[0] ?? 0), `${c.name} ${level(b, o)}, ${label} column`, o.src);
}
export const columnText = (b: Build, o: Owner, label: string): string => cell(tableValue(b.db.need("class", o.cls!).classTableGroups, new RegExp(`^${label}$`), level(b, o)));
/** An ability modifier that never counts as less than 1. */
export const least1 = (b: Build, a: Ability): Num => (b.mod(a) < 1 ? num(1, "At least one") : sum([b.modPart(a)]));
export const plus = (label: string, ...parts: Part[]) => ({label, num: sum(parts), plus: true});
export const levelPart = (b: Build, o: Owner, times = 1): Part => ({label: `${times === 1 ? "" : `${times} × `}${o.cls ? b.db.need("class", o.cls).name : "Character"} level ${level(b, o)}`, value: level(b, o) * times});
export const hooks = (b: Build) => hooksOf.get(b)!;
export const prop = (i: Ent, p: string): boolean => (i.property || []).some((x: any) => String(x.uid ?? x).split("|")[0] === p);
export const isMelee = (i: Ent): boolean => String(i.type).split("|")[0] === "M";
export const isRanged = (i: Ent): boolean => String(i.type).split("|")[0] === "R";
/** Advantage, always on or with the condition named. */
export const adv = (b: Build, o: Owner, on: string[], text = "Advantage"): void => { for (const x of on) b.note(x, text, o.src); };
