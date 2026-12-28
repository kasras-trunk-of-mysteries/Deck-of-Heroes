// Everything a player can choose that stands only in the running text of a book, cut out of it word for word.
// It is cut once when the exe is built, because the chapters are large and the exe shouldn't have to read them to start.
import {FILES, cutGroups} from "./groups.ts";
import {cutSections} from "./sections.ts";
import {cutTales} from "./tales.ts";
import {cutCards} from "./cards.ts";

export type ReadNow = (file: string) => any;
/** "book-tce" lies in book/, "adventure-wdh" in adventure/. */
const pathOf = (f: string) => `${f.startsWith("book-") ? "book" : "adventure"}/${f}.json`;
const strip = (x: any): any => (Array.isArray(x) ? x.map(strip) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== undefined && k !== "id" && k !== "page" && k !== "colStyles").map(([k, v]) => [k, strip(v)])) : x);

export function cutChapters (read: ReadNow): Record<string, any[]> {
	const held = new Map<string, any>();
	const book = (f: string) => { if (!held.has(f)) { const j = read(pathOf(f)); held.set(f, (j.bookData ?? j.adventureData)[0].data); } return held.get(f); };
	return strip({group: cutGroups(book, read("rewards.json").reward, read("deities.json").deity), section: cutSections(book), tale: [...cutTales(book), ...cutCards(read("decks.json").card)]});
}
export {FILES};
export type {GroupInfo, GroupSort} from "./groups.ts";
export type {Rank} from "./cut.ts";
