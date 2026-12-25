<script lang="ts">
	// Shows an entry's full text, unshortened, whatever it is built from.
	import {classUid, optionUid, subclassUid} from "../lib/refs.ts";
	import {game} from "../lib/game.svelte.ts";
	import {ABILITY_NAME, spellBlock, textBits, type Ability} from "../../../engine/index.ts";
	import {branches, meant} from "../lib/rich.ts";
	import Rich from "./Rich.svelte";
	import Self from "./Entries.svelte";

	/** `refs`: what to do with features a text only points at. "open" prints them in place, "skip" leaves them to their own cards. */
	let {entries, depth = 0, mine = false, refs = "open"}: {entries: any; depth?: number; mine?: boolean; refs?: "open" | "skip"} = $props();
	const list = $derived([entries].flat().filter(e => e != null));
	const cell = (c: any): any => (c && typeof c === "object" && (c.type === "cell" || c.type === "cellHeader") ? c.entry ?? roll(c.roll) : c);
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
	/** A named line of a list, or one below it. */
	const ITEM = new Set(["item", "itemSub", "itemSpell"]);
	/** Spoken words stand between quotation marks. */
	const marked = (l: any[]): any[] => (l.every(x => typeof x === "string") ? l.map((x, i) => `${i ? "" : "“"}${x}${i === l.length - 1 ? "”" : ""}`) : l);
	const isFlat = (e: any) => typeof e === "string" || typeof e === "number";
</script>

{#each list as e}
	{#if isFlat(e)}
		<p><Rich text={String(e)} {mine} /></p>
	{:else if e.type === "list"}
		{#if e.name}<p class="run"><Rich text={run(e.name)} /></p>{/if}
		<ul class:plain={/hang|no-bullets/.test(e.style ?? "")}>
			{#each e.items as i}
				<li>
					{#if isFlat(i)}<Rich text={String(i)} {mine} />
					{:else if ITEM.has(i.type)}<span class="run"><Rich text={run(i.name)} /></span> {#if isFlat(i.entry)}<Rich text={String(i.entry)} {mine} />{:else}{#each [i.entry ?? i.entries].flat() as x, n}{#if isFlat(x)}{#if n}<br>{/if}<Rich text={String(x)} {mine} />{:else}<Self entries={x} depth={depth + 1} {mine} {refs} />{/if}{/each}{/if}
					{:else}<Self entries={i} depth={depth + 1} {mine} {refs} />{/if}
				</li>
			{/each}
		</ul>
	{:else if e.type === "table"}
		<div class="table">
			<table>
				{#if e.caption}<caption><Rich text={e.caption} /></caption>{:else if e.name}<caption><Rich text={e.name} /></caption>{/if}
				{#if e.colLabels}<thead><tr>{#each e.colLabels as c}<th><Rich text={String(c)} /></th>{/each}</tr></thead>
				{:else if e.colLabelRows}<thead>{#each e.colLabelRows as r}<tr>{#each r as c}<th colspan={c?.width}><Rich text={String(c?.entry ?? c)} /></th>{/each}</tr>{/each}</thead>{/if}
				<tbody>
					{#each e.rows as r}
						<tr>{#each Array.isArray(r) ? r : r.row as c}{@const v = cell(c)}<td colspan={c?.width} class:range={!!c?.roll || typeof v === "string" && /^\d+\s?[–-]\s?\d+$/.test(v)}>{#if isFlat(v)}<Rich text={String(v)} {mine} />{:else}<Self entries={v} depth={3} {mine} {refs} />{/if}</td>{/each}</tr>
					{/each}
				</tbody>
			</table>
			{#if e.footnotes}<Self entries={e.footnotes} depth={3} {mine} {refs} />{/if}
		</div>
	{:else if e.type === "inset" || e.type === "insetReadaloud"}
		<div class="inset" class:aloud={e.type === "insetReadaloud"}>{#if e.name}<h4><Rich text={e.name} /></h4>{/if}<Self entries={e.entries} depth={depth + 1} {mine} {refs} /></div>
	{:else if e.type === "options"}
		<Self entries={e.entries} {depth} {mine} {refs} />
	{:else if /^ref/.test(e.type ?? "")}
		{#if refs === "open"}{@const f = ref(e)}<div><h4>{f.name}</h4><Self entries={f.entries} depth={depth + 1} {mine} {refs} /></div>{/if}
	{:else if e.type === "statblock"}
		{@const to = meant(game.db!, e)}
		<p>{#if to}<button class="link" onclick={() => game.read_(to.kind, to.uid)}>{e.displayName ?? e.name}</button>{:else}{e.displayName ?? e.name}{#each branches(game.db!, e) as x, i}{i ? ", " : ": "}<button class="link" onclick={() => game.read_("species", x._uid)}>{x._subraceName}</button>{/each}{/if}</p>
	{:else if ITEM.has(e.type)}
		<p><span class="run">{run(e.name)}</span> {#if isFlat(e.entry)}<Rich text={String(e.entry)} {mine} />{/if}</p>
		{#if !isFlat(e.entry)}<Self entries={e.entry ?? e.entries} depth={depth + 1} {mine} {refs} />{/if}
	{:else if e.type === "image" || e.type === "gallery"}
		<!-- The book's own art isn't part of the download. Where it had a title, the reader learns what stands in the book -->
		{#each [e, ...(e.images ?? [])].filter(i => i.title) as i}<p class="art">In the book: {i.imageType?.startsWith("map") ? "a map, " : "a picture, "}<Rich text={i.title} /></p>{/each}
	{:else if e.type === "quote"}
		<blockquote><Self entries={e.skipMarks ? e.entries : marked(e.entries)} depth={3} {mine} {refs} />{#if e.by || e.from}<p class="by">{#each [e.by ?? []].flat() as x, i}{i ? ", " : "— "}<Rich text={x} />{/each}{#if e.from}{e.by?.length ? ", " : "— "}<i><Rich text={e.from} /></i>{/if}</p>{/if}</blockquote>
	{:else if e.type === "hr"}<hr>
	{:else if e.type === "tableGroup"}
		{#if e.name}<h4>{e.name}</h4>{/if}<Self entries={e.tables} {depth} {mine} {refs} />
	{:else if e.type === "flowchart"}
		{#each e.blocks as b}<div class="inset">{#if b.name}<h4><Rich text={b.name} /></h4>{/if}<Self entries={b.entries} depth={depth + 1} {mine} {refs} /></div>{/each}
	{:else if e.type === "inlineBlock" || e.type === "inline"}
		<div class="para">{#each e.entries as x}{#if isFlat(x)}<Rich text={String(x)} {mine} />{:else}<Self entries={x} depth={3} {mine} {refs} />{/if}{/each}</div>
	{:else if e.type === "wrapper"}
		<Self entries={e.wrappeds ?? e.wrapped} {depth} {mine} {refs} />
	{:else if e.type === "abilityDc" || e.type === "abilityAttackMod"}
		<p><b>{e.name} {e.type === "abilityDc" ? "save DC" : "attack modifier"}</b> = {e.type === "abilityDc" ? "8 + " : ""}your proficiency bonus + your {e.attributes.map((a: string) => ABILITY_NAME[a as Ability] ?? a).join(" or ")} modifier</p>
	{:else if e.type === "abilityGeneric"}
		<p>{#if e.name}<b>{e.name}</b> = {/if}<Rich text={e.entry ?? e.text} />{e.attributes ? ` + your ${e.attributes.map((a: string) => ABILITY_NAME[a as Ability] ?? a).join(" or ")} modifier` : ""}</p>
	{:else if e.type === "attack"}
		<p>{#if e.name}<span class="run">{run(e.name)}</span>{" "}{/if}<Rich text={`{@atk ${e.attackType.toLowerCase()}} ${e.attackEntries[0]} {@h}${e.hitEntries[0]}`} {mine} /></p>
		<Self entries={[...e.attackEntries.slice(1), ...e.hitEntries.slice(1)]} {depth} {mine} {refs} />
	{:else if e.type === "spellcasting"}
		<Self entries={spellBlock(e)} {depth} {mine} {refs} />
	{:else if e._line}
		<p class="fact"><b>{e.name}</b> <Rich text={e.entries[0]} /></p>
	{:else if e.entries}
		<div>
			{#if e.name && depth < 2}<svelte:element this={depth ? "h4" : "h3"}><Rich text={e.name} /></svelte:element><Self entries={e.entries} depth={depth + 1} {mine} {refs} />
			{:else if e.name && isFlat(e.entries[0])}<p><span class="run"><Rich text={run(e.name)} /></span> <Rich text={String(e.entries[0])} {mine} /></p><Self entries={e.entries.slice(1)} depth={depth + 1} {mine} {refs} />
			{:else}{#if e.name}<p class="run"><Rich text={e.name} /></p>{/if}<Self entries={e.entries} depth={depth + 1} {mine} {refs} />{/if}
		</div>
	{:else}
		{#each textBits([e]) as b}<p>{b.text}</p>{/each}
	{/if}
{/each}
