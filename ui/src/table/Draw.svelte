<script lang="ts">
	// A deck of the books, shuffled: draw a card and read it. Cards that the text puts back go back, the others stay out until the deck is shuffled.
	import {plain, type Ent} from "../../../engine/index.ts";
	import {rollDie} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import Entries from "../text/Entries.svelte";
	let {uid}: {uid: string} = $props();
	const db = game.db!, deck = $derived(db.need("deck", uid));
	interface Card { ent: Ent; back: boolean }
	const all = $derived<Card[]>((deck.cards as any[]).flatMap(c => {
		const [name, set, source] = String(c.uid ?? c).split("|"), ent = db.get("card", `${name}|${set}|${source || deck.source}`.toLowerCase()) ?? db.get("card", `${name}|${set}|dmg`.toLowerCase());
		return ent ? Array.from({length: c.count ?? 1}, () => ({ent, back: !!c.replacement})) : [];
	}));
	/** Places in `all`, the newest first. */
	let drawn = $state<number[]>([]);
	const out = $derived(new Set(drawn.filter(i => !all[i].back))), left = $derived(all.map((_, i) => i).filter(i => !out.has(i)));
	const now = $derived(drawn.length ? all[drawn[0]] : undefined);
	const draw = () => { drawn = [left[rollDie(left.length) - 1], ...drawn]; };
</script>

{#if all.length > 1}<div class="draw noprint">
	<p><button class="words" disabled={!left.length} onclick={draw}>{drawn.length ? "Draw another card" : "Draw a card"}</button> <span>{left.length} {left.length === 1 ? "card" : "cards"} in the deck</span>{#if drawn.length}<button class="words" onclick={() => (drawn = [])}>Shuffle all of them</button>{/if}</p>
	{#if now}{#key drawn.length}<div class="card" aria-live="polite">
		<h3>{plain(now.ent.name)}</h3>{#if now.ent.suit}<p class="kind">{now.ent.suit}</p>{/if}
		<Entries entries={now.ent.entries ?? []} depth={2} />
		{#if db.get("reward", `${now.ent.name}, ${now.ent.set}|${now.ent.source}`.toLowerCase())}<p class="hint">This card stays with a hero. On the sheet, under Features, “Add something your DM gave you” holds it by the name {now.ent.name}.</p>{/if}
	</div>{/key}{/if}
	{#if drawn.length > 1}<p class="before">Before it: {drawn.slice(1).map(i => plain(all[i].ent.name)).join(", ")}</p>{/if}
</div>{/if}

<style>
	.draw { margin: 0 0 16px; }
	.draw > p { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; }
	.draw span, .before { color: var(--ink-soft); font-style: italic; }
	.card { margin: 10px 0; padding: 12px 16px; border: 1px solid rgb(var(--line) / .6); outline: 1px solid rgb(var(--line) / .35); outline-offset: 3px; border-radius: 3px; animation: turn .28s ease-out; transform-origin: left; }
	.card h3 { margin: 0 0 4px; }
	@keyframes turn { from { transform: perspective(700px) rotateY(-70deg); opacity: 0; } }
</style>
