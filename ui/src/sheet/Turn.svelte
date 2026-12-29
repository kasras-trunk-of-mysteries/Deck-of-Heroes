<script lang="ts">
	// Everything the hero can do on a turn, sorted by what it costs. The sentence under each name is the book's own.
	import {freeWords, rulesToRead, spellstrike, turnOf, whence, WHENS, type Move, type Resource, type SpellMove, type When} from "../../../engine/index.ts";
	import {keyed} from "../lib/keyed.ts";
	import {game} from "../lib/game.svelte.ts";
	import {throwSpell} from "../lib/throwspell.ts";
	import Die from "../dice/Die.svelte";
	import Entries from "../text/Entries.svelte";
	import Rich from "../text/Rich.svelte";
	import Tap from "../text/Tap.svelte";
	import Term from "../text/Term.svelte";
	import Attacks from "./Attacks.svelte";
	/** `left`: how many uses remain, while the hero is being played. `all`: nothing folded or shortened, for paper. */
	let {left, all = false, onuse, oncast}: {left?: (r: Resource) => number; all?: boolean; onuse?: (r: Resource) => void; oncast?: (x: {spell: SpellMove["spell"]}) => void} = $props();
	const s = $derived(game.sheet!), db = game.db!;
	const t = $derived(turnOf(s, db, game.hero!.edition));
	const NAME: Record<When, string> = {action: "Action", bonus: "Bonus Action", reaction: "Reaction", free: "Free", check: "Check the text"};
	const SAY: Record<When, string> = {
		action: "One on your turn", bonus: "One on your turn", reaction: "One until your next turn starts, also on someone else's turn",
		free: "Costs no action of its own: it comes with something else", check: "These offer something, but the text doesn't say in so many words what it costs",
	};
	const value = (n: Move["numbers"][number]) => `${n.plus && n.num.value >= 0 ? "+" : ""}${n.num.value}${n.unit ?? ""}`;
	const uses = (r: Resource) => (r.max.value >= 99 ? "unlimited" : left ? `${left(r)} of ${r.max.value} left` : r.die ? `${r.max.value} × ${r.die}` : `${r.max.value} ${r.max.value === 1 ? "use" : "uses"}`);
	const sort = (w: When) => ({own: t.moves.filter(m => m.when === w && !m.item), pack: t.moves.filter(m => m.when === w && m.item), spells: [...Map.groupBy(t.spells.filter(x => x.when === w), x => x.spell.ent.level as number)], common: t.common.filter(c => c.when === w)});
	const house = $derived(rulesToRead(db).filter(e => s.rules.includes(e._uid)));
	/** Its dice without casting it: for a cantrip, or for a spell that is already at work. */
	const dice = (x: SpellMove) => (all ? null : spellstrike(s, x.spell, x.spell.at ?? x.spell.ent.level, false));
	const line = (x: SpellMove) => [x.weapon ? "an attack with your weapon" : "", x.dc ? `${x.save} save, DC ${x.dc}` : "", x.roll, ...freeWords(x.spell)].filter(Boolean).join("; ");
</script>

{#snippet move(m: Move)}
	<div class="move"><p><button class="link name" onclick={() => game.read_(m.kind, m.uid)}>{m.name}</button>{#if m.of}<small>{m.of}</small>{/if}<span class="num">{#each m.numbers as n, i}{i ? ", " : ""}{n.label} <Tap num={n.num} title="{m.name}: {n.label}" plus={n.plus} text={value(n)} />{/each}{#if m.uses}{m.numbers.length ? "; " : ""}<span class:none={left && left(m.uses) < 1}>{m.uses.name !== m.name && !m.name.includes(m.uses.name) ? `${m.uses.name}: ` : ""}{uses(m.uses)}</span>{/if}</span>{#if onuse && m.uses && left && left(m.uses) > 0 && m.uses.max.value < 99}<button class="link do" onclick={() => onuse(m.uses!)}>use</button>{/if}</p>
		<p class="say" class:all><Rich text={m.text} mine /></p></div>
{/snippet}

{#each WHENS as w}
	{@const g = sort(w)}
	{#if g.own.length || g.pack.length || g.spells.length || g.common.length}
		<section>
			<h2><Term word={w === "check" || w === "free" ? undefined : NAME[w]}>{NAME[w]}</Term></h2><p class="when">{SAY[w]}</p>
			{#if w === "action" && t.attacks.length}<Attacks />{/if}
			{#each keyed(g.own, m => m.id) as {one: m, nth} (nth)}{@render move(m)}{/each}
			{#each keyed(g.spells, ([level, list]) => level) as {one: [level, list], nth} (nth)}
				<h3>{level ? `Level ${level} spells` : "Cantrips"}</h3>
				{#each keyed(list, x => x.id) as {one: x, nth} (nth)}<p class="spell"><button class="link name" onclick={() => game.read_("spell", x.spell.uid)}>{x.spell.ent.name}</button>{#if x.spell.from.kind !== "class" || x.spell.through}<small>{whence(x.spell)}</small>{/if}<span class="num">{#if x.hit}<Tap num={x.hit} title="{x.spell.ent.name}: to hit" plus /> to hit{line(x) ? "; " : ""}{/if}{line(x)}</span>{#if oncast && (x.spell.ent.level || x.spell.ent.duration?.some((d: any) => d.concentration))}<button class="link do" aria-label="Cast {x.spell.ent.name}" onclick={() => oncast(x)}>cast</button>{/if}{#if dice(x)}<button class="throw noprint" aria-label="Roll {x.spell.ent.name}" title={x.spell.ent.level ? "Roll its dice without casting it" : "Roll it"} onclick={() => throwSpell(dice(x), s, true)}><Die die="d20" size={22} text="20" /></button>{/if}</p>{/each}
			{/each}
			{#if g.pack.length}<details open={all || w === "check" && !g.own.length}><summary>From your pack <small>{g.pack.length}</small></summary>{#each keyed(g.pack, m => m.id) as {one: m, nth} (nth)}{@render move(m)}{/each}</details>{/if}
			{#if g.common.length}<p class="common"><em>Anyone can:</em> {#each g.common as c, i}{i ? ", " : ""}<button class="link" onclick={() => game.read_("action", c.ent._uid)}>{c.ent.name}</button>{/each}.</p>{/if}
		</section>
	{/if}
{/each}
{#if t.slow.length}<p class="common"><em>Takes longer than a turn:</em> {#each t.slow as p, i}{i ? ", " : ""}<button class="link" onclick={() => game.read_("spell", p.uid)}>{p.ent.name}</button>{#if oncast} (<button class="link do" aria-label="Cast {p.ent.name}" onclick={() => oncast({spell: p})}>cast</button>){/if}{/each}.</p>{/if}
{#if t.rest.length}<p class="common"><em>Everything else your hero has:</em> {#each t.rest as r, i}{i ? ", " : ""}<button class="link" onclick={() => game.read_(r.kind, r.uid)}>{r.name}</button>{r.why ? ` (${r.why})` : ""}{/each}.</p>{/if}

{#if house.length}<section><h2>At your table</h2><p class="when">Optional rules you play with</p>{#each keyed(house, e => e._uid) as {one: e, nth} (nth)}<details open={all}><summary>{e.name}</summary><div class="say all"><Entries entries={e.entries} depth={3} /></div></details>{/each}</section>{/if}

<style>
	section { margin-bottom: 20px; break-inside: auto; }
	h2 { font: 700 24px/1.15 var(--title); color: var(--deep); }
	h3 { font: 700 18px/1.2 var(--title); color: var(--deep); margin: 11px 0 1px; }
	h2, .when { break-after: avoid; }
	.when { font-size: 14.5px; font-style: italic; color: var(--ink-soft); line-height: 1.25; padding-bottom: 5px; border-bottom: 1.5px solid var(--ink-soft); }
	.move { padding: 6px 0 7px; border-bottom: 1px solid rgb(var(--line) / .28); break-inside: avoid; }
	.move > p:first-child, .spell { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; }
	.name { font-weight: 500; font-size: 17.5px; line-height: 1.25; text-decoration: none; }
	.name:hover { color: var(--deep); text-decoration: underline; }
	.num { margin-left: auto; font-size: 15px; font-style: italic; color: var(--ink-soft); text-align: right; line-height: 1.3; }
	.do { font-size: 15.5px; font-style: italic; color: var(--deep); }
	.throw { align-self: center; display: grid; place-items: center; width: 27px; height: 27px; margin: -2px 0; color: var(--deep); transition: transform .12s; } .throw:hover { transform: rotate(-12deg) scale(1.12); } .throw :global(text) { fill: var(--ink); }
	.none { text-decoration: line-through; }
	small { font-size: 14px; font-style: italic; color: var(--ink-soft); }
	.say { font-size: 15px; line-height: 1.32; color: var(--ink-soft); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.say.all { display: block; }
	.spell { padding: 3px 0 4px; border-bottom: 1px solid rgb(var(--line) / .2); break-inside: avoid; }
	details { margin-top: 8px; }
	summary { font: 700 18px/1.3 var(--title); color: var(--deep); cursor: pointer; }
	.common { font-size: 15.5px; line-height: 1.4; margin-top: 9px; }
	em { color: var(--ink-soft); }
</style>
