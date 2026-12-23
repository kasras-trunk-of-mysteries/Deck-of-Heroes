<script lang="ts">
	// The bottom of every screen: one brass plate, and at most a few quiet words beside it.
	import type {Snippet} from "svelte";
	let {label = "Next", ready = true, onact, left, right}: {label?: string; ready?: boolean; onact: () => void; left?: Snippet; right?: Snippet} = $props();
	const key = (e: KeyboardEvent) => { if (e.key === "Enter" && ready && !(e.target as HTMLElement).closest?.("button, input, textarea") && !document.querySelector(".over")) onact(); };
</script>

<svelte:window onkeydown={key} />
<div class="foot">
	<div class="l">{@render left?.()}</div>
	<button class="plate" disabled={!ready} onclick={onact}>{label}</button>
	<div class="r">{@render right?.()}</div>
</div>

<style>
	.foot { display: grid; grid-template-columns: 1fr auto 1fr; gap: 24px; align-items: center; padding: 16px 0 4px; }
	.l { justify-self: end; text-align: right; }
</style>
