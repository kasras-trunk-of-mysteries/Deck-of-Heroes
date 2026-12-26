<script lang="ts">
	// Name, portrait and the parts of a hero no rule decides. Only the name is needed.
	import {extraName, plain, trinketsFor, type Trinkets} from "../../../engine/index.ts";
	import {artOf, pictures} from "../cards/deck.ts";
	import {keyed} from "../lib/keyed.ts";
	import {rollDice} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import {portrait} from "../lib/portrait.ts";
	import {search} from "../lib/search.ts";
	import Foot from "./Foot.svelte";
	import Heading from "./Heading.svelte";
	const hero = $derived(game.hero!), d = $derived(hero.details);
	const face = $derived(portrait(hero));
	const all = pictures.filter(p => !p.startsWith("table/"));
	let stamped = $state(false);
	let choosing = $state(false);
	/** Newest books first, so a god told of twice shows up in the fuller, newer words. */
	const gods = $derived((void hero, game.db!.all("deity")).toReversed().filter((g, i, l) => l.findIndex(x => x.name === g.name && x.pantheon === g.pantheon) === i));
	let find = $state("");
	const god = $derived((void hero, d.faith) ? game.db!.get("deity", d.faith!) : undefined);
	const near = $derived.by(() => { if (!find) return []; const f = search(find, gods, g => g.name, g => [g.title, g.pantheon, ...(g.domains ?? []), ...(g.altNames ?? [])].join(" ")); return [...f.hits, ...f.also].slice(0, 8); });
	const set = (k: "alignment" | "faith" | "looks" | "story" | "trinket" | "portrait", v: string) => game.change(c => { if (v) c.details[k] = v; else delete c.details[k]; });
	/** The table of the hero's own background or world comes first, everybody's stands beside it. */
	const tables = $derived(trinketsFor(game.db!, hero));
	let table = $state(0), picking = $state(false);
	const now = $derived(tables[Math.min(table, tables.length - 1)]);
	const roll = (t: Trinkets) => { const n = rollDice(t.die), row = t.rows.find(r => r.on[0] <= n && n <= r.on[1]); if (row) set("trinket", row.text); };
	const alignment = $derived(game.book!.alignments.find(a => a.name === d.alignment));
	const left = $derived(game.todo);
	function seal (): void {
		stamped = true;
		// Whoever leaves before the wax has set leaves an unsealed hero, and never seals the next one
		const {id} = hero;
		setTimeout(() => { if (game.hero?.id === id && game.stage === "build") game.stamp(); }, game.still ? 0 : 620);
	}
</script>

<Heading title="Who is this hero?" ask={left.length ? "Seal the sheet whenever you like. What is still open can wait." : "Everything is chosen. Give your hero a name and seal the sheet."} />
<div class="page">
	<button class="face" onclick={() => (choosing = !choosing)} aria-label="Choose a portrait"><img src={face} alt=""><span>{choosing ? "Done" : "Choose a portrait"}</span></button>
	<div class="paper leaf scroll">
		{#if choosing}
			<div class="wall">{#each all as p}<button class:on={artOf(p) === face} aria-label={p.split("/")[1]} onclick={() => { set("portrait", p); choosing = false; }}><img src={artOf(p)} alt="" loading="lazy"></button>{/each}</div>
		{:else}
			<!-- svelte-ignore a11y_autofocus -->
			<input class="name" type="text" placeholder="Name" maxlength="60" autofocus={!hero.name} value={hero.name} onchange={e => game.change(c => { c.name = e.currentTarget.value.trim(); })} oninput={e => { if (!hero.name && e.currentTarget.value.trim()) game.change(c => { c.name = e.currentTarget.value; }); }} aria-label="Name">
			{#if left.length}<p class="line wait"><strong>Still open:</strong> {#each left as l, i}{i ? ", " : ""}<button class="link" onclick={() => game.go(l.id)}>{l.title}</button>{/each}.</p>{/if}
			<p class="line gift">{#if hero.extras?.length}From your DM: {hero.extras.map(k => extraName(game.db!, k)).join(", ")}. {/if}<button class="link" onclick={() => (game.gifts = true)}>{hero.extras?.length ? "Change" : "Did your DM give you something extra?"}</button></p>
			<p class="line gift">{#if game.sheet!.groups.length}Belongs to: {game.sheet!.groups.map(g => g.name).join(", ")}. {/if}<button class="link" onclick={() => (game.joining = true)}>{game.sheet!.groups.length ? "Change" : "Does your hero belong to a faction, guild or patron?"}</button></p>
			<div class="line"><h3>Alignment</h3>
				<div class="nine">{#each game.book!.alignments as a}<button class:on={a.name === d.alignment} onclick={() => set("alignment", a.name === d.alignment ? "" : a.name)}>{a.name}</button>{/each}</div>
				{#if alignment}<p class="say">{alignment.text}</p>{/if}
			</div>
			<div class="line"><h3>Faith</h3>
				{#if god}<p><button class="link" onclick={() => game.read_("deity", god._uid)}>{god.name}</button>{god.title ? `, ${plain(god.title)}` : ""}. <button class="words" onclick={() => set("faith", "")}>Take back</button></p>
				{:else}<input class="god" type="text" placeholder="A god your hero follows, if any: a name, or a word such as sea or death" aria-label="Search the gods" bind:value={find}>
					{#each keyed(near, g => g._uid) as {one: g, nth} (nth)}<button class="pick" onclick={() => { set("faith", g._uid); find = ""; }}>{g.name}<small>{[g.title && plain(g.title), g.pantheon].filter(Boolean).join(", ")}</small></button>{/each}
					<button class="words" onclick={() => game.makeOwn({kind: "deity", name: find.trim()}, tag => { find = ""; set("faith", `${tag}|own`); })}>{find.trim() ? `Make “${find.trim()}” yourself` : "Make a god of your own"}</button>{/if}
			</div>
			<div class="line trinket"><h3>A trinket</h3>
				<p>{d.trinket ?? "Roll once for a small thing touched by mystery."} <button class="words" onclick={() => roll(now)}>{d.trinket ? "Roll again" : "Roll"}</button> <button class="words" onclick={() => (picking = !picking)}>{picking ? "Close the table" : "Pick one"}</button></p>
				{#if tables.length > 1}<p class="tables">{#each keyed(tables, t => t.name) as {one: t, nth}, i (nth)}<button class:on={t === now} aria-pressed={t === now} onclick={() => (table = i)}>{t.name}</button>{/each}</p>{/if}
				{#if picking}{#each keyed(now.rows, r => r.on[0]) as {one: r, nth} (nth)}<button class="pick" onclick={() => { set("trinket", r.text); picking = false; }}>{r.text}</button>{/each}{/if}
			</div>
			<label class="line"><h3>Looks</h3><textarea rows="2" value={d.looks ?? ""} onchange={e => set("looks", e.currentTarget.value.trim())}></textarea></label>
			<label class="line"><h3>Story</h3><textarea rows="4" value={d.story ?? ""} onchange={e => set("story", e.currentTarget.value.trim())}></textarea></label>
		{/if}
	</div>
	{#if stamped}<svg class="stamp" viewBox="0 0 100 100" aria-hidden="true"><path class="wax" d="M50 3c9-2 14 4 22 6s16 6 19 14-1 13 2 21 5 15-1 22-6 13-13 19-15 4-22 8-15 6-23 1-15-3-21-10-4-14-8-21-4-16 1-23 3-15 10-21 14-4 20-9 7-6 14-7z" /><path class="cut" d="M50 22 74 36v28L50 78 26 64V36zM50 22 37 57h26zM26 36l11 21 13 21 13-21 11-21" /></svg>{/if}
</div>
<Foot label="Seal the hero" ready={!stamped} open={false} onact={seal} />

<style>
	.page { position: relative; flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(200px, 300px) minmax(0, 620px); justify-content: center; align-items: stretch; gap: 26px; }
	.face { position: relative; align-self: center; border-radius: 12px; overflow: hidden; border: 1.5px solid var(--rim); box-shadow: var(--shadow); background: var(--card); padding: 7px; }
	.face img { display: block; width: 100%; aspect-ratio: 4 / 5; object-fit: cover; border-radius: 7px; }
	.face span { display: block; text-align: center; padding: 8px 0 3px; font-style: italic; color: var(--gilt-dim); }
	.face:hover span { color: var(--gilt); }
	.leaf { border-radius: 5px; padding: 24px 34px; box-shadow: var(--shadow), inset 0 0 50px rgb(var(--edge) / .3); }
	.name { width: 100%; background: none; border: 0; border-bottom: 2px solid var(--ink-soft); font: 700 38px/1.2 var(--title); color: var(--deep); padding: 0 2px 3px; }
	.name::placeholder { color: var(--ink-faint); }
	.name:focus, textarea:focus { outline: none; border-color: var(--deep); }
	.line { display: block; margin-top: 18px; }
	h3 { font: 700 21px/1.2 var(--title); color: var(--deep); }
	.gift { font-style: italic; color: var(--ink-soft); }
	.nine { display: grid; grid-template-columns: repeat(3, auto); gap: 2px 18px; margin-top: 3px; justify-content: start; }
	.nine button { color: var(--ink-soft); border-bottom: 1.5px solid transparent; justify-self: start; }
	.nine button:hover { color: var(--deep); }
	.nine .on { color: var(--deep); font-weight: 700; border-color: var(--deep); }
	.tables { display: flex; flex-wrap: wrap; gap: 2px 18px; margin-top: 3px; }
	.tables button { color: var(--ink-soft); font-style: italic; border-bottom: 1.5px solid transparent; }
	.tables button:hover { color: var(--deep); }
	.tables .on { color: var(--deep); font-weight: 700; border-color: var(--deep); }
	.god { width: 100%; padding: 4px 2px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); font-style: italic; color: var(--ink); }
	.god::placeholder { color: var(--ink-faint); }
	.god:focus { outline: none; border-color: var(--deep); }
	.pick { display: block; width: 100%; text-align: left; padding: 3px 2px; }
	.pick:hover { color: var(--deep); }
	.pick small { margin-left: 10px; font-style: italic; color: var(--ink-soft); }
	.say { font-size: 16px; font-style: italic; margin-top: 7px; }
	textarea { width: 100%; resize: none; background: rgb(var(--field) / .35); border: 0; border-bottom: 1.5px solid var(--ink-faint); padding: 4px 6px; color: var(--ink); }
	.wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 12px; }
	.wall button { border-radius: 7px; overflow: hidden; box-shadow: 0 4px 8px rgb(var(--fold) / .5); }
	.wall img { display: block; width: 100%; aspect-ratio: 4 / 5; object-fit: cover; }
	.wall .on { outline: 3px solid var(--deep); }
	.wait { font-style: italic; }
	.stamp { position: absolute; right: calc(50% - 430px); bottom: 24px; width: 168px; animation: stamp .42s cubic-bezier(.3, 0, .2, 1); filter: drop-shadow(0 6px 8px rgb(var(--shade) / .5)); }
	.wax { fill: var(--wax); stroke: var(--wax-dark); stroke-width: 2; }
	.cut { fill: none; stroke: var(--wax-dark); stroke-width: 2.4; stroke-linejoin: round; }
	@keyframes stamp { from { transform: scale(2.6) rotate(-16deg); opacity: 0; } 62% { transform: scale(.93); opacity: 1; } to { transform: none; } }
</style>
