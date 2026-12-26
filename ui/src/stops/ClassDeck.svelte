<script lang="ts">
	// The classes, with plain answers for someone who has never heard of any of them. An answer only thins out the deck, it changes nothing about the hero.
	import Deck from "../cards/Deck.svelte";
	import {classDeck, LEANINGS, putAway} from "../cards/deck.ts";
	import {game} from "../lib/game.svelte.ts";
	import Heading from "./Heading.svelte";

	let {onchoose}: {onchoose: (id: string) => void} = $props();
	const db = game.db!;
	const all = $derived(classDeck(db, game.hero!, game.book!.likes));
	let lean = $state("");
	const items = $derived(lean ? all.filter(i => LEANINGS[lean].includes(i.title.toLowerCase())) : all);
</script>

<Heading title="Choose a class" ask="What does your hero do when trouble comes?" />
<div class="answers">
	{#each Object.keys(LEANINGS) as l}<button class:on={lean === l} aria-pressed={lean === l} onclick={() => (lean = lean === l ? "" : l)}>{l}</button>{/each}
</div>
<div class="fill">{#key lean}<Deck {items} chosen={game.hero!.levels[0]?.cls} away={putAway(db, game.hero!, "class")} make={{kind: "class"}} verb="Choose the" {onchoose} onlater={() => game.skip()} />{/key}</div>

<style>
	.fill { flex: 1; min-height: 0; --cover: 123px; }
	.answers { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 22px; margin: -8px auto 8px; }
	/* An open card lies on top of them */
	.answers:has(+ .fill :global(.page)) { visibility: hidden; }
	button { padding: 3px 2px; font-style: italic; font-size: 16.5px; line-height: 1.3; color: var(--chalk-soft); border-bottom: 1.5px solid transparent; text-shadow: 0 1px 3px rgb(var(--halo)); }
	button:hover { color: var(--chalk); }
	.on { color: var(--brass-light); border-color: var(--brass); }
</style>
