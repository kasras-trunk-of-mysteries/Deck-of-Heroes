// What a character can keep from an adventure although no list of the data has it: it stands only in the running text of a room or an event.
// All 104 adventures were searched for sentences in which a character gains or loses something for good, and all 393 that were found were read (2026-12-28).
// Not here, because nothing on a sheet changes or nothing lasts: effects of a day or less, the magic goblet (IDRotF), the elixir of timelessness (WDMM), the pools of the Infinity Spindle (OoW),
// the stages of infernal corruption (CoA), ruidium (CRCotN) and the Far Realm (PaBTSO), which change looks and mind and leave the rest to the Dungeon Master, and whatever ends when a place is left.
import {plain, textBits} from "../text.ts";
import {every, type Cut} from "./cut.ts";

interface Tale {
	name: string; type: "Blessing" | "Charm" | "Curse" | "Other"; source: string;
	/** Where the book is several adventures, the one it stands in. */
	part?: string;
	/** The heading it stands under. Of several with this name it is the one that holds the sentences. */
	under: string;
	/** Sentences of the passage, word for word. Without them the whole passage is taken, except its tables. */
	say?: string[];
	/** Tables that belong to it, by their caption. */
	tables?: string[];
}
const from = (book: string, type: Tale["type"], list: [name: string, say?: string[], under?: string, tables?: string[]][]): Tale[] => list.map(([name, say, under, tables]) => ({source: book.split("-")[0], part: book.split("-")[1], type, name, say, under: under ?? name, tables}));

export const TALES: Tale[] = [
	...from("TftYP-THSoT", "Other", [["Heart of a Yuan-ti", ["The urn holds the dried heart of a mighty yuan-ti that radiates transmutation magic if detect magic is used on it.", "Any character who eats the entire thing gains the permanent ability to understand the speech of snakes and yuan-ti."], "Treasure"]]),
	...from("TftYP-ToH", "Curse", [["Acererak's Curse", ["If the curse is removed, the character must make a DC 17 Wisdom saving throw.", "On a failed save, the character must permanently decrease one ability score by 2, or two ability scores by 1 each."], "Creature"]]),
	...from("ToA", "Other", [["Armillary Sphere Conjunction", ["The Intelligence score of the creature seated in the armillary chair permanently increases by 1d4 + 1, up to a maximum of 22."]]]),
	...from("LLK", "Curse", [["The Sphinx's Toll", ["Each time the enhanced sphinx successfully answers a question, it demands that the characters pay the toll to cross: either one character's Intelligence score permanently decreases by 1, or two characters each have another ability score of their choice permanently decrease by 1.",
		"This curse can be removed only by a remove curse spell cast by an 18th-level spellcaster, by defeating the enhanced sphinx in combat, or through mechanisms found in Kwalish's lab in Daoine Gloine (see area O7)."], "The Sphinx's Riddle"]]),
	...from("GoS", "Other", [["A Lizard Language and Common Tongue Grammar", ["Intensive study of this book allows the reader to learn Draconic, the native language of the lizardfolk."], "39. Minister's Sleeping Quarters"]]),
	...from("OoW", "Curse", [["Curse of Beshaba", ["While under the curse, a character has disadvantage on saving throws.", "The subject knows the curse can be ended with remove curse or similar magic, or it can be passed to another person."]]]),
	...from("BGDIA", "Other", [["Rigorath's Rare Knowledge", ["If the characters fulfill their side of the bargain, Rigorath grants them rare knowledge: a secret they desire and a permanent +1 increase to each character's Intelligence or Wisdom score."], "The Emissary"]]),
	...from("IMR", "Blessing", [["Champion of Moloch", ["You gain proficiency in the Persuasion skill and you double your proficiency bonus for checks made with that skill for the duration of the adventure."], "Throne"]]),
	...from("IDRotF", "Other", [["Mystryl's Flask", ["Any creature that drinks all of it gains the ability to cast the minor illusion cantrip at will, using Intelligence as its spellcasting ability."], "Altar"]]),
	...from("CM", "Curse", [["The Scrivener's Mark", ["After finishing a short or long rest, each character discovers that 20 percent of their skin is covered in writing that matches portions of The Scrivener's Tale.",
		"Any character marked in this way must make a DC 20 Charisma saving throw every third dawn thereafter.", "On a failed save, the level of that character's mark increases by 1.", "The mark can't be removed from any character except by a wish spell or by destroying the Princess of the Shadow Glass, either of which ends the mark on all the characters."], undefined, ["Scrivener's Mark Effects"]]]),
	...from("CM", "Charm", [["Charm of the Shadow Glass"]]),
	...from("WBtW", "Other", [["Mazikoth's Psyche", ["At the end of the dream, the creature arrives at the star's cold surface and wakes with a start, having inherited a fragment of Mazikoth's psyche.", "The creature gains proficiency in one of the following skills (its choice): Arcana, Deception, History, Insight, Intimidation, or Survival."], "Astronomer's Throne"]]),
	...from("JttRC", "Charm", [["Guidance of the Remembered"], ["Ninuno's Mark"], ["Seasoul Touched"]]),
	...from("LoX", "Other", [["Starlight Spellcasting", ["On a successful save, the creature gains the ability to cast one spell of their choice from the cleric spell list or the wizard spell list.", "The chosen spell, which must be of 7th level or lower, uses the caster's spellcasting ability and requires no material components.", "Once the spell is cast, it fades from memory."], "Astral Font"]]),
	...from("KftGV", "Other", [["Mysterious Equation", ["If the check succeeds, the character discovers a profound equation nestled among the others.", "Like a key, this equation unlocks something in the character's brain, with the effect determined by rolling on the Mysterious Equation table."], "Chalkboard", ["Mysterious Equation"]]]),
	...from("CoA", "Blessing", [["Hellrider's Blessing"], ["Deathstalker's Blessing"], ["Unholy Blessing of Bhaal", ["You may use an action to transform yourself into the Slayer.", "This works exactly as the Polymorph spell, except the form chosen uses the accompanying Slayer stat block.", "After you use this blessing, you can't use it again until you have finished a long rest."]],
		["Blessing of Power"], ["Power of Deception"], ["Gift of Nightmares"], ["Blessing of Comeliness"], ["Tattoo of Recovery"], ["Clover Tattoo"], ["Tattoo of Knowledge"],
		["Infernal Fury", ["When taking damage, you may use a reaction to enter an infernal fury.", "Each time you activate this fury, you select one of the following features:", "When making a melee weapon attack using Strength, you gain a +4 bonus to the damage roll.", "When making a spell attack, you gain a +4 bonus to the damage roll.",
			"Your fury lasts for 1 minute.", "You gain one level of exhaustion when the fury ends unless you damaged a non-evil creature while using this fury.", "You can't activate infernal fury again until after you finish a long rest."], "The Sentient Artifact (Power)"],
		["Pride Points", ["Every time the character kills or hurts a non-evil creature that didn't start hostilities, they gain a Pride Point.", "If the character finishes a long rest without having spent a single Pride Point since their last long rest, they lose all remaining Pride Points.", "They can spend a Pride Point to gain advantage on a single Charisma (Deception, Intimidation, or Persuasion) check."], "Taking Pride in Your Work (Roleplaying)"],
		["Jeweled Eyes", ["These eyes do not require the wearer to attune to them, even if they normally would.", "In addition to the abilities mentioned, each set of eyes also makes the wearer no longer require food or water (because it is always abundant for them), and the weather affecting them is always pleasant (never too hot or too cold; they're immune to nonmagical fire or cold damage).", "Finally, no terrain is ever considered difficult for them."], "The Jeweled Eyes", ["Eyes for Sale"]]]),
];

const squeeze = (s: string): string => s.replace(/\s+/g, " ");
const words = (x: any): string => squeeze(textBits([x]).map(b => b.text).join(" "));
const without = (x: any, keep: string[]): any => (Array.isArray(x) ? x.filter(y => !(y?.type === "table" && !keep.includes(plain(y.caption ?? ""))) && y?.type !== "image").map(y => without(y, keep)) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, without(v, keep)])) : x);

export function cutTales (book: (file: string) => any): Cut[] {
	return TALES.map(t => {
		const file = `adventure-${[t.source, t.part].filter(Boolean).join("-").toLowerCase()}`, all = every(book(file), t.under), x = all.find(y => (t.say ?? []).every(s => words(y).includes(s)));
		if (!x) throw new Error(`${file}: ${all.length ? `"${t.under}" no longer says "${t.say?.find(s => !all.some(y => words(y).includes(s)))}"` : `there is no heading "${t.under}"`}`);
		const tables: any[] = [], find = (y: any): void => { if (Array.isArray(y)) y.forEach(find); else if (y && typeof y === "object") { if (y.type === "table") { if (t.tables?.includes(plain(y.caption ?? ""))) tables.push(y); } else Object.values(y).forEach(find); } };
		find(x.entries);
		if (tables.length !== (t.tables?.length ?? 0)) throw new Error(`${file}: "${t.under}" has no table "${t.tables}"`);
		return {name: t.name, source: t.source, type: t.type, entries: t.say ? [t.say.join(" "), ...tables] : without(x.entries, t.tables ?? [])} as unknown as Cut;
	});
}
