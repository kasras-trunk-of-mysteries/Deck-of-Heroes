<script lang="ts">
	// The finished hero as an open book. The left page holds the numbers, the right page turns by its ribbons.
	import {ABILITY_NAME, coins, extraName, freeWords, plain, signed, whence, type Feature} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {bridge} from "../lib/bridge.ts";
	import {faithOf, spellLine, spellsOnce} from "../lib/facts.ts";
	import {allowedLabel, labelOf} from "../lib/dm.ts";
	import {game} from "../lib/game.svelte.ts";
	import {portrait} from "../lib/portrait.ts";
	import Entries from "../text/Entries.svelte";
	import Mine from "../table/Mine.svelte";
	import Safe from "../table/Safe.svelte";
	import Tap from "../text/Tap.svelte";
	import Term from "../text/Term.svelte";
	import {kin} from "../lib/look.ts";
	import Campaign from "./Campaign.svelte";
	import Companions from "./Companions.svelte";
	import Fight from "./Fight.svelte";
	import Print from "./Print.svelte";
	import Stats from "./Stats.svelte";
	import Turn from "./Turn.svelte";
	const s = $derived(game.sheet!), hero = $derived(game.hero!);
	const who = $derived([kin(s), s.classes.map(c => `${c.name} ${c.level}${c.subclass ? ` (${c.subclass.name})` : ""}`).join(", ")].filter(Boolean).join(" "));
	type Page = "Combat" | "My turn" | "Features" | "Spells" | "Companions" | "Gear" | "Campaign" | "Story";
	const pages = $derived<Page[]>(["Combat", "My turn", "Features", ...(s.spells.length ? ["Spells" as Page] : []), ...(s.companions.length ? ["Companions" as Page] : []), "Gear", ...(s.sidekick ? [] : ["Campaign" as Page]), "Story"]);
	let page = $state<Page>("Combat");
	const ORDER = ["Class", "Subclass", "Species", "Background", "Feats", "Other"];
	const features = $derived(s.features.filter(f => !f.quiet).toSorted((a, b) => ORDER.indexOf(sort(a)) - ORDER.indexOf(sort(b))));
	/** What a group gives stands on the page of the campaign, and again on paper. */
	const top = $derived(features.filter(f => !f.parent && f.kind !== "group" && f.kind !== "facility"));
	const under = (f: Feature) => features.filter(x => x.parent === f.uid);
	const orphans = $derived(features.filter(f => f.parent && !top.some(t => t.uid === f.parent)));
	const from = $derived(ORDER.filter(g => [...top, ...orphans].some(f => sort(f) === g)));
	const value = (n: Feature["numbers"][number]) => `${n.plus ? signed(n.num.value) : n.num.value}${n.unit ?? ""}`;
	function sort (f: Feature): string {
		if (f.parent) { const p = s.features.find(x => x.uid === f.parent); if (p) return sort(p); }
		return f.kind === "classFeature" || f.kind === "optionalfeature" || f.kind === "psionic" ? "Class" : f.kind === "subclassFeature" ? "Subclass" : f.kind === "species" ? "Species" : f.kind === "background" ? "Background" : f.kind === "feat" ? "Feats" : "Other";
	}
	const changed = $derived(Object.entries(hero.dm?.num ?? {}));
	const made = $derived(s.gear.filter(g => g.made && g.ent));
	const allowed = $derived((hero.dm?.allow ?? []).filter(k => !k.startsWith("class>")));
	/** Nobody has to choose these, so they are only mentioned. */
	const maybe = $derived(s.choices.filter(c => c.optional && c.swap?.when !== "rest"));
	const rests = $derived(s.choices.filter(c => c.swap?.when === "rest" && c.picked.length));
	const spells = $derived(spellsOnce(s));
	const byLevel = $derived([...new Set(spells.map(p => p.ent.level as number))].sort((a, b) => a - b));
	const how = {cantrip: "", always: "always prepared", prepared: "prepared", ritual: "ritual only", innate: "", book: "in your spellbook"};
	const open = $derived([...s.features.filter(f => f.open?.length).map(f => ({name: f.name, uid: f.uid.split("#")[0], kind: f.kind, lines: f.open!})), ...[...Map.groupBy(s.unfinished, u => u.from.label)].map(([name, l]) => ({name, uid: l[0].from.uid ?? "", kind: l[0].from.kind, lines: l.map(x => x.text)}))]);
	let making = $state(false);
	async function pdf (): Promise<void> {
		making = true;
		try {
			const file = await bridge.pdf(hero.name || "Unnamed hero");
			if (file) game.say(`Saved as ${file.split(/[\\/]/).at(-1)}`, () => bridge.showFile(file), "Show it");
		} catch (e) { game.say(`The PDF couldn't be saved: ${(e as Error).message}`); }
		making = false;
	}
	const modeOf = {prepared: "Prepares", known: "Knows", book: "Prepares from the spellbook"};
	const lost = $derived(s.choices.flatMap(c => c.lost.map(l => ({title: c.title, id: c.id, why: l.why}))));
</script>

{#snippet feature(f: Feature)}
	<details>
		<summary><span>{f.name}</span>{#each f.numbers as n}<em>{n.label} {value(n)}</em>{/each}</summary>
		<div class="entry">
			{#if f.numbers.length}<p class="nums">{#each f.numbers as n, i}{i ? ", " : ""}{n.label} <Tap num={n.num} title="{f.name}: {n.label}" plus={n.plus} text={value(n)} />{n.note ? ` ${n.note}` : ""}{/each}</p>{/if}
			<Entries entries={f.entries} depth={1} mine refs="skip" />
		</div>
	</details>
	{#each keyed(under(f), u => u.uid) as {one: u, nth} (nth)}<div class="under">{@render feature(u)}</div>{/each}
{/snippet}

<div class="screen noprint">
	<div class="top">
		<button class="words" onclick={() => game.toTable()}>Back to the table</button>
		<nav>{#each pages as p}<button class:on={p === page} aria-current={p === page ? "page" : undefined} onclick={() => (page = p)}>{p}</button>{/each}</nav>
		<div class="end"><button class="words" disabled={making} onclick={() => void pdf()}>{making ? "Writing…" : "Save as PDF"}</button><button class="words" onclick={() => void bridge.print()}>Print</button></div>
	</div>
	<div class="book">
		<div class="leaf paper">
			<div class="scroll in">
				<header><img src={portrait(hero)} alt=""><div><h1>{hero.name || "Unnamed hero"}</h1><p>{who}</p>{#if s.background}<p>{s.background.name}</p>{/if}</div></header>
				<Stats />
			</div>
		</div>
		<div class="leaf paper right">
			<div class="scroll in">
				{#key page}<Safe as="part">{#if page === "Combat"}
					{#each lost as l}<p class="warn">{l.title}: {l.why} <button class="link" onclick={() => game.edit(l.id)}>Choose again</button></p>{/each}
					{#if game.todo.length}<p class="warn">Still open: {#each game.todo as t, i}{i ? ", " : ""}<button class="link" onclick={() => game.edit(t.id)}>{t.title}</button>{/each}.</p>{/if}
					{#each s.warnings as w}<p class="warn">{w.text}</p>{/each}
					<Fight />
					{#if open.length}<details class="open"><summary>Rules to keep in mind <small>{open.reduce((n, o) => n + o.lines.length, 0)} the numbers above don't include</small></summary>
						{#each open as o}<p class="line"><strong>{#if o.kind && o.uid && game.db!.get(o.kind, o.uid)}<button class="link" onclick={() => game.read_(o.kind!, o.uid)}>{o.name}</button>{:else}{o.name}{/if}.</strong> {o.lines.join(" ")}</p>{/each}
					</details>{/if}
				{:else if page === "My turn"}<Turn />
				{:else if page === "Features"}
					{#each from as g}<h2>{g}</h2>{#each keyed([...top, ...orphans].filter(f => sort(f) === g), f => f.uid + (f.parent ?? "")) as {one: f, nth} (nth)}{@render feature(f)}{/each}{/each}
					{#if changed.length || allowed.length || made.length}<h2>Changed by your DM</h2>
						{#each keyed(made, g => g.id) as {one: g, nth} (nth)}<p class="line"><button class="link" onclick={() => game.read_("item", g.key)}>{g.name}</button>{g.name === g.ent!.name ? "" : ` (${g.ent!.name})`}. <button class="link" onclick={() => (game.making = g.id.replace("*", ""))}>Change it</button></p>{/each}
						{#each changed as [id, by]}<p class="line">{labelOf(s, id)}: {signed(by)}. <button class="link" onclick={() => game.tune(id, 0)}>Back to the rules</button></p>{/each}
						{#each allowed as key}<p class="line">{allowedLabel(s, key)}: allowed. <button class="link" onclick={() => { const at = key.lastIndexOf(">"); game.allow(key.slice(0, at), key.slice(at + 1)); }}>Back to the rules</button></p>{/each}{/if}
					{#if hero.extras?.length}<h2>Given by your DM</h2>{#each hero.extras as key}<p class="line">{extraName(game.db!, key)}. <button class="link" onclick={() => game.give(key)}>Take back</button></p>{/each}{/if}
					{#if rests.length}<h2>After a <Term word="Long Rest">Long Rest</Term></h2>{#each rests as c}<p class="line">You may change your {c.title}: {c.picked.map(p => c.options.find(o => o.id === p)?.label).join(", ")}. <button class="link" onclick={() => game.takeRest(c)}>Change</button></p>{/each}{/if}
					{#if maybe.length}<h2>If you like</h2><p class="line">You don't have to choose anything here: {#each maybe as c, i}{i ? ", " : ""}<button class="link" onclick={() => game.edit(c.id)}>{c.title}</button>{/each}.</p>{/if}
					<p class="line more">Look ahead: {#each s.classes as c, i}{i ? ", " : ""}<button class="link" onclick={() => (game.ahead = {cls: c.uid, sub: c.subclass?.uid, now: c.level})}>{c.name}, levels 1 to 20</button>{/each}</p>
					<p class="line"><button class="link" onclick={() => (game.gifts = true)}>Add something your DM gave you</button></p>
					<p class="line"><button class="link" onclick={() => (game.drawer = true)}>Change the rules your table plays with</button> or <button class="link" onclick={() => (game.placing = true)}>choose another theme</button></p>
					<h2>Made by you</h2><Mine />
				{:else if page === "Spells"}
					{#each keyed(s.casters, c => c.id) as {one: c, nth} (nth)}
						<h2>{c.name}</h2>
						<p class="line"><Term word="Spell save DC">Spell save DC</Term> <Tap num={c.dc} title="Spell save DC" />, <Term word="Spell attack">spell attack</Term> <Tap num={c.attack} title="Spell attack" plus />.{#if s.points && !c.pact}{" "}<Tap num={s.points.max} title="Spell points" text="{s.points.max.value} spell points" />: {s.points.cost.slice(0, s.points.top).map((n, i) => `${n} for level ${i + 1}`).join(", ")}.{" "}{:else if c.slots.some(Boolean)}{" "}<Term word="Spell Slot">{c.pact ? "Pact Magic slots" : "Slots"}</Term>: {#each s.slotNums.filter(x => x.pact === !!c.pact) as x, i}{i ? ", " : ""}<Tap num={x.num} title="Level {x.level} spell slots" text="{x.num.value} of level {x.level}" />{/each}{!c.pact && s.casters.filter(x => !x.pact && x.slots.some(Boolean)).length > 1 ? ", shared by your classes" : ""}.{/if}{#if c.prepared}{" "}{modeOf[c.mode]} {c.prepared} {c.prepared === 1 ? "spell" : "spells"}.{/if}</p>
					{/each}
					{#each keyed(s.casting, c => c.ability) as {one: c, nth} (nth)}
						<p class="line">{c.from.join(", ")}: cast with {ABILITY_NAME[c.ability]}. Spell save DC <Tap num={c.dc} title="Spell save DC" />, spell attack <Tap num={c.attack} title="Spell attack" plus />.</p>
					{/each}
					{#each byLevel as l}
						<h2>{l ? `Level ${l}` : "Cantrips"}</h2>
						{#each keyed(spells.filter(p => p.ent.level === l), p => p.uid + p.from.label) as {one: p, nth} (nth)}
							<button class="spell" onclick={() => game.read_("spell", p.uid)}><span>{p.ent.name}</span><em>{[how[p.how], ...freeWords(p), p.dc ? `save DC ${p.dc}` : ""].filter(Boolean).join("; ")}</em><small>{spellLine(p.ent)}</small><small class="whence">{whence(p)}</small></button>
						{/each}
					{/each}
				{:else if page === "Companions"}<Companions />
				{:else if page === "Campaign"}<Campaign />
				{:else if page === "Gear"}
					<h2>Pack</h2>
					{#each keyed(s.gear, g => g.id) as {one: g, nth} (nth)}<p class="line">{#if g.ent}<button class={["link", g.made && "dmade"]} title={g.made ? "Changed by your DM" : undefined} onclick={() => game.read_("item", g.key)}>{g.name}</button>{:else}{g.name}{/if}{g.qty > 1 ? ` × ${g.qty}` : ""}{#if s.attunement.items.some(a => a.uid === g.key)}{@const a = s.attunement.items.find(x => x.uid === g.key)!}<button class="link tune" disabled={!!a.blocked && !a.on} onclick={() => game.attune(g.key)}>{a.on ? "attuned" : a.blocked ?? "attune"}</button>{/if}{#if g.contents}<small>{g.contents.map(c => `${c.qty > 1 ? `${c.qty} ` : ""}${c.name}`).join(", ")}</small>{/if}</p>{/each}
					<p class="line hint">Tap something to read about it, or to change it if your DM says so. <button class="link" onclick={() => game.edit("shop")}>Add or drop gear</button> or <button class="link" onclick={() => (game.supplying = true)}>open the deck of potions and scrolls</button>.</p>
					<p class="line"><strong>Purse.</strong> {coins(s.coins)}</p>
					<p class="line"><strong><Term word="Carrying Capacity">Weight</Term>.</strong> {Math.round(s.weight * 100) / 100} lb. of <Tap num={s.carry} title="Carrying capacity" /> lb.</p>
					{#if s.attunement.items.length}<p class="line"><strong><Term word="Attunement">Attuned</Term>.</strong> {s.attunement.items.filter(a => a.on).length} of {s.attunement.max.value}</p>{/if}
					<h2>Training</h2>
					{#each [["Armor", s.armor], ["Weapons", s.weapons], ["Tools", s.tools], ["Languages", s.languages]] as const as [k, l]}{#if l.length}<p class="line"><strong>{k}.</strong> {l.map(x => x.name).join(", ")}</p>{/if}{/each}
					<p class="line hint">Did your DM hand you something? <button class="link" onclick={() => (game.gifts = "magic")}>Add gear</button> or <button class="link" onclick={() => (game.gifts = "weapon")}>a proficiency</button>.</p>
				{:else}
					<h2>{hero.name || "Unnamed hero"}</h2>
					{#each [["Alignment", hero.details.alignment], ["Faith", faithOf(game.db!, hero)], ["Creature type", s.creatureType], ["Size", s.size], ["Looks", hero.details.looks], ["Story", hero.details.story], ["Trinket", hero.details.trinket && plain(hero.details.trinket)]] as [k, v]}{#if v}<p class="line pre"><strong><Term word={k!}>{k}</Term>.</strong> {v}</p>{/if}{/each}
					<label class="line"><strong>Notes</strong><textarea rows="8" value={hero.details.notes ?? ""} onchange={e => game.change(c => { c.details.notes = e.currentTarget.value; })}></textarea></label>
					<p class="line more"><button class="link" onclick={() => (game.history = hero)}>Go back to an earlier version</button></p>
				{/if}</Safe>{/key}
			</div>
		</div>
	</div>
	<div class="foot">
		<button class="words end" onclick={() => (game.changing = true)}>Change a choice</button>
		{#if s.level < 20}<button class="plate" onclick={() => game.levelUp()}>{s.level ? `Level up to ${s.level + 1}` : "Choose a class"}</button>{:else}<span class="peak">The height of power</span>{/if}
		<div class="start"><button class="words" onclick={() => void game.startPlay()}>Start playing</button><button class="words" disabled={!game.past.length} onclick={() => game.undo()}>Undo</button></div>
	</div>
</div>
<svelte:boundary onerror={e => game.broke(e)}><Print {who} {features} />{#snippet failed(error)}<div class="unprinted"><h1>{hero.name || "Unnamed hero"}</h1><p>This sheet couldn't be written: {(error as Error)?.message}</p></div>{/snippet}</svelte:boundary>

<style>
	.unprinted { display: none; }
	@media print { .unprinted { display: block; } }
	.open { margin-top: 14px; }
	.open summary { font: 700 19px/1.3 var(--title); color: var(--deep); cursor: pointer; }
	.open summary small { font: italic 400 14.5px/1.2 var(--text, inherit); color: var(--ink-soft); margin-left: 8px; }
	.tune { margin-left: 9px; font-style: italic; }
	.screen { height: 100%; display: flex; flex-direction: column; padding: 16px 36px 20px; }
	.top, .foot { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 24px; }
	.top > :first-child { justify-self: start; }
	.top .end { justify-self: end; display: flex; gap: 22px; }
	nav { display: flex; gap: 32px; }
	nav button { font: 500 19px/1.2 var(--caps); color: var(--chalk-soft); padding: 4px 2px 6px; border-bottom: 2px solid transparent; }
	nav button:hover, nav .on { color: var(--brass-light); }
	nav .on { border-color: var(--brass); }
	.book { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; max-width: 1180px; margin: 14px auto 0; filter: drop-shadow(0 22px 28px rgb(var(--shade) / .6)); }
	.leaf { min-height: 0; display: flex; padding: 22px 0 16px; border-radius: 5px 0 0 5px; box-shadow: inset -28px 0 32px -18px rgb(var(--fold) / .5), inset 0 0 40px rgb(var(--edge) / .25); }
	.right { border-radius: 0 5px 5px 0; box-shadow: inset 28px 0 32px -18px rgb(var(--fold) / .5), inset 0 0 40px rgb(var(--edge) / .25); }
	.in { flex: 1; min-height: 0; padding: 4px 32px 10px; }
	header { display: flex; gap: 16px; align-items: center; margin-bottom: 14px; }
	header img { width: 78px; height: 90px; object-fit: cover; object-position: 50% 20%; border-radius: 6px; box-shadow: 0 3px 8px rgb(var(--fold) / .6); }
	header p { line-height: 1.25; }
	h1 { font: 700 33px/1 var(--title); color: var(--deep); margin-bottom: 3px; overflow-wrap: anywhere; }
	h2 { font: 700 23px/1.15 var(--title); color: var(--deep); margin: 16px 0 3px; }
	h2:first-child { margin-top: 0; }
	details { border-bottom: 1px solid rgb(var(--line) / .28); }
	summary { display: flex; align-items: baseline; gap: 12px; list-style: none; cursor: pointer; padding: 5px 0 6px; }
	summary span { flex: 1; font-weight: 500; font-size: 18px; }
	summary:hover span, details[open] summary span { color: var(--deep); }
	em { font-size: 15px; color: var(--ink-soft); white-space: nowrap; }
	details .entry { padding: 2px 0 12px 14px; font-size: 16px; }
	.under { padding-left: 18px; }
	.nums { font-weight: 700; margin-bottom: 6px; }
	.spell { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 16px; width: 100%; padding: 4px 0 5px; border-bottom: 1px solid rgb(var(--line) / .28); color: var(--ink); align-items: baseline; }
	.spell span { font-weight: 500; font-size: 18px; }
	.spell:hover span { color: var(--deep); }
	.spell em, .whence { text-align: right; }
	small { display: block; font-size: 14px; font-style: italic; color: var(--ink-soft); }
	.line { display: block; font-size: 16.5px; line-height: 1.38; margin-top: 6px; }
	.hint { font-style: italic; color: var(--ink-soft); margin-bottom: 10px; }
	.pre { white-space: pre-line; }
	.more { margin-top: 20px; font-style: italic; color: var(--ink-soft); }
	textarea { width: 100%; margin-top: 4px; resize: none; background: rgb(var(--field) / .35); border: 0; border-bottom: 1.5px solid var(--ink-faint); padding: 6px 8px; color: var(--ink); }
	.warn { font-style: italic; color: var(--deep); margin-bottom: 8px; line-height: 1.3; }
	.foot { padding: 16px 0 2px; }
	.foot .end { justify-self: end; }
	.start { justify-self: start; display: flex; gap: 26px; }
	.peak { font: 700 22px/1 var(--title); color: var(--brass-light); padding: 14px; }
</style>
