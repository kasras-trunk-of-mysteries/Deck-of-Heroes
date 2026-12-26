<script lang="ts">
	// What ties the hero to the campaign: its world, everyone they belong to, and how high they stand there.
	import {plain, signed, worldOf, type Joined} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import Entries from "../text/Entries.svelte";
	import Tap from "../text/Tap.svelte";
	import Bastion from "./Bastion.svelte";
	const s = $derived(game.sheet!), hero = $derived(game.hero!), db = game.db!;
	const world = $derived(worldOf(hero));
	const featureOf = (g: Joined, title: string) => s.features.find(f => f.uid === `${g.uid}#${title.toLowerCase()}`);
	const got = (g: Joined) => g.ranks.filter(r => r.reached);
	const next = (g: Joined) => g.ranks.filter(r => !r.reached && !r.under);
	/** Steps are named by their score, which stands beside the group already. */
	const short = (g: Joined, title: string) => title.replace(`${g.uid.split("|")[0]}: `, "");
	/** A step named only by its score says at once what it is about. */
	const glance = (r: Joined["ranks"][number]) => (/^\S+(?: \S+)? -?\d+\+?( or less)?$/.test(r.title) && typeof r.entries[0] === "string" ? plain(r.entries[0]) : "");
</script>

<h2>World</h2>
<p class="line">{world ? `${world.name}. Its feats, gifts and groups come first in every list.` : "No world chosen."} <button class="link" onclick={() => game.edit("world")}>{world ? "Change it" : "Choose one"}</button></p>

<h2>Belongs to</h2>
{#each keyed(s.groups, g => g.id) as {one: g, nth} (nth)}
	<section>
		<div class="head"><h3><button class="link" onclick={() => game.read_("group", g.uid)}>{g.name}</button></h3>
			{#if g.score}<div class="score"><span>{g.word}</span><button aria-label="{g.word} with {g.name}: less" disabled={g.score.value <= g.min} onclick={() => game.rate(g, -1)}>−</button><b><Tap num={g.score} title="{g.word}: {g.name}" /></b><button aria-label="{g.word} with {g.name}: more" disabled={g.score.value >= g.max} onclick={() => game.rate(g, 1)}>+</button></div>{/if}
		</div>
		{#if g.asks}<label class="line">{g.asks} <input class="which" type="text" maxlength="60" value={g.which ?? ""} aria-label={g.asks} onchange={e => { const v = e.currentTarget.value.trim(); game.member(g.id, m => { if (v) m.which = v; else delete m.which; }); }}></label>{/if}
		{#if g.sort === "friend"}<label class="line tick"><input type="checkbox" checked={!!g.beloved} onchange={e => { const on = e.currentTarget.checked; game.member(g.id, m => { if (on) m.beloved = true; else delete m.beloved; }); }}> This student is your Beloved</label>{/if}
		{#each keyed(got(g), r => r.title) as {one: r, nth} (nth)}
			{@const f = featureOf(g, r.title)}
			<details><summary><span>{short(g, r.title)}<small>{glance(r)}</small></span>{#each f?.numbers ?? [] as n}<em>{n.label} {n.plus ? signed(n.num.value) : n.num.value}{n.unit ?? ""}</em>{/each}</summary><div class="entry"><Entries entries={f?.entries ?? r.entries} depth={1} mine refs="skip" /></div></details>
		{:else}<p class="soft">Nothing yet at this {g.word?.toLowerCase() ?? "point"}.</p>{/each}
		{#if next(g).length}<details class="later"><summary><span>Later: {short(g, next(g)[0].title)}{next(g).length > 1 ? ` and ${next(g).length - 1} more` : ""}</span></summary><div class="entry">{#each keyed(next(g), r => r.title) as {one: r, nth} (nth)}<h4>{short(g, r.title)}</h4><Entries entries={r.entries} depth={2} mine />{/each}</div></details>{/if}
		<p class="ends"><button class="words" onclick={() => { game.join(g.uid); game.say(`${g.name}: no longer.`, () => game.undo(), "Undo this"); }}>Leave</button></p>
	</section>
{:else}<p class="soft">Nobody yet. Factions, guilds, gods and patrons give more the longer your hero serves them.</p>{/each}
{#if s.pointed.length}<p class="line">Your hero's story points to {#each s.pointed as u, i}{i ? ", " : ""}<button class="link" onclick={() => game.join(u)}>{db.need("group", u).name}</button>{/each}.</p>{/if}
<p class="line"><button class="link" onclick={() => (game.joining = true)}>Join a faction, guild, god or patron</button></p>

<Bastion />

<style>
	h2 { font: 700 23px/1.15 var(--title); color: var(--deep); margin: 16px 0 3px; }
	h2:first-child { margin-top: 0; }
	section { margin: 4px 0 14px; padding-top: 6px; border-top: 1px solid rgb(var(--line) / .5); }
	section:first-of-type { border-top: 0; }
	.head { display: flex; align-items: baseline; justify-content: space-between; gap: 14px; }
	h3 { font: 700 20px/1.2 var(--title); color: var(--ink); }
	h3 .link { font: inherit; text-align: left; }
	h4 { font: 700 16.5px/1.3 var(--title); color: var(--deep); margin-top: 8px; }
	.score { display: flex; align-items: baseline; gap: 8px; white-space: nowrap; }
	.score span { font-style: italic; font-size: 15px; color: var(--ink-soft); }
	.score b { min-width: 2ch; text-align: center; font: 700 21px/1 var(--title); }
	.score button:not(:global(.tap)) { width: 26px; height: 26px; font-size: 20px; line-height: 1; color: var(--deep); border-radius: 50%; }
	.score button:disabled { opacity: .35; }
	details { border-bottom: 1px solid rgb(var(--line) / .28); }
	summary { display: flex; align-items: baseline; gap: 12px; list-style: none; cursor: pointer; padding: 5px 0 6px; }
	summary span { flex: 1; min-width: 0; font-weight: 500; font-size: 17px; }
	summary small { font: italic 400 14.5px/1.3 var(--text); color: var(--ink-soft); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	details[open] summary small { display: none; }
	summary:hover span, details[open] summary span { color: var(--deep); }
	.later summary span { font-weight: 400; font-style: italic; color: var(--ink-soft); }
	em { font-size: 15px; color: var(--ink-soft); white-space: nowrap; }
	.entry { padding: 2px 0 12px 14px; font-size: 16px; }
	.line { display: block; font-size: 16.5px; line-height: 1.38; margin-top: 6px; }
	.which { width: 190px; background: none; border: 0; border-bottom: 1.5px solid var(--ink-faint); color: var(--ink); padding: 2px 4px; }
	.tick { font-style: italic; }
	.soft { font-style: italic; color: var(--ink-soft); padding: 4px 0; font-size: 16px; }
	.ends { text-align: right; margin-top: 3px; }
</style>
