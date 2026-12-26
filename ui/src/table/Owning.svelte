<script lang="ts">
	// "Make your own": one form for everything a player can choose. What it says is read on the right, as if it stood in the book.
	import {fade} from "svelte/transition";
	import {answersOf, bringOver, entryKind, renameOwn, type Own, type OwnPart} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {formOf, things, untouched, type Field} from "../lib/forms.ts";
	import {game} from "../lib/game.svelte.ts";
	import Reading from "../text/Reading.svelte";
	import Gains from "./Gains.svelte";
	import Seek from "./Seek.svelte";

	let {tag}: {tag: string} = $props();
	const db = game.db!, hero = $derived(game.hero!);
	const o = $derived(game.ownOf(tag));
	// Undone on the way
	$effect(() => { if (!o) game.owning = null; });
	const form = $derived(o && formOf(o.kind, db, hero));
	const base = $derived(o?.like ? db.get(entryKind(o.kind), o.like) : undefined);
	/** The answers as they stand: what was said here, or else what the book's entry says. */
	const f = $derived<Record<string, any>>(o ? {...(base ? answersOf(o.kind, base) : {}), ...o.f} : {});
	const fields = $derived(form?.fields.filter(x => (!x.show || x.show(o?.kind === "item" ? {what: "G", ...f} : f)) && !(base && x.k === "what")) ?? []);
	const ent = $derived.by(() => { void hero; return o ? db.all(entryKind(o.kind)).find(e => e._mine === tag) : undefined; });
	const others = $derived(o && game.owning?.fresh && untouched(o) ? game.heroes.filter(h => h.id !== hero.id).flatMap(h => (h.own ?? []).filter(x => x.kind === o.kind && x.name.trim()).map(x => ({h, x}))) : []);

	const change = (g: (o: Own) => void, typing = "") => game.changeOwn(tag, g, typing);
	/** Answers that belong together are written down together, so that none of them falls back to its usual value. */
	const PAIRS = [["v", "s", "m"], ["lasts", "focus"], ["range", "feet"], ["speed", "fly", "swim", "climb", "burrow"], ["martial", "dice", "damage", "props", "two", "mastery"], ["ac", "strength", "stealth"]];
	const set = (k: string, v: any, typing = "") => { const mates = base ? PAIRS.find(p => p.includes(k)) ?? [] : [], now = $state.snapshot(f); change(x => { for (const m of mates) if (x.f[m] == null && now[m] != null) x.f[m] = now[m]; if (v == null || v === "") delete x.f[k]; else x.f[k] = v; }, typing); };
	const flip = (k: string, v: any, max = 99) => { const l: any[] = f[k] ?? []; set(k, l.includes(v) ? l.filter(x => x !== v) : [...l.slice(l.length >= max ? 1 : 0), v]); };
	/** Kept as typed until the field is left, even while it makes no sense yet. */
	let typing = $state<{k: string; v: string} | null>(null);
	const wrong = $derived(typing?.v.trim() && fields.some(x => x.t === "words" && x.k === typing!.k && x.fits && !x.fits.test(typing!.v.trim())) ? typing.k : "");
	function write (x: Field & {t: "words"}, v: string): void { typing = {k: x.k, v}; if (!v.trim() || !x.fits || x.fits.test(v.trim())) set(x.k, v.trim() ? v : null, x.k); }

	/** What the number beside each part counts: a level, or the group's own score. */
	const counted = $derived(form?.parts?.levels ? (form.parts.by ? form.parts.by(f) : "Level") : null), most = $derived(form?.parts?.max ?? 20), least = $derived(form?.parts?.by ? 0 : 1);
	let part = $state<string | null>(null);
	const parts = $derived(o?.parts ?? []);
	const inPart = (id: string, g: (p: OwnPart) => void, typing = "") => change(x => g(x.parts!.find(p => p.id === id)!), typing && `${id}:${typing}`);
	function addPart (): void { let n = 1; while (parts.some(p => p.id === `p${n}`)) n++; const id = `p${n}`, last = parts.at(-1)?.at ?? form!.parts!.start; change(x => { x.parts = [...(x.parts ?? []), {id, name: "", ...(form!.parts!.levels && last ? {at: last} : {})}]; }); part = id; }
	const bring = (own: Own[], from: string) => { const got = bringOver(own, from, (hero.own ?? []).filter(x => x.tag !== tag)), at = o!.f.at; game.change(c => { c.own = got.own; if (at) c.own.find(x => x.tag === got.tag)!.f.at = at; }); game.owning = {...game.owning!, tag: got.tag, fresh: false}; };
	const WHATS = [["trait", "Trait"], ["action", "Action"], ["bonus", "Bonus Action"], ["reaction", "Reaction"]];
</script>

<svelte:window onkeydown={e => { if (e.key === "Escape" && !game.covered) game.closeOwn(); }} />

{#snippet field(x: Field)}
	{#if x.t === "step"}
		{@const start = typeof x.start === "function" ? x.start(f) : x.start}
		{@const v = Number(f[x.k] ?? start)}
		<div class="line"><span>{x.label}</span><span class="step"><button aria-label="{x.label}: less" disabled={v <= x.low} onclick={() => set(x.k, Math.max(x.low, v - (x.by ?? 1)))}>−</button>
			{#if x.none && v === x.low}<b>{x.none}</b>{:else}<input type="number" aria-label={x.label} value={v} onchange={e => { const n = e.currentTarget.valueAsNumber, to = Number.isFinite(n) ? Math.min(x.high, Math.max(x.low, n)) : start; e.currentTarget.value = String(to); set(x.k, to); }}>{/if}
			<button aria-label="{x.label}: more" disabled={v >= x.high} onclick={() => set(x.k, Math.min(x.high, v + (x.by ?? 1)))}>+</button></span>{#if x.note}<small>{x.note}</small>{/if}</div>
	{:else if x.t === "pick"}
		<label class="line"><span>{x.label}</span><select aria-label={x.label} value={f[x.k] ?? (base && f[x.k] === undefined && !x.none ? "" : x.start ?? "")} onchange={e => set(x.k, e.currentTarget.value || null)}>{#if x.none}<option value="">{x.none}</option>{:else if base && f[x.k] === undefined}<option value="">as in the book</option>{/if}{#each x.of as [v, t]}<option value={v}>{t}</option>{/each}</select>{#if x.note}<small>{x.note}</small>{/if}</label>
	{:else if x.t === "yes"}
		{@const on = !!(f[x.k] ?? x.start)}
		<div class="line"><span>{x.label}</span><button class="words" aria-pressed={on} aria-label="{x.label}: {on ? "yes" : "no"}" onclick={() => set(x.k, !on)}>{on ? "yes" : "no"}</button></div>
	{:else if x.t === "words"}
		<label class="line"><span>{x.label}</span><input class="field" type="text" autocomplete="off" spellcheck="false" maxlength="80" placeholder={x.hold} value={typing?.k === x.k ? typing.v : f[x.k] ?? ""} aria-invalid={wrong === x.k || undefined} oninput={e => write(x, e.currentTarget.value)} onblur={() => (typing = null)}></label>
		{#if wrong === x.k}<p class="hint">{x.hint}</p>{/if}
	{:else if x.t === "say"}
		<label class="say"><span>{x.label}</span><textarea rows="2" placeholder={x.hold} value={f[x.k] ?? ""} oninput={e => set(x.k, e.currentTarget.value || null, x.k)}></textarea></label>
	{:else if x.t === "many" || x.t === "levels"}
		{@const l = f[x.k] ?? []}
		<div class="many"><p>{x.label}{#if x.note}<small>{x.note}</small>{/if}</p><div class={["props", x.t === "levels" && "nums"]}>{#each keyed(x.t === "many" ? x.of : Array.from({length: 20}, (_, i) => [i + 1, String(i + 1)] as const), ([v, t]) => v) as {one: [v, t], nth} (nth)}<button class={["prop", l.includes(v) && "on"]} aria-pressed={l.includes(v)} aria-label={x.t === "levels" ? `${x.label}: ${t}` : t} onclick={() => flip(x.k, v, x.t === "many" ? x.max : 20)}><span class="mark" aria-hidden="true"></span>{t}</button>{/each}</div></div>
	{:else if x.t === "seek"}
		<div class="line top"><span>{x.label}</span><Seek of={x.of} hold={x.hold} label={x.label} value={f[x.k]} onpick={id => set(x.k, id || null)} /></div>
	{:else}
		{@const l = f[x.k] ?? []}
		<div class="many"><p>{x.label}</p>
			{#each keyed(l, v => typeof v === "string" ? v : v.uid) as {one: v, nth}, i (nth)}
				{@const id = typeof v === "string" ? v : v.uid}
				<div class="line got"><b>{x.of().find(t => t.id === id)?.label ?? id}</b>{#if x.levels}<label class="soft">from level <input class="num" type="number" min="1" max="20" aria-label="From level" value={v.at} onchange={e => { const at = Math.min(20, Math.max(1, Math.round(e.currentTarget.valueAsNumber) || 1)); e.currentTarget.value = String(at); set(x.k, l.map((y: any, j: number) => (j === i ? {...y, at} : y))); }}></label>{/if}<button class="words" onclick={() => set(x.k, l.filter((_: any, j: number) => j !== i))}>take away</button></div>
			{/each}
			<Seek of={x.of} hold={x.hold} label={x.label} onpick={id => { if (!l.some((v: any) => (v.uid ?? v) === id)) set(x.k, [...l, x.levels ? {at: l.at(-1)?.at ?? 3, uid: id} : id]); }} />
		</div>
	{/if}
{/snippet}

{#if o && form}
	<div class="over" in:fade={{duration: game.still ? 0 : 160}}>
		<div class="book" role="dialog" aria-label="Make {form.a}">
			<div class="leaf paper">
				<h2>Make {form.a}</h2>
				<div class="scroll list">
					<!-- svelte-ignore a11y_autofocus -->
					<input class="name" type="text" autocomplete="off" maxlength="80" placeholder={form.hold} aria-label="Name" value={o.name} autofocus={!o.name} oninput={e => { const v = e.currentTarget.value; game.changeOwn(tag, (x, c) => renameOwn(c, db, x, v), "name"); }}>
					{#if form.like}<div class="line top"><span>Start from</span><Seek of={() => things(db, hero, form.like!, e => !e._mine)} hold="One in the book, if you like" label="Start from" value={o.like} onpick={id => change(x => { if (id) { x.like = id; delete x.f.what; } else delete x.like; })} /></div>{/if}
					{#each keyed(others, ({h, x}) => h.id + x.tag) as {one: {h, x}, nth} (nth)}<p class="soft">Made for {h.name || "another hero"}: {x.name}. <button class="link" onclick={() => bring(h.own!, x.tag)}>Use it here too</button></p>{/each}
					<label class="say"><span>{form.say}</span><textarea rows="3" placeholder={form.sayHold} value={o.text ?? ""} oninput={e => { const v = e.currentTarget.value; change(x => { x.text = v; }, "text"); }}></textarea></label>
					{#each keyed(fields, x => x.k) as {one: x, nth} (nth)}{@render field(x)}{/each}
					{#if form.gains}<Gains title={form.gains} gains={o.gains ?? []} levels={o.kind !== "item"} change={(g, t) => change(x => { x.gains ??= []; g(x.gains); }, t && `gain:${t}`)} />{/if}
					{#if form.parts}
						<h3>{form.parts.title}</h3>
						{#each keyed(parts, p => p.id) as {one: p, nth} (nth)}
							{#if part === p.id}
								<div class="part">
									<input class="field big" type="text" maxlength="80" placeholder={form.parts.hold} aria-label="Name of this part" value={p.name} oninput={e => { const v = e.currentTarget.value; inPart(p.id, y => { y.name = v; }, "name"); }}>
									{#if counted}<label class="line"><span>From {counted.toLowerCase()}</span><input class="num" type="number" min={least} max={most} value={p.at ?? least} onchange={e => { const v = Math.min(most, Math.max(least, Math.round(e.currentTarget.valueAsNumber) || least)); e.currentTarget.value = String(v); inPart(p.id, y => { y.at = v; }); }}></label>{/if}
									{#if form.parts.attack}
										<label class="line"><span>It is a</span><select aria-label="Kind of part" value={p.what ?? "trait"} onchange={e => { const v = e.currentTarget.value as OwnPart["what"]; inPart(p.id, y => { y.what = v; }); }}>{#each WHATS as [v, t]}<option value={v}>{t}</option>{/each}</select></label>
										{#if (p.what ?? "trait") !== "trait"}<div class="line"><span>As an attack</span><input class="num" type="number" min="-5" max="30" placeholder="+4" aria-label="Attack bonus" value={p.hit ?? ""} onchange={e => { const v = e.currentTarget.valueAsNumber; inPart(p.id, y => { if (Number.isFinite(v)) y.hit = v; else delete y.hit; }); }}><small>to hit</small><input class="num wide" type="text" placeholder="1d6 + 2" aria-label="Damage dice" value={p.dice ?? ""} onchange={e => { const v = e.currentTarget.value.trim(); inPart(p.id, y => { if (/^\d{0,2}d\d+( ?[+-] ?\d+)?$/i.test(v)) y.dice = v; else { delete y.dice; } }); if (!/^\d{0,2}d\d+( ?[+-] ?\d+)?$/i.test(v)) e.currentTarget.value = ""; }}><select aria-label="Kind of damage" value={p.damage ?? "Bludgeoning"} onchange={e => { const v = e.currentTarget.value; inPart(p.id, y => { y.damage = v; }); }}>{#each KINDS as k}<option value={k}>{k}</option>{/each}</select></div>{/if}
									{/if}
									<textarea rows="3" placeholder="What does it do?" aria-label="What does this part do?" value={p.text ?? ""} oninput={e => { const v = e.currentTarget.value; inPart(p.id, y => { y.text = v; }, "text"); }}></textarea>
									{#if !form.parts.attack}<Gains title="What it changes" gains={p.gains ?? []} change={(g, t) => inPart(p.id, y => { y.gains ??= []; g(y.gains); }, t && `gain:${t}`)} />{/if}
									<p class="ends"><button class="words" onclick={() => { change(x => { x.parts = x.parts!.filter(y => y.id !== p.id); }); part = null; }}>Take it away</button><button class="words" onclick={() => (part = null)}>Fold it up</button></p>
								</div>
							{:else}<button class="line row" onclick={() => (part = p.id)}><b>{p.name.trim() || "Without a name"}</b>{#if counted}<small>{counted.toLowerCase()} {p.at ?? least}</small>{/if}</button>{/if}
						{/each}
						<button class="words add" onclick={addPart}>Add {form.parts.one}</button>
					{/if}
				</div>
			</div>
			<div class="leaf paper right"><div class="scroll text">
				{#if ent}<Reading kind={entryKind(o.kind)} uid={ent._uid} small mine />{:else}<p class="soft">Say which class it belongs to, and it appears here.</p>{/if}
				{#if form.gains || form.parts && !form.parts.attack}<p class="soft foot">Your words are shown on the sheet. The program counts what you add as an effect.</p>{/if}
			</div></div>
		</div>
		<div class="under">{#if !game.owning?.fresh}<button class="words" onclick={() => game.dropOwn(tag)}>Throw it away</button>{/if}<button class="plate" onclick={() => game.closeOwn()}>Done</button></div>
	</div>
{/if}

<script module lang="ts">
	import {DAMAGE_TYPES, cap} from "../../../engine/index.ts";
	const KINDS = DAMAGE_TYPES.map(cap);
</script>

<style>
	.over { position: fixed; inset: 0; z-index: 85; display: flex; flex-direction: column; align-items: center; gap: 16px; background: rgb(var(--cloth) / .92); padding: 30px 36px 22px; }
	.book { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / repeat(2, minmax(0, 1fr)); max-width: 1060px; width: 100%; }
	.leaf { min-height: 0; display: flex; flex-direction: column; padding: 20px 0 12px; border-radius: 5px 0 0 5px; }
	.right { border-radius: 0 5px 5px 0; }
	.scroll { flex: 1; min-height: 0; }
	.list { padding: 0 26px 14px; }
	.text { padding: 6px 30px 18px 34px; }
	h2 { font: 700 29px/1.1 var(--title); color: var(--deep); margin: 0 26px 4px; }
	h3 { font: 700 20px/1.2 var(--title); color: var(--deep); margin: 15px 0 1px; }
	.name { width: 100%; padding: 2px 2px 3px; margin-bottom: 4px; background: none; border: 0; border-bottom: 2px solid var(--ink-soft); font: 700 25px/1.2 var(--title); color: var(--ink); }
	.name::placeholder { font-weight: 400; }
	.soft, small { font-style: italic; color: var(--ink-soft); }
	small { font-size: 14.5px; }
	.line { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 34px; border-bottom: 1px solid rgb(var(--line) / .25); }
	.line > span:first-child { flex: none; width: 178px; }
	.line > small { margin-left: auto; text-align: right; }
	.top { align-items: baseline; padding-top: 5px; }
	.row b { flex: 1; }
	.row:hover { color: var(--deep); }
	.got b { flex: 1; font-weight: 500; }
	.field { flex: 1; min-width: 0; padding: 3px 4px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); color: var(--ink); font-weight: 700; }
	.big { width: 100%; font: 700 20px/1.2 var(--title); }
	input::placeholder, textarea::placeholder { color: var(--ink-faint); font-weight: 400; font-style: italic; }
	input:focus, select:focus, textarea:focus { outline: none; border-color: var(--deep); }
	.field[aria-invalid] { border-color: var(--red); }
	.hint { font-size: 14.5px; font-style: italic; color: var(--red); margin: 2px 0 4px; }
	select { min-width: 0; max-width: 100%; font: 500 16.5px/1.2 var(--text); color: var(--ink); background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); padding: 3px 2px; cursor: pointer; }
	option { background: var(--paper-light); color: var(--ink); }
	.step { display: inline-flex; align-items: center; }
	.step button { width: 26px; height: 26px; border-radius: 50%; text-align: center; border: 1px solid var(--ink-faint); line-height: 1; }
	.step button:hover:not(:disabled) { color: var(--deep); border-color: var(--deep); }
	.step button:disabled { opacity: .35; }
	.step b, .step input { width: 74px; text-align: center; font: 700 19px/1.3 var(--title); }
	.step input, .num { background: none; border: 0; border-bottom: 1.5px solid transparent; color: var(--ink); appearance: textfield; padding: 0; }
	.num { width: 42px; text-align: center; font: 700 17px/1.3 var(--title); border-color: var(--ink-faint); }
	.wide { width: 74px; }
	input::-webkit-inner-spin-button { display: none; }
	.many { padding: 6px 0 7px; border-bottom: 1px solid rgb(var(--line) / .25); }
	.many small { margin-left: 10px; }
	.props { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 1px 14px; padding-top: 2px; }
	.nums { grid-template-columns: repeat(10, 1fr); gap: 2px 6px; }
	.prop { display: inline-flex; align-items: center; gap: 7px; font-size: 16px; line-height: 1.35; }
	.prop:hover { color: var(--deep); }
	.mark { flex: none; width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid var(--ink-faint); }
	.on > .mark { border-color: var(--deep-dark); background: var(--deep); }
	.prop.on { font-weight: 700; }
	.say { display: block; margin-top: 8px; }
	textarea { width: 100%; margin-top: 3px; padding: 6px 8px; font: 400 16.5px/1.35 var(--text); color: var(--ink); background: rgb(var(--field) / .4); border: 1px solid var(--ink-faint); border-radius: 3px; resize: vertical; }
	.part { padding: 6px 0 4px 14px; margin: 4px 0; border-left: 3px solid var(--brass); }
	.ends { display: flex; justify-content: space-between; }
	.add { padding-left: 0; }
	.foot { margin-top: 16px; font-size: 15px; }
	.under { display: flex; align-items: center; justify-content: center; gap: 26px; }
</style>
