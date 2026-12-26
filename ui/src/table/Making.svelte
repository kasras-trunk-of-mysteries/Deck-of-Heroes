<script lang="ts">
	// One piece of gear as the Dungeon Master made it: another name, other dice, a bonus. Whatever is left alone stays as the book has it.
	import {fade} from "svelte/transition";
	import {bookOf, DAMAGE, damageText, diceOf, isArmor, isShield, isWeapon, plain, signed, type Made} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import Reading from "../text/Reading.svelte";
	import Term from "../text/Term.svelte";

	let {id}: {id: string} = $props();
	const db = game.db!;
	const sheet = $derived(game.sheet!);
	const g = $derived(game.gearAt(id));
	const base = $derived(g?.ent ? db.need("item", g.uid) : undefined);
	const book = $derived(base ? bookOf(base) : undefined), now = $derived(g?.ent ? bookOf(g.ent) : undefined);
	const m = $derived<Made>(g?.made ?? {});
	const armored = $derived(!!base && (isArmor(base) || isShield(base)));
	const close = () => (game.making = null);
	// Undone, or dropped on the way
	$effect(() => { if (!g?.ent) close(); });

	/** How many lie in this stack. With one of them changed, that one is counted apart. */
	const many = $derived(g ? sheet.gear.filter(x => x.id.replace("*", "") === id).reduce((n, x) => n + x.qty, 0) : 0);
	let one = $state(false);
	$effect(() => { if (g?.made) one = !!g.made.one; });
	const set = (f: (m: Made) => void, tag = "") => game.remake(id, x => { f(x); if (one) x.one = true; else delete x.one; }, tag);

	/** What is being typed right now, kept as typed until the field is left. */
	let typing = $state<{k: string; v: string} | null>(null);
	type Words = "name" | "text" | "dice" | "two" | "more" | "range" | "weight";
	const fits: Partial<Record<Words, (v: string) => boolean>> = {dice: v => !!diceOf(v), two: v => !!diceOf(v), more: v => !!diceOf(v), range: v => /^\d+(\/\d+)?$/.test(v.trim()), weight: v => /^\d+(\.\d+)?$/.test(v.trim())};
	const HINT: Partial<Record<Words, string>> = {dice: "Write dice like 1d8 or 2d6.", two: "Write dice like 1d10 or 2d6.", more: "Write dice like 1d6, or a number.", range: "Write feet like 20/60.", weight: "Write pounds like 3 or 1.5."};
	const wrong = $derived(typing && typing.v.trim() && fits[typing.k as Words] && !fits[typing.k as Words]!(typing.v) ? typing.k : "");
	function type (k: Words, v: string): void {
		typing = {k, v};
		if (v.trim() && fits[k] && !fits[k]!(v)) return;
		set(x => { if (!v.trim()) delete x[k]; else if (k === "weight") x.weight = Number(v); else x[k] = v; if (k === "more" && v.trim()) x.moreType ??= x.type ?? book!.type ?? "F"; }, k);
	}
	const written = (k: Words): string => (typing?.k === k ? typing.v : m[k] == null ? "" : String(m[k]));

	const PROPS: [string, string][] = [["F", "Finesse"], ["H", "Heavy"], ["L", "Light"], ["R", "Reach"], ["T", "Thrown"], ["2H", "Two-Handed"], ["V", "Versatile"], ["A", "Ammunition"], ["LD", "Loading"]];
	const ranged = $derived(/^R/.test(base?.type ?? ""));
	const traits = $derived(PROPS.filter(([p]) => now?.props.includes(p) || book?.props.includes(p) || !(ranged ? ["F", "R", "V"] : ["A", "LD"]).includes(p)));
	// Two hands and "one or two hands" can't both be true
	const flip = (p: string) => set(x => { const l = now!.props; x.props = l.includes(p) ? l.filter(q => q !== p) : [...l.filter(q => !(p === "V" && q === "2H" || p === "2H" && q === "V")), p]; });
	type Gift = keyof NonNullable<Made["gives"]>;
	const GIFTS = $derived<[Gift, string, number][]>([...(armored && !book?.gives?.ac ? [] : [["ac", armored ? "Bonus to Armor Class" : "Armor Class", 1] as [Gift, string, number]]), ["saves", "Saving throws", 1], ["checks", "Ability checks", 1], ["spellAttack", "Spell attacks", 1], ["spellDc", "Spell save DC", 1], ["speed", "Speed in feet", 5]]);
	const gift = (k: Gift): number => m.gives?.[k] ?? book?.gives?.[k] ?? 0;
	const given = $derived(GIFTS.some(([k]) => gift(k)));

	const attack = $derived(g && sheet.attacks.find(a => a.id === g.key));
	const hits = $derived([...Map.groupBy(attack?.damage ?? [], d => `${damageText(d)} ${d.type}${d.more ? ` + ${d.more}` : ""}${d.when ? `, ${d.when}` : ""}`)].map(([t, l]) => ({t, how: l.map((d, i) => (i ? d.label.toLowerCase() : d.label)).join(" or ")})));
	const worn = $derived(!!g && armored && sheet.ac.parts.some(p => p.src?.uid === g.key));
	const need = $derived(g && sheet.attunement.items.find(a => a.uid === g.key));
</script>

<svelte:window onkeydown={e => { if (e.key === "Escape" && !game.covered && !game.owning) close(); }} />

{#snippet words(k: Words, label: string, hold: string, note = "")}
	<label class="line"><span>{label}</span><input class={["field", k !== "name" && "short"]} type="text" autocomplete="off" spellcheck="false" maxlength={k === "name" ? 80 : 9} placeholder={hold} value={written(k)} aria-invalid={wrong === k || undefined} oninput={e => type(k, e.currentTarget.value)} onblur={() => (typing = null)}>{#if note}<small>{note}</small>{/if}</label>
	{#if wrong === k}<p class="hint">{HINT[k]}</p>{/if}
{/snippet}
{#snippet kind(k: "type" | "moreType", label: string, value: string | undefined)}
	<select aria-label={label} {value} onchange={e => { const v = e.currentTarget.value; set(x => { x[k] = v; }); }}>{#each Object.entries(DAMAGE) as [c, n]}<option value={c}>{n}</option>{/each}</select>
{/snippet}
{#snippet step(label: string, value: number, was: number, to: (n: number) => void, show: string, wasText: string, by = 1, low = -99, high = 99)}
	<div class="line"><span>{label}</span><span class="step"><button aria-label="{label}: less" disabled={value <= low} onclick={() => to(value - by)}>−</button><b class={{dm: value !== was}}>{show}</b><button aria-label="{label}: more" disabled={value >= high} onclick={() => to(value + by)}>+</button></span><small>{value === was ? "" : `book: ${wasText}`}</small></div>
{/snippet}
{#snippet yes(label: string, on: boolean, was: boolean, flip: () => void)}
	<div class="line"><span>{label}</span><button class="words" aria-pressed={on} aria-label="{label}: {on ? "yes" : "no"}" onclick={flip}>{on ? "yes" : "no"}</button><small>{on === was ? "" : `book: ${was ? "yes" : "no"}`}</small></div>
{/snippet}

{#if g?.ent && base && book && now}
	<div class="over" in:fade={{duration: game.still ? 0 : 160}}>
		<div class="book" role="dialog" aria-label="Change {g.name}">
			<div class="leaf paper">
				<h2>{base.name}</h2>
				<p class="soft top">What did your DM change? Whatever you leave alone stays as in the book.</p>
				<div class="scroll list">
					{@render words("name", "Name", base.name)}
					{#if many > 1}<div class="line"><span>Your hero has {many}</span><span class="pick"><button class={["words", !one && "on"]} aria-pressed={!one} onclick={() => { one = false; set(() => {}); }}>change all</button><button class={["words", one && "on"]} aria-pressed={one} onclick={() => { one = true; set(() => {}); }}>only one</button></span></div>{/if}
					{#if isWeapon(base)}
						<h3>Attack</h3>
						{@render step("Added to hit", now.hit, book.hit, n => set(x => { x.hit = n; }), signed(now.hit), signed(book.hit))}
						{@render step("Added to damage", now.damage, book.damage, n => set(x => { x.damage = n; }), signed(now.damage), signed(book.damage))}
						<div class="pair">{@render words("dice", "Damage", book.dice ?? "none")}{@render kind("type", "Kind of damage", now.type)}</div>
						{#if now.props.includes("V")}{@render words("two", "In two hands", book.two ?? now.dice ?? "", (m.dice || m.type) && !m.two && book.two ? `still the book's ${book.two}` : "")}{/if}
						<div class="pair">{@render words("more", "Extra damage", "none")}{#if m.more}{@render kind("moreType", "Kind of extra damage", m.moreType)}{/if}</div>
						{@render step("Critical Hit on", now.crit!, book.crit!, n => set(x => { x.crit = n; }), now.crit === 20 ? "20" : `${now.crit} to 20`, book.crit === 20 ? "20" : `${book.crit} to 20`, 1, 2, 20)}
						{#if ranged || now.props.includes("T")}{@render words("range", "Range in feet", book.range ?? "20/60")}{/if}
						<p class="props">{#each keyed(traits, ([p, name]) => p) as {one: [p, name], nth} (nth)}<button class={["prop", now.props.includes(p) && "on"]} aria-pressed={now.props.includes(p)} onclick={() => flip(p)}><span class="mark" aria-hidden="true"></span>{name}</button>{/each}</p>
					{/if}
					{#if armored}
						<h3>Protection</h3>
						{@render step("Armor Class", now.ac ?? 0, book.ac ?? 0, n => set(x => { x.ac = n; }), isShield(base) ? signed(now.ac ?? 0) : String(now.ac ?? 0), isShield(base) ? signed(book.ac ?? 0) : String(book.ac ?? 0), 1, 0)}
						{#if isArmor(base)}
							{@render step("Strength needed", now.strength ?? 0, book.strength ?? 0, n => set(x => { x.strength = n < 10 && n < (now.strength ?? 0) ? 0 : Math.max(n, 10); }), now.strength ? String(now.strength) : "none", book.strength ? String(book.strength) : "none", 1, 0, 30)}
							{@render yes("Disadvantage on Stealth", !!now.stealth, !!book.stealth, () => set(x => { x.stealth = !now.stealth; }))}
						{/if}
					{/if}
					<details open={given}><summary>What it gives your hero</summary>
						{#each GIFTS as [k, label, by] (k)}{@render step(label, gift(k), book.gives?.[k] ?? 0, n => set(x => { x.gives = {...x.gives, [k]: n}; }), signed(gift(k)), signed(book.gives?.[k] ?? 0), by)}{/each}
					</details>
					<h3>The rest</h3>
					{@render yes("Needs attunement", !!now.attune, !!book.attune, () => set(x => { x.attune = !now.attune; }))}
					{#if need}<div class="line"><span>{need.on ? "Your hero is attuned to it" : "Its powers wait for that"}</span><button class="words" title={need.blocked ?? need.allowed} onclick={() => game.attune(g.key)}>{need.on ? "let go" : need.blocked ? "attune, if your DM allows it" : "attune"}</button></div>{/if}
					{@render words("weight", "Weight in pounds", String(book.weight ?? 0))}
					<label class="say"><span>What your DM says about it</span><textarea rows="3" placeholder="Glows when orcs are near." value={written("text")} oninput={e => type("text", e.currentTarget.value)} onblur={() => (typing = null)}></textarea></label>
				</div>
			</div>
			<div class="leaf paper right"><div class="scroll text">
				{#if attack}<div class="now"><p><strong>{signed(attack.hit.value)}</strong> to hit</p>{#each hits as h}<p><strong>{h.t}</strong>{hits.length > 1 ? ` ${h.how.toLowerCase()}` : ""}</p>{/each}</div>
				{:else if worn}<div class="now"><p><Term word="Armor Class">Armor Class</Term> <strong>{sheet.ac.value}</strong> with it</p></div>{/if}
				<Reading kind="item" uid={g.key} small mine />
			</div></div>
		</div>
		<div class="foot">{#if g.made}<button class="words" onclick={() => { typing = null; game.remake(id, x => { for (const k of Object.keys(x)) delete x[k as keyof Made]; }); }}>Back to the book's {plain(base.name)}</button>{/if}<button class="plate" onclick={close}>Done</button></div>
	</div>
{/if}

<style>
	.over { position: fixed; inset: 0; z-index: 80; display: flex; flex-direction: column; align-items: center; gap: 16px; background: rgb(var(--cloth) / .92); padding: 30px 36px 22px; }
	.book { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / repeat(2, minmax(0, 1fr)); max-width: 1020px; width: 100%; }
	.leaf { min-height: 0; display: flex; flex-direction: column; padding: 20px 0 12px; border-radius: 5px 0 0 5px; }
	.right { border-radius: 0 5px 5px 0; }
	.scroll { flex: 1; min-height: 0; }
	.list { padding: 0 26px 8px; }
	.text { padding: 6px 30px 18px 34px; }
	h2 { font: 700 29px/1.1 var(--title); color: var(--deep); margin: 0 26px; }
	h3, summary { font: 700 20px/1.2 var(--title); color: var(--deep); margin: 13px 0 1px; }
	summary { cursor: pointer; }
	.top { margin: 2px 26px 8px; }
	.soft, small { font-style: italic; color: var(--ink-soft); }
	small { font-size: 14.5px; margin-left: auto; }
	.line { display: flex; align-items: center; gap: 10px; min-height: 33px; border-bottom: 1px solid rgb(var(--line) / .25); }
	.line > span:first-child { flex: none; width: 175px; }
	.pair { display: flex; align-items: center; gap: 12px; border-bottom: 1px solid rgb(var(--line) / .25); flex-wrap: wrap; }
	.pair .line { border: 0; }
	.pair .hint { order: 1; width: 100%; }
	.field { flex: 1; min-width: 0; padding: 3px 4px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); color: var(--ink); font-weight: 700; }
	.short { flex: none; width: 82px; text-align: center; }
	.field::placeholder, textarea::placeholder { color: var(--ink-faint); font-weight: 400; font-style: italic; }
	.field:focus, select:focus { outline: none; border-color: var(--deep); }
	.field[aria-invalid] { border-color: var(--red); }
	.hint { font-size: 14.5px; font-style: italic; color: var(--red); margin: 2px 0 4px; }
	select { font: 500 16.5px/1.2 var(--text); color: var(--ink); background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); padding: 3px 2px; cursor: pointer; }
	option { background: var(--paper-light); color: var(--ink); }
	.step { display: inline-flex; align-items: center; }
	.step button { width: 26px; height: 26px; border-radius: 50%; text-align: center; border: 1px solid var(--ink-faint); line-height: 1; }
	.step button:hover:not(:disabled) { color: var(--deep); border-color: var(--deep); }
	.step button:disabled { opacity: .35; }
	.step b { min-width: 82px; text-align: center; font: 700 20px/1 var(--title); }
	.dm { color: var(--deep); }
	.pick { display: inline-flex; gap: 6px; }
	.pick .on { font-weight: 700; color: var(--deep); }
	.props { display: grid; grid-template-columns: repeat(3, auto); justify-content: start; gap: 3px 20px; padding: 8px 0 2px; }
	.prop { display: inline-flex; align-items: center; gap: 7px; font-size: 16.5px; line-height: 1.4; }
	.prop:hover { color: var(--deep); }
	.mark { width: 14px; height: 14px; border-radius: 50%; border: 1.5px solid var(--ink-faint); }
	.on > .mark { border-color: var(--deep-dark); background: var(--deep); }
	.prop.on { font-weight: 700; }
	.say { display: block; margin-top: 8px; }
	textarea { width: 100%; margin-top: 3px; padding: 6px 8px; font: 400 16.5px/1.35 var(--text); color: var(--ink); background: rgb(var(--field) / .4); border: 1px solid var(--ink-faint); border-radius: 3px; resize: vertical; }
	.now { margin-bottom: 14px; padding: 6px 12px 7px; border-left: 3px solid var(--brass); font-size: 17px; line-height: 1.4; }
	.foot { display: flex; align-items: center; justify-content: center; gap: 26px; }
</style>
