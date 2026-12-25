// A Bastion: the rooms a hero chooses from level 5 on, what each needs and gives, and what can be ordered there.
// Counts, costs and days are read from the books' own tables and sentences. The rules of single rooms stand in rules/facilities.ts.
import {plain, sentences} from "../text.ts";
import type {Ent} from "../loader/copy.ts";
import type {Db} from "../loader/load.ts";
import {parts, rowsOf, tables} from "../chapters/cut.ts";
import {cap, type Character, type Option, type Src} from "../model.ts";
import {gainAll} from "./gains.ts";
import {printed} from "./feats.ts";
import type {Build, Owner, Rule} from "./build.ts";

export type Space = "cramped" | "roomy" | "vast";
export const SPACES: Space[] = ["cramped", "roomy", "vast"];
/** What the hero did with the Bastion beyond choosing its rooms. */
export interface BastionMade {
	name?: string;
	/** Who works in a room, or what the player wants to remember about it, by the room. */
	who?: Record<string, string>;
	/** Rooms added or enlarged and walls built, with the gold paid. `days` is how long the work takes, and goes once it is done. */
	built?: Built[];
	/** The walls close all around. */
	closed?: boolean;
	/** Rooms that became Haunted, or, with a minus, aren't any more. */
	haunted?: string[];
}
export interface Built { id: string; what: "room" | "grow" | "wall"; /** The kind of basic room, or the room that grows. */ room?: string; to?: Space; squares?: number; paid: number; days?: number }

export interface Order { id: string; order: string; name: string; entries: any[]; days: number; /** For how long what it brings lasts. */ lasts?: number; /** The sentence that names the price. */ price?: string; /** A plain price in gold. */ cost?: number }
export interface Room {
	/** The option that was picked, or the mark of what was built. */
	id: string; uid: string; name: string; ent: Ent; special: boolean; space: Space; hirelings: number;
	/** Still being built or enlarged: days the work takes, and what it is. */
	work?: {id: string; days: number; to?: Space}[];
	/** The next larger size, if the book sells it. */
	grows?: {to: Space; cost: number; days: number};
	orders: Order[]; haunted?: boolean; who?: string;
	/** What was chosen for it, in words: "Herb, Poison". */
	set: string[];
}
export interface Bastion { name: string; /** The level of its owner. */ level: number; rooms: Room[]; walls: number; closed: boolean; building: Built[]; mobile: boolean; ghosts: boolean; place?: Ent; /** How many special rooms the hero's level allows. */ special: number; paid: number }

/** Sentences of the chapter that nothing but this file carries out. */
export const BASTION_RULES: Rule[] = [
	{kind: "variantrule", uid: "bastion-rooms", book: "book/book-xdmg", by: "gainBastion", quotes: [
		"If you allow Bastions in your campaign, characters acquire their Bastions when they reach level 5.",
		"A character's Bastion starts with two free basic facilities, which the character's player chooses from the Basic Facilities list below. One of the chosen facilities is Cramped, and the other is Roomy (see the Facility Space table). A Bastion can have more than one of each basic facility.",
		"A character's Bastion initially has two special facilities of the character's choice for which they qualify. Each special facility can be chosen only once unless its description says otherwise.",
		"Unlike basic facilities, special facilities can't be bought; a character gains them through level advancement. At level 9, a character gains two additional special facilities of their choice for which they qualify; they gain one additional facility at level 13 and another at level 17.",
		"Each time a character gains a level, that character can replace one of their Bastion's special facilities with another for which the character qualifies.",
		"Each special facility has a level. A character must be that level or higher to gain that facility.",
		"Each 5-foot square of defensive wall takes 10 days to build and costs 250 GP.",
	]},
	{kind: "variantrule", uid: "bastion-mobile", book: "book/book-efa", by: "gainBastion", quotes: ["The Lyrandar Helm, Navigator's Helm, and Orien Helm described in this chapter fulfill that requirement.", "A mobile Bastion can't have defensive walls."]},
	{kind: "variantrule", uid: "bastion-tournament", book: "./bastions", by: "ordersOf", quotes: ["It takes 7 days for word of the tournament to spread to nearby settlements, and another 7 days for contestants to travel to your Bastion and participate in the tournament.", "You must spend 2,000 GP for prizes."]},
	{kind: "variantrule", uid: "bastion-guest", book: "./bastions", by: "ordersOf", quotes: ["The spellcaster stays for 14 days or until they cast a spell for you."]},
	{kind: "variantrule", uid: "bastion-haunted", book: "book/book-rhw", by: "gainBastion", quotes: ["If you use this system, the first special facility characters create in their Bastion is Haunted.", "A Haunted special facility can't be replaced until it is no longer Haunted."]},
];
const SWAP = "Each time a character gains a level, that character can replace one of their Bastion's special facilities with another for which the character qualifies.";
export const WALL = {cost: 250, days: 10};

const text = (x: any): string => plain(typeof x === "string" ? x : JSON.stringify(x ?? ""));
const gold = (s: string): number => Number(s.replace(/,/g, ""));
export const ORDERS = ["Craft", "Empower", "Harvest", "Recruit", "Research", "Trade"];
const HEAD = new RegExp(`^(${ORDERS.join("|")})(?:: (.+)| Options)$`);
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const saidBy = (x: any): string => (typeof x === "string" ? plain(x) : Array.isArray(x) ? x.map(saidBy).join(" ") : x?.type === "table" ? "" : x && typeof x === "object" ? [x.entries, x.items, x.entry].map(y => (y ? saidBy(y) : "")).join(" ") : "");

/** Orders whose text names another time or price first. The sentences stand in BASTION_RULES. */
const ORDER_FACTS: Record<string, {days?: number; cost?: number}> = {
	"order of the gauntlet tournament field|frhof>empower-hold-tournament": {days: 14, cost: 2000},
	"teleportation circle|xdmg>recruit-spellcaster": {days: 7},
};
/** Everything one can order in a room, one by one. */
export function ordersOf (e: Ent): Order[] {
	const out: Order[] = [];
	const add = (order: string, name: string, entries: any[]) => {
		const said = saidBy(entries), all = sentences(said);
		const days = Number((/\b(?:takes?|spends the next|for the next|in|over|After) (\d+)(?: consecutive)? (?:days|nights)/.exec(said) ?? /\bfor (\d+)(?: consecutive)? (?:days|nights)/.exec(said) ?? [0, 7])[1]);
		const lasts = Number((/(?:benefits?|effect|runes|[Tt]his|Charm|resistance|event)\b[^.]*\blasts? for (\d+) days/.exec(said) ?? /last for (\d+) days/.exec(said) ?? [0, 0])[1]);
		const price = all.find(x => /\bGP\b/.test(x) && /\bcosts?\b|\bspend\b|\bpay\b/.test(x)), cost = /costs? (?:you )?([\d,]+) GP(?! per| plus)/.exec(price ?? "")?.[1], fix = ORDER_FACTS[`${e._uid}>${slug(`${order} ${name}`)}`];
		out.push({id: slug(`${order} ${name}`), order, name, entries, days: fix?.days ?? days, ...(lasts ? {lasts} : {}), ...(price ? {price} : {}), ...(fix?.cost || cost ? {cost: fix?.cost ?? gold(cost!)} : {})});
	};
	if (e._mine) { if (e._order) add(e._order, e.name, e.entries); return out; }
	for (const x of e.entries as any[]) {
		const m = HEAD.exec(x?.name ?? "");
		if (!m) continue;
		if (m[2]) { add(m[1], m[2], x.entries); continue; }
		for (const i of x.entries.flatMap((y: any) => (y?.type === "list" ? y.items : []))) {
			const cut = /^(.+?)\. (.*)$/s.exec(i.entry ?? "");
			if (!cut || !String(i.name).startsWith(m[1])) throw new Error(`${e.name}: an order without a name`);
			add(m[1], cut[1], [cut[2]]);
		}
	}
	return out;
}
/** What a room always gives, without its orders and without what enlarging it would bring. */
export const alwaysOf = (e: Ent): any[] => (e.entries as any[]).filter(x => !HEAD.test(x?.name ?? "") && x?.name !== "Enlarging the Facility" && x?.type !== "table");

/** "You can enlarge your Archive to a Vast facility by spending 2,000 GP." */
export function growthOf (e: Ent): {to: Space; cost: number} | undefined {
	const m = /\bto a (Roomy|Vast) facility by spending ([\d,]+) GP/.exec(saidBy((e.entries as any[]).find(x => x?.name === "Enlarging the Facility"))) ?? /\binto a (Roomy|Vast) facility by spending ([\d,]+) GP/.exec(saidBy((e.entries as any[]).find(x => x?.name === "Enlarging the Facility")));
	return m ? {to: m[1].toLowerCase() as Space, cost: gold(m[2])} : undefined;
}
/** "Cramped | 500 GP | 20 days" and "Roomy to Vast | 2,000 GP | 80 days". */
export function basicPrices (db: Db): {add: Record<Space, {cost: number; days: number}>; grow: Partial<Record<Space, {to: Space; cost: number; days: number}>>} {
	const add: any = {}, grow: any = {};
	for (const t of tables(db.need("section", "basic facilities|xdmg").entries, x => x.colLabels?.includes("Time Required"))) for (const [a, b, c] of rowsOf(t)) {
		const [from, to] = String(a).toLowerCase().split(" to "), x = {cost: gold(/[\d,]+/.exec(b)![0]), days: Number(/\d+/.exec(c)![0])};
		if (to) grow[from] = {to, ...x}; else add[from] = x;
	}
	return {add, grow};
}
/** How many special rooms each level brings: [[5, 2], [9, 2], [13, 1], [17, 1]]. */
export function specialAt (db: Db): [number, number][] {
	const [t] = tables(db.need("section", "special facilities|xdmg").entries, x => x.caption === "Special Facility Acquisition");
	return rowsOf(t).map(r => r.map(Number)).map(([at, n], i, l) => [at, n - (i ? l[i - 1][1] : 0)]);
}
const squares: Record<Space, number> = {cramped: 4, roomy: 16, vast: 36};
export const spaceWords = (s: Space): string => `${cap(s)}, up to ${squares[s]} squares`;

/** What the hero can use as a Spellcasting Focus, from the words of their own features. */
function focuses (b: Build): Set<string> {
	const out = new Set<string>();
	for (const f of b.features) for (const s of sentences(text(f.entries))) {
		if (!/\buse\b[^.]*\bspellcasting focus\b|\bspellcasting focus—/i.test(s)) continue;
		const t = s.replace(/\([^)]*\)/g, "").toLowerCase();
		if (/arcane focus/.test(t)) out.add("arcane");
		if (/holy symbol/.test(t)) out.add("holy");
		if (/druidic focus/.test(t)) out.add("druid");
		if (/artisan's tool|tinker's tools|alchemist's supplies|smith's tools/.test(t)) { out.add("artisansTool"); out.add("tool"); }
		if (/thieves' tools|musical instrument|gaming set|card deck/.test(t)) out.add("tool");
		out.add("any");
	}
	return out;
}
const FOCUS: Record<string, string> = {arcane: "an Arcane Focus", holy: "a Holy Symbol", druid: "a Druidic Focus", tool: "a tool", artisansTool: "Artisan's Tools"};
const either = (l: string[]): string => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} or ${l.at(-1)}`);

/** Why this hero can't have a room yet, or nothing. */
export function roomNeeds (b: Build, e: Ent, had: Set<string>, joined: {name: string; score?: number}[]): string | undefined {
	if ((e.level ?? 0) > b.level) return `Needs level ${e.level}`;
	const why = (e.prerequisite ?? []).map((p: any) => Object.entries<any>(p).flatMap(([k, v]): string[] => {
		switch (k) {
			case "membership": return v.some((n: string) => joined.some(g => g.name.replace(/^The /, "") === n)) ? [] : [`Only for members of ${/^(Harpers|Zhentarim|Red|Purple|Bringers|Seers|Sheltering|Crucible|Horizon|Emerald|Lords|Cult|Order|Covenant|Bejeweled|Ninth|Phantasmic)/.test(v[0]) ? "the " : ""}${either(v)}`];
			case "spellcastingFocus": return v === true ? (had.has("any") ? [] : ["Only for those who use a Spellcasting Focus"]) : v.some((f: string) => had.has(f)) ? [] : [`Only for those who can use ${either(v.map((f: string) => FOCUS[f]))} as a Spellcasting Focus`];
			case "expertise": return [...b.skills.values()].some(s => s.expert) ? [] : ["Needs Expertise in a skill"];
			case "proficiency": return v.flatMap((x: any) => x.skill ?? []).every((s: string) => b.skills.has(s)) ? [] : [`Needs proficiency in ${either(v.flatMap((x: any) => x.skill ?? []).map(cap))}`];
			case "otherSummary": {
				const m = /^(House \w+|Dragonmarked House) Renown (\d+)\+$/.exec(v.entrySummary);
				if (m) return joined.some(g => (m[1] === "Dragonmarked House" ? /^House \w+$/.test(g.name) : g.name === m[1]) && (g.score ?? 0) >= Number(m[2])) ? [] : [`Needs Renown ${m[2]} with ${m[1] === "Dragonmarked House" ? "a dragonmarked house" : m[1]}`];
				if (v.entrySummary === "Fighting Style/Unarmored Defense") return b.features.some(f => /^(?:Fighting Style|Unarmored Defense)\b/.test(f.name) || (f.kind === "feat" && f.ent.category?.startsWith("FS"))) ? [] : ["Needs Fighting Style or Unarmored Defense"];
				return [v.entrySummary];
			}
			default: return [`Needs ${k}`];
		}
	}));
	return why.length && !why.some((w: string[]) => !w.length) ? why[0].join(". ") : undefined;
}

/** Chosen rooms by their id. A second Garden is "garden|xdmg#2". */
const uidOf = (id: string): string => id.split("#")[0];
export const hasRoom = (c: Character, uid: string): boolean => c.picks.bastion?.[0] === "yes" && Object.entries(c.picks).some(([k, l]) => /^bastion:L\d+$/.test(k) && l.some(x => uidOf(x) === uid));

export function gainBastion (b: Build, joined: {name: string; score?: number}[]): Bastion | null {
	const db = b.db, all = db.all("facility").filter(b.allowed), first = specialAt(db)[0][0];
	if (b.level < first || !all.some(e => e.facilityType === "special")) return null;
	const c = b.char.bastion ?? {}, src: Src = {label: "Bastion", kind: "section", uid: "gaining a bastion|xdmg"};
	const o: Owner = {id: "bastion", src, ent: db.need("section", src.uid!), step: "bastion", level: first, from: "Bastion"};
	const use = b.pick({id: "bastion", kind: "list", title: "A Bastion", ask: "From level 5 a hero can have a Bastion: a home of their own, with rooms and people that work for them. Ask your DM whether your table plays with it.", count: 1, optional: true, owner: o, options: [
		{id: "yes", label: "Build one", note: "a tower, a shrine, a ship, a tavern", kind: "section", uid: src.uid}, {id: "no", label: "Not at our table", note: "nothing more is asked"}]});
	if (use[0] !== "yes") return null;

	const opt = (e: Ent, blocked?: string, id = e._uid, label = printed(e)): Option => ({id, label, kind: "facility", uid: e._uid, note: e.facilityType === "special" ? `${(e.orders ?? []).map(cap).join(", ")}` : undefined, book: db.bookName(e.source), blocked, ...(e.level ? {group: `Level ${e.level}`} : {})});
	const basics = all.filter(e => e.facilityType === "basic"), rooms: Room[] = [];
	const built = c.built ?? [], basic = basicPrices(db);
	const room = (id: string, e: Ent, start: Space): Room => {
		const grown = built.filter(x => x.what === "grow" && x.room === id), done = grown.filter(x => !x.days).at(-1), space = done?.to ?? start, special = e.facilityType === "special";
		const open = [...built.filter(x => x.id === id && x.days), ...grown.filter(x => x.days)].map(x => ({id: x.id, days: x.days!, to: x.to}));
		const more = special ? growthOf(e) : basic.grow[space], next = more && !open.length && SPACES.indexOf(more.to) > SPACES.indexOf(space) ? {to: more.to, cost: more.cost, days: (more as any).days ?? 0} : undefined;
		const h = (e.hirelings ?? []) as {exact?: number; min?: number; space?: Space}[], people = h.find(x => x.space === space) ?? h.find(x => !x.space) ?? h[0];
		return {id, uid: e._uid, name: printed(e), ent: e, special, space, hirelings: people?.exact ?? people?.min ?? 0, ...(open.length ? {work: open} : {}), ...(next ? {grows: next} : {}), orders: special ? ordersOf(e) : [], who: c.who?.[id], set: []};
	};

	// The two free ones, then whatever was added with money
	for (const s of ["cramped", "roomy"] as const) {
		const got = b.pick({id: `bastion:${s}`, kind: "list", title: `${cap(s)} basic room`, ask: `Your Bastion starts with two free rooms for daily life. This one is ${cap(s)}: up to ${squares[s]} squares of 5 feet.`, count: 1, owner: o, options: basics.map(e => opt(e))});
		for (const u of got) rooms.push(room(`bastion:${s}`, db.need("facility", u), s));
	}
	for (const x of built) if (x.what === "room" && x.room && db.get("facility", x.room)) rooms.push(room(x.id, db.need("facility", x.room), x.to ?? "cramped"));

	// The special ones. A saved pick of one level blocks the same room at another
	const special = all.filter(e => e.facilityType === "special"), focus = focuses(b), levels = specialAt(db).filter(([at]) => at <= b.level);
	const world = b.world?.id, haunted = special.some(e => e.source === "RHW") && (world === "ravenloft" || world === "mordenheim" || levels.some(([at]) => b.char.picks[`bastion:L${at}`]?.some(u => /\|rhw$/.test(uidOf(u)))));
	const ghosts = haunted && b.pick({id: "bastion:haunted", kind: "list", title: "Haunted Bastions", ask: "In Ravenloft the first special room of a Bastion can be Haunted, which brings odd events. Ask your DM whether your table plays with it.", count: 1, optional: true, owner: {...o, src: {label: "Haunted Bastions", kind: "section", uid: "haunted bastions|rhw"}}, options: [{id: "yes", label: "Haunted", kind: "section", uid: "haunted bastions|rhw"}, {id: "no", label: "Not at our table"}]})[0] === "yes";
	for (const [at, count] of levels) {
		const id = `bastion:L${at}`, mine = b.char.picks[id] ?? [], other = levels.flatMap(([l]) => (l === at ? [] : b.char.picks[`bastion:L${l}`] ?? []));
		const options = special.toSorted((x, y) => x.level - y.level || x.name.localeCompare(y.name)).flatMap(e => {
			const needs = roomNeeds(b, e, focus, joined), many = /\bcan have more than one\b/.test(saidBy(e.entries)), out = [opt(e, needs ?? (other.includes(e._uid) ? "Already in your Bastion" : undefined))];
			// Another one of the same kind shows up once there is a first
			if (many) for (let n = 2; n <= 6 && [...mine, ...other].includes(n === 2 ? e._uid : `${e._uid}#${n - 1}`); n++) out.push(opt(e, needs ?? (other.includes(`${e._uid}#${n}`) ? "Already in your Bastion" : undefined), `${e._uid}#${n}`, `${["", "", "Second", "Third", "Fourth", "Fifth", "Sixth"][n]} ${printed(e)}`));
			return out;
		});
		const got = b.pick({id, kind: "list", title: at === first ? "Special rooms" : `Special ${count > 1 ? "rooms" : "room"} from level ${at}`, ask: `Choose ${count === 1 ? "one special room" : `${["", "", "two", "three"][count]} special rooms`}. Each has people who carry out your orders there.`, count, owner: {...o, level: at}, options, swap: {count: 1, when: "level", quote: SWAP}});
		for (const r of got) { const e = db.need("facility", uidOf(r)); rooms.push(room(r, e, e.space?.[0] ?? "roomy")); }
	}
	const n = rooms.filter(r => r.special);
	for (const r of n) if (/\bfacility always counts as Haunted\b/.test(saidBy(r.ent.entries)) || ghosts && (r === n[0] ? !c.haunted?.includes(`-${r.id}`) : c.haunted?.includes(r.id))) r.haunted = true;

	const walls = built.filter(x => x.what === "wall" && !x.days).reduce((t, x) => t + (x.squares ?? 0), 0), mobile = rooms.some(r => / Helm$/.test(r.ent.name) && r.ent.source === "EFA");
	if (mobile && walls) b.warnings.push({text: "A mobile Bastion can't have defensive walls.", from: {label: "Mobile Bastions", kind: "section", uid: "mobile bastions|efa"}});
	const places = world === "faerun" || world === "icewind" || world === "avernus" ? db.all("section").filter(x => x.sort === "bastion place" && b.allowed(x)) : [];
	const place = places.length ? b.pick({id: "bastion:place", kind: "list", title: "Where it stands", ask: "Five regions of the Realms have ideas for a Bastion, its people and its events. Take one if it fits your campaign.", count: 1, optional: true, owner: o, options: places.map(x => ({id: x._uid, label: x.name.replace(/ Bastions$/, ""), kind: "section", uid: x._uid}))})[0] : undefined;
	const bastion: Bastion = {level: b.level, name: c.name?.trim() ?? "", rooms, walls, closed: !!c.closed && walls > 0, building: built.filter(x => x.days), mobile, ghosts, place: place ? db.need("section", place) : undefined, special: levels.reduce((t, [, x]) => t + x, 0), paid: built.reduce((t, x) => t + x.paid, 0)};
	for (const r of n) gainRoom(b, r, bastion);
	return bastion;
}

/** What a finished room does for the hero, read like any other feature. */
function gainRoom (b: Build, r: Room, all: Bastion): void {
	const o: Owner = {id: `bastion:${r.id}`, src: {label: r.name, kind: "facility", uid: r.uid}, ent: r.ent, step: "bastion", level: r.ent.level ?? 5, from: "Bastion"};
	const always = alwaysOf(r.ent), rule = b.rules.get(`facility:${r.uid}`);
	roomOf.set(o, {room: r, bastion: all});
	b.feature({uid: r.uid, kind: "facility", name: r.name, ent: r.ent, from: "Bastion", level: r.ent.level ?? 5, entries: r.ent.entries});
	if (r.ent._mine) return gainAll(b, r.ent._gains, o);
	const read = b.read(o, r.ent, always, rule);
	rule?.gain?.(b, o);
	read.gain();
	b.onFinish(() => b.finishOwner(o, rule));
}
/** The room a rule is working on. */
export const roomOf = new WeakMap<Owner, {room: Room; bastion: Bastion}>();
/** The events of the book, by name, with the roll that leads to each. */
export function bastionEvents (db: Db): {name: string; on: [number, number]; entries: any[]}[] {
	return eventsIn(db.need("section", "bastion events|xdmg"), "Bastion Events");
}
export function hauntings (db: Db): {name: string; on: [number, number]; entries: any[]}[] {
	return eventsIn(db.need("section", "haunted bastions|rhw"), "Bastion Hauntings");
}
function eventsIn (sec: Ent, caption: string): {name: string; on: [number, number]; entries: any[]}[] {
	const [t] = tables(sec.entries, x => x.caption === caption), named = new Map<string, any>();
	const walk = (x: any): void => { for (const p of parts(x)) { if (!named.has(p.name)) named.set(p.name, p); walk(p); } };
	walk(sec);
	const num = (x: string) => (x === "00" ? 100 : Number(x));
	return rowsOf(t).map(([roll, name]) => {
		const [a, z] = text(roll).split(/[–-]/).map(num), n = text(name), p = named.get(n) ?? named.get(n.replace("Spacial", "Spatial"));
		if (!p) throw new Error(`${caption}: no text for "${n}"`);
		return {name: p.name, on: [a, z ?? a], entries: p.entries};
	});
}
