// The world a campaign plays in. Some setting books hand their heroes something of their own: a bonus feat, a gift, a secret.
// Those rules stand in the chapters around the entries, so every one is written here with the sentence it follows.
import type {Ent} from "../loader/copy.ts";
import type {Db} from "../loader/load.ts";
import type {Character, Option} from "../model.ts";
import {askFeat} from "./classes.ts";
import {gainGift} from "./extras.ts";
import {needs, printed} from "./feats.ts";
import type {Build, Owner, Rule} from "./build.ts";

interface Quote { /** The chapter file it stands in. */ file: string; text: string }
export interface World {
	id: string;
	name: string;
	/** The books whose species, backgrounds, feats and so on belong to it, the most important first. */
	books: string[];
	/** A feat for heroes whose background brings none. */
	first?: {feats: string[]; quote: Quote};
	/** One more feat at character level 4. */
	fourth?: {feats: string[]; quote: Quote};
	/** A gift or secret every hero of this world starts with, or may start with. */
	gift?: {word: string; book: string; type: string; optional?: boolean; /** A feat may stand in for it. */ feat?: Quote; quote: Quote};
	/** Features that may stand in for the background's own. */
	feature?: {book: string; quote: Quote};
	/** A Dark Gift may stand in for any Origin feat. */
	dark?: Quote;
}

const phb = (...names: string[]) => names.map(n => `${n}|phb`);
const FAERUN = ["FRHoF", "SCAG", "FRAiF", "NF", "ABH"];
export const WORLDS: World[] = [
	{id: "acquisitions", name: "Acquisitions Incorporated", books: ["AI"]},
	{id: "amonkhet", name: "Amonkhet (Plane Shift)", books: ["PSA"]},
	{id: "avernus", name: "Baldur's Gate and Avernus", books: ["BGDIA", "CoA", ...FAERUN]},
	{id: "azeroth", name: "Azeroth (World of Warcraft)", books: ["WoW", "ICC"]},
	{id: "chult", name: "Chult (Tomb of Annihilation)", books: ["ToA", ...FAERUN]},
	{id: "dominaria", name: "Dominaria (Plane Shift)", books: ["PSD"]},
	{
		id: "dragonlance", name: "Dragonlance", books: ["DSotDQ"],
		first: {feats: phb("skilled", "tough"), quote: {file: "adventure/adventure-dsotdq", text: "If the background you choose doesn't provide a feat, you gain a bonus feat of your choice from the following list"}},
		fourth: {
			feats: [...phb("skilled", "tough", "alert", "mobile", "sentinel", "war caster"), ...["adept of the black robes", "adept of the red robes", "adept of the white robes", "divinely favored", "knight of the crown", "knight of the rose", "knight of the sword"].map(n => `${n}|dsotdq`)],
			quote: {file: "adventure/adventure-dsotdq", text: "At 4th level, you gain another bonus feat of your choice from either the 1st-level list above or the following list"},
		},
	},
	{id: "eberron", name: "Eberron", books: ["EFA", "ERLW"]},
	{id: "faerun", name: "Forgotten Realms", books: [...FAERUN, "BGDIA", "ToA", "IDRotF", "HotDQ", "RoT", "OotA", "PotA", "SKT", "WDH", "WDMM", "LMoP", "PaBTSO"]},
	{
		id: "giants", name: "Giants (Glory of the Giants)", books: ["BGG", "SKT"],
		first: {feats: phb("skilled", "tough"), quote: {file: "book/book-bgg", text: "If the background you choose doesn't provide a feat, you gain a bonus feat of your choice from the following list"}},
	},
	{
		id: "icewind", name: "Icewind Dale", books: ["IDRotF", ...FAERUN],
		gift: {word: "secret", book: "IDRotF", type: "CS", optional: true, quote: {file: "adventure/adventure-idrotf", text: "Each character gets one secret to start with."}},
	},
	{id: "innistrad", name: "Innistrad (Plane Shift)", books: ["PSI"]},
	{id: "ixalan", name: "Ixalan (Plane Shift)", books: ["PSX", "XMtS"]},
	{id: "kaladesh", name: "Kaladesh (Plane Shift)", books: ["PSK"]},
	{id: "lorwyn", name: "Lorwyn", books: ["LFL"]},
	{
		id: "mordenheim", name: "Lamordia (Mordenheim Kinetics)", books: ["PL", "RHW"],
		dark: {file: "book/book-pl", text: "With the DM's permission, whenever your character would gain a feat from the Origin category, you can replace that feat with a Dark Gift feat instead."},
	},
	{
		id: "planescape", name: "Planescape", books: ["SatO", "ToFW"],
		first: {feats: phb("skilled", "tough"), quote: {file: "book/book-sato", text: "If the background you choose doesn't provide a feat, you gain a bonus feat of your choice from the options below"}},
	},
	{
		id: "ravenloft", name: "Ravenloft", books: ["RHW", "VRGR", "CoS"],
		gift: {word: "Dark Gift", book: "VRGR", type: "DG", optional: true, quote: {file: "book/book-vrgr", text: "This supernatural gift expresses both a mysterious power and insidious influence."}},
		feature: {book: "VRGR", quote: {file: "book/book-vrgr", text: "You may replace the standard feature of your background with any one of the options presented here."}},
		dark: {file: "book/book-rhw", text: "With the DM's permission, whenever you would gain a feat from the Origin category, you can instead gain a Dark Gift feat."},
	},
	{id: "ravnica", name: "Ravnica", books: ["GGR"]},
	{id: "saltmarsh", name: "Greyhawk and Saltmarsh", books: ["GoS", "DitLCoT"]},
	{
		id: "spelljammer", name: "Spelljammer", books: ["AAG", "BAM", "LoX"],
		first: {feats: phb("magic initiate", "skilled", "tough"), quote: {file: "book/book-aag", text: "If a character takes a background from elsewhere and doesn't get a feat from that background, the character gains one of the following feats of the player's choice: Magic Initiate, Skilled, or Tough."}},
	},
	{id: "strixhaven", name: "Strixhaven", books: ["SCC"]},
	{
		id: "theros", name: "Theros", books: ["MOT"],
		gift: {
			word: "supernatural gift", book: "MOT", type: "SG", quote: {file: "book/book-mot", text: "A character in Theros begins with one supernatural gift chosen from those in this section."},
			feat: {file: "book/book-mot", text: "your Dungeon Master might allow you to take a feat as a variant supernatural gift. You gain one feat of your choice."},
		},
	},
	{
		id: "tiamat", name: "Tyranny of Dragons", books: ["HotDQ", "RoT", ...FAERUN],
		feature: {book: "HotDQ", quote: {file: "adventure/adventure-hotdq", text: "Below are two optional features that you can choose in place of the feature normally granted by your background."}},
	},
	{
		id: "underdark", name: "The Underdark (Out of the Abyss)", books: ["OotA", ...FAERUN],
		feature: {book: "OotA", quote: {file: "adventure/adventure-oota", text: "A player can choose one of the following features to replace the feature normally granted by his or her character's background."}},
	},
	{
		id: "wildemount", name: "Wildemount (Exandria)", books: ["EGW", "CRCotN", "ToR"],
		gift: {word: "supernatural gift", book: "EGW", type: "SG", optional: true, quote: {file: "book/book-egw", text: "The Dungeon Master has the option to allow a character created in a Wildemount campaign to be a Hollow One."}},
	},
	{id: "witchlight", name: "The Feywild (Witchlight)", books: ["WBtW"]},
	{id: "zendikar", name: "Zendikar (Plane Shift)", books: ["PSZ"]},
];
/** The quotes above, in the form the audit checks. */
export const WORLD_RULES: Rule[] = WORLDS.flatMap(w => {
	const said = [w.first?.quote, w.fourth?.quote, w.gift?.quote, w.gift?.feat, w.feature?.quote, w.dark].filter((q): q is Quote => !!q);
	return [...new Set(said.map(q => q.file))].map((file, i): Rule => ({kind: "variantrule", uid: `world-${w.id}${i || ""}`, book: file, quotes: said.filter(q => q.file === file).map(q => q.text), by: "worlds.ts asks for it once this world is chosen"}));
});
export const worldOf = (c: Pick<Character, "picks">): World | undefined => WORLDS.find(w => w.id === c.picks.world?.[0]);

const KINDS = [["species", "race", "Species"], ["background", "background", "Backgrounds"], ["subclass", "subclass", "Subclasses"], ["feat", "feat", "Feats"], ["spell", "spell", "Spells"]] as const;
/** What choosing a world means for this hero, in plain words, with everything of its own to tap and read. */
function describe (b: Build, w: World): any[] {
	const old = b.edition === "2014";
	const out: string[] = [];
	if (w.first) out.push(old ? `A bonus feat at level 1, if your background doesn't bring one: ${names(b, w.first.feats)}.` : "No bonus feat at level 1, because every background of a 2024 hero brings a feat already.");
	if (w.fourth) out.push(`A bonus feat at level 4, whatever your background: ${names(b, w.fourth.feats)}.`);
	const gifts = w.gift ? giftsOf(b, w) : [];
	if (w.gift && gifts.length) out.push(`${w.gift.optional ? "If your DM likes" : "From the start"}, one ${w.gift.word}: ${gifts.map(g => `{@charoption ${g.name}|${g.source}}`).join(", ")}.`);
	const features = featuresOf(b, w);
	if (features.length) out.push(`If you like, another feature in place of your background's own: ${features.map(g => `{@charoption ${g.name}|${g.source}}`).join(", ")}.`);
	if (w.dark && b.db.all("feat").some(f => f.category === "DG" && b.allowed(f))) out.push("With your DM's permission, a Dark Gift in place of any Origin feat.");
	const from = (book: string) => KINDS.flatMap(([kind, tag, title]) => {
		const list = b.db.all(kind).filter(e => e.source === book && !e._versionBase && b.allowed(e) && (kind !== "subclass" || e.classSource === (old ? "PHB" : "XPHB") || !["PHB", "XPHB"].includes(e.classSource)));
		return list.length ? [`{@b ${title}.} ${list.map(e => (kind === "subclass" ? `{@subclass ${e.name}|${e.className}|${e.classSource}|${e.shortName}|${e.source}}` : `{@${tag} ${e.name}|${e.source}}`)).join(", ")}.`] : [];
	});
	const shelves = w.books.map(book => ({book, own: from(book)})).filter(s => s.own.length).slice(0, 3);
	return [
		...(out.length ? [{type: "list", items: out}] : ["This world adds no rules of its own to a hero."]),
		...shelves.map(s => ({type: "entries", name: `From ${b.db.bookName(s.book)}`, entries: s.own})),
		"What belongs to your world comes first in every deck and list. Everything else stays open to you.",
	];
}
/** The books don't change while the program runs, and neither do these pages. Written once for each set of books on the table. */
const pages = new WeakMap<Db, Map<string, any[]>>();
function pageOf (b: Build, w: World): any[] {
	const by = pages.get(b.db) ?? new Map<string, any[]>();
	pages.set(b.db, by);
	const key = `${w.id}|${b.edition}|${!!b.char.table?.mixed}`;
	if (!by.has(key)) by.set(key, describe(b, w));
	return by.get(key)!;
}
const names = (b: Build, uids: string[]): string => uids.map(u => b.db.need("feat", b.newest("feat", u))).map(f => `{@feat ${f.name}|${f.source}}`).join(", ");
const typed = (e: Ent, type: string) => [e.optionType].flat().includes(type);
const giftsOf = (b: Build, w: World): Ent[] => (w.gift ? b.db.all("charoption").filter(e => e.source === w.gift!.book && typed(e, w.gift!.type) && b.allowed(e)) : []);
const featuresOf = (b: Build, w: World): Ent[] => (w.feature && b.edition === "2014" ? b.db.all("charoption").filter(e => e.source === w.feature!.book && typed(e, "RF:B")) : []);

const owner = (w: World | undefined, step: Owner["step"], level = 1): Owner => ({id: "world", src: {label: w?.name ?? "Your world"}, ent: {name: w?.name ?? "Your world"}, step, level, from: w?.name ?? "Your world"});
/** Asked first, because it decides what comes later. Nobody has to answer. */
export function askWorld (b: Build): World | undefined {
	const got = b.pick({
		id: "world", kind: "world", title: "The world you play in", ask: "Some campaigns bring feats, gifts or people of their own. If you don't know, ask your DM, or just go on.", count: 1, optional: true, owner: owner(undefined, "class"),
		options: WORLDS.map(w => ({id: w.id, label: w.name, note: [w.first && b.edition === "2014" || w.fourth ? "bonus feats" : "", w.gift && giftsOf(b, w).length ? "a gift" : ""].filter(Boolean).join(", ").replace("a gift", w.gift?.word === "secret" ? "a secret" : "a gift") || undefined, text: pageOf(b, w)})),
	});
	return WORLDS.find(w => w.id === got[0]);
}
const listed = (b: Build, uids: string[]) => { const mine = new Set(uids.map(u => b.newest("feat", u))); return (f: Ent) => mine.has(f._uid) || !!f._versionBase && mine.has(`${f._versionBase.name}|${f._versionBase.source}`.toLowerCase()); };

/** What a hero of this world has from the start. */
export function gainWorld (b: Build, w: World): void {
	// "If the background you choose doesn't provide a feat": so it waits for a background. A 2024 hero with an older one gets an Origin feat already
	if (w.first && b.background && !b.background.feats && b.edition === "2014") askFeat(b, {...owner(w, "background"), id: "world:feat"}, {title: `${w.name}: bonus feat`, ask: "Your background brings no feat, so your world gives you one.", wanted: listed(b, w.first.feats)});
	const gifts = giftsOf(b, w);
	if (!w.gift || !gifts.length) return;
	const o = {...owner(w, "background"), id: "world:gift"};
	const options: Option[] = gifts.map(e => ({id: e._uid, label: printed(e), kind: "charoption" as const, uid: e._uid, blocked: needs(b, e)}));
	if (w.gift.feat) options.push({id: "feat", label: "A feat instead", note: "if your DM allows it", text: [`"${w.gift.feat.text}"`]});
	const got = b.pick({id: "world:gift", kind: "option", title: `${w.name}: ${w.gift.word}`, ask: w.gift.optional ? `Your DM decides whether heroes start with a ${w.gift.word}.` : `Choose your ${w.gift.word}.`, count: 1, options, owner: o, optional: w.gift.optional})[0];
	if (got === "feat") askFeat(b, {...o, id: "world:gift:feat"}, {title: `${w.name}: feat`, ask: "Choose the feat your DM allows.", wanted: () => true});
	else if (got) gainGift(b, "charoption", got, {id: `world:gift>${got}`, step: "background", level: 1, from: w.name});
}
/** The bonus feat of character level 4. */
export function gainWorldAt (b: Build, w: World, level: number): void {
	if (level === 4 && w.fourth) askFeat(b, {...owner(w, "features", 4), id: "world:feat4"}, {title: `${w.name}: bonus feat, level 4`, ask: "Your world gives you one more feat, whatever your background.", wanted: listed(b, w.fourth.feats)});
}
/** The feature chosen in place of the background's own, if any. */
export function otherFeature (b: Build, w: World, o: Owner): string | undefined {
	const list = featuresOf(b, w);
	if (!list.length) return undefined;
	return b.pick({id: "bg:feature", kind: "option", title: `${o.src.label}: another feature`, ask: "You may take one of these in place of your background's own feature.", count: 1, optional: true, owner: o, options: list.map(e => ({id: e._uid, label: e.name, kind: "charoption" as const, uid: e._uid}))})[0];
}
/** Whether a Dark Gift may stand in for an Origin feat. */
export const darkGifts = (b: Build): Ent[] => (b.world?.dark ? b.db.all("feat").filter(f => f.category === "DG" && b.allowed(f)) : []);
