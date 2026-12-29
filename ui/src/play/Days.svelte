<script lang="ts">
	// Days between adventures. What happened is read first, then the player says what everybody does next, and lets time pass.
	import {setContext} from "svelte";
	import {aid, askOf, attackDice, attackOn, bastionEvents, begin, defenders, drop, folk, hauntings, join, joinsBy, lineOn, mark, passDays, sentences, plain, textBits, type News, type Order, type Play as Played, type Room, type Work} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {rollDie} from "../lib/dice.ts";
	import {game} from "../lib/game.svelte.ts";
	import Entries from "../text/Entries.svelte";
	import Outcome from "./Outcome.svelte";
	import Packing from "./Packing.svelte";
	import Purse from "./Purse.svelte";
	setContext("rolled elsewhere", true);
	const db = game.db!;
	const s = $derived(game.sheet!), hero = $derived(game.hero!), p = $derived(game.play!), b = $derived(s.bastion);
	const events = $derived(b ? bastionEvents(db) : []), ghosts = $derived(b?.ghosts ? hauntings(db) : []);
	const special = $derived(b?.rooms.filter(r => r.special) ?? []);
	const guards = $derived(defenders(p)), lieutenants = $derived(p.folk.find(f => f.name === "Lieutenants")?.n ?? 0);
	const gp = (n: number) => `${n.toLocaleString("en-US")} GP`;
	const span = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

	// ------------------------------------------------------------ what waits to be read
	const ready = $derived(p.works.filter(w => !w.left));
	const roomOf = (w: Work) => b?.rooms.find(r => r.id === w.room);
	const orderOf = (w: Work): Order | undefined => roomOf(w)?.orders.find(o => o.id === w.order);
	const about = (n: News) => (n.kind === "event" ? events : ghosts).find(e => e.name === n.name);
	const done = (n: News) => game.happen({...p, news: p.news.filter(x => x.id !== n.id)});
	const swap = (n: News, name: string) => game.happen({...p, news: p.news.map(x => (x.id === n.id ? {...x, name} : x))});
	let joining = $state<Record<string, number>>({});
	function comeIn (w: Work): void {
		const f = joinsBy(roomOf(w)!, w, lieutenants)!, n = joining[w.id] ?? f.n;
		game.happen(drop(join(p, {...f, n}), w.id), `${n === 1 ? f.name.replace(/s$/, "") : `${n} ${f.name}`} joined your Bastion.`);
	}
	function attack (n: News): void {
		const d = attackDice(b!, p, n.kind === "event" ? 6 : 3), rolls = Array.from({length: d.dice}, () => rollDie(d.faces));
		for (let i = 0, left = d.again; i < rolls.length && left; i++) if (rolls[i] === 1) { rolls[i] = rollDie(d.faces); left--; }
		const t = attackOn(b!, p, rolls, x => rollDie(x) - 1);
		game.happen({play: {...t.play, news: t.play.news.filter(x => x.id !== n.id)}, say: t.say});
	}
	let sent = $state(1);
	function help (n: News): void {
		const t = aid(p, Array.from({length: Math.min(sent, guards)}, () => rollDie(6))), won = rollDie(6) * 100 * t.share;
		game.happen({...t.play, news: t.play.news.filter(x => x.id !== n.id)}, `${t.say[0]} Your reward: ${gp(won)}.`, c => { c.purse = (c.purse ?? 0) + won * 100; });
	}
	function lose (n: News): void {
		const r = special[rollDie(special.length) - 1];
		game.happen({...p, shut: [...new Set([...p.shut, r.id])], news: p.news.filter(x => x.id !== n.id)}, `${r.name} can't be used on your next Bastion turn.`);
	}
	const shut = (r: Room) => game.happen({...p, shut: p.shut.includes(r.id) ? p.shut.filter(x => x !== r.id) : [...p.shut, r.id]});

	// ------------------------------------------------------------ what everybody does next
	interface Given { id: string; what: string; days: number; gold: number }
	let given = $state<Record<string, Given>>({});
	let keep = $state(false), n = $state(7), sleeps = $state(true), home = $state(true);
	const orders = $derived(keep ? [] : special.flatMap(r => (given[r.id] ? [{r, g: given[r.id], o: r.orders.find(o => o.id === given[r.id].id)!}] : [])));
	const cost = $derived(orders.reduce((t, x) => t + (x.g.gold || 0), 0));
	function order (r: Room, id: string): void {
		if (!id) { delete given[r.id]; return; }
		const a = askOf(r, r.orders.find(o => o.id === id)!, b!, p), row = a.rows?.[0];
		given[r.id] = {id, what: row?.name ?? "", days: row?.days ?? a.days, gold: row?.gold ?? a.gold};
	}
	function pickRow (r: Room, o: Order, name: string): void {
		const a = askOf(r, o, b!, p), row = a.rows!.find(x => x.name === name)!;
		given[r.id] = {id: o.id, what: name, days: row.days ?? a.days, gold: row.gold ?? a.gold};
	}
	const under = $derived(p.works.filter(w => w.left > 0)), building = $derived(b?.building ?? []);
	const callOf = (x: (typeof building)[number]) => (x.what === "wall" ? `${x.squares} squares of wall` : x.what === "room" ? `A new ${db.get("facility", x.room!)?.name ?? "room"}` : `Enlarging the ${b!.rooms.find(r => r.id === x.room)?.name ?? "room"}`);
	function pass (): void {
		let play: Played = p;
		const news: News[] = [], turn = !!b && (keep || orders.length > 0);
		for (const {r, g, o} of orders) play = begin(play, {name: `${r.name}: ${o.name}`, sort: "order", room: r.id, order: o.id, what: g.what || undefined, uid: askOf(r, o, b!, p).rows?.find(x => x.name === g.what)?.uid, days: Math.max(1, g.days || 1), gold: g.gold || undefined});
		const t = passDays(s, play, hero.edition, n, {turn, rest: sleeps, home: !!b && home});
		play = t.play;
		if (keep) {
			const roll = () => lineOn(events, rollDie(100)).name, calm = play.marks.includes("calm");
			news.push({id: mark("news"), kind: "event", name: roll(), ...(calm ? {or: roll()} : {})});
			if (calm) play = {...play, marks: play.marks.filter(m => m !== "calm")};
		}
		// "roll 1d6; on a 1" for each Haunted room that got an order, or once for the whole Bastion, and never more than one haunting
		const tries = keep ? (b?.rooms.some(r => r.haunted) ? 1 : 0) : orders.filter(x => x.r.haunted).length;
		if (b?.ghosts && Array.from({length: tries}, () => rollDie(6)).includes(1)) news.push({id: mark("news"), kind: "haunting", name: lineOn(ghosts, rollDie(100)).name});
		play = {...play, news: [...play.news, ...news]};
		const spent = cost, days = n, works = hero.bastion?.built?.some(x => x.days);
		game.happen(play, `${span(n)} went by.${t.ready.length ? ` Finished: ${t.ready.map(w => w.name).join(", ")}.` : ""}${news.length ? ` ${news.map(x => x.name).join(". ")}.` : ""}`, spent || works ? c => {
			if (spent) c.purse = (c.purse ?? 0) - spent * 100;
			for (const x of c.bastion?.built ?? []) if (x.days) { x.days = Math.max(0, x.days - days); if (!x.days) delete x.days; }
		} : undefined);
		given = {};
		top?.scrollTo({top: 0});
	}
	let top: HTMLElement | undefined = $state();
	let newName = $state(""), newN = $state(1);
</script>

<h2>Days between adventures</h2>
<div class="scroll in" bind:this={top}>
	{#each keyed(p.news, x => x.id) as {one: x, nth} (nth)}{@const e = about(x)}
		{#if e}<section>
			<h3>{e.name}</h3>
			<p class="soft">{x.kind === "event" ? "This happened in your Bastion." : "Your Bastion was haunted."} Your DM may want something else: <select aria-label="What happened" value={x.name} onchange={ev => swap(x, ev.currentTarget.value)}>{#each x.kind === "event" ? events : ghosts as o}<option>{o.name}</option>{/each}</select></p>
			{#if x.or && x.or !== x.name}<p class="line">Your Meditation Chamber lets you choose: <button class="link" onclick={() => swap(x, x.or!)}>{x.or} instead</button></p>{/if}
			<div class="text"><Entries entries={e.entries} depth={3} mine /></div>
			{#if e.name === "Attack" || e.name === "Living Dead"}{@const d = attackDice(b!, p, x.kind === "event" ? 6 : 3)}
				<p class="line"><button class="link" onclick={() => attack(x)}>Roll the attack: {d.dice}d{d.faces}</button> against {guards} {guards === 1 ? "defender" : "defenders"} ({d.why.join("; ")})</p>
			{:else if e.name === "Lost Hirelings"}<p class="line"><button class="link" disabled={!special.length} onclick={() => lose(x)}>Roll which room it is</button></p>
			{:else if e.name === "Request for Aid"}<p class="line">Send <input type="number" min="1" max={guards} aria-label="Defenders to send" bind:value={sent}> of your {guards} defenders. <button class="link" disabled={!guards || sent < 1 || sent > guards} onclick={() => help(x)}>Roll how it ends</button></p>
			{:else}<Outcome entries={e.entries} />{#if /magic item/.test(JSON.stringify(e.entries))}<Packing />{/if}
				{#if e.name === "Extraordinary Opportunity"}<p class="line"><button class="link" onclick={() => { let next: string; do next = lineOn(events, rollDie(100)).name; while (next === e.name); swap(x, next); }}>Once you have paid, roll the next event</button></p>{/if}
				{#if e.name === "Guest"}<p class="line"><button class="link" onclick={() => game.happen(join(p, {name: "Mercenary guest", n: 1, guards: true}), "The mercenary stays with you.")}>The mercenary defends your Bastion</button>, or <button class="link" onclick={() => game.happen(join(p, {name: "Friendly monster", n: 1, guards: false, saves: true}), "The monster stays until it has defended you once.")}>the monster stays</button></p>{/if}{/if}
			<p class="line"><button class="words" onclick={() => done(x)}>Done with this</button></p>
		</section>{/if}
	{/each}
	{#each keyed(ready, w => w.id) as {one: w, nth} (nth)}{@const o = orderOf(w)}{@const f = roomOf(w) && joinsBy(roomOf(w)!, w, lieutenants)}
		<section>
			<h3>{w.name}</h3>
			<p class="soft">Finished{w.what ? `: ${w.what}` : ""}.{w.gold ? ` It cost ${gp(w.gold)}.` : ""}</p>
			{#if o}<div class="text"><Entries entries={o.entries} depth={3} mine /></div>
				{#if /\beven\b/.test(textBits(o.entries).map(x => x.text).join(" ")) || !f}<Outcome entries={o.entries} />{/if}{/if}
			{#if f}<p class="line"><input type="number" min="1" aria-label="How many" value={joining[w.id] ?? f.n} oninput={e => (joining[w.id] = Number(e.currentTarget.value))}> <button class="link" onclick={() => comeIn(w)}>{f.name} {f.n === 1 ? "joins" : "join"} your Bastion</button></p>
			{:else if o && /^(?:Craft|Harvest|Trade|Research)$/.test(o.order)}<Packing />{/if}
			<p class="line"><button class="words" onclick={() => game.happen(drop(p, w.id))}>Done with this</button></p>
		</section>
	{/each}

	{#if b}
		<h3>{b.name || "Your Bastion"}</h3>
		{#if special.length}
			<div class="turn" role="radiogroup" aria-label="This Bastion turn"><label><input type="radio" name="turn" checked={!keep} onchange={() => (keep = false)}> Give orders</label><label><input type="radio" name="turn" checked={keep} onchange={() => (keep = true)}> Only keep it running, or be away: an event may happen</label></div>
			{#if !keep}{#each keyed(special, r => r.id) as {one: r, nth} (nth)}{@const g = given[r.id]}{@const asks = r.orders.map(o => ({o, a: askOf(r, o, b, p)}))}{@const o = g && r.orders.find(x => x.id === g.id)}{@const a = o && askOf(r, o, b, p)}
				<div class="room">
					<button class="link name" onclick={() => game.read_("facility", r.uid)}>{r.name}</button>
					{#if p.shut.includes(r.id)}<span class="soft">can't be used this turn. <button class="link" onclick={() => shut(r)}>It is open again</button></span>
					{:else if asks.length && asks.every(x => x.a.stop)}<span class="soft">{asks[0].a.stop}</span>
					{:else}<select aria-label="Order for {r.name}" value={g?.id ?? ""} onchange={e => order(r, e.currentTarget.value)}><option value="">No order</option>{#each keyed(asks, x => x.o.id) as {one: x, nth} (nth)}<option value={x.o.id} disabled={!!x.a.stop}>{x.o.order}: {x.o.name}{x.a.stop ? ` (${x.a.stop})` : ""}</option>{/each}</select>{/if}
					{#if g && o && a}<div class="more">
						{#if a.rows}<label>Which <select value={g.what} onchange={e => pickRow(r, o, e.currentTarget.value)}>{#each keyed(a.rows, x => x.name) as {one: x, nth} (nth)}<option value={x.name}>{[x.name, x.note, x.gold ? gp(x.gold) : ""].filter(Boolean).join(", ")}</option>{/each}</select></label>
						{:else if /^(?:Craft|Research|Trade|Harvest)$/.test(o.order)}<label>What exactly <input type="text" maxlength="80" placeholder="optional" bind:value={g.what}></label>{/if}
						<label>Days <input type="number" min="1" bind:value={g.days}></label><label>GP <input type="number" min="0" bind:value={g.gold}></label>
						<p class="soft">{a.why ?? o.price ?? sentences(plain(typeof o.entries[0] === "string" ? o.entries[0] : ""))[0]}{o.order === "Craft" && /Magic Item|Spell Scroll|Gear|Tools|Supplies/.test(o.name) ? " Time and price follow the item." : ""}</p>
					</div>{/if}
				</div>
			{/each}{/if}
		{/if}
		<h3>Who lives there</h3>
		{#each keyed(p.folk, f => f.id) as {one: f, nth} (nth)}<p class="folk"><span>{#if f.uid && db.get("creature", f.uid)}<button class="link" onclick={() => game.read_("creature", f.uid!)}>{f.name}</button>{:else}{f.name}{/if}</span>
			<label class="tick"><input type="checkbox" checked={f.guards} onchange={e => { const on = e.currentTarget.checked; game.happen({...p, folk: p.folk.map(x => (x.id === f.id ? {...x, guards: on} : x))}); }}> defends</label>
			<button class="step" aria-label="One less" onclick={() => game.happen(folk(p, f.id, f.n - 1))}>−</button><b>{f.n}</b><button class="step" aria-label="One more" onclick={() => game.happen(folk(p, f.id, f.n + 1))}>+</button></p>{/each}
		<p class="line"><input type="text" maxlength="60" placeholder="Someone else" aria-label="Who" bind:value={newName}> <input type="number" min="1" aria-label="How many" bind:value={newN}> <button class="link" disabled={!newName.trim() || !(newN > 0)} onclick={() => { game.happen(join(p, {name: newName.trim(), n: newN, guards: true})); newName = ""; newN = 1; }}>Add them</button></p>
	{/if}

	{#if under.length || building.length}<h3>Still being done</h3>
		<ul>{#each keyed(under, w => w.id) as {one: w, nth} (nth)}<li>{w.name}{w.what ? ` (${w.what})` : ""}: {span(w.left)} left. <button class="link" onclick={() => game.happen({...p, works: p.works.map(x => (x.id === w.id ? {...x, left: 0} : x))})}>It is finished</button> or <button class="link" onclick={() => game.happen(drop(p, w.id))}>stop it</button></li>{/each}
			{#each keyed(building, x => x.id) as {one: x, nth} (nth)}<li>{callOf(x)}: {span(x.days!)} left.</li>{/each}</ul>{/if}
	<Purse />
	<p class="soft">{p.day ? `Day ${p.day} since you began to count.` : "Days are counted from here on."}</p>
</div>
<div class="end">
	<label class="tick"><input type="checkbox" bind:checked={sleeps}> My hero rests every night</label>{#if b && sleeps}<label class="tick"><input type="checkbox" bind:checked={home}> in the Bastion</label>{/if}
	<label>Days <input type="number" min="1" max="3650" bind:value={n}></label>
	<button class="plate" disabled={!(n >= 1) || cost * 100 > Math.max(0, s.coins)} title={cost * 100 > Math.max(0, s.coins) ? `The orders cost ${gp(cost)}, more than you have` : undefined} onclick={pass}>Let {n === 1 ? "a day" : `${n || 0} days`} pass{cost ? ` for ${gp(cost)}` : ""}</button>
</div>

<style>
	h2 { font: 700 30px/1.05 var(--title); color: var(--deep); margin-bottom: 8px; }
	h3 { font: 700 20px/1.2 var(--title); color: var(--deep); margin: 16px 0 2px; }
	.in { min-height: 0; margin-right: -20px; padding-right: 20px; }
	.in > h3:first-child, section:first-child h3 { margin-top: 0; }
	section { border-bottom: 1px solid rgb(var(--line) / .5); padding-bottom: 10px; margin-bottom: 12px; }
	.text { font-size: 16px; }
	.line { font-size: 16.5px; line-height: 1.4; margin-top: 5px; }
	.line .words { padding-inline: 0; }
	.soft { font-style: italic; color: var(--ink-soft); font-size: 16px; }
	.turn { display: flex; flex-wrap: wrap; gap: 2px 24px; margin: 4px 0 8px; }
	.room { display: grid; grid-template-columns: 1fr minmax(0, 1.25fr); gap: 2px 14px; align-items: baseline; padding: 5px 0; border-bottom: 1px solid rgb(var(--line) / .25); }
	.name { text-align: left; font-size: 17px; }
	.more { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 4px 18px; align-items: baseline; padding: 2px 0 4px 14px; }
	.more p { flex-basis: 100%; }
	.folk { display: flex; align-items: baseline; gap: 10px; font-size: 17px; border-bottom: 1px solid rgb(var(--line) / .2); padding: 2px 0; }
	.folk span { flex: 1; min-width: 0; }
	.step { width: 26px; height: 26px; font: 700 20px/1 var(--title); color: var(--deep); }
	select, input[type="text"], input[type="number"] { height: auto; max-width: 100%; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); color: var(--ink); padding: 2px 3px; font: 500 16.5px/1.2 var(--text); }
	input[type="number"] { width: 72px; text-align: center; }
	select:focus, input:focus { outline: none; border-color: var(--deep); }
	input[type="checkbox"], input[type="radio"] { accent-color: var(--deep); }
	ul { padding-left: 1.1em; line-height: 1.45; }
	.tick { font-size: 16px; font-style: italic; }
	.end { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px 22px; padding-top: 14px; }
	.link:disabled { opacity: .45; text-decoration: none; }
</style>
