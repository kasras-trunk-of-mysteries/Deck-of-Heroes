<script lang="ts">
	// A rest, step by step: which one, the Hit Dice, and everything the rules give back. What they don't give back is named.
	import {backWords, halfSlots, longRest, lookUp, maxHp, nowHp, plain, restNotes, sentences, shortRest, spendDie, textBits} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {rollDie} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import Days from "./Days.svelte";
	import Rich from "../text/Rich.svelte";
	import Term from "../text/Term.svelte";
	const db = game.db!;
	const s = $derived(game.sheet!), p = $derived(game.play!), ed = $derived(game.hero!.edition), kind = $derived(game.resting!);
	const hp = $derived(nowHp(s, p, ed)), max = $derived(maxHp(s, p, ed));
	/** The rule's own first sentence. */
	const first = (word: string): string => { const r = lookUp(db, ed, word)!; return sentences(textBits(db.need(r.kind, r.uid).entries)[0].text)[0]; };
	let fed = $state(true), own = $state(false), home = $state(false), kit = $state(false), half = $state(false);
	const plays = (id: string) => s.rules.includes(id);
	const epic = $derived(plays("rest variants|dmg#epic heroism")), gritty = $derived(plays("rest variants|dmg#gritty realism"));
	const slow = $derived(plays("healing|dmg#slow natural healing")), needsKit = $derived(plays("healing|dmg#healer's kit dependency"));
	/** How long it takes at this table. */
	const takes = (r: "short" | "long") => (epic ? (r === "short" ? "At your table: 5 minutes. " : "At your table: 1 hour. ") : gritty ? (r === "short" ? "At your table: 8 hours. " : "At your table: 7 days. ") : "");
	let rolls = $state<string[]>([]);
	let mine = $state<number | null>(null);
	const con = $derived(s.abilities.con.mod);
	function roll (faces: number, d = rollDie(faces)): void {
		const t = spendDie(s, p, ed, faces, d);
		if (t.play === p) return;
		rolls = [...rolls, `${d} ${con < 0 ? "−" : "+"} ${Math.abs(con)} = ${t.say[0]} Hit ${t.say[0] === "1" ? "Point" : "Points"}`];
		game.happen(t.play);
		mine = null;
	}
	const full = $derived(kind === "short" ? shortRest(s, p) : longRest(s, p, ed, fed, home));
	const brings = $derived(full && kind === "long" && epic && half ? halfSlots(s, p, full) : full);
	const notes = $derived(kind === "which" || kind === "days" ? [] : restNotes(s, kind));
	/** Choices the rules let a hero make again after a Long Rest. */
	const again = $derived(kind === "long" ? s.choices.filter(c => c.swap?.when === "rest" && c.picked.length) : []);
	function done (): void {
		if (!brings) return;
		const name = kind === "short" ? "Short Rest" : "Long Rest";
		game.happen(gritty && kind === "long" ? {...brings.play, day: p.day + 7} : brings.play);
		game.resting = null;
		game.say(`${name} finished.${brings.back.length ? ` Back: ${brings.back.map(b => b.name).join(", ")}.` : ""}`, () => game.undoPlay(), "Undo this");
	}
</script>

{#if kind === "which"}
	<h2>Take a rest</h2>
	<div class="ways">
		<button onclick={() => (game.resting = "short")}><b>Short Rest</b><small>{takes("short")}{first("Short Rest")}</small></button>
		<button onclick={() => (game.resting = "long")}><b>Long Rest</b><small>{takes("long")}{first("Long Rest")}</small></button>
		<button onclick={() => (game.resting = "days")}><b>Days between adventures</b><small>{s.bastion ? "Give orders in your Bastion, and let time pass." : "Let time pass until the next adventure."}</small></button>
	</div>
{:else if kind === "days"}<Days />
{:else}
	<h2><Term word={kind === "short" ? "Short Rest" : "Long Rest"}>{kind === "short" ? "Short Rest" : "Long Rest"}</Term></h2>
	<div class="scroll in">
		{#if (kind === "short" || slow) && hp > 0}
			<h3>Heal with <Term word="Hit Dice">{ed === "2024" ? "Hit Point Dice" : "Hit Dice"}</Term></h3>
			<p>{hp} of {max} Hit Points.{hp < max ? " Roll as many as you like, one at a time." : " Nothing to heal."}{kind === "long" ? " At your table a Long Rest heals only this way." : ""}</p>
			{#if needsKit && kind === "short"}<label class="tick"><input type="checkbox" bind:checked={kit}> One use of a healer's kit was spent on my hero's wounds</label>{/if}
			<div class="dice">
				{#if own}<label>I rolled <input type="number" min="1" bind:value={mine}></label>{/if}
				{#each keyed(s.hitDice, h => h.faces) as {one: h, nth} (nth)}{@const have = h.count - Math.min(h.count, p.dice[h.faces] ?? 0)}
					<button class="words" disabled={!have || hp >= max || needsKit && kind === "short" && !kit || own && !(mine && mine >= 1 && mine <= h.faces)} onclick={() => roll(h.faces, own ? mine! : undefined)}>{own ? `on a d${h.faces}` : `Roll a d${h.faces}`} <small>{have} left</small></button>{/each}
				<button class="words quiet" onclick={() => (own = !own)}>{own ? "Let the program roll" : "I roll my own dice"}</button>
			</div>
			{#if rolls.length}<p class="soft">{rolls.join("; ")}</p>{/if}
		{/if}
		{#if !brings}<p class="stop">With 0 Hit Points, your hero can't gain anything from this rest. Heal at least 1 Hit Point first.</p>
		{:else}
			{#if brings.back.length}<h3>Comes back</h3><ul>{#each brings.back as b}<li>{b.name}{b.count === "all" ? "" : b.name.startsWith("One") ? " less" : `: ${b.count}`}</li>{/each}</ul>
			{:else}<p class="soft">Nothing was spent that this rest gives back.</p>{/if}
			{#if kind === "long" && epic && s.slotNums.some(x => !x.pact)}<label class="tick"><input type="checkbox" bind:checked={half}> Our DM lets this short a rest bring back only half the spell slots, up to level 5</label>{/if}
			{#if kind === "long" && s.bastion}<label class="tick"><input type="checkbox" bind:checked={home}> My hero slept in their Bastion</label>{/if}
			{#if kind === "long" && p.temp}<p class="soft">Your Temporary Hit Points end.</p>{/if}
			{#if kind === "long" && ed === "2014" && p.tired}<label class="tick"><input type="checkbox" bind:checked={fed}> My hero had something to eat and drink, so one level of Exhaustion goes away</label>{/if}
			{#if kind === "long" && ed === "2014" && p.drained}<p class="soft">Your Hit Point maximum stays lowered by {p.drained}, unless the text of what lowered it says otherwise. You can change it yourself.</p>{/if}
			{#if brings.not.length}<h3>Doesn't come back with this</h3><ul class="soft">{#each brings.not as b}<li>{b.name}: {backWords(b.back)}</li>{/each}</ul>{/if}
			{#if notes.length}<h3>Your features also say</h3>{#each notes as n}<p class="note"><strong>{#if n.kind && n.uid && db.get(n.kind as any, n.uid)}<button class="link" onclick={() => game.read_(n.kind as any, n.uid!)}>{n.name}</button>{:else}{n.name}{/if}.</strong> <Rich text={plain(n.text)} mine /></p>{/each}{/if}
			{#if again.length}<h3>You may choose again</h3><p>{#each again as c, i}{i ? ", " : ""}<button class="link" onclick={() => { done(); game.takeRest(c); }}>{c.title}</button>{/each}. This finishes the rest first.</p>{/if}
		{/if}
	</div>
	<div class="end"><button class="plate" disabled={!brings} onclick={done}>Finish the {kind === "short" ? "Short" : "Long"} Rest</button></div>
{/if}

<style>
	h2 { font: 700 30px/1.05 var(--title); color: var(--deep); margin-bottom: 8px; }
	h3 { font: 700 20px/1.2 var(--title); color: var(--deep); margin: 14px 0 2px; }
	.in { min-height: 0; margin-right: -20px; padding-right: 20px; }
	.in > h3:first-child { margin-top: 0; }
	.ways { border-top: 1px solid rgb(var(--line) / .5); }
	.ways button { display: block; width: 100%; padding: 11px 6px 12px; border-bottom: 1px solid rgb(var(--line) / .28); color: var(--ink); text-align: left; }
	.ways button:hover, .ways button:focus-visible { background: rgb(var(--line) / .14); }
	.ways b { display: block; font: 700 23px/1.2 var(--title); color: var(--deep); }
	small { font-style: italic; font-size: 15px; color: var(--ink-soft); line-height: 1.35; }
	.dice { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 20px; margin: 4px 0; }
	.dice .words { padding-inline: 0; }
	.quiet { font-size: 14.5px; opacity: .8; }
	input[type="number"] { width: 60px; height: auto; text-align: center; background: rgb(var(--field) / .45); border: 0; border-bottom: 1.5px solid var(--ink-soft); padding: 3px; font: 700 19px/1 var(--title); color: var(--ink); }
	input[type="checkbox"] { accent-color: var(--deep); width: 17px; height: 17px; flex: none; }
	ul { padding-left: 1.1em; line-height: 1.4; }
	.soft { font-style: italic; color: var(--ink-soft); }
	.stop { font-weight: 700; font-style: italic; color: var(--deep); }
	.tick { display: flex; gap: 9px; align-items: center; margin-top: 8px; }
	.note { font-size: 16px; line-height: 1.36; margin-top: 4px; }
	.end { display: flex; justify-content: center; padding-top: 14px; }
</style>
