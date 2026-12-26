<script lang="ts">
	// What every level of a class brings, from 1 to 20. Tapping a line opens its full text in place.
	import {cap} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {ahead} from "../lib/ahead.ts";
	import {game} from "../lib/game.svelte.ts";
	import Entries from "../text/Entries.svelte";
	let {cls, sub, now = 0}: {cls: string; sub?: string; now?: number} = $props();
	const db = game.db!;
	const c = $derived(db.need("class", cls)), s = $derived(sub ? db.get("subclass", sub) : undefined);
	const levels = $derived(ahead(db, c, s));
	let open = $state<string[]>([]);
	const flip = (key: string) => { open = open.includes(key) ? open.filter(k => k !== key) : [...open, key]; };
</script>

<h2>{s ? `${s.name}, level by level` : `The ${c.name}, level by level`}</h2>
<p class="soft">{s ? `What the ${s.name} brings is written in colour, among everything else a ${c.name} gains. ` : ""}Tap a line to read it in full.{now ? ` Your hero stands at level ${now}.` : ""}</p>
<div class="scroll list">
	{#each keyed(levels, l => l.level) as {one: l, nth} (nth)}
		<section class:had={l.level <= now}>
			<b>{l.level}</b>
			<div>
				{#each l.gains as g, i}
					{@const key = `${l.level}.${i}`}
					<button class="gain" class:sub={g.sub} aria-expanded={open.includes(key)} onclick={() => flip(key)}>{cap(g.name)}{#if g.optional}<small>{g.optional}</small>{/if}</button>
					{#if open.includes(key)}<div class="entry"><Entries entries={g.entries} depth={1} /></div>{/if}
				{/each}
				{#if l.table.length}<p>{l.table.join(" · ")}</p>{/if}
				{#if !l.gains.length && !l.table.length}<p>Hit Points only</p>{/if}
			</div>
		</section>
	{/each}
</div>

<style>
	h2 { font: 700 30px/1.05 var(--title); color: var(--deep); margin-bottom: 8px; }
	.soft { font-style: italic; color: var(--ink-soft); line-height: 1.35; margin-bottom: 10px; }
	.list { min-height: 0; margin-right: -20px; padding-right: 20px; }
	section { display: grid; grid-template-columns: 40px 1fr; gap: 14px; padding: 7px 0 8px; border-bottom: 1px solid rgb(var(--line) / .28); }
	b { font: 700 25px/1.1 var(--title); color: var(--ink-faint); text-align: right; }
	.had b { color: var(--deep); }
	.gain { display: block; font-weight: 500; font-size: 18px; line-height: 1.35; color: var(--ink); }
	.gain:hover, .gain[aria-expanded="true"] { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
	.sub { color: var(--deep); font-weight: 700; }
	small { font-style: italic; font-weight: 400; font-size: 14.5px; color: var(--ink-soft); margin-left: 8px; }
	p { font-size: 15px; color: var(--ink-soft); line-height: 1.35; }
	.entry { padding: 3px 0 10px 14px; font-size: 16px; }
</style>
