// What is thrown when a spell is cast: its dice as the text gives them, at the level of the slot and of the hero.
// What isn't understood is never made up: `check` says that the text has more to say about this slot.
import type {Ent} from "../loader/copy.ts";
import {plain} from "../text.ts";
import {BOOSTS, MOST_HEALED} from "../rules/boosts.ts";
import type {Attack, GrantedSpell, Num, Sheet} from "../model.ts";
import {readDice, type DieKind, type Hurt, type Rider} from "./toss.ts";

/** One roll of a spell. Several of them are different moments or cases: now and at the end of its turn, or a target that is already hurt. */
export interface SpellThrow { hurts: Hurt[]; heal?: "back" | "temporary"; /** Thrown for a hit, so a Critical Hit doubles its dice. */ onHit: boolean; /** The sentence it stands in. */ says: string }
export interface SpellDice {
	throws: SpellThrow[];
	/** It begins with a spell attack. */
	attack: boolean;
	/** The ability of the saving throw. */
	save?: string;
	/** "Half as much damage on a successful one." */
	half: boolean;
	/** Rays and beams that hit or miss one by one. */
	times: number;
	/** What a ray is called. */
	each?: string;
	/** Its dice aren't thrown when it is cast, but with something that happens afterwards. */
	later: boolean;
	/** A higher slot changes something that couldn't be read. */
	check: boolean;
}

const MOD = "((?: ?(?:\\+|plus) your spellcasting ability modifier)?)";
const DAMAGE = new RegExp(`\\{@damage ([^}|]+)[^}]*\\}${MOD} (?:of )?((?:(?!and\\b)[A-Za-z]+(?:,? or |, | ))*?)damage(?: of (?:the|that|a) ([^.,;(]*?type[^.,;(]*))?`, "g");
const EQUAL = new RegExp(`\\b([A-Za-z]+(?: or [A-Za-z]+)?) damage (?:\\(your choice\\) )?equal to \\{@(?:damage|dice) ([^}|]+)[^}]*\\}${MOD}`, "g");
const HEAL = [new RegExp(`(temporary )?hit points equal to \\{@(?:dice|damage) ([^}|]+)[^}]*\\}${MOD}`, "gi"), new RegExp(`\\b(?:regains?|restores?|gains?) (?:an (?:additional|extra) )?\\{@(?:dice|damage) ([^}|]+)[^}]*\\}${MOD} (temporary )?hit points`, "gi")];
/** Dice that are neither damage nor healing: how many Hit Points of creatures it affects, or how far a maximum rises. */
const REACH = [/\broll \{@dice ([^}|]+)[^}]*\}; the total is how many hit points/gi, /\bhit points? maximum also increases by \{@dice ([^}|]+)[^}]*\}/gi];
const COUNT: Record<string, number> = {an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8};
const cap = (s: string): string => s.replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\b(Or|The|Of|You|Your)\b/g, w => w.toLowerCase());
const same = (a: Partial<Record<DieKind, number>>, b: Partial<Record<DieKind, number>>): boolean => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const add = (to: Hurt, more: string, times: number): void => { const d = readDice(more); if (!d) return; for (const [k, n] of Object.entries(d.dice) as [DieKind, number][]) to.dice[k] = (to.dice[k] ?? 0) + n * times; to.plus += d.plus * times; };

/** Spells whose dice wait for something that may never happen: another attack, a trap that is set off, a mishap, a geas that is broken. They were read one by one. */
const AFTERWARDS = new Set(["absorb elements", "alter self", "ashardalon's stride", "bestow curse", "blistering scales", "bones of the earth", "booming blade", "breath of eons", "conjure minor elementals", "cordon of arrows", "crusader's mantle", "death armor", "delayed blast fireball", "dimension door", "divine favor", "draconic transformation", "dream", "ebon might", "elemental bane", "elemental weapon", "enhance ability", "enlarge/reduce", "ensnaring strike", "entropic embrace", "explosive trap", "fire shield", "flame arrows", "forbiddance", "fount of moonlight", "geas", "glyph of warding", "green-flame blade", "guardian of nature", "heroes' feast", "hex", "holy weapon", "hunter's mark", "investiture of flame", "kinetic jaunt", "meld into stone", "metamorphosis", "mordenkainen's faithful hound", "prayer of mending", "shadow blade", "shadow of moil", "shillelagh", "soul cage", "spike growth", "spirit lantern", "spirit shroud", "symbol", "teleport", "tenser's transformation", "transfix", "tree of life", "true strike", "vampiric blood", "web", "wish", "zephyr strike"]);
/** In 2014 these wait for the next hit. In 2024 they are cast right after one. */
const BEFORE = new Set(["banishing smite|phb", "blinding smite|phb", "branding smite|phb", "hail of thorns|phb", "lightning arrow|phb", "searing smite|phb", "staggering smite|phb", "thunderous smite|phb", "wrathful smite|phb"]);

/** Every sentence of a text, still with its tags. Tables are left out: their lines are read one at a time. */
function lines (x: any, out: string[] = []): string[] {
	if (typeof x === "string") out.push(...x.split(/(?<=\.)\s+/));
	else if (Array.isArray(x)) x.forEach(y => lines(y, out));
	else if (x && typeof x === "object" && x.type !== "table" && x.type !== "statblock" && x.type !== "statblockInline") { lines(x.entries, out); lines(x.items, out); lines(x.entry, out); }
	return out;
}

/** The words a tag shows, except for dice: "{@variantrule Hit Points|XPHB}" is "Hit Points". */
const bare = (l: string): string => l.replace(/\{@(?!damage\b|dice\b)\w+ ([^}|]*)(?:\|[^}|]*)?(?:\|([^}|]*))?[^}]*\}/g, (_, a, b) => b || a);
/** Rows of a table in which each line is a case of its own: the rays of Prismatic Spray. */
const rows = (x: any): any[] => (Array.isArray(x) ? x.flatMap(rows) : x?.type === "table" ? x.rows.map((r: any) => (r.row ?? r).slice(1)) : x && typeof x === "object" ? rows(x.entries ?? x.items ?? []) : []);

function readThrows (e: Ent, mod: number): SpellThrow[] {
	const own = throwsIn(lines(e.entries), e, mod), all = own.length ? own : throwsIn(rows(e.entries).filter(r => !/\{@hit\b/.test(JSON.stringify(r))).flatMap(r => lines(r)), e, mod);
	// What happens on a failed save comes first
	// and in a spell that does both, damage before healing
	const rank = (t: SpellThrow): number => (/^On a success/i.test(t.says) ? 2 : t.heal ? 1 : 0);
	return all.toSorted((a, b) => rank(a) - rank(b));
}
function throwsIn (all: string[], e: Ent, mod: number): SpellThrow[] {
	const out: SpellThrow[] = [], strikes = !!e.spellAttack?.length && /\bspell attacks?\b/i.test(JSON.stringify(e.entries));
	for (const raw of all) {
		const l = bare(raw);
		// "The damage increases by 1d6 when you reach 5th level (2d6)", "At 5th level, the melee attack deals an extra 1d8"
		if (/\bwhen you reach\b|\bspell slot of\b|\bslot level\b|\bat \d+th level\b/i.test(l)) continue;
		const found: {at: number; hurt: Hurt; heal?: SpellThrow["heal"]}[] = [], put = (at: number, dice: string, m: string, type: string, heal?: SpellThrow["heal"]): void => {
			const d = readDice(dice);
			if (d && Object.keys(d.dice).length) found.push({at, hurt: {dice: d.dice, plus: d.plus + (m ? mod : 0), type}, heal});
		};
		for (const m of l.matchAll(DAMAGE)) if (!/\b(?:on|half|less)\b/i.test(m[3])) put(m.index, m[1], m[2], m[4] ? "" : cap(m[3].trim().replace(/^(?:extra|additional)\b ?/i, "").replace(/,$/, "")));
		for (const m of l.matchAll(EQUAL)) put(m.index, m[2], m[3], /^(?:the|extra|take|takes|of)$/i.test(m[1]) ? "" : cap(m[1]));
		for (const m of l.matchAll(HEAL[0])) put(m.index, m[2], m[3], m[1] ? "temporary Hit Points" : "Hit Points", m[1] ? "temporary" : "back");
		for (const m of l.matchAll(HEAL[1])) put(m.index, m[1], m[2], m[3] ? "temporary Hit Points" : "Hit Points", m[3] ? "temporary" : "back");
		for (const m of l.matchAll(/\bbase damage is \{@damage ([^}|]+)/g)) put(m.index, m[1], "", cap(e.damageInflict?.[0] ?? ""));
		for (const [i, x] of REACH.entries()) for (const m of l.matchAll(x)) put(m.index, m[1], "", i ? "to the Hit Point maximum" : "Hit Points of creatures", "back");
		found.sort((a, b) => a.at - b.at);
		let last: {at: number; t: SpellThrow} | undefined;
		for (const f of found) {
			// "2d8 bludgeoning damage and 4d6 cold damage" falls together, "1d8, or 1d12 if it is hurt" doesn't
			const between = last ? l.slice(last.at, f.at) : "", joined = last && !!last.t.heal === !!f.heal && /\b(?:and|plus)\b/.test(between.slice(between.indexOf("}"))) && !/\bor\b/.test(between.replace(/\{@[^}]*\}/, "").replace(/^[^.]{0,40}? or \w+ damage/, ""))
				// "4d4 acid damage immediately and 2d4 acid damage at the end of its next turn"
				&& !last.t.hurts.some(h => h.type === f.hurt.type);
			if (joined) last!.t.hurts.push(f.hurt);
			else out.push({hurts: [f.hurt], ...(f.heal && {heal: f.heal}), onHit: !f.heal && (strikes && !/\bsav(?:e|ing throw)\b/i.test(l) || /\bextra \{@|\bextra damage\b|\bfrom the attack\b|\bon a hit\b/i.test(l)), says: plain(l)});
			last = {at: f.at, t: out.at(-1)!};
		}
	}
	// "The initial damage increases": then the same dice later on are another roll
	if (/\binitial damage\b/i.test(JSON.stringify(e.entriesHigherLevel ?? ""))) return out;
	return out.filter((t, i) => !out.slice(0, i).some(x => JSON.stringify([x.hurts, x.heal]) === JSON.stringify([t.hurts, t.heal])));
}

/** `slot`: the level it is cast at. `level`: the hero's own, for cantrips. */
export function spellDice (e: Ent, slot: number, level: number, mod: number): SpellDice | null {
	const throws = readThrows(e, mod), whole = lines(e.entries).map(plain).join(" "), up = lines(e.entriesHigherLevel), over = Math.max(0, slot - e.level);
	const first = throws.map(t => t.hurts.map(h => ({...h, dice: {...h.dice}})));
	let check = false;

	// Cantrips grow with the hero
	for (const x of [e.scalingLevelDice].flat().filter(Boolean)) {
		const steps = Object.entries<string>(x.scaling).map(([l, d]): [number, string] => [Number(l), d.replace(/\{\{spellcasting_mod\}\}/g, String(mod)).replace(/\+\s*-/, "-")]).sort((a, b) => a[0] - b[0]), now = steps.filter(([l]) => l <= Math.max(level, 1)).at(-1)?.[1];
		if (!now) continue;
		const from = readDice(steps[0][1]), to = readDice(now);
		if (!from || !to) { check = true; continue; }
		const hit = throws.flatMap((t, i) => t.hurts.filter((_, k) => steps[0][0] <= 1 && same(first[i]?.[k]?.dice ?? {}, from.dice)));
		if (hit.length) for (const h of hit) { h.dice = {...to.dice}; if (/spellcasting_mod/.test(JSON.stringify(x.scaling))) h.plus = to.plus; }
		else throws.push({hurts: [{dice: to.dice, plus: to.plus, type: cap(x.label.replace(/^extra /i, "").replace(/\s*damage.*$/i, ""))}], onHit: /\bon hit\b|\bextra\b/i.test(x.label), says: `${cap(x.label.slice(0, 1))}${x.label.slice(1)}.`});
	}

	// What a higher slot adds
	let times = 1, each: string | undefined, more = 0;
	if (over || /\bbeams?\b/.test(whole)) for (const l of up) {
		const words = plain(l);
		let read = false;
		// "When you cast it using a 5th- or 6th-level spell slot, the damage increases to 4d8", "If you use a level 7+ spell slot"
		const to = /\bdamage increases to (\d+d\d+)/i.exec(words), from = /\b(?:level )?(\d)(?:st|nd|rd|th)?\b/.exec(words);
		if (to && from) { if (slot >= Number(from[1])) for (const t of throws.slice(0, 1)) t.hurts[0].dice = readDice(to[1])!.dice; continue; }
		// "The number of Hit Point Dice that can be rolled..." isn't about these dice
		for (const m of l.matchAll(/\{@scale(?:damage|dice) ([^}]*)\}/g)) {
			const [bases, range, by] = m[1].split("|"), levels = range.includes(",") ? range.split(",").map(Number) : (([a, b]) => Array.from({length: b - a + 1}, (_, i) => a + i))(range.split("-").map(Number)), step = levels.filter(n => n <= slot).length - 1;
			for (const base of bases.split(";")) {
				const want = readDice(base);
				if (!want) continue;
				// "the fire damage or the radiant damage (your choice) increases": only one of them
				const both = /\b(?:healing and damage|damage and (?:temporary )?hit points)\b/i.test(words), one = /\bor the \w+ damage\b|\(your choice\)/i.test(words);
				if (both && step > 0) for (const t of throws.filter(x => x.heal)) add(t.hurts[0], by, step);
				for (const [i, t] of throws.entries()) { const fits = t.hurts.filter((_, k) => same(first[i]?.[k]?.dice ?? {}, want.dice)); if (/\binitial damage\b/i.test(words) && i) continue; for (const h of one ? fits.slice(0, 1) : fits) { if (step > 0) add(h, by, step); read = true; } }
			}
		}
		if (!read) {
			const m = /\b([\w']+ )?(damage|healing|Hit Points)\b[^.]*?\bincreases? by (\d+d\d+)(?:, and the Hit Points you regain increase by (\d+d\d+),)? for each (?:spell )?slot level above \d/i.exec(words);
			if (m) {
				const both = /\b(?:both|each)\b(?! spell slot| slot)/i.test(words), type = cap((m[1] ?? "").trim());
				const hurt = throws.filter(t => !t.heal), heal = throws.filter(t => t.heal);
				const into = m[2] === "healing" ? heal.slice(0, 1) : both ? (/healing/i.test(words) ? throws : hurt) : hurt.slice(0, 1);
				for (const t of into) { const h = t.hurts.find(x => x.type === type) ?? t.hurts[0]; if (h) { add(h, m[3], over); read = true; } }
				if (m[4] && heal[0]) add(heal[0].hurts[0], m[4], over);
			}
			const flat = /\bgain (\d+) additional (?:temporary )?Hit Points for each/i.exec(words), dice = /\bregain (\d+d\d+) additional Hit Points for each/i.exec(words);
			for (const t of flat || dice ? throws.filter(x => x.heal).slice(0, 1) : []) { add(t.hurts[0], (flat ?? dice)![1], over); read = true; }
			const n = /\b(one|two|an) (?:more|additional) (dart|ray|blast|shard|beam|mote)s?\b[^.]*? for each (?:spell )?slot level above/i.exec(words);
			if (n) { more = COUNT[n[1].toLowerCase()] * over; each = n[2].toLowerCase(); read = true; }
		}
		if (over && !read && /\bdamage\b|\bhealing\b|\bHit Points?\b/i.test(words) && throws.length) check = true;
	}
	// The second creature of Green-Flame Blade only takes the modifier before level 5: nothing is thrown
	for (let i = throws.length - 1; i >= 0; i--) if (!throws[i].hurts.some(h => Object.keys(h.dice).length)) throws.splice(i, 1);
	if (!throws.length) return null;

	const noun = each ?? /\b(?:hurl|create|creates|fire|launch|send)\b[^.]*?\b(?:two|three|four|five|six) (?:[\w-]+ ){0,2}(dart|ray|blast|shard|beam)s\b/i.exec(whole)?.[1]?.toLowerCase();
	if (noun) { const had = new RegExp(`\\b(two|three|four|five|six) (?:[\\w-]+ ){0,2}${noun}s\\b`, "i").exec(whole)?.[1]; times = (had ? COUNT[had.toLowerCase()] : 1) + more; each = noun; }
	// "two beams at 5th level, three beams at 11th level"
	const beams = [...`${whole} ${up.map(plain).join(" ")}`.matchAll(/\b(two|three|four) beams at (?:level )?(\d+)/gi)];
	if (beams.length) { times = Math.max(1, ...beams.filter(m => Number(m[2]) <= level).map(m => COUNT[m[1].toLowerCase()])); each = "beam"; }
	const at = whole.search(/\bspell attacks?\b/i), save = whole.search(/\bsaving throw\b/i), attack = !!e.spellAttack?.length && at >= 0 && (save < 0 || at < save || !e.savingThrow?.length);
	// "The darts all strike simultaneously": one handful
	if (times > 1 && !attack) { for (const h of throws[0].hurts) { for (const k of Object.keys(h.dice) as DieKind[]) h.dice[k]! *= times; h.plus *= times; } times = 1; each = undefined; }

	// The sentence beside the dice names the same dice as the hand: "it instead takes 2d12", not 1d12
	const words = (h: Pick<Hurt, "dice">): string => Object.entries(h.dice).map(([k, n]) => `${n}${k}`).join(" + ");
	throws.forEach((t, i) => t.hurts.forEach((h, k) => { const was = first[i]?.[k]; if (was && times === 1 && words(was) && words(was) !== words(h)) t.says = t.says.replace(words(was), words(h)); }));
	return {throws, attack, times, check, save: e.savingThrow?.[0], half: /\bhalf as much\b|\bhalf (?:the|that) damage\b|\bhalf damage\b/i.test(whole), ...(times > 1 && {each}), later: AFTERWARDS.has(e.name.toLowerCase()) || BEFORE.has(e._uid)};
}

/** A spell as it is thrown at the table: shaped like an attack, so that the tray treats both alike. */
export interface Spellstrike {
	attack: Attack;
	dice: SpellDice;
	spell: GrantedSpell;
	slot: number;
	paid: boolean;
	/** The save DC it is cast with. */
	dc?: number;
	/** What this hero's features add to one of its rolls. */
	boosts: (way: number, nth: number) => (Rider & {on: boolean})[];
}
/** `slot`: the level it is cast at. `paid`: with a spell slot. `scroll`: the numbers of the scroll it is read from. */
export function spellstrike (s: Sheet, spell: GrantedSpell, slot: number, paid = slot > 0, scroll?: {dc?: number; hit?: number}): Spellstrike | null {
	const by = s.casters.find(c => c.id === spell.caster) ?? s.casters.find(c => c.ability === spell.ability) ?? s.casting.find(c => c.ability === spell.ability) ?? (scroll ? s.casters[0] : undefined);
	const ability = spell.ability ?? by?.ability, dice = spellDice(spell.ent, slot, s.level, ability ? s.abilities[ability].mod : 0);
	if (!dice) return null;
	const has = (uid: string): string[] => [...new Set(s.features.map(f => f.uid).filter(u => u === uid || u.startsWith(`${uid}|`)))];
	const full = MOST_HEALED.some(m => has(m.uid).length);
	const put = (h: Hurt): string => Object.entries(h.dice).map(([k, n]) => `${n}${k}`).join("+");
	const flat = (n: number, label: string): Num => ({value: n, parts: n ? [{label, value: n}] : []});
	// An item with a save DC of its own has an attack bonus of its own, too. If the text doesn't name it, only the damage is thrown
	const own = scroll?.hit ?? spell.hit;
	if (dice.attack && own == null && (spell.dc != null || !by)) dice.attack = false;
	const attack: Attack = {
		id: `spell:${spell.uid}`, name: spell.ent.name, kind: "ranged", hit: own != null ? flat(own, scroll ? "The scroll" : spell.from.label) : by?.attack ?? flat(0, ""), extras: [], properties: [], notes: [], trained: true,
		damage: dice.throws.map(t => {
			const [h, ...more] = t.hurts, all = full && t.heal === "back" ? {dice: {}, plus: h.plus + Object.entries(h.dice).reduce((n, [k, many]) => n + Number(k.slice(1)) * many, 0), type: h.type} : h;
			return {label: `${put(h)}${h.plus ? ` ${h.plus < 0 ? "−" : "+"} ${Math.abs(h.plus)}` : ""} ${h.type}${more.map(x => ` + ${put(x)} ${x.type}`).join("")}`.trim(), dice: put(all), bonus: flat(all.plus, spell.ent.name), type: h.type, ...(more.length && {more: more.map(x => `${put(x)}${x.plus ? `+${x.plus}` : ""} ${x.type}`).join(" + ")})};
		}),
	};
	return {
		attack, dice, spell, slot, paid, ...(dice.save && {dc: scroll?.dc ?? spell.dc ?? by?.dc.value}),
		boosts: (way, nth) => BOOSTS.flatMap(b => has(b.uid).map(uid => ({b, uid}))).flatMap(({b, uid}) => {
			const t = dice.throws[way], c = {spell, throw_: t, slot, paid, nth, sheet: s}, got = t && b.adds(c, uid);
			if (!got) return [];
			const [what, type] = got.split(" "), name = s.features.find(f => f.uid === uid)!.name.split(": ")[0];
			return [{label: `${what}${type ? ` ${type}` : ""} with ${name}`, extra: {dice: what, type: type ?? t.hurts[0].type}, on20: false, on: b.on(c)}];
		}),
	};
}
