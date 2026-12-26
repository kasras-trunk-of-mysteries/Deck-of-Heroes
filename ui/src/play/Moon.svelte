<script lang="ts">
	// Something the hero is in until the next rest, such as the phase of a Lunar sorcerer's moon. It decides which castings and gifts work.
	import {turnPhase, type Phase} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import Rich from "../text/Rich.svelte";
	import Term from "../text/Term.svelte";
	let {f}: {f: Phase} = $props();
	const s = $derived(game.sheet!), p = $derived(game.play!);
	const now = $derived(f.options.find(o => o.id === p.phase?.[f.id]));
	let mine = $state(false);
	function turn (id: string, allow = false): void { game.happen(turnPhase(s, p, f.id, id, allow)); mine = false; }
	/** How much of the disc is lit, as a path: a circle, nothing, or a sickle. */
	const LIT: Record<string, string> = {"full-moon": "M10 2a8 8 0 1 1 0 16a8 8 0 1 1 0-16z", "crescent-moon": "M10 2a8 8 0 1 1 0 16a10.5 10.5 0 0 0 0-16z"};
</script>

{#snippet disc(id: string)}<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" />{#if LIT[id]}<path d={LIT[id]} />{/if}</svg>{/snippet}

<h3>{#if f.from.kind && f.from.uid}<button class="link" onclick={() => game.read_(f.from.kind!, f.from.uid!)}>{f.name}</button>{:else}{f.name}{/if}</h3>
{#if now}
	<div class="now">{@render disc(now.id)}<div><b>{now.label}</b>{#each now.gives as g}<p><Rich text={g} /></p>{/each}</div></div>
	{#if f.change || mine}
		<p class="soft">{mine ? "Change to" : `Change ${f.change!.when} for ${f.change!.label}`}: {#each keyed(f.options.filter(o => o.id !== now.id), o => o.id) as {one: o, nth}, i (nth)}{i ? " or " : ""}<button class="link" onclick={() => turn(o.id, mine)}>{o.label}</button>{/each}.{#if !mine}{" "}<button class="link quiet" onclick={() => (mine = true)}>My DM lets me change it for free</button>{/if}</p>
	{:else}<p class="soft">It stays until you finish a <Term word={f.back}>{f.back}</Term>. <button class="link quiet" onclick={() => (mine = true)}>My DM lets me change it</button></p>{/if}
{:else}
	<p class="soft">Choose one. It stays until you finish a <Term word={f.back}>{f.back}</Term>.</p>
	{#each keyed(f.options, o => o.id) as {one: o, nth} (nth)}<button class="pick" onclick={() => turn(o.id)}>{@render disc(o.id)}<span><b>{o.label}</b><small>{o.gives[0]}</small></span></button>{/each}
{/if}

<style>
	h3 { font: 700 21px/1.2 var(--title); color: var(--deep); margin: 15px 0 2px; }
	svg { width: 26px; height: 26px; flex: none; margin-top: 1px; }
	circle { fill: rgb(60 44 26 / .82); stroke: var(--ink-soft); stroke-width: 1; }
	path { fill: #fbf1d3; stroke: rgb(var(--line) / .7); stroke-width: .6; }
	b { font-weight: 700; font-size: 17px; }
	.now { display: flex; gap: 11px; padding: 4px 0 5px; }
	.now p { font-size: 15.5px; line-height: 1.3; color: var(--ink); margin-top: 1px; }
	.soft { font-size: 15px; font-style: italic; color: var(--ink-soft); line-height: 1.4; }
	.pick { display: flex; gap: 11px; align-items: center; width: 100%; text-align: left; padding: 6px 4px; border-bottom: 1px solid rgb(var(--line) / .28); color: var(--ink); }
	.pick:hover, .pick:focus-visible { background: rgb(var(--line) / .14); color: var(--deep); }
	small { display: block; font-size: 14.5px; font-style: italic; color: var(--ink-soft); }
	.quiet { font-size: 14px; }
</style>
