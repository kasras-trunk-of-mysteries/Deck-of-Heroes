// Gear the Dungeon Master changed: a longsword with a name, other dice or powers of its own. The book's item stays the base, so training, masteries and class features still know what it is.
import type {Ent} from "../loader/copy.ts";
import type {Character, GearItem, Made} from "../model.ts";

const codeOf = (p: any): string => String(p.uid ?? p).split("|")[0];
const plus = (v: unknown): number => Number(String(v ?? 0).replace("−", "-")) || 0;

/** "2d6", "d8" or a plain number. Undefined for anything that can't be rolled. */
export function diceOf (text: string): string | undefined {
	const m = /^(\d{0,2})\s*d\s*(\d{1,3})$/i.exec(text.trim());
	if (m) return Number(m[1] || 1) && Number(m[2]) ? `${Number(m[1] || 1)}d${Number(m[2])}` : undefined;
	return /^\d{1,3}$/.test(text.trim()) ? String(Number(text)) : undefined;
}

/** What the book says, in the same terms as the changes, so that both can stand side by side. */
export function bookOf (e: Ent): Required<Pick<Made, "hit" | "damage" | "props">> & Made {
	return {
		dice: e.dmg1, two: e.dmg2, type: e.dmgType, hit: plus(e.bonusWeapon ?? e.bonusWeaponAttack), damage: plus(e.bonusWeapon ?? e.bonusWeaponDamage), crit: e.critThreshold ?? 20,
		props: (e.property ?? []).map(codeOf), range: e.range, ac: Number(e.ac) || undefined, strength: Number(e.strength) || undefined, stealth: !!e.stealth, attune: !!e.reqAttune, weight: e.weight,
		gives: {ac: plus(e.bonusAc), saves: plus(e.bonusSavingThrow), checks: plus(e.bonusAbilityCheck), spellAttack: plus(e.bonusSpellAttack), spellDc: plus(e.bonusSpellSaveDc)},
	};
}

/** Whether anything is different from the book. */
export const changed = (m: Made | undefined): m is Made => !!m && Object.keys(m).some(k => k !== "one");

/** Leaves only what differs from the book, so that nothing is marked as the DM's that isn't. */
function trim (m: Made, base: Ent): Made {
	const book = bookOf(base), out: Record<string, any> = {};
	const same = (k: string, v: any): boolean => {
		const was = (book as Record<string, any>)[k];
		if (k === "dice" || k === "two") return diceOf(v) === diceOf(String(was ?? ""));
		if (k === "name") return v.trim() === base.name;
		if (k === "more") return !diceOf(v);
		if (k === "props") return [...v].sort().join() === [...was].sort().join();
		return v === (was ?? (typeof v === "number" ? 0 : undefined));
	};
	for (const [k, v] of Object.entries(m)) {
		if (k === "gives") {
			const g = Object.fromEntries(Object.entries(v as object).filter(([x, n]) => n !== ((book.gives as Record<string, number>)[x] ?? 0)));
			if (Object.keys(g).length) out.gives = g;
		} else if (k === "one" ? v : v != null && (typeof v !== "string" || v.trim()) && !same(k, v)) out[k] = v;
	}
	if (!out.more) delete out.moreType;
	return out;
}

/** The item as it is now. `key` tells it from the plain one, which the hero may carry as well. */
export function remake (base: Ent, m: Made, key: string): Ent {
	const e: Ent = {...base, _key: key, _made: m};
	if (m.name?.trim()) e._called = m.name.trim();
	const dice = diceOf(m.dice ?? ""), two = diceOf(m.two ?? ""), more = diceOf(m.more ?? "");
	if (dice) e.dmg1 = dice;
	if (two) e.dmg2 = two;
	if (m.type) e.dmgType = m.type;
	if (more) e._more = {dice: more, type: m.moreType};
	if (m.hit != null || m.damage != null) {
		const book = bookOf(base);
		delete e.bonusWeapon;
		e.bonusWeaponAttack = String(m.hit ?? book.hit);
		e.bonusWeaponDamage = String(m.damage ?? book.damage);
	}
	if (m.crit) e.critThreshold = m.crit < 20 ? m.crit : undefined;
	if (m.props) {
		const had = new Map((base.property ?? []).map((p: any) => [codeOf(p), p]));
		const book = String(base.type ?? "").split("|")[1] === "XPHB" ? "|XPHB" : "";
		e.property = m.props.map(p => had.get(p) ?? `${p}${book}`);
		// A weapon that became Versatile rolls the same dice in two hands until the DM names others
		if (m.props.includes("V")) e.dmg2 ??= e.dmg1;
	}
	if (m.range) e.range = m.range;
	if (m.ac != null) e.ac = m.ac;
	if (m.strength != null) e.strength = m.strength ? String(m.strength) : undefined;
	if (m.stealth != null) e.stealth = m.stealth;
	if (m.weight != null) e.weight = m.weight;
	if (m.attune != null) { e.reqAttune = m.attune ? base.reqAttune || true : undefined; if (!m.attune) delete e.reqAttuneTags; }
	const g = m.gives ?? {};
	if (g.ac != null) e.bonusAc = String(g.ac);
	if (g.saves != null) e.bonusSavingThrow = String(g.saves);
	if (g.checks != null) e.bonusAbilityCheck = String(g.checks);
	if (g.spellAttack != null) e.bonusSpellAttack = String(g.spellAttack);
	if (g.spellDc != null) e.bonusSpellSaveDc = String(g.spellDc);
	if (g.speed) e.modifySpeed = {...base.modifySpeed, bonus: {...base.modifySpeed?.bonus, "*": g.speed}};
	// The DM's words are typed by hand, so nothing in them may look like the book's own markup
	const said = (m.text ?? "").replace(/[{}]/g, "").split(/\n+/).map(x => x.trim()).filter(Boolean);
	if (said.length) { e._said = said; e.entries = [...said, ...(base.entries ?? [])]; }
	return e;
}

/** Moves what was noted about an item to its new key: worn, attuned, its own choices, and the numbers changed before. */
function rekey (c: Character, from: string, to: string): void {
	const num = c.dm?.num;
	for (const k of ["hit", "damage"]) if (num?.[`${k}:${from}`] != null) { num[`${k}:${to}`] = num[`${k}:${from}`]; delete num[`${k}:${from}`]; }
	if (c.worn?.armor === from) c.worn.armor = to;
	if (c.worn?.shield === from) c.worn.shield = to;
	for (const k of Object.keys(c.picks)) if (k.startsWith(`item:${from}:`)) { c.picks[`item:${to}${k.slice(5 + from.length)}`] = c.picks[k]; delete c.picks[k]; }
	if (c.attuned?.includes(from)) c.attuned = c.attuned.map(u => (u === from ? to : u));
}

/** The gear entry behind an id such as "own:3", or "own:3*" for the changed one of several. */
export const ownAt = (c: Character, id: string) => (id.startsWith("own:") ? c.gear[parseInt(id.slice(4), 10)] : undefined);

/** Writes down what the Dungeon Master changed about one piece of gear. Without any difference it is the book's item again. */
export function setMade (c: Character, all: GearItem[], g: GearItem, to: Made, base: Ent): void {
	const m = trim(to, base);
	const own = ownAt(c, g.id);
	const alone = !all.some(x => x.id !== g.id && x.uid === g.uid && !x.made) && !(m.one && g.qty > 1);
	if (!changed(m)) {
		if (c.made) { delete c.made[g.tag]; if (!Object.keys(c.made).length) delete c.made; }
		if (own) delete own.tag;
		if (g.made && alone) rekey(c, g.key, g.uid);
		return;
	}
	let tag = g.tag;
	if (own && !own.tag) {
		// The place in the list moves when something before it is dropped, so a changed item gets a name of its own
		const used = new Set(c.gear.map(x => x.tag));
		let n = 1;
		while (used.has(`own${n}`)) n++;
		tag = own.tag = `own${n}`;
	}
	c.made = {...c.made, [tag]: m};
	if (!g.made && alone) rekey(c, g.uid, `${g.uid}#${tag}`);
}

/** An item that is gone takes its changes with it. */
export function forgetMade (c: Character, own: Character["gear"][number]): void { if (own.tag && c.made) { delete c.made[own.tag]; if (!Object.keys(c.made).length) delete c.made; } delete own.tag; }

/** Drops one of an item, or hands back what was bought. A changed item takes its changes with it. */
export function dropGear (c: Character, g: GearItem): void {
	const own = ownAt(c, g.id);
	if (!own) { c.dropped = [...(c.dropped ?? []), g.id]; return; }
	const forget = () => forgetMade(c, own);
	if (own.qty > 1) {
		if (g.id.endsWith("*")) forget();
		if (own.paid != null) own.paid -= own.paid / own.qty;
		own.qty--;
	} else { forget(); c.gear.splice(c.gear.indexOf(own), 1); }
}
