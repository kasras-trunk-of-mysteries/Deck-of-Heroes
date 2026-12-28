<script lang="ts">
	// Everything the book says about one thing: its facts, its introduction, and its full rules text.
	import {setContext, type Snippet} from "svelte";
	import {printed, type Ent, type Kind} from "../../../engine/index.ts";
	import {classUid, subclassUid} from "../lib/refs.ts";
	import {facts, masteryUid, noun, spellLine} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import ClassTable from "./ClassTable.svelte";
	import Entries from "./Entries.svelte";
	import Rich from "./Rich.svelte";
	import Term from "./Term.svelte";
	import Statblock from "./Statblock.svelte";
	import SubclassTable from "./SubclassTable.svelte";

	let {kind, uid, part, mine = false, small = false, bare = false, lead}: {/** Stands between the facts and the text. */ lead?: Snippet; kind: Kind; uid: string; /** Only this named block of the entry. */ part?: string; mine?: boolean; small?: boolean; /** Without its name and facts, which already stand beside it. */ bare?: boolean} = $props();
	const db = game.db!;
	setContext("reading", () => uid);
	/** Something homemade changes while it is written, though its key stays. Taken away again, its last words stay until the page is closed. */
	let last: Ent | undefined;
	const e = $derived.by(() => { const mine = uid.endsWith("|own") && game.hero, now = mine ? kind === "item" ? game.sheet?.gear.find(g => g.key === uid)?.ent ?? db.get(kind, uid) : db.get(kind, uid) : kind === "item" ? game.item(uid) : db.need(kind, uid); return (last = now ?? last ?? db.need(kind, uid)); });
	/** What the Dungeon Master says about a changed item stands apart from the book's own text. */
	const said = $derived<string[]>(e._said ?? []);
	const own = $derived(said.length ? e.entries.slice(said.length) : e.entries);
	/** Facts whose rule goes by another name. */
	const LABEL: Record<string, string> = {Range: "Spell Range", Mastery: "Weapon Mastery"};
	const fluff = $derived(db.fluff.get(`${kind}:${e._versionBase ? `${e._versionBase.name}|${e._versionBase.source}`.toLowerCase() : e._uid}`));
	const list = $derived(facts(db, e));
	/** The introduction usually sits inside a section that repeats the name. */
	const intro = $derived(e._lore ? e._lore : e._mine ? (kind === "class" || kind === "subclass" ? e.entries : []) : (fluff?.entries ?? []).flatMap((x: any) => (x?.type === "section" && x.name === e.name ? x.entries : [x])));

	const classParts = $derived(kind === "class" ? (e.classFeatures as any[]).map(r => db.need("classFeature", classUid(typeof r === "string" ? r : r.classFeature))) : []);
	/** Each level's opening entry points at the features gained there, which are printed in its place. */
	const subParts = $derived<Ent[]>(kind === "subclass" ? (e.subclassFeatures as string[]).map(r => db.need("subclassFeature", subclassUid(r))) : []);
	const block = $derived.by(() => {
		if (!part) return undefined;
		let got: any;
		const walk = (x: any): void => { if (got) return; if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === "object") { if (String(x.name).toLowerCase() === part.toLowerCase()) got = x; else Object.values(x).forEach(walk); } };
		walk(e.entries);
		return got;
	});
	/** A discipline's own parts: its focus and what each amount of psi does. */
	const psi = $derived(kind === "psionic" ? [...(e.entries ?? []), ...(e.focus ? [{type: "entries", name: "Psychic Focus", entries: [e.focus]}] : []), ...(e.modes ?? []).map((m: any) => ({type: "entries", name: `${m.name}${m.cost ? ` (${m.cost.min === m.cost.max ? m.cost.min : `${m.cost.min}–${m.cost.max}`} psi${m.concentration ? `; concentration, ${m.concentration.duration} ${m.concentration.unit}.` : ""})` : ""}`, entries: [...(m.entries ?? []), ...(m.submodes ?? []).map((s: any) => ({type: "entries", name: `${s.name}${s.cost ? ` (${s.cost.min} psi)` : ""}`, entries: s.entries}))]}))] : []);
	const masteries = $derived<Ent[]>(kind === "item" ? (e.mastery ?? []).map((m: any) => db.get("itemMastery", masteryUid(m))).filter(Boolean) : []);
</script>

<article class="entry" class:small>
	{#if !bare}<header>
		<h2>{part ?? printed(e)}</h2>
		{#if list[0]?.[0] === ""}<p class="kind">{list[0][1]}</p>{:else}<p class="kind">{e._line || noun(kind)}</p>{/if}
		{#if game.stage === "grimoire" && !list[0]?.[1].includes(db.bookName(e.source))}<p class="kind">{db.bookName(e.source)}{e.page > 0 ? `, page ${e.page}` : ""}</p>{/if}
		{#if e._mine && game.ownOf(e._mine)}<p class="kind">Made by you{#if !game.owning} <button class="words" onclick={() => game.openOwn(e._mine)}>Change it</button>{/if}</p>{/if}
		{#if e._made}<p class="kind">{e._called ? `${e.name}, changed by your DM` : "Changed by your DM"}</p>{/if}
	</header>
	{/if}{#if !bare && list.some(f => f[0])}<dl>{#each list.filter(f => f[0]) as [k, v]}<div><dt><Term word={LABEL[k] ?? k}>{k}</Term></dt><dd><Rich text={v} /></dd></div>{/each}</dl>{/if}
	{@render lead?.()}

	{#if part}
		<Entries entries={block?.entries ?? block?.entry ?? []} depth={1} {mine} />
	{:else if kind === "creature"}
		<Statblock {uid} {mine} />
		{#if e._lair}<Entries entries={e._lair} depth={0} />{/if}
		{#if intro.length}<hr><Entries entries={intro} depth={1} />{/if}
	{:else if e._page}
		<Entries entries={e._page} depth={1} />
		{#if intro.length}<hr><Entries entries={intro} depth={1} />{/if}
	{:else if kind === "psionic"}
		<Entries entries={psi} depth={1} {mine} />
	{:else if kind === "class"}
		<Entries entries={intro} depth={1} />
		{#if e.classTableGroups}<ClassTable ent={e} />{/if}
		{#each classParts as f}<h3>Level {f.level}: {f.name}</h3><Entries entries={f.entries} depth={1} {mine} />{/each}
		{#if e.startingEquipment}<h3>Starting equipment</h3><Entries entries={e.startingEquipment.entries ?? [{type: "list", items: e.startingEquipment.default ?? []}, ...(e.startingEquipment.goldAlternative ? [`Or ${e.startingEquipment.goldAlternative} GP to buy your own.`] : [])]} depth={1} />{/if}
	{:else if kind === "subclass"}
		<Entries entries={intro} depth={1} />
		{#if e.subclassTableGroups}<SubclassTable ent={e} />{/if}
		{#each subParts as f}<h3>Level {f.level}{f.name === e.name ? "" : `: ${f.name}`}</h3><Entries entries={f.entries} depth={1} {mine} />{/each}
	{:else if kind === "group"}
		{#if intro.length}<Entries entries={intro} depth={1} />{/if}
		{#if e.entries.length}{#if intro.length}<hr>{/if}<Entries entries={e.entries} depth={1} {mine} />{/if}
	{:else if kind === "species" || kind === "background"}
		<Entries entries={e.entries} depth={1} {mine} />
		{#if intro.length}<hr><Entries entries={intro} depth={1} />{/if}
	{:else}
		{#if e._spell}{@const s = db.need("spell", e._spell)}<p><span class="run">Written on it:</span> <Rich text={`{@spell ${s.name}|${s.source}}`} {mine} />, {spellLine(s).toLowerCase()}.</p>{/if}
		{#each said as x}<p class="said">{x}</p>{/each}
		{#if own?.length}<Entries entries={kind === "itemProperty" ? own.flatMap((x: any) => (x.name === printed(e) ? x.entries : [x])) : own} depth={1} {mine} />{/if}
		{#each masteries as m}<p><span class="run">{m.name}.</span> <Rich text={m.entries[0]} {mine} /></p>{/each}
		{#if e.entriesHigherLevel}<Entries entries={e.entriesHigherLevel} depth={2} {mine} />{/if}
		{#if intro.length && game.stage === "grimoire" && !e._lore}<hr><Entries entries={intro} depth={1} />{/if}
		{#if e.packContents}<p><span class="run">Holds</span> {e.packContents.map((c: any) => { const uid = typeof c === "string" ? c : c.item; return `${c.quantity ? `${c.quantity} ` : ""}${uid ? db.get("item", uid)?.name ?? uid.split("|")[0] : c.special}`; }).join(", ")}.</p>{/if}
	{/if}
</article>

<style>
	header { margin-bottom: 12px; }
	h2 { font: 700 34px/1.05 var(--title); color: var(--deep); }
	.kind { font: italic 16px/1.3 var(--text); color: var(--ink-soft); margin-top: 3px; }
	dl { margin: 0 0 14px; padding: 9px 0; border-block: 1px solid rgb(var(--line) / .5); display: grid; gap: 1px; font-size: 16px; line-height: 1.38; }
	dl div { display: flex; gap: .5em; }
	dt { font-weight: 700; white-space: nowrap; }
	dd { margin: 0; }
	hr { border: 0; border-top: 1px solid rgb(var(--line) / .5); margin: 20px 0 14px; }
	.said { font-style: italic; margin: 0 0 8px; }
	.small h2 { font-size: 28px; }
	.small { font-size: 16.5px; }
</style>
