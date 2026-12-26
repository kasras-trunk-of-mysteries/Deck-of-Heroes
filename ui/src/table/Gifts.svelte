<script lang="ts">
	// What a Dungeon Master hands out beyond the rules: gear, training, blessings, charms, an extra feat, a skill, a spell.
	import {EXTRA_KINDS, extraOptions, given} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	import type {Start} from "../lib/forms.ts";
	import Catalog from "./Catalog.svelte";
	/** Which form makes one more of each kind. */
	const OWN: Record<string, Start> = {gear: {kind: "item"}, magic: {kind: "item"}, reward: {kind: "reward"}, curse: {kind: "reward"}, feat: {kind: "feat"}, optionalfeature: {kind: "optionalfeature"}, spell: {kind: "spell"}, skill: {kind: "skill"}, tool: {kind: "item", f: {what: "T"}}, language: {kind: "language"}, weapon: {kind: "item", f: {what: "M", martial: true}}};
	const has = $derived(new Set([...game.hero!.extras ?? [], ...game.hero!.gear.filter(given).map(g => `item:${g.uid}`)]));
	const shelves = $derived(EXTRA_KINDS.map(([kind, title]) => ({kind, title, own: OWN[kind], list: extraOptions(game.db!, game.hero!, kind)})));
</script>

<Catalog label="Given by your DM" title="What did your DM give you?" unit="gifts" {shelves} own="reward" {has} start={typeof game.gifts === "string" ? game.gifts : ""} take={o => game.give(o.id)} close={() => (game.gifts = false)}
	hint="Point at a name to read about it. Click to give it to your hero, click again to take it back." foot="Money, and more than one of a thing, are given on the Gear page. There your DM may also change what an item does." />
