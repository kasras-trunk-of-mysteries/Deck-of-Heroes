<script lang="ts">
	import {fade} from "svelte/transition";
	import {game} from "./lib/game.svelte.ts";
	import Play from "./play/Play.svelte";
	import Sheet from "./sheet/Sheet.svelte";
	import Build from "./table/Build.svelte";
	import Choices from "./table/Choices.svelte";
	import Edition from "./table/Edition.svelte";
	import Grimoire from "./table/Grimoire.svelte";
	import Heroes from "./table/Heroes.svelte";
	import Opening from "./table/Opening.svelte";
	import Gifts from "./table/Gifts.svelte";
	import Joining from "./table/Joining.svelte";
	import Making from "./table/Making.svelte";
	import Over from "./table/Over.svelte";
	import Supplies from "./table/Supplies.svelte";
	import Owning from "./table/Owning.svelte";
	import Safe from "./table/Safe.svelte";
	import Die from "./dice/Die.svelte";
	/** The dice and their light are read the first time someone wants to roll. */
	const dice = () => import("./dice/Dice.svelte");

	/** One deep colour per class, used for ink accents and card fronts. */
	const DEEP: Record<string, [string, string]> = {
		barbarian: ["#7a2e12", "#431606"], bard: ["#6b2150", "#390d29"], cleric: ["#75551a", "#3f2c08"], druid: ["#33502a", "#182a13"], fighter: ["#6e1f1a", "#3d0f0c"], monk: ["#1f5358", "#0c2c30"],
		paladin: ["#2d4678", "#142342"], ranger: ["#3d4f1f", "#1f2a0d"], rogue: ["#3c3644", "#1d1923"], sorcerer: ["#7d2130", "#430d17"], warlock: ["#4b2a68", "#261238"], wizard: ["#24407a", "#0f1f42"], artificer: ["#6b4420", "#38210c"],
	};
	const deep = $derived(DEEP[game.stage === "table" || game.stage === "grimoire" ? "fighter" : game.hero?.levels[0]?.cls.split("|")[0] ?? "fighter"] ?? DEEP.fighter);
	const waiting = $derived(["loading", "blocked", "failed"].includes(game.stage));

	/** The table is laid for a 1366 by 768 window. Every other size shows the same table, nearer or farther. */
	let wide = $state(innerWidth), high = $state(innerHeight);
	const near = $derived(Math.max(.72, Math.min(3, Math.min(wide / 1366, high / 768))));

	function key (e: KeyboardEvent): void {
		if (!e.ctrlKey || !game.hero || game.rolling || (e.target as HTMLElement).closest?.("input, textarea")) return;
		if (game.stage === "play") { if (e.key === "z") { e.preventDefault(); game.undoPlay(); } return; }
		if (e.key === "z" && !e.shiftKey) { e.preventDefault(); game.undo(); } else if (e.key === "y" || (e.key.toLowerCase() === "z" && e.shiftKey)) { e.preventDefault(); game.redo(); }
	}
</script>

<svelte:window bind:innerWidth={wide} bind:innerHeight={high} onkeydown={key} onbeforeunload={() => { void game.saveNow(); void game.savePlayNow(); }} />
<div class="app" class:still={game.still} style:zoom={near} style:height="{high / near}px" style:--deep={deep[0]} style:--deep-dark={deep[1]}>
	<div class="wood noprint" aria-hidden="true"><i></i></div>
	{#key waiting ? "opening" : game.stage}
		<div class="view" in:fade={{duration: game.still ? 0 : 260}}>
			<Safe>{#if waiting}<Opening />
			{:else if game.stage === "table"}<Heroes />
			{:else if game.stage === "grimoire"}<Grimoire />
			{:else if game.stage === "edition"}<Edition />
			{:else if game.stage === "sheet"}<Sheet />
			{:else if game.stage === "play"}<Play />
			{:else}<Build />{/if}</Safe>
		</div>
	{/key}
	<Safe as="over">{#if game.gifts && game.hero}<div class="noprint"><Gifts /></div>{/if}
	{#if game.supplying && game.hero}<div class="noprint"><Supplies /></div>{/if}
	{#if game.changing && game.hero}<div class="noprint"><Choices /></div>{/if}
	{#if game.joining && game.hero}<div class="noprint"><Joining /></div>{/if}
	{#if game.making && game.hero}{#key game.making}<div class="noprint"><Making id={game.making} /></div>{/key}{/if}
	{#if game.owning && game.hero}{#key game.owning.tag}<div class="noprint"><Owning tag={game.owning.tag} /></div>{/key}{/if}
	<div class="noprint"><Over /></div></Safe>
	{#if !waiting && !game.rolling}<button class="dice noprint" aria-label="Roll dice" onpointerenter={dice} onclick={() => (game.rolling = true)}><Die die="d20" size={38} text="20" />Dice</button>{/if}
	<Safe as="over">{#if game.rolling}{#await dice() then d}<div class="noprint"><d.default /></div>{/await}{/if}</Safe>
</div>

<style>
	.app { position: relative; color: var(--chalk); }
	.view { position: relative; height: 100%; }
	.wood { position: absolute; inset: 0; background: radial-gradient(ellipse 78% 74% at 46% 40%, rgb(255 176 82 / .16), transparent 70%), radial-gradient(ellipse 92% 96% at 46% 42%, transparent 34%, rgb(8 4 2 / .82) 100%), url("/tex/table.webp") center / cover; }
	.wood i { position: absolute; inset: 0; background: radial-gradient(ellipse 58% 54% at 46% 34%, rgb(255 170 74 / .13), transparent 72%); animation: candle 5.3s ease-in-out infinite; }
	/* The same place on every screen, even above an open note */
	.dice { position: absolute; left: 0; bottom: 6px; z-index: 125; width: 57px; display: grid; justify-items: center; font: 500 15px/17px var(--caps); color: var(--brass); filter: drop-shadow(0 3px 5px rgb(0 0 0 / .8)); transition: color var(--quick); }
	.dice:hover { color: var(--brass-light); }
	@keyframes candle { 0%, 100% { opacity: .75; } 23% { opacity: 1; } 41% { opacity: .82; } 47% { opacity: .62; } 55% { opacity: .95; } 78% { opacity: .8; } }
	/* Printed while the page still fades in, everything would be pale */
	@media print { .app { zoom: 1 !important; } .app, .view { height: auto !important; } .view { opacity: 1 !important; } }
</style>
