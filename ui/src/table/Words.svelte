<script lang="ts">
	// Every word of the game, for when someone at the table uses one that isn't on the screen.
	import {glossary} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {noun} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import {search} from "../lib/search.ts";
	const edition = $derived(game.hero?.edition ?? "2024");
	const all = $derived(glossary(game.db!, edition));
	let typed = $state("");
	const found = $derived(typed.trim() ? search(typed, all, w => w.name).hits.slice(0, 6) : []);
</script>

<label class="find"><span class="soft">What does a word mean?</span><input type="text" placeholder="For example: grappled, cover, long rest" bind:value={typed}></label>
{#if found.length}<ul>{#each keyed(found, w => w.kind + w.uid) as {one: w, nth} (nth)}<li><button class="link" onclick={() => game.read_(w.kind, w.uid)}>{w.name}</button> <small>{noun(w.kind)}</small></li>{/each}</ul>{/if}

<style>
	.find { display: grid; gap: 3px; }
	.soft { font-style: italic; color: var(--ink-soft); }
	input { width: 100%; height: auto; background: rgb(var(--field) / .4); border: 0; border-bottom: 1.5px solid var(--ink-soft); padding: 6px 8px; color: var(--ink); font-size: 17px; }
	ul { list-style: none; padding: 6px 0 0; margin: 0; font-size: 17px; line-height: 1.5; }
	small { font-style: italic; color: var(--ink-soft); margin-left: 6px; }
</style>
