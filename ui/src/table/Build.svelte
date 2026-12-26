<script lang="ts">
	// One decision at a time in the middle, the hero's parchment beside it.
	import {fade} from "svelte/transition";
	import {backgroundDeck, choiceDeck, putAway, speciesDeck} from "../cards/deck.ts";
	import Deck from "../cards/Deck.svelte";
	import {advice} from "../lib/advice.ts";
	import {startFor} from "../lib/forms.ts";
	import {game} from "../lib/game.svelte.ts";
	import type {Stop} from "../lib/path.ts";
	import Abilities from "../stops/Abilities.svelte";
	import Book from "../stops/Book.svelte";
	import ClassDeck from "../stops/ClassDeck.svelte";
	import Finish from "../stops/Finish.svelte";
	import Gained from "../stops/Gained.svelte";
	import Heading from "../stops/Heading.svelte";
	import Hp from "../stops/Hp.svelte";
	import Level from "../stops/Level.svelte";
	import Shop from "../stops/Shop.svelte";
	import Seals from "./Seals.svelte";
	import Side from "./Side.svelte";
	const db = game.db!;
	const hero = $derived(game.hero!);
	const stop = $derived(game.stop);
	const resting = $derived(game.rest && game.sheet!.choices.find(c => c.id === game.rest!.id));

	function take (kind: "class" | "species" | "background", id: string): void {
		game.change(c => {
			// Scores nobody has touched follow the new class
			if (kind === "class" && c.abilities.auto) c.abilities.scores = {...advice(db, db.need("class", id), game.book!.spread).scores};
			if (kind === "class") { if (c.levels.length) for (const l of c.levels) l.cls = id; else c.levels = [{cls: id}]; } else c[kind] = id;
		});
		game.next();
	}
	function deal (s: Stop, id: string): void {
		const c = s.choice!;
		if (!c.picked.includes(id)) { const no = game.toggle(c, id); if (no) { game.say(no); return; } }
		game.next();
	}
</script>

<div class="build">
	<div class="top noprint">
		<button class="words" onclick={() => (resting ? game.finish() : game.back())}>{resting || game.alone ? "Back to the sheet" : game.path[0]?.id === stop?.id ? (game.rise ? "Not yet" : "Back to the table") : "Back"}</button>
		{#if game.rise || resting}<span></span>{:else}<Seals />{/if}
		<div class="undo"><button class="words" onclick={() => (game.drawer = true)}>Table rules</button><button class="words" disabled={!game.past.length} onclick={() => game.undo()}>Undo</button>{#if game.future.length}<button class="words" onclick={() => game.redo()}>Redo</button>{/if}</div>
	</div>
	<main>
		{#if resting}
			<div class="stage"><Book choice={resting} label="Done" onnext={() => game.finish()} /></div>
		{:else if stop}{#key stop.id}
			<div class="stage" in:fade={{duration: game.still ? 0 : 220}}>
				{#if stop.view === "class"}
					<ClassDeck onchoose={id => take("class", id)} />
				{:else if stop.view === "level"}<Level />
				{:else if stop.view === "species"}
					<Heading title="Choose a species" ask="What people does your hero come from?" />
					<div class="fill"><Deck items={speciesDeck(db, hero)} chosen={hero.species} make={{kind: "species"}} away={putAway(db, hero, "species")} onchoose={id => take("species", id)} onlater={() => game.skip()} /></div>
				{:else if stop.view === "background"}
					<Heading title="Choose a background" ask="How did your hero live before the adventure?" />
					<div class="fill"><Deck items={backgroundDeck(db, hero)} chosen={hero.background} make={{kind: "background"}} away={putAway(db, hero, "background")} onchoose={id => take("background", id)} onlater={() => game.skip()} /></div>
				{:else if stop.view === "cards" && stop.choice}
					<Heading title={stop.title} ask={stop.choice.ask} />
					<div class="fill"><Deck items={choiceDeck(db, stop.choice)} make={startFor(stop.choice, db)} chosen={stop.choice.picked[0]} away={stop.choice.kind === "subclass" ? putAway(db, hero, "subclass") : 0} onchoose={id => deal(stop, id)} onallow={id => { game.grant(stop.choice!, id); game.next(); }} onlater={() => game.skip()} /></div>
				{:else if stop.view === "abilities"}<Abilities />
				{:else if stop.view === "raise" && stop.choice}<Abilities raise={stop.choice} />
				{:else if stop.view === "book" && stop.choice}<Book choice={stop.choice} onnext={() => game.next()} />
				{:else if stop.view === "shop"}<Shop onnext={() => game.next()} />
				{:else if stop.view === "hp"}<Hp />
				{:else if stop.view === "gained"}<Gained />
				{:else if stop.view === "finish"}<Finish />{/if}
			</div>
		{/key}{/if}
	</main>
	<div class="right"><Side /></div>
</div>

<style>
	.build { height: 100%; display: grid; grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) 316px; gap: 0 34px; padding: 16px 36px 20px; }
	.top { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr auto 1fr; align-items: start; padding-bottom: 14px; }
	.top > :first-child { justify-self: start; }
	.undo { justify-self: end; display: flex; gap: 18px; }
	main { min-width: 0; min-height: 0; }
	.stage { height: 100%; display: flex; flex-direction: column; }
	.fill { flex: 1; min-height: 0; }
	.right { min-height: 0; display: flex; filter: drop-shadow(0 18px 22px rgb(var(--shade) / .55)); }
</style>
