<script lang="ts">
	// Six scores: the book's standard array, point buy, real dice, or the numbers a Dungeon Master hands out. Then the points a background or feat adds.
	import {tick, untrack} from "svelte";
	import {ABILITIES, ABILITY_NAME as SIX, extrasOf, EXTRA_ABILITIES, signed, type Ability, type Choice} from "../../../engine/index.ts";
	import {advice, lay, orderOf} from "../lib/advice.ts";
	import {rollDie} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import {countNum} from "../lib/dm.ts";
	import Tap from "../text/Tap.svelte";
	import Die from "./Die.svelte";
	import Foot from "./Foot.svelte";
	import Heading from "./Heading.svelte";

	let {raise}: {raise?: Choice} = $props();
	const hero = $derived(game.hero!), sheet = $derived(game.sheet!);
	const cls = $derived(sheet.classes[0]);
	/** Honor and Sanity, where the table uses them. They are kept beside the six and follow the same steps here. */
	const more = $derived((raise ? extrasOf(hero).filter(x => raise!.options.some(o => o.id === x)) : extrasOf(hero)) as string[] as Ability[]);
	const LIST = $derived([...ABILITIES, ...more]);
	const ABILITY_NAME: Record<string, string> = {...SIX, ...Object.fromEntries(Object.entries(EXTRA_ABILITIES).map(([k, x]) => [k, x.name]))};
	const at = (a: Ability) => sheet.abilities[a] ?? sheet.extra.find(x => (x.id as string) === a)!;
	const tips = $derived(advice(game.db!, cls ? game.db!.get("class", cls.uid) : undefined, game.book!.spread));
	/** Abilities in the order this class wants them, so any six numbers can be laid out sensibly. */
	const order = $derived(orderOf(tips.scores));
	const COST: Record<number, number> = {8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9};
	const method = $derived(hero.abilities.method);
	const budget = $derived(27 + 3 * more.length + (hero.dm?.num?.["points:buy"] ?? 0));
	const spent = $derived(LIST.reduce((n, a) => n + (COST[hero.abilities.scores[a] ?? 8] ?? 0), 0));
	const set = $derived(LIST.every(a => hero.abilities.scores[a] != null));
	const dice = $derived(hero.abilities.dice);
	let rolling = $state(0);
	let held = $state<Ability | null>(null);

	const use = (m: "array" | "points" | "dice" | "dm") => {
		held = null;
		if (m === method && (set || m === "dm")) return;
		game.change(c => {
			c.abilities = m === "dice" || m === "dm" ? {method: m, scores: {}} : {method: m, scores: {...tips.scores, ...Object.fromEntries(more.map(a => [a, 11]))}, auto: true};
		});
		if (m === "dm") void tick().then(() => fields[ABILITIES[0]]?.focus());
	};
	// The suggested spread is dealt out the first time, so a newcomer can simply go on
	$effect(() => { if (!raise && !set && method !== "dice" && method !== "dm") untrack(() => use(method)); });
	// A score that was switched on later gets the book's 11, and the others stay as they are
	$effect(() => { if (!raise && method !== "dm" && more.some(a => hero.abilities.scores[a] == null) && ABILITIES.every(a => hero.abilities.scores[a] != null)) untrack(() => game.change(c => { for (const a of more) c.abilities.scores[a] ??= 11; })); });

	function roll (): void {
		rolling++;
		held = null;
		const sets = Array.from({length: LIST.length}, () => Array.from({length: 4}, () => rollDie(6)));
		game.change(c => { c.abilities = {method: "dice", dice: sets, scores: lay(sets.map(best), [...order, ...more])}; });
	}
	const best = (d: number[]) => d.reduce((a, b) => a + b, 0) - Math.min(...d);
	function tap (a: Ability): void {
		if (raise || method === "points" || !set) return;
		if (!held) { held = a; return; }
		if (held !== a) { const b = held; game.change(c => { const s = c.abilities.scores; [s[a], s[b]] = [s[b], s[a]]; delete c.abilities.auto; }); }
		held = null;
	}
	const step = (a: Ability, by: number) => game.change(c => { c.abilities.scores[a] = (c.abilities.scores[a] ?? 8) + by; delete c.abilities.auto; });
	const canStep = (a: Ability, by: number) => { const v = hero.abilities.scores[a] ?? 8, to = v + by; return to in COST && spent - COST[v] + COST[to] <= budget; };

	// Numbers from the Dungeon Master, typed in. The books' table of scores runs from 1 to 30
	const LOW = 1, HIGH = 30;
	const fields = $state<Partial<Record<Ability, HTMLInputElement>>>({});
	/** What was typed but can't be a score. It stays in its field, so nobody wonders where it went. */
	let wrong = $state<Partial<Record<Ability, string>>>({});
	const refused = $derived(LIST.map(a => (hero.abilities.scores[a] == null ? wrong[a] : undefined)).find(Boolean));
	const shown = (a: Ability) => String(hero.abilities.scores[a] ?? wrong[a] ?? "");
	function type (a: Ability, field: HTMLInputElement): void {
		const text = field.value.replace(/\D/g, ""), n = Number(text), ok = !!text && n >= LOW && n <= HIGH;
		wrong[a] = ok ? "" : text;
		if (ok ? hero.abilities.scores[a] !== n : hero.abilities.scores[a] != null) game.change(c => { if (ok) c.abilities.scores[a] = n; else delete c.abilities.scores[a]; }, `dm:${a}`);
		field.value = shown(a);
	}
	const nudge = (a: Ability, by: number) => { const v = hero.abilities.scores[a], to = v == null ? 10 : v + by; if (to >= LOW && to <= HIGH) game.change(c => { c.abilities.scores[a] = to; }, `dm:${a}`); };
	/** Enter goes to the next empty field, and on when all six are filled in. */
	function typed (e: KeyboardEvent, a: Ability): void {
		if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); nudge(a, e.key === "ArrowUp" ? 1 : -1); }
		if (e.key !== "Enter") return;
		const i = LIST.indexOf(a), empty = [...LIST.slice(i + 1), ...LIST.slice(0, i + 1)].find(x => hero.abilities.scores[x] == null);
		if (empty) fields[empty]?.focus(); else game.next();
	}
	const final = $derived(!!hero.abilities.final);
	const finish = (yes: boolean) => { if (yes !== final) game.change(c => { if (yes) c.abilities.final = true; else delete c.abilities.final; }); };
	/** What gives a hero points: the background in the 2024 rules, the species in the 2014 ones. */
	const giver = $derived(hero.table?.mixed ? "species and background" : hero.edition === "2024" ? "background" : "species");
	/** What comes on top of the Dungeon Master's number, and from where. The sheet lists every single one. */
	function bonus (a: Ability): string {
		const [own, ...plus] = at(a).score.parts;
		const by = at(a).score.value - (own?.value ?? 0);
		if (plus.length) return `${signed(by)} ${plus.length === 1 ? plus[0].label : "in bonuses"}`;
		return final ? "all counted" : sheet.choices.some(c => c.id === "bg:ability" && c.picked.length < c.count && c.options.some(o => o.id === a && !o.blocked)) ? "+ bonus, up next" : "no bonus";
	}

	// Raising scores
	const count = (a: string) => raise?.picked.filter(p => p === a).length ?? 0;
	const left = $derived(raise ? raise.count - raise.picked.length : 0);
	const opt = (a: Ability) => raise?.options.find(o => o.id === a);
	/** The score by the rules. What the Dungeon Master added to it doesn't use up what a feature may give. */
	const plain = (a: Ability) => at(a).score.parts.filter(p => !p.dm).reduce((n, p) => n + p.value, 0);
	const canAdd = (a: Ability) => !!opt(a) && !opt(a)!.blocked && (raise!.count === 1 ? !count(a) : left > 0 && count(a) < (raise!.each ?? 1)) && plain(a) < (opt(a)!.max ?? 20);
	const add = (a: Ability) => game.points(raise!, raise!.count === 1 ? [a] : [...raise!.picked, a]);
	const drop = (a: Ability) => { const p = [...raise!.picked]; p.splice(p.lastIndexOf(a), 1); game.points(raise!, p); };
	const primary = $derived(tips.relies ?? (cls ? game.book!.likes.get(cls.name.toLowerCase())?.primary : undefined));
</script>

{#if raise}
	<Heading title={raise.title} ask={raise.ask} />
{:else}
	<Heading title="Ability scores" ask={method === "points" ? `You have ${budget} points. Higher scores cost more.` : method === "dice" ? `Roll four dice ${["six", "seven", "eight"][more.length]} times. The lowest die of each roll is set aside.` : method === "dm" ? `Type in the ${["six", "seven", "eight"][more.length]} numbers your Dungeon Master gave you.` : `${tips.say ? `${tips.say} ` : ""}Tap two abilities to swap their numbers.`} />
	<div class="ways">
		{#each [["array", "Standard array"], ["points", "Point buy"], ["dice", "Roll dice"], ["dm", "From your DM"]] as const as [m, name]}<button class:on={method === m} onclick={() => use(m)}>{name}</button>{/each}
	</div>
{/if}

<div class="mid">
	<div class="six" style:--n={LIST.length}>
		{#each LIST as a}
			{@const v = at(a)}
			{@const open = !raise || (!!opt(a) && !opt(a)!.blocked) || count(a) > 0}
			<div class="stone" class:held={held === a} class:dim={!open} class:up={count(a) > 0}>
				{#if method === "dm"}
				<label class="face">
					<span class="name">{ABILITY_NAME[a]}</span>
					{#if raise}<span class="score">{hero.abilities.scores[a] ?? "–"}</span>
					{:else}<input class="score" type="text" inputmode="numeric" maxlength="2" placeholder="–" autocomplete="off" aria-label="{ABILITY_NAME[a]}, from your DM" aria-invalid={v.set ? undefined : !!wrong[a]} bind:this={fields[a]} value={shown(a)} oninput={e => type(a, e.currentTarget)} onkeydown={e => typed(e, a)} onfocus={e => e.currentTarget.select()}>{/if}
					<span class="bonus">{v.set ? bonus(a) : ""}</span>
					<span class="sum">{v.set ? `= ${v.score.value}` : ""}</span>
					<span class="mod">{v.set ? signed(v.mod) : ""}</span>
				</label>
				{:else}
				<button class="face" disabled={!!raise || method === "points" || !set} onclick={() => tap(a)} aria-label="{ABILITY_NAME[a]} {v.set ? v.score.value : 'not set'}">
					<span class="name">{ABILITY_NAME[a]}</span>
					<span class="score">{v.set ? v.score.value : "–"}</span>
					<span class="mod">{v.set ? signed(v.mod) : ""}</span>
				</button>
				{/if}
				{#if raise}
					<div class="steps">{#if open}<button aria-label="Take a point from {ABILITY_NAME[a]}" disabled={!count(a)} onclick={() => drop(a)}>−</button><i>{count(a) ? `+${count(a)}` : ""}</i><button aria-label="Add a point to {ABILITY_NAME[a]}" disabled={!canAdd(a)} onclick={() => add(a)}>+</button>{:else if opt(a)}<Tap num={at(a).score} title={ABILITY_NAME[a]} text="DM override" />{:else}<button class="allow" onclick={() => game.allow(raise!.id, a)}>My DM allows it</button>{/if}</div>
				{:else if method === "points"}
					<div class="steps"><button aria-label="Lower {ABILITY_NAME[a]}" disabled={!canStep(a, -1)} onclick={() => step(a, -1)}>−</button><i></i><button aria-label="Raise {ABILITY_NAME[a]}" disabled={!canStep(a, 1)} onclick={() => step(a, 1)}>+</button></div>
				{:else if method !== "dm"}<div class="steps"></div>{/if}
				<p>{game.book!.measures[a] ?? EXTRA_ABILITIES[a as string as "hon"].line}</p>
			</div>
		{/each}
	</div>
	{#if !raise && method === "dm"}
		<div class="ways ask"><span>Did your DM already count the points from your {giver}?</span>
			<button class:on={!final} aria-pressed={!final} onclick={() => finish(false)}>No, add them</button><button class:on={final} aria-pressed={final} onclick={() => finish(true)}>Yes, they're in</button></div>
	{/if}
	{#if !raise && method === "dice"}
		<div class="tray">
			{#if dice}{#each dice as d, i}<div class="set">{#each d as n, j}<Die {n} turn={rolling} wait={i * 18 + j * 12} out={j === d.indexOf(Math.min(...d))} />{/each}<b>{best(d)}</b></div>{/each}{/if}
		</div>
	{/if}
</div>

{#if raise}
	<Foot ready={left <= 0} onact={() => game.next()}>{#snippet right()}<span class="say"><Tap num={countNum(raise)} title={raise.title} text={left > 0 ? `${left} ${left === 1 ? "point" : "points"} left` : "All points spent"} /></span>{/snippet}</Foot>
{:else}
	<Foot ready={set || method === "dice"} open={!set} label={method === "dice" && !set ? "Roll the dice" : "Next"} onact={() => (method === "dice" && !set ? roll() : game.next())}>
		{#snippet right()}
			{#if method === "points"}<span class="say"><Tap title="Points to spend" text="{budget - spent} points left" num={{id: "points:buy", value: budget, parts: [{label: "The rules give you", value: 27 + 3 * more.length}, ...(budget === 27 + 3 * more.length ? [] : [{label: "DM override", value: budget - 27 - 3 * more.length, dm: true}])]}} /></span>
			{:else if method === "dice" && set}<button class="words" onclick={roll}>Roll all again</button>
			{:else if refused}<span class="say">{refused} doesn't work: scores go from {LOW} to {HIGH}.</span>
			{:else if primary}<span class="say">A {cls.name} relies on {primary}.</span>{/if}
		{/snippet}
	</Foot>
{/if}

<style>
	.ways { display: flex; justify-content: center; gap: 30px; }
	.ways button { font: 500 18px/1.2 var(--caps); color: var(--chalk-soft); padding: 3px 2px 5px; border-bottom: 2px solid transparent; transition: color var(--quick); }
	.ways button:hover { color: var(--brass-light); }
	.ways .on { color: var(--brass-light); border-color: var(--brass); }
	.ask { flex-wrap: wrap; align-items: baseline; gap: 6px 26px; }
	.ask span { font-size: 18px; color: var(--chalk); }
	.mid { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; gap: 22px; }
	.six { display: grid; grid-template-columns: repeat(var(--n, 6), minmax(0, 150px)); justify-content: center; gap: 14px; }
	.stone { text-align: center; transition: opacity var(--quick); }
	.face { position: relative; width: 100%; padding: 13px 6px 11px; display: grid; justify-items: center; color: var(--ink); border-radius: 10px 10px 46% 46% / 10px 10px 22% 22%; background: var(--tex-paper) center / 500px, var(--paper); box-shadow: 0 10px 18px rgb(var(--shade) / .5), inset 0 0 26px rgb(var(--edge) / .42), inset 0 0 0 1.5px rgb(var(--line) / .55); transition: transform var(--quick) var(--ease), box-shadow var(--quick); }
	button.face:not(:disabled):hover { transform: translateY(-3px); }
	.held .face { transform: translateY(-9px); box-shadow: 0 20px 26px rgb(var(--shade) / .55), inset 0 0 26px rgb(var(--edge) / .4), 0 0 0 3px var(--brass); }
	.up .face { box-shadow: 0 10px 18px rgb(var(--shade) / .5), inset 0 0 26px rgb(var(--edge) / .42), 0 0 0 3px var(--brass); }
	.name { font: 500 17px/1.1 var(--caps); color: var(--ink-soft); }
	.score { font: 700 68px/1 var(--title); color: var(--deep); margin-top: 5px; }
	label.face { padding-bottom: 14px; margin-bottom: 9px; }
	label .score { font-size: 48px; }
	.bonus { min-height: 38px; display: grid; align-items: center; padding: 2px 4px; font: italic 16px/1.1 var(--text); color: var(--ink-soft); text-wrap: balance; }
	.sum { min-height: 40px; font: 700 40px/1 var(--title); color: var(--deep); white-space: nowrap; }
	input.score { width: 62%; height: auto; padding: 0; text-align: center; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); border-radius: 0; }
	input.score::placeholder { color: var(--ink-faint); opacity: 1; }
	input.score[aria-invalid="true"] { color: var(--ink-faint); text-decoration: line-through; }
	label.face:has(input) { cursor: text; }
	/* The whole stone lights up instead of the field */
	input.score:focus-visible { outline: none; }
	label.face:focus-within { box-shadow: 0 10px 18px rgb(var(--shade) / .5), inset 0 0 26px rgb(var(--edge) / .42), 0 0 0 3px var(--brass); }
	.mod { min-height: 25px; font: 700 21px/1.2 var(--title); }
	/* A locked one fades, but not the DM's way around it */
	.dim > :not(.steps) { opacity: .42; }
	.steps { height: 44px; display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 8px; }
	.steps button { width: 36px; height: 36px; border-radius: 50%; border: 1.5px solid var(--brass-dark); background: rgb(var(--well) / .6); color: var(--brass-light); font: 700 23px/1 var(--title); text-align: center; }
	.steps .allow { width: auto; height: auto; padding: 2px 4px; border: 0; background: none; font: italic 15px/1.2 var(--text); }
	.steps button:hover:not(:disabled) { background: rgb(var(--lit) / .75); }
	.steps button:disabled { opacity: .28; }
	.steps i { min-width: 24px; font: 700 20px/1 var(--title); color: var(--brass-light); }
	p { font-size: 14.5px; line-height: 1.25; color: var(--chalk-soft); font-style: italic; text-wrap: balance; }
	.tray { min-height: 64px; display: flex; flex-wrap: wrap; justify-content: center; gap: 12px 24px; }
	.set { display: flex; align-items: center; gap: 5px; }
	.set b { font: 700 25px/1 var(--title); color: var(--brass-light); margin-left: 6px; min-width: 28px; }
	.say { font-style: italic; color: var(--chalk-soft); }
</style>
