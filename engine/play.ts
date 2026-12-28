// What happens to a hero at the table: damage, dying, spell slots, uses and rests. Kept apart from the character's choices, so that
// playing can never change the hero. Only what the rules give back is given back, and what a rule leaves open is named instead.
import type {Db} from "./loader/load.ts";
import type {Folk, News, Work} from "./days.ts";
import type {Edition, Sheet} from "./model.ts";
import {said} from "./text.ts";

/** The sentences these functions carry out. A test looks each of them up in the rulebooks. */
export const PLAY_RULES: Record<Edition, Record<string, string>> = {
	2014: {
		temp: "When you have temporary hit points and take damage, the temporary hit points are lost first, and any leftover damage carries over to your normal hit points.",
		massive: "When damage reduces you to 0 hit points and there is damage remaining, you die if the remaining damage equals or exceeds your hit point maximum.",
		down: "If damage reduces you to 0 hit points and fails to kill you, you fall unconscious (see the appendix).",
		save: "If the roll is 10 or higher, you succeed. Otherwise, you fail.",
		third: "On your third success, you become stable (see below). On your third failure, you die.",
		one: "When you make a death saving throw and roll a 1 on the d20, it counts as two failures. If you roll a 20 on the d20, you regain 1 hit point.",
		hits: "is a 20, the attack hits regardless of any modifiers or the target's AC.",
		misses: "is a 1, the attack misses regardless of any modifiers or the target's AC.",
		crit: "Roll all of the attack's damage dice twice and add them together. Then add any relevant modifiers as normal.",
		hurt: "If you take any damage while you have 0 hit points, you suffer a death saving throw failure. If the damage is from a critical hit, you suffer two failures instead. If the damage equals or exceeds your hit point maximum, you suffer instant death.",
		reset: "The number of both is reset to zero when you regain any hit points or become stable.",
		die: "For each Hit Die spent in this way, the player rolls the die and adds the character's Constitution modifier to it. The character regains hit points equal to the total (minimum of 0).",
		long: "At the end of a long rest, a character regains all lost hit points. The character also regains spent Hit Dice, up to a number of dice equal to half of the character's total number of them.",
		oneDie: "You regain at least 1 Hit Die when you finish a long rest.",
		needs: "a character must have at least 1 hit point at the start of the rest to gain its benefits.",
		tired: "Finishing a long rest reduces a creature's exhaustion level by 1, provided that the creature has also ingested some food and drink.",
		tempEnds: "Unless a feature that grants you temporary hit points has a duration, they last until they're depleted or you finish a long rest.",
		focus: "The DC equals 10 or half the damage you take, whichever number is higher.",
		focusEnds: "You lose concentration on a spell if you are incapacitated or if you die.",
	},
	2024: {
		temp: "If you have Temporary Hit Points and take damage, those points are lost first, and any leftover damage carries over to your Hit Points.",
		massive: "When damage reduces a character to 0 Hit Points and damage remains, the character dies if the remainder equals or exceeds their Hit Point maximum.",
		down: "If you reach 0 Hit Points and don't die instantly, you have the Unconscious condition until you regain any Hit Points, and you now face making Death Saving Throws (see below).",
		save: "If the roll is 10 or higher, you succeed. Otherwise, you fail.",
		third: "On your third success, you become Stable (see \"Stabilizing a Character\" below). On your third failure, you die.",
		one: "When you roll a 1 on the d20 for a Death Saving Throw, you suffer two failures. If you roll a 20 on the d20, you regain 1 Hit Point.",
		hits: "for an attack roll, the attack hits regardless of any modifiers or the target's AC.",
		misses: "for an attack roll, the attack misses regardless of any modifiers or the target's AC.",
		crit: "Roll the attack's damage dice twice, add them together, and add any relevant modifiers as normal.",
		hurt: "If you take any damage while you have 0 Hit Points, you suffer a Death Saving Throw failure. If the damage is from a Critical Hit, you suffer two failures instead. If the damage equals or exceeds your Hit Point maximum, you die.",
		reset: "The number of both is reset to zero when you regain any Hit Points or become Stable.",
		die: "For each Hit Point Die you spend in this way, roll the die and add your Constitution modifier to it. You regain Hit Points equal to the total (minimum of 1 Hit Point).",
		long: "You regain all lost Hit Points and all spent Hit Point Dice. If your Hit Point maximum was reduced, it returns to normal.",
		needs: "you must have at least 1 Hit Point",
		tired: "If you have the Exhaustion condition, its level decreases by 1.",
		tempEnds: "Temporary Hit Points last until they're depleted or you finish a Long Rest",
		focus: "The DC equals 10 or half the damage taken (round down), whichever number is higher, up to a maximum DC of 30.",
		focusEnds: "Your Concentration ends if you have the Incapacitated condition or you die.",
	},
};

export interface Play {
	v: 1;
	id: string;
	updated: string;
	/** Hit Points lost. Kept instead of what is left, so that a new level doesn't heal or hurt. */
	hurt: number;
	temp: number;
	/** How much something has lowered the Hit Point maximum. */
	drained: number;
	saves: {ok: number; bad: number};
	stable: boolean;
	dead: boolean;
	/** Spent spell slots by level, "p3" for Pact Magic. */
	slots: Record<string, number>;
	/** Spent uses, by the id of the pool. */
	uses: Record<string, number>;
	/** Spent Hit Dice, by their size. */
	dice: Record<string, number>;
	conditions: string[];
	/** Which phase the hero is in, by the id of the phase: the moon of a Lunar sorcerer. None: still to be chosen after a rest. */
	phase?: Record<string, string>;
	/** Exhaustion level. */
	tired: number;
	/** The spell or effect being concentrated on. */
	focus: string | null;
	inspired: boolean;
	/** Days counted since the first game, and what takes days. */
	day: number;
	works: Work[];
	/** Who else lives in the Bastion, rooms that can't be used for one turn, what an order left for the next event, and what happened there. */
	folk: Folk[];
	shut: string[];
	marks: string[];
	news: News[];
	/** The hero's level when they last played. Some pools only come back with a new one. */
	level?: number;
}
export const newPlay = (id: string, now: string): Play => ({v: 1, id, updated: now, hurt: 0, temp: 0, drained: 0, saves: {ok: 0, bad: 0}, stable: false, dead: false, slots: {}, uses: {}, dice: {}, conditions: [], tired: 0, focus: null, inspired: false, day: 0, works: [], folk: [], shut: [], marks: [], news: []});

/** The Hit Point maximum after everything that lowers it right now. */
export const maxHp = (s: Sheet, p: Play, edition: Edition): number => { const m = Math.max(0, s.hp.value - p.drained); return edition === "2014" && p.tired >= 4 ? Math.floor(m / 2) : m; };
export const nowHp = (s: Sheet, p: Play, edition: Edition): number => (p.dead ? 0 : Math.max(0, maxHp(s, p, edition) - p.hurt));

/** A pool of uses or slots, with how many are spent. */
export interface Pool { id: string; name: string; max: number; die?: string; back: string; spent: number; kind: "slot" | "use" | "free" }
export const slotKey = (x: {pact: boolean; level: number}): string => `${x.pact ? "p" : ""}${x.level}`;
export const freeKey = (x: {uid: string; from: {uid?: string; label: string}}): string => `free:${x.uid}|${x.from.uid ?? x.from.label}`;

export function pools (s: Sheet, p: Play): Pool[] {
	const cap = (n: number, max: number) => Math.min(Math.max(n, 0), max);
	return [
		...(s.points ? [{id: "points", name: "Spell points", max: s.points.max.value, back: "Long Rest", spent: cap(p.uses.points ?? 0, s.points.max.value), kind: "use" as const},
			// "You can't create another slot of the same level until you finish a long rest"
			...[6, 7, 8, 9].filter(l => l <= s.points!.top).map(l => ({id: `made${l}`, name: `A level ${l} slot made from points`, max: 1, back: "Long Rest", spent: cap(p.uses[`made${l}`] ?? 0, 1), kind: "use" as const}))] : []),
		// Every caster's text gives the slots back on a Long Rest, the Warlock's on either rest
		...s.slotNums.filter(x => x.num.value > 0).map(x => ({id: slotKey(x), name: x.pact ? `Pact Magic, level ${x.level}` : `Level ${x.level}`, max: x.num.value, back: x.pact ? "Short or Long Rest" : "Long Rest", spent: cap(p.slots[slotKey(x)] ?? 0, x.num.value), kind: "slot" as const})),
		...s.resources.filter(r => r.max.value > 0 && r.max.value < 99).map(r => ({id: r.id, name: r.name, max: r.max.value, die: r.die, back: r.back, spent: cap(p.uses[r.id] ?? 0, r.max.value), kind: "use" as const})),
		...s.spells.filter(x => x.free && x.free.max.value > 0 && x.free.max.value < 99).map(x => ({id: freeKey(x), name: `${x.ent.name} ${x.free!.slot ? "with a Warlock slot" : "without a slot"}`, max: x.free!.max.value, back: x.free!.back, spent: cap(p.uses[freeKey(x)] ?? 0, x.free!.max.value), kind: "free" as const})),
	];
}

/** One way to cast a spell without an ordinary slot, with what is left of it. `not`: why it can't be used right now. */
export interface Way { id: string; label: string; left?: number; max?: number; /** What it takes from which pool. */ spend: Record<string, number>; /** The Warlock slot it takes as well. */ slot?: string; not?: string }
export function waysToCast (s: Sheet, p: Play, x: Sheet["spells"][number]): Way[] {
	const all = pools(s, p), out: Way[] = [];
	/** A casting tied to a phase works only while the hero is in it. */
	const barred = (id?: string): string | undefined => {
		if (!id) return undefined;
		const f = s.phases.find(y => y.options.some(o => o.id === id)), now = f && p.phase?.[f.id];
		return !f || now === id ? undefined : now ? `only in the ${f.options.find(o => o.id === id)!.label}` : `choose your ${f.name.toLowerCase()} first`;
	};
	if (x.use) out.push({id: "use", label: x.use, spend: {}});
	if (x.free) {
		const y = all.find(z => z.id === freeKey(x));
		// "You can cast it once using a warlock spell slot": the slot of Pact Magic goes too
		const pact = x.free.slot ? all.find(z => z.kind === "slot" && z.id.startsWith("p") && z.spent < z.max) : undefined;
		if (y) out.push({id: y.id, label: x.free.slot ? "With a Warlock spell slot" : "Without a spell slot", left: y.max - y.spent, max: y.max, spend: {[y.id]: 1}, slot: pact?.id, not: y.spent >= y.max ? "used up" : x.free.slot && !pact ? "no Warlock spell slot left" : barred(x.free.phase)});
	}
	for (const q of x.pay ?? []) {
		const y = all.find(z => z.id === q.pool), dice = !y && s.resources.find(r => r.id === q.pool)?.roll;
		if (dice) out.push({id: `${q.pool}|${q.n}`, label: q.label, spend: {}, not: `roll ${dice} first to know how many`});
		if (y) out.push({id: `${q.pool}|${q.n}`, label: q.label, left: y.max - y.spent, max: y.max, spend: {[y.id]: q.n}, not: y.max - y.spent < q.n ? (y.spent >= y.max ? "used up" : "not enough left") : barred(q.phase)});
	}
	return out;
}
/** What casting it this way leaves behind. */
export const castThis = (p: Play, w: Way): Pick<Play, "slots" | "uses"> => ({
	uses: {...p.uses, ...Object.fromEntries(Object.entries(w.spend).map(([id, n]) => [id, (p.uses[id] ?? 0) + n]))}, slots: w.slot ? {...p.slots, [w.slot]: (p.slots[w.slot] ?? 0) + 1} : p.slots,
});
/** Changes a phase. After a rest the choice is free, later it costs what the feature says. `allow`: the Dungeon Master lets it happen for nothing. */
export function turnPhase (s: Sheet, p: Play, id: string, to: string, allow = false): Told {
	const f = s.phases.find(x => x.id === id)!, was = p.phase?.[id], name = f.options.find(o => o.id === to)!.label, next = {...p.phase, [id]: to};
	if (was === to) return {play: p, say: []};
	if (!was || allow || !f.change) return {play: touch(p, {phase: next}), say: [`${f.name}: ${name}.`]};
	const y = pools(s, p).find(z => z.id === f.change!.pool);
	if (!y || y.max - y.spent < f.change.n) return {play: p, say: [`Changing it costs ${f.change.label}, and none is left.`]};
	return {play: touch(p, {phase: next, uses: {...p.uses, [y.id]: y.spent + f.change.n}}), say: [`${f.name}: ${name}, for ${f.change.label}.`]};
}
/** The same ways in a few words, for a sheet that isn't being played. */
export const freeWords = (x: Sheet["spells"][number]): string[] => [
	...(x.free ? [`${x.free.max.value} ${x.free.slot ? "with a Warlock slot" : "free"}, ${x.free.back === "never" ? "then gone" : x.free.back}`] : []), ...(x.pay ?? []).map(q => q.label), ...(x.use ? [x.use] : []),
];

/** What a rest gives back to a pool. "all", a number, or nothing. `null`: the wording isn't one a rest answers. */
export function comesBack (back: string, rest: "short" | "long", home = false): "all" | number | null {
	const b = back.replace(/^roll of Initiative, or /, "");
	if (b === "Short or Long Rest") return "all";
	if (b === "Long Rest") return rest === "long" ? "all" : 0;
	// "until you finish a short rest" and nothing about a long one
	if (b === "Short Rest") return rest === "short" ? "all" : 0;
	if (b === "Long Rest, one on a Short Rest") return rest === "long" ? "all" : 1;
	// Gaining a level, and carrying out an order, are no rest
	if (b === "new level" || b === "new order to the room") return 0;
	if (b === "Long Rest in your Bastion") return rest === "long" && home ? "all" : 0;
	return null;
}

/** Charges that return at an hour of the day: all of them, or as many as the dice say. */
export function atHour (back: string): {hour: string; all: boolean; n: number; faces: number; plus: number} | null {
	if (back === "On a new day") return {hour: "a new day", all: true, n: 0, faces: 0, plus: 0};
	const m = /^(?:(\d+)(?:d(\d+))?(?: ([+-]) (\d+))? at|At) (dawn|dusk|midnight)$/.exec(back);
	return m && {hour: m[5], all: !m[1], n: Number(m[1] ?? 0), faces: Number(m[2] ?? 0), plus: Number(m[4] ?? 0) * (m[3] === "-" ? -1 : 1)};
}
/** When a pool returns, as part of a sentence. */
export function backWords (back: string): string {
	if (back === "never") return "gone for good once used";
	if (back === "See the item") return "the item says if and how they return";
	if (back === "new level") return "back when you gain a level";
	if (back === "new order to the room") return "back once the room gets a new order";
	const h = atHour(back);
	if (back === "On a new day") return "back on a new day";
	if (h) return h.all ? `all back at ${h.hour}` : back.replace(" at ", " back at ");
	return `back after ${/^\d/.test(back) ? "" : "a "}${back}`;
}

const touch = (p: Play, more: Partial<Play>): Play => ({...p, ...more});
const awake = {saves: {ok: 0, bad: 0}, stable: false};
/** Conditions that bring Incapacitated with them, in both editions. */
export const HELPLESS = ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"];
export interface Told { play: Play; /** What to tell the player, in plain words. */ say: string[] }

export function damage (s: Sheet, p: Play, edition: Edition, n: number, crit = false): Told {
	n = Math.max(0, Math.floor(n));
	if (!n || p.dead) return {play: p, say: []};
	const max = maxHp(s, p, edition), hp = nowHp(s, p, edition), temp = Math.max(0, p.temp - n), rest = Math.max(0, n - p.temp);
	const die = (why: string): Told => ({play: touch(p, {temp, hurt: max, dead: true, focus: null, ...awake}), say: [why]});
	if (hp === 0) {
		if (n >= max) return die("That much damage at 0 Hit Points is death.");
		const bad = p.saves.bad + (crit ? 2 : 1), ok = p.stable ? 0 : p.saves.ok;
		if (bad >= 3) return die("The third failure. Your hero is dead.");
		return {play: touch(p, {temp, saves: {ok, bad}, stable: false}), say: [crit ? "A Critical Hit at 0 Hit Points counts as two failed Death Saving Throws." : "Damage at 0 Hit Points counts as a failed Death Saving Throw."]};
	}
	if (rest < hp) {
		const dc = Math.max(10, Math.floor(n / 2));
		return {play: touch(p, {temp, hurt: p.hurt + rest}), say: p.focus ? [`Make a Constitution saving throw, DC ${edition === "2024" ? Math.min(30, dc) : dc}, or lose Concentration on ${p.focus}.`] : []};
	}
	if (rest - hp >= max) return die("The damage left over is as much as your hero's Hit Point maximum. That is instant death.");
	return {play: touch(p, {temp, hurt: max, focus: null, ...awake}), say: [`Your hero falls unconscious.${p.focus ? ` Concentration on ${p.focus} ends.` : ""}`]};
}

export function heal (s: Sheet, p: Play, edition: Edition, n: number): Told {
	n = Math.max(0, Math.floor(n));
	if (!n || p.dead) return {play: p, say: p.dead ? ["Healing doesn't help the dead."] : []};
	const max = maxHp(s, p, edition), was = nowHp(s, p, edition);
	return {play: touch(p, {hurt: Math.max(0, Math.min(p.hurt, max) - n), ...(was === 0 && awake)}), say: was === 0 ? ["Your hero wakes up."] : []};
}

/** Temporary Hit Points don't add up. The new ones take the place of the old, and it is up to the player to want that. */
export const shield = (p: Play, n: number): Told => ({play: touch(p, {temp: Math.max(0, Math.floor(n))}), say: p.temp && n ? [`Temporary Hit Points don't add up: ${Math.floor(n)} instead of ${p.temp}.`] : []});

/** One Death Saving Throw, by the number on the d20 after everything added to it. The 1 and the 20 count as rolled. */
export function deathSave (s: Sheet, p: Play, edition: Edition, d20: number, total = d20): Told {
	if (p.dead || p.stable || nowHp(s, p, edition) > 0) return {play: p, say: []};
	if (d20 === 20) return {play: touch(p, {hurt: maxHp(s, p, edition) - 1, ...awake}), say: ["A 20! Your hero regains 1 Hit Point and wakes up."]};
	const saves = d20 === 1 ? {ok: p.saves.ok, bad: p.saves.bad + 2} : total >= 10 ? {ok: p.saves.ok + 1, bad: p.saves.bad} : {ok: p.saves.ok, bad: p.saves.bad + 1};
	if (saves.bad >= 3) return {play: touch(p, {dead: true, saves: {ok: 0, bad: 0}}), say: ["The third failure. Your hero is dead."]};
	if (saves.ok >= 3) return {play: touch(p, {...awake, stable: true}), say: ["The third success. Your hero is stable, but still unconscious."]};
	return {play: touch(p, {saves}), say: [d20 === 1 ? "A 1 counts as two failures." : saves.ok > p.saves.ok ? "A success." : "A failure."]};
}
export const steady = (p: Play): Play => touch(p, {...awake, stable: true});
/** Brought back by magic, with as many Hit Points as it gives. In 2014 this also takes away one level of exhaustion. */
export const raise = (s: Sheet, p: Play, edition: Edition, hp: number): Play => touch(p, {dead: false, ...awake, tired: edition === "2014" ? Math.max(0, p.tired - 1) : p.tired, hurt: Math.max(0, maxHp(s, p, edition) - Math.max(1, hp))});

/** Sets how many levels of Exhaustion the hero has. The sixth is death in both editions. */
export function tire (s: Sheet, p: Play, edition: Edition, level: number): Told {
	const tired = Math.max(0, Math.min(6, level)), next = touch(p, {tired});
	if (tired === 6) return {play: touch(next, {dead: true, focus: null}), say: ["The sixth level of Exhaustion is death."]};
	// A halved maximum doesn't heal: whoever had more now has the maximum
	const hp = Math.min(nowHp(s, p, edition), maxHp(s, next, edition));
	return {play: touch(next, {hurt: maxHp(s, next, edition) - hp}), say: []};
}

export function afflict (p: Play, uid: string): Told {
	if (p.conditions.includes(uid)) return {play: touch(p, {conditions: p.conditions.filter(c => c !== uid)}), say: []};
	const lost = p.focus && HELPLESS.includes(uid.split("|")[0]);
	return {play: touch(p, {conditions: [...p.conditions, uid], focus: lost ? null : p.focus}), say: lost ? [`Concentration on ${p.focus} ends.`] : []};
}

/** One Hit Die, rolled during a Short Rest. */
export function spendDie (s: Sheet, p: Play, edition: Edition, faces: number, roll: number): Told {
	const have = s.hitDice.filter(h => h.faces === faces).reduce((n, h) => n + h.count, 0) - (p.dice[faces] ?? 0);
	if (have < 1 || p.dead || nowHp(s, p, edition) < 1) return {play: p, say: []};
	const got = Math.max(edition === "2024" ? 1 : 0, roll + s.abilities.con.mod);
	return {play: touch(p, {dice: {...p.dice, [faces]: (p.dice[faces] ?? 0) + 1}, hurt: Math.max(0, p.hurt - got)}), say: [String(got)]};
}

export interface Rested { play: Play; /** What came back, by name. */ back: {name: string; count: number | "all"}[]; /** Spent, and not something this rest gives back. */ not: {name: string; back: string}[] }

/** Uses and slots that return with this rest. */
function refill (s: Sheet, p: Play, rest: "short" | "long", home = false): Rested {
	const out: Rested = {play: {...p, slots: {...p.slots}, uses: {...p.uses}}, back: [], not: []};
	for (const x of pools(s, p)) {
		if (!x.spent) continue;
		const n = comesBack(x.back, rest, home);
		if (!n) { out.not.push({name: x.name, back: x.back}); continue; }
		const left = n === "all" ? 0 : Math.max(0, x.spent - n);
		(x.kind === "slot" ? out.play.slots : out.play.uses)[x.id] = left;
		out.back.push({name: x.kind === "slot" ? `${x.name} spell slots` : x.name, count: n === "all" ? "all" : x.spent - left});
	}
	return out;
}

export function shortRest (s: Sheet, p: Play): Rested {
	const out = refill(s, p, "short");
	// "With a short rest, a character regains Hit Dice equal to his or her level divided by four (minimum of one die)"
	if (s.rules.includes("healing|dmg#healing surges")) regain(s, p, out, Math.max(1, Math.floor(s.level / 4)), "Hit Dice");
	return out;
}
/** Hit Dice come back, the biggest first. Whoever wants others can move the marks by hand. */
function regain (s: Sheet, p: Play, out: Rested, get: number, name: string): void {
	const spent = s.hitDice.reduce((n, h) => n + Math.min(h.count, p.dice[h.faces] ?? 0), 0);
	get = Math.min(get, spent);
	if (get) out.back.push({name, count: get === spent ? "all" : get});
	out.play.dice = {...p.dice};
	for (const h of [...s.hitDice].sort((a, b) => b.faces - a.faces)) { const n = Math.min(get, out.play.dice[h.faces] ?? 0); if (n) { out.play.dice[h.faces] -= n; get -= n; } }
}
/** "expended spell slots equal to only half their maximum spell slots (rounded down) at the end of a long rest, and to limit spell slots restored to 5th level or lower" */
export function halfSlots (s: Sheet, p: Play, out: Rested): Rested {
	const play = {...out.play, slots: {...out.play.slots}};
	let left = Math.floor(s.slotNums.filter(x => !x.pact).reduce((t, x) => t + x.num.value, 0) / 2);
	for (const x of s.slotNums.filter(y => !y.pact).toSorted((a, b) => b.level - a.level)) {
		const k = slotKey(x), spent = Math.min(x.num.value, p.slots[k] ?? 0), n = x.level > 5 ? 0 : Math.min(left, spent);
		left -= n;
		if (spent) play.slots[k] = spent - n;
	}
	return {...out, play};
}

/** `fed`: the hero had food and drink, which 2014 asks for before Exhaustion lets go. Returns nothing at 0 Hit Points: such a rest has no benefits. */
export function longRest (s: Sheet, p: Play, edition: Edition, fed = true, /** Slept in the hero's own Bastion. */ home = false): Rested | null {
	if (p.dead || nowHp(s, p, edition) < 1) return null;
	const out = refill(s, p, "long", home), play = out.play;
	// "Characters don't regain hit points at the end of a long rest."
	const slow = s.rules.includes("healing|dmg#slow natural healing"), surge = s.rules.includes("healing|dmg#healing surges");
	if (p.hurt && !slow) out.back.push({name: "Hit Points", count: "all"});
	if (!slow) play.hurt = 0;
	play.temp = 0;
	// The phase may be chosen anew after a rest, so it is asked for again
	if (play.phase) play.phase = Object.fromEntries(Object.entries(play.phase).filter(([k]) => !s.phases.some(x => x.id === k && comesBack(x.back, "long") === "all")));
	if (edition === "2024") play.drained = 0;
	const total = s.hitDice.reduce((n, h) => n + h.count, 0), spent = s.hitDice.reduce((n, h) => n + Math.min(h.count, p.dice[h.faces] ?? 0), 0);
	// 2014 gives back half of them
	regain(s, p, out, edition === "2024" || surge ? spent : Math.max(1, Math.floor(total / 2)), edition === "2024" ? "Hit Point Dice" : "Hit Dice");
	if (p.tired && (edition === "2024" || fed)) { play.tired = p.tired - 1; out.back.push({name: "One level of Exhaustion", count: 1}); }
	// The maximum may have doubled again, which is no reason to be hurt
	return out;
}

/** What the hero's own features say about a rest, beyond the uses it returns: "Whenever you finish a Long Rest, you gain Heroic Inspiration." */
export function restNotes (s: Sheet, rest: "short" | "long", level = s.level): {name: string; kind?: string; uid?: string; text: string}[] {
	const kind = rest === "short" ? /\bshort(?: or (?:a )?long)? rests?\b/i : /\b(?:long|short or (?:a )?long) rests?\b/i;
	const out: {name: string; kind?: string; uid?: string; text: string}[] = [];
	for (const f of s.features) {
		if (f.quiet) continue;
		const at = s.classes.find(c => c.name === f.ent.className)?.level ?? level;
		for (const x of said(f.entries)) {
			if (x.from > at || !kind.test(x.full) || out.some(o => o.text === x.full)) continue;
			if (/\b(?:until|before) (?:you|it|the|your)\b[^.]*\b(?:finish|complete|end)|\b(?:again|this way|to do so)\b|\bregains? (?:the ability|(?:all|any|one|a|your|both) (?:of )?(?:your |its |the )?(?:expended|spent|uses?))|\bmust\b|\bcan't\b|\b(?:between|per) (?:short|long|rests?)|\bprepared spells\b|\breplac(?:e|ing) (?:one|any) of (?:the|your|those)\b[^.]*\bspells?\b/i.test(x.full)) continue;
			out.push({name: f.name, kind: f.kind, uid: f.uid.split("#")[0], text: x.full});
		}
	}
	return out;
}

/** What each level of Exhaustion does, in the book's words. */
export function tiredWords (db: Db, edition: Edition): string[] {
	const e = db.need("condition", edition === "2024" ? "exhaustion|xphb" : "exhaustion|phb");
	if (edition === "2024") return [];
	const t = (e.entries as any[]).find(x => x.type === "table");
	return t.rows.map((r: any[]) => String(r[1]));
}
