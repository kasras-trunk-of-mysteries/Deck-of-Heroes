// Everything the screens share: the rules, the heroes on the table, the one being built, undo and autosave.
import {ABILITIES, addTerms, derive, dropGear, dropOwn, given, freshTag, itemAt, keyOf, lay, loadRules, newCharacter, plain, putIn, setMade, type Ability, type BastionMade, type Character, type Choice, type Db, type Edition, type Ent, type GearItem, type Kind, type Joined, type Made, type Membership, newPlay, type Num, type Own, type Play, type Scores, type Sheet, type SpellMove, TERM_BOOKS, type Told, whole} from "../../../engine/index.ts";
import {grimoire} from "./grimoire.svelte.ts";
import {bridge} from "./bridge.ts";
import {untouched, type Start} from "./forms.ts";
import {elsewhere, hinted, hint, placeOf, windowOf} from "./places.ts";
import {buildPath, choiceDone, kept, risePath, type Rise, type Stop} from "./path.ts";

type Stage = "loading" | "blocked" | "failed" | "table" | "edition" | "build" | "rise" | "sheet" | "play" | "grimoire";
/** One card of a comparison. */
export interface Side { kind: Kind; uid: string; title: string; note?: string }
interface BookTables { likes: Map<string, {likes: string; primary: string; complexity: string}>; spread: Map<string, Scores>; measures: Record<Ability, string>; alignments: {name: string; text: string}[]; higher: {from: number; to: number; money: string; magic: string}[] }

/** What a game can change about the hero. Undo gives back exactly these. */
const WON = ["purse", "gear", "used", "made", "bastion", "groups"] as const;

class Game {
	stage = $state<Stage>("loading");
	loaded = $state(0);
	trouble = $state("");
	folder = $state("");
	still = $state(false);
	/** The dice tray: whether it stands on the table, and which dice the player likes. */
	rolling = $state(false);
	dice = $state.raw<{theme?: string; quiet?: boolean}>({});
	/** Where the table stands, and whether it stands somewhere else at every start. */
	place = $state(hinted());
	wander = $state(false);
	/** The places to choose from lie open. */
	placing = $state(false);

	db = $state.raw<Db | null>(null);
	book = $state.raw<BookTables | null>(null);
	heroes = $state.raw<Character[]>([]);
	private held = $state.raw<Character | null>(null);
	/** The hero on the table. What was made for them lies among the books as long as they are. */
	get hero (): Character | null { return this.held; }
	set hero (c: Character | null) { if (this.db) lay(this.db, c); this.held = c; }
	sheet = $derived.by<Sheet | null>(() => (this.hero && this.db ? derive(this.hero, this.db) : null));

	past = $state.raw<{hero: Character; at: string}[]>([]);
	future = $state.raw<{hero: Character; at: string}[]>([]);
	at = $state("class");
	rise = $state.raw<Rise | null>(null);
	/** Set while a rest is used to change something on the finished sheet. */
	rest = $state.raw<{id: string; before: Record<string, string[]>} | null>(null);

	/** The list of things a Dungeon Master can give. */
	/** What the Dungeon Master gives is being chosen; a word names the shelf that lies open. */
	gifts = $state<boolean | string>(false);
	/** The list of everyone a hero can belong to. */
	joining = $state(false);
	/** The piece of gear the Dungeon Master is changing, by its id. */
	making = $state<string | null>(null);
	/** The form that lies open: which of the homemade things, whether it was only just begun, and what happens with it once it is done. */
	owning = $state.raw<{tag: string; fresh?: boolean; done?: (tag: string) => void} | null>(null);
	/** What happens to the hero at the table. Kept in a file of its own, with its own undo. */
	play = $state.raw<Play | null>(null);
	playPast = $state.raw<{play: Play; /** What the hero had before, where a game changed that too. */ hero?: Pick<Character, (typeof WON)[number]>}[]>([]);
	/** The rest being taken: first which one, then what it brings. */
	resting = $state<"which" | "short" | "long" | "days" | null>(null);
	/** The spell being cast, while the slot for it is chosen. */
	casting = $state.raw<{spell: SpellMove["spell"]} | null>(null);
	/** The search for a word of the game. */
	words = $state(false);
	/** Where a finished change leads back to. */
	private home: "sheet" | "play" = "sheet";
	private playTimer: ReturnType<typeof setTimeout> | undefined;

	notes = $state.raw<{kind: Kind; uid: string}[]>([]);
	sum = $state.raw<{title: string; num: Num; plus?: boolean} | null>(null);
	drawer = $state(false);
	/** A class, and perhaps one of its subclasses, laid out level by level. `now`: how many of those levels the hero has. */
	ahead = $state.raw<{cls: string; sub?: string; now?: number} | null>(null);
	/** Two cards side by side, picked from one list. `go` turns the screen beneath to one of them. */
	versus = $state.raw<{list: Side[]; a: string; b: string | null; go?: (uid: string) => void} | null>(null);
	/** The hero whose earlier versions are laid out. */
	history = $state.raw<Character | null>(null);
	/** Whether a paper lies over the table, so the keys belong to it. */
	/** The list of everything that was decided lies open. */
	changing = $state(false);
	/** One choice is being changed from that list. Holds what was open before, so only what the new answer asks for comes next. */
	private lone = $state.raw<{id: string; open: Set<string>} | null>(null);
	alone = $derived(!!this.lone);
	/** The deck of potions, scrolls and supplies lies open. */
	supplying = $state(false);
	covered = $derived(!!(this.notes.length || this.sum || this.drawer || this.history || this.ahead || this.versus || this.resting || this.casting || this.words));
	/** Any page of its own over the table, papers included. */
	/** Whether something lies on top that also covers the supplies. */
	laid = $derived(this.covered || !!this.owning || !!this.making);
	busy = $derived(this.laid || this.gifts || this.joining || this.changing || this.supplying);
	/** A short line at the bottom, with an optional way back or another thing to do. */
	word = $state.raw<{text: string; undo?: () => void; label?: string; /** Said while something lay open over the table. */ over?: boolean} | null>(null);
	private wordTimer: ReturnType<typeof setTimeout> | undefined;
	private saveTimer: ReturnType<typeof setTimeout> | undefined;
	/** When an earlier version of each hero was last put aside. */
	private kept = new Map<string, number>();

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
			this.dice = s.settings?.dice ?? {};
			this.place = placeOf(s.settings?.place).id;
			this.wander = !!s.settings?.wander;
			if (this.wander) this.settle();
			if (s.state === "blocked") { this.trouble = s.reason ?? ""; this.stage = "blocked"; return; }
			await this.read(s.rules);
		} catch (e) { this.fail(e); }
	}
	async chooseFolder (): Promise<void> {
		const s = await bridge.chooseFolder();
		if (s.state !== "blocked") await this.open();
	}
	private fail (e: unknown): void { console.error(e); this.trouble = (e as Error).message; this.stage = "failed"; }

	private from = "";
	/** One file of the rules data. */
	rules = async (f: string): Promise<any> => {
		const r = await fetch(this.from + f);
		if (!r.ok) throw new Error(`The rules file "${f}" is missing or damaged.`);
		return r.json();
	};
	/** The empty character sheet of Wizards of the Coast for one edition. It lies beside the rules data. */
	blank = async (edition: string): Promise<Uint8Array> => {
		const r = await fetch(`${this.from.replace(/data\/$/, "")}sheets/${edition}.pdf`);
		if (!r.ok) throw new Error("The empty character sheet is missing.");
		return new Uint8Array(await r.arrayBuffer());
	};
	private async read (rules: string): Promise<void> {
		this.stage = "loading";
		this.from = rules;
		const read = this.rules;
		const [db, ...books] = await Promise.all([loadRules(read, {onProgress: (n, of) => { this.loaded = n / of; }}), ...Object.values(TERM_BOOKS).map(read)]);
		const shelf = Object.fromEntries(Object.keys(TERM_BOOKS).map((k, i) => [k, books[i]])) as Record<keyof typeof TERM_BOOKS, any>;
		addTerms(db, shelf);
		this.db = db;
		this.book = readBook(shelf.xphb, db);
		const laid = await bridge.list();
		const heroes = laid.heroes.flatMap(j => { try { const c = whole(JSON.parse(j)); return c ? [c] : []; } catch { return []; } });
		this.heroes = heroes.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
		this.stage = "table";
		if (laid.mended.length) this.say(`The file of ${laid.mended.join(" and ")} was damaged, so the latest copy took its place.`);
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
		try {
			const open = this.path.find(p => this.waits(p));
			this.at = open?.id ?? "finish";
			// A sealed hero opens as a sheet, even with things left for later
			this.stage = c.sealed?.includes("hero") || !open ? "sheet" : "build";
		// The page says what is wrong, and leads back to the table
		} catch { this.stage = "sheet"; }
	}
	/** Lays the card being read beside another of its list. What the Dungeon Master allows isn't on that list, so the card itself is added if it is missing. */
	compare (now: Side, list: Side[], go: (uid: string) => void): void { this.versus = {list: list.some(x => x.uid === now.uid) ? list : [now, ...list], a: now.uid, b: null, go}; }
	/** Something in the program broke. It is written down, so it can be found and mended later. `aside`: outside of what is being drawn, where nothing else would say so. */
	broke (e: unknown, aside = false): void {
		console.error(e);
		bridge.trouble(`${this.stage}: ${e instanceof Error ? e.stack ?? e.message : String(e)}\n${JSON.stringify(this.hero)}`);
		if (aside) this.say("That didn't work, and it is a mistake in the program. Nothing is lost.");
	}
	/** Every paper off the table. */
	clear (): void {
		this.notes = []; this.sum = null; this.drawer = false; this.ahead = null; this.versus = null; this.history = null; this.changing = false; this.lone = null; this.supplying = false;
		this.gifts = false; this.joining = false; this.making = null; this.owning = null; this.resting = null; this.casting = null; this.words = false; this.rolling = false;
	}
	async toTable (): Promise<void> {
		// Whatever happens to this hero, the way back to the others stays open
		try {
			await this.saveNow();
			if (this.hero) void bridge.keep(this.hero.id).catch(() => {});
			await this.savePlayNow();
		} catch (e) { this.say(`This hero couldn't be saved: ${(e as Error).message}`); }
		this.hero = null; this.rise = null; this.rest = null; this.play = null;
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
	/** Lays an earlier version in place of the present one, which is itself kept as a version first. */
	async goBackTo (v: Character): Promise<void> {
		await this.saveNow();
		await bridge.keep(v.id);
		const now = this.heroes.find(h => h.id === v.id)!;
		const put = async (c: Character) => {
			const back = {...structuredClone(c), updated: new Date().toISOString()};
			if (this.hero?.id === c.id) { this.past = [...this.past, {hero: this.hero, at: this.at}]; this.future = []; this.set(back); }
			this.heroes = this.heroes.map(h => (h.id === c.id ? back : h));
			await bridge.save(back.id, back.name, JSON.stringify(back, null, "\t"));
		};
		await put(v);
		this.history = null;
		this.say(`${v.name || "Your hero"} is as before. The version you had until now is kept as well.`, () => void put(now), "Undo this");
	}
	say (text: string, undo?: () => void, label?: string): void {
		clearTimeout(this.wordTimer);
		this.word = {text, undo, label, over: this.covered};
		this.wordTimer = setTimeout(() => { this.word = null; }, undo ? 9000 : 4500);
	}

	// ------------------------------------------------------------ changes

	/** The last change made with a tag. Digits typed one after another carry the same one and are undone together. */
	private typing = "";
	change (f: (c: Character) => void, tag = ""): void {
		const c = structuredClone(this.hero!);
		f(c);
		c.updated = new Date().toISOString();
		if (!tag || tag !== this.typing || !this.past.length) this.past = [...this.past.slice(-199), {hero: this.hero!, at: this.at}];
		this.typing = tag;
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
		if (!c || (!c.levels?.length && !c.species && !c.background && !c.name && !c.later?.length)) return;
		this.heroes = [c, ...this.heroes.filter(h => h.id !== c.id)];
		// The first change of a day, and one every ten minutes, leaves the version before it as a copy. Not waited for: the window may be closing
		if (Date.now() - (this.kept.get(c.id) ?? 0) > 600_000) { this.kept.set(c.id, Date.now()); void bridge.keep(c.id).catch(() => {}); }
		try { await bridge.save(c.id, c.name, JSON.stringify(c, null, "\t")); } catch (e) { this.say(`This hero couldn't be saved: ${(e as Error).message}`); }
	}
	undo (): void {
		const p = this.past.at(-1);
		if (!p || !this.hero) return;
		this.typing = "";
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
		this.change(c => {
			c.picks[choice.id] = next;
			// Put back, it needs the Dungeon Master's word again
			if (has && o?.allowed) c.dm = {...c.dm, allow: c.dm!.allow!.filter(x => x !== `${choice.id}>${id}`)};
		});
		return null;
	}
	/** The Dungeon Master's word for one pick, in one step: a closed option opens, a full list gets one pick more, and something already learned may go. */
	grant (choice: Choice, id: string): void {
		const o = choice.options.find(x => x.id === id), key = `${choice.id}>${id}`, count = `count:${choice.id}`;
		this.change(c => {
			const allow = (c.dm?.allow ?? []).filter(x => x !== key), num = {...c.dm?.num};
			if (choice.picked.includes(id)) c.picks[choice.id] = choice.picked.filter(x => x !== id);
			else {
				if (!o || o.blocked || o.allowed) allow.push(key);
				const next = choice.count === 1 ? [id] : [...choice.picked, id];
				if (next.length > choice.count) num[count] = (num[count] ?? 0) + 1;
				c.picks[choice.id] = next;
			}
			c.dm = {...c.dm, num, allow};
		});
	}
	/** The Dungeon Master's change to a number: how much is added to what the rules say. */
	tune (id: string, by: number): void { this.change(c => { const {[id]: _, ...num} = c.dm?.num ?? {}; c.dm = {...c.dm, num: by ? {...num, [id]: by} : num}; }); }
	/** The Dungeon Master allows an option the rules forbid, or takes that back. */
	allow (choice: string, option: string): void { const key = `${choice}>${option}`; this.change(c => { const a = c.dm?.allow ?? []; c.dm = {...c.dm, allow: a.includes(key) ? a.filter(x => x !== key) : [...a, key]}; }); }
	/** Adds something the Dungeon Master gave beyond the rules, or takes it back. */
	give (key: string): void {
		if (key.startsWith("item:")) {
			const uid = key.slice(5), g = this.sheet!.gear.find(x => x.id === `own:${this.hero!.gear.findIndex(o => given(o) && o.uid === uid)}`);
			return this.stock("", c => (g ? dropGear(c, g) : putIn(c, uid)));
		}
		this.change(c => { const e = c.extras ?? []; c.extras = e.includes(key) ? e.filter(k => k !== key) : [...e, key]; });
	}
	/** Joins a group, or leaves it. */
	join (uid: string): void { this.change(c => { const l = c.groups ?? []; c.groups = l.some(g => g.uid === uid) ? l.filter(g => g.uid !== uid) : [...l, {id: uid, uid}]; if (!c.groups.length) delete c.groups; }); }
	/** Changes the Bastion beyond the rooms chosen for it. */
	bastion (f: (b: BastionMade) => void, typing = ""): void { this.change(c => { const b = c.bastion ?? {}; f(b); if (Object.keys(b).length) c.bastion = b; else delete c.bastion; }, typing && `bastion:${typing}`); }
	member (id: string, f: (m: Membership) => void): void { this.change(c => f(c.groups!.find(g => g.id === id)!)); }
	/** Renown, piety or a relationship goes up or down by one. A new step is told, with what it asks. */
	rate (g: Joined, by: number): void {
		const had = new Set(g.ranks.filter(r => r.reached).map(r => r.title)), open = new Set(this.sheet!.choices.map(c => c.id));
		this.member(g.id, m => { m.score = (m.score ?? 0) + by; if (!m.score) delete m.score; });
		const now = this.sheet!.groups.find(x => x.id === g.id), fresh = now?.ranks.filter(r => r.reached && !had.has(r.title)) ?? [], ask = this.sheet!.choices.find(c => !open.has(c.id));
		if (fresh.length) this.say(`${g.name}: ${fresh.map(r => r.title).join(", ")}.`, ask && (() => this.edit(ask.id)), ask && "Choose now");
	}
	/** The piece of gear behind an id. Of a stack with one changed item, that one. */
	gearAt (id: string): GearItem | undefined { const l = this.sheet?.gear ?? []; return l.find(g => g.id === `${id}*`) ?? l.find(g => g.id === id); }
	/** Changes a piece of gear by the Dungeon Master's word. Words typed in one field are one step back. */
	remake (id: string, f: (m: Made) => void, tag = ""): void {
		const g = this.gearAt(id), sheet = this.sheet!;
		if (g?.ent) this.change(c => { const m = structuredClone(g.made ?? {}); f(m); setMade(c, sheet.gear, g, m, this.db!.need("item", g.uid)); }, tag && `made:${id}:${tag}`);
	}
	/** An item as this hero has it: the Dungeon Master's version, or the book's. */
	item (uid: string): Ent { return this.sheet?.gear.find(g => g.key === uid)?.ent ?? this.sheet?.shaped.find(e => keyOf(e) === uid) ?? itemAt(this.db!, uid) ?? this.db!.need("item", uid); }
	/** Something found or given goes into the pack, without paying for it. */
	pack (uid: string): void { this.stock(`${this.db!.need("item", uid).name}: in your pack.`, c => putIn(c, uid)); }
	/** Changes what is in the pack. In a game it belongs to the game's own way back. */
	stock (say: string, f: (c: Character) => void): void {
		// In the deck of supplies the card itself says how many are in the pack
		if (this.supplying) say = "";
		if (this.stage === "play") return this.happen(this.play!, say, f);
		this.change(f);
		if (say) this.say(say, () => this.undo(), "Undo this");
	}
	/** Attunes to a magic item, or lets go of it. */
	attune (uid: string): void {
		const a = this.sheet?.attunement.items.find(x => x.uid === uid), key = `attune>${uid}`;
		this.change(c => {
			c.attuned = c.attuned?.includes(uid) ? c.attuned.filter(u => u !== uid) : [...(c.attuned ?? []), uid];
			// An item that asks for somebody else needs the Dungeon Master's word, and only as long as it is attuned
			if (a?.blocked && !a.on) c.dm = {...c.dm, allow: [...(c.dm?.allow ?? []), key]};
			else if (a?.on && c.dm?.allow?.includes(key)) c.dm = {...c.dm, allow: c.dm.allow.filter(x => x !== key)};
		});
	}
	ownOf (tag: string): Own | undefined { return this.hero?.own?.find(o => o.tag === tag); }
	/** Begins something homemade and opens its form. */
	makeOwn (s: Start, done?: (tag: string) => void): void {
		const tag = freshTag(this.hero!.own);
		this.change(c => { c.own = [...(c.own ?? []), {tag, kind: s.kind, name: s.name ?? "", f: {...s.f}, ...(s.like ? {like: s.like} : {}), ...(s.gains ? {gains: s.gains} : {})}]; });
		this.owning = {tag, fresh: true, done};
	}
	openOwn (tag: string): void { this.notes = []; this.sum = null; this.drawer = false; if (this.ownOf(tag)) this.owning = {tag}; }
	changeOwn (tag: string, f: (o: Own, c: Character) => void, typing = ""): void { this.change(c => f(c.own!.find(o => o.tag === tag)!, c), typing && `own:${tag}:${typing}`); }
	/** An empty form leaves nothing behind. A filled one goes where it was asked for. */
	closeOwn (): void {
		const w = this.owning, o = w && this.ownOf(w.tag);
		this.owning = null;
		if (!w || !o) return;
		if (w.fresh && untouched(o)) this.change(c => dropOwn(c, w.tag)); else w.done?.(w.tag);
	}
	dropOwn (tag: string): void { const o = this.ownOf(tag); this.owning = null; this.change(c => dropOwn(c, tag)); this.say(`${o?.name.trim() || "It"} is gone.`, () => this.undo(), "Undo this"); }
	points (choice: Choice, picked: string[]): void { this.change(c => { c.picks[choice.id] = picked; }); }
	seal (what: string): void { if (!this.hero!.sealed?.includes(what)) this.change(c => { c.sealed = [...(c.sealed ?? []), what]; }); }

	// ------------------------------------------------------------ moving along the path

	go (id: string): void { this.at = id; this.typing = ""; }
	/** Still undecided, and not put off for later. Something optional waits until it was seen once, but not in a finished hero. */
	private waits (p: Stop): boolean {
		const c = this.hero;
		return (!p.done || (!!p.offer && !c?.sealed?.includes(p.id) && !c?.sealed?.includes("hero"))) && !c?.later?.includes(p.id);
	}
	/** Everything still undecided, put off or not. The name is up to the player. */
	todo = $derived(this.path.filter(p => !p.done && !["finish", "gained", "level", "shop", "hp"].includes(p.id)));
	/** Leaves this one for later and moves on. */
	skip (): void {
		const id = this.stop?.id;
		if (id && !this.hero!.later?.includes(id)) this.change(c => { c.later = [...(c.later ?? []), id]; });
		this.next();
	}
	next (): void {
		if (this.stop?.choice?.optional) this.seal(this.stop.id);
		if (this.lone) {
			const more = this.path.find(p => p.id !== this.stop?.id && !p.done && !this.lone!.open.has(p.id));
			if (more) this.at = more.id; else this.finish();
			return;
		}
		const here = this.path.findIndex(p => p.id === this.stop?.id);
		const later = this.path.slice(here + 1);
		// A new level shows everything it brings, also the swaps nobody has to make
		if (this.rise) { if (later.length) this.at = later[0].id; return; }
		const open = later.find(p => this.waits(p)) ?? this.path.find((p, i) => this.waits(p) && i !== here);
		// While changing a finished hero, "Next" stays within the part being changed and then returns to the sheet
		const near = later[0]?.group === this.path[here]?.group ? later[0] : undefined;
		if (open) this.at = open.id;
		else if (near) this.at = near.id;
		else if (this.hero!.sealed?.includes("hero")) this.finish();
		else if (later.length) this.at = later.at(-1)!.id;
	}
	back (): void {
		const here = this.path.findIndex(p => p.id === this.stop?.id);
		if (this.lone) this.finish();
		else if (here > 0) this.at = this.path[here - 1].id;
		else if (this.rise) this.cancelRise();
		else void this.toTable();
	}
	finish (): void { this.lone = null; this.rise = null; this.rest = null; this.stage = this.home; this.home = "sheet"; void this.saveNow(); }
	/** The last seal: from now on the hero opens as a finished sheet. */
	stamp (): void { this.seal("hero"); this.finish(); }
	/** A second click on the same seal moves on to the next choice in that part. */
	part (stops: Stop[]): void {
		this.lone = null;
		const i = stops.findIndex(p => p.id === this.stop?.id);
		this.go((i >= 0 ? stops[(i + 1) % stops.length] : stops.find(p => !p.done) ?? stops[0]).id);
	}
	/** Decides one thing anew. What it asks for in turn follows, then the sheet comes back. */
	redecide (id: string): void { const open = new Set(this.path.filter(p => !p.done).map(p => p.id)); this.changing = false; this.edit(id); this.lone = {id, open}; }
	edit (id = "class"): void { this.lone = null; this.rise = null; this.rest = null; this.at = id; this.stage = "build"; }

	levelUp (): void {
		const s = this.sheet!;
		if (s.level >= 20) return;
		if (!s.level) { this.edit("class"); return; }
		void this.saveNow().then(() => bridge.keep(this.hero!.id));
		const rise: Rise = {from: s.level, before: Object.fromEntries(s.choices.map(c => [c.id, [...c.picked]])), counts: Object.fromEntries(s.choices.map(c => [c.id, c.count]))};
		this.change(c => { c.levels.push({cls: c.levels.at(-1)!.cls}); });
		this.rise = rise;
		this.at = "hp";
		this.stage = "rise";
	}
	/** Opens one choice the rules allow changing after a rest. */
	takeRest (c: Choice): void {
		if (this.stage === "play") this.home = "play";
		this.resting = null;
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
	// ------------------------------------------------------------ playing

	async startPlay (): Promise<void> {
		const c = this.hero!;
		await this.saveNow();
		let had: Play | null = null;
		try { had = JSON.parse(await bridge.play(c.id) ?? "null"); } catch { this.say("What happened in the last game couldn't be read, so this one starts fresh."); }
		if (this.hero?.id !== c.id) return;
		const fresh = newPlay(c.id, new Date().toISOString());
		this.play = had?.v === 1 ? {...fresh, ...had} : fresh;
		const now = this.sheet!.level;
		if (this.play.level !== now) this.play = {...this.play, level: now, uses: Object.fromEntries(Object.entries(this.play.uses).filter(([k]) => this.play!.level == null || this.sheet!.resources.find(r => r.id === k)?.back !== "new level"))};
		this.playPast = [];
		this.stage = "play";
	}
	/** Gold found or spent while playing. */
	earn (gp: number, say = `${gp < 0 ? "Paid" : "Got"} ${Math.abs(gp).toLocaleString("en-US")} GP.`): void { this.happen(this.play!, say, c => { c.purse = (c.purse ?? 0) + Math.round(gp * 100); if (!c.purse) delete c.purse; }); }
	/** Something found or made goes into the pack. */
	find (uid: string, qty = 1): void { this.happen(this.play!, `${this.db!.need("item", uid).name}: in your pack.`, c => putIn(c, uid, {qty})); }
	/** Takes what a rule made of the last blow, spell or rest. What it says appears below, with a way back. */
	happen (t: Told | Play, say?: string, /** Gold, gear and rooms belong to the hero, not to the game. */ won?: (c: Character) => void): void {
		const next = "play" in t ? t.play : t, words = say ?? ("say" in t ? t.say.join(" ") : "");
		if (next !== this.play || won) {
			this.playPast = [...this.playPast.slice(-99), {play: this.play!, ...(won ? {hero: Object.fromEntries(WON.map(k => [k, this.hero![k]])) as any} : {})}];
			if (won) this.change(won);
			this.setPlay(next);
			this.word = null;
		}
		if (words) this.say(words);
	}
	private setPlay (p: Play): void {
		this.play = {...p, updated: new Date().toISOString()};
		clearTimeout(this.playTimer);
		this.playTimer = setTimeout(() => void this.savePlayNow(), 300);
	}
	async savePlayNow (): Promise<void> {
		clearTimeout(this.playTimer);
		if (!this.play) return;
		try { await bridge.savePlay(this.play.id, JSON.stringify(this.play, null, "\t")); } catch (e) { this.say(`This game couldn't be saved: ${(e as Error).message}`); }
	}
	undoPlay (): void {
		const p = this.playPast.at(-1);
		if (!p) return;
		this.playPast = this.playPast.slice(0, -1);
		if (p.hero) this.change(c => { for (const k of WON) if (p.hero![k] === undefined) delete c[k]; else (c as any)[k] = structuredClone(p.hero![k]); });
		this.setPlay(p.play);
		this.word = null;
	}
	async stopPlay (): Promise<void> { this.word = null; await this.savePlayNow(); this.stage = "sheet"; }

	openChoices = $derived(this.sheet?.choices.filter(c => !choiceDone(c)) ?? []);

	// ------------------------------------------------------------ reading

	read_ (kind: Kind, uid: string): void { if (this.stage === "grimoire") { grimoire.turn(kind, uid); return; } this.notes = [...this.notes, {kind, uid}]; }
	/** Keeps what the player likes. If the table wanders, the place for the next start is drawn right away, so that the very first picture then is the right one. */
	settle (): void {
		const next = placeOf(this.wander ? elsewhere(this.place) : this.place);
		hint(next.id);
		void bridge.settings({still: this.still, dice: this.dice, place: next.id, wander: this.wander, window: windowOf(next)});
	}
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
	const alignments = named.get("The Nine Alignments").entries.flatMap((x: any) => {
		const m = /^(.+) \([A-Z]{1,2}\)$/.exec(x?.name ?? "");
		return m ? [{name: m[1], text: x.entries.filter((e: any) => typeof e === "string").map((e: string) => plain(e)).join(" ")}] : [];
	});
	if (alignments.length !== 9) throw new Error("The rulebook's alignment table has changed shape.");
	return {
		likes: new Map(rows("Class Overview").map(r => [r[0].toLowerCase(), {likes: r[1], primary: r[2], complexity: r[3]}])),
		spread: new Map(rows("Standard Array by Class").map(r => [r[0].toLowerCase(), Object.fromEntries(ABILITIES.map((a, i) => [a, Number(r[i + 1])]))])),
		measures, alignments,
		higher: rows("Starting Equipment at Higher Levels").map(r => { const [a, b] = r[0].split("–").map(Number); return {from: a, to: b, money: r[1], magic: r[2]}; }),
	};
}

export const game = new Game();
