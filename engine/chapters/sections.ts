// Rules that a player uses, but that stand only as a section of a chapter: Bastions, downtime, life stories and so on.
// Each is cut out whole, so that the program can show it and read its tables. What it is for stands in `sort`.
import {at, type Cut} from "./cut.ts";

export type SectionSort = "bastion" | "bastion place";
interface Section { sort: SectionSort; source: string; file: string; path: string[]; /** When the book's own heading isn't enough to know it by. */ name?: string }
const from = (sort: SectionSort, source: string, file: string, under: string[], names: string[]): Section[] => names.map(n => ({sort, source, file, path: [...under, n]}));

export const SECTIONS: Section[] = [
	...from("bastion", "XDMG", "book-xdmg", [], ["Gaining a Bastion", "Basic Facilities", "Special Facilities", "Bastion Turns", "Bastion Map", "Bastion Events", "Fall of a Bastion"]),
	...from("bastion", "EFA", "book-efa", [], ["Mobile Bastions"]),
	...from("bastion", "RHW", "book-rhw", [], ["Haunted Bastions"]),
	...from("bastion place", "FRAiF", "book-fraif", [], ["Dalelands Bastions", "Icewind Dale Bastions", "Calimshan Bastions", "Moonshae Bastions", "Baldur's Gate Bastions"]),
];

export function cutSections (book: (file: string) => any): Cut[] {
	const out = SECTIONS.map(s => { const x = at(book(s.file), s.path, s.file); return {name: s.name ?? x.name, source: s.source, sort: s.sort, entries: x.entries} as unknown as Cut; });
	const twice = out.map(x => `${x.name}|${x.source}`.toLowerCase()).filter((x, i, l) => l.indexOf(x) !== i);
	if (twice.length) throw new Error(`Two sections with one name: ${twice.join(", ")}`);
	return out;
}
