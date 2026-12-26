<script lang="ts" module>
	import type {Option} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import type {Start} from "../lib/forms.ts";
	/** A heading of the list. `own`: the form that makes one more of its kind. */
	export interface Shelf { kind: string; title: string; list: Option[]; own?: Start }
</script>

<script lang="ts">
	// Long lists to search, read and take from: on the left what there is, on the right what the book says about it.
	import {untrack} from "svelte";
	import {fade} from "svelte/transition";
	import {spellLine} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import {about} from "../lib/look.ts";
	import {isIt} from "../lib/forms.ts";
	import {search} from "../lib/search.ts";
	import Reading from "../text/Reading.svelte";
	let {label, title, unit, shelves, first, has = new Set(), had = "Already yours", hint, foot, take, close, own, start = ""}: {label: string; title: string; /** "gifts" */ unit: string; shelves: Shelf[]; /** Shown open above the shelves. */ first?: {title: string; list: Option[]}[]; has?: Set<string>; had?: string; hint: string; foot?: string; /** Without it the list is only for reading. */ take?: (o: Option) => void; close: () => void; /** What "Make it yourself" makes when a search finds nothing. */ own?: string; /** The shelf that lies open at first. */ start?: string} = $props();
	const db = game.db!;
	let find = $state(""), open = $state(untrack(() => start)), shown = $state<Option | null>(null);
	const every = $derived(shelves.flatMap(g => g.list));
	const found = $derived.by(() => {
		if (!find.trim()) return null;
		const f = search(find, every, o => o.label, o => about(db, o.kind, o.uid)), hits = new Set(f.hits);
		return {guess: f.guess, best: shelves.length > 1 && !f.guess ? [] : f.hits, groups: f.guess || shelves.length < 2 ? [] : shelves.map(g => ({...g, list: f.hits.filter(o => hits.has(o) && g.list.includes(o))})).filter(g => g.list.length), also: f.also.slice(0, 60)};
	});
	const make = (s: Start, name = "", from = "") => game.makeOwn({...s, name}, tag => { const o = [...shelves.find(g => g.kind === from)?.list ?? [], ...every].find(x => isIt(tag)({id: x.id.slice(x.id.indexOf(":") + 1), uid: x.uid}) || x.label === game.ownOf(tag)?.name.trim()); find = ""; if (o) { shown = o; open = shelves.find(g => g.list.includes(o))?.kind ?? open; if (take && !has.has(o.id)) take(o); } });
	const note = (o: Option): string => o.note ?? (o.kind === "spell" ? spellLine(db.need("spell", o.uid!)) : o.book ?? "");
	const spare = $derived(shelves.find(g => g.kind === own)?.own);
</script>

<svelte:window onkeydown={e => { if (e.key === "Escape" && !game.covered && !game.owning) close(); }} />

{#snippet row(o: Option)}
	<button class={["row", has.has(o.id) && "on", shown?.id === o.id && "see", !take && "plain"]} aria-pressed={take ? has.has(o.id) : undefined} onmouseenter={() => (shown = o)} onfocus={() => (shown = o)} onclick={() => { shown = o; take?.(o); }}>{#if take}<span class="mark" aria-hidden="true"></span>{/if}<span class="name">{o.label}</span><span class="note">{note(o)}</span></button>
{/snippet}

<div class="over" in:fade={{duration: game.still ? 0 : 160}}>
	<div class="book" role="dialog" aria-label={label}>
		<div class="leaf paper">
			<h2>{title}</h2>
			<!-- svelte-ignore a11y_autofocus -->
			<input class="find" type="text" placeholder="Search {every.length} {unit}" bind:value={find} aria-label="Search everything" autofocus>
			<div class="scroll list">
				{#if found}
					{#if found.guess}<p class="soft">Nothing is called that. These come closest.{#if spare}{" "}<button class="link" onclick={() => make(spare!, find)}>Make “{find}” yourself</button>{/if}</p>{/if}
					{#each keyed(found.best, o => o.id) as {one: o, nth} (nth)}{@render row(o)}{/each}
					{#each keyed(found.groups, g => g.kind) as {one: g, nth} (nth)}<h3>{g.title}</h3>{#each keyed(g.list, o => o.id) as {one: o, nth} (nth)}{@render row(o)}{/each}{/each}
					{#if found.also.length}<h3>Mentioned in their text</h3>{#each keyed(found.also, o => o.id) as {one: o, nth} (nth)}{@render row(o)}{/each}{/if}
				{:else}
					{#if take && every.some(o => has.has(o.id))}<h3>{had}</h3>{#each keyed(every.filter(o => has.has(o.id)), o => o.id) as {one: o, nth} (nth)}{@render row(o)}{/each}<hr>{/if}
					{#each keyed((first ?? []).filter(g => g.list.length), g => g.title) as {one: g, nth} (nth)}<h3>{g.title}</h3>{#each keyed(g.list, o => o.id) as {one: o, nth} (nth)}{@render row(o)}{/each}{/each}
					{#each keyed(shelves, g => g.kind) as {one: g, nth} (nth)}
						<button class="kind" aria-expanded={open === g.kind} onclick={() => (open = open === g.kind ? "" : g.kind)}><span>{g.title}</span><small>{g.list.length}</small></button>
						{#if open === g.kind}{#if g.own}<button class="words" onclick={() => make(g.own!, "", g.kind)}>Make your own</button>{/if}{#each keyed(g.list, o => o.id) as {one: o, nth} (nth)}{@render row(o)}{/each}{/if}
					{/each}
					{#if foot}<p class="soft">{foot}</p>{/if}
				{/if}
			</div>
		</div>
		<div class="leaf paper right"><div class="scroll text">{#if shown?.kind && shown.uid && db.get(shown.kind, shown.uid)}{#key shown.uid}<Reading kind={shown.kind} uid={shown.uid} small mine />{/key}{:else}<p class="soft">{hint}</p>{/if}</div></div>
	</div>
	<button class="plate" onclick={close}>Done</button>
</div>

<style>
	.over { position: fixed; inset: 0; z-index: 80; display: flex; flex-direction: column; align-items: center; gap: 16px; background: rgb(var(--cloth) / .92); padding: 30px 36px 22px; }
	.book { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 1020px; width: 100%; }
	.leaf { min-height: 0; display: flex; flex-direction: column; padding: 20px 0 12px; border-radius: 5px 0 0 5px; }
	.right { border-radius: 0 5px 5px 0; }
	.scroll { flex: 1; min-height: 0; }
	.list { padding: 0 18px 8px 20px; }
	.text { padding: 6px 30px 18px 34px; }
	h2 { font: 700 27px/1.1 var(--title); color: var(--deep); margin: 0 26px; }
	h3 { font: 700 19px/1.2 var(--title); color: var(--deep); margin: 12px 0 3px; }
	.find { margin: 8px 26px 10px; padding: 5px 2px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-soft); font-style: italic; color: var(--ink); }
	.find:focus { outline: none; border-color: var(--deep); }
	.kind { display: flex; justify-content: space-between; align-items: baseline; width: 100%; padding: 6px 4px; font: 700 20px/1.2 var(--title); color: var(--ink); border-bottom: 1px solid rgb(var(--line) / .28); }
	.kind:hover, .kind[aria-expanded="true"] { color: var(--deep); }
	small { font: italic 14.5px/1 var(--text); color: var(--ink-soft); }
	.row { display: grid; grid-template-columns: 18px 1fr auto; align-items: baseline; gap: 9px; width: 100%; padding: 4px 6px 5px; border-radius: 4px; color: var(--ink); }
	.row.plain { grid-template-columns: 1fr auto; }
	.see { background: rgb(var(--line) / .15); }
	.name { font-weight: 500; font-size: 17px; line-height: 1.25; }
	.note { font-size: 14px; font-style: italic; color: var(--ink-soft); text-align: right; line-height: 1.2; max-width: 170px; }
	.mark { align-self: center; width: 15px; height: 15px; border-radius: 50%; border: 1.5px solid var(--ink-faint); }
	.on .mark { border-color: var(--deep-dark); background: var(--deep); }
	.on .name { font-weight: 700; }
	.soft { font-style: italic; color: var(--ink-soft); padding: 10px 4px; }
	hr { border: 0; border-top: 1px solid rgb(var(--line) / .5); margin: 10px 0 4px; }
</style>
