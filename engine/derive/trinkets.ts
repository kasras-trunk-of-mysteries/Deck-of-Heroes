// The one small thing every hero may start with. Some backgrounds, worlds and peoples have a table of their own for it.
import type {Ent} from "../loader/copy.ts";
import type {Db} from "../loader/load.ts";
import type {Character} from "../model.ts";
import {plain} from "../text.ts";
import type {Rule} from "./build.ts";
import {dieOf, optionsOf} from "./tables.ts";
import {WORLDS} from "./worlds.ts";

/** A dice table of trinkets. `rows` say which rolls lead to them. */
export interface Trinkets { name: string; die: string; rows: {text: string; on: [number, number]}[] }

/** Every table in these entries that lists trinkets. The Player's Handbook prints its hundred lines in two columns, which 5etools keeps as one table. */
function within (x: any, name: string): Trinkets[] {
	const out: Trinkets[] = [];
	const walk = (y: any, near: string): void => {
		if (Array.isArray(y)) return y.forEach(z => walk(z, near));
		if (!y || typeof y !== "object") return;
		const die = y.type === "table" ? dieOf(y) : null;
		if (die && /trinket/i.test(`${y.caption ?? ""} ${y.colLabels?.[1] ?? ""}`)) out.push({name: plain(y.caption ?? near).replace(/^.*Character Options, | Table$/g, "").replace(/ Trinket$/, " Trinkets"), die, rows: optionsOf(y).map(o => ({text: o.label, on: o.on!}))});
		else Object.values(y).forEach(z => walk(z, y.name ?? near));
	};
	walk(x, name);
	return out;
}
const named = (e: Ent | undefined): string[] => (e ? [...JSON.stringify(e.entries ?? "").matchAll(/\{@item ([^|}]*trinket)\|([^|}]+)/gi)].map(m => `${m[1]}|${m[2]}`.toLowerCase()) : []);

/** The tables that take the place of the usual one in a world, and those that only stand beside it. */
const OF_WORLD: Record<string, string[]> = {icewind: ["icewind dale trinket|idrotf"], ravenloft: ["horror trinket|vrgr", "trinket|cos"], witchlight: ["feywild trinket|wbtw"], acquisitions: ["trinket|ai"]};
const BESIDE: Record<string, string[]> = {
	eberron: ["aerenal", "argonnessen", "frostfell and everice", "khyber", "mournland", "sarlona", "xen'drik"].map(n => `${n} trinket|erlw`),
	faerun: ["trinket|eet"], giants: ["giant trinket|bgg"],
};

/** The tables open to this hero, the most fitting first: the background's, the world's, the people's, then everybody's. */
export function trinketsFor (db: Db, char: Pick<Character, "background" | "species" | "picks" | "edition">): Trinkets[] {
	const bg = char.background ? db.get("background", char.background) : undefined, kin = char.species ? db.get("species", char.species) : undefined;
	const item = (uid: string): Trinkets[] => { const e = db.get("item", uid); return e ? within(e.entries, e.name.length > 7 ? `${e.name}s` : db.bookName(e.source)) : []; };
	const elf = /\belf\b/i.test(`${kin?.name ?? ""} ${kin?._versionBase?.name ?? ""}`);
	const world = char.picks.world?.[0] ?? "";
	const all = [
		...(bg ? within(bg.entries, bg.name) : []),
		...named(bg).filter(u => !/^trinket\|x?phb$/.test(u)).flatMap(item),
		...(OF_WORLD[world] ?? []).flatMap(item),
		...(elf ? item("elven trinket|mtf") : []),
		...item(char.edition === "2024" ? "trinket|xphb" : "trinket|phb"),
		...(BESIDE[world] ?? []).flatMap(item),
	];
	return all.filter((t, i) => all.findIndex(x => x.name === t.name) === i);
}

const INSTEAD = (table: string): string => `When you make your character, roll once on the ${table} table instead of on the Trinkets table in the Player's Handbook for your starting trinket.`;
export const TRINKET_RULES: Rule[] = [["mage of high sorcery", "Mage of High Sorcery Trinkets"], ["knight of solamnia", "Knight of Solamnia Trinkets"]].map(([uid, table]) => ({kind: "background", uid: `${uid}|dsotdq#${table.toLowerCase()}`, quotes: [INSTEAD(table)], by: "trinkets.ts puts this table first"}));
for (const id of [...Object.keys(OF_WORLD), ...Object.keys(BESIDE)]) if (!WORLDS.some(w => w.id === id)) throw new Error(`No world called ${id}`);
