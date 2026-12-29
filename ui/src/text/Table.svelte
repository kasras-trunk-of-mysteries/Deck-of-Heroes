<script lang="ts">
	// A table of a book. One that is rolled on can be rolled right here, and shows the line that came up.
	import {getContext, tick} from "svelte";
	import {tableRoll} from "../../../engine/index.ts";
	import {rollSum} from "../lib/dice.ts";
	import Entries from "./Entries.svelte";
	import Rich from "./Rich.svelte";
	let {e, mine = false, refs = "open"}: {e: any; mine?: boolean; refs?: "open" | "skip"} = $props();
	const isFlat = (x: any) => typeof x === "string" || typeof x === "number";
	const cell = (c: any): any => (c && typeof c === "object" && (c.type === "cell" || c.type === "cellHeader") ? c.entry ?? span(c.roll) : c);
	const two = (n: number, pad?: boolean) => (pad ? String(n).padStart(2, "0") : String(n));
	const span = (r: any): string => (!r ? "" : r.exact != null ? two(r.exact, r.pad) : `${two(r.min, r.pad)}–${two(r.max === 100 ? 0 : r.max, r.pad || r.max === 100)}`);
	/** Where a roll has consequences, `Outcome.svelte` has the button for it. A second one that changes nothing would only confuse. */
	const elsewhere = getContext<boolean>("rolled elsewhere");
	const dice = $derived(elsewhere ? undefined : tableRoll(e));
	let got = $state<number>(), body = $state<HTMLElement>();
	const hit = $derived(got == null || !dice ? -1 : dice.rows.findIndex(r => r && got! >= r[0] && got! <= r[1]));
	async function roll (): Promise<void> { got = rollSum(dice!.dice); await tick(); body?.querySelector(".came")?.scrollIntoView({block: "nearest", behavior: "smooth"}); }
</script>

{#snippet cast()}<p class="cast noprint"><button class="words" onclick={() => void roll()}>{got == null ? `Roll ${dice!.dice.replace(/([+-])/g, " $1 ")} on this table` : "Roll again"}</button>{#if got != null}<span aria-live="polite">You rolled <b>{got}</b>{hit < 0 ? ". No line has this number" : ""}</span>{/if}</p>{/snippet}
<div class="table">
	{#if dice}{@render cast()}{/if}
	<table>
		{#if e.caption}<caption><Rich text={e.caption} /></caption>{:else if e.name}<caption><Rich text={e.name} /></caption>{/if}
		{#if e.colLabels}<thead><tr>{#each e.colLabels as c}<th><Rich text={String(c)} /></th>{/each}</tr></thead>
		{:else if e.colLabelRows}<thead>{#each e.colLabelRows as r}<tr>{#each r as c}<th colspan={c?.width}><Rich text={String(c?.entry ?? c)} /></th>{/each}</tr>{/each}</thead>{/if}
		<tbody bind:this={body}>
			{#each e.rows as r, i}
				<tr class:came={i === hit}>{#each Array.isArray(r) ? r : r.row as c}{@const v = cell(c)}<td colspan={c?.width} class:range={!!c?.roll || typeof v === "string" && /^\d+\s?[–-]\s?\d+$/.test(v)}>{#if isFlat(v)}<Rich text={String(v)} {mine} />{:else}<Entries entries={v} depth={3} {mine} {refs} />{/if}</td>{/each}</tr>
			{/each}
		</tbody>
	</table>
	<!-- After a long table the button would be out of sight -->
	{#if dice && got != null && e.rows.length > 9}{@render cast()}{/if}
	{#if e.footnotes}<Entries entries={e.footnotes} depth={3} {mine} {refs} />{/if}
</div>

<style>
	.came td { background: rgb(var(--line) / .26); }
	.came td:first-child { font-weight: 700; box-shadow: inset 3px 0 0 var(--deep); }
	.cast { display: flex; align-items: baseline; gap: 12px; margin: 4px 0 3px; }
</style>
