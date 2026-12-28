// Cards that change a hero for good when they are drawn. The data has them as cards of a deck, and here they become something the Dungeon Master can hand out.
// All cards of these decks were read (2026-12-28). Those left out give gold, a foe, an ally, an item or experience, or wear off within a day.
import type {Cut} from "./cut.ts";

/** The deck, its book, and its lasting cards. The deck of the Book of Many Things repeats the one of the Dungeon Master's Guide. */
export const LASTING: [deck: string, source: string, cards: string[]][] = [
	["Deck of Many Things", "DMG", ["Star", "Throne", "Idiot", "Euryale", "Moon"]],
	["Deck of Many Things", "XDMG", ["Star", "Throne", "Puzzle", "Euryale", "Moon", "Balance", "Comet", "Sun"]],
	["Deck of Many More Things", "BMT", ["Aberration", "Book", "Bridge", "Cavern", "Celestial", "Door", "Elemental", "Expert", "Giant", "Lance", "Mage", "Path", "Plant", "Priest", "Shield", "Ship", "Tavern", "Tomb", "Tree", "Warrior", "Well"]],
	["Deck of Several Things", "LLK", ["Star", "Throne", "Idiot", "Euryale", "Sun", "Jester", "Moon", "Comet"]],
	["Deck of Wonder", "BMT", ["Crown", "Lock", "Student", "Destiny", "Chaos", "Order"]],
];
export function cutCards (all: any[]): Cut[] {
	return LASTING.flatMap(([set, source, names]) => names.map(name => {
		const c = all.find(x => x.name === name && x.set === set && x.source === source);
		if (!c) throw new Error(`decks.json: the ${set} (${source}) has no card "${name}"`);
		return {name: `${name}, ${set}`, source, type: "Card", entries: c.entries} as unknown as Cut;
	}));
}
