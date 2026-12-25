<script lang="ts">
	// What a Dungeon Master hands out beyond the rules: blessings, charms, an extra feat, a skill, a spell.
	import {fade} from "svelte/transition";
	import {EXTRA_KINDS, extraOptions, type Option} from "../../../engine/index.ts";
	import {spellLine} from "../lib/facts.ts";
	import {game} from "../lib/game.svelte.ts";
	import {about} from "../lib/look.ts";
	import {isIt, type Start} from "../lib/forms.ts";
	import {search} from "../lib/search.ts";
	import Reading from "../text/Reading.svelte";
	const db = game.db!, hero = $derived(game.hero!);
	const all = $derived(EXTRA_KINDS.map(([kind, title]) => ({kind, title, list: extraOptions(db, hero, kind)})));
	const has = $derived(new Set(hero.extras ?? []));
	let find = $state(""), open = $state(""), shown = $state<Option | null>(null);
	const total = $derived(all.reduce((n, g) => n + g.list.length, 0));
	const found = $derived.by(() => {
		if (!find.trim()) return null;
		const f = search(find, all.flatMap(g => g.list), o => o.label, o => about(db, o.kind, o.uid));
		const kindOf = (o: Option) => o.id.slice(0, o.id.indexOf(":"));
		return {guess: f.guess, groups: all.map(g => ({...g, list: f.hits.filter(o => kindOf(o) === g.kind)})).filter(g => g.list.length), also: f.also.slice(0, 60)};
	});
	/** Which form makes one more of each kind. */
	const OWN: Record<string, Start> = {reward: {kind: "reward"}, feat: {kind: "feat"}, optionalfeature: {kind: "optionalfeature"}, spell: {kind: "spell"}, skill: {kind: "skill"}, tool: {kind: "item", f: {what: "T"}}, language: {kind: "language"}, weapon: {kind: "item", f: {what: "M", martial: true}}};
	const own = (kind: string, name = "") => game.makeOwn({...OWN[kind], name}, tag => { const o = all.find(g => g.kind === kind)?.list.find(x => isIt(tag)({id: x.id.slice(x.id.indexOf(":") + 1), uid: x.uid}) || x.label === game.ownOf(tag)?.name.trim()); find = ""; open = kind; if (o) { shown = o; if (!has.has(o.id)) game.give(o.id); } });
	const close = () => (game.gifts = false);
	const note = (o: Option): string => (o.kind === "spell" ? spellLine(db.need("spell", o.uid!)) : o.book ?? "");
</script>

<svelte:window onkeydown={e => { if (e.key === "Escape" && !game.covered && !game.owning) close(); }} />

{#snippet row(o: Option)}
	<button class={["row", has.has(o.id) && "on", shown?.id === o.id && "see"]} aria-pressed={has.has(o.id)} onmouseenter={() => (shown = o)} onfocus={() => (shown = o)} onclick={() => { shown = o; game.give(o.id); }}><span class="mark" aria-hidden="true"></span><span class="name">{o.label}</span><span class="note">{note(o)}</span></button>
{/snippet}

<div class="over" in:fade={{duration: game.still ? 0 : 160}}>
	<div class="book" role="dialog" aria-label="Given by your DM">
		<div class="leaf paper">
			<h2>What did your DM give you?</h2>
			<!-- svelte-ignore a11y_autofocus -->
			<input class="find" type="text" placeholder="Search {total} gifts" bind:value={find} aria-label="Search everything" autofocus>
			<div class="scroll list">
				{#if found}
					{#if found.guess}<p class="soft">Nothing is called that. These come closest. <button class="link" onclick={() => own("reward", find)}>Make “{find}” yourself</button></p>{/if}
					{#each found.groups as g (g.kind)}<h3>{g.title}</h3>{#each g.list as o (o.id)}{@render row(o)}{/each}{/each}
					{#if found.also.length}<h3>Mentioned in their text</h3>{#each found.also as o (o.id)}{@render row(o)}{/each}{/if}
				{:else}
					{#if has.size}<h3>Already yours</h3>{#each all.flatMap(g => g.list).filter(o => has.has(o.id)) as o (o.id)}{@render row(o)}{/each}<hr>{/if}
					{#each all as g (g.kind)}
						<button class="kind" aria-expanded={open === g.kind} onclick={() => (open = open === g.kind ? "" : g.kind)}><span>{g.title}</span><small>{g.list.length}</small></button>
						{#if open === g.kind}{#if OWN[g.kind]}<button class="words" onclick={() => own(g.kind)}>Make your own</button>{/if}{#each g.list as o (o.id)}{@render row(o)}{/each}{/if}
					{/each}
					<p class="soft">Magic items and money are given on the Gear page.</p>
				{/if}
			</div>
		</div>
		<div class="leaf paper right"><div class="scroll text">{#if shown?.kind && shown.uid && db.get(shown.kind, shown.uid)}<Reading kind={shown.kind} uid={shown.uid} small mine />{:else}<p class="soft">Point at a name to read about it. Click to give it to your hero, click again to take it back.</p>{/if}</div></div>
	</div>
	<button class="plate" onclick={close}>Done</button>
</div>

<style>
	.over { position: fixed; inset: 0; z-index: 80; display: flex; flex-direction: column; align-items: center; gap: 16px; background: rgb(8 4 2 / .92); padding: 30px 36px 22px; }
	.book { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(300px, 5fr) 6fr; max-width: 1020px; width: 100%; }
	.leaf { min-height: 0; display: flex; flex-direction: column; padding: 20px 0 12px; border-radius: 5px 0 0 5px; }
	.right { border-radius: 0 5px 5px 0; }
	.scroll { flex: 1; min-height: 0; }
	.list { padding: 0 18px 8px 20px; }
	.text { padding: 6px 30px 18px 34px; }
	h2 { font: 700 27px/1.1 var(--title); color: var(--deep); margin: 0 26px; }
	h3 { font: 700 19px/1.2 var(--title); color: var(--deep); margin: 12px 0 3px; }
	.find { margin: 8px 26px 10px; padding: 5px 2px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-soft); font-style: italic; color: var(--ink); }
	.find:focus { outline: none; border-color: var(--deep); }
	.kind { display: flex; justify-content: space-between; align-items: baseline; width: 100%; padding: 6px 4px; font: 700 20px/1.2 var(--title); color: var(--ink); border-bottom: 1px solid rgb(122 90 34 / .28); }
	.kind:hover, .kind[aria-expanded="true"] { color: var(--deep); }
	small { font: italic 14.5px/1 var(--text); color: var(--ink-soft); }
	.row { display: grid; grid-template-columns: 18px 1fr auto; align-items: baseline; gap: 9px; width: 100%; padding: 4px 6px 5px; border-radius: 4px; color: var(--ink); }
	.see { background: rgb(122 90 34 / .15); }
	.name { font-weight: 500; font-size: 17px; line-height: 1.25; }
	.note { font-size: 14px; font-style: italic; color: var(--ink-soft); text-align: right; line-height: 1.2; max-width: 170px; }
	.mark { align-self: center; width: 15px; height: 15px; border-radius: 50%; border: 1.5px solid var(--ink-faint); }
	.on .mark { border-color: var(--deep-dark); background: var(--deep); }
	.on .name { font-weight: 700; }
	.soft { font-style: italic; color: var(--ink-soft); padding: 10px 4px; }
	hr { border: 0; border-top: 1px solid rgb(122 90 34 / .5); margin: 10px 0 4px; }
</style>
