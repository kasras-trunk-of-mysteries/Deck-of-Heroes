// Everyone a hero can belong to, work for or be close to: factions, guilds, houses, gods with piety, patrons, company positions, and life at Strixhaven.
// Each line says where in its book it stands. The words come from there.
import {at, below, named, opening, parts, perkParts, rankFeatures, rankParts, rankTable, rowsOf, tables, titleOf, type Cut, type Cutting, type Rank} from "./cut.ts";

export type GroupSort = "faction" | "god" | "patron" | "company" | "club" | "job" | "friend";
export interface GroupInfo { sort: GroupSort; /** What its score is called. Without one, everything it gives counts from the start. */ score?: {word: string; min: number; max: number; start: number}; /** There are several of these, so the hero says which. */ which?: string; ranks: Rank[] }
interface Def {
	name: string; source: string; file: string; sort: GroupSort;
	/** Headings leading to the section it is described in. */
	path: string[];
	/** The section with its ranks or perks, if that is another one. */
	perks?: string[];
	/** What every member has, whatever the score. */
	member?: string[];
	how: "table" | "parts" | "perks" | "features" | "list" | "piety" | "house" | "none";
	which?: string;
	/** Sections shown before the ranks. */
	also?: string[];
	general?: string[];
}
const RENOWN = {word: "Renown", min: 0, max: 60, start: 0};
/** Tables of the chapter the steps send the player to. */
const TABLES: Record<string, string[]> = {"Harpers|FRHoF": ["Harper Personas"]};
const frhof = (name: string, of = name, chars = `${of} Characters`): Def => ({name, source: "FRHoF", file: "book-frhof", sort: "faction", path: [name], perks: [name, "Renown Rewards"], member: [name, chars, "Member Benefits"], how: "table"});
const au = (name: string): Def => ({name, source: "AU", file: "book-au", sort: "faction", path: ["Chapter 4: Magical Factions", name], perks: ["Chapter 4: Magical Factions", name, "Renown Rewards"], member: ["Chapter 4: Magical Factions", name, `${name} Characters`, "Member Benefits"], how: "table"});
const fraif = (name: string, chapter: string, section: string, which?: string): Def => ({name, source: "FRAiF", file: "book-fraif", sort: "faction", path: [chapter, "DM's Toolbox", section], how: "table", which});
const ggr = (name: string, short: string): Def => ({name, source: "GGR", file: "book-ggr", sort: "faction", path: ["Chapter 2: Guilds of Ravnica", name], perks: ["Chapter 2: Guilds of Ravnica", name, `${short} Characters`], how: "parts", also: [`Joining ${/House/.test(name) ? "" : "the "}${name}`, "Rank and Renown"], general: ["Chapter 2: Guilds of Ravnica", "Benefits of Renown"]});
const wow = (name: string, side: string[], perks = `${name} Renown Perks`): Def => ({name, source: "WoW", file: "book-wow", sort: "faction", path: side.length ? [...side, perks] : [name.replace(/^(Explorers' League|Reliquary)$/, "Explorers' League and Reliquary")], perks: [...side, perks], how: "parts", general: ["Chapter 4: Factions and Renown", "General Renown Perks"]});
const house = (name: string): Def => ({name: `House ${name}`, source: "EFA", file: "book-efa", sort: "faction", path: ["Chapter 05: Dragonmarked Intrigue", "Dragonmarked Houses", `House ${name}`], how: "house"});
const tce = (name: string): Def => ({name, source: "TCE", file: "book-tce", sort: "patron", path: ["Example Patrons", name], perks: ["Example Patrons", name, `${name} Perks`], how: "perks", general: ["Group Patrons", "Group Assistance"]});
const erlw = (name: string, perks = "Patron Benefits"): Def => ({name, source: "ERLW", file: "book-erlw", sort: "patron", path: ["Chapter 1: Character Creation - Group Patrons", name], perks: ["Chapter 1: Character Creation - Group Patrons", name, perks], how: "list"});
const auPatron = (name: string): Def => ({name, source: "AU", file: "book-au", sort: "patron", path: ["Magical Group Patrons", name], perks: ["Magical Group Patrons", name, `${name} Patron Perks`], how: "perks", general: ["Magical Group Patrons", "Group Assistance"]});
const mabjov = (name: string, perks = `${name} Perks`): Def => ({name, source: "MaBJoV", file: "book-mabjov", sort: "patron", path: ["Group Patrons", name], perks: ["Group Patrons", name, perks], how: "perks", general: ["Heroic Stories", "Group Assistance"]});
const ai = (name: string): Def => ({name, source: "AI", file: "book-ai", sort: "company", path: ["Company Positions", name], how: "features"});

const ALLIANCE = ["The Alliance"], HORDE = ["The Horde"];
export const GROUPS: Def[] = [
	frhof("Cult of the Dragon"), frhof("Emerald Enclave"), frhof("Harpers", "Harper"), frhof("Lords' Alliance"), frhof("Order of the Gauntlet"), frhof("The Purple Dragon Knights", "Purple Dragon Knight"), frhof("Red Wizards", "Red Wizard"), frhof("Zhentarim"),
	{name: "Order of Delvers", source: "FRHoF", file: "book-frhof", sort: "faction", path: ["Order of Delvers"], perks: ["Order of Delvers", "Member Benefits"], how: "perks"},
	...["Bejeweled Conclave", "Bringers of Cosmic Dawn", "Covenant of the Grave", "Crucible Keepers", "Horizon Weavers", "Ninth Quill", "Phantasmic Circus", "Seers of Sea and Sky", "Sheltering Hands"].map(au),
	fraif("A Dale", "Chapter 2: The Dalelands", "Dale Renown", "Which dale?"), fraif("Ten-Towns", "Chapter 3: Icewind Dale", "Ten-Towns Renown", "Which town?"),
	fraif("Genie Faction", "Chapter 4: Calimshan", "Genie Factions", "Which genie's court?"), fraif("Sultana Songal", "Chapter 4: Calimshan", "Sultana Renown"),
	fraif("Kendrick Family", "Chapter 5: Moonshae Isles", "Kendrick Family Renown"), fraif("High Lady Ordalf", "Chapter 5: Moonshae Isles", "High Lady Ordalf Renown"), fraif("Jarl Olfsvenn", "Chapter 5: Moonshae Isles", "Jarl Olfsvenn Renown"), fraif("Moonshae Druids", "Chapter 5: Moonshae Isles", "Moonshae Druids Renown"),
	fraif("Commoner Crew", "Chapter 6: Baldur's Gate", "Commoner Crew Renown", "Which crew?"), fraif("Flaming Fist", "Chapter 6: Baldur's Gate", "The Flaming Fist"), fraif("The Guild", "Chapter 6: Baldur's Gate", "The Guild"),
	ggr("Azorius Senate", "Azorius"), ggr("Boros Legion", "Boros"), ggr("House Dimir", "Dimir"), ggr("Golgari Swarm", "Golgari"), ggr("Gruul Clans", "Gruul"), ggr("Izzet League", "Izzet"), ggr("Orzhov Syndicate", "Orzhov"), ggr("Cult of Rakdos", "Rakdos"), ggr("Selesnya Conclave", "Selesnya"), ggr("Simic Combine", "Simic"),
	...["Darnassus", "Exodar", "Gilneas", "Gnomeregan", "Ironforge", "Obsidian Warders", "Stormwind", "Tushui"].map(n => wow(n, ALLIANCE)),
	...["Bilgewater Cartel", "Dark Talons", "Darkspear Tribe", "Huojin", "Orgrimmar", "Silvermoon City", "Thunder Bluff", "Undercity"].map(n => wow(n, HORDE)),
	...["Argent Dawn", "Cenarion Circle", "Earthen Ring", "Kirin Tor", "Steamwheedle Cartel", "Valdrakken Accord"].map(n => wow(n, [])), wow("Explorers' League", [], "Explorers' League/Reliquary Renown Perks"), wow("Reliquary", [], "Explorers' League/Reliquary Renown Perks"),
	...["Cannith", "Deneith", "Ghallanda", "Jorasco", "Kundarak", "Lyrandar", "Medani", "Orien", "Phiarlan", "Sivis", "Tharashk", "Thuranni", "Vadalis"].map(house),
	{name: "Loyalists of Kalakeri", source: "VRGR", file: "book-vrgr", sort: "faction", path: ["Loyalists of Kalakeri"], how: "table"}, {name: "Rebels of Kalakeri", source: "VRGR", file: "book-vrgr", sort: "faction", path: ["Rebels of Kalakeri"], how: "table"},
	...["Academy", "Ancient Being", "Aristocrat", "Criminal Syndicate", "Guild", "Military Force", "Religious Order", "Sovereign"].map(tce),
	erlw("Adventurers' Guild", "Guild Benefits"), ...["Crime Syndicate", "Dragonmarked House", "Espionage Agency", "Head of State", "Immortal Being", "Inquisitive Agency", "Military Force", "Newspaper", "Religious Order", "University"].map(n => erlw(n)),
	...["Archmage", "Esoteric Institution", "Magical Entity", "Political Faction", "Trickster", "Wizards' Circle"].map(auPatron),
	{name: "Morgrave University", source: "EFA", file: "book-efa", sort: "patron", path: ["Chapter 06: Morgrave Expeditions", "Morgrave Characters", "Group Patron Benefits"], how: "perks"},
	{name: "Moonstalkers", source: "BMT", file: "book-bmt", sort: "faction", path: ["Working with the Moonstalkers", "Joining the Guild"], how: "none"}, {name: "Heralds of the Comet", source: "BMT", file: "book-bmt", sort: "faction", path: ["Heralds of the Comet", "Membership"], how: "none"},
	{name: "Adventurer's Guilds of Sharn", source: "ERLW", file: "book-erlw", sort: "faction", path: ["Guilds and Groups", "Adventurer's Guilds"], how: "none"}, {name: "Arcane Orders of Sharn", source: "ERLW", file: "book-erlw", sort: "faction", path: ["Guilds and Groups", "Arcane Orders"], how: "none", which: "Which order?"},
	{name: "Solar Bastion", source: "BMT", file: "book-bmt", sort: "patron", path: ["Chapter 10: Sun", "Solar Bastion Patronage"], perks: ["Chapter 10: Sun", "Solar Bastion Perks"], how: "perks"},
	mabjov("Adventurer's Guild"), mabjov("Candlekeep"), mabjov("Church of Sune"), mabjov("Emerald Enclave"), mabjov("Flaming Fist"), mabjov("Harpers", "Harper Perks"), mabjov("Knights of Bahamut"), mabjov("Order of Icarus", "Icarus Perks"), mabjov("Raven Circle"), mabjov("Shadow Thieves"),
	...["Boss", "Financier", "Seer", "Sovereign", "Tutor", "Warleader"].map((n): Def => ({name: `Giant ${n}`, source: "BGG", file: "book-bgg", sort: "patron", path: ["Chapter 3: Giant Adventures", "Giant Patrons", n], how: "none"})),
	...["Cartographer", "Decisionist", "Documancer", "Hoardsperson", "Loremonger", "Obviator", "Occultant", "Secretarian"].map(ai),
];
const AL_RANKS = [0, 3, 10, 25, 50];
/** Lists whose every part is a group: read from the book, so none can be forgotten. */
interface List { file: string; source: string; path: string[]; sort: GroupSort; not?: RegExp; ranks?: "titles" | "student"; }
const LISTS: List[] = [
	{file: "book-scc", source: "SCC", path: ["School Is in Session", "Extracurricular Options"], sort: "club"},
	{file: "book-scc", source: "SCC", path: ["School Is in Session", "Job Options"], sort: "job"},
	{file: "book-scc", source: "SCC", path: ["School Is in Session", "Fellow Students"], sort: "friend", not: /^(College and Year|Stat Blocks)$/, ranks: "student"},
	{file: "adventure-wdh", source: "WDH", path: ["Factions in Waterdeep"], sort: "faction", ranks: "titles"},
	{file: "adventure-dsotdq", source: "DSotDQ", path: ["Chapter 1: Character Creation", "Organizations"], sort: "faction"},
	{file: "book-sato", source: "SatO", path: ["Factions of Sigil", "Ascendant Factions"], sort: "faction"},
	{file: "book-sato", source: "SatO", path: ["Factions of Sigil", "Minor Factions"], sort: "faction"},
	{file: "book-egw", source: "EGW", path: ["Factions and Societies"], sort: "faction"},
];
export const FILES = [...new Set([...GROUPS, ...LISTS, {file: "book-dmg"}, {file: "book-al"}, {file: "book-rhw"}, {file: "book-mot"}].map(g => g.file))];

const isRenown = (t: any): boolean => /^Renown (Score|Threshold)$/.test(t.colLabels?.[0] ?? "");
function ranksOf (d: Def, data: any, sec: any): Cutting[] {
	switch (d.how) {
		case "table": { const l = tables(sec, isRenown); if (l.length !== 1) throw new Error(`${d.name}: ${l.length} tables of renown`); return rankTable(l[0]); }
		case "perks": return perkParts(sec);
		case "list": {
			// "**Dues**. These benefits require…": every paragraph that opens with a bold name is one benefit, and what follows without one belongs to it
			const got: Cutting[] = [];
			for (const e of (sec.entries ?? []).flatMap((e: any) => (e?.type === "list" ? e.items : [e]))) {
				const m = typeof e === "string" ? /^\{@b ([^}]+?)[.:]?\}[.:]?\s*(.+)$/s.exec(e) : null;
				if (m) got.push({at: 0, name: m[1], entries: [m[2]]});
				else if (named(e) && e.type !== "table" && !String(e.type).startsWith("inset")) got.push({at: 0, name: e.name.replace(/[.:]$/, ""), entries: e.entries ?? [e.entry]});
				else if (got.length && !String(e?.type).startsWith("inset")) got.at(-1)!.entries.push(e);
			}
			if (!got.length) throw new Error(`${d.name}: no list of benefits`);
			return got;
		}
		case "features": return rankFeatures(sec);
		case "parts": {
			const list = parts(sec), got = rankParts(list);
			// A rank printed as an entry of its own keeps its threshold there. The four steps have the same names everywhere
			const STEP: Record<string, number> = {Friendly: 3, Honored: 10, Revered: 25, Exalted: 50};
			for (const p of list) if (!got.some(r => r.name === p.name || r.entries === p.entries)) { const step = STEP[p.name.split(": ")[1]]; if (step) got.push({at: step, name: p.name, entries: p.entries}); }
			if (!got.length) throw new Error(`${d.name}: no ranks`);
			return got;
		}
		case "house": {
			const own = at(data, [...d.path, `${d.name} Renown Perks`], d.file);
			return [["Favored in House", 3], ["Recognized in House", 10], ["Celebrated in House", 25], ["Preeminent in House", 50]].flatMap(([name, n]): Cutting[] => {
				const e = parts(own).find(p => p.name.includes(`{@optfeature ${name}|`));
				if (!e && (n as number) <= 10) throw new Error(`${d.name}: no perk for "${name}"`);
				// What every house gives at this step is an entry of its own, what this one adds stands in its chapter
				return [{at: n as number, name: name as string, ref: {kind: "optionalfeature", uid: `${name}|efa`.toLowerCase()}, entries: [`{@optfeature ${name}|EFA}`]}, ...(e ? [{at: n as number, name: `${name} (${d.name})`, entries: e.entries}] : [])];
			});
		}
		default: return [];
	}
}
/** A rank that is printed as an entry of its own points at it. */
const refs = (r: Cutting): Cutting => { const [e, more] = r.entries; return !more && e?.type === "statblock" && e.tag === "reward" ? {...r, entries: [`{@reward ${e.name}|${e.source}}`], ref: {kind: "reward", uid: `${e.name}|${e.source}`.toLowerCase()}} : r; };
const general = (x: any): Cutting[] => [...parts(x), ...(x.entries ?? []).filter((e: any) => e?.type === "list").flatMap((l: any) => l.items.filter(named))].flatMap((p: any) => { const n = /Renown (\d+)/.exec(p.name); return n ? [{at: Number(n[1]), name: p.name.replace(/\s*\(?Renown \d+.*$/, ""), entries: p.entries ?? [p.entry]}] : []; });

export function cutGroups (book: (file: string) => any, rewardList: any[], deities: any[]): Cut[] {
	const out: Cut[] = [];
	const add = (d: Def, ranks: Cutting[], entries: any[], score?: GroupInfo["score"]) => {
		const member = ranks.filter(r => !r.at), rest = ranks.filter(r => r.at).toSorted((a, b) => a.at - b.at).map(refs);
		const word = d.sort === "company" ? "Rank" : score?.word ?? "Rank", all = [...member, ...rest].map((r): Rank => ({...r, title: titleOf(r, word)}));
		const twice = all.filter((r, i) => all.findIndex(x => x.title === r.title) !== i);
		if (twice.length) throw new Error(`${d.name}: two steps called "${twice[0].title}"`);
		out.push({name: d.name, source: d.source, sort: d.sort, which: d.which, score, ranks: all, _lore: entries, entries: all.map(r => ({type: "entries", name: r.title, entries: r.entries})), _tables: TABLES[`${d.name}|${d.source}`]?.map(n => { const [t] = tables(book(d.file), x => x.caption === n); if (!t) throw new Error(`${d.name}: no table "${n}"`); return t; })});
	};
	for (const d of GROUPS) {
		const data = book(d.file), sec = at(data, d.path, d.file, d.source === "FRHoF" && d.how === "table" ? "Renown Rewards" : undefined), perks = d.perks ? at(data, d.perks, d.file) : sec;
		const ranks = ranksOf(d, data, perks);
		if (d.member) ranks.unshift(...perkParts(at(data, d.member, d.file)));
		if (d.general) { const g = at(data, d.general, d.file); if (g.name === "Group Assistance") ranks.unshift({at: 0, name: g.name, entries: g.entries}); else ranks.push(...general(g)); }
		const lore = d.how === "none" ? sec.entries.filter((e: any) => e?.type !== "table") : opening(sec);
		const also = [...(d.also ?? []), ...(sec.entries ?? []).filter((e: any) => named(e) && /^(Joining|Membership|Types? of|Goals and)/.test(e.name)).map((e: any) => e.name)];
		const more = also.map(n => below(sec.entries, n) ?? below(perks.entries, n)).filter(Boolean);
		add(d, ranks, [...lore, ...more], ["table", "parts", "house"].includes(d.how) ? {...RENOWN, ...(d.source === "VRGR" ? {min: -10} : {})} : d.how === "features" ? {word: "Franchise rank", min: 1, max: 4, start: 1} : undefined);
	}
	for (const l of LISTS) {
		const data = book(l.file);
		for (const p of parts(at(data, l.path, l.file))) {
			if (l.not?.test(p.name)) continue;
			const def: Def = {name: p.name, source: l.source, file: l.file, sort: l.sort, path: l.path, how: "none"}, lore = p.entries;
			if (l.ranks === "student") {
				// A friend from 2 points on, a rival from -2 down: what each brings stands in the student's own entry
				const say = (what: string) => { const e = below(p.entries, `${what}:`) ?? below(p.entries, what); if (!e) throw new Error(`${p.name}: no ${what}`); return e.entries ?? [e.entry]; };
				add(def, [{at: 2, name: "Bond Boon", entries: say("Bond Boon")}, {at: -2, name: "Bond Bane", entries: say("Bond Bane"), under: true}], lore, {word: "Relationship Points", min: -20, max: 20, start: 0});
			} else if (l.ranks === "titles") {
				// "Gray Hand Initiate (1), Junior Gray Hand (3)": Bregan D'aerthe and Force Grey here, the other five in the Dungeon Master's Guide
				let ranks: Cutting[] = [];
				const here = below(data, `${p.name} Ranks`);
				if (here) ranks = String(here.entry ?? here.entries[0]).split(/\), /).map(x => { const m = /^(.+?) \((?:.*, )?(\d+)\)?$/.exec(x)!; return {at: Number(m[2]), name: m[1], entries: [`Rank: ${m[1]}.`]}; });
				else {
					const [t] = tables(at(book("book-dmg"), ["Factions and Organizations", "Renown"], "book-dmg"), x => x.caption === "Examples of Faction Ranks"), i = t.colLabels.indexOf(p.name);
					if (i > 0) ranks = rowsOf(t).map(r => ({at: Number(r[0]), name: r[i], entries: [`Rank: ${r[i]}.`]}));
				}
				add(def, ranks, lore, ranks.length ? RENOWN : undefined);
			} else add(def, [], lore);
		}
	}
	// The Adventurers League's five factions share their ranks' benefits, each with titles of its own
	const al = book("book-al"), benefits = parts(at(al, ["Faction Advancement and Benefits", "Faction Benefits"], "book-al"));
	for (const name of ["Harpers", "Order of the Gauntlet", "Emerald Enclave", "Lords' Alliance", "Zhentarim"]) {
		const sec = at(al, ["Faction Guide", name], "book-al"), titles: string[] = below(sec.entries, "Ranks").entries[0].items;
		add({name, source: "AL", file: "book-al", sort: "faction", path: [], how: "none"}, benefits.map((r, i) => ({at: AL_RANKS[i], name: `${r.name.replace(/^Rank \d: /, "")}, ${titles[i].replace(/ \(rank \d\)$/, "")}`, entries: r.entries})), sec.entries, RENOWN);
	}
	// The cults of Innsmouth honour their chosen with a Dark Gift
	const bare = (s: string) => s.replace(/\{@\w+ ([^|}]*)[^}]*\}/, "$1").replace(" the ", " "), rhw = book("book-rhw"), gifts = rowsOf(tables(at(rhw, ["Innsmouth", "Cult Dark Gifts"], "book-rhw"), () => true)[0]);
	for (const p of parts(at(rhw, ["Innsmouth", "Cults and Cultists"], "book-rhw"))) {
		const row = gifts.find(([c]) => bare(c) === bare(p.name)), tag = /\{@feat ([^|}]+)\|([^|}]+)\}/.exec(String(row?.[1]));
		if (!row || !tag) throw new Error(`${p.name}: no Dark Gift`);
		add({name: p.name, source: "RHW", file: "book-rhw", sort: "faction", path: [], how: "none"}, [{at: 10, name: "Cult Dark Gift", entries: [...opening(at(rhw, ["Innsmouth", "Cult Dark Gifts"], "book-rhw")), `Your cult's Dark Gift: ${row[1]}.`], ref: {kind: "feat", uid: `${tag[1]}|${tag[2]}`.toLowerCase()}}], p.entries, RENOWN);
	}
	// Theros: the god and what it asks stand in the chapter, the rewards for piety are entries of their own
	const mot = book("book-mot"), rewards = rewardList.filter(r => r.type === "Piety Trait").map(r => ({r, m: /^\{@i Piety (\d+)\+ (.+) trait\}$/.exec(r.entries[0])}));
	for (const g of parts(at(mot, ["Gods of Theros", "The Gods"], "book-mot"))) {
		const mine = rewards.filter(x => x.m?.[2] === g.name);
		if (mine.length !== 4) throw new Error(`${g.name}: ${mine.length} rewards for piety`);
		add({name: g.name, source: "MOT", file: "book-mot", sort: "god", path: [], how: "none"}, mine.map(({r, m}): Cutting => ({at: Number(m![1]), name: r.name, entries: [`{@reward ${r.name}|MOT}`], ref: {kind: "reward", uid: `${r.name}|mot`.toLowerCase()}})), deities.find(x => x.name === g.name && x.source === "MOT").entries, {word: "Piety", min: 0, max: 60, start: 1});
	}
	if (rewards.some(x => !x.m)) throw new Error("A reward for piety names no god");
	const twice = out.map(g => `${g.name}|${g.source}`).filter((x, i, l) => l.indexOf(x) !== i);
	if (twice.length) throw new Error(`Two groups with one name: ${twice.join(", ")}`);
	return out;
}
export {rowsOf};
