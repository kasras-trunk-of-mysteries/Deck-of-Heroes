<script lang="ts">
	// Hit Points and everything that hangs on them: damage, healing, dying, conditions and Concentration.
	import {afflict, damage, deathSave, heal, lookUp, maxHp, nowHp, plain, raise, shield, spendDie, steady, tire, tiredWords, type Told} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {rollDie} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import Rich from "../text/Rich.svelte";
	import Tap from "../text/Tap.svelte";
	import Term from "../text/Term.svelte";
	import Pips from "./Pips.svelte";
	const db = game.db!;
	const s = $derived(game.sheet!), p = $derived(game.play!), ed = $derived(game.hero!.edition);
	const max = $derived(maxHp(s, p, ed)), hp = $derived(nowHp(s, p, ed));
	let n = $state<number | null>(null);
	let crit = $state(false);
	let naming = $state(false), aiming = $state(false);
	const with_ = (f: (n: number) => Told) => { if (n && n > 0) game.happen(f(n)); n = null; crit = false; };
	const save = (d20: number, total?: number) => game.happen(deathSave(s, p, ed, d20, total));
	const roll = () => { const d = rollDie(20); const t = deathSave(s, p, ed, d); game.happen(t, `You rolled ${d}. ${t.say.join(" ")}`); };
	const src = $derived(ed === "2024" ? "XPHB" : "PHB");
	const conditions = $derived(db.all("condition").filter(c => c.source === src && c.name !== "Exhaustion"));
	/** Spells that need Concentration, by name. */
	const steadying = $derived([...new Set(s.spells.filter(x => x.ent.duration?.some((d: any) => d.concentration)).map(x => x.ent.name as string))].sort());
	const focusUid = $derived(p.focus ? s.spells.find(x => x.ent.name === p.focus)?.uid : undefined);
	const tired = $derived(tiredWords(db, ed));
	const inspiration = $derived(lookUp(db, ed, ed === "2024" ? "Heroic Inspiration" : "Inspiration")!);
	/** "a character can use a healing surge and spend up to half his or her Hit Dice", one after the other. */
	const surge = $derived(s.resources.find(r => r.id === "healing-surge"));
	let surging = $state(0);
	const diceAll = $derived(s.hitDice.reduce((n, h) => n + h.count, 0));
	function surgeDie (faces: number): void {
		const t = spendDie(s, p, ed, faces, rollDie(faces));
		if (t.play === p) return;
		surging++;
		game.happen({...t.play, uses: {...t.play.uses, "healing-surge": 1}}, `Healing surge: ${t.say[0]} Hit Points.`);
	}
	const drain = (by: number) => game.happen({...p, drained: Math.max(0, p.drained + by)});
</script>

<div class="hp" class:down={hp === 0}>
	<p class="now"><b>{hp}</b><span>of {max} <Term word="Hit Points">Hit Points</Term>{#if p.temp}<strong>+{p.temp} <Term word="Temporary Hit Points">temporary</Term></strong>{/if}</span></p>
	<div class="bar" aria-hidden="true"><i style:width="{max ? hp / max * 100 : 0}%"></i></div>
	{#if p.dead}
		<p class="fate">Your hero is dead.</p>
		<div class="act"><input type="number" min="1" placeholder="1" aria-label="Hit Points to come back with" bind:value={n}><button class="words" onclick={() => { game.happen(raise(s, p, ed, n ?? 1), "Welcome back."); n = null; }}>Brought back to life with this many Hit Points</button></div>
	{:else}
		<div class="act"><input type="number" min="0" placeholder="0" aria-label="How many Hit Points" bind:value={n}>
			<button class="words" disabled={!n} onclick={() => with_(x => damage(s, p, ed, x, crit))}>Damage</button>
			<button class="words" disabled={!n} onclick={() => with_(x => heal(s, p, ed, x))}>Healing</button>
			<button class="words" disabled={!n} onclick={() => with_(x => shield(p, x))}>Temporary</button></div>
		{#if hp === 0}
			{#if p.stable}<p class="fate">Unconscious, but <Term word="Stable">stable</Term>.</p>
			{:else}
				<p class="fate">Unconscious. <Term word="Death Saving Throw">Death Saving Throws</Term></p>
				<p class="saves"><span>Successes {#each {length: 3} as _, i}<i class:full={i < p.saves.ok}></i>{/each}</span><span>Failures {#each {length: 3} as _, i}<i class:full={i < p.saves.bad}></i>{/each}</span></p>
				<p class="act"><button class="words" onclick={roll}>Roll the d20</button><span class="soft">or tap what you rolled:</span><button class="words" onclick={() => save(1)}>1</button><button class="words" onclick={() => save(2)}>2 to 9</button><button class="words" onclick={() => save(10)}>10 to 19</button><button class="words" onclick={() => save(20)}>20</button></p>
				<p class="act"><button class="words" onclick={() => game.happen(steady(p), "Your hero is stable, but still unconscious.")}>Someone made me stable</button></p>
			{/if}
			<label class="crit"><input type="checkbox" bind:checked={crit}> The next damage is a Critical Hit</label>
		{/if}
	{/if}
</div>

<p class="quick"><span><Term word="Armor Class">Armor Class</Term> <Tap num={s.ac} title="Armor Class" /></span><span><Term word="Initiative">Initiative</Term> <Tap num={s.initiative} title="Initiative" plus /></span><span><Term word="Speed">Speed</Term> <Tap num={s.speed} title="Speed" /></span>{#each s.acOther as o}<span>Armor Class <Tap num={o.num} title="Armor Class, {o.label}" /> {o.label}</span>{/each}</p>

{#if surge && hp > 0 && hp < max && (surging ? surging < Math.floor(diceAll / 2) : !p.uses["healing-surge"])}<p class="act"><span class="soft">Healing surge, an action, up to {Math.floor(diceAll / 2)} Hit Dice:</span>{#each keyed(s.hitDice.filter(h => h.count > (p.dice[h.faces] ?? 0)), h => h.faces) as {one: h, nth} (nth)}<button class="words" onclick={() => surgeDie(h.faces)}>Roll a d{h.faces}</button>{/each}{#if surging}<button class="words" onclick={() => (surging = 0)}>That's enough</button>{/if}</p>{/if}
<div class="rows">
	{#each keyed(s.hitDice, h => h.faces) as {one: h, nth} (nth)}<div class="row"><span><Term word="Hit Dice">{ed === "2024" ? "Hit Point Dice" : "Hit Dice"}</Term>, d{h.faces}</span><Pips name="Hit Dice d{h.faces}" max={h.count} spent={Math.min(h.count, p.dice[h.faces] ?? 0)} onset={x => game.happen({...p, dice: {...p.dice, [h.faces]: x}})} /></div>{/each}
	<div class="row"><span><Term kind={inspiration.kind} uid={inspiration.uid}>{inspiration.name}</Term></span><button class="words" aria-pressed={p.inspired} onclick={() => game.happen({...p, inspired: !p.inspired})}>{p.inspired ? "ready, tap to use it" : "none, tap when you gain it"}</button></div>
	<div class="row"><span><Term word="Concentration">Concentration</Term></span>{#if p.focus}<span class="ends">{#if focusUid}<button class="link" onclick={() => game.read_("spell", focusUid)}>{p.focus}</button>{:else}{p.focus}{/if}<button class="words" onclick={() => game.happen({...p, focus: null}, `Concentration on ${p.focus} ends.`)}>end it</button></span>{:else}<button class="words" disabled={!steadying.length} aria-expanded={aiming} onclick={() => (aiming = !aiming)}>{steadying.length ? "on nothing" : "nothing needs it"}</button>{/if}</div>
	{#if aiming && !p.focus}<p class="pick">{#each steadying as x}<button class="link" onclick={() => { game.happen({...p, focus: x}); aiming = false; }}>{x}</button>{/each}</p>{/if}
	<div class="row"><span><Term word="Condition" >Conditions</Term></span><span class="ends">{#each keyed(p.conditions, c => c) as {one: c, nth} (nth)}{@const e = db.get("condition", c)}{#if e}<span class="on"><button class="link" onclick={() => game.read_("condition", c)}>{e.name}</button><button class="off" aria-label="{e.name} ends" onclick={() => game.happen(afflict(p, c))}>×</button></span>{/if}{/each}<button class="words" aria-expanded={naming} onclick={() => (naming = !naming)}>{naming ? "done" : p.conditions.length ? "add" : "none, add one"}</button></span></div>
	{#if naming}<p class="pick">{#each keyed(conditions.filter(c => !p.conditions.includes(c._uid)), c => c._uid) as {one: c, nth} (nth)}<button class="link" onclick={() => { game.happen(afflict(p, c._uid)); naming = false; }}>{c.name}</button>{/each}</p>{/if}
	<div class="row"><span><Term word="Exhaustion">Exhaustion</Term></span><span class="ends step"><button aria-label="One level of Exhaustion less" disabled={!p.tired} onclick={() => game.happen(tire(s, p, ed, p.tired - 1))}>−</button><b>{p.tired || "none"}</b><button aria-label="One level of Exhaustion more" disabled={p.tired >= 6 || p.dead} onclick={() => game.happen(tire(s, p, ed, p.tired + 1))}>+</button></span></div>
	{#if p.tired}<p class="soft tell">{#if ed === "2024"}Every d20 roll is {2 * p.tired} lower, and your Speed is {5 * p.tired} feet lower.{:else}<Rich text={tired.slice(0, p.tired).map(t => plain(t)).join(". ") + "."} />{/if} The numbers on this page don't include it.</p>{/if}
	{#if p.drained || hp > 0}<div class="row"><span>Maximum lowered by</span><span class="ends step"><button aria-label="Lower the maximum less" disabled={!p.drained} onclick={() => drain(-1)}>−</button><b>{p.drained || "nothing"}</b><button aria-label="Lower the maximum more" disabled={max < 1} onclick={() => drain(1)}>+</button></span></div>{/if}
</div>

<style>
	.hp { padding-bottom: 10px; border-bottom: 1px solid rgb(var(--line) / .5); }
	.now { display: flex; align-items: baseline; gap: 10px; }
	.now b { font: 700 58px/1 var(--title); color: var(--deep); }
	.now span { font-size: 18px; }
	.now strong { margin-left: 12px; color: var(--deep); }
	.bar { height: 7px; margin: 5px 0 9px; border: 1px solid var(--ink-soft); border-radius: 4px; overflow: hidden; }
	.bar i { display: block; height: 100%; background: linear-gradient(var(--deep), var(--deep-dark)); transition: width .3s var(--ease); }
	.act { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; }
	.act .words { padding-inline: 0; }
	input[type="number"] { width: 74px; height: auto; text-align: center; background: rgb(var(--field) / .45); border: 0; border-bottom: 1.5px solid var(--ink-soft); padding: 4px; font: 700 21px/1 var(--title); color: var(--ink); appearance: textfield; }
	input::-webkit-inner-spin-button { display: none; }
	input[type="checkbox"] { accent-color: var(--deep); width: 16px; height: 16px; }
	.crit { display: flex; align-items: center; gap: 8px; font-size: 15px; font-style: italic; color: var(--ink-soft); margin-top: 4px; }
	.fate { font: 700 20px/1.2 var(--title); color: var(--deep); margin-top: 8px; }
	.saves { display: flex; gap: 26px; margin: 5px 0; font-size: 16px; }
	.saves i { display: inline-block; width: 13px; height: 13px; border-radius: 50%; border: 1.4px solid var(--ink-soft); margin-left: 5px; vertical-align: -1px; }
	.saves .full { background: var(--deep); border-color: var(--deep-dark); }
	.quick { display: flex; flex-wrap: wrap; gap: 2px 18px; padding: 8px 0; font-size: 16px; border-bottom: 1px solid rgb(var(--line) / .28); }
	.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 33px; border-bottom: 1px solid rgb(var(--line) / .2); font-size: 16.5px; }
	.row > .words { padding: 0; }
	.ends { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: flex-end; gap: 0 12px; text-align: right; }
	.ends .words { padding: 0; }
	.on { white-space: nowrap; }
	.off { width: 20px; text-align: center; color: var(--ink-soft); }
	.off:hover { color: var(--deep); }
	.step { align-items: center; }
	.step b { font: 700 18px/1 var(--title); min-width: 22px; text-align: center; }
	.step button { width: 22px; height: 22px; border-radius: 50%; text-align: center; line-height: 1; border: 1px solid var(--ink-faint); color: var(--ink-soft); }
	.step button:hover:not(:disabled) { color: var(--deep); border-color: var(--deep); }
	.step button:disabled { opacity: .35; }
	.pick { display: flex; flex-wrap: wrap; gap: 2px 14px; padding: 6px 0 8px; font-size: 16px; }
	.soft { font-style: italic; color: var(--ink-soft); }
	.tell { font-size: 15px; line-height: 1.3; padding: 4px 0 6px; }
</style>
