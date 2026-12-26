<script lang="ts">
	// The hero's pack and purse, and the book's price list.
	import {cap, closed, coins, dropGear, isArmor, isMagic, isShield, price, putIn, type Ent, type GearItem} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {rollDie} from "../lib/dice.ts";
	import {itemLine} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import {about} from "../lib/look.ts";
	import type {Start} from "../lib/forms.ts";
	import {search} from "../lib/search.ts";
	import Reading from "../text/Reading.svelte";
	import Tap from "../text/Tap.svelte";
	import Foot from "./Foot.svelte";
	import Heading from "./Heading.svelte";

	let {onnext, label = "Next"}: {onnext: () => void; label?: string} = $props();
	const db = game.db!;
	const sheet = $derived(game.sheet!), hero = $derived(game.hero!);
	let find = $state("");
	let shown = $state<string | null>(null);
	const see = $derived(shown ? db.get("item", shown) : undefined);
	// While an item is being changed it gets a key of its own, and the page beneath follows
	$effect(() => { const g = game.making ? game.gearAt(game.making) : undefined; if (g) shown = g.key; });
	/** The one in the pack, when that is what lies open on the right. */
	const mine = $derived(shown ? sheet.gear.find(g => g.ent && g.key === shown) : undefined);
	const core = $derived(hero.edition === "2024" ? "XPHB" : "PHB");
	const ORDER = ["Simple Melee Weapon", "Simple Ranged Weapon", "Martial Melee Weapon", "Martial Ranged Weapon", "Light Armor", "Medium Armor", "Heavy Armor", "Shield"];
	/** Everything this hero could own: the price list, plain gear from other books, and magic items. */
	const all = $derived(db.all("item").filter(i => !i._isGroup && !i._isVariant && !closed(db, i, hero)));
	let magic = $state(false);
	const RARITY = ["common", "uncommon", "rare", "very rare", "legendary", "artifact"];
	const found = $derived(find ? search(find, all, i => i.name as string, i => about(db, "item", i._uid)) : null);
	const wares = $derived.by((): (readonly [string, Ent[]])[] => {
		const m = new Map<string, Ent[]>();
		if (found) return ([[found.guess ? "Nothing is called that. These come closest" : "Found", found.hits.slice(0, 60)], ["Mentioned in their text", found.also.slice(0, 40)]] as const).filter(([, l]) => l.length);
		for (const i of all) {
			if (i._mine ? magic : magic ? !isMagic(i) : i.source !== core || isMagic(i)) continue;
			const g = i._mine ? "Made by you" : magic ? cap(i.rarity) : itemLine(db, i);
			m.has(g) ? m.get(g)!.push(i) : m.set(g, [i]);
		}
		if (magic) return [...m].map(([g, l]) => [g, l.sort((a, b) => a.name.localeCompare(b.name))] as const).sort(([a], [b]) => (RARITY.indexOf(a.toLowerCase()) + 99) % 99 - (RARITY.indexOf(b.toLowerCase()) + 99) % 99);
		const at = (g: string) => (g === "Made by you" ? -1 : ORDER.includes(g) ? ORDER.indexOf(g) : 99);
		return [...m].map(([g, l]) => [g, l.sort((a, b) => a.name.localeCompare(b.name))] as const).sort(([a], [b]) => at(a) - at(b) || a.localeCompare(b));
	});
	const cut = $derived({priceCut: sheet.features.some(f => f.uid === "crafter|xphb") ? {percent: 20, src: {label: "Crafter"}} : null});
	const cost = $derived(see ? price(cut, see) : null);
	const add = (uid: string, paid?: number) => game.change(c => putIn(c, uid, {paid}));
	/** Laid beside any other thing on the list. */
	const side = (i: Ent) => ({kind: "item" as const, uid: i._uid, title: i.name, note: isMagic(i) ? cap(i.rarity) : itemLine(db, i)});
	const compare = () => game.compare(side(see!), all.map(side), uid => { shown = uid; });
	/** Bought things are handed back for what they cost. Starting gear is simply left behind. */
	const remove = (g: GearItem) => { if (shown === g.key && g.made) shown = g.uid; game.change(c => dropGear(c, g)); };
	/** One more of its own, laid open to be changed. It never joins a stack, so nothing else changes with it. */
	const custom = (uid: string) => { game.change(c => { c.gear.push({uid, qty: 1}); }); game.making = `own:${game.hero!.gear.length - 1}`; };
	const own = (s: Omit<Start, "kind"> = {}) => game.makeOwn({kind: "item", ...s}, tag => { find = ""; shown = `${tag}|own`; add(shown); });
	const wear = (id: string, on: boolean) => game.change(c => { c.worn = {...c.worn, armor: on ? id : "none"}; });
	const hold = (id: string, on: boolean) => game.change(c => { c.worn = {...c.worn, shield: on && id}; });
	const wornArmor = $derived(hero.worn?.armor === "none" ? null : sheet.ac.parts[0]?.src?.kind === "item" ? sheet.ac.parts[0].src.uid : null);
	const holding = $derived(sheet.ac.parts.find((p, i) => i > 0 && p.src?.kind === "item" && isShield(db.need("item", p.src.uid!)))?.src!.uid);

	// "The DM decides whether your character starts with more than the standard equipment"
	const start = $derived(sheet.level > 1 && !sheet.sidekick ? game.book!.higher.find(h => sheet.level >= h.from && sheet.level <= h.to) : undefined);
	const purse = $derived.by(() => { const m = /^([\d,]+) GP plus 1d10 × (\d+) GP/i.exec(start?.money ?? ""); return m ? {base: Number(m[1].replace(",", "")), times: Number(m[2])} : null; });
	const higher = () => game.change(c => { c.coins = 100 * (purse!.base + rollDie(10) * purse!.times); });
</script>

<Heading title="Gear" ask="This is what your hero carries. Buy more from the book's price list if you like." />
<div class="book">
	<div class="leaf paper">
		<p class="purse"><span>Purse</span><b><Tap num={{id: "coins", value: sheet.coins / 100, parts: [{label: "Gold pieces by the rules", value: sheet.coins / 100 - (hero.dm?.num?.coins ?? 0)}, ...(hero.dm?.num?.coins ? [{label: "DM override", value: hero.dm.num.coins, dm: true}] : [])]}} title="Purse" text={coins(sheet.coins)} /></b></p>
		<div class="scroll list">
			{#if start}
				<div class="higher"><p>For starting at level {sheet.level}, the book's guide for the Dungeon Master is: {start.money.replace(/ GP/gi, " GP")}. Magic items: {start.magic}.</p>
					{#if purse}<button class="words" onclick={higher}>{hero.coins ? `Rolled ${coins(hero.coins)}. Roll again` : "Roll and add the money"}</button>{#if hero.coins}<button class="words" onclick={() => game.change(c => { delete c.coins; })}>Take it away</button>{/if}{/if}</div>
			{/if}
			{#each keyed(sheet.gear, g => g.id) as {one: g, nth} (nth)}
				<div class="row" class:see={shown === g.key}>
					<button class={["name", g.made && "dmade"]} title={g.made ? "Changed by your DM" : undefined} onclick={() => (shown = g.key)}>{g.qty > 1 ? `${g.qty} × ` : ""}{g.name}</button>
					{#if g.ent && isArmor(g.ent)}<button class="words" onclick={() => wear(g.key, wornArmor !== g.key)}>{wornArmor === g.key ? "worn" : "wear"}</button>
					{:else if g.ent && isShield(g.ent)}<button class="words" onclick={() => hold(g.key, holding !== g.key)}>{holding === g.key ? "in hand" : "hold"}</button>{/if}
					{#if sheet.attunement.items.some(a => a.uid === g.key)}{@const a = sheet.attunement.items.find(x => x.uid === g.key)!}<button class={["words", a.blocked && !a.on && "dm"]} title={a.blocked ?? a.allowed} onclick={() => game.attune(g.key)}>{a.on ? "attuned" : a.blocked ? "attune, if your DM allows it" : "attune"}</button>{/if}
					<button class="words off" aria-label="Remove {g.name}" onclick={() => remove(g)}>{g.paid != null ? "return" : "drop"}</button>
				</div>
			{:else}<p class="none">Nothing yet.</p>{/each}
			{#if hero.dropped?.length}<button class="words" onclick={() => game.change(c => { delete c.dropped; })}>Take back the starting gear you dropped</button>{/if}
			<p class="deckway"><button class="words" onclick={() => (game.supplying = true)}>Open the deck of potions, scrolls and supplies</button></p>
			<h3>{magic ? "Magic items" : "Price list"} <button class="words" onclick={() => (magic = !magic)}>{magic ? "Show the price list" : "Show magic items"}</button></h3>
			<button class="words own" onclick={() => own({name: found?.guess ? find : ""})}>{found?.guess ? `Make “${find}” yourself` : "Make your own"}</button>
			<input class="find" type="text" placeholder="Search {all.length.toLocaleString("en-US")} items" bind:value={find} aria-label="Search all gear">
			{#each keyed(wares, ([name, items]) => name) as {one: [name, items], nth} (nth)}
				<details open={!!find}><summary>{name} <small>{items.length}</small></summary>
					{#each keyed(items, i => i._uid) as {one: i, nth} (nth)}<button class="row ware" class:see={shown === i._uid} onclick={() => (shown = i._uid)}><span class="name">{i.name}</span><span class="note">{isMagic(i) ? (found ? cap(i.rarity) : i.reqAttune ? "attunement" : "") : i.value == null ? "" : coins(price(cut, i)!)}</span></button>{/each}
				</details>
			{/each}
		</div>
	</div>
	<div class="leaf paper right">
		<div class="scroll text">{#if see}<Reading kind="item" uid={mine?.key ?? see._uid} small mine />{:else}<p class="none">Tap anything to read about it.</p>{/if}</div>
		{#if see}<div class="buy">
			{#if cost != null && !isMagic(see)}<button class="words" disabled={cost > sheet.coins} onclick={() => add(see._uid, cost)}>Buy for {coins(cost)}</button>{/if}
			<button class="words" onclick={() => add(see._uid)}>{isMagic(see) ? "Add to the pack" : "Given by your DM"}</button>
			<button class="words" onclick={compare}>Compare</button>
			{#if see._mine}<button class="words quiet" onclick={() => game.openOwn(see._mine)}>Change it</button>
			{:else if mine}<button class="words quiet" title="Give it another name, other dice, a bonus" onclick={() => (game.making = mine.id.replace("*", ""))}>DM override</button>
			{:else}<button class="words quiet" title="Add one with another name, other dice, a bonus" onclick={() => custom(see._uid)}>Add a custom one</button>{/if}
		</div>{/if}
	</div>
</div>
<Foot {label} onact={() => { game.seal("shop"); onnext(); }}>
	{#snippet right()}{#if sheet.coins < 0}<span class="say">You have spent more than you own.</span>{/if}{/snippet}
</Foot>

<style>
	.book { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); filter: drop-shadow(0 20px 26px rgb(var(--shade) / .55)); max-width: 1020px; width: 100%; margin: 0 auto; }
	.leaf { min-height: 0; display: flex; flex-direction: column; padding: 16px 0 12px; border-radius: 5px 0 0 5px; box-shadow: inset -26px 0 30px -18px rgb(var(--fold) / .5), inset 0 0 40px rgb(var(--edge) / .25); }
	.right { border-radius: 0 5px 5px 0; box-shadow: inset 26px 0 30px -18px rgb(var(--fold) / .5), inset 0 0 40px rgb(var(--edge) / .25); }
	.scroll { flex: 1; min-height: 0; }
	.list { padding: 4px 22px 8px 24px; }
	.text { padding: 6px 30px 18px 34px; }
	.purse { display: flex; justify-content: space-between; align-items: baseline; margin: 0 24px 6px; padding-bottom: 6px; border-bottom: 1.5px solid var(--ink-soft); font: 500 17px/1 var(--caps); }
	.purse b { font: 700 24px/1 var(--title); color: var(--deep); }
	.row { display: flex; align-items: baseline; gap: 10px; width: 100%; padding: 2px 6px 3px; border-radius: 4px; color: var(--ink); }
	.row:hover, .row.see { background: rgb(var(--line) / .14); }
	.row .name { flex: 1; font-weight: 500; font-size: 17.5px; line-height: 1.25; color: var(--ink); }
	.row .words { font-size: 15px; padding: 0 2px; }
	.off { opacity: .7; }
	.note { font-size: 15px; font-style: italic; color: var(--ink-soft); }
	h3 { font: 700 22px/1.2 var(--title); color: var(--deep); margin: 22px 0 2px; }
	.deckway { margin-top: 14px; text-align: center; }
	.deckway .words { color: var(--deep); font-size: 17.5px; border-bottom: 1.5px solid color-mix(in srgb, var(--deep) 45%, transparent); }
	.find { width: 100%; margin: 2px 0 8px; padding: 4px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); font-style: italic; color: var(--ink); }
	.find::placeholder { color: var(--ink-faint); }
	.find:focus { outline: none; border-color: var(--deep); }
	summary { font: 500 17.5px/1.5 var(--caps); cursor: pointer; }
	summary::marker { color: var(--deep); }
	summary small { color: var(--ink-faint); }
	.ware { padding-left: 18px; }
	.higher { font-size: 15.5px; line-height: 1.35; padding: 8px 12px; margin-bottom: 10px; border-left: 3px solid var(--brass); }
	.quiet { opacity: .8; }
	.own { padding-left: 0; }
	.buy { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 18px; padding-top: 8px; border-top: 1px solid rgb(var(--line) / .4); margin: 0 30px; }
	.none { color: var(--ink-soft); font-style: italic; }
	.say { font-style: italic; color: var(--warn); }
</style>
