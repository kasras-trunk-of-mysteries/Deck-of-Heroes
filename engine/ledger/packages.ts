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
		// "(2 {@item flask|XPHB|flasks})" and "(3 days' worth)" are amounts; "2 Daggers" is sometimes printed without a link
		let rest = m[2].replace(/;$/, "").replace(/\s*\((\d+) \{@item flask\|XPHB(?:\|flasks)?\}\)/g, " ($1 flasks)").replace(/\((\d+) days' worth\)/g, "($1 days)");
		rest = rest.replace(/(^|, )(\d+) ([A-Z][a-z]+)s(?=,|;|$)/g, (_, lead, n, name) => { add(p, name.toLowerCase(), Number(n)); return lead; });
		rest = rest.replace(/(\d+ )?\{@item ([^|}]+)\|[^|}]*(?:\|([^}]*))?\}(?: \((\d+) (?:sheets?|flasks?|days?)(?: of [\w ]+)?(?:;[^)]*)?\))?/g, (_, before, name, shown, after) => {
			add(p, single(name)[0], Number(before ?? /^(\d+) /.exec(shown ?? "")?.[1] ?? after ?? single(name)[1]));
			return "";
		});
		const gp = /([\d,]+) GP/.exec(rest);
		if (gp) add(p, "gp", Number(gp[1].replace(",", "")));
		out[m[1]] = p;
	}
	return out;
}

/** What is chosen for a proficiency "above" has no item of its own to compare. */
/** The printed text of an entry's starting gear. */
export const gearText = (e: Ent): string | undefined => (e._kind === "class" ? e.startingEquipment?.entries?.[0] : e.entries?.[0]?.items?.find((i: any) => i.name === "Equipment:")?.entry);

/** Some lists in the data leave out how many of a thing the book gives, such as "Oil (5 flasks)". The printed text settles it. */
export function byText (db: Db, e: Ent, list: any[]): any[] {
	const text = gearText(e);
	if (!text || e.edition !== "one") return list;
	const book = printedPackages(text);
	return list.map(step => Object.fromEntries(Object.entries<any[]>(step).map(([key, items]) => [key, items.map(raw => {
		const x = typeof raw === "string" ? {item: raw} as any : raw;
		if (!x.item || x.quantity) return raw;
		const [name, n] = single(db.get("item", x.item)?.name ?? "");
		const printed = book[key.toUpperCase()]?.get(name);
		return printed && printed > n && printed % n === 0 ? {...x, quantity: printed / n} : raw;
	})])));
}

export function dataPackages (db: Db, list: any[]): Record<string, Pack> {
	const out: Record<string, Pack> = {};
	for (const [key, items] of Object.entries<any[]>(list[0])) {
		const p: Pack = new Map();
		for (const raw of items) {
			const e = typeof raw === "string" ? {item: raw} as any : raw;
			if (e.value) add(p, "gp", e.value / 100);
			else if (e.equipmentType) add(p, GROUP[e.equipmentType], 1);
			else if (e.equipmentTypes || !e.item) continue; // "The tool chosen for the proficiency above" names no item to compare
			else {
				const [name, n] = single(db.need("item", e.item).name);
				add(p, name, (e.quantity ?? 1) * n);
			}
		}
		out[key.toUpperCase()] = p;
	}
	return out;
}

const show = (p?: Pack) => (p ? [...p].map(([k, n]) => `${n} ${k.replace(/^iron spikes$/, "iron spike")}`).sort().join(", ") : "nothing");

/** Every difference between the printed list and the app's, or an empty list if they match. */
export function packageProblems (db: Db, e: Ent, rule?: Rule): string[] {
	const text = gearText(e);
	const raw = e._kind === "class" ? e.startingEquipment.defaultData : e.startingEquipment;
	if (!text || !raw) return [`${e._kind}:${e._uid}: no starting gear found to compare`];
	const book = printedPackages(text);
	const app = dataPackages(db, byText(db, e, rule?.gear ? rule.gear(raw) : raw));
	// "Arcane Focus (Crystal)" names the group and the thing; the pack holds the thing
	for (const k of Object.keys(book)) for (const g of ["arcane focus", "druidic focus", "holy symbol"]) if (book[k].has(g) && app[k]) { if (!app[k].has(g)) book[k].delete(g); else for (const kind of ["crystal", "wand", "orb", "reliquary", "sprig of mistletoe"]) if (!app[k].has(kind)) book[k].delete(kind); }
	// Whichever tool the hero is proficient with is only known once it is chosen
	if (JSON.stringify(raw).includes("equipmentTypes")) for (const k of Object.keys(book)) for (const g of ["artisan's tools", "musical instrument"]) book[k].delete(g);
	return [...new Set([...Object.keys(book), ...Object.keys(app)])].filter(k => show(book[k]) !== show(app[k])).map(k => `${e._kind}:${e._uid}: package ${k} differs. Book: ${show(book[k])}. App: ${show(app[k])}`);
}
