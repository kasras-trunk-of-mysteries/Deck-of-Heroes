<script lang="ts">
	// The bottom of every screen: one brass plate, and at most a few quiet words beside it.
	import type {Snippet} from "svelte";
	import {game} from "../lib/game.svelte.ts";
	/** `open`: nothing decided here yet, so it can be left for later. */
	let {label = "Next", ready = true, open = !ready, onact, left, right}: {label?: string; ready?: boolean; open?: boolean; onact: () => void; left?: Snippet; right?: Snippet} = $props();
	/** One choice opened from the sheet may stay half done. */
	const alone = $derived(game.alone && label === "Next");
	const key = (e: KeyboardEvent) => { if (e.key === "Enter" && (ready || alone) && !(e.target as HTMLElement).closest?.("button, input, textarea") && !document.querySelector(".over")) onact(); };
</script>

<svelte:window onkeydown={key} />
<div class="foot">
	<div class="l">{@render left?.()}{#if open && !game.rest && !alone}<button class="words" onclick={() => game.skip()}>Decide later</button>{/if}</div>
	<button class="plate" disabled={!ready && !alone} onclick={onact}>{alone ? "Done" : label}</button>
	<div class="r">{@render right?.()}</div>
</div>

<style>
	.foot { display: grid; grid-template-columns: 1fr auto 1fr; gap: 24px; align-items: center; padding: 16px 0 4px; }
	.l { justify-self: end; text-align: right; }
</style>
