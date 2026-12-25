<script lang="ts">
	// What lies on the table before a hero is picked: the heroes themselves, and the book that knows everything.
	import {game} from "../lib/game.svelte.ts";
	const TABS = [["table", "Heroes"], ["grimoire", "Omniscient Grimoire"]] as const;
</script>

<nav>{#each TABS as [stage, name]}<button class:on={game.stage === stage} aria-current={game.stage === stage ? "page" : undefined} onclick={() => (game.stage = stage)}>{name}</button>{/each}</nav>

<style>
	nav { display: flex; justify-content: center; gap: 32px; }
	button { font: 500 19px/1.2 var(--caps); color: var(--chalk-soft); padding: 4px 2px 6px; border-bottom: 2px solid transparent; }
	button:hover, .on { color: var(--brass-light); }
	.on { border-color: var(--brass); }
</style>
