<script lang="ts">
	// Shows an entry's full text, unshortened, whatever it is built from.
	import {classUid, optionUid, subclassUid} from "../lib/refs.ts";
	import {game} from "../lib/game.svelte.ts";
	import {textBits} from "../../../engine/index.ts";
	import Rich from "./Rich.svelte";
	import Self from "./Entries.svelte";

	/** `refs`: what to do with features a text only points at. "open" prints them in place, "skip" leaves them to their own cards. */
	let {entries, depth = 0, mine = false, refs = "open"}: {entries: any; depth?: number; mine?: boolean; refs?: "open" | "skip"} = $props();
	const list = $derived([entries].flat().filter(e => e != null));
	const cell = (c: any): any => (c && typeof c === "object" && c.type === "cell" ? c.entry ?? roll(c.roll) : c);
	const two = (n: number, pad?: boolean) => (pad ? String(n).padStart(2, "0") : String(n));
	const roll = (r: any): string => (!r ? "" : r.exact != null ? two(r.exact, r.pad) : `${two(r.min, r.pad)}–${two(r.max === 100 ? 0 : r.max, r.pad || r.max === 100)}`);
	const ref = (e: any) => {
		const db = game.db!;
		switch (e.type) {
			case "refClassFeature": return db.need("classFeature", classUid(e.classFeature));
			case "refSubclassFeature": return db.need("subclassFeature", subclassUid(e.subclassFeature));
			case "refOptionalfeature": return db.need("optionalfeature", optionUid(e.optionalfeature));
			default: return db.need("feat", optionUid(e.feat));
		}
	};
	/** "Audible Alarm" needs its full stop when the text runs on after it. */
	const run = (n: string) => (/[.:!?]$/.test(n) ? n : `${n}.`);
	const isFlat = (e: any) => typeof e === "string" || typeof e === "number";
</script>

{#each list as e}
	{#if isFlat(e)}
		<p><Rich text={String(e)} {mine} /></p>
	{:else if e.type === "list"}
		<ul class:plain={/hang|no-bullets/.test(e.style ?? "")}>
			{#each e.items as i}
				<li>
					{#if isFlat(i)}<Rich text={String(i)} {mine} />
					{:else if i.type === "item"}<span class="run">{run(i.name)}</span> {#if isFlat(i.entry)}<Rich text={String(i.entry)} {mine} />{:else}{#each [i.entry ?? i.entries].flat() as x, n}{#if isFlat(x)}{#if n}<br>{/if}<Rich text={String(x)} {mine} />{:else}<Self entries={x} depth={depth + 1} {mine} {refs} />{/if}{/each}{/if}
					{:else}<Self entries={i} depth={depth + 1} {mine} {refs} />{/if}
				</li>
			{/each}
		</ul>
	{:else if e.type === "table"}
		<div class="table">
			<table>
				{#if e.caption}<caption><Rich text={e.caption} /></caption>{/if}
				{#if e.colLabels}<thead><tr>{#each e.colLabels as c}<th><Rich text={String(c)} /></th>{/each}</tr></thead>{/if}
				<tbody>
					{#each e.rows as r}
						<tr>{#each Array.isArray(r) ? r : r.row as c}{@const v = cell(c)}<td>{#if isFlat(v)}<Rich text={String(v)} {mine} />{:else}<Self entries={v} depth={3} {mine} {refs} />{/if}</td>{/each}</tr>
					{/each}
				</tbody>
			</table>
			{#if e.footnotes}<Self entries={e.footnotes} depth={3} {mine} {refs} />{/if}
		</div>
	{:else if e.type === "inset" || e.type === "insetReadaloud"}
		<div class="inset">{#if e.name}<h4>{e.name}</h4>{/if}<Self entries={e.entries} depth={depth + 1} {mine} {refs} /></div>
	{:else if e.type === "options"}
		<Self entries={e.entries} {depth} {mine} {refs} />
	{:else if /^ref/.test(e.type ?? "")}
		{#if refs === "open"}{@const f = ref(e)}<div><h4>{f.name}</h4><Self entries={f.entries} depth={depth + 1} {mine} {refs} /></div>{/if}
	{:else if e.type === "statblock"}
		{@const uid = `${e.name}|${e.source ?? "mm"}`.toLowerCase()}
		<p>{#if game.db!.get(e.tag, uid)}<button class="link" onclick={() => game.read_(e.tag, uid)}>{e.name}</button>{:else}{e.name}{/if}</p>
	{:else if e.type === "item"}
		<p><span class="run">{run(e.name)}</span> {#if isFlat(e.entry)}<Rich text={String(e.entry)} {mine} />{/if}</p>
		{#if !isFlat(e.entry)}<Self entries={e.entry ?? e.entries} depth={depth + 1} {mine} {refs} />{/if}
	{:else if e.type === "image" || e.type === "gallery"}
		<!-- The book's own art isn't part of the download -->
	{:else if e.entries}
		<div>
			{#if e.name && depth < 2}<svelte:element this={depth ? "h4" : "h3"}>{e.name}</svelte:element><Self entries={e.entries} depth={depth + 1} {mine} {refs} />
			{:else if e.name && isFlat(e.entries[0])}<p><span class="run">{run(e.name)}</span> <Rich text={String(e.entries[0])} {mine} /></p><Self entries={e.entries.slice(1)} depth={depth + 1} {mine} {refs} />
			{:else}{#if e.name}<p class="run">{e.name}</p>{/if}<Self entries={e.entries} depth={depth + 1} {mine} {refs} />{/if}
		</div>
	{:else}
		{#each textBits([e]) as b}<p>{b.text}</p>{/each}
	{/if}
{/each}
