<script lang="ts">
	// What something homemade changes: one line per effect, each from a list, so the program knows exactly what to count.
	import {ABILITIES, ABILITY_NAME, gainKind, GAINS, gainReady, type Gain} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {among} from "../lib/forms.ts";
	import {game} from "../lib/game.svelte.ts";
	import {search} from "../lib/search.ts";
	import Seek from "./Seek.svelte";
	let {gains, change, title, levels = false}: {gains: Gain[]; change: (f: (l: Gain[]) => void, typing?: string) => void; title: string; /** Lines may start at a later level. */ levels?: boolean} = $props();
	const db = game.db!;
	let adding = $state(false), find = $state("");
	const found = $derived(search(find, GAINS, g => g.label));
	const groups = $derived(find ? [["", found.hits.slice(0, 9)] as const] : [...Map.groupBy(GAINS, g => g.group)]);
	function add (k: string): void {
		const kind = gainKind(k)!, choices = kind.of ? among(kind.of, db, game.hero!).pairs : undefined;
		change(l => { let n = 1; while (l.some(g => g.id === `g${n}`)) n++; l.push({k, id: `g${n}`, ...(kind.n ? {n: kind.n[2]} : {}), ...(kind.any ? {of: "any"} : choices ? {of: choices[0][0]} : {})}); });
		adding = false; find = "";
	}
	const set = (i: number, f: (g: Gain) => void, typing = "") => change(l => f(l[i]), typing && `${gains[i].id}:${typing}`);
	const GROWS: [string, string][] = [["pb", "Proficiency Bonus"], ["level", "Level"], ["half", "Half the level"], ...ABILITIES.map((a): [string, string] => [a, ABILITY_NAME[a]])];
</script>

<h3>{title}</h3>
{#each keyed(gains, g => g.id) as {one: g, nth}, i (nth)}
	{@const k = gainKind(g.k)}
	{#if k}
		{@const of = k.of ? among(k.of, db, game.hero!) : undefined}
		<div class={["gain", !gainReady(g) && "open"]}>
			<p><b>{k.label}</b><button class="words" aria-label="Take away: {k.label}" onclick={() => change(l => { l.splice(i, 1); })}>take away</button></p>
			<div class="parts">
				{#if of?.pairs}<select aria-label={k.label} value={g.of ?? ""} onchange={e => { const v = e.currentTarget.value; set(i, x => { x.of = v; }); }}>{#if k.any}<option value="any">Your choice</option>{/if}{#each of.pairs as [v, t]}<option value={v}>{t}</option>{/each}</select>
				{:else if of?.things}
					{#if k.any && g.of === "any"}<button class="words" onclick={() => set(i, x => { delete x.of; })}>your choice (name one instead)</button>
					{:else}<Seek of={of.things} hold="Search" label={k.label} value={g.of} onpick={id => set(i, x => { x.of = id; })} onclear={() => set(i, x => { delete x.of; })} />{#if k.any && !g.of}<button class="words" onclick={() => set(i, x => { x.of = "any"; })}>your choice</button>{/if}{/if}
				{/if}
				{#if k.n && !g.per && !(k.any && g.of !== "any" && ["skill", "expert", "tool", "language"].includes(g.k))}
					<span class="step"><button aria-label="{k.label}: less" disabled={(g.n ?? k.n[2]) <= k.n[0]} onclick={() => set(i, x => { x.n = Math.max(k.n![0], (x.n ?? k.n![2]) - (k.n![3] ?? 1)); })}>−</button><input type="number" aria-label="{k.label}: how much" min={k.n[0]} max={k.n[1]} value={g.n ?? k.n[2]} onchange={e => { const v = e.currentTarget.valueAsNumber, to = Number.isFinite(v) ? Math.round(Math.min(k.n![1], Math.max(k.n![0], v))) : k.n![2]; e.currentTarget.value = String(to); set(i, x => { x.n = to; }); }}><button aria-label="{k.label}: more" disabled={(g.n ?? k.n[2]) >= k.n[1]} onclick={() => set(i, x => { x.n = Math.min(k.n![1], (x.n ?? k.n![2]) + (k.n![3] ?? 1)); })}>+</button>{#if k.unit}<small>{k.unit}</small>{/if}</span>
				{/if}
				{#if k.grows}<select aria-label="{k.label}: follows" value={g.per ?? ""} onchange={e => { const v = e.currentTarget.value; set(i, x => { if (v) x.per = v; else delete x.per; }); }}><option value="">always the same</option>{#each GROWS as [v, t]}<option value={v}>{g.k === "uses" ? "" : "+ "}{t}</option>{/each}</select>{/if}
				{#if k.rest && !(g.k === "spell" && g.n === 0)}<select aria-label="{k.label}: back after" value={g.back ?? "Long Rest"} onchange={e => { const v = e.currentTarget.value as Gain["back"]; set(i, x => { x.back = v; }); }}><option value="Long Rest">per Long Rest</option><option value="Short or Long Rest">per Short or Long Rest</option></select>{/if}
				{#if k.group === "Magic" && !["slot", "spellhit", "spelldc"].includes(g.k)}<select aria-label="{k.label}: cast with" value={g.with ?? ""} onchange={e => { const v = e.currentTarget.value; set(i, x => { if (v) x.with = v; else delete x.with; }); }}><option value="">cast like your other spells</option>{#each ABILITIES as a}<option value={a}>cast with {ABILITY_NAME[a]}</option>{/each}</select>{/if}
				{#if k.text}<input class="field" type="text" maxlength="160" placeholder={k.text} aria-label="{k.label}: words" value={g.text ?? ""} oninput={e => { const v = e.currentTarget.value; set(i, x => { x.text = v; }, "text"); }}>{/if}
				{#if levels}<label class="at">from level <input type="number" min="1" max="20" aria-label="{k.label}: from level" value={g.at ?? 1} onchange={e => { const v = Math.min(20, Math.max(1, Math.round(e.currentTarget.valueAsNumber) || 1)); e.currentTarget.value = String(v); set(i, x => { if (v > 1) x.at = v; else delete x.at; }); }}></label>{/if}
			</div>
		</div>
	{/if}
{/each}
{#if adding}
	<div class="menu">
		<!-- svelte-ignore a11y_autofocus -->
		<input class="field" type="text" placeholder="Search {GAINS.length} effects" aria-label="Search the effects" bind:value={find} autofocus onkeydown={e => { if (e.key === "Enter" && find && found.hits[0]) add(found.hits[0].k); if (e.key === "Escape") { e.stopPropagation(); adding = false; find = ""; } }}>
		{#each keyed(groups, ([name, list]) => name) as {one: [name, list], nth} (nth)}{#if name}<h4>{name}</h4>{/if}<div class="kinds">{#each keyed(list, g => g.k) as {one: g, nth} (nth)}<button onclick={() => add(g.k)}>{g.label}</button>{/each}</div>{/each}
		<button class="words" onclick={() => { adding = false; find = ""; }}>Not now</button>
	</div>
{:else}<button class="words add" onclick={() => (adding = true)}>Add an effect</button>{/if}

<style>
	h3 { font: 700 20px/1.2 var(--title); color: var(--deep); margin: 15px 0 1px; }
	h4 { font: 700 17px/1.2 var(--title); color: var(--deep); margin: 8px 0 1px; }
	.gain { padding: 5px 0 6px; border-bottom: 1px solid rgb(var(--line) / .25); }
	.gain p { display: flex; justify-content: space-between; align-items: baseline; }
	.gain b { font-weight: 700; font-size: 16.5px; }
	.gain .words, .at, small { font-size: 14.5px; }
	.parts { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; }
	.parts:empty { display: none; }
	select { max-width: 100%; font: 500 16px/1.2 var(--text); color: var(--ink); background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); padding: 3px 2px; cursor: pointer; }
	option { background: var(--paper-light); color: var(--ink); }
	.field { flex: 1; min-width: 160px; width: 100%; padding: 3px 4px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); color: var(--ink); }
	.field::placeholder { color: var(--ink-faint); font-style: italic; }
	.field:focus, select:focus, .step input:focus, .at input:focus { outline: none; border-color: var(--deep); }
	.step { display: inline-flex; align-items: center; }
	.step button { width: 25px; height: 25px; border-radius: 50%; text-align: center; border: 1px solid var(--ink-faint); line-height: 1; }
	.step button:hover:not(:disabled) { color: var(--deep); border-color: var(--deep); }
	.step button:disabled { opacity: .35; }
	.step input, .at input { width: 58px; text-align: center; background: none; border: 0; border-bottom: 1.5px solid transparent; font: 700 18px/1 var(--title); color: var(--ink); appearance: textfield; }
	.at input { width: 34px; border-color: var(--ink-faint); }
	input::-webkit-inner-spin-button { display: none; }
	.at, small { font-style: italic; color: var(--ink-soft); }
	small { margin-left: 6px; }
	.menu { padding: 8px 12px 6px; margin-top: 6px; border-left: 3px solid var(--brass); }
	.kinds { columns: 2 170px; column-gap: 18px; }
	.kinds button { display: block; width: 100%; padding: 2px 4px 3px; border-radius: 4px; font-size: 16px; line-height: 1.25; break-inside: avoid; }
	.kinds button:hover, .kinds button:focus-visible { background: rgb(var(--line) / .16); }
	.add { padding-left: 0; }
</style>
