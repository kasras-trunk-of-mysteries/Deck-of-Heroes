// Starting equipment, bought and given gear, coins and carrying weight.
import type {Ent} from "../loader/copy.ts";
import {cap, num, type GearItem, type Option} from "../model.ts";
import type {Build, Owner} from "./build.ts";
import {plain} from "../text.ts";
import {changed, remake} from "./made.ts";
import {bundleOf, withSpell} from "./supplies.ts";

/** Kinds of gear a package leaves open: a tool type, or a filter for weapons. */
const GEAR_GROUP: Record<string, [string, string, string?]> = {
	toolArtisan: ["AT", "Artisan's Tools"], instrumentMusical: ["INS", "Musical Instrument"], setGaming: ["GS", "Gaming Set"],
	focusSpellcastingArcane: ["SCF:arcane", "Arcane Focus"], focusSpellcastingHoly: ["SCF:holy", "Holy Symbol"], focusSpellcastingDruidic: ["SCF:druid", "Druidic Focus"],
	weaponSimple: ["", "Simple Weapon", "type=simple weapon"], weaponSimpleMelee: ["", "Simple Melee Weapon", "type=simple weapon;melee weapon"],
	weaponMartial: ["", "Martial Weapon", "type=martial weapon"], weaponMartialMelee: ["", "Martial Melee Weapon", "type=martial weapon;melee weapon"],
};

export class Bag {
	items: GearItem[] = [];
	coins = 0;
	b: Build;
	constructor (b: Build) { this.b = b; }

	add (uid: string, qty: number, from: string, id: string, extra: {name?: string; paid?: number; tag?: string; spell?: string} = {}): void {
		const used = this.b.char.used, book = this.b.db.need("item", uid), pack = used?.[id] ? bundleOf(this.b.db, book) : undefined;
		// Once an arrow is shot, a bundle of twenty is nineteen arrows
		if (pack) { uid = pack.uid; qty *= pack.n; }
		const spell = extra.spell ? this.b.db.get("spell", extra.spell) : undefined, base = pack ? this.b.db.need("item", uid) : book, ent = spell ? withSpell(base, spell) : base;
		const contents = ent.packContents?.map((c: any) => {
			const uid = typeof c === "string" ? c : c.item;
			// Two sets of bullets name a single bullet the data doesn't list
			const i = uid ? this.b.db.get("item", uid) : undefined;
			return {name: i?.name ?? c.special ?? cap(String(uid).split("|")[0]), qty: c.quantity ?? 1, uid: i?._uid ?? ""};
		});
		// "Any simple weapon" and the like may name the same thing twice
		const tag = extra.tag ?? id, said = this.b.char.made?.[tag], made = changed(said) ? said : undefined;
		const put = (id: string, n: number, m?: typeof made) => {
			n -= used?.[id] ?? 0;
			if (this.b.char.dropped?.includes(id) || n <= 0) return;
			const key = m ? `${ent._uid}#${tag}` : ent._key ?? ent._uid, e = m ? remake(ent, m, key) : ent;
			this.items.push({id, uid: ent._uid, key, tag, made: m, ent: e, name: e._called ?? extra.name ?? ent.name, qty: n, from, paid: extra.paid == null ? undefined : extra.paid * n / qty, weight: (e.weight ?? 0) * n, contents});
		};
		// "My DM blessed one of these eight javelins"
		if (made?.one && qty > 1) { put(id, qty - 1); put(`${id}*`, 1, made); } else put(id, qty, made);
	}
	/** Something with no entry of its own, such as a letter from a dead colleague. */
	addPlain (name: string, qty: number, from: string, id: string): void {
		if (this.b.char.dropped?.includes(id)) return;
		this.items.push({id, uid: "", key: id, tag: id, ent: null, name: name[0].toUpperCase() + name.slice(1), qty, from, weight: 0});
	}
}

/** Starting gear is either one choice between packages (2024) or a list of steps, each with its own (a) or (b) (2014). */
export function askPackage (b: Build, bag: Bag, o: Owner, steps: any[], id: string, gold?: string): void {
	const one = steps.length === 1 && !steps[0]._;
	if (gold) {
		const m = /(\d+)d(\d+)(?: × (\d+))?/.exec(gold)!;
		const [n, faces, times] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 1)];
		// Rolled once for this hero, so the same roll comes back every time the sheet is worked out
		const rolls = seeded(`${b.char.id}:${o.id}`, n, faces);
		const total = rolls.reduce((x, y) => x + y, 0) * times;
		const got = b.pick({
			id: `${id}:way`, kind: "gear", title: `${o.src.label}: starting gear`, ask: "Take the gear your class suggests, or roll for gold and buy your own.", count: 1, owner: o, step: "gear",
			options: [{id: "gear", label: "The usual gear", lines: ["Chosen step by step on the next cards"]}, {id: "gold", label: "Gold instead", lines: [`${m[0]} GP`, `The dice show ${rolls.join(", ")}`, coins(total * 100)]}],
		})[0];
		if (got === "gold") bag.coins += total * 100;
		if (got !== "gear") return;
	}
	for (const [i, packs] of steps.entries()) {
		const sid = one ? id : `${id}:${i}`;
		for (const [n, e] of (packs._ ?? []).entries()) give(b, bag, o, e, `${sid}:_:${n}`);
		const keys = Object.keys(packs).filter(k => k !== "_");
		if (!keys.length) continue;
		// The older books offer "(a) chain mail or (b) leather armor, longbow, and 20 arrows": the first thing names the card
		const options: Option[] = keys.map(key => { const lines = packs[key].map((e: any) => describe(b, e)); return one ? {id: key, label: `Package ${key.toUpperCase()}`, lines} : {id: key, label: cap(lines[0]), lines: lines.slice(1).map(cap)}; });
		const got = b.pick({id: sid, kind: "gear", title: `${o.src.label}: starting gear`, ask: one ? "Choose one package." : "Choose one.", count: 1, options, owner: o, step: "gear"})[0];
		if (got) for (const [n, e] of (packs[got] as any[]).entries()) give(b, bag, o, e, `${sid}:${got}:${n}`);
	}
}

/** The same dice every time for the same hero. */
function seeded (seed: string, n: number, faces: number): number[] {
	let x = 2166136261;
	for (const ch of seed) x = Math.imul(x ^ ch.charCodeAt(0), 16777619) >>> 0;
	return Array.from({length: n}, () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return 1 + x % faces; });
}

/** Puts one line of a package into the bag, asking which one where the book leaves it open. */
function give (b: Build, bag: Bag, o: Owner, raw: any, gid: string): void {
	const e = typeof raw === "string" ? {item: raw} : raw;
	const qty = e.quantity ?? 1;
	if (e.containsValue) bag.coins += e.containsValue;
	if (e.value) bag.coins += e.value;
	else if (e.item) bag.add(e.item, qty, o.src.label, gid, {name: e.displayName && plain(e.displayName)});
	else if (e.equipmentTypes) {
		// "Artisan's Tools or Musical Instrument chosen for the tool proficiency above"
		const chosen = b.choices.find(c => c.id === `${o.id}:tool`)?.picked[0];
		if (chosen) bag.add(b.toolUid(chosen), qty, o.src.label, gid);
	} else if (e.special) bag.addPlain(plain(e.special), qty, o.src.label, gid);
	else if (e.equipmentType) {
		const group = GEAR_GROUP[e.equipmentType];
		if (!group) return b.byHand(o, `Gear: ${e.equipmentType}`);
		const noun = group[1];
		// "(same as above)" means the tool chosen for the proficiency
		const same = sameAsAbove(o.ent, noun);
		const chosen = same ? b.choices.find(c => c.id === `${o.id}:tool`)?.picked[0] : undefined;
		if (chosen) return bag.add(b.toolUid(chosen), 1, o.src.label, gid);
		if (same) return;
		const list = (group[0] ? b.toolList(group[0]) : b.weaponsBy(group[2]!)).map(t => ({id: t._uid, label: t.name, kind: "item" as const, uid: t._uid}));
		// Two martial weapons may be two of the same, so each is its own choice
		for (let i = 0; i < qty; i++) {
			const uid = b.pick({id: `${gid}:${i || ""}kind`, kind: "gear", title: `${o.src.label}: ${noun.toLowerCase()}`, ask: `Choose which ${noun.toLowerCase()} you own${qty > 1 ? ` (${i + 1} of ${qty})` : ""}.`, count: 1, options: list, owner: o, step: "gear"})[0];
			if (uid) bag.add(uid, 1, o.src.label, i ? `${gid}:${i}` : gid);
		}
	} else b.byHand(o, `Gear: ${JSON.stringify(e)}`);
}

export function sameAsAbove (ent: Ent, noun: string): boolean {
	const s = JSON.stringify(ent.entries || "");
	return new RegExp(`\\{@item ${noun}\\|[^}]*\\} \\(same as above\\)`).test(s);
}

export function describe (b: Build, raw: any): string {
	const e = typeof raw === "string" ? {item: raw} : raw;
	const many = (e.quantity ?? 1) > 1 ? `${e.quantity} × ` : "";
	if (e.value) return coins(e.value);
	if (e.equipmentType) return `${many}${GEAR_GROUP[e.equipmentType]?.[1] ?? e.equipmentType}`;
	if (e.equipmentTypes) return `${many}The tool you are proficient with`;
	if (e.special) return `${many}${plain(e.special)}`;
	return `${many}${e.displayName ? plain(e.displayName) : b.db.need("item", e.item).name}${e.containsValue ? ` with ${coins(e.containsValue)}` : ""}`;
}

/** Copper pieces written the way players say it. */
export function coins (cp: number): string {
	const neg = cp < 0;
	let n = Math.round(Math.abs(cp));
	const out: string[] = [];
	for (const [size, name] of [[100, "GP"], [10, "SP"], [1, "CP"]] as const) {
		const k = Math.floor(n / size);
		if (k) out.push(`${k.toLocaleString("en-US")} ${name}`);
		n -= k * size;
	}
	return (neg ? "−" : "") + (out.join(", ") || "0 GP");
}

/** What an item costs this character, after any discount. */
export function price (b: {priceCut: Build["priceCut"]}, i: Ent): number | null {
	if (i.value == null) return null;
	const magic = i.rarity && i.rarity !== "none" && i.rarity !== "unknown";
	return b.priceCut && !magic ? i.value * (100 - b.priceCut.percent) / 100 : i.value;
}

export function carrying (b: Build, size: string): ReturnType<typeof num> {
	const step = ["T", "S", "M", "L", "H", "G"];
	const at = Math.min(step.length - 1, Math.max(0, step.indexOf(size)) + b.carrySize);
	// Table: Tiny ×7.5, Small/Medium ×15, Large ×30, Huge ×60, Gargantuan ×120
	const times = [7.5, 15, 15, 30, 60, 120][at];
	const why = `Strength ${b.score("str")} × ${times}${b.carrySize ? " (counts as one size larger)" : ""}`;
	return num(b.score("str") * times * b.carryTimes, b.carryTimes > 1 ? `${why}, doubled` : why, {label: "Carrying Capacity", kind: "variantrule", uid: "carrying capacity|xphb"});
}
