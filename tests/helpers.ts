// Shared by the rule tests: building characters and filling in every open choice.
import {derive, newCharacter, type Ability, type Character, type Choice, type Db, type Sheet} from "../engine/index.ts";

export const scores = (str: number, dex: number, con: number, int: number, wis: number, cha: number): Record<Ability, number> => ({str, dex, con, int, wis, cha});

export function fighter (level: number, more: Partial<Character> = {}): Character {
	const c = newCharacter("2024", "test", "2026-01-01T00:00:00Z");
	c.levels = Array.from({length: level}, () => ({cls: "fighter|xphb"}));
	c.abilities = {method: "array", scores: scores(15, 14, 13, 8, 10, 12)};
	return {...c, ...more, picks: {...c.picks, ...more.picks}};
}

export const SUB = (name: string) => `${name}|fighter|xphb|xphb`;
export const choice = (s: Sheet, id: string): Choice => {
	const c = s.choices.find(x => x.id === id);
	if (!c) throw new Error(`No choice "${id}". There are: ${s.choices.map(x => x.id).join(", ")}`);
	return c;
};

/** A small, repeatable source of variety, so sweeps try different options without being random. */
export function dealer (seed: number): (n: number) => number {
	let x = seed * 2654435761 >>> 0 || 1;
	return n => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
}

/** Fills every open choice with legal options until nothing is left to choose. Fails if it can't. */
/** The same question twice would show up twice on screen, and one answer would count for both. */
export function twice (s: Sheet): string[] { const ids = s.choices.map(c => c.id); return ids.filter((x, i) => ids.indexOf(x) !== i); }

export function fill (char: Character, db: Db, seed = 1): {char: Character; sheet: Sheet} {
	const deal = dealer(seed);
	const c: Character = {...char, picks: {...char.picks}};
	for (let round = 0; round < 60; round++) {
		const s = derive(c, db);
		const open = s.choices.find(x => x.picked.length < x.count);
		if (twice(s).length) throw new Error(`Asked twice: ${twice(s).join(", ")}`);
		if (!open) return {char: c, sheet: s};
		const picked = [...open.picked];
		while (picked.length < open.count) {
			const free = open.options.filter(o => !o.blocked && (open.kind === "points" ? picked.filter(p => p === o.id).length < (open.each ?? 1) : !picked.includes(o.id)));
			if (!free.length) throw new Error(`Dead end at "${open.id}": ${picked.length} of ${open.count} taken, and nothing else is allowed`);
			picked.push(free[deal(free.length)].id);
		}
		c.picks[open.id] = picked;
	}
	throw new Error("Choices never settled");
}
