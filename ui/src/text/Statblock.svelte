<script lang="ts">
	// A creature as the Monster Manual prints it. If it belongs to the hero, the hero's own numbers are already in it.
	import {ABILITY_NAME, companionBlock, signed, statBlock, type Companion, type Ent, type Num} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	import Entries from "./Entries.svelte";
	import Tap from "./Tap.svelte";
	let {uid, comp, mine = false}: {uid: string; comp?: Companion; mine?: boolean} = $props();
	const db = game.db!;
	let last: Ent | undefined;
	const e = $derived.by(() => { void (uid.endsWith("|own") && game.hero); return (last = db.get("creature", uid) ?? last ?? db.need("creature", uid)); });
	const own = $derived(comp ?? (mine ? game.sheet?.companions.find(c => c.forms.includes(uid) && c.group !== "self") : undefined));
	let slot = $state<number | undefined>();
	const at = $derived(own?.slot ? Math.min(Math.max(slot ?? own.slot.min, own.slot.min), own.slot.max) : undefined);
	const b = $derived(own ? companionBlock(db, game.hero!, game.sheet!, own, uid, at) : statBlock(e, null, db));
</script>

{#snippet number(n: Num | string, title: string)}{#if typeof n === "string"}{n}{:else}<Tap num={n} title="{e.name}: {title}" />{/if}{/snippet}

<p class="what">{b.line}</p>
{#if own?.slot && own.slot.max > own.slot.min}
	<p class="slot noprint">Called with a level <button aria-label="Lower slot" disabled={at! <= own.slot.min} onclick={() => (slot = at! - 1)}>−</button> <b>{at}</b> <button aria-label="Higher slot" disabled={at! >= own.slot.max} onclick={() => (slot = at! + 1)}>+</button> spell slot</p>
{/if}
<dl>
	<div><dt>Armor Class</dt><dd>{@render number(b.ac, "Armor Class")}{b.acNote ? ` ${b.acNote}` : ""}</dd></div>
	<div><dt>Hit Points</dt><dd>{@render number(b.hp, "Hit Points")}{b.dice ? ` (${b.dice})` : ""}</dd></div>
	<div><dt>Speed</dt><dd>{b.speed}</dd></div>
</dl>
<table class="six">
	<thead><tr>{#each b.scores as s}<th>{ABILITY_NAME[s.a].slice(0, 3)}</th>{/each}</tr></thead>
	<tbody>
		<tr>{#each b.scores as s}<td><b>{s.score}</b> ({signed(s.mod)})</td>{/each}</tr>
		<tr class="saves">{#each b.scores as s}<td class:own={s.own}>save {signed(s.save)}</td>{/each}</tr>
	</tbody>
</table>
{#if b.facts.length}<dl>{#each b.facts as [k, v]}<div><dt>{k}</dt><dd>{v}</dd></div>{/each}</dl>{/if}
<div class="gap"></div>
{#each b.changes as c}<p class="change">{c}</p>{/each}
{#each b.parts as p}
	{#if p.title !== "Traits"}<h4>{p.title}</h4>{/if}
	{#if p.note}<p>{p.note}</p>{/if}
	<Entries entries={p.entries} depth={2} />
{/each}

<style>
	.what { font-style: italic; color: var(--ink-soft); }
	dl { margin: 7px 0 0; padding: 7px 0 0; border-top: 1px solid rgb(var(--line) / .5); display: grid; gap: 1px; font-size: .97em; line-height: 1.36; }
	dl div { display: flex; gap: .5em; }
	dt { font-weight: 700; white-space: nowrap; }
	dd { margin: 0; }
	.six { margin: 9px 0 2px; text-align: center; table-layout: fixed; }
	.six th, .six td { text-align: center; padding: 1px 0 2px; border: 0; white-space: nowrap; }
	.saves { font-size: .9em; color: var(--ink-soft); }
	.own { font-weight: 700; color: var(--ink); }
	.change { font-style: italic; color: var(--deep); margin: 8px 0; }
	.gap { height: 9px; }
	.slot { font-style: italic; margin-top: 6px; }
	.slot b { font: 700 20px/1 var(--title); color: var(--deep); padding: 0 3px; }
	.slot button { width: 25px; height: 25px; border-radius: 50%; text-align: center; border: 1px solid var(--ink-faint); line-height: 1; }
	.slot button:hover:not(:disabled) { color: var(--deep); border-color: var(--deep); }
	.slot button:disabled { opacity: .35; }
</style>
