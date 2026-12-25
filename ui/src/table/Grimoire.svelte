<script lang="ts">
	// The Omniscient Grimoire. On the left what is looked for, on the right the page it stands on.
	import {onMount, setContext, tick} from "svelte";
	import {GROUPS, grimoire as g, type Hit, type Row} from "../lib/grimoire.svelte.ts";
	import type {Place} from "../lib/rich.ts";
	import Chapter from "../text/Chapter.svelte";
	import Reading from "../text/Reading.svelte";
	import {game} from "../lib/game.svelte.ts";
	import Tabs from "./Tabs.svelte";

	let field = $state<HTMLInputElement>(), leaf = $state<HTMLElement>(), left = $state<HTMLElement>();
	let typed = $state(g.find);
	/** Whether every kind to narrow the search to is on show. */
	let every = $state(false);
	const STEP = 14;
	let more = $state<Record<string, number>>({});
	const upTo = (k: string) => more[k] ?? STEP;
	const show = (k: string) => { more = {...more, [k]: upTo(k) + STEP * 4}; };
	onMount(() => { void g.open(); field?.focus(); });

	/** The search waits until the fingers rest for a moment. */
	let wait: ReturnType<typeof setTimeout> | undefined;
	function type (): void { clearTimeout(wait); wait = setTimeout(look, typed.length < 3 ? 160 : 110); }
	function look (): void { clearTimeout(wait); if (g.find !== typed) { g.find = typed; more = {}; g.stories = false; left?.scrollTo({top: 0}); } }
	function pick (group: string | null): void { look(); g.within = null; g.group = group; more = {}; left?.scrollTo({top: 0}); }
	const open = (r: Row) => g.turn(r.kind, r.id);

	const a = $derived(g.answer);
	const word = $derived(GROUPS.find(x => x[0] === g.group)?.[1] ?? "");
	const now = $derived(g.now);
	$effect(() => { void now; void tick().then(() => leaf?.scrollTo({top: 0})); });
	setContext("places", (p: Place["place"]) => void g.go(p));

	const n = (x: number) => x.toLocaleString("en-US");
	const total = $derived(GROUPS.reduce((s, [k]) => s + (k === "book" || k === "story" ? 0 : g.counts[k] ?? 0), 0));
	const books = $derived(g.shelf.filter(t => !t.story)), stories = $derived(g.shelf.filter(t => t.story));
	const size = (k: string) => (k === "book" ? books.length : k === "story" ? stories.length : g.counts[k] ?? 0);

	function key (e: KeyboardEvent): void {
		if (e.altKey && e.key === "ArrowLeft" && g.trail.length > 1) { e.preventDefault(); g.back(); return; }
		const inside = left?.contains(e.target as Node) || e.target === field;
		if (!inside) return;
		const rows = [...left!.querySelectorAll<HTMLButtonElement>(".row")], at = rows.indexOf(e.target as HTMLButtonElement);
		if (e.key === "ArrowDown") { e.preventDefault(); rows[at + 1]?.focus(); } else if (e.key === "ArrowUp" && at >= 0) { e.preventDefault(); (at ? rows[at - 1] : field)?.focus(); } else if (e.key === "Enter" && e.target === field) { look(); void tick().then(() => left?.querySelector<HTMLButtonElement>(".row")?.click()); }
	}
</script>

<svelte:window onkeydown={key} />
{#snippet row(h: Hit)}
	<button class="row" class:here={now?.kind === h.row.kind && now?.id === h.row.id} onclick={() => open(h.row)}><b>{h.row.name}</b> <small>{h.row.note}</small>{#if h.hit}<span class="said">{h.lead}<mark>{h.hit.slice(0, h.len)}</mark>{h.hit.slice(h.len)}</span>{/if}</button>
{/snippet}
{#snippet list(key: string, title: string, hits: Hit[])}
	{#if hits.length}
		<h3>{title} <small>{n(hits.length)}</small></h3>
		{#each hits.slice(0, upTo(key)) as h (h.row.kind + h.row.id)}{@render row(h)}{/each}
		{#if hits.length > upTo(key)}<button class="words more" onclick={() => show(key)}>Show more</button>{/if}
	{/if}
{/snippet}

<div class="table">
	<header><span></span><Tabs /><button class="words" onclick={() => (game.drawer = true)}>Table rules</button></header>
	<div class="book">
		<div class="leaf paper">
			<div class="top">
				<input bind:this={field} type="text" placeholder="Search everything" aria-label="Search everything" bind:value={typed} oninput={type} onfocus={e => e.currentTarget.select()} spellcheck="false">
				{#if g.group || g.within}<p class="only">Only {g.within ? g.within.name : word}. <button class="words" onclick={() => pick(null)}>Search everything</button></p>{/if}
			</div>
			<div class="scroll in" bind:this={left}>
				{#if g.state === "failed"}<p class="hint">The Grimoire could not be opened. <button class="words" onclick={() => void g.open()}>Try again</button></p>
				{:else if g.state !== "open"}<p class="hint">The pages are turning…</p>
				{:else if g.find.trim()}
					{#if !g.group && !g.within}
						{@const kinds = GROUPS.filter(([k]) => a.by[k])}
						{#if kinds.length > 1}<p class="kinds">{#each every ? kinds : kinds.slice(0, 3) as [k, name]}<button class="words" onclick={() => pick(k)}>{name} <small>{n(a.by[k])}</small></button>{/each}{#if kinds.length > 3}<button class="words" onclick={() => (every = !every)}>{every ? "fewer" : "more kinds…"}</button>{/if}</p>{/if}
					{/if}
					{#if a.guess}<p class="hint">Nothing is called “{g.find.trim()}”. These come closest.</p>{/if}
					{@render list("names", "By name", a.names)}
					{@render list("texts", "In the text", a.texts)}
					{#if a.storyNames.length + a.storyTexts.length}
						<h3>In adventures <small>{n(a.storyNames.length + a.storyTexts.length)}</small></h3>
						{#if g.stories}{#each a.storyNames.slice(0, upTo("sn")) as h (h.row.kind + h.row.id)}{@render row(h)}{/each}{#if a.storyNames.length > upTo("sn")}<button class="words more" onclick={() => show("sn")}>Show more</button>{/if}
							{#each a.storyTexts.slice(0, upTo("st")) as h (h.row.kind + h.row.id)}{@render row(h)}{/each}{#if a.storyTexts.length > upTo("st")}<button class="words more" onclick={() => show("st")}>Show more</button>{/if}
						{:else}<p class="hint">They can give a story away. <button class="words" onclick={() => (g.stories = true)}>Show them</button></p>{/if}
					{/if}
					{#if !a.names.length && !a.texts.length && !a.storyNames.length && !a.storyTexts.length}<p class="hint">{g.read < 1 ? "Nothing yet. The books are still being opened…" : "Nothing in any book fits these words."}</p>{/if}
				{:else if g.within}
					{@const t = g.within}
					{#each t.chapters as c, i}<button class="row" class:here={now?.id === `${t.id}/${i}/0`} onclick={() => g.turn("page", `${t.id}/${i}/0`)}><b>{c}</b></button>{/each}
				{:else if g.group === "book" || g.group === "story"}
					{#each g.group === "book" ? books : stories as t (t.id)}<button class="row" class:here={now?.id === t.id} onclick={() => g.turn("page", t.id)}><b>{t.name}</b> <small>{t.published.slice(0, 4)}</small></button>{/each}
				{:else if g.group}
					{#each g.all.slice(0, upTo("all") * 4) as r (r.kind + r.id)}{@render row({row: r})}{/each}
					{#if g.all.length > upTo("all") * 4}<button class="words more" onclick={() => show("all")}>Show more</button>{/if}
				{:else}
					{#each GROUPS as [k, name]}<button class="row group" onclick={() => pick(k)}><b>{name}</b> <small>{size(k) ? n(size(k)) : ""}</small></button>{/each}
				{/if}
			</div>
			{#if g.state === "open" && g.read < 1}<p class="reading">Opening the books… {Math.round(g.read * 100)}%</p>{/if}
		</div>
		<div class="leaf paper right">
			{#if g.trail.length > 1}<button class="words back" onclick={() => g.back()}>‹ Back</button>{/if}
			<div class="scroll in" bind:this={leaf}>
				{#if !now}
					<div class="blank"><h2>Omniscient Grimoire</h2><p>Every spell, creature, item and rule, {g.shelf.length ? `${n(total)} entries, with the full text of ${books.length} books and ${stories.length} adventures` : "every book and every adventure"}.</p><p>Type a name, half a word, or anything you remember from a text.</p></div>
				{:else}
					{#key now}{#if now.kind === "page"}<Chapter id={now.id} onsearch={t => { typed = ""; look(); g.within = t; field?.focus(); }} />{:else}<Reading kind={now.kind} uid={now.id} />{/if}{/key}
				{/if}
			</div>
		</div>
	</div>
</div>

<style>
	.table { height: 100%; display: flex; flex-direction: column; padding: 20px 54px 22px; }
	header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
	header > :last-child { justify-self: end; }
	.book { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr 1.25fr; width: 100%; max-width: 1180px; margin: 14px auto 0; filter: drop-shadow(0 22px 28px rgb(0 0 0 / .6)); }
	.leaf { position: relative; min-height: 0; min-width: 0; display: flex; flex-direction: column; padding: 22px 0 14px; border-radius: 5px 0 0 5px; box-shadow: inset -28px 0 32px -18px rgb(70 42 12 / .5), inset 0 0 40px rgb(120 84 34 / .25); }
	.right { border-radius: 0 5px 5px 0; box-shadow: inset 28px 0 32px -18px rgb(70 42 12 / .5), inset 0 0 40px rgb(120 84 34 / .25); }
	.top { padding: 0 34px 8px; }
	input { width: 100%; padding: 6px 4px 8px; border: 0; border-bottom: 2px solid var(--brass-dark); background: none; color: var(--ink); font: 500 24px/1.2 var(--text); user-select: text; }
	input::placeholder { color: var(--ink-soft); opacity: .75; font-style: italic; font-weight: 400; }
	input:focus { outline: none; border-color: var(--deep); }
	.only { font-size: 16px; margin-top: 6px; color: var(--ink-soft); }
	.in { flex: 1; min-height: 0; padding: 4px 34px 16px; }
	.right .in { padding-left: 42px; }
	.kinds { display: flex; flex-wrap: wrap; gap: 0 12px; margin: 0 -6px 2px; font-size: 16px; }
	h3 { font: 700 21px/1.2 var(--title); color: var(--deep); margin: 14px 0 3px; }
	small { font: italic 14.5px/1.25 var(--text); color: var(--ink-soft); }
	.row { display: block; width: 100%; padding: 5px 0 6px; border-bottom: 1px solid rgb(122 90 34 / .28); color: var(--ink); line-height: 1.25; overflow-wrap: anywhere; }
	.row b { font-weight: 500; font-size: 18px; }
	.row:hover b, .here b { color: var(--deep); }
	.here b { font-weight: 700; }
	.group { display: flex; justify-content: space-between; align-items: baseline; padding: 7px 0 8px; }
	.group b { font-size: 19.5px; }
	.said { display: block; font-size: 15.5px; line-height: 1.32; color: var(--ink-soft); margin-top: 1px; }
	mark { background: none; color: var(--ink); font-weight: 700; }
	.more { margin: 5px 0 0 -6px; }
	.hint { font-style: italic; color: var(--ink-soft); margin: 8px 0; }
	.reading { padding: 6px 34px 0; font: italic 14.5px/1.2 var(--text); color: var(--ink-soft); }
	.back { align-self: flex-start; margin: -10px 0 2px 36px; }
	.blank { height: 100%; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; gap: 12px; padding: 0 40px; color: var(--ink-soft); font-size: 18px; }
	.blank h2 { font: 700 40px/1.05 var(--title); color: var(--deep); }
</style>
