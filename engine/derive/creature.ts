// Stat blocks of companions, familiars, animal shapes and summoned creatures, with the hero's own numbers filled in.
import type {Db} from "../loader/load.ts";
import {clone, mapStrings, type Ent} from "../loader/copy.ts";
import {crNumber} from "../loader/creatures.ts";
import {ABILITIES, ABILITY_NAME, cap, modOf, num, signed, sum, type Ability, type Attack, type Num, type Part, type PetBonus, type Sheet, type Src} from "../model.ts";
import {plain} from "../text.ts";
import {SKILLS} from "./build.ts";

/** What a stat block may ask of the hero it belongs to. */
export interface Master {
	pb: number;
	level: number;
	/** Class levels by the class's plain name, in lower case. */
	classes: Record<string, number>;
	mod: Record<Ability, number>;
	/** The spellcasting it was called with. */
	attack?: number;
	dc?: number;
	cast?: number;
	/** The spell slot used. */
	slot?: number;
}

const WORDS: Record<string, number> = {two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10};
const count = (s: string): number => (/^\d+$/.test(s) ? Number(s) : WORDS[s.toLowerCase()] ?? NaN);
const levelOf = (m: Master, cls?: string): number => (cls ? m.classes[cls.toLowerCase()] ?? 0 : m.level);

/** Works out "13 + your Wisdom modifier" or "40 + 10 for each spell level above 4". Returns nothing if any part is unclear. */
export function amount (text: string, m: Master): Num | undefined {
	const bare = plain(text).replace(/\s*\([^)]*\)/g, "").replace(/\bplus\b/g, "+").trim();
	if (/\bonly\b|,/.test(text.replace(/\((?:the|natural)[^)]*\)/g, ""))) return undefined;
	const parts: Part[] = [];
	for (const [i, t] of bare.split(/\s*\+\s*/).entries()) {
		let v: number | undefined, x: RegExpExecArray | null;
		let label = cap(t[0] ?? "") + t.slice(1);
		if (/^\d+$/.test(t)) { v = Number(t); label = i ? "More" : "Base"; }
		else if (t === "PB") { v = m.pb; label = "Your Proficiency Bonus"; }
		else if (/^PB × 2$/.test(t)) { v = m.pb * 2; label = "Your Proficiency Bonus, doubled"; }
		else if (/^(?:the spell's level|the level of the spell|spell level)$/.test(t)) v = m.slot;
		else if ((x = /^(\d+) per spell level$/.exec(t))) v = m.slot == null ? undefined : Number(x[1]) * m.slot;
		else if ((x = /^(\d+) for each spell level above (\d+)(?:st|nd|rd|th)?$/.exec(t))) v = m.slot == null ? undefined : Number(x[1]) * Math.max(0, m.slot - Number(x[2]));
		else if ((x = /^your (\w+) modifier$/.exec(t))) v = m.mod[ABILITIES.find(a => ABILITY_NAME[a] === x![1])!];
		else if ((x = /^(?:(\w+) times )?your (?:(\w+) )?level$/i.exec(t))) v = (x[1] ? count(x[1]) : 1) * levelOf(m, x[2]);
		if (v == null || Number.isNaN(v)) return undefined;
		parts.push({label, value: v});
	}
	return parts.length ? sum(parts) : undefined;
}

/** Adds up the flat part of "1d8 + 3 + summonSpellLevel" and "(summonSpellLevel - 3)d6 + 3". */
function dice (s: string, m: Master): string {
	const known: Record<string, number | undefined> = {PB: m.pb, summonSpellLevel: m.slot, summonClassLevel: m.level};
	let blank = false;
	let t = s.replace(/\b(PB|summonSpellLevel|summonClassLevel)\b/g, k => { const v = known[k]; if (v == null) { blank = true; return k; } return String(v); });
	if (blank) return s;
	t = t.replace(/\((\d+) - (\d+)\)d/g, (_, a, b) => `${Number(a) - Number(b)}d`);
	let flat = 0;
	const roll: string[] = [];
	for (const [, sign, term] of t.replace(/\s+/g, "").matchAll(/([+-]?)([^+-]+)/g)) {
		if (/^\d+$/.test(term)) flat += (sign === "-" ? -1 : 1) * Number(term);
		else if (/^\d*d\d+$/.test(term)) roll.push(term);
		else return t;
	}
	return [roll.join(" + "), flat ? `${flat < 0 ? "- " : "+ "}${Math.abs(flat)}` : ""].filter(Boolean).join(" ") || "0";
}

/** The book's sentence with the hero's numbers put in where it points at them. */
export function fillIn (s: string, m: Master): string {
	const {slot} = m;
	let t = s.replace(/\{@(damage|dice|hit) ([^{}|]*(?:PB|summon\w+Level)[^{}|]*)(?:\|[^{}]*)?\}/g, (_, tag, body) => `{@${tag} ${dice(body, m)}}`);
	if (m.attack != null) t = t.replace(/\{@hitYourSpellAttack[^{}]*\}|your spell attack modifier(?= to hit)/g, `{@hit ${m.attack}}`);
	if (m.dc != null) {
		t = t.replace(/\{@dcYourSpellSave[^{}]*\}/g, "your spell save DC")
			.replace(/\bDC equals? (?:to )?your (?:spell save|spellcasting save) DC/g, `DC ${m.dc}`)
			.replace(/^(\{@actSave \w+\} )Your spell save DC/, `$1DC ${m.dc}`)
			.replace(/\byour (?:spell save|spellcasting save) DC\b/g, `your spell save DC (${m.dc})`);
	}
	t = t.replace(/\{@hit ([-+]?\d+)\} plus PB\b/g, (_, n) => `{@hit ${Number(n) + m.pb}}`);
	// "1d8 + 2 plus your Wisdom modifier": one sum
	t = t.replace(/\{@(damage|dice) ([^{}|]+)\} (?:plus|\+) (PB|this spell's level|your (?:(\w+)|spellcasting ability) modifier)/g, (all, tag, body, what, a) => {
		const v = what === "PB" ? m.pb : what === "this spell's level" ? slot : a ? m.mod[ABILITIES.find(x => ABILITY_NAME[x] === a)!] : m.cast;
		return v == null ? all : `{@${tag} ${dice(`${body} ${v < 0 ? "-" : "+"} ${Math.abs(v)}`, m)}}`;
	});
	if (slot != null) t = t.replace(/\bhalf (?:this|the) (?:spell's level|level of the spell)(?: \(rounded? down\))?/g, x => `${x.replace(/ \(rounded? down\)/, "")} (${Math.floor(slot / 2)})`).replace(/\b((?<!half )the spell's level)(?! \()/g, `$1 (${slot})`);
	return t.replace(/\bhalf your (\w+) level\b/g, (x, c) => (m.classes[c] ? `${x} (${Math.floor(m.classes[c] / 2)})` : x))
		.replace(/\b([Aa]dd your )(\{@variantrule Proficiency\|XPHB\|Proficiency Bonus\}|proficiency bonus|Proficiency Bonus)/g, `$1$2 (${signed(m.pb)})`);
}

// ---------------------------------------------------------------- a sidekick outgrows its stat block

/** What the levels of a sidekick have added since its stat block was printed. */
export interface Growth {
	/** "Whenever the sidekick's proficiency bonus increases by 1, add 1 to the to-hit modifier of all the attacks in its stat block, and increase the DCs in its stat block by 1." */
	up: number;
	was: Record<Ability, number>;
	now: Record<Ability, number>;
	/** The Attacker's bonus. */
	hit: number;
}
const rise = (g: Growth, a?: Ability): number => (a ? g.now[a] - g.was[a] : 0);
/** Creatures this weak have a Proficiency Bonus of 2, so the rest of the bonus names the ability. "If it's unclear whether a melee attack in the stat block uses Strength or Dexterity, the attack can use either." */
export function attackAbility (hit: number, codes: string, g: Growth): Ability | undefined {
	const from: Ability[] = /s/.test(codes) ? ["int", "wis", "cha"] : /m/.test(codes) ? ["str", "dex"] : ["dex", "str"];
	return from.filter(a => g.was[a] === hit - 2).sort((x, y) => rise(g, y) - rise(g, x))[0];
}
const flatOf = (d: string): number => Number((/([-+])\s*(\d+)$/.exec(d)?.slice(1).join("")) ?? 0);
/** A stat block's sentence with today's numbers. `unsure` is called for a DC that may or may not rely on a raised ability. */
export function grown (s: string, g: Growth, unsure?: () => void): string {
	let use: Ability | undefined, codes = "s", first = false;
	return s.replace(/\{@atkr? ([^}]+)\}|\{@hit ([-+]?\d+)\}|(\d+) \(\{@damage ([^}]+)\}\)|\{@dc (\d+)\}/g, (all, atk, hit, avg, dmg, dc) => {
		if (atk) { codes = atk; return all; }
		if (hit) { use = attackAbility(Number(hit), codes, g); first = true; return `{@hit ${Number(hit) + g.up + g.hit + rise(g, use)}}`; }
		if (avg) {
			const flat = flatOf(dmg), by = rise(g, use), mine = use && flat === g.was[use] && (flat || first);
			first = false;
			if (!mine || !by) return all;
			const now = flat + by;
			return `${Number(avg) + by} ({@damage ${dmg.replace(/\s*[-+]\s*\d+$/, "")}${now ? ` ${now < 0 ? "-" : "+"} ${Math.abs(now)}` : ""}})`;
		}
		const fit = ABILITIES.filter(a => g.was[a] === Number(dc) - 10), raised = fit.filter(a => rise(g, a));
		if (raised.length && fit.length > 1) unsure?.();
		return `{@dc ${Number(dc) + g.up + (raised.length && fit.length === 1 ? rise(g, raised[0]) : 0)}}`;
	});
}

/** The attacks in a stat block, taken apart into the lines an attack table has. */
export const ownAttacks = (e: Ent, g: Growth, src: Src): Attack[] => attacksIn([...(e.action ?? []), ...(e.bonus ?? [])], g, src);
/** One action of a creature in the hands of a character: their own bonus, and their own modifier where the creature's was. */
export const naturalAttack = (action: any, mine: {hit: Num; mod: Part; was: number}, src: Src): Attack[] => attacksIn([action], undefined, src, mine);
function attacksIn (list: any[], g: Growth | undefined, src: Src, own?: {hit: Num; mod: Part; was: number}): Attack[] {
	const out: Attack[] = [];
	const flat = (l: any[]): any[] => l.flatMap(a => [a, ...flat((a.entries ?? []).flatMap((x: any) => (x?.items ?? []).filter((i: any) => i?.name)))]);
	for (const a of flat(list)) {
		const text = (a.entries ?? [a.entry]).filter((x: any) => typeof x === "string").join(" ");
		const m = /\{@atkr? ([^}]+)\} *\{@hit ([-+]?\d+)\}(.*?)\{@h\}(.*)$/.exec(text);
		if (!m) continue;
		const [, codes, printed, where, after] = m, name = plain(a.name).replace(/ \(.*\)$/, ""), hit = Number(printed), use = g && attackAbility(hit, codes, g);
		const grow = (base: number, more: Part[] = []): Num => sum([{label: "Stat block", value: base, src}, ...more, ...(g && rise(g, use) ? [{label: `${ABILITY_NAME[use!]} raised`, value: rise(g, use)}] : [])]);
		const damage: Attack["damage"] = [];
		let rest = after;
		for (let n = 0; ; n++) {
			const d = /^(?:, or |,? plus |,? and )?(\d+)(?: \(\{@(?:damage|dice) ([^}]+)\}\))? (?:magical )?(\{@\w+ [^}]+\}|\w+) damage(?:,? if used with two hands(?: to make a melee attack)?)?/i.exec(rest);
			if (!d) break;
			const flat = d[2] ? flatOf(d[2]) : Number(d[1]), dice = d[2]?.replace(/\s*[-+]\s*\d+$/, "") ?? "", mine = dice && (own ? flat === own.was : !!g && !!use && flat === g.was[use]) && (flat || !n);
			damage.push({label: /two hands/.test(d[0]) ? "Two-handed" : n ? "Also" : "Hit", dice, bonus: mine ? own ? sum([own.mod]) : grow(flat) : num(flat, "Stat block", src), type: cap(plain(d[3]))});
			rest = rest.slice(d[0].length);
		}
		const left = plain(g ? grown(rest, g) : rest).replace(/^[.,;]?\s*(?:and )?/, ""), reach = /reach (\d+)/.exec(where)?.[1], range = /ranged? (\d+(?:\/\d+)?)/.exec(where)?.[1];
		out.push({
			id: `own:${name.toLowerCase()}`, name, kind: reach && range ? "both" : range ? "ranged" : "melee", reach: reach ? Number(reach) : undefined, range, properties: [], extras: [], trained: true, damage,
			hit: own?.hit ?? grow(hit, !g ? [] : [...(g.up ? [{label: "Proficiency Bonus gained", value: g.up}] : []), ...(g.hit ? [{label: "Attacker", value: g.hit}] : [])]),
			notes: left ? [{on: "attack", text: left[0].toUpperCase() + left.slice(1), from: {...src, label: name}}] : [],
		});
	}
	return out;
}

// ---------------------------------------------------------------- reading a stat block

const ALIGN: Record<string, string> = {L: "Lawful", N: "Neutral", C: "Chaotic", G: "Good", E: "Evil", U: "Unaligned", A: "Any alignment"};
function alignment (e: Ent): string {
	const one = (a: any): string => {
		if (a?.special) return a.special;
		if (a?.alignment) return `${one(a.alignment)}${a.chance ? ` (${a.chance}%)` : ""}${a.note ? ` (${a.note})` : ""}`;
		const s = a.join("");
		const any: Record<string, string> = {LNXCGNYE: "Any alignment", LNXCNYE: "Any non-good alignment", LNXCG: "Any non-evil", LCGE: "Any non-neutral", NXCGNYE: "Any non-lawful alignment", LNXCE: "Any evil", LNXCNYG: "Any good", CGNYE: "Any chaotic alignment", LGNYE: "Any lawful alignment", LNXCNYEG: "Any alignment"};
		return any[s] ?? a.map((x: string) => ALIGN[x]).filter(Boolean).join(" ");
	};
	const a = e.alignment;
	if (!a) return "";
	const text = typeof a[0] === "object" ? a.map(one).join(" or ") : one(a);
	return e.alignmentPrefix ? `${cap(plain(e.alignmentPrefix).trim())} ${text}` : text;
}
export const SIZES: Record<string, string> = {F: "Fine", D: "Diminutive", T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan", C: "Colossal", V: "Varies"};
export const sizeOf = (e: Ent): string => [e.size].flat().map((s: string) => SIZES[s]).join(" or ");
export function typeOf (e: Ent): string {
	const t = e.type, name = (x: any): string => (typeof x === "string" ? cap(x) : x?.choose ? x.choose.map(cap).join(", ").replace(/, ([^,]+)$/, ", or $1") : "");
	if (typeof t === "string") return cap(t);
	const tags = (t.tags ?? []).map((x: any) => (typeof x === "string" ? x : `${x.prefixHidden ? "" : `${x.prefix} `}${x.tag}`)).join(", ");
	const base = t.swarmSize ? `Swarm of ${SIZES[t.swarmSize]} ${name(t.type)}s` : name(t.type);
	return `${base}${tags ? ` (${cap(tags)})` : ""}`;
}
export const kindOf = (e: Ent): string => (typeof e.type === "string" ? e.type : typeof e.type?.type === "string" ? e.type.type : "");
export const isSwarm = (e: Ent): boolean => !!e.type?.swarmSize;
export const crText = (e: Ent): string => String(e.cr?.cr ?? e.cr ?? "");
export const crOf = (e: Ent): number => crNumber(e.cr);

const feet = (v: any): string => (typeof v === "number" ? `${v} ft.` : v?.number != null ? `${v.number} ft.${v.condition ? ` ${plain(v.condition)}` : ""}` : "");
export function speedOf (e: Ent): string {
	const s = e.speed;
	if (s == null) return "—";
	if (typeof s === "number") return `${s} ft.`;
	const rest = ["burrow", "climb", "fly", "swim"].filter(k => s[k] != null && s[k] !== false).map(k => `${cap(k)} ${s[k] === true ? feet(s.walk) : feet(s[k])}`);
	const other = s.choose ? [`${s.choose.from.map(cap).join(" or ")} ${s.choose.amount} ft.${s.choose.note ? ` ${plain(s.choose.note)}` : ""}`] : [];
	return [feet(s.walk ?? 0), ...rest, ...other].join(", ");
}
export const canFly = (e: Ent): boolean => !!e.speed?.fly;
export const canSwim = (e: Ent): boolean => !!e.speed?.swim;

/** Resistances and immunities, with the condition they hang on. */
function defended (list: any[] | undefined, key: string): string {
	const one = (x: any): string => (typeof x === "string" ? cap(x) : x.special ? plain(x.special) : [x.preNote, (x[key] as any[]).map(one).join(", "), x.note].filter(Boolean).map(plain).join(" "));
	const out = (list ?? []).map(one);
	return out.join(out.some(s => s.includes(",")) ? "; " : ", ");
}

const MANY: Record<string, string> = {daily: "Day", rest: "Short or Long Rest", restLong: "Long Rest", weekly: "Week", monthly: "Month", yearly: "Year", legendary: "Legendary", charges: "Charges"};
/** A spellcasting block as a list of lines. */
export function spellBlock (s: any): any {
	const items: any[] = [];
	const names = (l: any[]): string => l.map(x => (typeof x === "string" ? x : x.hidden ? "" : x.entry)).filter(Boolean).join(", ");
	const line = (name: string, l?: any[]): void => { if (l?.length) items.push({type: "item", name, entry: names(l)}); };
	const hidden = new Set<string>(s.hidden ?? []);
	if (!hidden.has("constant")) line("Constant:", s.constant);
	if (!hidden.has("will")) line("At will:", s.will);
	if (!hidden.has("ritual")) line("Rituals:", s.ritual);
	for (const [k, per] of Object.entries(MANY)) if (s[k] && !hidden.has(k)) for (const [n, l] of Object.entries<any[]>(s[k]).sort((a, b) => parseInt(b[0]) - parseInt(a[0]))) line(k === "charges" ? `${parseInt(n)} Charges:` : `${parseInt(n)}/${per}${n.endsWith("e") && l.length > 1 ? " each" : ""}:`, l);
	if (s.recharge && !hidden.has("recharge")) for (const [n, l] of Object.entries<any[]>(s.recharge)) line(`{@recharge ${n}}:`, l);
	for (const [n, l] of Object.entries<any>(s.spells ?? {})) line(n === "0" ? "Cantrips (at will):" : `${l.lower && l.lower !== Number(n) ? `Level ${l.lower}–${n}` : `Level ${n}`}${l.slots ? ` (${l.slots} slot${l.slots === 1 ? "" : "s"})` : ""}:`, l.spells);
	return {type: "entries", name: s.name, entries: [...(s.headerEntries ?? []), ...(items.length ? [{type: "list", style: "list-hang-notitle", items}] : []), ...(s.footerEntries ?? [])]};
}

export interface StatBlock {
	line: string;
	ac: Num | string;
	/** What the book adds to the Armor Class: "(natural armor)". */
	acNote?: string;
	hp: Num | string;
	/** "2d8 + 2", or "8 Hit Dice (d8)". */
	dice: string;
	speed: string;
	scores: {a: Ability; score: number; mod: number; save: number; own: boolean}[];
	facts: [string, string][];
	parts: {title: string; note?: string; entries: any[]}[];
	/** What the hero's own features change about it, in plain words. */
	changes: string[];
}

/** Rules that lay the hero over a stat block, or raise its numbers. */
export interface Overlay {
	/** Wild Shape: which scores, proficiencies and Hit Points stay the hero's. */
	shape?: {edition: "2014" | "2024"; sheet: Pick<Sheet, "abilities" | "saves" | "skills" | "hp" | "pb">; ac?: Num};
	/** The Ranger's Companion adds the hero's Proficiency Bonus to nearly everything. */
	trained?: {pb: number; hp: number};
	/** A sidekick's own stat block, with what its levels changed. */
	self?: {growth: Growth; sheet: Pick<Sheet, "abilities" | "saves" | "skills" | "hp" | "ac" | "hitDice" | "passivePerception">};
	/** The Dungeon Master's changes to its numbers. */
	dm?: Record<string, number>;
	bonus?: PetBonus[];
}

export function statBlock (e: Ent, m: Master | null, db: Db, over: Overlay = {}): StatBlock {
	const {shape, trained, self} = over;
	let unsure = false;
	const text = (v: any): any => (self ? mapStrings(clone(v), s => grown(s, self.growth, () => { unsure = true; })) : m ? mapStrings(clone(v), s => fillIn(s, m)) : clone(v));
	const changes: string[] = [];

	let acFrom: string | undefined;
	const acs = (e.ac ?? []).filter((a: any) => a.special !== "");
	const acWords = acs.map((a: any) => (typeof a === "number" ? String(a) : a.special ? plain(a.special) : `${a.ac}${a.from ? ` (${a.from.map(plain).join(", ")})` : ""}${a.condition ? ` ${plain(a.condition)}` : ""}`)).join(", ").replace(/, (\d+ with )/g, "; $1");
	const first = acs[0];
	let ac: Num | string = typeof first === "object" && first?.special && m ? amount(first.special, m) ?? acWords : acWords;
	const flatAc = typeof first === "number" ? first : first?.ac;
	if (trained && flatAc != null) ac = sum([{label: "Stat block", value: flatAc}, {label: "Your Proficiency Bonus", value: trained.pb}]);
	if (shape?.ac && flatAc != null && shape.ac.value > flatAc) ac = shape.ac;

	const roll = e.hp?.formula ? plain(e.hp.formula) : "";
	const hitDice = m && /number of Hit Dice \[(d\d+)s?\] equal to (your (\w+ )?level|the (?:spell's level|level of the spell))/i.exec(e.hp?.special ?? "");
	const howMany = hitDice ? (/^your/.test(hitDice[2]) ? levelOf(m!, hitDice[3]?.trim()) : m!.slot) : undefined;
	const diceText = hitDice ? (howMany != null ? `${howMany} Hit ${howMany === 1 ? "Die" : "Dice"} (${hitDice[1]})` : "") : roll;
	let hp: Num | string = e.hp?.special ? (m ? amount(e.hp.special, m) : undefined) ?? plain(e.hp.special) : String(e.hp?.average ?? "—");
	if (trained && e.hp?.average != null) hp = sum(trained.hp > e.hp.average ? [{label: "Four times your Ranger level", value: trained.hp}] : [{label: "Stat block", value: e.hp.average}]);
	if (shape?.edition === "2024") hp = shape.sheet.hp;

	if (self) { ac = self.sheet.ac; hp = self.sheet.hp; }
	const mine = (over.bonus ?? []).filter(p => !p.kinds || p.kinds.includes(kindOf(e)));
	const grow = (n: Num | string, parts: Part[]): Num | string => {
		if (!parts.length) return n;
		const flat = typeof n === "string" ? /^\d+/.exec(n)?.[0] : undefined;
		return typeof n === "string" && !flat ? n : sum([...(typeof n === "string" ? [{label: "Stat block", value: Number(flat)}] : n.parts), ...parts]);
	};
	if (typeof ac === "string" && mine.some(p => p.ac)) acFrom = ac.replace(/^\d+\s*/, "") || undefined;
	ac = grow(ac, mine.filter(p => p.ac).map(p => ({label: p.from.label, value: p.ac!, src: p.from})));
	const diceCount = howMany ?? Number(/^(\d+)d/.exec(roll)?.[1] ?? 0);
	hp = grow(hp, mine.flatMap(p => { const v = (p.hp ?? 0) + (p.perDie ?? 0) * diceCount; return v ? [{label: p.from.label, value: v, src: p.from}] : []; }));
	const faster = mine.reduce((x, p) => x + (p.speed ?? 0), 0), wings = mine.find(p => p.fly)?.fly;
	if (faster || wings) {
		const s: Record<string, any> = typeof e.speed === "number" ? {walk: e.speed} : clone(e.speed ?? {});
		if (wings) s.fly ??= wings === "walk" ? s.walk : wings;
		for (const k of ["walk", "burrow", "climb", "fly", "swim"]) { if (typeof s[k] === "number") s[k] += faster; else if (typeof s[k]?.number === "number") s[k].number += faster; }
		e = {...e, speed: s};
	}
	const grownTo = mine.findLast(p => p.size)?.size;
	if (grownTo) e = {...e, size: [grownTo]};
	for (const p of mine) if (p.note) changes.push(`${p.from.label}: ${p.note}`);

	const given = (list: Record<string, any> | undefined, k: string): number | undefined => {
		const v = list?.[k];
		if (v == null) return undefined;
		const n = m ? amount(String(v).replace(/^\+/, ""), m)?.value : /^[-+]?\d+$/.test(String(v)) ? Number(v) : undefined;
		return n ?? (/^[-+]?\d+/.test(String(v)) ? parseInt(String(v)) : undefined);
	};
	const mind = (a: Ability): boolean => !!shape && (a === "int" || a === "wis" || a === "cha");
	const scores = ABILITIES.map(a => {
		const score = mind(a) ? shape!.sheet.abilities[a].score.value : Number(e[a] ?? 10);
		const mod = mind(a) ? shape!.sheet.abilities[a].mod : modOf(score);
		let save = given(e.save, a), mine = false;
		if (trained && save != null) save += trained.pb;
		const hero = shape?.sheet.saves.find(s => s.ability === a);
		if (hero?.trained) { const v = mod + shape!.sheet.pb.value; if (save == null || v > save) { save = v; mine = true; } }
		if (self) { const s = self.sheet.saves.find(x => x.ability === a)!; return {a, score: self.sheet.abilities[a].score.value, mod: self.sheet.abilities[a].mod, save: s.num.value, own: !!s.trained}; }
		return {a, score, mod, save: save ?? mod, own: save != null || mine};
	});
	const modOfA = (a: Ability): number => scores.find(s => s.a === a)!.mod;

	const skills = new Map<string, string>();
	for (const k of Object.keys(e.skill ?? {})) {
		if (k === "special") { skills.set("", plain(e.skill[k])); continue; }
		if (k === "other") { for (const o of e.skill.other) if (o.oneOf) skills.set(`one of ${Object.keys(o.oneOf).map(cap).join(", ")}`, Object.values<string>(o.oneOf)[0]); continue; }
		const n = given(e.skill, k);
		skills.set(cap(k), n == null ? plain(String(e.skill[k])) : signed(n + (trained?.pb ?? 0)));
	}
	if (shape) for (const s of shape.sheet.skills) if (s.trained) {
		const v = modOfA(SKILLS[s.name.toLowerCase()]) + shape.sheet.pb.value * (s.expert ? 2 : 1), had = given(e.skill, s.name.toLowerCase());
		if (had == null || v > had) skills.set(s.name, signed(v));
	}
	if (self) { skills.clear(); for (const s of self.sheet.skills) if (s.trained) skills.set(s.name, signed(s.num.value)); }
	let passive = typeof e.passive === "string" && m ? 10 + m.pb * 2 : e.passive;
	if (shape && passive != null) { const p = skills.get("Perception"); passive = Math.max(passive, 10 + (p ? Number(p.replace("−", "-")) : modOfA("wis"))); }

	// On the sheet both numbers can be tapped, and changed by the Dungeon Master
	let acNote: string | undefined = acFrom;
	if (self) passive = self.sheet.passivePerception.value;
	else if (over.dm) {
		const tap = (n: Num | string, id: string): Num | string => {
			const flat = typeof n === "string" ? /^\d+/.exec(n)?.[0] : undefined;
			if (typeof n === "string" && !flat) return n;
			const base = typeof n === "string" ? num(Number(flat), "Stat block") : n, by = over.dm![id];
			return {...base, id, ...(by ? {value: base.value + by, parts: [...base.parts, {label: "DM override", value: by, dm: true}]} : {})};
		};
		if (typeof ac === "string") acNote = ac.replace(/^\d+\s*/, "") || undefined;
		ac = tap(ac, `ac:${e._uid}`);
		if (!(shape?.edition === "2024")) hp = tap(hp, `hp:${e._uid}`);
	}

	const facts: [string, string][] = [];
	const add = (k: string, v: string | undefined | null | false): void => { if (v) facts.push([k, v]); };
	const list = (x: any): string => (x ?? []).map((s: string) => plain(s)).join(", ");
	add("Skills", [...skills].map(([k, v]) => `${k} ${v}`.trim()).join(", "));
	add("Weak to", defended(e.vulnerable, "vulnerable"));
	add("Resists", defended(e.resist, "resist"));
	add("Immune to", [defended(e.immune, "immune"), defended(e.conditionImmune, "conditionImmune")].filter(Boolean).join("; "));
	add("Gear", (e.gear ?? []).map((g: any) => { const n = g.displayName ?? cap(db.get("item", g.item ?? g)?.name ?? String(g.item ?? g).split("|")[0]); return g.quantity > 1 ? `${n} × ${g.quantity}` : n; }).join(", "));
	add("Senses", [...(e.senses ?? []).map((s: string) => cap(plain(s[0])) + plain(s).slice(1)), passive != null ? `Passive Perception ${passive}` : ""].filter(Boolean).join(", "));
	add("Languages", shape?.edition === "2024" ? "" : list(e.languages).replace(/^./, x => x.toUpperCase()));
	add("Challenge Rating", crText(e));

	const parts: StatBlock["parts"] = [];
	const spells = (as?: string): any[] => (e.spellcasting ?? []).filter((s: any) => (s.displayAs ?? "trait") === (as ?? "trait")).map(spellBlock);
	const block = (title: string, key: string, note?: any): void => {
		const own = [...(e[key] ?? []), ...spells(key)].sort((x, y) => (key === "trait" || !x.name || !y.name ? 0 : Number(y.name === "Multiattack") - Number(x.name === "Multiattack")));
		if (own.length) parts.push({title, note: note && plain(note), entries: text([...(e[`${key}Header`] ?? []), ...own.map((x: any) => (x.type === "entries" || !x.name ? x : {...x, type: "entries"}))])});
	};
	block("Traits", "trait"); block("Actions", "action", e.actionNote); block("Bonus Actions", "bonus", e.bonusNote); block("Reactions", "reaction", e.reactionNote); block("Legendary Actions", "legendary"); block("Mythic Actions", "mythic");
	for (const v of e.variant ?? []) if (v?.entries) parts.push({title: v.name ? plain(v.name) : "Variant", entries: text(v.entries)});

	if (shape) {
		changes.push(shape.edition === "2024"
			? "Your own Hit Points, Intelligence, Wisdom, Charisma, languages and proficiencies are already counted in."
			: "Your own Intelligence, Wisdom, Charisma and proficiencies are already counted in. The Hit Points are the beast's.");
	}
	if (trained) changes.push(`Your Proficiency Bonus (${signed(trained.pb)}) is already in its Armor Class, skills and saving throws. Add it to its attack and damage rolls too.`);
	if (self) changes.push(`Everything its levels brought is already counted in.${unsure ? " Only its save DCs need a look: add 1 to any that relies on an ability you raised." : ""}`);
	return {line: [`${sizeOf(e)}${e.sizeNote ? ` ${plain(e.sizeNote)}` : ""} ${typeOf(e)}`, alignment(e)].filter(Boolean).join(", "), ac, acNote, hp, dice: self ? self.sheet.hitDice.map(h => `${h.count}d${h.faces}`).join(" + ") : shape?.edition === "2024" ? "" : diceText, speed: speedOf(e), scores, facts, parts, changes};
}

/** One line for lists: "Medium Beast, CR 1/4, flies". */
export const creatureLine = (e: Ent): string => [`${sizeOf(e)} ${typeOf(e)}`, crText(e) && `CR ${crText(e)}`, canFly(e) && "flies", canSwim(e) && "swims", e.speed?.climb && "climbs"].filter(Boolean).join(", ");
