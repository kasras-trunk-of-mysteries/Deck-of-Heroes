// The Omniscient Grimoire: every entry, every book and every adventure of the release, with one search over all of them.
// It is read when it is first opened. The entries come first, then book after book, so the search answers at once and only grows.
import {loadMore, marksOf, pageAt, passages, plain, printed, soft, tomes, Words, type Ent, type Edition, type Kind, type Page, type Passage, type Tome} from "../../../engine/index.ts";
import {facts, itemLine, noun} from "./facts.ts";
import {game} from "./game.svelte.ts";
import type {Place} from "./rich.ts";
import {rate, tidy} from "./search.ts";

/** The groups a reader can narrow the search to. */
export const GROUPS: [string, string, Kind[]][] = [
	["spell", "Spells", ["spell"]], ["creature", "Creatures", ["creature", "lore"]], ["item", "Items", ["item", "itemProperty", "itemMastery"]],
	["class", "Classes", ["class", "subclass", "classFeature", "subclassFeature", "optionalfeature", "psionic"]], ["origin", "Species and backgrounds", ["species", "background"]], ["feat", "Feats and gifts", ["feat", "reward", "charoption", "curse", "boon"]],
	["rule", "Rules", ["variantrule", "action", "condition", "status", "disease", "sense", "skill", "facility"]], ["world", "Gods, groups and tongues", ["deity", "group", "language", "cult"]],
	["danger", "Traps and vehicles", ["trap", "hazard", "object", "vehicle", "upgrade"]], ["table", "Tables and cards", ["table", "deck", "card"]], ["craft", "Recipes and crafts", ["recipe", "pattern"]],
	["book", "Books", []], ["story", "Adventures", []],
];
/** What a player never needs. When it stands in an adventure, it belongs to the story. */
const SECRET = new Set<Kind>(["table", "creature", "lore", "object", "trap", "hazard", "vehicle", "cult"]);
/** One line of the answer: an entry, or a passage of a book. */
export interface Row { /** Kind and key of an entry, or the passage's number. */ kind: Kind | "page"; id: string; name: string; tidy: string; note: string; group: string; story: boolean }
export interface Hit { row: Row; /** The words around the place, and how much of them was looked for. */ lead?: string; hit?: string; len?: number }
interface Block { rows: Row[]; words: Words; /** A chapter often repeats what an entry says. The entry comes first. */ weight: number; /** The book its passages stand in. */ tome?: string }
type Leaf = {kind: Kind | "page"; id: string};

const WORD: Partial<Record<Kind, string>> = {lore: "Lore", boon: "Boon", cult: "Cult", trap: "Trap", hazard: "Hazard", object: "Object", vehicle: "Vehicle", upgrade: "Vehicle upgrade", table: "Table", deck: "Deck", card: "Card", recipe: "Recipe", pattern: "Crochet pattern", group: "Group", facility: "Bastion room", classFeature: "Class feature", subclassFeature: "Subclass feature"};
/** What stands beside a name, so that ten things called alike can be told apart. */
function note (e: Ent, kind: Kind): string {
	const db = game.db!, book = db.bookName(e.source ?? e.inherits?.source);
	const what = kind === "classFeature" ? `${e.className} ${e.level}` : kind === "subclassFeature" ? `${e.subclassShortName} ${e.className} ${e.level}` : kind === "subclass" ? `${e.className} subclass` : kind === "card" ? e.set : kind === "table" ? e._line : kind === "creature" ? facts(db, e)[0]?.[1].split(". ")[0] ?? "Creature" : kind === "spell" ? facts(db, e)[0]![1] : kind === "item" ? `${itemLine(db, e)}${e.rarity && !/none|unknown|varies/.test(e.rarity) ? `, ${e.rarity}` : ""}` : WORD[kind] ?? noun(kind);
	return `${what}, ${book}`;
}
/** Everything an entry says, whichever field it stands in. */
const QUIET = new Set(["type", "source", "page", "style", "colStyles", "rowStyles", "href", "tag", "id", "name", "srd", "srd52", "reprintedAs", "otherSources", "additionalSources", "images", "soundClip", "token", "tokenCredit", "roll", "attachedSpells", "ability", "displayAs", "hidden"]);
function speech (kind: Kind, e: Ent): string {
	const out: string[] = [];
	const walk = (x: any): void => {
		if (typeof x === "string") { const t = plain(x); if (t) out.push(t); } else if (Array.isArray(x)) for (const y of x) walk(y);
		else if (x && typeof x === "object" && x.type !== "image" && x.type !== "gallery") { if (typeof x.name === "string") out.push(plain(x.name)); for (const [k, v] of Object.entries(x)) if (!QUIET.has(k) && !k.startsWith("_")) walk(v); }
	};
	for (const [, v] of facts(game.db!, e)) walk(v);
	walk(e._page ?? [e.entries, e.entriesHigherLevel, e.trait, e.action, e.bonus, e.reaction, e.legendary, e.mythic, e.focus, e.modes, e.spellcasting]);
	walk(e._lair); walk(game.db!.fluff.get(`${kind}:${e._uid}`)?.entries);
	return out.join(" ");
}

/** The letters of a name, one bit each. */
const letters = (s: string): number => { let m = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i) - 97; if (c >= 0 && c < 26) m |= 1 << c; } return m; };
const count = (m: number): number => { let n = 0; for (; m; m &= m - 1) n++; return n; };

/** Of two things called alike, the one asked for more often stands first: the creature before the card that shows it. */
const RANK: Record<string, number> = Object.fromEntries(GROUPS.map(([g], i) => [g, i]));

class Grimoire {
	find = $state("");
	group = $state<string | null>(null);
	/** The one book that is searched, if it is only one. */
	within = $state.raw<Tome | null>(null);
	/** The adventures' answers stay folded until somebody wants them. */
	stories = $state(false);
	/** Pages turned to, the open one last. */
	trail = $state<Leaf[]>([]);
	now = $derived(this.trail.at(-1));
	state = $state<"shut" | "opening" | "open" | "failed">("shut");
	/** How much of the books is read: 0 to 1. */
	read = $state(0);
	shelf = $state.raw<Tome[]>([]);
	/** Grows with every book read, so that the answers are looked up again. */
	private grown = $state(0);
	private blocks: Block[] = [];
	private files = new Map<string, any>();

	/** Reads everything, a piece at a time, so that the page never stands still. */
	async open (): Promise<void> {
		if (this.state === "open" || this.state === "opening") return;
		this.state = "opening";
		try {
			const db = game.db!;
			const [shelf] = await Promise.all([tomes(game.rules), loadMore(db, game.rules)]);
			const breathe = () => new Promise(r => setTimeout(r));
			this.blocks = [];
			const told = new Set(shelf.filter(t => t.story).map(t => t.source));
			this.blocks.push(...[false, true].map((story): Block => ({rows: shelf.filter(t => t.story === story).map((t): Row => ({kind: "page", id: t.id, name: t.name, tidy: tidy(t.name), note: `${story ? "Adventure" : "Book"}, ${t.published.slice(0, 4)}`, group: story ? "story" : "book", story})), words: new Words(shelf.filter(t => t.story === story).map(() => "")), weight: 0})));
			for (const [group, , kinds] of GROUPS) for (const kind of kinds) {
				const seen = new Set<string>(), all = db.all(kind).filter(e => !e._mine && !seen.has(e._uid) && !!seen.add(e._uid));
				for (let i = 0; i < all.length; i += 400) {
					const part = all.slice(i, i + 400);
					const rows = part.map((e): Row => { const name = kind === "table" ? printed(e) : String(e.name ?? e.entries?.[0]?.name ?? e._uid); return {kind, id: e._uid, name, tidy: tidy(name), note: note(e, kind), group, story: SECRET.has(kind) && told.has(e.source)}; });
					this.blocks.push({rows, words: new Words(part.map(e => speech(kind, e))), weight: 1});
					if (i || all.length > 100) await breathe();
				}
				this.grown++;
			}
			this.shelf = shelf;
			this.state = "open";
			// Rules first: what a player looks up most stands in the books, not in the adventures
			for (const [i, t] of shelf.entries()) {
				const file = await game.rules(t.file), list = passages(t, file);
				this.blocks.push({rows: list.map((p): Row => ({kind: "page", id: p.id, name: p.name, tidy: tidy(p.name), note: p.depth ? `${t.name}, ${t.chapters[Number(p.id.split("/")[1])]}` : t.name, group: t.story ? "story" : "book", story: t.story})), words: new Words(list.map((p: Passage) => p.text)), weight: 2, tome: t.id});
				this.read = (i + 1) / shelf.length;
				if (i % 6 === 5 || i === shelf.length - 1) this.grown++;
				await breathe();
			}
		} catch (e) { console.error(e); this.state = "failed"; }
	}

	/** What fits, best first: by name, then by what the text says. The adventures stand apart. */
	answer = $derived.by(() => {
		void this.grown;
		const q = tidy(this.find), typed = soft(this.find).split(/[^\p{L}\p{N}'+-]+/u).filter(Boolean);
		const none = {names: [] as Hit[], texts: [] as Hit[], storyNames: [] as Hit[], storyTexts: [] as Hit[], guess: false, by: {} as Record<string, number>};
		if (!q) return none;
		const blocks = this.blocks.filter(b => (this.within ? b.tome === this.within.id : !this.group || b.rows[0]?.group === this.group));
		let named: [Row, number][] = [];
		const words = q.split(" ");
		for (const b of blocks) for (const r of b.rows) {
			const n = r.tidy, at = n === q ? 1000 : n.startsWith(`${q} `) ? 970 - Math.min(25, (n.length - q.length) / 2) : n.startsWith(q) ? 940 - Math.min(60, n.length - q.length) : q.length > 1 && ` ${n}`.includes(` ${q}`) ? 880 - Math.min(60, n.length - q.length) : words.length > 1 && words.every(w => ` ${n}`.includes(` ${w}`)) ? 800 - Math.min(60, n.length - q.length) : 0;
			if (at) named.push([r, at - (b.weight - 1) * 5]);
		}
		// Only a name that nothing carries is taken for a slip of the pen
		let guess = false;
		if (named.length < 3 && q.length > 2 && words.length < 6) {
			const close: [Row, number][] = [], had = new Map<string, number>(), mine = letters(q);
			for (const b of blocks) for (const r of b.rows) {
				// A name that lacks several of the letters can't be the one that was meant
				if (count(mine & ~letters(r.tidy)) > 1) continue;
				let s = had.get(r.tidy);
				if (s === undefined) had.set(r.tidy, s = rate(q, r.tidy));
				if (s >= 560) close.push([r, s - (b.weight - 1) * 5]);
			}
			const found = new Set(named.map(x => x[0]));
			close.sort((a, b) => b[1] - a[1]);
			const best = close[0]?.[1] ?? 0;
			named.push(...close.filter(([r, s]) => !found.has(r) && s >= best - 60).slice(0, 40));
			guess = !found.size && named.length > 0;
		}
		named.sort((a, b) => b[1] - a[1] || RANK[a[0].group] - RANK[b[0].group] || a[0].name.localeCompare(b[0].name) || a[0].note.localeCompare(b[0].note));
		const by = new Set(named.map(x => x[0]));
		const texts: {row: Row; b: Block; i: number; at: number; whole: boolean; len: number}[] = [];
		if (q.length > 2) for (const b of blocks) for (const h of b.words.find(typed)) { const row = b.rows[h.row]; if (!by.has(row)) texts.push({row, b, i: h.row, at: h.at, whole: h.whole, len: h.len}); }
		// The words side by side are worth more than scattered ones
		texts.sort((a, b) => Number(b.whole) - Number(a.whole));
		const quote = (l: typeof texts): Hit[] => l.map(t => ({row: t.row, get lead () { return t.b.words.around(t.at, t.i).lead; }, get hit () { return t.b.words.around(t.at, t.i).hit; }, len: t.len}));
		const alone = this.group === "story" || !!this.within, names = named.map(([row]) => ({row}));
		const many: Record<string, number> = {};
		for (const r of [...named.map(x => x[0]), ...texts.map(x => x.row)]) many[r.group] = (many[r.group] ?? 0) + 1;
		return {
			by: many,
			names: names.filter(h => alone || !h.row.story), storyNames: alone ? [] : names.filter(h => h.row.story),
			texts: quote(texts.filter(t => alone || !t.row.story)), storyTexts: alone ? [] : quote(texts.filter(t => t.row.story)), guess: guess && !texts.length,
		};
	});
	/** Without a search: everything in the chosen group, by name. */
	all = $derived.by((): Row[] => {
		void this.grown;
		if (!this.group || this.group === "book" || this.group === "story") return [];
		return this.blocks.filter(b => b.rows[0]?.group === this.group).flatMap(b => b.rows).sort((a, b) => a.tidy.localeCompare(b.tidy) || a.note.localeCompare(b.note));
	});
	/** How many entries a group has. */
	counts = $derived.by(() => { void this.grown; const m: Record<string, number> = {}; for (const b of this.blocks) { const g = b.rows[0]?.group; if (g) m[g] = (m[g] ?? 0) + b.rows.length; } return m; });

	turn (kind: Kind | "page", id: string): void { const n = this.now; if (n && n.kind === kind && n.id === id) return; this.trail = [...this.trail.slice(-60), {kind, id}]; }
	back (): void { this.trail = this.trail.slice(0, -1); }
	/** The rules the open page was written for, so that its words lead to rules of the same kind. */
	edition = $derived.by((): Edition => {
		const n = this.now, source = !n ? "" : n.kind === "page" ? n.id.split("/")[0] : game.db?.get(n.kind, n.id)?.source ?? "";
		const t = this.shelf.find(x => x.source.toLowerCase() === source.toLowerCase() || x.id === source);
		return t && t.published < "2024-09" ? "2014" : "2024";
	});
	tome (id: string): Tome | undefined { return this.shelf.find(t => t.id === id); }
	private async file (t: Tome): Promise<any> {
		if (!this.files.has(t.id)) { if (this.files.size > 5) this.files.delete(this.files.keys().next().value!); this.files.set(t.id, await game.rules(t.file)); }
		return this.files.get(t.id);
	}
	async page (id: string): Promise<Page> { const t = this.tome(id.split("/")[0])!; return pageAt(t, await this.file(t), id); }
	/** Follows a link inside a book: to a numbered area of the same book, or to a chapter of another. */
	async go ({tag, parts}: Place["place"]): Promise<void> {
		if (tag !== "area") return this.follow(parts[1] ?? "", parts[2] ?? "", parts[3]);
		const n = this.now, t = n?.kind === "page" ? this.tome(n.id.split("/")[0]) : undefined;
		const id = t && marksOf(t, await this.file(t)).get(parts[1]);
		if (id) this.turn("page", id);
	}
	/** Follows "{@book Traps|DMG|5|Traps}": the book, its chapter, and a heading in it. */
	async follow (source: string, chapter: string, heading?: string): Promise<void> {
		const t = this.shelf.find(x => x.id === source.toLowerCase()) ?? this.shelf.find(x => x.source.toLowerCase() === source.toLowerCase());
		if (!t) return;
		const c = Number(chapter) || 0, want = heading ? tidy(heading) : "";
		const row = want ? this.blocks.flatMap(b => (b.rows[0]?.id.startsWith(`${t.id}/`) ? b.rows : [])).find(r => r.id.startsWith(`${t.id}/${c}/`) && r.tidy === want) : undefined;
		this.turn("page", row?.id ?? (chapter === "" ? t.id : `${t.id}/${c}/0`));
	}
}
export const grimoire = new Grimoire();
