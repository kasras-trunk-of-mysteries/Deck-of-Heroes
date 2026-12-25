// Finds what someone meant, not only what they typed: half words, typos, missing spaces, initials. Something close always comes back.

export const tidy = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’`]/g, "").replace(/[^a-z0-9+]+/g, " ").trim();

/** How many slips turn one word into the start of another. A slip is a wrong, missing, extra or swapped letter. */
export function slips (typed: string, word: string, whole = false): number {
	const n = typed.length, m = Math.min(word.length, whole ? word.length : n + 3);
	let two: number[] = [], one = Array.from({length: m + 1}, (_, j) => j);
	for (let i = 1; i <= n; i++) {
		const now = [i];
		for (let j = 1; j <= m; j++) {
			const same = typed[i - 1] === word[j - 1];
			now[j] = Math.min(one[j] + 1, now[j - 1] + 1, one[j - 1] + (same ? 0 : 1));
			if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) now[j] = Math.min(now[j], two[j - 2] + 1);
		}
		two = one; one = now;
	}
	return whole ? one[m] : Math.min(...one);
}

/** 1 for a perfect start, 0 for nothing alike. Longer words forgive more slips. */
function alike (typed: string, word: string): number {
	if (word.startsWith(typed)) return 1;
	if (typed.length > 2 && word.includes(typed)) return .9;
	const off = slips(typed, word), fair = typed.length < 3 ? 0 : typed.length < 5 ? 1 : typed.length < 8 ? 2 : 3;
	const close = 1 - off / Math.max(typed.length, 1);
	// The first letter is rarely the wrong one
	return off <= fair ? close * (typed[0] === word[0] ? .88 : .74) : close * .5;
}

/** From 1000 for the exact name down to 0. Above 400 it is a real match. */
export const score = (typed: string, name: string): number => rate(tidy(typed), tidy(name));
/** The same for words that are tidied already. */
export function rate (q: string, n: string): number {
	if (!q) return 0;
	if (n === q) return 1000;
	const short = Math.min(60, n.length - q.length);
	if (n.startsWith(q)) return 940 - short;
	if (` ${n}`.includes(` ${q}`)) return 880 - short;
	const qj = q.replaceAll(" ", ""), nj = n.replaceAll(" ", "");
	if (nj === qj) return 960;
	if (nj.startsWith(qj)) return 860 - short;
	if (qj.length > 2 && nj.includes(qj)) return 760 - short;
	const words = n.split(" ");
	if (qj.length > 1 && qj.length === words.length && words.every((w, i) => w[0] === qj[i])) return 700;
	const parts = q.split(" ").map(t => Math.max(...words.map(w => alike(t, w))));
	const byWords = Math.min(...parts) >= .5 ? 340 + 320 * (parts.reduce((x, y) => x + y, 0) / parts.length) : 200 * (parts.reduce((x, y) => x + y, 0) / parts.length);
	const joined = alike(qj, nj);
	return Math.round(Math.max(byWords, joined > .55 ? 330 + 320 * joined : 200 * joined) - short / 4);
}

export interface Found<T> {
	/** Matches by name, best first. */
	hits: T[];
	/** True when nothing really matched and `hits` holds the closest names instead. */
	guess: boolean;
	/** Not named like it, but their text or facts mention it. */
	also: T[];
}
const REAL = 560;

export function search<T> (typed: string, items: T[], name: (t: T) => string, about?: (t: T) => string): Found<T> {
	const q = tidy(typed);
	if (!q) return {hits: items, guess: false, also: []};
	const rated = items.map(item => ({item, at: score(q, name(item))})).sort((a, b) => b.at - a.at || name(a.item).localeCompare(name(b.item)));
	const best = rated[0]?.at ?? 0;
	// Once something fits well, distant likenesses only get in the way
	const hits = rated.filter(r => r.at >= Math.max(REAL, best >= 860 ? 700 : best - 160)).map(r => r.item);
	const tokens = q.split(" ");
	const chosen = new Set(hits);
	const also = about && q.length > 2 ? items.filter(i => { if (chosen.has(i)) return false; const t = ` ${about(i)}`; return tokens.every(w => t.includes(` ${w}`)); }) : [];
	if (hits.length || also.length) return {hits, guess: false, also};
	return {hits: rated.slice(0, 6).map(r => r.item), guess: true, also: []};
}
