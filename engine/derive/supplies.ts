// Things that get used up: potions, scrolls, poisons, arrows, rations. They have a deck of their own, and a game takes them out of the pack one at a time.
import type {Ent} from "../loader/copy.ts";
import type {Db} from "../loader/load.ts";
import type {Character, GearItem, Sheet} from "../model.ts";
import {plain, said} from "../text.ts";
import {ownAt, forgetMade} from "./made.ts";
import {matches} from "./spellfilter.ts";

export type Shelf = "potion" | "scroll" | "oil" | "poison" | "ammo" | "food" | "other";
export const SHELVES: [Shelf, string][] = [["potion", "Potions"], ["scroll", "Scrolls"], ["oil", "Oils, salves and dusts"], ["poison", "Poisons"], ["ammo", "Ammunition"], ["food", "Food and drink"], ["other", "Other things used up"]];

const kindOf = (i: Ent): string => String(i.type ?? "").split("|")[0];
/** Where in the deck an item lies, or undefined for something that lasts. The data marks most of what is used up, and has kinds of their own for the rest. */
export function shelfOf (i: Ent): Shelf | undefined {
	const k = kindOf(i), once = i.miscTags?.includes("CNS");
	if (k === "A" || k === "AF") return "ammo";
	if (i.poison) return "poison";
	if (!once && !["P", "FD", "EXP"].includes(k) && !(i._mine && k === "SC")) return undefined;
	// A ring stays a ring when its wishes are spent
	if (k === "RG") return undefined;
	if (/\boil\b|ointment|salve|balm|^dust of|solvent|glue|reincarnation dust/i.test(i.name) && k !== "FD") return "oil";
	if (k === "P" || /^antitoxin/i.test(i.name)) return "potion";
	if (k === "SC") return "scroll";
	if (k === "FD" || /^rations|berries|\bfruit\b/i.test(i.name)) return "food";
	return "other";
}

/** A scroll with a spell on it. The book has one entry per level, and the spell is written down with the scroll. */
export const withSpell = (scroll: Ent, spell: Ent): Ent => ({...scroll, _key: `${scroll._uid}#${spell._uid}`, _spell: spell._uid, name: `Scroll of ${spell.name}`});
/** The entry behind such a key, whether or not the hero carries one. */
export function itemAt (db: Db, key: string): Ent | undefined {
	const [uid, spell] = key.split("#"), e = db.get("item", uid), s = spell ? db.get("spell", spell) : undefined;
	return e && s ? withSpell(e, s) : e;
}

export interface Supply { key: string; uid: string; spell?: Ent; ent: Ent; shelf: Shelf }
/** The whole deck: everything used up that this hero may own, and one scroll for every spell. */
export function suppliesOf (db: Db, char: Pick<Character, "edition">, open: (e: Ent) => boolean): Supply[] {
	const src = char.edition === "2024" ? "XDMG" : "DMG";
	const scrolls = new Map(db.all("item").filter(i => i.source === src && i.spellScrollLevel != null && /^Spell Scroll/.test(i.name)).map(i => [i.spellScrollLevel as number, i]));
	const plainOnes = db.all("item").filter(i => !i._isGroup && !i._isVariant && open(i) && !/^Spell Scroll/i.test(i.name)).flatMap((i): Supply[] => { const shelf = shelfOf(i); return shelf ? [{key: i._uid, uid: i._uid, ent: i, shelf}] : []; });
	const written = db.all("spell").filter(open).flatMap((s): Supply[] => { const i = scrolls.get(s.level), ent = i && withSpell(i, s); return ent ? [{key: ent._key, uid: i._uid, spell: s, ent, shelf: "scroll"}] : []; });
	return [...plainOnes, ...written];
}

/** What a scroll does in this hero's hands, by the scroll's own words. */
export interface Reading { dc?: number; hit?: number; /** "If the spell is on your class's spell list, you can read the scroll" */ mine: boolean; /** The spell is of a higher level than the hero can cast, so a check decides. */ check?: number }
export function readingOf (sheet: Pick<Sheet, "casters" | "slotNums">, char: Pick<Character, "edition">, scroll: Ent, spell: Ent): Reading {
	const words = plain(JSON.stringify(scroll.entries ?? ""));
	const n = (r: RegExp): number | undefined => { const m = r.exec(words); return m ? Number(m[1]) : undefined; };
	const mine = sheet.casters.some(c => c.lists.some(f => matches(spell, {classes: f.classes, subclasses: f.subclasses, own: f.own}, char.edition)));
	const top = Math.max(0, ...sheet.slotNums.filter(s => s.num.value > 0).map(s => s.level));
	return {dc: n(/save DC (?:of|is) (\d+)/), hit: n(/attack bonus (?:of|is) \+?(\d+)/), mine, check: mine && spell.level > top ? n(/(?:The DC is|make a DC) (\d+)/) : undefined};
}

/** What one of these does to the hero's own Hit Points, where its words say so without a condition. */
export interface Dose { heal?: string; temp?: string }
export function doseOf (i: Ent): Dose {
	const out: Dose = {};
	for (const s of said(i.entries ?? [])) {
		const t = plain(s.full);
		if (!/\b(?:drinks?|drinking|ingests|receives)\b/i.test(t) || /at the start of each|on an even roll|maximum/i.test(t)) continue;
		const heal = /\bregains? (\d*d?\d+(?: ?[+] ?\d+)?) hit points/i.exec(t), temp = /\bgains? (\d*d?\d+(?: ?[+] ?\d+)?) temporary hit points/i.exec(t);
		if (heal) out.heal ??= heal[1];
		if (temp) out.temp ??= temp[1];
	}
	return out;
}
/** One jar, bag or necklace with several uses in it: the sentence that says how many. */
export function severalIn (i: Ent): string | undefined {
	if (["P", "A", "AF", "FD"].includes(kindOf(i))) return undefined;
	return said(i.entries ?? []).map(s => plain(s.full)).find(t => !/for each dose|found together|\bcosts?\b/i.test(t)
		&& /\b(?:contains? \d|has \d|the robe has|comes in a|in 1d4 pots|ten times)/i.test(t) && /\b(?:doses|charges|beads|cards|patches|beans|pots|ounces|pages|pinches|times)\b/i.test(t));
}

/** Twenty arrows in one bundle: what a single one is called, and how many there are. */
export function bundleOf (db: Db, i: Ent): {uid: string; n: number} | undefined {
	const c = i.packContents?.length === 1 ? i.packContents[0] : undefined;
	return shelfOf(i) === "ammo" && c?.item && db.get("item", c.item) ? {uid: String(c.item).toLowerCase(), n: c.quantity ?? 1} : undefined;
}

/** A plain thing that was given, not bought, changed or written on a scroll. */
export const given = (g: Character["gear"][number]): boolean => g.paid == null && !g.tag && !g.spell;
/** Puts something in the pack, on top of others of its kind. What was paid for stays apart, since it can be handed back. */
export function putIn (c: Character, uid: string, o: {qty?: number; paid?: number; spell?: string} = {}): void {
	const had = c.gear.find(g => g.uid === uid && g.spell === o.spell && !g.tag && (g.paid == null) === (o.paid == null)), n = o.qty ?? 1;
	if (!had) { c.gear.push({uid, qty: n, ...(o.paid == null ? {} : {paid: o.paid}), ...(o.spell ? {spell: o.spell} : {})}); return; }
	had.qty += n;
	if (o.paid != null) had.paid = (had.paid ?? 0) + o.paid;
}
/** Takes some of an item out of the pack for good. Unlike handing it back, the money for it is spent. */
export function useUp (c: Character, db: Db, g: GearItem, n = 1): void {
	const own = ownAt(c, g.id);
	if (!own) { c.used = {...c.used, [g.id]: (c.used?.[g.id] ?? 0) + n}; return; }
	const spend = (cp: number) => { if (cp) c.purse = (c.purse ?? 0) - cp; };
	const b = g.ent && !g.made ? bundleOf(db, g.ent) : undefined;
	if (b) { spend(own.paid ?? 0); delete own.paid; own.uid = b.uid; own.qty *= b.n; }
	const by = Math.min(n, own.qty);
	if (own.paid != null) { const share = own.paid * by / own.qty; own.paid -= share; spend(share); }
	own.qty -= by;
	if (g.id.endsWith("*")) forgetMade(c, own);
	if (own.qty <= 0) { forgetMade(c, own); c.gear.splice(c.gear.indexOf(own), 1); }
}
