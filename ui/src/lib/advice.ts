// Where a class wants its best scores, in the order its own book gives.
import {ABILITIES, ABILITY_NAME, plain, type Ability, type Db, type Ent, type Scores} from "../../../engine/index.ts";

export interface Advice { scores: Scores; /** What the book says about it, if it says anything. */ say?: string; relies?: string }
const VALUES = [15, 14, 13, 12, 10, 8];
const names = (s: string): Ability[] => [...s.matchAll(new RegExp(Object.values(ABILITY_NAME).join("|"), "g"))].map(m => ABILITIES.find(a => ABILITY_NAME[a] === m[0])!);

function find (x: any, name: string): any {
	if (!x || typeof x !== "object") return undefined;
	if (x.name === name) return x;
	for (const v of Object.values(x)) { const f = find(v, name); if (f) return f; }
}

/** Any six numbers, laid out in the order this class wants them. */
export function lay (values: number[], order: Ability[]): Scores {
	const v = [...values].sort((x, y) => y - x);
	return Object.fromEntries(order.map((a, i) => [a, v[i]])) as Scores;
}
export const orderOf = (s: Scores): Ability[] => [...ABILITIES].sort((a, b) => s[b]! - s[a]!);

export function advice (db: Db, cls: Ent | undefined, table: Map<string, Scores>): Advice {
	const fill = (first: Ability[]): Scores => lay(VALUES, [...new Set<Ability>([...first, "con", "dex", "wis", "cha", "str", "int"])]);
	if (!cls) return {scores: lay(VALUES, [...ABILITIES])};
	const row = cls.source === "XPHB" ? table.get(cls.name.toLowerCase()) : undefined;
	if (row) return {scores: {...row}, say: `The book suggests this spread for a ${cls.name}.`};
	// 2014: "First, Wisdom should be your highest ability score, followed by Strength or Constitution. Second, choose the acolyte background."
	const quick = find(db.fluff.get(`class:${cls._uid}`), "Quick Build");
	const words = quick ? /First, (.+?)(?= Second,|$)/.exec(plain(String(quick.entries[0])))?.[1] : undefined;
	if (words) {
		const [line, then = ""] = words.split(/(?<=\.) /);
		const [best, next = /next-highest score should be .+/.exec(then)?.[0] ?? ""] = line.split("followed by");
		const a = names(best), b = names(next);
		return {scores: fill([a[0], ...b.slice(0, 1), ...a, ...b]), say: `The book's advice: ${line}`, relies: a.map(x => ABILITY_NAME[x]).join(" or ")};
	}
	const main = (cls.primaryAbility ?? []).flatMap((x: any) => ABILITIES.filter(a => x[a]));
	return {scores: fill(main), relies: main.map((a: Ability) => ABILITY_NAME[a]).join(" or ") || undefined};
}
