<script lang="ts">
	// Casting a spell: which slot it takes, and what happens to Concentration.
	import {pools, type Pool, freeKey} from "../../../engine/index.ts";
	import {spellDuration, spellLine, spellRange, spellTime} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import Rich from "../text/Rich.svelte";
	const s = $derived(game.sheet!), p = $derived(game.play!), x = $derived(game.casting!), e = $derived(x.spell.ent);
	const all = $derived(pools(s, p));
	const holds = $derived(e.duration?.some((d: any) => d.concentration));
	const free = $derived(all.find(y => y.id === freeKey(x.spell)));
	const slots = $derived(e.level ? all.filter(y => y.kind === "slot" && Number(y.id.replace("p", "")) >= e.level) : []);
	const open = $derived(slots.filter(y => y.spent < y.max));
	/** Spell points: every level from the spell's own up to the highest, as long as the points last. Level 6 and higher only once each. */
	const have = $derived(all.find(y => y.id === "points")), rest = $derived(have ? have.max - have.spent : 0);
	const made = $derived(!s.points || !e.level ? [] : s.points.cost.slice(0, s.points.top).map((cost, i) => ({level: i + 1, cost, once: all.find(y => y.id === `made${i + 1}`)})).filter(y => y.level >= e.level && y.cost <= rest && !y.once?.spent));
	/** A spell with its own price or "at will" needs no slot. */
	const own = $derived(!e.level || !!x.spell.use);
	function spend (y: (typeof made)[number]): void {
		cast(null, `level ${y.level}, for ${y.cost} spell points`, {points: have!.spent + y.cost, ...(y.once ? {[y.once.id]: 1} : {})});
	}
	function cast (by: Pool | null, how: string, uses: Record<string, number> = {}): void {
		const was = p.focus;
		game.happen({
			...p,
			slots: by?.kind === "slot" ? {...p.slots, [by.id]: by.spent + 1} : p.slots,
			uses: by && by.kind !== "slot" ? {...p.uses, [by.id]: by.spent + 1} : {...p.uses, ...uses},
			focus: holds ? e.name : p.focus,
		}, `${e.name}, ${how}.${holds ? was && was !== e.name ? ` Concentration on ${was} ends.` : " You are concentrating on it." : ""}`);
		game.casting = null;
	}
</script>

<h2>Cast {e.name}</h2>
<p class="soft"><Rich text="{spellLine(e)}. {spellTime(e)}. Range: {spellRange(e)}. Duration: {spellDuration(e)}." /></p>
{#if holds && p.focus}<p class="stop">This ends your Concentration on {p.focus}.</p>{/if}
<div class="ways">
	{#if own}<button onclick={() => cast(null, (x.spell.use ?? "a cantrip").toLowerCase())}>{x.spell.use ?? "Cast it"}<small>no spell slot</small></button>{/if}
	{#if free}<button disabled={free.spent >= free.max} onclick={() => cast(free, "without a spell slot")}>Without a spell slot<small>{free.max - free.spent} of {free.max} left</small></button>{/if}
	{#each open as y (y.id)}<button onclick={() => cast(y, y.name.replace("Level", "level"))}>{y.name}<small>{y.max - y.spent} of {y.max} left</small></button>{/each}
	{#each made as y (y.level)}<button onclick={() => spend(y)}>As level {y.level}<small>{y.cost} of {rest} spell points</small></button>{/each}
	{#if e.meta?.ritual}<button onclick={() => cast(null, "as a Ritual")}>As a Ritual<small>10 minutes longer, no spell slot</small></button>{/if}
</div>
{#if e.level && !open.length && !made.length && !own}<p class="stop">{s.points ? "There aren't enough spell points left." : slots.length ? `Every spell slot of level ${e.level} or higher is spent.` : "Your hero has no spell slots for this spell."}</p>{/if}
<p class="soft"><button class="link" onclick={() => game.read_("spell", x.spell.uid)}>Read the spell</button></p>

<style>
	h2 { font: 700 30px/1.05 var(--title); color: var(--deep); margin-bottom: 6px; }
	.soft { font-style: italic; color: var(--ink-soft); line-height: 1.35; }
	.stop { font-weight: 700; font-style: italic; color: var(--deep); margin-top: 8px; }
	.ways { margin: 12px 0; border-top: 1px solid rgb(122 90 34 / .5); }
	.ways button { display: flex; justify-content: space-between; align-items: baseline; width: 100%; padding: 8px 6px 9px; border-bottom: 1px solid rgb(122 90 34 / .28); font-weight: 500; font-size: 18px; color: var(--ink); }
	.ways button:hover:not(:disabled), .ways button:focus-visible { background: rgb(122 90 34 / .14); color: var(--deep); }
	.ways button:disabled { opacity: .5; }
	small { font-weight: 400; font-style: italic; font-size: 15px; color: var(--ink-soft); }
</style>
