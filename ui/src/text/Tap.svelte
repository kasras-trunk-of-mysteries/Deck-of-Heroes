<script lang="ts">
	// A number that shows its working when tapped.
	import {signed, type Num} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	let {num, title, plus = false, text}: {num: Num; title: string; plus?: boolean; text?: string} = $props();
	const dm = $derived(num.parts.some(p => p.dm));
</script>

<button class="tap" class:dm title={dm ? "Changed by your DM" : undefined} onclick={e => { e.stopPropagation(); game.sum = {title, num, plus}; }} aria-label="{title} {num.value}, show how it adds up">{text ?? (num.die ? (plus && !num.value ? num.die : `${plus ? signed(num.value) : num.value} + ${num.die}`) : undefined) ?? (plus ? signed(num.value) : num.value)}</button>

<style>
	.tap { font: inherit; color: inherit; border-radius: 3px; transition: color var(--quick); }
	.dm { text-decoration: underline dotted; text-decoration-thickness: 1.5px; text-underline-offset: 4px; }
	.tap:hover { color: var(--deep); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
</style>
