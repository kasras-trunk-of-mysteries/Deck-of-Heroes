<script lang="ts">
	// Where to play tonight: every place as a small table laid in its own colours. Touching one moves the whole table there at once.
	import {fade} from "svelte/transition";
	import {artOf} from "../cards/deck.ts";
	import {game} from "../lib/game.svelte.ts";
	import {PLACES} from "../lib/places.ts";
	const PICTURE: Record<string, string> = {tavern: "table/new hero", moons: "class/wizard", glade: "class/druid", lair: "class/sorcerer", sea: "class/ranger", castle: "class/warlock", frost: "class/barbarian", temple: "class/cleric"};
	const go = (id: string) => { game.place = id; game.settle(); };
	const done = () => (game.placing = false);
</script>

<svelte:window onkeydowncapture={e => { if (e.key === "Escape") { e.stopPropagation(); done(); } }} />

<div class="all" role="dialog" aria-label="Themes" transition:fade={{duration: game.still ? 0 : 200}}>
	{#key game.place}<div class="wood" aria-hidden="true" in:fade={{duration: game.still ? 0 : 420}}><i></i></div>{/key}
	<div class="in">
		<h1>Where do you play tonight?</h1>
		<div class="places scroll">
			{#each PLACES as p (p.id)}
				<button class:here={p.id === game.place} aria-pressed={p.id === game.place} onclick={() => go(p.id)}>
					<span class="mini" data-place={p.id}>
						<span class="card leather"><img src={artOf(PICTURE[p.id])} alt=""></span>
						<span class="paper"><b>{p.name}</b><em>{p.say}</em><i class="wax"></i></span>
					</span>
				</button>
			{/each}
		</div>
		<footer>
			<label><input type="checkbox" checked={game.wander} onchange={e => { game.wander = e.currentTarget.checked; game.settle(); }}> A different one every time you open Deck of Heroes</label>
			<button class="plate" onclick={done}>Play here</button>
			<span></span>
		</footer>
	</div>
</div>

<style>
	.all { position: fixed; inset: 0; z-index: 122; }
	.in { position: relative; height: 100%; display: flex; flex-direction: column; align-items: center; padding: 22px 70px 20px; }
	h1 { font: 700 38px/1.05 var(--title); color: var(--brass-light); text-shadow: 0 2px 4px rgb(var(--halo) / .8); }
	.places { flex: 1; min-height: 0; width: 100%; max-width: 1220px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-content: center; gap: 22px 24px; padding: 14px 12px; }
	.places button { border-radius: 9px; transition: transform var(--quick) var(--ease); }
	.places button:hover { transform: translateY(-4px); }
	.mini { position: relative; display: block; height: 232px; overflow: hidden; border-radius: 9px; background: var(--light), var(--tex-table) center / 640px; box-shadow: 0 10px 20px rgb(0 0 0 / .45), 0 0 0 1.5px var(--rim); }
	/* The ring is of the table one sits at, so it stands out from it */
	.places .here { box-shadow: 0 0 0 4px var(--brass-light); }
	.card { position: absolute; left: 16px; top: 26px; width: 104px; height: 154px; rotate: -5deg; padding: 4px; border-radius: 7px; border: 1px solid var(--rim); background: var(--tex-leather) center / 200px; box-shadow: 0 6px 12px rgb(0 0 0 / .5); }
	.card img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; border-radius: 4px; }
	.mini .paper { position: absolute; right: 14px; bottom: 18px; width: 172px; min-height: 124px; rotate: 1.5deg; padding: 14px 14px 26px; border-radius: 3px; display: grid; align-content: start; gap: 6px; text-align: left; user-select: none; background-size: 420px; box-shadow: 0 7px 14px rgb(var(--shade) / .5), inset 0 0 26px rgb(var(--edge) / .32); }
	b { font: 700 22px/1.05 var(--title); color: var(--deep); }
	em { font-size: 15.5px; line-height: 1.25; color: var(--ink-soft); }
	.wax { position: absolute; right: 12px; bottom: -9px; width: 25px; height: 25px; border-radius: 50%; background: radial-gradient(circle at 36% 30%, color-mix(in srgb, var(--wax), #fff 26%), var(--wax) 52%, var(--wax-dark)); box-shadow: 0 2px 4px rgb(0 0 0 / .45); }
	footer { width: 100%; max-width: 1200px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 24px; }
	label { font-size: 17px; color: var(--chalk); text-shadow: 0 1px 3px rgb(var(--halo)); }
	input { width: 17px; height: 17px; accent-color: var(--brass); vertical-align: -3px; margin-right: 5px; }
</style>
