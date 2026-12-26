<script lang="ts">
	// A hand of cards: one in front, two behind on each side, the rest in the deck.
	import type {Snippet} from "svelte";
	import {fly} from "svelte/transition";
	import {keyed} from "../lib/keyed.ts";
	import {classOf} from "../lib/ahead.ts";
	import {game} from "../lib/game.svelte.ts";
	import {about} from "../lib/look.ts";
	import {isIt, type Start} from "../lib/forms.ts";
	import {search} from "../lib/search.ts";
	import Reading from "../text/Reading.svelte";
	import Card from "./Card.svelte";
	import type {DeckItem} from "./deck.ts";

	let {items, chosen, verb = "Choose", away = 0, onchoose, onlater, onallow, make, over = false, beside, made}: {/** Lies on top of everything else, so what is covered below doesn't matter. */ over?: boolean; /** More ways to deal with the card in front, in place of the usual ones. */ beside?: Snippet<[DeckItem]>; /** What happens with a homemade card once it is written. */ made?: (tag: string) => void; /** Takes a face-down card by the Dungeon Master's word. */ onallow?: (id: string) => void; items: DeckItem[]; chosen?: string; verb?: string; /** Older printings and the other edition's cards that are put away. */ away?: number; onchoose: (id: string) => void; /** Moves on without choosing. */ onlater?: () => void; /** What the form for one of the player's own starts with. */ make?: Start | null} = $props();
	// Starts on the card already chosen, or on the first one that suits the class
	// svelte-ignore state_referenced_locally
	let at = $state(Math.max(0, chosen ? items.findIndex(i => i.id === chosen) : items.findIndex(i => i.star)));
	let open = $state(false);
	const now = $derived(items[Math.min(at, items.length - 1)]);
	// A big hand gets a search field and an index, sorted by book
	const big = $derived(items.length > 16);
	let find = $state("");
	let index = $state(false);
	let field = $state<HTMLInputElement>();
	const found = $derived(search(find, items, i => i.title, i => about(game.db!, i.kind, i.uid)));
	const shown = $derived(find ? [...found.hits, ...found.also] : items);
	const shelves = $derived.by(() => { const m = new Map<string, DeckItem[]>(); for (const i of items) { const k = i.blocked ? "Face down" : i.under ?? i.book ?? ""; m.set(k, [...(m.get(k) ?? []), i]); } return [...m].sort(([a], [b]) => Number(!!a) - Number(!!b) || Number(a === "Face down") - Number(b === "Face down") || a.localeCompare(b)); });
	const go = (i: DeckItem) => { to(items.indexOf(i)); index = false; find = ""; };
	const everything = () => { game.change(c => { c.table = {...c.table, mixed: !c.table?.mixed}; }); at = 0; };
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
	/** What the front card can be laid beside: every card of this deck that has a text. */
	const others = $derived(items.filter(i => i.kind && i.uid));
	const side = (i: DeckItem) => ({kind: i.kind!, uid: i.uid!, title: i.title, note: i.book});
	const compare = () => game.compare(side(now), others.map(side), uid => go(items.find(i => i.uid === uid)!));
	const levels = () => { const e = game.db!.need(now.kind!, now.uid!); game.ahead = now.kind === "class" ? {cls: now.uid!} : {cls: classOf(game.db!, e)._uid, sub: now.uid!}; };
	/** A card of one's own, put in front once it is written. */
	const own = (name = "") => game.makeOwn({...make!, name}, tag => { made?.(tag); const i = items.findIndex(isIt(tag)); if (i >= 0) { index = false; find = ""; to(i); } });
	let wheel = 0;

	const to = (i: number) => { at = (i + items.length) % items.length; open = false; };
	function choose (): void { if (now && !now.blocked) onchoose(now.id); }
	function key (e: KeyboardEvent): void {
		if (over ? game.laid : game.busy) return;
		if ((e.target as HTMLElement).closest?.("input, textarea")) {
			if (e.key === "Enter" && find && shown[0]) { e.preventDefault(); go(shown[0]); field?.blur(); }
			if (e.key === "Escape") { e.stopImmediatePropagation(); find = ""; index = false; field?.blur(); }
			return;
		}
		if (e.key === "Escape" && index) { e.stopImmediatePropagation(); index = false; return; }
		// Typing a letter starts the search
		if (big && !open && /^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) { field?.focus(); return; }
		if (e.key === "ArrowRight") to(at + 1);
		else if (e.key === "ArrowLeft") to(at - 1);
		else if (e.key === " " && canRead) { e.preventDefault(); open = !open; }
		else if (e.key === "Escape" && open) { e.stopImmediatePropagation(); open = false; }
		else if (e.key === "Enter" && !(e.target as HTMLElement).closest?.("button")) choose();
	}
	function turn (e: WheelEvent): void {
		if (open || index || Date.now() - wheel < 130 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 8) return;
		wheel = Date.now();
		to(at + Math.sign(e.deltaY || e.deltaX));
	}
</script>

<svelte:window onkeydown={key} />

<div class="deck">
	<div class="hand" class:open={open || index} class:spread class:short style:--n={items.length} onwheel={turn}>
		{#each keyed(items, item => item.id) as {one: item, nth}, i (nth)}
			{@const d = seat(i)}
			{#if spread || Math.abs(d) < 5}
			<button
				class="slot" class:front={i === at} tabindex={i === at || spread ? 0 : -1} aria-hidden={!spread && Math.abs(d) > 2}
				style:--d={d} style:--far={Math.min(3, Math.abs(d))} style:z-index={20 - Math.abs(d)}
				aria-label={item.title}
				onclick={() => (i === at ? canRead && (open = true) : to(i))}
			><Card {item} /></button>
			{/if}
		{/each}
		{#if open && now.kind && now.uid}
			<div class="page paper" in:fly={{y: 26, duration: game.still ? 0 : 260}}>
				<div class="scroll"><Reading kind={now.kind} uid={now.uid} /></div>
				<button class="words turn" onclick={() => (open = false)}>Turn the card back</button>
			</div>
		{/if}
		{#if index}
			<div class="page paper index" in:fly={{y: 26, duration: game.still ? 0 : 260}}>
				<div class="scroll">
					{#if find}
						{#if found.guess}<p class="hint">Nothing is called that. These come closest:</p>{/if}
						<div class="cols">{#each keyed(found.hits, i => i.id) as {one: i, nth} (nth)}<button class:mine={i.id === chosen} class:down={!!i.blocked} onclick={() => go(i)}>{i.title}{#if i.book}<small>{i.book}</small>{/if}</button>{/each}</div>
						{#if found.also.length}<h3>Mentioned in their text</h3><div class="cols">{#each keyed(found.also, i => i.id) as {one: i, nth} (nth)}<button class:down={!!i.blocked} onclick={() => go(i)}>{i.title}{#if i.book}<small>{i.book}</small>{/if}</button>{/each}</div>{/if}
					{:else}
						{#each keyed(shelves, ([name, list]) => name) as {one: [name, list], nth} (nth)}
							{#if name}<h3>{name}</h3>{/if}
							<div class="cols">{#each keyed(list, i => i.id) as {one: i, nth} (nth)}<button class:mine={i.id === chosen} class:down={!!i.blocked} onclick={() => go(i)}>{i.title}</button>{/each}</div>
						{/each}
						{#if away || game.hero?.table?.mixed}<p class="hint">{game.hero?.table?.mixed ? "The cards of both editions are on the table." : `${away} more are put away: older printings, and the other edition's.`} <button class="link" onclick={everything}>{game.hero?.table?.mixed ? "Put the others away" : "Put everything on the table"}</button></p>{/if}
					{/if}
				</div>
				<button class="words turn" onclick={() => (index = false)}>Back to the cards</button>
			</div>
		{/if}
	</div>
	<div class="below">
		{#if big && !open}
			<div class="seek">
				<input bind:this={field} type="text" placeholder="Search {items.length} cards" aria-label="Search the cards" bind:value={find} oninput={() => (index = !!find || index)}>
				<button class="words" onclick={() => { index = !index; if (!index) find = ""; }}>{index ? "Close the index" : "See them all"}</button>
			</div>
		{:else if !spread && !open}
			<div class="names">
				{#each items as item, i}<button class:now={i === at} class:down={!!item.blocked} class:mine={item.id === chosen} onclick={() => to(i)}>{item.title}{#if item.book && items.some(o => o !== item && o.title === item.title)}<small>{item.book}</small>{/if}</button>{/each}
			</div>
		{:else if !open}<div class="names"></div>{/if}
		{#if make && !open}<button class="words" onclick={() => own(find && found.guess ? find : "")}>{find && found.guess ? `Make “${find}” yourself` : "Make your own"}</button>{/if}
	</div>
	<div class="foot">
		{#if canRead && !index}<div class="side">{#if now.kind === "class" || now.kind === "subclass"}<button class="words" onclick={levels}>Levels 1 to 20</button>{/if}{#if !open}<button class="words" onclick={() => (open = true)}>Read the whole card</button>{/if}</div>{:else if now?.blocked && onallow && !index}<div class="side"><button class="words" onclick={() => onallow(now.id)}>My DM allows it</button></div>{:else}<span class="side"></span>{/if}
		{#if index}<button class="plate" disabled={!find || !shown.length || !!shown[0]?.blocked} onclick={() => go(shown[0])}>{find && shown[0] ? `Go to ${shown[0].title}` : "Pick a name"}</button>
		{:else}<button class="plate" disabled={!now || !!now.blocked} onclick={choose}>{verb} {now?.title}</button>{/if}
		{#if beside && now && !index}<div class="later">{@render beside(now)}</div>{:else}<div class="later">{#if onlater && !chosen && !index}<button class="words" onclick={onlater}>Decide later</button>{/if}{#if canRead && !index && others.length > 1}<button class="words" onclick={compare}>Compare</button>{/if}</div>{/if}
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
	.page { position: absolute; inset: calc(var(--cover, 92px) * -1) 0 -40px; margin: auto; z-index: 40; width: min(100%, 760px); border-radius: 6px; display: flex; flex-direction: column; box-shadow: var(--shadow), inset 0 0 60px rgb(var(--edge) / .32); }
	.page .scroll { flex: 1; min-height: 0; padding: 28px 38px 12px; }
	.turn { align-self: center; padding: 8px 14px 10px; }
	.below { min-height: 46px; display: flex; align-items: flex-end; justify-content: center; gap: 0 22px; }
	.names { display: flex; flex-wrap: wrap; justify-content: center; gap: 1px 15px; max-width: 880px; padding-top: 12px; }
	.names button { font: 500 15px/1.35 var(--caps); color: var(--chalk-soft); opacity: .8; transition: color var(--quick), opacity var(--quick); }
	.names button:hover { color: var(--brass-light); opacity: 1; }
	.names .down { opacity: .42; }
	.names .now { color: var(--brass-light); opacity: 1; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 5px; }
	.index { inset: calc(var(--cover, 92px) * -1) 0 0; width: min(100%, 860px); }
	.index h3 { font: 700 19px/1.2 var(--title); color: var(--deep); margin: 16px 0 4px; }
	.cols { columns: 3 200px; column-gap: 26px; }
	.cols button { display: block; width: 100%; padding: 3px 6px 4px; border-radius: 4px; text-align: left; font-size: 16.5px; line-height: 1.25; color: var(--ink); break-inside: avoid; }
	.cols button:hover, .cols button:focus-visible { background: rgb(var(--line) / .16); }
	.cols .mine { font-weight: 700; color: var(--deep); }
	.cols .down { opacity: .5; }
	.cols small { display: block; font-size: 12.5px; font-style: italic; color: var(--ink-soft); }
	.hint { font-style: italic; color: var(--ink-soft); margin: 8px 4px 10px; }
	.seek { display: flex; align-items: center; gap: 18px; padding-top: 10px; }
	.seek input { width: 260px; padding: 6px 12px 7px; border: 0; border-bottom: 1.5px solid var(--brass-dark); background: rgb(var(--well) / .45); color: var(--chalk); font-style: italic; border-radius: 4px 4px 0 0; }
	.seek input::placeholder { color: var(--chalk-soft); opacity: .8; }
	.seek input:focus { outline: none; border-color: var(--brass-light); }
	.foot { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 14px 0 4px; }
	.side { justify-self: end; margin-right: 26px; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 0 22px; }
	.later { justify-self: start; margin-left: 26px; display: flex; flex-wrap: wrap; gap: 0 22px; }
</style>
