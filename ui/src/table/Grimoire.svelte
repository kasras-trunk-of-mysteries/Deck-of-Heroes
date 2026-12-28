<script lang="ts">
	// The Omniscient Grimoire. On the left what is looked for, on the right the page it stands on.
	import {onMount, setContext, tick} from "svelte";
	import {keyed} from "../lib/keyed.ts";
	import {GROUPS, grimoire as g, type Hit, type Row} from "../lib/grimoire.svelte.ts";
	import type {Place} from "../lib/rich.ts";
	import Chapter from "../text/Chapter.svelte";
	import Reading from "../text/Reading.svelte";
	import {game} from "../lib/game.svelte.ts";
	import Device from "./Device.svelte";
	import Draw from "./Draw.svelte";
	import Tabs from "./Tabs.svelte";

	let field = $state<HTMLInputElement>(), leaf = $state<HTMLElement>(), left = $state<HTMLElement>();
	let typed = $state(g.find);
	/** Whether every kind to narrow the search to is on show. */
	let every = $state(false);
	const STEP = 14;
	let more = $state<Record<string, number>>({});
	const upTo = (k: string) => more[k] ?? STEP;
	const show = (k: string) => { more = {...more, [k]: upTo(k) + STEP * 4}; };
	onMount(() => { void g.open(); field?.focus(); });

	/** The search waits until the fingers rest for a moment. */
	let wait: ReturnType<typeof setTimeout> | undefined;
	function type (): void { clearTimeout(wait); wait = setTimeout(look, typed.length < 3 ? 160 : 110); }
	function look (): void { clearTimeout(wait); if (g.find !== typed) { g.find = typed; more = {}; g.stories = false; left?.scrollTo({top: 0}); } }
	function pick (group: string | null): void { look(); g.within = null; g.group = group; more = {}; left?.scrollTo({top: 0}); }
	const open = (r: Row) => g.turn(r.kind, r.id);

	const a = $derived(g.answer);
	const word = $derived(GROUPS.find(x => x[0] === g.group)?.[1] ?? "");
	const now = $derived(g.now);
	$effect(() => { void now; void tick().then(() => leaf?.scrollTo({top: 0})); });

	// ------------------------------------------------------------ the book itself
	let tome = $state<HTMLElement>(), recto = $state<HTMLElement>();
	/** How far into the book the open page lies: the leaves on the left grow as those on the right get fewer. */
	const part = $derived(!now ? -1 : now.kind === "page" ? GROUPS.findIndex(x => x[0] === (g.tome(now.id.split("/")[0])?.story ? "story" : "book")) : GROUPS.findIndex(x => x[2].includes(now.kind as any)));
	const deep = $derived(part < 0 ? .06 : .12 + .8 * part / (GROUPS.length - 1));
	const head = $derived(!now ? "" : now.kind === "page" ? g.tome(now.id.split("/")[0])?.name ?? "" : part < 0 ? "" : `Of ${GROUPS[part][1]}`);

	/** Turns a leaf over the spine: the old page lifts, the new one lies under it. Going back, the leaf returns. */
	let length = 0, going: HTMLElement | undefined;
	const copy = (): HTMLElement => {
		const c = recto!.cloneNode(true) as HTMLElement;
		c.classList.remove("right"); c.classList.add("face");
		for (const e of c.querySelectorAll("[id]")) e.removeAttribute("id");
		return c;
	};
	function lay (sheet: HTMLElement, at: number): void {
		Object.assign(sheet.style, {left: `${recto!.offsetLeft}px`, top: `${recto!.offsetTop}px`, width: `${recto!.offsetWidth}px`, height: `${recto!.offsetHeight}px`});
		sheet.inert = true; sheet.setAttribute("aria-hidden", "true");
		tome!.append(sheet);
		sheet.querySelector(".in")?.scrollTo({top: at});
	}
	$effect.pre(() => {
		void now;
		const back = g.trail.length < length, first = !length;
		length = g.trail.length;
		if (!tome || !recto || game.still || first && back) return;
		going?.dispatchEvent(new Event("animationend"));
		const old = copy(), at = leaf?.scrollTop ?? 0, sheet = document.createElement("div"), blank = document.createElement("div");
		sheet.className = `turning${back ? " back" : ""}`; blank.className = "face blank-side";
		const end = () => { sheet.remove(); under?.remove(); if (going === sheet) going = undefined; };
		let under: HTMLElement | undefined;
		sheet.addEventListener("animationend", end, {once: true});
		going = sheet;
		if (back) {
			under = document.createElement("div"); under.className = "turning under"; under.append(old); lay(under, at);
			sheet.append(blank); lay(sheet, 0);
			void tick().then(() => { if (going === sheet) sheet.append(copy()); });
		} else { sheet.append(old, blank); lay(sheet, at); }
	});

	/** The first long paragraph of a page begins with a painted letter. */
	function paint (box: HTMLElement): {destroy: () => void} {
		const look = () => {
			const all = [...box.querySelectorAll<HTMLElement>("article p")].filter(p => !p.closest("table, .inset, .aloud, header, li, blockquote, details, .statblock") && !p.matches(".way, .on, .hint, .kind, .run"));
			const p = all.slice(0, 2).find(x => (x.textContent?.trim().length ?? 0) > 190 && /^["“]?[A-Z]/.test(x.textContent!.trim()) && !x.firstElementChild?.matches(".run:first-child, b:first-child") || false);
			for (const x of box.querySelectorAll(".painted")) if (x !== p) x.classList.remove("painted");
			p?.classList.add("painted");
		};
		const o = new MutationObserver(look);
		o.observe(box, {childList: true, subtree: true}); look();
		return {destroy: () => o.disconnect()};
	}
	setContext("places", (p: Place["place"]) => void g.go(p));

	const n = (x: number) => x.toLocaleString("en-US");
	const total = $derived(GROUPS.reduce((s, [k]) => s + (k === "book" || k === "story" ? 0 : g.counts[k] ?? 0), 0));
	const books = $derived(g.shelf.filter(t => !t.story)), stories = $derived(g.shelf.filter(t => t.story));
	const size = (k: string) => (k === "book" ? books.length : k === "story" ? stories.length : g.counts[k] ?? 0);

	function key (e: KeyboardEvent): void {
		if (e.altKey && e.key === "ArrowLeft" && g.trail.length > 1) { e.preventDefault(); g.back(); return; }
		const inside = left?.contains(e.target as Node) || e.target === field;
		if (!inside) return;
		const rows = [...left!.querySelectorAll<HTMLButtonElement>(".row")], at = rows.indexOf(e.target as HTMLButtonElement);
		if (e.key === "ArrowDown") { e.preventDefault(); rows[at + 1]?.focus(); } else if (e.key === "ArrowUp" && at >= 0) { e.preventDefault(); (at ? rows[at - 1] : field)?.focus(); } else if (e.key === "Enter" && e.target === field) { look(); void tick().then(() => left?.querySelector<HTMLButtonElement>(".row")?.click()); }
	}
</script>

<svelte:window onkeydown={key} />
{#snippet row(h: Hit)}
	<button class="row" class:here={now?.kind === h.row.kind && now?.id === h.row.id} onclick={() => open(h.row)}><b>{h.row.name}</b> <small>{h.row.note}</small>{#if h.hit}<span class="said">{h.lead}<mark>{h.hit.slice(0, h.len)}</mark>{h.hit.slice(h.len)}</span>{/if}</button>
{/snippet}
{#snippet list(key: string, title: string, hits: Hit[])}
	{#if hits.length}
		<h3>{title} <small>{n(hits.length)}</small></h3>
		{#each keyed(hits.slice(0, upTo(key)), h => h.row.kind + h.row.id) as {one: h, nth} (nth)}{@render row(h)}{/each}
		{#if hits.length > upTo(key)}<button class="words more" onclick={() => show(key)}>Show more</button>{/if}
	{/if}
{/snippet}

<div class="table">
	<header><span></span><Tabs /><button class="words" onclick={() => (game.drawer = true)}>Table rules</button></header>
	<div class="tome" bind:this={tome} style:--deep-in={deep}>
		<i class="cover"></i><i class="band"></i><i class="band low"></i><i class="stack"></i><i class="stack far"></i>
		<div class="leaf paper verso">
			<p class="head">Omniscient Grimoire</p>
			<div class="top">
				<input bind:this={field} type="text" placeholder="Search everything" aria-label="Search everything" bind:value={typed} oninput={type} onfocus={e => e.currentTarget.select()} spellcheck="false">
				{#if g.group || g.within}<p class="only">Only {g.within ? g.within.name : word}. <button class="words" onclick={() => pick(null)}>Search everything</button></p>{/if}
			</div>
			<div class="scroll in" bind:this={left}>
				{#if g.state === "failed"}<p class="hint">The Grimoire could not be opened. <button class="words" onclick={() => void g.open()}>Try again</button></p>
				{:else if g.state !== "open"}<p class="hint">The pages are turning…</p>
				{:else if g.find.trim()}
					{#if !g.group && !g.within}
						{@const kinds = GROUPS.filter(([k]) => a.by[k])}
						{#if kinds.length > 1}<p class="kinds">{#each every ? kinds : kinds.slice(0, 3) as [k, name]}<button class="words" onclick={() => pick(k)}>{name} <small>{n(a.by[k])}</small></button>{/each}{#if kinds.length > 3}<button class="words" onclick={() => (every = !every)}>{every ? "fewer" : "more kinds…"}</button>{/if}</p>{/if}
					{/if}
					{#if a.guess}<p class="hint">Nothing is called “{g.find.trim()}”. These come closest.</p>{/if}
					{@render list("names", "By name", a.names)}
					{@render list("texts", "In the text", a.texts)}
					{#if a.storyNames.length + a.storyTexts.length}
						<h3>In adventures <small>{n(a.storyNames.length + a.storyTexts.length)}</small></h3>
						{#if g.stories}{#each keyed(a.storyNames.slice(0, upTo("sn")), h => h.row.kind + h.row.id) as {one: h, nth} (nth)}{@render row(h)}{/each}{#if a.storyNames.length > upTo("sn")}<button class="words more" onclick={() => show("sn")}>Show more</button>{/if}
							{#each keyed(a.storyTexts.slice(0, upTo("st")), h => h.row.kind + h.row.id) as {one: h, nth} (nth)}{@render row(h)}{/each}{#if a.storyTexts.length > upTo("st")}<button class="words more" onclick={() => show("st")}>Show more</button>{/if}
						{:else}<p class="hint">They can give a story away. <button class="words" onclick={() => (g.stories = true)}>Show them</button></p>{/if}
					{/if}
					{#if !a.names.length && !a.texts.length && !a.storyNames.length && !a.storyTexts.length}<p class="hint">{g.read < 1 ? "Nothing yet. The books are still being opened…" : "Nothing in any book fits these words."}</p>{/if}
				{:else if g.within}
					{@const t = g.within}
					{#each t.chapters as c, i}<button class="row" class:here={now?.id === `${t.id}/${i}/0`} onclick={() => g.turn("page", `${t.id}/${i}/0`)}><b>{c}</b></button>{/each}
				{:else if g.group === "book" || g.group === "story"}
					{#each keyed(g.group === "book" ? books : stories, t => t.id) as {one: t, nth} (nth)}<button class="row" class:here={now?.id === t.id} onclick={() => g.turn("page", t.id)}><b>{t.name}</b> <small>{t.published.slice(0, 4)}</small></button>{/each}
				{:else if g.group}
					{#each keyed(g.all.slice(0, upTo("all") * 4), r => r.kind + r.id) as {one: r, nth} (nth)}{@render row({row: r})}{/each}
					{#if g.all.length > upTo("all") * 4}<button class="words more" onclick={() => show("all")}>Show more</button>{/if}
				{:else}
					{#each GROUPS as [k, name]}<button class="row group" onclick={() => pick(k)}><b>{name}</b> <small>{size(k) ? n(size(k)) : ""}</small></button>{/each}
				{/if}
			</div>
			{#if g.state === "open" && g.read < 1}<p class="reading">Opening the books… {Math.round(g.read * 100)}%</p>{/if}
		</div>
		<div class="leaf paper recto right" bind:this={recto}>
			<p class="head">{head}</p>
			{#if g.trail.length > 1}<button class="words back" onclick={() => g.back()}>‹ Back</button>{/if}
			<div class="scroll in" bind:this={leaf} use:paint>
				{#if !now}
					<div class="blank"><Device kind="eye" /><h2>Omniscient Grimoire</h2><Device kind="vine" /><p>Every spell, creature, item and rule, {g.shelf.length ? `${n(total)} entries, with the full text of ${books.length} books and ${stories.length} adventures` : "every book and every adventure"}.</p><p>Type a name, half a word, or anything you remember from a text.</p></div>
				{:else}
					{#key now}{#if now.kind === "page"}<Chapter id={now.id} onsearch={t => { typed = ""; look(); g.within = t; field?.focus(); }} />{:else}<Reading kind={now.kind} uid={now.id}>{#snippet lead()}{#if now && (now.kind === "deck" || now.kind === "item" && game.db!.get("deck", now.id))}<Draw uid={now.id} />{/if}{/snippet}</Reading>{/if}<div class="tail"><Device kind="vine" /></div>{/key}
				{/if}
			</div>
		</div>
		<i class="fold"></i><i class="ribbon"></i>
	</div>
</div>

<style>
	.table { height: 100%; display: flex; flex-direction: column; padding: 18px 34px 16px; }
	header { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 0 20px; }
	header > :last-child { justify-self: end; }

	/* An old book, lying open: tooled leather below, then the cut edges of all its leaves, then the two that are read */
	.tome {
		--text: "Clear Numbers", "IM Fell English", "Alegreya", serif; --caps: "Clear Numbers", "IM Fell English SC", "Alegreya SC", serif;
		--ink: var(--page-ink); --ink-soft: var(--page-soft); --red: var(--page-red);
		position: relative; isolation: isolate; flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); width: 100%; max-width: 1250px; margin: 10px auto 0; padding: 17px 31px 23px;
		font-family: var(--text); font-size: 18px; perspective: 2400px; filter: drop-shadow(0 24px 26px rgb(var(--shade) / .65));
	}
	.cover { position: absolute; inset: 0; z-index: -3; border-radius: 7px; border: 26px solid transparent; border-image: var(--tex-cover) 60 fill / 26px stretch; box-shadow: inset 0 0 0 1px rgb(20 4 2 / .8), inset 0 0 22px rgb(20 4 2 / .75); }
	.cover::after { content: ""; position: absolute; inset: -26px; border-radius: 7px; background: linear-gradient(90deg, transparent calc(50% - 34px), rgb(12 2 1 / .75) calc(50% - 16px), rgb(var(--spine) / .5) 50%, rgb(12 2 1 / .75) calc(50% + 16px), transparent calc(50% + 34px)), radial-gradient(ellipse at 45% 20%, rgb(255 214 140 / .14), rgb(16 4 2 / .38) 90%); }
	/* The striped silk sewn over the ends of the spine */
	.band { position: absolute; left: calc(50% - 25px); top: 11px; width: 50px; height: 9px; z-index: -1; border-radius: 50% 50% 0 0 / 80% 80% 0 0; background: linear-gradient(rgb(255 240 200 / .25), rgb(30 8 2 / .55)), repeating-linear-gradient(97deg, var(--silk) 0 4px, var(--silk-light) 4px 8px); }
	.low { top: auto; bottom: 14px; border-radius: 0 0 50% 50% / 0 0 80% 80%; }
	.stack { position: absolute; z-index: -2; top: 23px; bottom: 15px; left: calc(29px - 11px * var(--deep-in)); right: 50%; border-radius: 3px 0 0 5px; background: linear-gradient(90deg, rgb(var(--page-shade) / .5), transparent 16px), linear-gradient(0deg, rgb(var(--page-shade) / .55), transparent 9px), repeating-linear-gradient(0deg, var(--leaf-a) 0 1px, var(--leaf-b) 1px 2px, var(--leaf-c) 2px 3px, var(--leaf-d) 3px 4px) bottom / 100% 10px no-repeat, repeating-linear-gradient(90deg, var(--leaf-a) 0 1px, var(--leaf-b) 1px 2px, var(--leaf-c) 2px 3px, var(--leaf-d) 3px 4px); box-shadow: 0 2px 5px rgb(10 2 0 / .7); }
	.far { left: 50%; right: calc(18px + 11px * var(--deep-in)); border-radius: 0 3px 5px 0; background: linear-gradient(270deg, rgb(var(--page-shade) / .5), transparent 16px), linear-gradient(0deg, rgb(var(--page-shade) / .55), transparent 9px), repeating-linear-gradient(0deg, var(--leaf-a) 0 1px, var(--leaf-b) 1px 2px, var(--leaf-c) 2px 3px, var(--leaf-d) 3px 4px) bottom / 100% 10px no-repeat, repeating-linear-gradient(90deg, var(--leaf-a) 0 1px, var(--leaf-b) 1px 2px, var(--leaf-c) 2px 3px, var(--leaf-d) 3px 4px); }

	.leaf { position: relative; isolation: isolate; min-height: 0; min-width: 0; display: flex; flex-direction: column; padding: 17px 0 24px; background: none; box-shadow: none; text-shadow: 0 0 .7px rgb(var(--page-shade) / .45); }
	.leaf::before { content: ""; position: absolute; inset: 0; z-index: -1; -webkit-mask: var(--cut) center / 100% 100% no-repeat; mask: var(--cut) center / 100% 100% no-repeat; }
	.verso { --cut: url("/tex/cut-left.svg"); }
	.recto { --cut: url("/tex/cut-right.svg"); }
	/* The paper swells beside the fold and darkens where hands and air have reached it */
	.verso::before, :global(.turning .blank-side)::before { background: linear-gradient(270deg, rgb(var(--page-shade) / .72), rgb(var(--page-shade) / .36) 3.5%, rgb(var(--page-shade) / .11) 9%, transparent 15%, rgb(var(--sheen) / .34) 23%, transparent 42%), radial-gradient(ellipse 74% 70% at 54% 48%, transparent 62%, rgb(var(--page-shade) / .27) 100%), linear-gradient(90deg, rgb(var(--page-shade) / .36), transparent 7%), linear-gradient(var(--page), var(--page)), url("/tex/leaf-left.webp") center / 100% 100%; background-blend-mode: normal, normal, normal, multiply, normal; }
	.recto::before { background: linear-gradient(90deg, rgb(var(--page-shade) / .72), rgb(var(--page-shade) / .36) 3.5%, rgb(var(--page-shade) / .11) 9%, transparent 15%, rgb(var(--sheen) / .34) 23%, transparent 42%), radial-gradient(ellipse 74% 70% at 46% 48%, transparent 62%, rgb(var(--page-shade) / .27) 100%), linear-gradient(270deg, rgb(var(--page-shade) / .36), transparent 7%), linear-gradient(var(--page), var(--page)), url("/tex/leaf-right.webp") center / 100% 100%; background-blend-mode: normal, normal, normal, multiply, normal; }
	/* The thread that holds the leaves, and the dark between them */
	.fold { position: absolute; z-index: 2; pointer-events: none; left: calc(50% - 3px); top: 25px; bottom: 29px; width: 6px; background: linear-gradient(90deg, transparent, rgb(26 10 2 / .8), transparent); }
	.fold::after { content: ""; position: absolute; left: 2px; width: 2px; top: 9%; bottom: 9%; background: repeating-linear-gradient(0deg, var(--leaf-c) 0 26px, transparent 26px 33.3%); opacity: .75; }
	.ribbon { position: absolute; z-index: 3; pointer-events: none; left: calc(50% + 9px); bottom: -9px; width: 11px; height: 92px; background: linear-gradient(90deg, rgb(0 0 0 / .35), rgb(255 190 160 / .16) 45%, rgb(0 0 0 / .3)), var(--ribbon); clip-path: polygon(0 0, 100% 0, 100% 100%, 50% calc(100% - 7px), 0 100%); -webkit-mask: linear-gradient(transparent, #000 46%); mask: linear-gradient(transparent, #000 46%); }

	.head { flex: none; height: 22px; padding: 0 34px; font: 400 15.5px/20px var(--caps); letter-spacing: .05em; text-align: center; color: var(--ink-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.top { padding: 2px 44px 6px 36px; }
	input { width: 100%; padding: 3px 4px 7px; border: 0; border-bottom: 1.5px solid var(--ink-soft); background: none; color: var(--ink); font: 400 25px/1.2 var(--text); user-select: text; }
	input::placeholder { color: var(--ink-soft); opacity: .85; font-style: italic; }
	input:focus { outline: none; border-color: var(--deep); }
	.only { font-size: 16.5px; margin-top: 6px; color: var(--ink-soft); }
	.in { flex: 1; min-height: 0; padding: 4px 44px 10px 36px; scrollbar-color: rgb(var(--line) / .5) transparent; }
	.recto .in { padding: 4px 34px 10px 48px; }
	.kinds { display: flex; flex-wrap: wrap; gap: 0 12px; margin: 0 -6px 2px; font-size: 16.5px; }
	h3 { font: 700 21px/1.2 var(--title); color: var(--deep); margin: 13px 0 3px; }
	small { font: italic 15.5px/1.25 var(--text); color: var(--ink-soft); }
	/* A list as the old indexes have it: the first letter touched in red, what follows set in */
	.row { display: block; width: 100%; padding: 3.5px 0 3.5px 18px; text-indent: -18px; color: var(--ink); line-height: 1.24; overflow-wrap: anywhere; }
	.row b { display: inline-block; text-indent: 0; font-weight: 400; font-size: 19px; }
	.row b::first-letter { color: var(--red); }
	.row:hover b, .here b { color: var(--red); }
	.here b { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
	.group { display: flex; align-items: baseline; gap: 8px; padding: 6px 0 7px; text-indent: 0; }
	.group::after { content: ""; order: 1; flex: 1; height: 2px; background: radial-gradient(circle, var(--ink-soft) 1px, transparent 1.2px) 0 0 / 8px 2px; opacity: .8; }
	.group b { font-size: 21px; }
	.group small { order: 2; font: 400 18px/1 var(--text); }
	.said { display: block; text-indent: 0; font-size: 16px; line-height: 1.3; color: var(--ink-soft); margin-top: 1px; }
	mark { background: none; color: var(--red); }
	.more { margin: 5px 0 0 -6px; }
	.hint { font-style: italic; color: var(--ink-soft); margin: 8px 0; }
	.reading { padding: 4px 36px 0; font: italic 15px/1.2 var(--text); color: var(--ink-soft); }
	.back { align-self: flex-start; margin: -24px 0 0 40px; }
	.tail { padding: 22px 0 8px; color: var(--ink-soft); opacity: .8; }
	.blank { min-height: 100%; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; gap: 14px; padding: 0 22px; color: var(--ink-soft); font-size: 19px; }
	.blank h2 { font: 700 44px/1.02 var(--title); color: var(--deep); }

	/* The text of the page */
	.recto :global(.entry) { font-size: 18.5px; line-height: 1.36; }
	.recto :global(.entry table) { font-size: 1em; }
	.recto :global(.painted::first-letter) { float: left; font: 700 54px/58px "Almendra", serif; padding: 4px 12px 4px 13px; margin: 5px 11px 0 0; color: #f6e7bd; background: var(--tex-initial) center / 100% 100%; text-shadow: 0 1px 3px #2a0603; }

	/* A leaf on its way over */
	:global(.turning) { position: absolute; z-index: 4; transform-origin: 0 50%; transform-style: preserve-3d; pointer-events: none; animation: over .46s cubic-bezier(.45, .05, .5, 1) forwards; }
	:global(.turning.back) { animation-name: home; }
	:global(.turning.under) { z-index: 1; animation: none; }
	:global(.turning > .face) { position: absolute !important; inset: 0; backface-visibility: hidden; }
	:global(.turning > .blank-side) { transform: rotateY(180deg); isolation: isolate; --cut: url("/tex/cut-left.svg"); }
	:global(.turning > .blank-side)::before { content: ""; position: absolute; inset: 0; -webkit-mask: var(--cut) center / 100% 100% no-repeat; mask: var(--cut) center / 100% 100% no-repeat; }
	@keyframes -global-over { from { transform: rotateY(0); } 82% { opacity: 1; } to { transform: rotateY(-180deg); opacity: 0; } }
	@keyframes -global-home { from { transform: rotateY(-180deg); } to { transform: rotateY(0); } }
</style>
