<script lang="ts">
	// Finds one thing by its name, half typed or misspelled, and hands it over.
	import type {Ent} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {itemLine} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import {search} from "../lib/search.ts";
	let {label = "Put something in your pack", from, take, verb = "Take it"}: {label?: string; from?: Ent[]; take?: (e: Ent) => void; verb?: string} = $props();
	const db = game.db!, all = $derived(from ?? db.all("item").filter(i => !i._isGroup && !i._isVariant));
	let find = $state("");
	const hits = $derived(find.trim() ? search(find, all, (e: Ent) => e.name).hits.slice(0, 6) : []);
	const choose = (e: Ent) => { (take ?? ((x: Ent) => game.find(x._uid)))(e); find = ""; };
</script>

<div class="packing">
	<input type="text" placeholder={label} aria-label={label} bind:value={find} onkeydown={e => { if (e.key === "Enter" && hits[0]) choose(hits[0]); }}>
	{#if hits.length}<ul>{#each keyed(hits, e => e._uid) as {one: e, nth} (nth)}<li><button class="link" onclick={() => game.read_("item", e._uid)}>{e.name}</button> <small>{[itemLine(db, e), e.source].filter(Boolean).join(", ")}</small> <button class="words" onclick={() => choose(e)}>{verb}</button></li>{/each}</ul>
	{:else if find.trim()}<p>Nothing is called that.</p>{/if}
</div>

<style>
	.packing { margin: 6px 0; }
	input { width: min(100%, 340px); height: auto; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); padding: 3px 4px; font: 500 16.5px/1.2 var(--text); color: var(--ink); }
	input:focus { outline: none; border-color: var(--deep); }
	ul { list-style: none; padding: 2px 0 0; }
	li { display: flex; align-items: baseline; gap: 10px; border-bottom: 1px solid rgb(var(--line) / .2); padding: 1px 0; font-size: 16px; }
	small { flex: 1; min-width: 0; font: italic 400 14px/1.2 var(--text); color: var(--ink-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.words { font-size: 15px; padding: 2px 0; }
	p { font-style: italic; color: var(--ink-soft); }
</style>
