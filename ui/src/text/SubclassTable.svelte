<script lang="ts">
	// What a subclass adds to its class's level table: spells and spell slots, or its own dice.
	import type {Ent} from "../../../engine/index.ts";
	import {tableCell} from "../lib/facts.ts";
	import Rich from "./Rich.svelte";
	let {ent}: {ent: Ent} = $props();
	const groups = $derived(ent.subclassTableGroups as any[]);
	const rows = (g: any): any[][] => g.rows ?? g.rowsSpellProgression;
	/** The table starts at the level that brings its first number. */
	const from = $derived(Math.min(...groups.map(g => rows(g).findIndex(r => r.some(Boolean)))));
	const label = (g: any, c: string) => (g.rowsSpellProgression ? `Level ${c.replace(/\{@\w+ ([^|}]+).*/, "$1")} slots` : c);
</script>

<div class="table"><table>
	<caption>{ent.name}</caption>
	<thead><tr><th>Level</th>{#each groups as g}{#each g.colLabels as c}<th><Rich text={label(g, c)} /></th>{/each}{/each}</tr></thead>
	<tbody>{#each {length: 20 - from} as _, i}<tr><td>{from + i + 1}</td>{#each groups as g}{#each rows(g)[from + i] as c}<td><Rich text={tableCell(c)} /></td>{/each}{/each}</tr>{/each}</tbody>
</table></div>

<style>th, td { text-align: center; }</style>
