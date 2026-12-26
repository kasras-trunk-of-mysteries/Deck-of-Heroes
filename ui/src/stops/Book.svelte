<script lang="ts">
	// Longer lists open as a book: what can be picked on the left page, its full text on the right.
	import {beyond, closed, crText, hasBeyond, plain, worldOf, type Choice, type Option} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import {rollDice} from "../lib/dice.ts";
	import {spellLine} from "../lib/facts.ts";
	import {countNum} from "../lib/dm.ts";
	import {about} from "../lib/look.ts";
	import {choiceDone, mostOf} from "../lib/path.ts";
	import {isIt, startFor} from "../lib/forms.ts";
	import {search} from "../lib/search.ts";
	import Reading from "../text/Reading.svelte";
	import Entries from "../text/Entries.svelte";
	import Tap from "../text/Tap.svelte";
	import Foot from "./Foot.svelte";
	import Heading from "./Heading.svelte";

	let {choice, onnext, label}: {choice: Choice; onnext: () => void; label?: string} = $props();
	const db = game.db!;
	let find = $state("");
	let shown = $state<string | null>(null);
	/** The left page shows what the rules keep back, for the Dungeon Master to allow. */
	let dm = $state(false);
	let why = $state("");
	/** The pick that was just refused, and what the Dungeon Master would have to say to it. */
	let refused = $state<{id: string; say: string} | null>(null);
	const lim = $derived(game.limits(choice));
	const left = $derived(choice.count - choice.picked.length);
	const enough = $derived(choiceDone(choice));
	/** Fewer are free than the rules give. */
	const short = $derived(!choice.optional && mostOf(choice) < choice.count);

	/** What belongs to the campaign's world stands first. */
	const MINE = "Made by you", ASK = "With your DM's permission";
	const world = $derived(worldOf(game.hero!));
	const home = $derived(choice.id.startsWith("world") ? "" : world ? `From your world: ${world.name}` : "");
	function group (o: Option): string {
		if (o.askDm || o.allowed && choice.kind === "language") return ASK;
		if (o.group) return o.group;
		if (o.uid?.endsWith("|own") && !o.part) return MINE;
		if (home && o.kind && o.uid && !o.part && world!.books.includes(db.get(o.kind, o.uid)?.source)) return home;
		if (choice.kind === "creature") return `Challenge Rating ${crText(db.need("creature", o.uid!))}`;
		if (choice.kind === "spell" || choice.kind === "cantrip") { const s = db.need("spell", o.uid!); return s.level ? `Level ${s.level}` : "Cantrips"; }
		if (choice.kind === "feat") return o.note ?? "";
		if (choice.kind === "mastery") { const i = db.need("item", o.uid!); return `${i.weaponCategory === "simple" ? "Simple" : "Martial"} ${/^R/.test(i.type) ? "ranged" : "melee"} weapons`; }
		return "";
	}
	const note = (o: Option): string => {
		if (o.allowed && !dm) return "allowed by your DM";
		if (choice.kind === "spell" || choice.kind === "cantrip") { const s = db.need("spell", o.uid!); return `${(dm ? spellLine(s) : spellLine(s).replace(/^Level \d /, "")).replace(" Cantrip", "")}${s.meta?.ritual ? ", ritual" : ""}`; }
		return choice.kind === "feat" ? o.book ?? "" : o.note ?? o.book ?? "";
	};
	const found = $derived(search(find, choice.options, o => o.label, o => about(db, o.kind, o.uid)));
	const can = (o: Option) => !o.blocked || !!o.askDm || choice.picked.includes(o.id);
	const free = $derived((find ? found.hits : choice.options).filter(can));
	const also = $derived(find ? found.also.filter(can) : []);
	const shut = $derived((find ? [...found.hits, ...found.also] : choice.options).filter(o => !can(o)));
	/** Everything of this kind that the question itself leaves out. Some of these lists are as long as the books, so they are only read when somebody asks. */
	const wide = $derived(hasBeyond(choice) && (dm || (!!find && (found.guess || !free.length))));
	const outside = $derived(wide ? beyond(db, choice, e => !closed(db, e, game.hero!)) : []);
	const strange = $derived.by(() => { if (!find) return outside; const f = search(find, outside, o => o.label, o => about(db, o.kind, o.uid)); return f.guess && (!dm || shut.length) ? [] : [...f.hits, ...f.also]; });
	/** What the Dungeon Master could change here. The world itself is theirs anyway. */
	const canAsk = $derived(choice.kind !== "world" && choice.id !== "world" && choice.kind !== "points");
	/** What the search meant, if the rules keep it from this hero. */
	const meant = $derived(find && canAsk ? (found.guess ? strange[0] : free.length ? undefined : shut[0] ?? strange[0]) : undefined);
	const see = $derived(choice.options.find(o => o.id === shown) ?? (dm ? outside.find(o => o.id === shown) : undefined) ?? choice.options.find(o => o.id === choice.picked.at(-1)));
	const MANY = 80;
	const allowed = $derived(choice.options.filter(o => o.allowed));
	const extra = $derived(choice.count - choice.given);
	const groups = $derived.by((): [string, Option[]][] => {
		// Best matches first while searching, sorted into groups otherwise
		if (find) return [[found.guess ? "Nothing is called that. These come closest" : "", free], ["Mentioned in their text", also]].filter(([, l]) => l.length) as [string, Option[]][];
		const m = new Map<string, Option[]>();
		for (const o of free) { const g = group(o); m.set(g, [...(m.get(g) ?? []), o]); }
		return [...m].sort(([a], [b]) => Number(a === ASK) - Number(b === ASK) || Number(b === MINE) - Number(a === MINE) || Number(b === home && !!home) - Number(a === home && !!home) || (a === "Cantrips" ? -1 : b === "Cantrips" ? 1 : /^Level/.test(a) ? a.localeCompare(b, undefined, {numeric: true}) : 0));
	});
	/** Lays what is on the right page beside something else on this list. */
	const side = (o: Option) => ({kind: o.kind!, uid: o.uid!, title: o.label, note: note(o)});
	const compare = () => game.compare(side(see!), choice.options.filter(o => o.kind && o.uid && !o.part).map(side), uid => { find = ""; shown = [...choice.options, ...outside].find(o => o.uid === uid)?.id ?? null; });
	/** With nothing picked yet, the right page shows the rule that grants this choice. */
	const source = $derived(choice.from.kind && choice.from.uid ? db.get(choice.from.kind, choice.from.uid) : undefined);

	function tap (o: Option): void {
		shown = o.id;
		if (o.askDm && !choice.picked.includes(o.id)) return grant(o.id);
		const had = choice.picked.includes(o.id);
		why = game.toggle(choice, o.id) ?? "";
		refused = why ? {id: o.id, say: had || choice.count === 1 ? "My DM allows the change" : "My DM allows one more"} : null;
	}
	/** Taken by the Dungeon Master's word. */
	function grant (id: string): void { game.grant(choice, id); shown = id; why = ""; refused = null; }
	/** Rolls on the book's table. What the die says is taken, in place of the last roll. */
	let rolled = $state(0);
	function roll (): void {
		const n = rollDice(choice.roll!), o = choice.options.find(x => x.on && x.on[0] <= n && n <= x.on[1]);
		rolled = n;
		if (!o) return;
		shown = o.id;
		if (choice.picked.includes(o.id)) return;
		if (choice.count > 1 && choice.picked.length >= choice.count) game.toggle(choice, choice.picked[0]);
		why = game.toggle(game.sheet!.choices.find(c => c.id === choice.id)!, o.id) ?? "";
	}
	const start = $derived(startFor(choice, db));
	/** Made on the way, and picked right away if there is room. */
	const own = (name: string) => game.makeOwn({...start!, name}, tag => {
		const now = game.sheet!.choices.find(c => c.id === choice.id), o = now?.options.find(isIt(tag)) ?? now?.options.find(o => o.label === game.ownOf(tag)?.name.trim());
		if (!now || !o) return;
		find = ""; shown = o.id;
		if (!now.picked.includes(o.id) && now.picked.length < now.count) game.toggle(now, o.id);
	});
	// A pick makes the choice anew, but the search must stay as it was typed. Only another question clears it
	const asked = $derived(choice.id);
	$effect(() => { void asked; find = ""; shown = null; why = ""; refused = null; rolled = 0; dm = false; });
</script>

<Heading title={choice.title} ask={choice.ask} />
<div class="book">
	<div class="leaf paper">
		{#if choice.options.length > 9}<input class="find" type="text" placeholder="Search {choice.options.length} entries" bind:value={find} onfocus={e => e.currentTarget.select()} aria-label="Search the list">{/if}
		{#if choice.roll}<p class="roll"><button class="words" onclick={roll}>Roll {choice.roll}</button>{#if rolled}<span>You rolled {rolled}.</span>{/if}</p>{/if}
		{#if dm}<div class="scroll list">
			<p class="none lead">By the rules your hero can't take these. Your DM may see it differently.</p>
			<p class="row more"><span class="mark"></span><span class="name">Number of picks: {choice.count}</span><span class="note"><button class="words dm" onclick={() => game.tune(`count:${choice.id}`, extra + 1)}>My DM gives me one more</button>{#if extra > 0}<button class="words dm" onclick={() => game.tune(`count:${choice.id}`, extra - 1)}>One less</button>{/if}</span></p>
			{#if allowed.length}<h3>Allowed by your DM</h3>{#each keyed(allowed, o => o.id) as {one: o, nth} (nth)}{@const on = choice.picked.includes(o.id)}
				<button class="row" class:on class:see={see?.id === o.id} aria-pressed={on} onmouseenter={() => (shown = o.id)} onfocus={() => (shown = o.id)} onclick={() => tap(o)}><span class="mark"></span><span class="name">{o.label}</span><span class="note">{on ? "tap to put it back" : ""}</span></button>
			{/each}{/if}
			{#each keyed([["On this list, but closed", shut], [shut.length ? "Not on this list" : "", strange.slice(0, MANY)]] as [string, Option[]][], ([name, rows]) => name) as {one: [name, rows], nth} (nth)}
				{#if rows.length && name}<h3>{name}</h3>{/if}
				{#each keyed(rows, o => o.id) as {one: o, nth} (nth)}
					<div class="row off" class:see={see?.id === o.id} role="group" onmouseenter={() => (shown = o.id)}><span class="mark"></span><button class="name" onfocus={() => (shown = o.id)} onclick={() => (shown = o.id)}>{o.label}{#if rows === shut}<small>{o.blocked}</small>{:else if note(o)}<small>{note(o)}</small>{/if}</button><button class="words dm" aria-label="My DM allows {o.label}" onclick={() => grant(o.id)}>My DM allows it</button></div>
				{/each}
			{/each}
			{#if strange.length > MANY}<p class="none">And {strange.length - MANY} more. Type a name to find them.</p>{/if}
			{#if find && !shut.length && !strange.length}<p class="none">Nothing in the books by that name.</p>{/if}
		</div>{:else}<div class="scroll list">
			{#if meant}<p class="none"><button class="link" onclick={() => (dm = true)}>{meant.label} isn't open to your hero, unless your DM allows it</button></p>{/if}
			{#each keyed(groups, ([name, options]) => name) as {one: [name, options], nth} (nth)}
				{#if name && (groups.length > 1 || find)}<h3>{name}</h3>{/if}
				{#each keyed(options, o => o.id) as {one: o, nth} (nth)}
					{@const on = choice.picked.includes(o.id)}
					<button class="row" class:on class:see={see?.id === o.id} aria-pressed={on} onmouseenter={() => (shown = o.id)} onfocus={() => (shown = o.id)} onclick={() => tap(o)}>
						<span class="mark" aria-hidden="true"></span>
						<span class="name">{o.label}{#if o.recommended}<em>the book suggests this</em>{/if}</span>
						<span class="note">{note(o)}</span>
					</button>
				{/each}
			{:else}<p class="none">{find ? "Nothing here by that name." : "Nothing on this list is open to your hero right now."}</p>{/each}
			{#if short && !find && free.length}<p class="none">There are only {mostOf(choice)} left to take here, because your hero already has the rest.</p>{/if}
			{#if start && !lim.locked}<button class="words shut" onclick={() => own(find && (found.guess || !free.length) ? find : "")}>{find && (found.guess || !free.length) ? `Make “${find}” yourself` : "Make your own"}</button>{/if}
		</div>{/if}
		{#if canAsk}<p class="ends"><button class="words" onclick={() => { dm = !dm; shown = null; }}>{dm ? "Back to the list" : "My DM allows more"}</button></p>{/if}
	</div>
	<div class="leaf paper right">
		<div class="scroll text">
			{#if see?.kind && see.uid}
				{#if see.blocked && !choice.picked.includes(see.id)}<p class="stop">{see.blocked} <button class="words dm" onclick={() => grant(see.id)}>My DM allows it</button></p>
				{:else if see.allowed}<p class="stop">Your DM allows this.{#if !/DM's permission/.test(see.allowed)}{" "}By the rules: {see.allowed}.{/if}{" "}<button class="words dm" onclick={() => (choice.picked.includes(see.id) ? tap(see) : game.allow(choice.id, see.id))}>Take that back</button></p>{/if}
				<Reading kind={see.kind} uid={see.uid} part={see.part} small mine />
				{#if !see.part && choice.options.length > 1}<button class="words beside" onclick={compare}>Compare with another</button>{/if}
			{:else if see?.text}<article class="entry">{#if see.text.length !== 1 || plain(String(see.text[0])) !== see.label}<h3>{see.label}</h3>{/if}<Entries entries={see.text} depth={1} /></article>
			{:else if source?.entries && (see || lim.locked || (choice.from.kind !== "background" && choice.from.kind !== "species"))}<article class="entry"><h3>{choice.from.label}</h3><Entries entries={source.entries} depth={1} mine refs="skip" /></article>
			{:else}<p class="none">Point at a name to read about it.</p>{/if}
		</div>
	</div>
</div>
<Foot label={label ?? (choice.kind === "world" && !choice.picked.length ? "None of these" : "Next")} ready={!!enough} open={!enough} onact={onnext}>
	{#snippet right()}
		<span class="count" class:bad={!!why}>{#if refused}<button class="words dm" onclick={() => grant(refused!.id)}>{refused.say}</button>{" "}{/if}{why || (lim.locked && choice.swap && lim.left && enough ? `You may change ${lim.left === 1 ? "one" : lim.left} of these.` : "")}{#if !why && !(lim.locked && choice.swap && lim.left && enough)}<Tap num={countNum(choice)} title={choice.title} text={left > 0 ? (choice.optional || enough ? "This one is up to you" : `${left} more to choose`) : `${choice.picked.length} chosen`} />{/if}</span>
	{/snippet}
</Foot>

<style>
	.book { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); filter: drop-shadow(0 20px 26px rgb(var(--shade) / .55)); max-width: 1020px; width: 100%; margin: 0 auto; }
	.leaf { min-height: 0; display: flex; flex-direction: column; padding: 18px 0 12px; border-radius: 5px 0 0 5px; box-shadow: inset -26px 0 30px -18px rgb(var(--fold) / .5), inset 0 0 40px rgb(var(--edge) / .25); }
	.right { border-radius: 0 5px 5px 0; box-shadow: inset 26px 0 30px -18px rgb(var(--fold) / .5), inset 0 0 40px rgb(var(--edge) / .25); }
	.scroll { flex: 1; min-height: 0; }
	.list { padding: 0 18px 8px 16px; }
	.text { padding: 6px 30px 18px 34px; }
	.find { margin: 0 22px 10px; padding: 5px 4px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-soft); font-style: italic; color: var(--ink); }
	.roll { margin: 0 22px 6px; display: flex; gap: 14px; align-items: baseline; font-style: italic; color: var(--ink-soft); }
	.find::placeholder { color: var(--ink-faint); }
	.find:focus { outline: none; border-color: var(--deep); }
	h3 { font: 700 19px/1.2 var(--title); color: var(--deep); margin: 14px 0 3px 8px; }
	.text h3 { margin-left: 0; }
	.dm { font-size: 14.5px; color: var(--deep); }
	.list > h3:first-child { margin-top: 2px; }
	.row { display: grid; grid-template-columns: 20px 1fr auto; align-items: baseline; gap: 9px; width: 100%; padding: 5px 8px 6px; border-radius: 4px; color: var(--ink); }
	.row.see { background: rgb(var(--line) / .15); }
	.name { font-weight: 500; font-size: 18px; line-height: 1.25; }
	.name em { margin-left: 8px; font-size: 14px; color: var(--deep); }
	.note { font-size: 14.5px; font-style: italic; color: var(--ink-soft); text-align: right; line-height: 1.2; max-width: 190px; }
	.mark { align-self: center; width: 17px; height: 17px; border-radius: 50%; border: 1.5px solid var(--ink-faint); transition: background var(--quick), border-color var(--quick), scale var(--quick); }
	.on .mark { border-color: var(--deep-dark); background: radial-gradient(circle at 36% 30%, color-mix(in srgb, var(--deep), #fff 32%), var(--deep) 55%, var(--deep-dark)); scale: 1.12; box-shadow: 0 1px 2px rgb(var(--shade) / .4); }
	.on .name { font-weight: 700; }
	.off .mark { border-style: dashed; }
	.off .name { color: var(--ink-soft); text-align: left; }
	.off small { display: block; font: italic 14px/1.25 var(--text); }
	.more { grid-template-columns: 20px 1fr auto; }
	.more .mark { visibility: hidden; }
	.more .note { max-width: none; display: flex; gap: 14px; }
	.lead { padding: 4px 8px 6px; }
	.ends { margin: 8px 22px 0; text-align: center; }
	.shut { margin: 12px 0 4px 32px; }
	.beside { margin-top: 14px; padding-left: 0; }
	.stop { font-style: italic; font-weight: 700; color: var(--deep); margin-bottom: 10px; }
	.none { color: var(--ink-soft); font-style: italic; padding: 12px; }
	.count { font-style: italic; color: var(--chalk-soft); }
	.bad { color: var(--warn); }
</style>
