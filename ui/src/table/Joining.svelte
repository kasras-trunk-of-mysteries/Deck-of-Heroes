<script lang="ts">
	// Who the hero belongs to: every faction, guild, house, god, patron, company position and fellow student of the books.
	import {worldOf, type Ent, type GroupInfo, type Option} from "../../../engine/index.ts";
	import {game} from "../lib/game.svelte.ts";
	import Catalog from "./Catalog.svelte";
	const db = game.db!, hero = $derived(game.hero!);
	const SHELF: [string, string][] = [["faction", "Factions, guilds and houses"], ["god", "Gods who reward piety"], ["patron", "Patrons of the whole party"], ["company", "Positions in Acquisitions Incorporated"], ["club", "Strixhaven clubs"], ["job", "Strixhaven jobs"], ["friend", "Fellow students"]];
	const option = (e: Ent): Option => ({id: e._uid, label: e.name, kind: "group", uid: e._uid, book: e._mine ? "Made by you" : db.bookName(e.source)});
	// Belonging is a matter of the story, so the books of both editions are open to everyone
	const all = $derived.by(() => { void hero; return db.all("group"); });
	const by = (l: Ent[]) => l.map(option).sort((a, b) => a.label.localeCompare(b.label));
	const shelves = $derived(SHELF.map(([kind, title]) => ({kind, title, own: kind === "faction" || kind === "patron" ? {kind: "group" as const, f: {sort: kind}} : undefined, list: by(all.filter(e => (e as unknown as GroupInfo).sort === kind))})));
	const world = $derived(worldOf(hero)), near = $derived(new Set(game.sheet!.pointed));
	const first = $derived([
		{title: "Your hero's story points here", list: by(all.filter(e => near.has(e._uid)))},
		{title: `From your world: ${world?.name}`, list: world ? by(all.filter(e => world.books.includes(e.source) && !near.has(e._uid) && ["faction", "god"].includes((e as unknown as GroupInfo).sort))) : []},
	]);
</script>

<Catalog label="Belong to something" title="Who does your hero belong to?" unit="groups, gods and patrons" {shelves} {first} own="faction" had="Your hero belongs to" has={new Set(hero.groups?.map(g => g.uid) ?? [])} take={o => game.join(o.uid!)} close={() => (game.joining = false)}
	hint="Point at a name to read about it. Click to join, click again to leave." />
