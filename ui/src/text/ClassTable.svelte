<script lang="ts">
	// The class's core traits and its level table, as printed.
	import {cap, type Ent} from "../../../engine/index.ts";
	import {classUid} from "../lib/refs.ts";
	import {classFacts, tableCell} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import Rich from "./Rich.svelte";
	let {ent}: {ent: Ent} = $props();
	const traits = $derived(classFacts(ent));
	const named = (l: number) => ent.classFeatures.map((r: any) => game.db!.need("classFeature", classUid(typeof r === "string" ? r : r.classFeature))).filter((f: Ent) => f.level === l).map((f: Ent) => cap(f.name));
	const pb = (l: number) => `+${Math.floor((l + 7) / 4)}`;
	const groups = $derived((ent.classTableGroups ?? []) as any[]);
</script>

{#if traits.length}<dl>{#each traits as [k, v]}<div><dt>{k}</dt><dd>{v}</dd></div>{/each}</dl>{/if}
<div class="table"><table>
	<caption>{ent.name} features</caption>
	<thead><tr><th>Level</th><th>Proficiency Bonus</th><th>Features</th>{#each groups as g}{#each g.colLabels as c}<th class="n"><Rich text={c} /></th>{/each}{/each}</tr></thead>
	<tbody>{#each {length: 20} as _, i}<tr><td class="n">{i + 1}</td><td class="n">{pb(i + 1)}</td><td>{named(i + 1).join(", ") || "–"}</td>{#each groups as g}{#each (g.rows ?? g.rowsSpellProgression)[i] as c}<td class="n"><Rich text={tableCell(c)} /></td>{/each}{/each}</tr>{/each}</tbody>
</table></div>

<style>
	dl { margin: 14px 0; padding: 9px 0; border-block: 1px solid rgb(var(--line) / .5); font-size: 16px; line-height: 1.38; }
	dl div { display: flex; gap: .5em; }
	dt { font-weight: 700; white-space: nowrap; }
	dd { margin: 0; }
	.n { text-align: center; }
</style>
