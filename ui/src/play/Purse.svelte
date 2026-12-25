<script lang="ts">
	// The purse during a game: what was found goes in, what was spent goes out.
	import {coins} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	const s = $derived(game.sheet!);
	let n = $state<number | null>(null);
	const ok = $derived(!!n && n > 0);
	function put (by: 1 | -1): void { if (ok) { game.earn(by * n!); n = null; } }
</script>

<p class="purse"><strong>Purse.</strong> {coins(s.coins)} <span><input type="number" min="0" step="any" placeholder="GP" aria-label="Gold pieces" bind:value={n} onkeydown={e => { if (e.key === "Enter") put(1); }}><button class="link" disabled={!ok} onclick={() => put(1)}>Add</button><button class="link" disabled={!ok} onclick={() => put(-1)}>Take out</button></span></p>

<style>
	.purse { font-size: 17px; margin-top: 8px; display: flex; flex-wrap: wrap; gap: 0 14px; align-items: baseline; }
	span { display: inline-flex; gap: 12px; align-items: baseline; }
	input { width: 74px; height: auto; text-align: center; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); padding: 1px 3px; font: 500 16.5px/1.2 var(--text); color: var(--ink); }
	input:focus { outline: none; border-color: var(--deep); }
	.link:disabled { opacity: .45; text-decoration: none; }
</style>
