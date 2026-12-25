// Which dice fall for what is in the hand, and what they say when they have come to rest.
import {SOLID, type Die} from "./solids.ts";

export type Way = "plain" | "higher" | "lower";
/** The dice to choose from. A d100 is two dice: one for the tens, one for the ones. */
export const KINDS = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"] as const;
export type Kind = typeof KINDS[number];
export type Count = Record<Kind, number>;
export const MOST = 40;
/** `kind` and `turn`: which question a die belongs to. */
export interface Fall { die: Die; kind: Kind; turn: number }
export interface Told { sum: number; parts: {kind: Kind; got: number[]; not: number[]}[]; plus: number; way: Way }

/** With Advantage or Disadvantage every d20 has a second one beside it. */
export function falls (count: Count, way: Way): Fall[] {
	return KINDS.flatMap(kind => Array.from({length: count[kind]}, (_, turn): Fall[] => {
		if (kind === "d100") return [{die: "d100", kind, turn}, {die: "d10", kind, turn}];
		return Array.from({length: kind === "d20" && way !== "plain" ? 2 : 1}, () => ({die: kind, kind, turn}));
	}).flat());
}

/** Reads the numbers off the dice. `up`: the face that decides, for each die. `dim`: the dice that don't count. */
export function read (dice: Fall[], up: number[], way: Way, plus: number): {told: Told; dim: boolean[]} {
	const value = dice.map((f, i) => SOLID[f.die].faces[up[i]].value), dim = dice.map(() => false), parts: Told["parts"] = [];
	for (const kind of KINDS) {
		const part = {kind, got: [] as number[], not: [] as number[]};
		for (let turn = 0; ; turn++) {
			const at = dice.flatMap((f, i) => (f.kind === kind && f.turn === turn ? [i] : []));
			if (!at.length) break;
			const [a, b] = at;
			// 00 and 0 together are 100, and a 0 alone is a 10
			if (kind === "d100") part.got.push(value[a] + value[b] || 100);
			else if (at.length === 2) {
				const first = (way === "higher") === (value[a] >= value[b]), [keep, drop] = first ? [a, b] : [b, a];
				part.got.push(value[keep]); part.not.push(value[drop]); dim[drop] = true;
			} else part.got.push(kind === "d10" ? value[a] || 10 : value[a]);
		}
		if (part.got.length) parts.push(part);
	}
	return {told: {sum: parts.reduce((s, p) => s + p.got.reduce((x, y) => x + y, 0), plus), parts, plus, way}, dim};
}
