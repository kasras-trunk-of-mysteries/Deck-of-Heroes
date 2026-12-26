<script lang="ts">
	// Holds one part of the screen. If it can't be drawn, a short word stands in its place and everything around it goes on working: no hero may ever keep the others from being opened.
	import type {Snippet} from "svelte";
	import {game} from "../lib/game.svelte.ts";
	import Stuck from "./Stuck.svelte";
	let {children, as = "page"}: {children: Snippet; /** A whole page, a paper over the table, or a part of a page. */ as?: "page" | "over" | "part"} = $props();
</script>

<svelte:boundary onerror={e => game.broke(e)}>
	{@render children()}
	{#snippet failed(error, reset)}<Stuck {error} {reset} {as} />{/snippet}
</svelte:boundary>
