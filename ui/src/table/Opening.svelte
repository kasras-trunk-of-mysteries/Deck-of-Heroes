<script lang="ts">
	// The first thing on screen: a short wait while the rules are read.
	import {game} from "../lib/game.svelte.ts";
</script>

<div class="opening">
	<h1>Deck of Heroes</h1>
	{#if game.stage === "blocked"}
		<p>This folder can't be written to, so there is nowhere to keep your heroes.</p>
		<p class="soft">{game.folder}</p>
		<button class="plate" onclick={() => game.chooseFolder()}>Choose another folder</button>
	{:else if game.stage === "failed"}
		<p>The deck couldn't be opened.</p><p class="soft">{game.trouble}</p>
		<button class="plate" onclick={() => location.reload()}>Try again</button>
	{:else}
		<div class="bar" role="progressbar" aria-valuenow={Math.round(game.loaded * 100)} aria-valuemin="0" aria-valuemax="100"><i style:width="{game.loaded * 100}%"></i></div>
		<p>Shuffling the deck</p>
	{/if}
</div>

<style>
	.opening { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; text-align: center; padding: 30px; }
	h1 { font: 700 72px/1 var(--title); color: var(--brass-light); text-shadow: 0 3px 6px #000; margin-bottom: 22px; }
	p { font-size: 20px; max-width: 560px; }
	.soft { font-size: 16.5px; font-style: italic; color: var(--chalk-soft); }
	.bar { width: 460px; height: 12px; padding: 2px; border-radius: 7px; border: 1.5px solid var(--brass-dark); background: rgb(10 5 2 / .6); }
	.bar i { display: block; height: 100%; border-radius: 4px; background: linear-gradient(#f0d692, #a97f36); transition: width .25s; }
	.plate { margin-top: 18px; }
</style>
