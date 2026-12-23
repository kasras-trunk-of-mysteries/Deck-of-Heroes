// Everything the screens share: the rules, the heroes on the table, the one being built, undo and autosave.
import {ABILITIES, derive, loadRules, newCharacter, plain, type Ability, type Character, type Choice, type Db, type Edition, type Kind, type Num, type Scores, type Sheet} from "../../../engine/index.ts";
import {bridge, type Progress} from "./bridge.ts";
import {buildPath, choiceDone, kept, risePath, type Rise, type Stop} from "./path.ts";

type Stage = "loading" | "install" | "blocked" | "failed" | "table" | "edition" | "build" | "rise" | "sheet";
interface BookTables { likes: Map<string, {likes: string; primary: string; complexity: string}>; spread: Map<string, Scores>; measures: Record<Ability, string>; alignments: {name: string; text: string}[]; trinkets: string[]; higher: {from: number; to: number; money: string; magic: string}[] }

class Game {
	stage = $state<Stage>("loading");
	progress = $state<Progress | null>(null);
	loaded = $state(0);
	trouble = $state("");
	folder = $state("");
	still = $state(false);

	db = $state.raw<Db | null>(null);
	book = $state.raw<BookTables | null>(null);
	heroes = $state.raw<Character[]>([]);
	hero = $state.raw<Character | null>(null);
	sheet = $derived.by<Sheet | null>(() => (this.hero && this.db ? derive(this.hero, this.db) : null));

	past = $state.raw<{hero: Character; at: string}[]>([]);
	future = $state.raw<{hero: Character; at: string}[]>([]);
	at = $state("class");
	rise = $state.raw<Rise | null>(null);
	/** Set while a rest is used to change something on the finished sheet. */
	rest = $state.raw<{id: string; before: Record<string, string[]>} | null>(null);

	notes = $state.raw<{kind: Kind; uid: string}[]>([]);
	sum = $state.raw<{title: string; num: Num; plus?: boolean} | null>(null);
	drawer = $state(false);
	/** The list of things a Dungeon Master can give. */
	gifts = $state(false);
	/** A short line at the bottom, with an optional way back. */
	word = $state.raw<{text: string; undo?: () => void} | null>(null);
	private wordTimer: ReturnType<typeof setTimeout> | undefined;
	private saveTimer: ReturnType<typeof setTimeout> | undefined;

	path = $derived.by<Stop[]>(() => {
		if (!this.hero || !this.sheet) return [];
		return this.rise ? risePath(this.hero, this.sheet, this.rise) : buildPath(this.hero, this.sheet);
	});
	stop = $derived(this.path.find(p => p.id === this.at) ?? this.path.find(p => !p.done) ?? this.path.at(-1));

	// ------------------------------------------------------------ opening the box

	async open (): Promise<void> {
		try {
			const s = await bridge.start();
			this.folder = s.folder;
			this.still = !!s.settings?.still;
			if (s.state === "blocked") { this.trouble = s.reason ?? ""; this.stage = "blocked"; return; }
			if (s.state === "missing") { await this.install(); return; }
			await this.read(s.rules);
		} catch (e) { this.fail(e); }
	}
	async install (): Promise<void> {
		this.stage = "install";
		this.trouble = "";
		this.progress = null;
		try { await bridge.install(p => { this.progress = p; }); } catch (e) { this.trouble = (e as Error).message; return; }
		try { await this.read((await bridge.start()).rules); } catch (e) { this.fail(e); }
	}
	async chooseFolder (): Promise<void> {
		const s = await bridge.chooseFolder();
		if (s.state !== "blocked") await this.open();
	}
	private fail (e: unknown): void { console.error(e); this.trouble = (e as Error).message; this.stage = "failed"; }

	private async read (rules: string): Promise<void> {
		this.stage = "loading";
		const read = async (f: string) => {
			const r = await fetch(rules + f);
			if (!r.ok) throw new Error(`The rules file "${f}" is missing or damaged.`);
			return r.json();
		};
		const [db, phb] = await Promise.all([loadRules(read, {onProgress: (n, of) => { this.loaded = n / of; }}), read("book/book-xphb.json")]);
		this.db = db;
		this.book = readBook(phb, db);
		const heroes = (await bridge.list()).flatMap(j => { try { return [JSON.parse(j) as Character]; } catch { return []; } });
		this.heroes = heroes.sort((a, b) => b.updated.localeCompare(a.updated));
		this.stage = "table";
	}

	// ------------------------------------------------------------ heroes

	begin (edition: Edition): void {
		this.hero = newCharacter(edition, crypto.randomUUID(), new Date().toISOString());
		this.past = []; this.future = []; this.rise = null;
		this.at = "class";
		this.stage = "build";
	}
	take (c: Character): void {
		this.hero = c;
		this.past = []; this.future = []; this.rise = null;
		const open = this.path.find(p => this.waits(p));
		this.at = open?.id ?? "finish";
		// A sealed hero opens as a sheet, even with things left for later
		this.stage = c.sealed?.includes("hero") || !open ? "sheet" : "build";
	}
	async toTable (): Promise<void> {
		await this.saveNow();
		this.hero = null; this.rise = null; this.rest = null;
		this.stage = "table";
	}
	async discard (c: Character): Promise<void> {
		await bridge.discard(c.id);
		this.heroes = this.heroes.filter(h => h.id !== c.id);
		this.say(`${c.name || "The unnamed hero"} left the table.`, async () => {
			await bridge.restore(c.id);
			this.heroes = [c, ...this.heroes];
		});
	}
	copy (c: Character): void {
		const now = new Date().toISOString();
		const twin = {...structuredClone(c), id: crypto.randomUUID(), name: c.name ? `${c.name} (copy)` : "", created: now, updated: now};
		this.heroes = [twin, ...this.heroes];
		void bridge.save(twin.id, twin.name, JSON.stringify(twin, null, "\t"));
	}
	say (text: string, undo?: () => void): void {
		clearTimeout(this.wordTimer);
		this.word = {text, undo};
		this.wordTimer = setTimeout(() => { this.word = null; }, undo ? 9000 : 4500);
	}

	// ------------------------------------------------------------ changes

	change (f: (c: Character) => void): void {
		const c = structuredClone(this.hero!);
		f(c);
		c.updated = new Date().toISOString();
		this.past = [...this.past.slice(-199), {hero: this.hero!, at: this.at}];
		this.future = [];
		this.set(c);
	}
	private set (c: Character): void {
		this.hero = c;
		clearTimeout(this.saveTimer);
		this.saveTimer = setTimeout(() => void this.saveNow(), 400);
	}
	async saveNow (): Promise<void> {
		clearTimeout(this.saveTimer);
		const c = this.hero;
		if (!c || (!c.levels.length && !c.species && !c.background && !c.name && !c.later?.length)) return;
		this.heroes = [c, ...this.heroes.filter(h => h.id !== c.id)];
		try { await bridge.save(c.id, c.name, JSON.stringify(c, null, "\t")); } catch (e) { this.say(`This hero couldn't be saved: ${(e as Error).message}`); }
	}
	undo (): void {
		const p = this.past.at(-1);
		if (!p || !this.hero) return;
		this.future = [{hero: this.hero, at: this.at}, ...this.future];
		this.past = this.past.slice(0, -1);
		this.at = p.at;
		this.set(p.hero);
	}
	redo (): void {
		const n = this.future[0];
		if (!n || !this.hero) return;
		this.past = [...this.past, {hero: this.hero, at: this.at}];
		this.future = this.future.slice(1);
		this.at = n.at;
		this.set(n.hero);
	}

	/** Which picks may still change: all while building, only what the rules allow after that. */
	limits (choice: Choice): {locked: boolean; left: number; before: string[]} {
		const mode = this.rise ? "level" : this.rest ? "rest" : null;
		const from = this.rise?.before ?? this.rest?.before ?? {};
		return {...kept(choice, from[choice.id], mode, this.sheet?.choices ?? [], from), before: from[choice.id] ?? []};
	}
	/** Takes or gives back one option. Returns a reason if the rules don't allow it. */
	toggle (choice: Choice, id: string): string | null {
		const has = choice.picked.includes(id);
		const o = choice.options.find(x => x.id === id);
		if (!has && o?.blocked) return o.blocked;
		const lim = this.limits(choice);
		const old = lim.before.includes(id);
		if (has && lim.locked && old && lim.left < 1) return choice.swap ? `You can change ${choice.swap.count === 1 ? "only one" : `only ${choice.swap.count}`} at a time.` : "You already learned this. The rules don't let you change it now.";
		let next = has ? choice.picked.filter(x => x !== id) : [...choice.picked, id];
		if (!has && next.length > choice.count) {
			if (choice.count > 1) return `You have already chosen ${choice.count}. Put one back first.`;
			if (lim.locked && lim.left < 1 && lim.before.includes(choice.picked[0])) return "You already learned this. The rules don't let you change it now.";
			next = [id];
		}
		this.change(c => { c.picks[choice.id] = next; });
		return null;
	}
	/** The Dungeon Master's change to a number: how much is added to what the rules say. */
	tune (id: string, by: number): void { this.change(c => { const {[id]: _, ...num} = c.dm?.num ?? {}; c.dm = {...c.dm, num: by ? {...num, [id]: by} : num}; }); }
	/** The Dungeon Master allows an option the rules forbid, or takes that back. */
	allow (choice: string, option: string): void { const key = `${choice}>${option}`; this.change(c => { const a = c.dm?.allow ?? []; c.dm = {...c.dm, allow: a.includes(key) ? a.filter(x => x !== key) : [...a, key]}; }); }
	/** Adds something the Dungeon Master gave beyond the rules, or takes it back. */
	give (key: string): void { this.change(c => { const e = c.extras ?? []; c.extras = e.includes(key) ? e.filter(k => k !== key) : [...e, key]; }); }
	/** Attunes to a magic item, or lets go of it. */
	attune (uid: string): void { this.change(c => { c.attuned = c.attuned?.includes(uid) ? c.attuned.filter(u => u !== uid) : [...(c.attuned ?? []), uid]; }); }
	points (choice: Choice, picked: string[]): void { this.change(c => { c.picks[choice.id] = picked; }); }
	seal (what: string): void { if (!this.hero!.sealed?.includes(what)) this.change(c => { c.sealed = [...(c.sealed ?? []), what]; }); }

	// ------------------------------------------------------------ moving along the path

	go (id: string): void { this.at = id; }
	/** Still undecided, and not put off for later. */
	private waits (p: Stop): boolean { return !p.done && !this.hero?.later?.includes(p.id); }
	/** Everything still undecided, put off or not. The name is up to the player. */
	todo = $derived(this.path.filter(p => !p.done && !["finish", "gained", "level", "shop", "hp"].includes(p.id)));
	/** Leaves this one for later and moves on. */
	skip (): void {
		const id = this.stop?.id;
		if (id && !this.hero!.later?.includes(id)) this.change(c => { c.later = [...(c.later ?? []), id]; });
		this.next();
	}
	next (): void {
		const here = this.path.findIndex(p => p.id === this.stop?.id);
		const later = this.path.slice(here + 1);
		const open = later.find(p => this.waits(p)) ?? this.path.find((p, i) => this.waits(p) && i !== here);
		// While changing a finished hero, "Next" stays within the part being changed and then returns to the sheet
		const near = later[0]?.group === this.path[here]?.group || this.rise ? later[0] : undefined;
		if (open) this.at = open.id;
		else if (near) this.at = near.id;
		else if (this.hero!.sealed?.includes("hero")) this.finish();
		else if (later.length) this.at = later.at(-1)!.id;
	}
	back (): void {
		const here = this.path.findIndex(p => p.id === this.stop?.id);
		if (here > 0) this.at = this.path[here - 1].id;
		else if (this.rise) this.cancelRise();
		else void this.toTable();
	}
	finish (): void { this.rise = null; this.rest = null; this.stage = "sheet"; void this.saveNow(); }
	/** The last seal: from now on the hero opens as a finished sheet. */
	stamp (): void { this.seal("hero"); this.finish(); }
	/** A second click on the same seal moves on to the next choice in that part. */
	part (stops: Stop[]): void {
		const i = stops.findIndex(p => p.id === this.stop?.id);
		this.go((i >= 0 ? stops[(i + 1) % stops.length] : stops.find(p => !p.done) ?? stops[0]).id);
	}
	edit (id = "class"): void { this.rise = null; this.rest = null; this.at = id; this.stage = "build"; }

	levelUp (): void {
		const s = this.sheet!;
		if (s.level >= 20) return;
		if (!s.level) { this.edit("class"); return; }
		const rise: Rise = {from: s.level, before: Object.fromEntries(s.choices.map(c => [c.id, [...c.picked]])), counts: Object.fromEntries(s.choices.map(c => [c.id, c.count]))};
		this.change(c => { c.levels.push({cls: c.levels.at(-1)!.cls}); });
		this.rise = rise;
		this.at = "hp";
		this.stage = "rise";
	}
	/** Opens one choice the rules allow changing after a rest. */
	takeRest (c: Choice): void {
		this.rest = {id: c.id, before: Object.fromEntries(this.sheet!.choices.map(x => [x.id, [...x.picked]]))};
		this.stage = "build";
	}
	cancelRise (): void {
		const from = this.rise!.from;
		this.rise = null;
		while (this.hero!.levels.length > from && this.past.length) this.undo();
		this.future = [];
		this.stage = "sheet";
	}
	openChoices = $derived(this.sheet?.choices.filter(c => !choiceDone(c)) ?? []);

	// ------------------------------------------------------------ reading

	read_ (kind: Kind, uid: string): void { this.notes = [...this.notes, {kind, uid}]; }
	settle (): void { void bridge.settings({still: this.still}); }
}

/** Small tables from the Player's Handbook that help a newcomer: what a class is like, and where its scores go. */
function readBook (raw: any, db: Db): BookTables {
	const tables = new Map<string, any>();
	const named = new Map<string, any>();
	const walk = (x: any): void => {
		if (Array.isArray(x)) x.forEach(walk);
		else if (x && typeof x === "object") {
			if (x.type === "table" && x.caption && !tables.has(x.caption)) tables.set(x.caption, x);
			if (x.name && !named.has(x.name)) named.set(x.name, x);
			Object.values(x).forEach(walk);
		}
	};
	walk(raw.bookData[0].data);
	const rows = (n: string): string[][] => tables.get(n).rows.map((r: any[]) => r.map(c => plain(String(c))));
	const measures = Object.fromEntries(rows("Ability Descriptions").map((r, i) => [ABILITIES[i], r[1]])) as Record<Ability, string>;
	const trinkets: string[] = [];
	const scan = (x: any): void => {
		if (Array.isArray(x)) x.forEach(scan);
		else if (x && typeof x === "object") { if (x.type === "table" && x.rows?.length === 100) for (const r of x.rows) trinkets.push(plain(String(r[1]))); Object.values(x).forEach(scan); }
	};
	scan(db.need("item", "trinket|xphb").entries);
	const alignments = named.get("The Nine Alignments").entries.flatMap((x: any) => {
		const m = /^(.+) \([A-Z]{1,2}\)$/.exec(x?.name ?? "");
		return m ? [{name: m[1], text: x.entries.filter((e: any) => typeof e === "string").map((e: string) => plain(e)).join(" ")}] : [];
	});
	if (alignments.length !== 9 || trinkets.length !== 100) throw new Error("The rulebook's alignment or trinket table has changed shape.");
	return {
		likes: new Map(rows("Class Overview").map(r => [r[0].toLowerCase(), {likes: r[1], primary: r[2], complexity: r[3]}])),
		spread: new Map(rows("Standard Array by Class").map(r => [r[0].toLowerCase(), Object.fromEntries(ABILITIES.map((a, i) => [a, Number(r[i + 1])]))])),
		measures, alignments, trinkets,
		higher: rows("Starting Equipment at Higher Levels").map(r => { const [a, b] = r[0].split("–").map(Number); return {from: a, to: b, money: r[1], magic: r[2]}; }),
	};
}

export const game = new Game();
