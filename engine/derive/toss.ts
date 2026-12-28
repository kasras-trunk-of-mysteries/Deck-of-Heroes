// What is thrown for an attack: the d20, and afterwards the dice of its damage with whatever comes along this time.
import type {Attack, Damage, Extra, Sheet} from "../model.ts";

export type DieKind = "d4" | "d6" | "d8" | "d10" | "d12" | "d20" | "d100";
/** One kind of damage: its dice and what is added to them. */
export interface Hurt { dice: Partial<Record<DieKind, number>>; plus: number; type: string }
/** Something that may come along with a hit. `crit`: it only comes with a Critical Hit, or a 20. */
export interface Rider { label: string; extra: Pick<Extra, "dice" | "type" | "instead">; on20: boolean }

/** "2d6", "1d8 + 3" or "7". Nothing if it is anything else, so that nothing is ever thrown for a text that wasn't understood. */
export function readDice (text: string): Pick<Hurt, "dice" | "plus"> | null {
	const out: Pick<Hurt, "dice" | "plus"> = {dice: {}, plus: 0};
	const t = text.replace(/\s+/g, "").replace(/−/g, "-");
	if (!/^[+-]?(?:\d*d(?:4|6|8|10|12|20|100)|\d+)(?:[+-](?:\d*d(?:4|6|8|10|12|20|100)|\d+))*$/.test(t)) return t ? null : out;
	for (const [, sign, n, faces, flat] of t.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/g)) {
		if (flat) { out.plus += Number(`${sign}${flat}`); continue; }
		if (sign === "-") return null;
		const k = `d${faces}` as DieKind; out.dice[k] = (out.dice[k] ?? 0) + Number(n || 1);
	}
	return out;
}
/** "1d6 Cold + 2d6 Necrotic", as it stands behind a line of damage. */
const readMore = (more?: string): Hurt[] => (more ?? "").split(" + ").flatMap(x => { const m = /^(\S+) ?(.*)$/.exec(x), d = m && readDice(m[1]); return d ? [{...d, type: m[2]}] : []; });

/** Lines of a stat block that begin with "Also" are dealt on top of the first. All others are different ways to hit. */
export const waysToHit = (a: Attack): Damage[] => a.damage.filter(d => d.label !== "Also" && (d.dice || d.bonus.value > 0));

export function riders (a: Attack, s: Pick<Sheet, "classNumbers">, way: Damage): Rider[] {
	const out: Rider[] = a.extras.filter(x => readDice(x.dice)).map(x => ({label: `${x.instead ? "instead " : ""}${x.dice} ${x.type} ${x.when ?? ""}`.trim(), extra: x, on20: /\b(?:roll of (?:a )?20|critical hit)\b/i.test(x.when ?? "")}));
	// "The attack must use a Finesse or a Ranged weapon", and its extra damage has the type of the weapon
	const sneak = s.classNumbers.find(c => c.label === "Sneak Attack")?.value;
	if (sneak && readDice(sneak) && a.uid && (a.kind === "ranged" || a.properties.some(p => /^Finesse/.test(p)))) out.push({label: `${sneak} ${way.type} with Sneak Attack`, extra: {dice: sneak, type: way.type}, on20: false});
	// 2014: "When you make a melee weapon attack using Strength". 2024: "an attack using Strength—with either a weapon or an Unarmed Strike", thrown ones too
	const rage = s.classNumbers.find(c => c.label === "Rage Damage");
	if (rage && readDice(rage.value) && a.ability === "str" && (/\|xphb$/.test(rage.from.uid ?? "") || a.kind !== "ranged" && way.label !== "Thrown")) out.push({label: `${rage.value} ${way.type} while raging`, extra: {dice: rage.value, type: way.type}, on20: false});
	// They are switched on by their label, so two alike need different ones
	return out.map((r, i) => { const n = out.slice(0, i).filter(x => x.label === r.label).length; return n ? {...r, label: `${r.label} (${n + 1})`} : r; });
}

/** All damage of one hit. On a Critical Hit every die is thrown twice, and what is added stays as it is. */
export function hurts (a: Attack, way: Damage, with_: Rider[] = [], crit = false): Hurt[] {
	const base = {...(readDice(way.dice) ?? {dice: {}, plus: 0}), type: way.type};
	base.plus += way.bonus.value;
	const swap = with_.find(r => r.extra.instead);
	const also = a.damage.filter(d => d.label === "Also").map((d): Hurt => { const r = readDice(d.dice) ?? {dice: {}, plus: 0}; return {...r, plus: r.plus + d.bonus.value, type: d.type}; });
	const more = readMore(way.more), rest = with_.filter(r => !r.extra.instead).map((r): Hurt => ({...readDice(r.extra.dice)!, type: r.extra.type}));
	// "3d6 instead": it takes the place of the smaller extra of the same type
	if (swap) { const at = more.findIndex(m => m.type === swap.extra.type); if (at >= 0) more.splice(at, 1); rest.push({...readDice(swap.extra.dice)!, type: swap.extra.type}); }
	const all = [base, ...also, ...more, ...rest], out: Hurt[] = [];
	for (const h of all) {
		const same = out.find(x => x.type === h.type);
		const to = same ?? {dice: {}, plus: 0, type: h.type};
		for (const [k, n] of Object.entries(h.dice) as [DieKind, number][]) to.dice[k] = (to.dice[k] ?? 0) + n * (crit ? 2 : 1);
		to.plus += h.plus;
		if (!same) out.push(to);
	}
	return out;
}

/** Shares out what the dice show among the kinds of damage they were thrown for. `got`: the numbers for each kind of die, in the order they were thrown. */
export function shareOut (list: Hurt[], got: Partial<Record<DieKind, number[]>>): {type: string; n: number}[] {
	const at: Partial<Record<DieKind, number>> = {};
	return list.map(h => {
		let n = h.plus;
		for (const [k, many] of Object.entries(h.dice) as [DieKind, number][]) { const from = at[k] ?? 0; for (const x of (got[k] ?? []).slice(from, from + many)) n += x; at[k] = from + many; }
		// A penalty can make a hit do nothing, but never heal
		return {type: h.type, n: Math.max(0, n)};
	});
}
