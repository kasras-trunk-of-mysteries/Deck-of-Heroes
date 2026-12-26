<script lang="ts">
	// The hero at the table. The left page is what changes during a game, the right page is what the hero can do about it.
	import {pools, type Resource} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	import {kin} from "../lib/look.ts";
	import {portrait} from "../lib/portrait.ts";
	import Stats from "../sheet/Stats.svelte";
	import Turn from "../sheet/Turn.svelte";
	import Life from "./Life.svelte";
	import Uses from "./Uses.svelte";
	import Purse from "./Purse.svelte";
	import Stock from "./Stock.svelte";
	const s = $derived(game.sheet!), hero = $derived(game.hero!), p = $derived(game.play!);
	const PAGES = ["My turn", "Rolls"] as const;
	let page = $state<(typeof PAGES)[number]>("My turn");
	const all = $derived(pools(s, p));
	const left = (r: Resource) => { const x = all.find(y => y.id === r.id); return x ? x.max - x.spent : r.max.value; };
	const use = (r: Resource) => game.happen({...p, uses: {...p.uses, [r.id]: (all.find(y => y.id === r.id)?.spent ?? 0) + 1}}, `${r.name}: ${left(r) - 1} left.`);
</script>

<div class="screen">
	<div class="top">
		<button class="words" onclick={() => void game.stopPlay()}>Back to the sheet</button>
		<nav>{#each PAGES as x}<button class:on={x === page} aria-current={x === page ? "page" : undefined} onclick={() => (page = x)}>{x}</button>{/each}</nav>
		<button class="words end" onclick={() => (game.words = true)}>Look up a word</button>
	</div>
	<div class="book">
		<div class="leaf paper"><div class="scroll in">
			<header><img src={portrait(hero)} alt=""><div><h1>{hero.name || "Unnamed hero"}</h1><p>{[kin(s), s.classes.map(c => `${c.name} ${c.level}`).join(", ")].filter(Boolean).join(" ")}</p></div></header>
			<Life />
			<Uses />
			<Stock />
			<Purse />
		</div></div>
		<div class="leaf paper right"><div class="scroll in">
			{#if page === "My turn"}<Turn {left} onuse={use} oncast={x => (game.casting = x)} />{:else}<Stats />{/if}
		</div></div>
	</div>
	<div class="foot">
		<p class="told" role="status">{#if game.word && !game.covered}{game.word.text}{#if game.word.undo && game.word.label !== "Undo this"}{" "}<button class="words" onclick={() => { const go = game.word?.undo; game.word = null; go?.(); }}>{game.word.label ?? "Bring back"}</button>{/if}{/if}</p>
		<button class="plate" disabled={p.dead} onclick={() => (game.resting = "which")}>Take a rest</button>
		<button class="words" disabled={!game.playPast.length} onclick={() => game.undoPlay()}>Undo</button>
	</div>
</div>

<style>
	.screen { height: 100%; display: flex; flex-direction: column; padding: 16px 36px 20px; }
	.top, .foot { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 24px; }
	.top > :first-child { justify-self: start; }
	.top .end { justify-self: end; }
	nav { display: flex; gap: 32px; }
	nav button { font: 500 19px/1.2 var(--caps); color: var(--chalk-soft); padding: 4px 2px 6px; border-bottom: 2px solid transparent; }
	nav button:hover, nav .on { color: var(--brass-light); }
	nav .on { border-color: var(--brass); }
	.book { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; max-width: 1180px; margin: 14px auto 0; filter: drop-shadow(0 22px 28px rgb(var(--shade) / .6)); }
	.leaf { min-height: 0; display: flex; padding: 20px 0 16px; border-radius: 5px 0 0 5px; box-shadow: inset -28px 0 32px -18px rgb(var(--fold) / .5), inset 0 0 40px rgb(var(--edge) / .25); }
	.right { border-radius: 0 5px 5px 0; box-shadow: inset 28px 0 32px -18px rgb(var(--fold) / .5), inset 0 0 40px rgb(var(--edge) / .25); }
	.in { flex: 1; min-width: 0; min-height: 0; padding: 4px 32px 10px; }
	header { display: flex; gap: 13px; align-items: center; margin-bottom: 8px; }
	header img { width: 46px; height: 52px; object-fit: cover; object-position: 50% 20%; border-radius: 5px; box-shadow: 0 2px 6px rgb(var(--fold) / .6); }
	header p { line-height: 1.2; font-size: 16px; }
	h1 { font: 700 27px/1 var(--title); color: var(--deep); margin-bottom: 2px; overflow-wrap: anywhere; }
	.foot { padding: 16px 0 2px; }
	.told { justify-self: end; max-width: 460px; color: var(--chalk); font-size: 17px; line-height: 1.25; text-align: right; }
	.foot > :last-child { justify-self: start; }
</style>
