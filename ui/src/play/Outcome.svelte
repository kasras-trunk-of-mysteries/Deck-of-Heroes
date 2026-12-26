<script lang="ts">
	// What a text asks for once it happens: dice to roll, a table to read, gold to win or pay, things to take along.
	// All of it is read from the words. Rolled numbers can be typed over with the player's own dice.
	import {diceRows, plain, textBits} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {rollDice} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import Rich from "../text/Rich.svelte";
	let {entries, tables: with_ = true, items = true}: {entries: any[]; tables?: boolean; items?: boolean} = $props();
	const db = game.db!;
	const text = $derived(textBits(entries).map(b => b.text).join(" "));
	interface Table { dice: string; name: string; rows: ReturnType<typeof diceRows> }
	const found = $derived.by(() => {
		const out: Table[] = [];
		const walk = (x: any): void => {
			if (Array.isArray(x)) x.forEach(walk);
			else if (x && typeof x === "object") { const m = x.type === "table" && /^(\d*d\d+)$/.exec(plain(String(x.colLabels?.[0] ?? ""))); if (m) out.push({dice: m[1], name: x.caption ?? plain(String(x.colLabels[1] ?? "")), rows: diceRows(x)}); Object.values(x).forEach(walk); }
		};
		if (with_) walk(entries);
		return out;
	});
	let rolls = $state<Record<string, number>>({});
	const roll = (key: string, dice: string) => { rolls[key] = rollDice(dice); };
	const line = (t: Table) => t.rows.find(r => rolls[t.name] >= r.on[0] && rolls[t.name] <= r.on[1]);
	/** "2d6 × 10 GP", also from the line a table led to. */
	const said = $derived([text, ...found.map(t => { const l = line(t); return l ? plain(l.cells.map(c => (typeof c === "string" ? c : "")).join(" ")) : ""; })].join(" "));
	const golds = $derived([...new Map([...text.matchAll(/(\d*d\d+)(?: × (\d+))? GP/g), ...said.matchAll(/(\d*d\d+)(?: × (\d+))? GP/g)].map(m => [m[0], {id: m[0], dice: m[1], by: Number(m[2] ?? 1)}])).values()].filter(g => !found.some(t => t.rows.some(r => plain(String(r.cells[0])).includes(g.id)) && !said.replace(text, "").includes(g.id))));
	const pays = $derived([...new Set([...text.matchAll(/\b(?:must (?:pay|spend)|you (?:pay|spend)|by paying) ([\d,]+) GP/g)].map(m => m[1]))].map(x => Number(x.replace(/,/g, ""))));
	const any = $derived(/\b[Rr]oll (?:any|a) die\b/.test(text));
	const things = $derived(items ? [...new Set([...JSON.stringify(entries).matchAll(/\{@item ([^|}]+)(?:\|([^|}]*))?/g)].map(m => `${m[1]}|${m[2] || "xdmg"}`.toLowerCase()))].filter(u => db.get("item", u)).slice(0, 5) : []);
	const gp = (n: number) => `${n.toLocaleString("en-US")} GP`;
</script>

{#each keyed(found, t => t.name + t.dice) as {one: t, nth} (nth)}
	<p class="line"><button class="link" onclick={() => roll(t.name, t.dice)}>Roll {t.dice}</button>{t.name ? ` for ${t.name.replace(/^./, x => x.toLowerCase())}` : ""}{#if rolls[t.name] != null}: <input type="number" min="1" aria-label="The roll" bind:value={rolls[t.name]}> {#each line(t)?.cells ?? [] as c}<Rich text={typeof c === "string" ? c : plain(c)} mine /> {/each}{/if}</p>
{/each}
{#if any}<p class="line"><button class="link" onclick={() => roll("any", "1d20")}>Roll a die</button>{#if rolls.any != null}: {rolls.any}, <strong>{rolls.any % 2 ? "odd" : "even"}</strong>{/if}</p>{/if}
{#each keyed(golds, g => g.id) as {one: g, nth} (nth)}
	<p class="line"><button class="link" onclick={() => roll(g.id, g.dice)}>Roll {g.id}</button>{#if rolls[g.id] != null}: <input type="number" min="0" aria-label="The roll" bind:value={rolls[g.id]}> {gp(rolls[g.id] * g.by)}. <button class="link" onclick={() => { game.earn(rolls[g.id] * g.by); delete rolls[g.id]; }}>Into your purse</button> or <button class="link" onclick={() => { game.earn(-rolls[g.id] * g.by); delete rolls[g.id]; }}>pay it</button>{/if}</p>
{/each}
{#each keyed(pays, n => n) as {one: n, nth} (nth)}<p class="line"><button class="link" onclick={() => game.earn(-n)}>Pay {gp(n)}</button></p>{/each}
{#if things.length}<p class="line">Into your pack: {#each keyed(things, u => u) as {one: u, nth}, i (nth)}{i ? ", " : ""}<button class="link" onclick={() => game.find(u)}>{db.need("item", u).name}</button>{/each}</p>{/if}

<style>
	.line { font-size: 16.5px; line-height: 1.4; margin-top: 4px; }
	input { width: 56px; height: auto; text-align: center; background: rgb(var(--field) / .45); border: 0; border-bottom: 1.5px solid var(--ink-soft); padding: 1px 2px; font: 700 17px/1 var(--title); color: var(--ink); }
</style>
