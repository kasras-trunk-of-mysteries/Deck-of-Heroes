<script lang="ts">
	// Spell slots and everything else that runs out. The words beside each say when it comes back.
	import {atHour, backWords, freeKey, plain, pools, type Pool} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {rollDie} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import Rich from "../text/Rich.svelte";
	import Tap from "../text/Tap.svelte";
	import Term from "../text/Term.svelte";
	import Moon from "./Moon.svelte";
	import Pips from "./Pips.svelte";
	const s = $derived(game.sheet!), p = $derived(game.play!);
	const all = $derived(pools(s, p));
	const slots = $derived(all.filter(x => x.kind === "slot")), rest = $derived(all.filter(x => x.kind !== "slot"));
	const set = (x: Pool, n: number) => game.happen(x.kind === "slot" ? {...p, slots: {...p.slots, [x.id]: n}} : {...p, uses: {...p.uses, [x.id]: n}});
	/** Weapons whose number of charges is rolled once, when they are found. */
	const unrolled = $derived(s.resources.filter(r => r.roll && !r.max.value));
	const mayBeNone = (dice: string) => /-/.test(plain(dice));
	const called = (x: Pool) => x.name.replace(/: charges$/, "");
	/** "It's dawn": the item's own dice decide how many charges return. */
	function hour (x: Pool): void {
		const h = atHour(x.back)!;
		const dice = Array.from({length: h.faces ? h.n : 0}, () => rollDie(h.faces)), got = h.all ? x.spent : h.faces ? Math.max(0, dice.reduce((a, b) => a + b, 0) + h.plus) : h.n + h.plus;
		game.happen({...p, uses: {...p.uses, [x.id]: Math.max(0, x.spent - got)}}, h.all ? `${called(x)}: all back.` : `${called(x)}: ${Math.min(got, x.spent)} back${h.faces ? `. Rolled ${dice.join(" + ")}${h.plus ? ` ${h.plus < 0 ? "−" : "+"} ${Math.abs(h.plus)}` : ""}` : ""}.`);
	}
	const src = (x: Pool) => s.resources.find(r => r.id === x.id)?.from;
	const spell = (x: Pool) => s.spells.find(y => freeKey(y) === x.id)?.uid;
</script>

{#each keyed(s.phases, f => f.id) as {one: f, nth} (nth)}<Moon {f} />{/each}
{#if slots.length}<h3><Term word="Spell Slot">Spell slots</Term></h3>
	{#each keyed(slots, x => x.id) as {one: x, nth} (nth)}<div class="row"><span>{x.name}</span><Pips name={x.name} max={x.max} spent={x.spent} onset={n => set(x, n)} /></div>{/each}{/if}
{#if rest.length || unrolled.length}<h3>Limited uses</h3>
	{#each keyed(rest, x => x.id) as {one: x, nth} (nth)}
		{@const from = src(x)}{@const sp = spell(x)}
		<div class="row"><span>{#if sp}<button class="link" onclick={() => game.read_("spell", sp)}>{x.name}</button>{:else if from?.kind && from.uid && game.db!.get(from.kind, from.uid.split("#")[0])}<button class="link" onclick={() => game.read_(from.kind!, from.uid!.split("#")[0])}>{x.name}</button>{:else}{x.name}{/if}{x.die ? ` (${x.die})` : ""}<small><Rich text={backWords(x.back)} />{#if x.spent && atHour(x.back)}<button class="link" onclick={() => hour(x)}>It's {atHour(x.back)!.hour}</button>{/if}</small></span><Pips name={x.name} max={x.max} spent={x.spent} onset={n => set(x, n)} /></div>
	{/each}
	{#each keyed(unrolled, r => r.id) as {one: r, nth} (nth)}<div class="row"><span>{r.name}<small>roll {plain(r.roll!)} once, then tap to enter the number{mayBeNone(r.roll!) ? ". A 0 needs no entry" : ""}</small></span><Tap num={r.max} title={r.name} text="not rolled" /></div>{/each}{/if}

<style>
	h3 { font: 700 21px/1.2 var(--title); color: var(--deep); margin: 15px 0 2px; }
	.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 32px; padding: 3px 0; border-bottom: 1px solid rgb(var(--line) / .2); font-size: 16.5px; line-height: 1.25; }
	small .link { margin-left: 9px; }
	small { display: block; font-size: 14px; font-style: italic; color: var(--ink-soft); }
</style>
