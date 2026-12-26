<script lang="ts">
	// The deck of everything that gets used up: potions, scrolls, poisons, arrows, rations. It opens from the gear, the sheet and the game.
	import {coins, dropGear, isMagic, price, putIn, SHELVES, useUp, type Shelf} from "../../../engine/index.ts";
	import Deck from "../cards/Deck.svelte";
	import {supplyDeck, type DeckItem} from "../cards/deck.ts";
	import {game} from "../lib/game.svelte.ts";
	import type {Start} from "../lib/forms.ts";
	import Heading from "../stops/Heading.svelte";
	const db = game.db!;
	const sheet = $derived(game.sheet!);
	// The deck keeps the order it was opened with: a card that was just taken stays in front
	const order = new Map(supplyDeck(db, game.hero!, game.sheet!).map((i, n) => [i.id, n]));
	const all = $derived(supplyDeck(db, game.hero!, sheet).sort((a, b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1)));
	const held = $derived(all.filter(i => i.held));
	/** An answer only thins out the deck. What the hero already carries comes first in it. */
	let shelf = $state<Shelf | "mine">("potion");
	const items = $derived(shelf === "mine" ? held : all.filter(i => i.sort === shelf));
	const cut = $derived({priceCut: sheet.features.some(f => f.uid === "crafter|xphb") ? {percent: 20, src: {label: "Crafter"}} : null});
	const cost = (i: DeckItem): number | null => { const e = db.get("item", i.item!.uid); return e && !isMagic(e) ? price(cut, e) : null; };
	const take = (i: DeckItem, paid?: number) => game.stock(`${i.title}: ${paid == null ? "in your pack" : `bought for ${coins(paid)}`}.`, c => putIn(c, i.item!.uid, {spell: i.item!.spell, paid}));
	function back (i: DeckItem): void {
		const g = sheet.gear.findLast(x => x.key === i.id && x.paid != null) ?? sheet.gear.findLast(x => x.key === i.id);
		if (g) game.stock(g.paid != null ? `${i.title}: handed back for ${coins(g.paid / g.qty)}.` : `${i.title}: put back.`, c => (g.id.startsWith("own:") ? dropGear(c, g) : useUp(c, db, g, g.ent?.packContents?.length === 1 ? g.ent.packContents[0].quantity ?? 1 : 1)));
		if (shelf === "mine" && held.length < 2) shelf = "potion";
	}
	const make = $derived<Start>({kind: "item", f: {what: ({potion: "P", scroll: "SC", ammo: "A", food: "FD"} as Record<string, string>)[shelf] ?? "G"}});
	const close = () => (game.supplying = false);
</script>

<svelte:window onkeydown={e => { if (e.key === "Escape" && !game.laid) close(); }} />
<div class="cloth" role="dialog" aria-label="Potions, scrolls and supplies">
	<div class="top"><button class="words" onclick={close}>{game.stage === "play" ? "Back to the game" : game.stage === "sheet" ? "Back to the sheet" : "Back to the gear"}</button><span class="purse">Purse: {coins(sheet.coins)}</span></div>
	<Heading title="Potions, scrolls and supplies" ask="Everything that is gone once it is used. Take what your hero finds, buys or is given." />
	<div class="answers">
		{#each SHELVES as [id, name] (id)}<button class:on={shelf === id} aria-pressed={shelf === id} onclick={() => (shelf = id)}>{name}</button>{/each}
		{#if held.length}<button class:on={shelf === "mine"} aria-pressed={shelf === "mine"} onclick={() => (shelf = "mine")}>In my pack</button>{/if}
	</div>
	<div class="fill">{#key shelf}<Deck {items} over verb="Take" {make} made={tag => game.stock("", c => putIn(c, `${tag}|own`))} onchoose={id => take(items.find(i => i.id === id)!)}>
		{#snippet beside(i)}
			{@const p = cost(i)}
			{#if p != null}<button class="words" disabled={p > sheet.coins} title={p > sheet.coins ? "More than what is in the purse" : undefined} onclick={() => take(i, p)}>Buy for {coins(p)}</button>{/if}
			{#if i.held}<button class="words" onclick={() => back(i)}>Put one back</button>{/if}
			<button class="words" onclick={close}>Done</button>
		{/snippet}
	</Deck>{/key}</div>
</div>

<style>
	.cloth { position: fixed; inset: 0; z-index: 80; display: flex; flex-direction: column; padding: 16px 36px 20px; background: radial-gradient(ellipse 80% 76% at 50% 42%, rgb(var(--cloth-lit) / .97), rgb(var(--cloth) / .985) 78%); }
	.top { display: flex; justify-content: space-between; align-items: baseline; }
	.purse { font-style: italic; color: var(--chalk-soft); }
	.fill { flex: 1; min-height: 0; width: 100%; max-width: 1080px; margin: 0 auto; --cover: 123px; }
	.answers { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 22px; margin: -8px auto 8px; }
	/* An open card lies on top of them */
	.answers:has(+ .fill :global(.page)) { visibility: hidden; }
	.answers button { padding: 3px 2px; font-style: italic; font-size: 16.5px; line-height: 1.3; color: var(--chalk-soft); border-bottom: 1.5px solid transparent; text-shadow: 0 1px 3px rgb(var(--halo)); }
	.answers button:hover { color: var(--chalk); }
	.answers .on { color: var(--brass-light); border-color: var(--brass); }
	.words:disabled { opacity: .45; }
</style>
