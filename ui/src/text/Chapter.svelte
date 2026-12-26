<script lang="ts">
	// A chapter of a book or an adventure, or one passage of it, with the way up, back and on.
	import type {Page, Tome} from "../../../engine/index.ts";
	import {grimoire} from "../lib/grimoire.svelte.ts";
	import Entries from "./Entries.svelte";
	let {id, onsearch}: {id: string; /** Searches this book alone. */ onsearch: (t: Tome) => void} = $props();
	const tome = $derived<Tome>(grimoire.tome(id.split("/")[0])!);
	const whole = $derived(!id.includes("/"));
	/** Some chapters are as long as a small book. The first page stands at once, the rest follows while it is read. */
	let shown = $state(8);
	function grow (p: Page): void { shown = 8; const more = () => { if (shown < p.entries.length) { shown += 8; setTimeout(more, 30); } }; setTimeout(more, 60); }
	const page = $derived(whole ? null : grimoire.page(id).then(p => { grow(p); return p; }));
	const year = (t: Tome) => t.published.slice(0, 4);
</script>

{#if whole}
	<article class="entry">
		<header><h2>{tome.name}</h2><p class="kind">{tome.story ? "Adventure" : "Book"}, {year(tome)}</p></header>
		{#if grimoire.within !== tome}<p><button class="words" onclick={() => onsearch(tome)}>Search only in this {tome.story ? "adventure" : "book"}</button></p>{/if}
		{#if tome.story}<p class="hint">This book tells how the story goes. If you play in it, ask your DM before you read on.</p>{/if}
		<ol>{#each tome.chapters as c, i}<li><button class="link" onclick={() => grimoire.turn("page", `${tome.id}/${i}/0`)}>{c}</button></li>{/each}</ol>
	</article>
{:else}
	{#await page then p}
		{#if p}
			<article class="entry">
				<p class="way"><button class="link" onclick={() => grimoire.turn("page", tome.id)}>{tome.name}</button>{#each p.up as u}{" › "}<button class="link" onclick={() => grimoire.turn("page", u.id)}>{u.id.endsWith("/0") ? tome.chapters[p.chapter] : u.name}</button>{/each}</p>
				<header><h2>{p.name}</h2></header>
				{#if p.kids.length > 3}<details><summary>In this part</summary><ul class="plain">{#each p.kids as k}<li><button class="link" onclick={() => grimoire.turn("page", k.id)}>{k.name}</button></li>{/each}</ul></details>{/if}
				<Entries entries={p.entries.slice(0, shown)} depth={0} />
				<p class="on">
					{#if p.chapter > 0}<button class="words" onclick={() => grimoire.turn("page", `${tome.id}/${p.chapter - 1}/0`)}>‹ {tome.chapters[p.chapter - 1]}</button>{/if}<span></span>
					{#if p.chapter < tome.chapters.length - 1}<button class="words" onclick={() => grimoire.turn("page", `${tome.id}/${p.chapter + 1}/0`)}>{tome.chapters[p.chapter + 1]} ›</button>{/if}
				</p>
			</article>
		{/if}
	{:catch}<p class="hint">This page could not be opened.</p>{/await}
{/if}

<style>
	header { margin-bottom: 12px; }
	h2 { font: 700 34px/1.05 var(--title); color: var(--deep); }
	.kind, .hint { font: italic 16px/1.35 var(--text); color: var(--ink-soft); margin-top: 3px; }
	.words { margin-left: -6px; }
	.way { font-size: 15px; line-height: 1.35; color: var(--ink-soft); margin-bottom: 8px; }
	ol { list-style: none; padding: 0; margin: 14px 0 0; font-size: 18.5px; }
	li + li { margin-top: 5px; }
	details { margin: 0 0 14px; padding: 6px 0; border-block: 1px solid rgb(var(--line) / .4); }
	summary { cursor: pointer; font: 500 17px/1.3 var(--caps); color: var(--ink-soft); }
	details ul { margin: 6px 0 4px; }
	.on { display: flex; justify-content: space-between; gap: 20px; margin-top: 28px !important; padding-top: 10px; border-top: 1px solid rgb(var(--line) / .5); }
</style>
