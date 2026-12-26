<script lang="ts">
	// The table: every saved hero as a card, and a fresh deck for the next one.
	import {artOf} from "../cards/deck.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import {heroLine} from "../lib/look.ts";
	import {portrait} from "../lib/portrait.ts";
	import Tabs from "./Tabs.svelte";
	const db = game.db!;
	let held = $state<string | null>(null);
	const tilt = (i: number) => [-1.6, 1.1, -.5, 1.8, -1.2, .7][i % 6];
</script>

<div class="table">
	<header>
		<h1>Deck of Heroes</h1>
		<Tabs />
		<button class="words look" onclick={() => (game.placing = true)}>Themes</button>
		<button class="words rules" onclick={() => (game.drawer = true)}>Table rules</button>
	</header>
	<div class="cards scroll" class:few={game.heroes.length < 4}>
		<button class="hero leather new" onclick={() => (game.stage = "edition")}>
			<img src={artOf("table/new hero")} alt=""><h2>New hero</h2><p>Take a seat and draw your first card.</p>
		</button>
		{#each keyed(game.heroes, h => h.id) as {one: h, nth}, i (nth)}
			<div class="wrap" style:rotate="{tilt(i)}deg" role="group" aria-label={h.name || "Unnamed hero"} onmouseleave={() => (held = null)}>
				<button class="hero leather" onclick={() => game.take(h)}><svelte:boundary><img src={portrait(h)} alt=""><h2>{h.name || "Unnamed"}</h2><p>{heroLine(db, h)}</p>{#snippet failed()}<h2>{h.name || "Unnamed"}</h2><p>This card can't be read. The three dots lead back to an earlier version.</p>{/snippet}</svelte:boundary></button>
				<button class="more words" aria-label="More for {h.name || 'this hero'}" onclick={() => (held = held === h.id ? null : h.id)}>…</button>
				{#if held === h.id}<div class="menu paper"><button onclick={() => { game.copy(h); held = null; }}>Make a copy</button><button onclick={() => { game.history = h; held = null; }}>Go back to an earlier version</button><button onclick={() => game.discard(h)}>Remove from the table</button></div>{/if}
			</div>
		{/each}
	</div>
</div>

<style>
	.table { height: 100%; display: flex; flex-direction: column; padding: 28px 54px 20px; }
	header { position: relative; text-align: center; display: grid; gap: 10px; }
	.rules, .look { position: absolute; right: 0; bottom: 2px; }
	.look { right: auto; left: 0; }
	h1 { font: 700 58px/1 var(--title); color: var(--brass-light); text-shadow: 0 3px 6px rgb(var(--halo)); }
	.cards { flex: 1; min-height: 0; display: flex; flex-wrap: wrap; justify-content: center; align-content: center; gap: 34px 38px; padding: 26px 12px; }
	.wrap { position: relative; transition: rotate var(--quick), transform var(--quick) var(--ease); }
	.wrap:hover { rotate: 0deg !important; transform: translateY(-5px); z-index: 5; }
	.hero { display: flex; flex-direction: column; width: 212px; text-align: center; border-radius: 13px; border: 1.5px solid var(--rim); padding: 7px; background: linear-gradient(rgb(0 0 0 / .1), rgb(0 0 0 / .4)), var(--tex-leather) center / 260px; box-shadow: var(--shadow); }
	.few .hero { width: 258px; }
	.hero img { display: block; width: 100%; aspect-ratio: 5 / 6; object-fit: cover; object-position: 50% 20%; border-radius: 7px 7px 0 0; border-bottom: 1.5px solid var(--rim); }
	h2 { font: 700 24px/1.1 var(--title); color: var(--brass-light); margin-top: 11px; overflow-wrap: anywhere; }
	.hero p { font-size: 15.5px; line-height: 1.25; color: var(--chalk); padding: 4px 6px 9px; }
	.new { transition: transform var(--quick) var(--ease); }
	.new:hover { transform: translateY(-5px); }
	.more { position: absolute; right: 12px; top: 9px; font: 700 26px/.7 var(--title); color: #fff3d4; text-shadow: 0 1px 4px #000; padding: 6px 8px 12px; opacity: 0; }
	.wrap:hover .more, .more:focus-visible { opacity: 1; }
	.menu { position: absolute; right: 8px; top: 38px; z-index: 6; display: grid; border-radius: 4px; padding: 7px 4px; box-shadow: var(--shadow); }
	.menu button { padding: 5px 16px; color: var(--ink); white-space: nowrap; }
	.menu button:hover { color: var(--deep); text-decoration: underline; }
</style>
