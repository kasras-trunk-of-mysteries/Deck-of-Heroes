<script lang="ts">
	// A word of the game on the sheet itself. Tapping it opens its rule, in the hero's own edition. Words the book doesn't explain stay plain.
	import type {Snippet} from "svelte";
	import {lookUp, type Kind} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	import {grimoire} from "../lib/grimoire.svelte.ts";
	let {word, kind, uid, children}: {word?: string; /** The rule itself, when the word isn't its name. */ kind?: Kind; uid?: string; children: Snippet} = $props();
	const edition = $derived(game.hero?.edition ?? grimoire.edition);
	const rule = $derived(kind && uid ? (game.db!.get(kind, uid) ? {kind, uid} : undefined) : word ? lookUp(game.db!, edition, word) : undefined);
</script>

{#if rule}<button class="term" onclick={e => { e.stopPropagation(); game.read_(rule.kind, rule.uid); }}>{@render children()}</button>{:else}{@render children()}{/if}

<style>
	.term { font: inherit; color: inherit; letter-spacing: inherit; border-radius: 3px; }
	.term:hover, .term:focus-visible { color: var(--deep); text-decoration: underline dotted; text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
</style>
