<script lang="ts">
	// Small papers laid over the table: a rule that was tapped, how a number adds up, and the table rules.
	import {fly} from "svelte/transition";
	import art from "../../../art/art.json";
	import {ABILITIES, ABILITY_NAME, signed, worldOf} from "../../../engine/index.ts";
	import {bridge} from "../lib/bridge.ts";
	import {game} from "../lib/game.svelte.ts";
	import {placeOf} from "../lib/places.ts";
	import Reading from "../text/Reading.svelte";
	import Casting from "../play/Casting.svelte";
	import Resting from "../play/Resting.svelte";
	import Ahead from "./Ahead.svelte";
	import History from "./History.svelte";
	import Mine from "./Mine.svelte";
	import Versus from "./Versus.svelte";
	import Words from "./Words.svelte";
	import Optional from "./Optional.svelte";
	const note = $derived(game.notes.at(-1));
	/** The item being read, if the hero carries it: then the Dungeon Master may change it. While one is being changed, its paper is open already. */
	const mine = $derived(note?.kind === "item" && !game.making && !note.uid.endsWith("|own") ? game.sheet?.gear.find(g => g.ent && g.key === note.uid) : undefined);
	/** The weapon behind an attack's number. */
	const weapon = $derived.by(() => { const m = /^(?:hit|damage):(.+)$/.exec(game.sum?.num.id ?? ""); return m && !game.making ? game.sheet?.gear.find(g => g.ent && g.key === m[1]) : undefined; });
	/** "Constitution (Athletics)": what the same skill comes to with each other ability. */
	const others = $derived.by((): [string, string][] => {
		const k = game.sheet?.skills.find(x => `skill:${x.name.toLowerCase()}` === game.sum?.num.id);
		return k ? ABILITIES.filter(a => a !== k.ability).map(a => [ABILITY_NAME[a], `${signed(k.num.value - game.sheet!.abilities[k.ability].mod + game.sheet!.abilities[a].mod)}${k.num.die ? ` + ${k.num.die}` : ""}`]) : [];
	});
	/** What the paper is about may be the hero's from now on: found, handed out or promised by a rank. */
	const gift = $derived.by(() => {
		const h = game.hero, e = note && h && game.stage !== "table" && !game.owning && !game.making ? game.db!.get(note.kind, note.uid) : undefined;
		if (!e) return null;
		if (note!.kind === "item") return mine || e._isGroup || e._isVariant || e.type?.startsWith("$") ? null : {label: "Put it in your pack", act: () => game.pack(note!.uid)};
		if (!["reward", "charoption", "feat"].includes(note!.kind) || e.optionType?.includes("OWN")) return null;
		const key = `${note!.kind}:${note!.uid}`;
		if (h!.extras?.includes(key)) return {label: "Give it back", act: () => game.give(key)};
		return game.sheet!.features.some(f => f.uid === note!.uid) ? null : {label: "Your DM gave you this", act: () => { game.give(key); game.say(`${e.name}: yours.`, () => game.undo(), "Undo this"); }};
	});
	const go = $derived({y: 22, duration: game.still ? 0 : 200});
	let credits = $state(false);
	/** Set while the Dungeon Master's number is being typed. */
	let tuning = $state(false);
	$effect(() => { if (!game.sum) tuning = false; });
	/** The new total is stored as a difference, so the hero still grows with every level. */
	function tune (to: number): void {
		const s = game.sum!, own = s.num.parts.filter(p => !p.dm);
		const rules = s.num.value - s.num.parts.filter(p => p.dm).reduce((t, p) => t + p.value, 0);
		const by = Math.round((to - rules) * 100) / 100;
		game.tune(s.num.id!, by);
		tuning = true;
		game.sum = {...s, num: {...s.num, value: Math.round(to * 100) / 100, parts: by ? [...own, {label: "DM override", value: by, dm: true}] : own}};
	}
	const close = () => { if (game.sum) game.sum = null; else if (game.notes.length) game.notes = []; else if (game.words) game.words = false; else if (game.casting) game.casting = null; else if (game.resting) game.resting = null; else if (game.ahead) game.ahead = null; else if (game.versus) game.versus = null; else if (game.history) game.history = null; else game.drawer = false; };
	const key = (e: KeyboardEvent) => { if (e.key === "Escape" && game.covered && !game.rolling && !game.placing) { e.stopPropagation(); close(); } };
	const books = $derived(game.db ? [...new Set((["class", "subclass", "species", "background", "feat", "spell", "item"] as const).flatMap(k => game.db!.all(k).map(e => e.source)))].map(s => game.db!.bookName(s)).sort() : []);
	let shelf = $state(false);
	const list = [...new Map(Object.values(art).map(a => [a.title, a])).values()];
</script>

<svelte:window onkeydowncapture={key} />

{#if game.drawer}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.drawer = false; }}>
		<div class="sheet paper scroll" in:fly={go} role="dialog" aria-label="Table rules">
			<h2>Table rules</h2>
			<p>You play at: {placeOf(game.place).name}. <button class="link" onclick={() => { game.drawer = false; game.placing = true; }}>Choose another theme</button></p>
			<h3>Words of the game</h3>
			<Words />
			<h3>Books on the shelf</h3>
			<p>{books.length} books, all by Wizards of the Coast. <button class="link" onclick={() => (shelf = !shelf)}>{shelf ? "Hide the list" : "Show the list"}</button></p>
			{#if shelf}<p class="soft">{books.join(", ")}.</p>{/if}
			{#if game.hero}<label class="tick"><input type="checkbox" checked={!!game.hero.table?.mixed} onchange={e => { const on = e.currentTarget.checked; game.change(c => { c.table = {...c.table, mixed: on}; }); }}> This hero may use everything: both editions, and older printings that a newer book replaced</label>
				{#if game.hero.edition === "2014"}<label class="tick"><input type="checkbox" checked={!!game.hero.table?.origin} onchange={e => { const on = e.currentTarget.checked; game.change(c => { c.table = {...c.table, origin: on}; }); }}> This hero may change what their species brings: ability increases, languages and proficiencies ("Customizing Your Origin" from Tasha's Cauldron of Everything)</label>{/if}{/if}
			{#if game.hero && !game.sheet?.sidekick}<p>Your campaign's world: {worldOf(game.hero)?.name ?? "none chosen"}. <button class="link" onclick={() => { game.drawer = false; game.edit("world"); }}>{worldOf(game.hero) ? "Change it" : "Choose one"}</button></p>{/if}
			{#if game.hero}<h3>Optional rules</h3><Optional />{/if}
			{#if game.hero}<h3>Made by you</h3><Mine />{/if}
			<h3>Movement</h3>
			<label class="tick"><input type="checkbox" checked={!game.still} onchange={e => { game.still = !e.currentTarget.checked; game.settle(); }}> Cards slide, dice tumble, candles flicker</label>
			{#if bridge.inApp}<h3>Your heroes</h3><p>Each hero is one file in the folder beside the program. Earlier versions are kept too: the three dots on a hero's card lead to them. <button class="link" onclick={() => bridge.openFolder()}>Open the folder</button></p>{/if}
			<h3>Pictures</h3>
			<p>Paintings and drawings from old books and museums, free for everyone to use. <button class="link" onclick={() => (credits = !credits)}>{credits ? "Hide the list" : "Show the list"}</button></p>
			{#if credits}<p class="soft">Drawings on the dice: Lorc, Delapouite and others, game-icons.net, CC BY 3.0. The dice fall by the physics of Rapier, Apache License 2.0.</p><ul>{#each list as a}<li>{a.title}{a.artist ? `, ${a.artist}` : ""}{a.year ? `, ${a.year}` : ""}{a.licence.startsWith("CC BY") ? ` (Wellcome Collection, ${a.licence})` : ""}</li>{/each}</ul>{/if}
			<button class="words shut" onclick={() => (game.drawer = false)}>Close</button>
		</div>
	</div>
{/if}

{#if game.history}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.history = null; }}>
		<div class="sheet paper" in:fly={go} role="dialog" aria-label="Earlier versions"><History hero={game.history} /><div class="ends"><button class="words" onclick={() => (game.history = null)}>Close</button></div></div>
	</div>
{/if}

{#if game.versus}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.versus = null; }}>
		<div class="sheet paper wide" in:fly={go} role="dialog" aria-label="Compare"><Versus /><div class="ends"><button class="words" onclick={() => (game.versus = null)}>Close</button></div></div>
	</div>
{/if}

{#if game.resting}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.resting = null; }}>
		<div class={["sheet paper", game.resting === "days" && "broad"]} in:fly={go} role="dialog" aria-label="Rest"><Resting /><div class="ends">{#if game.resting !== "which"}<button class="words" onclick={() => (game.resting = "which")}>{game.resting === "days" ? "Rest instead" : "The other rest"}</button>{/if}<button class="words" onclick={() => (game.resting = null)}>{game.resting === "days" ? "Close" : "Not now"}</button></div></div>
	</div>
{/if}

{#if game.casting}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.casting = null; }}>
		<div class="sheet paper sum" in:fly={go} role="dialog" aria-label="Cast a spell"><Casting /><div class="ends"><button class="words" onclick={() => (game.casting = null)}>Not now</button></div></div>
	</div>
{/if}

{#if game.words}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.words = false; }}>
		<div class="sheet paper sum" in:fly={go} role="dialog" aria-label="Look up a word"><h2>Look up a word</h2><Words /><div class="ends"><button class="words" onclick={() => (game.words = false)}>Close</button></div></div>
	</div>
{/if}

{#if game.ahead}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.ahead = null; }}>
		<div class="sheet paper tall" in:fly={go} role="dialog" aria-label="Levels 1 to 20"><Ahead {...game.ahead} /><div class="ends"><button class="words" onclick={() => (game.ahead = null)}>Close</button></div></div>
	</div>
{/if}

{#if note}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.notes = []; }}>
		{#key note}<div class="sheet paper" in:fly={go} role="dialog" aria-label="Rule">
			<div class="scroll in"><Reading kind={note.kind} uid={note.uid} small mine /></div>
			{#if mine}<button class="words quiet" onclick={() => { game.making = mine.id.replace("*", ""); game.notes = []; }}>DM override</button>{/if}
			{#if gift}<button class="words quiet" onclick={() => { gift.act(); game.notes = []; }}>{gift.label}</button>{/if}
			<div class="ends">{#if game.notes.length > 1}<button class="words" onclick={() => (game.notes = game.notes.slice(0, -1))}>Back</button>{/if}<button class="words" onclick={() => (game.notes = [])}>Close</button></div>
		</div>{/key}
	</div>
{/if}

{#if game.sum}
	{@const s = game.sum}
	<div class="over" role="presentation" onclick={e => { if (e.target === e.currentTarget) game.sum = null; }}>
		<div class="sheet paper sum" in:fly={go} role="dialog" aria-label="How {s.title} adds up">
			<h2>{s.title}</h2>
			<table><tbody>
				{#each s.num.parts as p, i}
					{@const src = p.src}
					<tr><td>{p.label}{#if src?.kind && src.uid && game.db!.get(src.kind, src.uid)}<button class="link small" onclick={() => { game.sum = null; game.read_(src.kind!, src.uid!); }}>{src.label === p.label ? "read the rule" : src.label}</button>{:else if src && src.label !== p.label}<span class="small">{src.label}</span>{/if}</td><td class="n">{i || s.plus ? signed(p.value) : p.value}</td></tr>
				{/each}
			</tbody><tfoot><tr><td>Total</td><td class="n">{s.plus ? signed(s.num.value) : s.num.value}</td></tr></tfoot></table>
			{#if others.length}<p class="other">If your DM asks for this skill with another ability: {others.map(([name, n]) => `${name} ${n}`).join(", ")}.{#if game.hero?.edition === "2014"} <button class="link" onclick={() => { game.sum = null; game.read_("variantrule", "skills with different abilities|phb"); }}>Read the rule</button>{/if}</p>{/if}
			{#if s.num.id && game.hero}
				{@const by = s.num.parts.filter(p => p.dm).reduce((t, p) => t + p.value, 0)}
				{@const rules = Math.round((s.num.value - by) * 100) / 100}
				{#if tuning || by}
					<div class="dm"><span>Your DM says</span>
						<button aria-label="One less" onclick={() => tune(s.num.value - 1)}>−</button>
						<input type="number" step="any" aria-label="The number your DM gives" value={s.num.value} onchange={e => { const n = e.currentTarget.valueAsNumber; if (Number.isFinite(n)) tune(n); else e.currentTarget.value = String(s.num.value); }}>
						<button aria-label="One more" onclick={() => tune(s.num.value + 1)}>+</button>
						{#if by}<button class="link" onclick={() => tune(rules)}>Back to {s.plus ? signed(rules) : rules}</button>{/if}
					</div>
				{:else}<button class="words quiet" onclick={() => (tuning = true)}>DM override</button>{/if}
				{#if weapon?.ent?._mine}<button class="words quiet" onclick={() => game.openOwn(weapon.ent!._mine)}>Change the weapon itself</button>
				{:else if weapon}<button class="words quiet" onclick={() => { game.making = weapon.id.replace("*", ""); game.sum = null; }}>Change the weapon itself: its name, dice and more</button>{/if}
			{/if}
			<div class="ends"><button class="words" onclick={() => (game.sum = null)}>Close</button></div>
		</div>
	</div>
{/if}

{#if game.word && (game.stage !== "play" || game.covered && game.word.over)}
	<div class="word leather" class:high={game.stage === "sheet"} class:top={game.resting === "days"} in:fly={{y: 14, duration: game.still ? 0 : 200}} role="status">{game.word.text}{#if game.word.undo}<button class="words" onclick={() => { game.word?.undo?.(); game.word = null; }}>{game.word.label ?? "Bring back"}</button>{/if}</div>
{/if}

<style>
	.over { position: fixed; inset: 0; z-index: 100; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; background: rgb(var(--dim) / .58); padding: 30px; }
	.sheet { width: min(620px, 100%); max-height: 100%; padding: 30px 38px 20px; border-radius: 5px; display: flex; flex-direction: column; box-shadow: 0 30px 60px rgb(var(--shade) / .7), inset 0 0 60px rgb(var(--edge) / .3); }
	.wide { width: min(1080px, 100%); height: min(820px, 100%); }
	.wide > .ends { margin-top: auto; }
	.broad { width: min(780px, 100%); }
	.tall { width: min(700px, 100%); height: min(820px, 100%); }
	.in { min-height: 0; margin-right: -20px; padding-right: 20px; }
	.quiet { align-self: flex-start; font-size: 14.5px; opacity: .8; padding-left: 0; }
	.dm { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-style: italic; color: var(--ink-soft); }
	.dm button:not(.link) { width: 26px; height: 26px; border-radius: 50%; text-align: center; border: 1px solid var(--ink-faint); line-height: 1; }
	.dm button:not(.link):hover { color: var(--deep); border-color: var(--deep); }
	.dm input { width: 74px; height: auto; text-align: center; background: rgb(var(--field) / .4); border: 0; border-bottom: 1.5px solid var(--ink-soft); padding: 3px 4px; font-weight: 700; color: var(--ink); appearance: textfield; }
	.dm input::-webkit-inner-spin-button { display: none; }
	.dm .link { margin-left: 8px; }
	.sum { width: min(460px, 100%); }
	h2 { font: 700 32px/1.05 var(--title); color: var(--deep); margin-bottom: 12px; }
	h3 { font: 700 20px/1.2 var(--title); color: var(--deep); margin: 16px 0 2px; }
	.soft { font-style: italic; color: var(--ink-soft); margin-top: 4px; }
	ul { padding-left: 1.1em; font-size: 14.5px; line-height: 1.3; }
	.tick { display: flex; gap: 9px; align-items: center; }
	input { accent-color: var(--deep); width: 17px; height: 17px; }
	table { border-collapse: collapse; width: 100%; font-size: 18px; }
	td { padding: 6px 0; border-bottom: 1px solid rgb(var(--line) / .3); vertical-align: baseline; }
	.n { text-align: right; font: 700 21px/1.1 var(--title); white-space: nowrap; padding-left: 16px; }
	tfoot td { border: 0; font-weight: 700; padding-top: 10px; }
	tfoot .n { font-size: 28px; color: var(--deep); }
	.small { font-size: 14.5px; font-style: italic; color: var(--ink-soft); margin-left: 9px; }
	.ends { display: flex; justify-content: center; gap: 24px; padding-top: 12px; }
	.shut { align-self: center; margin-top: 14px; }
	.word { position: fixed; left: 50%; bottom: 26px; translate: -50% 0; z-index: 120; padding: 11px 24px 12px; border-radius: 5px; background: var(--card); border: 1px solid var(--rim); color: var(--gilt-soft); box-shadow: var(--shadow); }
	.high { bottom: 96px; }
	.other { font-size: 15.5px; font-style: italic; color: var(--ink-soft); line-height: 1.35; margin: 8px 0 2px; }
	.top { bottom: auto; top: 14px; }
</style>
