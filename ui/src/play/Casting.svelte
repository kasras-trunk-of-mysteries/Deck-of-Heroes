<script lang="ts">
	// Casting a spell: which slot it takes, and what happens to Concentration.
	import {castThis, pools, spellstrike, waysToCast, whence, type Pool, type Way} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {spellDuration, spellLine, spellRange, spellTime} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import {throwSpell} from "../lib/throwspell.ts";
	import Rich from "../text/Rich.svelte";
	const s = $derived(game.sheet!), p = $derived(game.play!), x = $derived(game.casting!), e = $derived(x.spell.ent);
	const all = $derived(pools(s, p));
	const holds = $derived(e.duration?.some((d: any) => d.concentration));
	const ways = $derived(waysToCast(s, p, x.spell));
	/** A spell the hero has through one feature alone, whose text doesn't mention ordinary slots. The table may see it otherwise. */
	const apart = $derived(e.level > 0 && x.spell.how === "innate" && !x.spell.slots);
	let anyway = $state(false);
	/** In the book but not prepared, or known as a Ritual only. */
	const ritual = $derived(x.spell.how === "book" || x.spell.how === "ritual");
	const slots = $derived(e.level && !ritual && (!apart || anyway) ? all.filter(y => y.kind === "slot" && Number(y.id.replace("p", "")) >= e.level) : []);
	const open = $derived(slots.filter(y => y.spent < y.max));
	/** Spell points: every level from the spell's own up to the highest, as long as the points last. Level 6 and higher only once each. */
	const have = $derived(all.find(y => y.id === "points")), rest = $derived(have ? have.max - have.spent : 0);
	const made = $derived(!s.points || !e.level || ritual || apart && !anyway ? [] : s.points.cost.slice(0, s.points.top).map((cost, i) => ({level: i + 1, cost, once: all.find(y => y.id === `made${i + 1}`)})).filter(y => y.level >= e.level && y.cost <= rest && !y.once?.spent));
	function spend (y: (typeof made)[number]): void {
		cast(null, `level ${y.level}, for ${y.cost} spell points`, {uses: {...p.uses, points: have!.spent + y.cost, ...(y.once ? {[y.once.id]: 1} : {})}}, y.level, true);
	}
	/** The level it is cast at this way: that of the Warlock slot it takes, or the one its text names. */
	const levelOf = (w: Way) => (w.slot ? Number(w.slot.replace("p", "")) : x.spell.at ?? 0);
	const go = (w: Way) => cast(null, `${w.label[0].toLowerCase()}${w.label.slice(1)}`, castThis(p, w), levelOf(w), !!w.slot);
	function cast (by: Pool | null, how: string, left: Partial<Pick<typeof p, "slots" | "uses">> = {}, at = by ? Number(by.id.replace("p", "")) : 0, paid = !!by): void {
		// Read before the window closes, when nothing is being cast any more
		const was = p.focus, dice = spellstrike(s, x.spell, at || e.level, paid), sheet = s;
		game.happen({
			...p,
			slots: by ? {...p.slots, [by.id]: by.spent + 1} : left.slots ?? p.slots,
			uses: left.uses ?? p.uses,
			focus: holds ? e.name : p.focus,
		}, `${e.name}, ${how}.${holds ? was && was !== e.name ? ` Concentration on ${was} ends.` : " You are concentrating on it." : ""}`);
		game.casting = null;
		// The dice only come by themselves when they fall with the casting, not for a spell that waits for the next hit
		throwSpell(dice, sheet);
	}
</script>

<h2>Cast {e.name}</h2>
<p class="soft"><Rich text="{spellLine(e)}. {spellTime(e)}. Range: {spellRange(e)}. Duration: {spellDuration(e)}." /></p>
<p class="soft">From {whence(x.spell)}.</p>
{#if holds && p.focus}<p class="stop">This ends your Concentration on {p.focus}.</p>{/if}
<div class="ways">
	{#if !e.level && !ways.length}<button onclick={() => cast(null, "a cantrip")}>Cast it<small>no spell slot</small></button>{/if}
	{#each keyed(ways, w => w.id) as {one: w, nth} (nth)}<button disabled={!!w.not} onclick={() => go(w)}>{w.label}<small>{w.not ?? (w.max ? `${w.left} of ${w.max} left` : "no spell slot")}</small></button>{/each}
	{#each keyed(open, y => y.id) as {one: y, nth} (nth)}<button onclick={() => cast(y, y.name.replace("Level", "level"))}>{y.name}<small>{y.max - y.spent} of {y.max} left</small></button>{/each}
	{#each keyed(made, y => y.level) as {one: y, nth} (nth)}<button onclick={() => spend(y)}>As level {y.level}<small>{y.cost} of {rest} spell points</small></button>{/each}
	{#if e.meta?.ritual}<button onclick={() => cast(null, "as a Ritual")}>As a Ritual<small>10 minutes longer, no spell slot</small></button>{/if}
</div>
{#if apart && !anyway && (all.some(y => y.kind === "slot") || s.points)}<p class="soft">{x.spell.from.label} gives this spell on its own, not for your spell slots. <button class="link" onclick={() => (anyway = true)}>My DM lets me use a spell slot</button></p>
{:else if e.level && !ritual && !open.length && !made.length && !ways.some(w => !w.not)}<p class="stop">{s.points ? "There aren't enough spell points left." : slots.length ? `Every spell slot of level ${e.level} or higher is spent.` : "Your hero has no spell slots for this spell."}</p>{/if}
<p class="soft"><button class="link" onclick={() => game.read_("spell", x.spell.uid)}>Read the spell</button></p>

<style>
	h2 { font: 700 30px/1.05 var(--title); color: var(--deep); margin-bottom: 6px; }
	.soft { font-style: italic; color: var(--ink-soft); line-height: 1.35; }
	.stop { font-weight: 700; font-style: italic; color: var(--deep); margin-top: 8px; }
	.ways { margin: 12px 0; border-top: 1px solid rgb(var(--line) / .5); }
	.ways button { display: flex; justify-content: space-between; align-items: baseline; width: 100%; padding: 8px 6px 9px; border-bottom: 1px solid rgb(var(--line) / .28); font-weight: 500; font-size: 18px; color: var(--ink); }
	.ways button:hover:not(:disabled), .ways button:focus-visible { background: rgb(var(--line) / .14); color: var(--deep); }
	.ways button:disabled { opacity: .5; }
	small { font-weight: 400; font-style: italic; font-size: 15px; color: var(--ink-soft); }
</style>
