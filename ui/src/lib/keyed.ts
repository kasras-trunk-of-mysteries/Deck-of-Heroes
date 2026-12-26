/**
 * Keys for a list on screen. If two entries had the same one, Svelte would stop the whole page, and heroes may well have something twice:
 * an infusion learned twice, two rooms of a kind, two of the same dagger. The second one gets a number behind its key.
 * Every list with a key goes through here (`tests/lists.test.ts` looks): `{#each keyed(list, x => x.id) as {one: x, nth} (nth)}`
 */
export function keyed<L extends readonly unknown[]> (list: L | null | undefined, key: (one: L[number]) => unknown): {one: L[number]; nth: string}[] {
	const seen = new Map<string, number>();
	return (list ?? []).map((one: L[number]) => {
		const k = String(key(one)), n = seen.get(k) ?? 0;
		seen.set(k, n + 1);
		return {one, nth: n ? `${k} (${n + 1})` : k};
	});
}
