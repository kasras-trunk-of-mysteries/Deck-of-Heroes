// Casting without a spell slot: which spells a feature allows it for, how often, and what it costs instead.
// The data's fields know most of it. Where the text says something else, the text wins.
import type {GrantedSpell, Num} from "../model.ts";
import {sentences, textBits, type TextBit} from "../text.ts";
import type {Build, Owner} from "./build.ts";

const CAST = /\bcast(?:s|ing)?\b/i;
const NO_SLOT = /without (?:expending|using|consuming|a|any)\b[^.]*\bslots?\b|\b(?:no|requiring no) spell slot|rather than expending a spell slot/i;
/** The limit may stand right beside the casting: "a number of times equal to", "once", "twice". */
const COUNTED = /\bnumber of times equal to\b|\bcast (?:it|the spell|[^.]{3,60}?) (?:once|twice|three times)\b/i;
const LIMITED = /\b(?:can't|must finish|have to finish|regain)\b[^.]*\b(?:rest|dawn|dusk)\b|\bonce per day\b/i;
const WITH_SLOTS = /\balso (?:cast|use)\b[^.]*\bspell slots?\b|\bcast\b[^.]*\b(?:using|with) (?:any )?spell slots you have\b|\bif you have spell slots\b[^.]*\bcast\b/i;
const FREELY = /\bat will\b|\bunlimited number of times\b/i;
const BACK = /\b(short or long rest|short rest|long rest)\b|next (dawn|dusk)/i;

/** Every spell the text links to, by the name it is called there. */
export const namedIn = (entries: any): Map<string, string> => new Map([...JSON.stringify(entries).matchAll(/\{@spell ([^|}]+)(?:\|([^|}]*))?/g)].map(m => [m[1].toLowerCase().replace(/#\w$/, ""), `${m[1].replace(/#\w$/, "")}|${m[2] || "PHB"}`.toLowerCase()]));
const has = (s: string, name: string): boolean => new RegExp(`(?<![\\w'])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`, "i").test(s);
/** The spells a sentence speaks of. "Cast it" and "the spell" mean the one named last before it. */
function meantBy (all: string[], i: number, names: string[]): string[] {
	for (let j = i; j >= 0; j--) { const got = names.filter(n => has(all[j], n)); if (got.length) return got.filter(n => !got.some(o => o !== n && o.includes(n))); }
	return [];
}

/** "You have Guidance and Guiding Bolt prepared, and you can cast Guiding Bolt without a slot": only what comes after the word counts. */
const after = (s: string, names: string[]): string[] | undefined => { const got = meantBy([s.slice(s.search(CAST))], 0, names); return got.length ? got : undefined; };

/** The class or subclass a spell comes from, whether its own list gives it or one of its features does. */
export function rootOf (from: {kind?: string; uid?: string}): string | undefined {
	const p = (from.uid ?? "").split("|");
	return from.kind === "class" ? `${p[0]}|${p[1]}` : from.kind === "classFeature" ? `${p[1]}|${p[2]}` : from.kind === "subclass" ? `${p[1]}|${p[0]}|${p[3]}` : from.kind === "subclassFeature" ? `${p[1]}|${p[3]}|${p[4]}` : undefined;
}

/** The spells whose casting this limit is about. `alone`: the limit belongs to the casting and to nothing else. */
export function castsOf (bits: TextBit[], i: number, names: string[]): {spells: string[]; alone: boolean} {
	const found = (list: TextBit[], strict: boolean): string[] => list.flatMap(x => { const all = sentences(x.text); return all.flatMap((s, j) => (CAST.test(s) && (NO_SLOT.test(s) || !strict && COUNTED.test(s)) ? after(s, names) ?? meantBy(all, j, names) : [])); });
	const at = bits[i].head, here = bits.filter(x => !x.table && x.head.join("\n") === at.join("\n"));
	const under = bits.filter(x => !x.table && x.head.length > at.length && at.every((h, j) => x.head[j] === h) && !LIMITED.test(x.text));
	const own = [...new Set(found([{head: at, text: here.map(x => x.text).join(" ")}], false))], more = [...new Set(found(under, true))];
	return {spells: [...new Set([...own, ...more])], alone: !more.length && !under.some(x => x.head.length)};
}

/** Whether a spell comes from this feature, or from the class or subclass the feature belongs to. */
export function sameRoot (o: Owner, s: GrantedSpell): boolean {
	const e = o.ent, uid = s.from.uid;
	if (uid === o.src.uid || uid === e._uid || !!o.cls && uid === o.cls) return true;
	// A subclass of 2014 in a class of 2024 still brings the features written for 2014, so the class's own book doesn't matter
	const [short, cls, from, book] = uid?.split("|") ?? [];
	// Warcraft's subclasses borrow features of the Player's Handbook, and a class has only one subclass
	if (s.from.kind === "subclass" && e.subclassShortName && `${cls}|${from}` === o.cls) return true;
	return !!e.subclassShortName && short === e.subclassShortName.toLowerCase() && cls === e.className.toLowerCase() && book === e.subclassSource.toLowerCase();
}
const mine = (b: Build, o: Owner, name: string): GrantedSpell[] => b.spells.filter(s => s.how !== "book" && s.how !== "cantrip" && s.ent.name.toLowerCase() === name && sameRoot(o, s));
/** The hero's copy of a spell from this feature. If only the text names it, it is added: the hero can cast it this way and no other. */
function copy (b: Build, o: Owner, name: string, uid: string): GrantedSpell[] {
	const got = mine(b, o, name);
	// A species names the spells of all its lineages. Its own fields know which of them the hero has
	if (got.length || o.ent._kind === "species") return got;
	const id = b.spellUid(uid);
	if (!b.db.get("spell", id)) return [];
	b.addSpell({uid: id, how: "innate", ability: o.ability ?? b.castingAbility(o), from: o.src});
	return b.spells.filter(s => s.uid === id && s.from.uid === o.src.uid && s.from.label === o.src.label);
}

/** Uses that pay for casting these spells. A count the data gave the same spells is the same limit, not a second one. */
export function payWith (b: Build, o: Owner, spells: GrantedSpell[], pool: string, label: string, more: {n?: number; phase?: string} = {}): void {
	for (const s of spells) {
		if (s.pay?.some(p => p.pool === pool)) continue;
		(s.pay ??= []).push({pool, n: more.n ?? 1, label, ...(more.phase && {phase: more.phase})});
		if (sameRoot(o, s)) delete s.free;
	}
}

/** Gives a limit read from the text to the spells it is about. Returns true if the one spell carries it, so the feature needs no uses beside it. */
export function limitCasting (b: Build, o: Owner, u: {name: string; max: Num; back: string; spells: string[]; alone: boolean}, pool: string, names: Map<string, string>): boolean {
	const list = u.spells.filter(n => (b.db.get("spell", b.spellUid(names.get(n)!))?.level ?? 0) > 0).flatMap(n => copy(b, o, n, names.get(n)!));
	if (!list.length) return false;
	if (u.alone && new Set(list.map(s => s.uid)).size === 1) {
		for (const s of list) { s.free = {...s.free, max: u.max, back: u.back}; delete s.use; }
		return true;
	}
	payWith(b, o, list, pool, `With ${u.name}`);
	return false;
}

/** What the data leaves open or gets wrong about a feature's spells, settled by the feature's own sentences. */
export function settleFree (b: Build, o: Owner, entries: any[]): void {
	// A spell that only stands in a table isn't what "cast it" means
	const names = namedIn(JSON.parse(JSON.stringify(entries, (_k, v) => (v?.type === "table" ? null : v)))), list = b.spells.filter(s => s.how !== "cantrip" && s.how !== "book" && s.ent.level > 0 && sameRoot(o, s) && (names.has(s.ent.name.toLowerCase()) || s.from.uid === o.src.uid && s.from.label === o.src.label));
	if (!list.length) return;
	const keys = [...names.keys()], said = textBits(entries).filter(x => !x.table).flatMap(x => { const all = sentences(x.text); return all.map((s, i) => ({s, of: meantBy(all, i, keys), own: keys.filter(n => has(s, n))})); });
	/** "Once you cast either of these spells with this trait..." is about all of them. */
	const every = /\b(?:either|any|each|both)\b[^.]*\bspells?\b|\beach once\b|\bthese spells\b/i;
	for (const x of list) {
		const name = x.ent.name.toLowerCase(), named = names.has(name);
		// A spell the player picked has no name in the text. There "cast it" without any name before it means that one
		const about = said.filter(y => (named ? y.of.includes(name) : !y.of.length && CAST.test(y.s)) || every.test(y.s));
		const limits = about.filter(y => LIMITED.test(y.s) && /\bcast\b|\bdo so\b|\bspell\b/i.test(y.s));
		const limit = limits.find(y => y.own.includes(name)) ?? limits[0];
		// "You can cast it without expending a spell slot", and nothing that ends it
		const open = about.find(y => (named ? y.of.includes(name) : !y.of.length) && CAST.test(y.s) && (FREELY.test(y.s) || NO_SLOT.test(y.s) && !COUNTED.test(y.s)));
		if (x.free) {
			// A rest named beside the spell is the one that counts. Charms that are gone after use have none
			const back = limit && x.free.back !== "never" ? BACK.exec(limit.s) : null;
			if (back) x.free.back = back[2] ? `At ${back[2].toLowerCase()}` : back[1].toLowerCase() === "short or long rest" ? "Short or Long Rest" : back[1].toLowerCase() === "short rest" ? "Short Rest" : "Long Rest";
		} else if (!x.use && !x.pay && !x.cost && (x.how === "innate" || x.how === "ritual")) {
			if (open && (FREELY.test(open.s) || !limit)) {
				const only = /^While ([^,]+), you can cast/i.exec(open.s)?.[1];
				x.use = only ? `At will, while ${only}` : "At will";
			} else if (limit && x.how === "innate") {
				const back = BACK.exec(limit.s)!;
				x.free = {max: {value: 1, parts: [{label: "Uses", value: 1, src: o.src}]}, back: back[2] ? `At ${back[2].toLowerCase()}` : /or/i.test(back[1]) ? "Short or Long Rest" : /short/i.test(back[1]) ? "Short Rest" : "Long Rest"};
			}
		}
		if (x.how === "innate" && said.some(y => WITH_SLOTS.test(y.s) && (!y.own.length || y.own.includes(name)))) x.slots = true;
		if (x.how === "innate" && !x.free && !x.use && !x.pay && !x.cost && said.some(y => y.own.includes(name) && /\balways have\b[^.]*\bprepared\b/i.test(y.s))) x.how = "always";
	}
}

/** One count given to two entries of the same spell, as when a class borrows another's feature: one entry is enough. */
export function mergeSame (b: Build): void {
	b.spells = b.spells.filter((s, i) => !s.free || !b.spells.slice(0, i).some(x => x.uid === s.uid && x.free === s.free));
}

/** Spells that cost Ki, Rage, charges and the like are paid from the hero's own pool of them. */
export function settleCosts (b: Build): void {
	for (const s of b.spells) {
		if (!s.cost) continue;
		const {n, name} = s.cost, pool = b.resources.find(r => r.name.toLowerCase().startsWith(name.toLowerCase()) && !/^wild/i.test(r.name));
		const called = pool ? (n === 1 ? pool.name.replace(/ (Point|Fragment)s$/, " $1") : pool.name) : /^(?:ki|focus|sorcery)$/i.test(name) ? `${name} Points` : name;
		if (pool) { if (!s.pay?.some(p => p.pool === pool.id)) (s.pay ??= []).push({pool: pool.id, n, label: `For ${n} ${called}`}); }
		else s.use = `Costs ${n} ${called}`;
		delete s.cost;
	}
}

const NTH = "(?:level (\\d)|(\\d)(?:st|nd|rd|th)[- ]level)";
/** The level a text casts this spell at. Only words that stand right beside its name count: "(3rd-level version)", "as a 2nd-level spell". */
export function levelNamed (text: string, name: string, heroLevel: number): number | undefined {
	const n = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	for (const s of sentences(text)) {
		// "When you reach level 11, the spell you cast with this feat is cast as though using a level 2 spell slot"
		if (!has(s, name)) continue;
		const m = new RegExp(`\\b${n}\\b(?: (?:spell|cantrip))? \\(${NTH} version`, "i").exec(s) ?? new RegExp(`\\b${NTH} version of (?:the )?${n}\\b`, "i").exec(s) ?? new RegExp(`\\bcast (?:the )?${n}\\b[^.;]*? (?:as an? ${NTH} spell|at level (\\d))\\b`, "i").exec(s);
		const got = m?.slice(1).find(Boolean);
		if (got) return Number(got);
	}
	const grown = [...text.matchAll(/When you reach level (\d+), the spell(?: you cast with this feat)? is cast as though using a level (\d) spell slot/g)].filter(m => Number(m[1]) <= heroLevel).at(-1);
	return grown && Number(grown[2]);
}
/** Spells that a feature or an item casts at a level or with an attack bonus of its own. */
export function settleLevels (b: Build): void {
	for (const s of b.spells) {
		if (s.how === "book" || !s.from.kind || !s.from.uid) continue;
		const e = b.db.get(s.from.kind, s.from.uid);
		if (!e?.entries || s.from.kind === "class" || s.from.kind === "subclass") continue;
		const text = textBits(e.entries).map(x => x.text).join(" "), at = s.ent.level ? levelNamed(text, s.ent.name, b.level) : undefined, hit = s.dc != null ? /\battack bonus (?:of )?\+(\d+)/i.exec(text) ?? /\+(\d+) (?:to hit|attack bonus)/i.exec(text) : null;
		if (at && at >= s.ent.level) s.at = at;
		if (hit) s.hit = Number(hit[1]);
	}
}
