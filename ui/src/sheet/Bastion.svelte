<script lang="ts">
	// The hero's Bastion: its rooms, who works there, and what gold can add to it.
	import {basicPrices, cap, SPACES, WALL, type Room, type Space} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {choiceDone} from "../lib/path.ts";
	import {game} from "../lib/game.svelte.ts";
	import Entries from "../text/Entries.svelte";
	const s = $derived(game.sheet!), hero = $derived(game.hero!), db = game.db!, b = $derived(s.bastion);
	const ask = $derived(s.choices.find(c => c.id === "bastion")), no = $derived(hero.picks.bastion?.[0] === "no");
	const open = $derived(s.choices.filter(c => c.step === "bastion" && !choiceDone(c)));
	const of = (r: Room) => s.choices.filter(c => c.id.startsWith(`bastion:${r.id}:`));
	const gp = (n: number) => `${n.toLocaleString("en-US")} GP`;
	const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
	const prices = basicPrices(db), basics = db.all("facility").filter(e => e.facilityType === "basic");
	const small = $derived([...basics.filter(e => !e._mine), ...db.all("facility").filter(e => e._mine && e.facilityType === "basic")]);

	/** Every piece of work gets a mark of its own. */
	const fresh = (): string => { let n = 1; while (hero.bastion?.built?.some(x => x.id === `b${n}`)) n++; return `b${n}`; };
	function grow (r: Room): void {
		const g = r.grows!;
		game.bastion(x => { x.built = [...(x.built ?? []), {id: fresh(), what: "grow", room: r.id, to: g.to, paid: g.cost, ...(g.days ? {days: g.days} : {})}]; });
		game.say(`${r.name}: ${g.days ? `${cap(g.to)} in ${g.days} days` : `now ${cap(g.to)}`}, for ${gp(g.cost)}.`, () => game.undo(), "Undo this");
	}
	let adding = $state(false), kind = $state(basics[0]._uid), size = $state<Space>("cramped"), wall = $state(4), walling = $state(false);
	function add (): void {
		const p = prices.add[size];
		game.bastion(x => { x.built = [...(x.built ?? []), {id: fresh(), what: "room", room: kind, to: size, paid: p.cost, days: p.days}]; });
		adding = false;
		game.say(`${db.need("facility", kind).name}: ready in ${p.days} days, for ${gp(p.cost)}.`, () => game.undo(), "Undo this");
	}
	function raise (): void {
		game.bastion(x => { x.built = [...(x.built ?? []), {id: fresh(), what: "wall", squares: wall, paid: wall * WALL.cost, days: wall * WALL.days}]; });
		walling = false;
		game.say(`${many(wall, "square")} of wall: ready in ${wall * WALL.days} days, for ${gp(wall * WALL.cost)}.`, () => game.undo(), "Undo this");
	}
	const finish = (id: string) => game.bastion(x => { delete x.built!.find(y => y.id === id)!.days; });
	/** The first special room is Haunted by the rule, so taking that away is written down as well. */
	function haunt (r: Room): void { game.bastion(x => { const l = (x.haunted ?? []).filter(y => y !== r.id && y !== `-${r.id}`); x.haunted = [...l, r.haunted ? `-${r.id}` : r.id]; }); }
	function leave (): void {
		game.change(c => { for (const k of Object.keys(c.picks)) if (k.startsWith("bastion")) delete c.picks[k]; delete c.bastion; });
		game.say("The Bastion is gone.", () => game.undo(), "Undo this");
	}
	const RULES: [string, string][] = [["Bastion turns", "bastion turns|xdmg"], ["Map, walls and size", "bastion map|xdmg"], ["Events", "bastion events|xdmg"], ["Losing it", "fall of a bastion|xdmg"]];
	const more = $derived<[string, string][]>([...RULES, ...(b?.mobile ? [["On the move", "mobile bastions|efa"] as [string, string]] : []), ...(b?.ghosts ? [["Hauntings", "haunted bastions|rhw"] as [string, string]] : []), ...(b?.place ? [[b.place.name, b.place._uid] as [string, string]] : [])]);
</script>

{#if ask}
	<h2>Bastion</h2>
	{#if !b}<p class="line">{no ? "Not at your table." : "From level 5 your hero can have a home of their own, with rooms and people that work for them."} <button class="link" onclick={() => game.edit("bastion")}>{no ? "Change this" : "Build one, or say that your table doesn't"}</button></p>
	{:else}
		<label class="line">Its name <input class="name" type="text" maxlength="60" placeholder="The Rusty Flagon" value={b.name} oninput={e => { const v = e.currentTarget.value; game.bastion(x => { if (v.trim()) x.name = v; else delete x.name; }, "name"); }}></label>
		{#if open.length}<p class="line">Still to choose: {#each keyed(open, c => c.id) as {one: c, nth}, i (nth)}{i ? ", " : ""}<button class="link" onclick={() => game.edit(c.id)}>{c.title}</button>{/each}</p>{/if}
		{#each [true, false] as special (special)}
			{#each keyed(b.rooms.filter(r => r.special === special), r => r.id) as {one: r, nth} (nth)}
				<details>
					<summary><span>{r.name}<small>{[r.work?.some(w => w.id === r.id) ? `still being built, ${r.work[0].days} days` : cap(r.space), ...r.set, r.haunted ? "Haunted" : "", r.who].filter(Boolean).join(", ")}</small></span>{#if r.orders.length}<em>{[...new Set(r.orders.map(o => o.order))].join(", ")}</em>{/if}</summary>
					<div class="entry">
						<label class="line">{r.special ? `Who works here (${many(r.hirelings, "person").replace("persons", "people")})` : "What is special about it"} <input class="who" type="text" maxlength="160" value={r.who ?? ""} oninput={e => { const v = e.currentTarget.value; game.bastion(x => { const w = {...x.who}; if (v.trim()) w[r.id] = v; else delete w[r.id]; if (Object.keys(w).length) x.who = w; else delete x.who; }, `who:${r.id}`); }}></label>
						{#each keyed(of(r), c => c.id) as {one: c, nth} (nth)}<p class="line">{c.title.replace(`${r.name}: `, "").replace(/^./, x => x.toUpperCase())}: {c.picked.map(p => c.options.find(o => o.id === p)?.label).join(", ") || "not chosen"}. <button class="link" onclick={() => game.edit(c.id)}>{c.picked.length ? "Change it" : "Choose"}</button></p>{/each}
						{#if r.work}{#each keyed(r.work, w => w.id) as {one: w, nth} (nth)}<p class="line">{w.id === r.id ? "Being built" : `Growing to ${cap(w.to!)}`}: takes {w.days} days. <button class="link" onclick={() => finish(w.id)}>It is finished</button></p>{/each}
						{:else if r.grows}<p class="line"><button class="link" disabled={s.coins < r.grows.cost * 100} onclick={() => grow(r)}>Enlarge it to {cap(r.grows.to)}</button> for {gp(r.grows.cost)}{r.grows.days ? ` in ${r.grows.days} days` : ""}{s.coins < r.grows.cost * 100 ? ", more than you have" : ""}</p>{/if}
						{#if b.ghosts && r.special && !/always counts as Haunted/.test(JSON.stringify(r.ent.entries))}<p class="line"><button class="link" onclick={() => haunt(r)}>{r.haunted ? "It isn't Haunted any more" : "It became Haunted"}</button></p>{/if}
						{#if r.special}<Entries entries={r.ent.entries} depth={2} mine />{/if}
					</div>
				</details>
			{/each}
		{/each}
		{#if b.walls || b.building.some(x => x.what === "wall")}<p class="line">Walls: {many(b.walls, "square")} standing{#each keyed(b.building.filter(x => x.what === "wall"), x => x.id) as {one: x, nth} (nth)}, {x.squares} being built ({x.days} days, <button class="link" onclick={() => finish(x.id)}>finished</button>){/each}.
			{#if b.walls}<label class="tick"><input type="checkbox" checked={b.closed} onchange={e => { const on = e.currentTarget.checked; game.bastion(x => { if (on) x.closed = true; else delete x.closed; }); }}> They close all around</label>{/if}</p>{/if}
		{#if adding}
			<div class="make">
				<label>Room <select aria-label="Which room" bind:value={kind}>{#each keyed(small, e => e._uid) as {one: e, nth} (nth)}<option value={e._uid}>{e.name}</option>{/each}</select></label>
				<label>Size <select aria-label="Its size" bind:value={size}>{#each SPACES as x}<option value={x}>{cap(x)}</option>{/each}</select></label>
				<button class="words" disabled={s.coins < prices.add[size].cost * 100} onclick={add}>Build it for {gp(prices.add[size].cost)}, {prices.add[size].days} days</button><button class="words quiet" onclick={() => (adding = false)}>Not now</button>
				{#if s.coins < prices.add[size].cost * 100}<p class="soft">That is more than you have.</p>{/if}
			</div>
		{:else if walling}
			<div class="make">
				<label>Squares of 5 feet <input class="num" type="number" min="1" max="400" bind:value={wall}></label>
				<button class="words" disabled={!(wall >= 1) || s.coins < wall * WALL.cost * 100} onclick={raise}>Build them for {gp((wall || 0) * WALL.cost)}, {(wall || 0) * WALL.days} days</button><button class="words quiet" onclick={() => (walling = false)}>Not now</button>
				{#if s.coins < wall * WALL.cost * 100}<p class="soft">That is more than you have.</p>{/if}
			</div>
		{:else}<p class="line"><button class="link" onclick={() => (adding = true)}>Add a basic room</button>{#if !b.mobile}, <button class="link" onclick={() => (walling = true)}>build walls</button>{/if}, <button class="link" onclick={() => game.edit("bastion:L5")}>change the special rooms</button>, or <button class="link" onclick={leave}>give it up</button></p>{/if}
		<p class="line soft">Orders are given while playing: "Take a rest", then "Days between adventures". Read more: {#each keyed(more, ([name, uid]) => uid) as {one: [name, uid], nth}, i (nth)}{i ? ", " : ""}<button class="link" onclick={() => game.read_("section", uid)}>{name}</button>{/each}</p>
	{/if}
{/if}

<style>
	h2 { font: 700 23px/1.15 var(--title); color: var(--deep); margin: 16px 0 3px; }
	details { border-bottom: 1px solid rgb(var(--line) / .28); }
	summary { display: flex; align-items: baseline; gap: 12px; list-style: none; cursor: pointer; padding: 5px 0 6px; }
	summary span { flex: 1; min-width: 0; font-weight: 500; font-size: 17px; }
	summary small { font: italic 400 14.5px/1.3 var(--text); color: var(--ink-soft); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	summary:hover span, details[open] summary span { color: var(--deep); }
	em { font-size: 15px; color: var(--ink-soft); white-space: nowrap; }
	.entry { padding: 2px 0 12px 14px; font-size: 16px; }
	.line { display: block; font-size: 16.5px; line-height: 1.38; margin-top: 6px; }
	.entry .line { margin: 2px 0 6px; font-size: 16px; }
	input[type="text"], select, .num { background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); color: var(--ink); padding: 2px 4px; font: 500 16.5px/1.2 var(--text); }
	input:focus, select:focus { outline: none; border-color: var(--deep); }
	.name { width: 260px; }
	.who { width: min(100%, 330px); }
	.num { width: 64px; text-align: center; }
	input[type="checkbox"] { accent-color: var(--deep); }
	.tick { font-style: italic; margin-left: 10px; }
	.make { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 18px; margin-top: 8px; }
	.make .words { padding-inline: 0; }
	.quiet { opacity: .75; }
	.soft { font-style: italic; color: var(--ink-soft); font-size: 16px; }
	.link:disabled { opacity: .5; text-decoration: none; }
</style>
