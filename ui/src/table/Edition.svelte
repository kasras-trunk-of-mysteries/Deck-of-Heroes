<script lang="ts">
	import {artOf, type DeckItem} from "../cards/deck.ts";
	import Deck from "../cards/Deck.svelte";
	import {game} from "../lib/game.svelte.ts";
	import Heading from "../stops/Heading.svelte";
	const items: DeckItem[] = [
		{id: "2024", title: "2024 rules", art: artOf("table/2024"), line: "The newest Player's Handbook. Pick this if your group started recently, or if nobody has told you otherwise."},
		{id: "2014", title: "2014 rules", blocked: "Still being checked, rule by rule"},
	];
</script>

<div class="page">
	<button class="words back" onclick={() => (game.stage = "table")}>Back to the table</button>
	<Heading title="Which rules does your group play?" ask="If you are not sure, ask your Dungeon Master." />
	<div class="fill"><Deck {items} verb="Use the" onchoose={() => game.begin("2024")} /></div>
</div>

<style>
	.page { height: 100%; display: flex; flex-direction: column; padding: 16px 44px 20px; }
	.back { align-self: flex-start; }
	.fill { flex: 1; min-height: 0; }
</style>
