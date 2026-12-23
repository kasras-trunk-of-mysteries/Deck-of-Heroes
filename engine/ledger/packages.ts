// Compares the starting gear printed in the book with the gear the app hands out, item by item.
import type {Ent} from "../loader/copy.ts";
import type {Db} from "../loader/load.ts";
import type {Rule} from "../derive/build.ts";

type Pack = Map<string, number>;
const add = (p: Pack, name: string, n: number) => p.set(name, (p.get(name) ?? 0) + n);
/** "Arrows (20)" is twenty of "arrow". */
const single = (name: string): [string, number] => { const m = /^(\w+)s \((\d+)\)$/.exec(name); return m ? [m[1].toLowerCase(), Number(m[2])] : [name.toLowerCase(), 1]; };
const GROUP: Record<string, string> = {toolArtisan: "artisan's tools", instrumentMusical: "musical instrument", setGaming: "gaming set"};

/** Reads "(A) 2 Daggers, Oil (3 flasks), 8 GP; or (B) 50 GP" with its item tags still in place. */
export function printedPackages (text: string): Record<string, Pack> {
	const out: Record<string, Pack> = {};
	for (const m of text.matchAll(/\(([A-Z])\) (.*?)(?=;? or \([A-Z]\)|; \([A-Z]\)|$)/g)) {
		const p: Pack = new Map();
		let rest = m[2].replace(/;$/, "");
		rest = rest.replace(/(\d+ )?\{@item ([^|}]+)\|[^|}]*(?:\|([^}]*))?\}(?: \((\d+) (?:sheets|flasks)\))?/g, (_, before, name, shown, after) => {
			add(p, single(name)[0], Number(before ?? /^(\d+) /.exec(shown ?? "")?.[1] ?? after ?? single(name)[1]));
			return "";
		});
		const gp = /([\d,]+) GP/.exec(rest);
		if (gp) add(p, "gp", Number(gp[1].replace(",", "")));
		out[m[1]] = p;
	}
	return out;
}

export function dataPackages (db: Db, list: any[]): Record<string, Pack> {
	const out: Record<string, Pack> = {};
	for (const [key, items] of Object.entries<any[]>(list[0])) {
		const p: Pack = new Map();
		for (const e of items) {
			if (e.value) add(p, "gp", e.value / 100);
			else if (e.equipmentType) add(p, GROUP[e.equipmentType], 1);
			else {
				const [name, n] = single(db.need("item", e.item).name);
				add(p, name, (e.quantity ?? 1) * n);
			}
		}
		out[key] = p;
	}
	return out;
}

const show = (p?: Pack) => (p ? [...p].map(([k, n]) => `${n} ${k}`).sort().join(", ") : "nothing");

/** Every difference between the printed list and the app's, or an empty list if they match. */
export function packageProblems (db: Db, e: Ent, rule?: Rule): string[] {
	const text = e._kind === "class" ? e.startingEquipment.entries[0] : e.entries?.[0]?.items?.find((i: any) => i.name === "Equipment:")?.entry;
	const raw = e._kind === "class" ? e.startingEquipment.defaultData : e.startingEquipment;
	if (!text || !raw) return [`${e._kind}:${e._uid}: no starting gear found to compare`];
	const book = printedPackages(text);
	const app = dataPackages(db, rule?.gear ? rule.gear(raw) : raw);
	return [...new Set([...Object.keys(book), ...Object.keys(app)])].filter(k => show(book[k]) !== show(app[k])).map(k => `${e._kind}:${e._uid}: package ${k} differs. Book: ${show(book[k])}. App: ${show(app[k])}`);
}
