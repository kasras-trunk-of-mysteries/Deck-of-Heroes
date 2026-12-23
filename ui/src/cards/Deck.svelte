<script lang="ts">
	// A hand of cards: one in front, two behind on each side, the rest in the deck.
	import {fly} from "svelte/transition";
	import {game} from "../lib/game.svelte.ts";
	import Reading from "../text/Reading.svelte";
	import Card from "./Card.svelte";
	import type {DeckItem} from "./deck.ts";

	let {items, chosen, verb = "Choose", onchoose}: {items: DeckItem[]; chosen?: string; verb?: string; onchoose: (id: string) => void} = $props();
	// Starts on the card already chosen, or on the first one that suits the class
	// svelte-ignore state_referenced_locally
	let at = $state(Math.max(0, chosen ? items.findIndex(i => i.id === chosen) : items.findIndex(i => i.star)));
	let open = $state(false);
	const now = $derived(items[Math.min(at, items.length - 1)]);
	/** Two or three cards lie side by side. A bigger hand is a fan that goes round in a circle. */
	const spread = $derived(items.length < 4);
	const short = $derived(spread && items.every(i => !i.art && (i.facts?.length ?? 0) < 4));
	const seat = (i: number): number => {
		const n = items.length;
		if (spread) return i - (n - 1) / 2;
		const d = ((i - at) % n + n) % n;
		return d > n / 2 ? d - n : d;
	};
	const canRead = $derived(!!now?.uid && !now.blocked);
	let wheel = 0;

	const to = (i: number) => { at = (i + items.length) % items.length; open = false; };
	function choose (): void { if (now && !now.blocked) onchoose(now.id); }
	function key (e: KeyboardEvent): void {
		if (game.notes.length || game.sum || game.drawer || (e.target as HTMLElement).closest?.("input, textarea")) return;
		if (e.key === "ArrowRight") to(at + 1);
		else if (e.key === "ArrowLeft") to(at - 1);
		else if (e.key === " " && canRead) { e.preventDefault(); open = !open; }
		else if (e.key === "Escape" && open) { e.stopImmediatePropagation(); open = false; }
		else if (e.key === "Enter" && !(e.target as HTMLElement).closest?.("button")) choose();
	}
	function turn (e: WheelEvent): void {
		if (open || Date.now() - wheel < 130 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 8) return;
		wheel = Date.now();
		to(at + Math.sign(e.deltaY || e.deltaX));
	}
</script>

<svelte:window onkeydown={key} />

<div class="deck">
	<div class="hand" class:open class:spread class:short style:--n={items.length} onwheel={turn}>
		{#each items as item, i (item.id)}
			{@const d = seat(i)}
			<button
				class="slot" class:front={i === at} tabindex={i === at || spread ? 0 : -1} aria-hidden={!spread && Math.abs(d) > 2}
				style:--d={d} style:--far={Math.min(3, Math.abs(d))} style:z-index={20 - Math.abs(d)}
				aria-label={item.title}
				onclick={() => (i === at ? canRead && (open = true) : to(i))}
			><Card {item} /></button>
		{/each}
		{#if open && now.kind && now.uid}
			<div class="page paper" in:fly={{y: 26, duration: game.still ? 0 : 260}}>
				<div class="scroll"><Reading kind={now.kind} uid={now.uid} /></div>
				<button class="words turn" onclick={() => (open = false)}>Turn the card back</button>
			</div>
		{/if}
	</div>
	<div class="below">
		{#if !spread && !open}
			<div class="names">
				{#each items as item, i}<button class:now={i === at} class:down={!!item.blocked} class:mine={item.id === chosen} onclick={() => to(i)}>{item.title}</button>{/each}
			</div>
		{:else if !open}<div class="names"></div>{/if}
	</div>
	<div class="foot">
		{#if canRead && !open}<button class="words side" onclick={() => (open = true)}>Read the whole card</button>{:else}<span class="side"></span>{/if}
		<button class="plate" disabled={!now || !!now.blocked} onclick={choose}>{verb} {now?.title}</button>
		<span class="side"></span>
	</div>
</div>

<style>
	.deck { height: 100%; display: flex; flex-direction: column; }
	.hand { position: relative; flex: 1; min-height: 0; container-type: size; }
	.slot {
		--h: min(94cqh, 560px, 46cqw); --w: calc(var(--h) * .665);
		position: absolute; left: 50%; top: 50%; width: var(--w); height: var(--h); margin: calc(var(--h) / -2) 0 0 calc(var(--w) / -2);
		transform: translateX(calc(var(--d) * var(--w) * .66)) translateY(calc(var(--far) * 2.4%)) rotate(calc(var(--d) * 2.6deg)) scale(calc(1 - var(--far) * .13));
		filter: brightness(calc(1 - var(--far) * .24));
		transition: transform .34s var(--ease), filter .34s, opacity .25s;
	}
	.spread .slot { --h: min(94cqh, 540px, calc(96cqw / var(--n) / 1.08 / .665)); transform: translateX(calc(var(--d) * var(--w) * 1.09)); filter: brightness(.62); }
	.short .slot { --h: min(70cqh, 330px); --w: calc(var(--h) * .8); }
	.spread .front { filter: none; transform: translateX(calc(var(--d) * var(--w) * 1.09)) translateY(-8px); }
	.spread .slot:not(.front):hover { filter: brightness(.88); }
	.slot[aria-hidden="true"] { opacity: 0; pointer-events: none; }
	.slot:not(.front):hover { filter: brightness(.95); }
	.hand:not(.spread) .slot.front:hover { transform: translateY(-4px); }
	.slot:focus-visible { outline-offset: 6px; border-radius: 14px; }
	/* Out of sight behind the open page, and out of reach of the Tab key as well */
	.open .slot { opacity: 0; visibility: hidden; pointer-events: none; transition: opacity .25s, visibility 0s .25s; }
	.page { position: absolute; inset: -92px 0 -40px; margin: auto; z-index: 40; width: min(100%, 760px); border-radius: 6px; display: flex; flex-direction: column; box-shadow: var(--shadow), inset 0 0 60px rgb(120 84 34 / .32); }
	.page .scroll { flex: 1; min-height: 0; padding: 28px 38px 12px; }
	.turn { align-self: center; padding: 8px 14px 10px; }
	.below { min-height: 46px; display: flex; align-items: center; justify-content: center; }
	.names { display: flex; flex-wrap: wrap; justify-content: center; gap: 1px 15px; max-width: 880px; padding-top: 12px; }
	.names button { font: 500 15px/1.35 var(--caps); color: var(--chalk-soft); opacity: .8; transition: color var(--quick), opacity var(--quick); }
	.names button:hover { color: var(--brass-light); opacity: 1; }
	.names .down { opacity: .42; }
	.names .now { color: var(--brass-light); opacity: 1; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 5px; }
	.foot { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 14px 0 4px; }
	.side { justify-self: end; margin-right: 26px; }
</style>
