// Starting equipment, bought and given gear, coins and carrying weight.
import type {Ent} from "../loader/copy.ts";
import {num, type GearItem, type Option} from "../model.ts";
import type {Build, Owner} from "./build.ts";

const GEAR_GROUP: Record<string, [string, string]> = {toolArtisan: ["AT", "Artisan's Tools"], instrumentMusical: ["INS", "Musical Instrument"], setGaming: ["GS", "Gaming Set"]};

export class Bag {
	items: GearItem[] = [];
	coins = 0;
	b: Build;
	constructor (b: Build) { this.b = b; }

	add (uid: string, qty: number, from: string, id: string, extra: {name?: string; paid?: number} = {}): void {
		if (this.b.char.dropped?.includes(id)) return;
		const ent = this.b.db.need("item", uid);
		const contents = ent.packContents?.map((c: any) => {
			const i = this.b.db.need("item", typeof c === "string" ? c : c.item);
			return {name: i.name, qty: c.quantity ?? 1, uid: i._uid};
		});
		this.items.push({id, uid: ent._uid, ent, name: extra.name ?? ent.name, qty, from, paid: extra.paid, weight: (ent.weight ?? 0) * qty, contents});
	}
}

/** The packages "Choose A, B or C" offers. Contents come from the data; wrong quantities are corrected by a quoted rule. */
export function askPackage (b: Build, bag: Bag, o: Owner, list: any[], id: string): void {
	if (list.length !== 1) throw new Error(`${o.src.label}: starting gear with several steps needs a hand-written rule`);
	const packs = list[0];
	const options: Option[] = Object.entries<any[]>(packs).map(([key, items]) => ({id: key, label: `Package ${key}`, note: items.map(i => describe(b, i)).join(", ")}));
	const got = b.pick({id, kind: "gear", title: `${o.src.label}: starting gear`, ask: "Choose one package.", count: 1, options, owner: o, step: "gear"})[0];
	if (!got) return;
	for (const [i, e] of (packs[got] as any[]).entries()) {
		const gid = `${id}:${got}:${i}`;
		if (e.value) bag.coins += e.value;
		else if (e.item) bag.add(e.item, e.quantity ?? 1, o.src.label, gid, {name: e.displayName});
		else if (e.equipmentType) {
			const [type, noun] = GEAR_GROUP[e.equipmentType] ?? [];
			if (!type) throw new Error(`${o.src.label}: unknown gear "${e.equipmentType}"`);
			// "(same as above)" means the tool chosen for the proficiency
			const same = sameAsAbove(o.ent, noun);
			const chosen = same ? b.choices.find(c => c.id === `${o.id}:tool`)?.picked[0] : undefined;
			if (chosen) bag.add(b.toolUid(chosen), 1, o.src.label, gid);
			else if (!same) {
				const list = b.toolList(type).map(t => ({id: t._uid, label: t.name, kind: "item" as const, uid: t._uid}));
				const uid = b.pick({id: `${gid}:kind`, kind: "gear", title: `${o.src.label}: ${noun.toLowerCase()}`, ask: `Choose which ${noun.toLowerCase()} you own.`, count: 1, options: list, owner: o, step: "gear"})[0];
				if (uid) bag.add(uid, 1, o.src.label, gid);
			}
		} else throw new Error(`${o.src.label}: unknown gear ${JSON.stringify(e)}`);
	}
}

export function sameAsAbove (ent: Ent, noun: string): boolean {
	const s = JSON.stringify(ent.entries || "");
	return new RegExp(`\\{@item ${noun}\\|[^}]*\\} \\(same as above\\)`).test(s);
}

export function describe (b: Build, e: any): string {
	if (e.value) return coins(e.value);
	if (e.equipmentType) return GEAR_GROUP[e.equipmentType]?.[1] ?? e.equipmentType;
	const i = b.db.need("item", e.item);
	return `${(e.quantity ?? 1) > 1 ? `${e.quantity} ` : ""}${e.displayName ?? i.name}`;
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
	return num(b.score("str") * times, why, {label: "Carrying Capacity", kind: "variantrule", uid: "carrying capacity|xphb"});
}
