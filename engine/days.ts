// Days between adventures: orders for the rooms of a Bastion, the work under way, and what happens at home meanwhile.
// Everything here only says what a rule does to the state of the game. Dice come from outside, so that the player can roll their own.
import type {Rule} from "./derive/build.ts";
import type {Bastion, Order, Room} from "./derive/bastion.ts";
import {rowsOf, tables} from "./chapters/cut.ts";
import type {Edition, Sheet} from "./model.ts";
import {longRest, type Play, type Told} from "./play.ts";
import {plain} from "./text.ts";

/** Something that takes days. It waits at 0 until the player has read what came of it. */
export interface Work {
	id: string; name: string; sort: "order" | "craft" | "time";
	/** The room of the Bastion and the order given to it. */
	room?: string; order?: string;
	/** What exactly: the creature to recruit, the item to make. */
	what?: string; uid?: string; qty?: number;
	days: number; left: number; gold?: number;
}
/** People and creatures that live in the Bastion beside its hirelings. */
export interface Folk { id: string; name: string; n: number; uid?: string; /** Counts as Bastion Defenders. */ guards: boolean; /** Each takes a die from the roll of an attack. */ shields?: boolean; /** "you lose no Bastion Defenders", once. */ saves?: boolean }
/** Something that happened at home and waits to be read. */
export interface News { id: string; kind: "event" | "haunting"; name: string; /** A second roll to choose from. */ or?: string }

export const DAY_RULES: Rule[] = [
	{kind: "variantrule", uid: "bastion-turns", book: "book/book-xdmg", by: "passDays and the page for days between adventures", quotes: [
		"By default, a Bastion turn occurs every 7 days of in-game time.",
		"Issuing this order prohibits other orders from being issued to the Bastion on the current Bastion turn.",
		"Immediately after a character issues the Maintain order to their Bastion, the DM rolls once on the Bastion Events table",
	]},
	{kind: "variantrule", uid: "bastion-attack", book: "book/book-xdmg", by: "attackOn", quotes: [
		"Roll 6d6; for each die that rolls a 1, one Bastion Defender dies.",
		"If the Bastion has zero Bastion Defenders, one of the Bastion's special facilities (determined randomly) is damaged and forced to shut down.",
		"reduce by 2 the number of dice rolled to determine how many Bastion Defenders are lost in the attack.",
	]},
	{kind: "variantrule", uid: "bastion-aid", book: "book/book-xdmg", by: "aid", quotes: ["If the total is less than 10, the problem is still solved, but the reward is halved and one of your Bastion Defenders is killed."]},
	{kind: "variantrule", uid: "bastion-dead", book: "book/book-rhw", by: "attackOn", quotes: ["The Attack Bastion event occurs, but roll 3d6 for that event rather than 6d6."]},
	{kind: "variantrule", uid: "bastion-hauntings", book: "book/book-rhw", by: "haunts", quotes: ["roll 1d6; on a 1, roll on the Bastion Hauntings table", "A Bastion can experience only one haunting per Bastion turn."]},
];

// ------------------------------------------------------------ orders

/** What an order needs from the player before it can be given. */
export interface Ask { days: number; gold: number; /** Why the gold is what it is. */ why?: string; /** The lines of a table to choose from. */ rows?: {name: string; uid?: string; days?: number; gold?: number; note?: string}[]; /** Can't be given now, and why. */ stop?: string }

const gold = (x: unknown): number | undefined => { const m = /([\d,]+) GP/.exec(plain(String(x))); return m ? Number(m[1].replace(/,/g, "")) : undefined; };
const guards = (p: Play): number => p.folk.filter(f => f.guards).reduce((t, f) => t + f.n, 0);
const has = (b: Bastion, name: string): Room | undefined => b.rooms.find(r => r.special && r.ent.name === name && !r.work?.some(w => w.id === r.id));

export function askOf (r: Room, o: Order, b: Bastion, p: Play): Ask {
	const out: Ask = {days: o.days, gold: o.cost ?? 0};
	const [t] = tables(o.entries, x => /^(?:Forge Constructs|Menagerie Creatures|Emerald Enclave Grove Creatures|Curio Investment)$/.test(x.caption ?? ""));
	if (t) {
		const labels = t.colLabels.map((x: any) => plain(x)), col = (n: string) => labels.indexOf(n);
		out.rows = (t.rows as any[]).map(x => {
			const row = x.row ?? x, link = /\{@creature ([^|}]+)\|([^|}]+)/.exec(JSON.stringify(row[0]));
			if (t.caption === "Curio Investment") return {name: `${plain(row[1])} items`, gold: gold(row[0])};
			return {name: plain(row[0]).replace(/\*$/, ""), uid: link ? `${link[1]}|${link[2]}`.toLowerCase() : undefined, days: col("Time") >= 0 ? Number(/\d+/.exec(plain(row[col("Time")]))![0]) : undefined, gold: col("Cost") >= 0 ? gold(row[col("Cost")]) : undefined, note: col("Size") >= 0 ? plain(row[col("Size")]) : undefined};
		});
	}
	// "This equipment costs you 100 GP plus an extra 100 GP for each Bastion Defender in your Bastion. If your Bastion has a Smithy, the total cost is halved."
	if (r.ent.name === "Armory") { const n = guards(p), full = 100 + 100 * n; out.gold = has(b, "Smithy") ? full / 2 : full; out.why = `100 GP, and 100 GP for each of ${n} Bastion Defenders${has(b, "Smithy") ? ", halved by your Smithy" : ""}`; }
	if (p.shut.includes(r.id)) out.stop = "Can't be used on this Bastion turn";
	const busy = p.works.find(w => w.room === r.id && w.left > 0);
	if (busy) out.stop = `Busy for ${busy.left} more ${busy.left === 1 ? "day" : "days"}`;
	if (r.work?.some(w => w.id === r.id)) out.stop = "Still being built";
	if (/^If you are level 9\+/.test(plain(String(o.entries[0]))) && b.level < 9) out.stop = "From level 9";
	return out;
}

let count = 0;
export const mark = (sort: string): string => `${sort}-${Date.now().toString(36)}-${(count++).toString(36)}`;
export const begin = (p: Play, w: Omit<Work, "id" | "left">): Play => ({...p, works: [...p.works, {...w, id: mark(w.sort), left: w.days}]});
export const drop = (p: Play, id: string): Play => ({...p, works: p.works.filter(w => w.id !== id)});

/** Who comes to live in the Bastion once an order is carried out. */
export function joinsBy (r: Room, w: Work, lieutenants: number): Omit<Folk, "id"> | undefined {
	switch (`${r.uid}>${w.order}`) {
		case "barrack|xdmg>recruit-bastion-defenders": return {name: "Bastion Defenders", n: 4, guards: true};
		case "red wizard necropolis|frhof>recruit-undead-defenders": return {name: "Undead Bastion Defenders", n: 4, guards: true};
		case "construct forge|efa>recruit-construct": case "menagerie|xdmg>recruit-creature": case "emerald enclave grove|frhof>recruit-creature-of-nature": return w.what ? {name: w.what, uid: w.uid, n: 1, guards: true} : undefined;
		case "liminal space|rhw>recruit-stranger": return {name: "Unspeakable Horror", uid: "unspeakable horror|rhw", n: 1, guards: true, shields: true};
		case "war room|xdmg>recruit-lieutenant": return {name: "Lieutenants", n: 1, guards: false, shields: true};
		case "war room|xdmg>recruit-soldiers": return {name: "Guards of your army", uid: "guard|xmm", n: 100 * Math.max(1, lieutenants), guards: false};
	}
}
/** More of the same join their own line. */
export function join (p: Play, f: Omit<Folk, "id">): Play {
	const had = p.folk.find(x => x.name === f.name);
	return {...p, folk: had ? p.folk.map(x => (x === had ? {...x, n: x.n + f.n} : x)) : [...p.folk, {...f, id: mark("folk")}]};
}
export const folk = (p: Play, id: string, n: number): Play => ({...p, folk: n > 0 ? p.folk.map(f => (f.id === id ? {...f, n} : f)) : p.folk.filter(f => f.id !== id)});
/** What an order leaves behind for the next event: a stocked Armory, and so on. */
const MARKS: Record<string, string> = {"armory|xdmg": "stocked", "meditation chamber|xdmg": "calm", "soup kitchen|au": "kitchen"};
export const markOf = (r: Room): string | undefined => MARKS[r.uid];

// ------------------------------------------------------------ time

export interface Passed { play: Play; /** Work that ended in these days. */ ready: Work[] }
/** `turn`: the hero took a Bastion turn, so rooms that were shut for one turn open again. `rest`: every night was a Long Rest. */
export function passDays (s: Sheet, p: Play, edition: Edition, n: number, how: {turn?: boolean; rest?: boolean; home?: boolean} = {}): Passed {
	let play: Play = {...p, day: p.day + n, works: p.works.map(w => (w.left > 0 ? {...w, left: Math.max(0, w.left - n)} : w)), shut: how.turn ? [] : p.shut};
	const ready = play.works.filter(w => !w.left && p.works.find(x => x.id === w.id)!.left > 0);
	for (const w of ready) { const r = s.bastion?.rooms.find(x => x.id === w.room), m = r && markOf(r); if (m && !play.marks.includes(m)) play = {...play, marks: [...play.marks, m]}; }
	// After ten nights nothing is left that another one would give back
	if (how.rest) for (let i = 0; i < Math.min(n, 10); i++) play = longRest(s, play, edition, true, how.home)?.play ?? play;
	return {play, ready};
}

// ------------------------------------------------------------ what happens at home

/** The dice of an attack, with what takes some away. */
export function attackDice (b: Bastion, p: Play, start: 6 | 3): {dice: number; faces: 6 | 8; again: number; why: string[]} {
	const why = [`${start} dice`], shields = p.folk.filter(f => f.shields).reduce((t, f) => t + f.n, 0), knight = has(b, "Order of the Gauntlet Tournament Field") ? 1 : 0;
	if (b.closed) why.push("2 less: walls all around");
	for (const f of p.folk) if (f.shields) why.push(`${f.n} less: ${f.name}`);
	if (knight) why.push("1 less: the knight of your Tournament Field");
	const stocked = p.marks.includes("stocked"), again = has(b, "Infirmary")?.hirelings ?? 0;
	if (stocked) why.push("d8 in place of d6: your Armory is stocked");
	if (again) why.push(`${again === 1 ? "one die" : `${again} dice`} rolled again: your Infirmary`);
	return {dice: Math.max(0, start - (b.closed ? 2 : 0) - shields - knight), faces: stocked ? 8 : 6, again, why};
}
/** `rolls` are the dice as they lie, after any that were rolled again. `pick` chooses the room that is damaged when nobody defends. */
export function attackOn (b: Bastion, p: Play, rolls: number[], pick: (n: number) => number): Told {
	const have = guards(p), friend = p.folk.find(f => f.saves);
	// "it defends your Bastion, and you lose no Bastion Defenders. The monster leaves after it defends your Bastion once"
	if (friend) return {play: folk(p, friend.id, friend.n - 1), say: [`${friend.name}: it defended your Bastion, nobody was lost, and it went on its way.`]};
	let play: Play = {...p, marks: p.marks.filter(m => m !== "stocked")};
	if (!have) {
		const open = b.rooms.filter(r => r.special && !r.work?.some(w => w.id === r.id));
		if (!open.length) return {play, say: ["Nobody was there to be hurt, and there is no special room to damage."]};
		const r = open[pick(open.length)];
		return {play: {...play, shut: [...new Set([...play.shut, r.id])]}, say: [`Nobody defends your Bastion: ${r.name} is damaged and can't be used on your next Bastion turn.`]};
	}
	let lost = Math.min(have, rolls.filter(x => x === 1).length);
	const say = [`Rolled ${rolls.join(", ") || "no dice"}.`];
	if (lost && p.marks.includes("kitchen")) { lost--; play.marks = play.marks.filter(m => m !== "kitchen"); say.push("Someone who believes in your Soup Kitchen steps into the place of one of them."); }
	play = fall(play, lost);
	say.push(lost ? `${lost === 1 ? "One Bastion Defender dies" : `${lost} Bastion Defenders die`}. ${guards(play)} left.` : "Nobody dies.");
	return {play, say};
}
/** Nameless defenders fall first. Whoever wants it another way can change the numbers. */
export function fall (p: Play, lost: number): Play {
	for (const f of p.folk.filter(x => x.guards).toSorted((a, b) => Number(!!a.uid) - Number(!!b.uid))) { const n = Math.min(lost, f.n); if (n) { p = folk(p, f.id, f.n - n); lost -= n; } }
	return p;
}
/** Bastion Defenders sent out to help. Returns how much of the reward is paid. */
export function aid (p: Play, rolls: number[]): Told & {share: 1 | 0.5} {
	const sum = rolls.reduce((a, b) => a + b, 0), well = sum >= 10;
	return {play: well ? p : fall(p, 1), share: well ? 1 : 0.5, say: [`${rolls.join(" + ")} = ${sum}. ${well ? "The problem is solved." : "The problem is solved, but one Bastion Defender is killed and the reward is halved."}`]};
}
/** The line of a table a roll leads to. */
export const lineOn = <T extends {on: [number, number]}> (list: T[], roll: number): T => list.find(x => roll >= x.on[0] && roll <= x.on[1])!;
export const defenders = guards;
/** Rows of a dice table: "01–50" and what it says. */
export const diceRows = (t: any): {on: [number, number]; cells: any[]}[] => rowsOf(t).flatMap((r: any[]) => {
	const m = /^(\d+)(?:\s*[–-]\s*(\d+))?$/.exec(plain(String(r[0]))), n = (x: string) => (/^0+$/.test(x) ? 100 : Number(x));
	return m ? [{on: [n(m[1]), n(m[2] ?? m[1])] as [number, number], cells: r.slice(1)}] : [];
});
