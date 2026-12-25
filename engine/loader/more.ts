// Everything in the release that isn't about building a hero: traps, vehicles, decks, recipes, tables, lairs and lore.
// It is read only once the Omniscient Grimoire is opened, so the start stays quick. Each entry gets a `_page`: its fields in the order a book prints them,
// written as entries, so the same code shows them. tests/grimoire.test.ts checks that no word of the data is missing from it.
import {identity, resolveCopies, type Ent} from "./copy.ts";
import type {Db, Kind, ReadJson} from "./load.ts";

const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);
const SIZES: Record<string, string> = {F: "Fine", D: "Diminutive", T: "Tiny", S: "Small", M: "Medium", L: "Large", H: "Huge", G: "Gargantuan", C: "Colossal", V: "Varies"};
const sizes = (s: string | string[]): string => [s].flat().map(x => SIZES[x] ?? x).join(" or ");
const TRAP: Record<string, string> = {MECH: "Mechanical trap", MAG: "Magical trap", SMPL: "Simple trap", CMPX: "Complex trap", HAZ: "Hazard", WTH: "Weather", ENV: "Environmental hazard", WLD: "Wilderness hazard", GEN: "Hazard", EST: "Eldritch storm", TRP: "Trap", HAUNT: "Haunted trap"};
const TIER: Record<number, string> = {1: "levels 1–4", 2: "levels 5–10", 3: "levels 11–16", 4: "levels 17–20"};
const TURN: Record<number, string> = {1: "initiative count 10", 2: "initiative count 20", 3: "initiative count 20 and initiative count 10"};
const VEHICLE: Record<string, string> = {SHIP: "Ship", SPELLJAMMER: "Spelljammer ship", ELEMENTAL_AIRSHIP: "Elemental airship", INFWAR: "Infernal war machine", CREATURE: "Vehicle", OBJECT: "Vehicle"};
const UPGRADE: Record<string, string> = {"SHP:H": "Ship upgrade, hull", "SHP:M": "Ship upgrade, movement", "SHP:W": "Ship upgrade, weapon", "SHP:F": "Ship upgrade, figurehead", "SHP:O": "Ship upgrade", "IWM:W": "Infernal war machine variant, weapon", "IWM:A": "Infernal war machine upgrade, armor", "IWM:G": "Infernal war machine upgrade, gadget"};
const DIET: Record<string, string> = {V: "Vegan", X: "Vegetarian", C: "With meat, fish or fowl"};
const SKILL: Record<string, string> = {B: "Beginner", I: "Intermediate", A: "Advanced"};
const SCORES: [string, string][] = [["str", "STR"], ["dex", "DEX"], ["con", "CON"], ["int", "INT"], ["wis", "WIS"], ["cha", "CHA"]];

/** A named line, "Armor Class 15", or nothing when there is no value. */
const line = (name: string, value: any): any[] => (value == null || value === "" ? [] : [{type: "entries", name, entries: [String(value)], _line: true}]);
const part = (name: string, entries: any): any[] => { const l = [entries].flat().filter((x: any) => x != null); return l.length ? [{type: "entries", name, entries: l}] : []; };
const gold = (cp: number): string => (cp % 100 ? cp % 10 ? `${cp.toLocaleString("en-US")} CP` : `${(cp / 10).toLocaleString("en-US")} SP` : `${(cp / 100).toLocaleString("en-US")} GP`);

const FRACTION: [number, string][] = [[1 / 8, "⅛"], [1 / 5, "⅕"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [2 / 5, "⅖"], [1 / 2, "½"], [3 / 5, "⅗"], [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [4 / 5, "⅘"], [7 / 8, "⅞"], [1 / 6, "⅙"], [5 / 6, "⅚"]];
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export function vulgar (n: number): string {
	const whole = Math.floor(n + 1e-6), rest = n - whole;
	if (rest < .005) return String(whole);
	const f = FRACTION.find(([v]) => Math.abs(v - rest) < .006);
	return f ? `${whole || ""}${f[1]}` : String(n);
}
/** "{=amount1/v} cups", with the numbers that stand beside the text. */
export function measured (x: any): any {
	if (typeof x === "string") return x;
	if (Array.isArray(x)) return x.map(measured);
	if (!x || typeof x !== "object") return x;
	const fill = (s: string): string => s.replace(/\{=(\w+)(?:\/(\w+))?\}/g, (_, k: string, how = "") => {
		if (x[k] == null) throw new Error(`No ${k} beside "${s}"`);
		let v: any = x[k];
		if (how.includes("c")) v = Math.ceil(v);
		if (how.includes("v")) v = vulgar(v); else if (how.includes("x")) v = WORDS[v] ?? String(v);
		return how.includes("t") ? cap(String(v)) : String(v);
	}).replace(/\{@unit ([^|{}]+)\|([^|{}]+)\|([^|{}]+)\}/g, (_, n: string, one: string, many: string) => (/^[^\d]*$|^[01][¼-¾⅐-⅞]?$/.test(n) && !/^1[¼-¾⅐-⅞]/.test(n) ? one : many));
	if (x.type === "ingredient") return fill(x.entry);
	return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "string" ? fill(v) : measured(v)]));
}

function speed (s: any): string {
	if (typeof s === "number") return `${s} ft.`;
	return Object.entries<any>(s).filter(([k]) => k !== "canHover").map(([k, v]) => `${k === "walk" ? "" : `${k} `}${typeof v === "number" ? `${v} ft.` : `${v.number} ft. ${v.condition}`}`).join(", ");
}
const armor = (a: any): string => (Array.isArray(a) ? a.map(x => (typeof x === "object" ? `${x.ac}${x.from ? ` (${x.from.join(", ")})` : ""}` : x)).join(", ") : a?.special ?? String(a));
/** Hit Points, however the entry writes them down. */
const health = (e: any): any[] => {
	const h = e.hp;
	if (h == null) return [];
	if (typeof h !== "object") return line("Hit Points", `${h}${e.count ? " each" : ""}${e.dt ? ` (damage threshold ${e.dt})` : ""}${e.hpNote ? `; ${e.hpNote}` : ""}`);
	if (h.special) return line("Hit Points", h.special);
	if (h.average != null) return line("Hit Points", `${h.average} (${h.formula})`);
	return line("Hit Points", `${h.hp} (${[h.dt && `damage threshold ${h.dt}`, h.mt && `mishap threshold ${h.mt}`].filter(Boolean).join(", ")})`);
};
const mod = (n: number): string => (n < 10 ? "−" : "+") + Math.abs(Math.floor((n - 10) / 2));
const scores = (e: Ent): any[] => (SCORES.some(([k]) => e[k] != null) ? [{type: "table", colLabels: SCORES.filter(([k]) => e[k] != null).map(s => s[1]), rows: [SCORES.filter(([k]) => e[k] != null).map(([k]) => `${e[k]} (${mod(e[k])})`)]}] : []);
/** "Cold, Fire", and groups that come with a condition of their own. */
const harms = (l: any[] | undefined, key: string): string => (l ?? []).map(x => (typeof x === "string" ? cap(x) : x.special ?? [x.preNote, harms(x[key], key), x.note].filter(Boolean).join(" "))).join(", ");
const guards = (e: Ent): any[] => [...line("Damage vulnerabilities", harms(e.vulnerable, "vulnerable")), ...line("Damage resistances", harms(e.resist, "resist")), ...line("Damage immunities", harms(e.immune, "immune")), ...line("Condition immunities", e.conditionImmune?.map(cap).join(", ")), ...line("Senses", e.senses?.join(", "))];
/** A weapon, a helm or a sail, with numbers of its own. */
const piece = (word: string, w: any): any[] => part(`${word}${w.name}${w.count ? ` (${w.count})` : ""}`, [
	...line("Size", w.size && sizes(w.size)), ...line("Armor Class", w.ac), ...health(w), ...line("Crew", w.crew),
	...line("Cost", w.costs?.map((c: any) => `${c.cost == null ? "no price" : gold(c.cost)}${c.note ? ` (${c.note})` : ""}`).join(", ")),
	...(w.locomotion ?? []).flatMap((l: any) => part(`Locomotion (${l.mode})`, l.entries)), ...(w.speed ?? []).flatMap((l: any) => part(`Speed (${l.mode})`, l.entries)),
	...(w.entries ?? []), ...(w.action ?? []),
]);

function vehicle (e: Ent): any[] {
	const pace = e.pace == null ? "" : typeof e.pace === "object" ? Object.entries(e.pace).map(([k, v]) => `${k === "walk" ? "" : `${k} `}${v} miles per hour`).join(", ") : `${e.pace} miles per hour (${e.pace * 24} miles per day)`;
	const crewed = (e.actionThresholds ? Object.entries<number>(e.actionThresholds) : []).filter(([n]) => n !== "0");
	return [
		...line("Goes by", e.terrain?.join(", ")), ...line("Measures", e.dimensions?.join(" by ")), ...line("Weight", e.weight && `${e.weight.toLocaleString("en-US")} lb.`),
		...line("Crew", e.capCrew != null || e.capCrewNote ? [e.capCrew, e.capCrewNote].filter(x => x != null).join(" ") : ""), ...line("Passengers", e.capPassenger), ...line("Room for", e.capCreature && `${e.capCreature} Medium creatures`),
		...line("Cargo", e.capCargo && (e.vehicleType === "INFWAR" || typeof e.capCargo === "string" ? `${e.capCargo.toLocaleString("en-US")}${typeof e.capCargo === "number" ? " lb." : ""}` : `${vulgar(e.capCargo)} ${e.capCargo === 1 ? "ton" : "tons"}`)),
		...line("Armor Class", e.ac != null ? armor(e.ac) : ""), ...health(e), ...line("Speed", e.speed && speed(e.speed)), ...line("Travel pace", pace), ...line("Cost", e.cost && gold(e.cost)),
		...scores(e), ...guards(e), ...(e.entries ?? []), ...(e.trait ?? []),
		...(e.hull ? part("Hull", [...line("Armor Class", `${e.hull.ac}${e.hull.acFrom ? ` (${e.hull.acFrom.join(", ")})` : ""}`), ...health(e.hull)]) : []),
		...part("Actions", [...(crewed.length ? [`Actions on its turn: ${crewed.map(([n, crew]) => `${n} with a crew of ${crew} or more`).join(", ")}.`] : []), ...(e.action ?? [])]),
		...(e.control ?? []).flatMap((x: any) => piece("Control: ", x)), ...(e.movement ?? []).flatMap((x: any) => piece(x.isControl ? "Control and movement: " : "Movement: ", x)),
		...(e.weapon ?? []).flatMap((x: any) => piece("Weapon: ", x)), ...(e.station ?? []).flatMap((x: any) => piece("Station: ", x)),
		...part("Action stations", e.actionStation), ...part("Reactions", e.reaction),
	];
}

/** The dice table of a list with "min" and "max", such as random names. */
const dice = (t: any): any => ({type: "table", caption: t.caption ?? t.option, colLabels: [t.diceExpression ?? "", t.colLabel ?? "Result"], rows: t.table.map((r: any) => [r.min === r.max || r.max == null ? String(r.min) : `${r.min}–${r.max}`, r.result])});
const label = (uid: any): string => { const u = typeof uid === "string" ? uid : uid.uid, [name, set, src] = u.split("|"); return `{@card ${name}|${set}|${src ?? "dmg"}}${uid.count > 1 ? ` (${uid.count})` : ""}${uid.replacement ? " (to replace a lost one)" : ""}`; };
const entry = (x: any): any => x?.entry ?? x;

/** The line under the title: what sort of thing it is. */
const LINE: Partial<Record<Kind, (e: Ent) => string>> = {
	trap: e => sortOf(e), hazard: e => sortOf(e),
	object: e => `${sizes(e.size)} object`, cult: e => `${e.type} cult`, boon: e => `${e.type} boon`, deck: e => `Deck of ${e.cards.length} cards`,
	card: e => [e.suit && `${e.suit}${e.valueName ? `, ${e.valueName}` : ""}${e.value != null ? ` (${e.value})` : ""}`, `Card from the ${e.set}`].filter(Boolean).join(". "),
	table: e => (e.name.includes("; ") ? `Table from "${e.name.split("; ")[0]}"` : "Table"), recipe: e => ["Recipe", e.type && `${e.type}`, DIET[e.diet]].filter(Boolean).join(". "),
	vehicle: e => `${e.size ? `${sizes(e.size)} ` : ""}${e.size ? VEHICLE[e.vehicleType].toLowerCase() : VEHICLE[e.vehicleType]}`, upgrade: e => e.upgradeType.map((t: string) => UPGRADE[t] ?? t).join(", "), pattern: e => `Crochet pattern, ${e.patternType}. ${SKILL[e.level]}`,
};
const sortOf = (e: Ent): string => { const t = TRAP[e.trapHazType ?? "HAZ"]; return e.rating ? e.rating.map((r: any) => `${r.threat ? `${cap(r.threat)} ${t.toLowerCase()}` : t}${r.tier ? ` (${TIER[r.tier]})` : r.level ? ` (levels ${r.level.min}–${r.level.max})` : ""}`).join(" or ") : t; };

const PAGE: Partial<Record<Kind, (e: Ent, db: Db) => any[]>> = {
	trap: e => [
		...line("Haunt bonus", e.hauntBonus), ...e.entries, ...part("Trigger", e.trigger), ...line("Duration", e.duration?.map((d: any) => d.condition ?? (d.type === "instant" ? "Instantaneous" : d.type)).join(", ")), ...part("Effect", e.effect),
		...(e.initiative ? part("Initiative", `The trap acts on ${TURN[e.initiative]}${e.initiativeNote ? ` (${e.initiativeNote})` : ""}.`) : []),
		...part("Active elements", e.eActive), ...part("Dynamic elements", e.eDynamic), ...part("Constant elements", e.eConstant), ...part("Countermeasures", e.countermeasures),
	],
	hazard: e => e.entries,
	object: e => [...line("Armor Class", armor(e.ac)), ...health(e), ...line("Speed", e.speed && speed(e.speed)), ...scores(e), ...guards(e), ...(e.entries ?? []), ...(e.actionEntries ?? [])],
	cult: e => [...part("Goals", entry(e.goal)), ...part("Typical cultists", entry(e.cultists)), ...part("Signature spells", entry(e.signatureSpells)), ...e.entries],
	boon: e => [...part("Ability score adjustment", entry(e.abilityEntry)), ...part("Signature spells", entry(e.signatureSpells)), ...e.entries],
	deck: e => [...(e.entries ?? []), ...(e.spreads ?? []).flatMap((s: any) => part(s.name, [...s.entries, {type: "list", items: s.positions.map((p: any, i: number) => ({type: "item", name: p.name ?? `Card ${i + 1}`, entries: p.entries}))}])), ...part("Cards", [{type: "list", columns: 3, items: e.cards.map(label)}])],
	card: e => [...(e.entries ?? []), `This card belongs to the {@deck ${e.set}|${e.source}}.`],
	table: e => (e.tables ? e.tables.map((t: any) => (t.table ? dice(t) : t)) : [{...e, type: "table", caption: e.caption === e.name ? undefined : e.caption}]),
	recipe: e => [
		...line("Makes", e.makes), ...line("Serves", e.serves && `${e.serves.min ?? e.serves.exact}${e.serves.min != null ? ` to ${e.serves.max}` : ""}${e.serves.note ? ` ${e.serves.note}` : ""}`), ...line("Course", e.dishTypes?.join(", ")), ...line("Contains", [...(e.allergenGroups ?? []), ...(e.miscTags?.includes("alcohol") ? ["alcohol"] : [])].join(", ")),
		...part("Ingredients", stock(measured(e.ingredients))), ...part("Equipment", e.equipment && stock(measured(e.equipment))), ...part("Instructions", measured(e.instructions)), ...part("Cook's notes", e.noteCook && measured(e.noteCook)),
	],
	vehicle, upgrade: e => e.entries,
	pattern: e => [
		...line("Designed by", e.designers.join(", ")), ...line("Size", [e.size?.map((s: any) => [s.name, [s.height && `height ${s.height.entry ?? s.height}`, s.width && `width ${s.width.entry ?? s.width}`, s.circumference && `around ${s.circumference.entry ?? s.circumference}`].filter(Boolean).join(", ")].filter(Boolean).join(": ")).join("; "), e.sizeNote].filter(Boolean).join(". ")),
		...line("Hooks", e.hooks?.map((h: any) => (typeof h === "object" ? `${h.name}: ${h.hooks.map((n: number) => `${n} mm`).join(", ")}` : `${h} mm`)).join("; ")),
		...part("Yarn", e.yarn), ...part("Notions", e.notions), ...part("Gauge", e.gauge), ...part("Notes", e.notes), ...part("Stitches", e.stitches), ...part("Abbreviations", e.abbreviations), ...part("Instructions", e.instructions), ...part("Finishing", e.finishing),
		...(e.seeAlsoItem || e.seeAlsoCreature ? part("In the game", [[...(e.seeAlsoItem ?? []).map((u: string) => `{@item ${u}}`), ...(e.seeAlsoCreature ?? []).map((u: string) => `{@creature ${u}}`)].join(", ")]) : []),
	],
};
/** Ingredients stand one below the other, and may come in named groups. */
const stock = (l: any[]): any[] => { const out: any[] = []; for (const x of l) { if (typeof x === "string") { const at = out.at(-1); if (at?.type === "list") at.items.push(x); else out.push({type: "list", items: [x]}); } else out.push({...x, entries: stock(x.entries)}); } return out; };

/** Every list outside the hero's own data, by the file it stands in. `tests/grimoire.test.ts` compares this with the whole release. */
export const MORE: [Kind, string, string][] = [
	["trap", "trapshazards.json", "trap"], ["hazard", "trapshazards.json", "hazard"], ["object", "objects.json", "object"], ["cult", "cultsboons.json", "cult"], ["boon", "cultsboons.json", "boon"],
	["deck", "decks.json", "deck"], ["card", "decks.json", "card"], ["table", "tables.json", "table"], ["table", "encounters.json", "encounter"], ["table", "names.json", "name"],
	["table", "generated/gendata-tables.json", "table"], ["table", "generated/gendata-tables.json", "tableGroup"],
	["recipe", "recipes.json", "recipe"], ["vehicle", "vehicles.json", "vehicle"], ["upgrade", "vehicles.json", "vehicleUpgrade"], ["pattern", "homecrafts.json", "crochetPattern"],
];
/** Lists that aren't in the Grimoire under a name of their own, each with its reason. */
export const LEFT: Record<string, string> = {
	...Object.fromEntries(["fluff-charcreationoptions", "fluff-conditionsdiseases", "fluff-languages", "fluff-optionalfeatures", "fluff-rewards", "fluff-trapshazards"].map(f => [`${f}.json`, "pictures only, without a word"])),
	...Object.fromEntries(["bestiary/foundry", "class/foundry", "foundry-actions", "foundry-feats", "foundry-items", "foundry-optionalfeatures", "foundry-psionics", "foundry-races", "foundry-rewards", "foundry-vehicles", "spells/foundry"].map(f => [`${f}.json`, "settings for another program"])),
	"spells/sources.json": "who can cast which spell, shown with each spell",
	"loot.json": "the treasure tables of the Dungeon Master's Guides and Fizban's, which stand in the chapters of those books",
	"life.json": "\"This Is Your Life\" from Xanathar's Guide, which stands in its chapters",
	"monsterfeatures.json": "a table for making monsters, which stands in the Dungeon Master's Guide",
	"msbcr.json": "a table for making monsters, which stands in the Dungeon Master's Guide",
	"generated/bookref-quick.json": "a second copy of passages from the Player's Handbook", "generated/bookref-dmscreen.json": "a second copy of passages from the books", "generated/bookref-dmscreen-index.json": "an index for the website",
	"generated/gendata-maps.json": "addresses of maps, which are pictures", "generated/gendata-nav-adventure-book-index.json": "an index for the website", "generated/gendata-spell-source-lookup.json": "who can cast which spell, shown with each spell",
	"generated/gendata-subclass-lookup.json": "an index for the website", "generated/gendata-tag-redirects.json": "an index for the website", "generated/gendata-variantrules.json": "a second copy of rules from the books",
	"changelog.json": "news of the website", "converter.json": "a tool of the website", "encounterbuilder.json": "a tool of the website", "makebrew-creature.json": "a tool of the website", "makecards.json": "a tool of the website", "renderdemo.json": "a tool of the website",
	"bestiary/template.json": "changes to a creature, already carried out on every creature that has one",
};
const LORE: [Kind, string, string, string][] = [
	["item", "fluff-items.json", "itemFluff", "item"], ["feat", "fluff-feats.json", "featFluff", "feat"], ["facility", "fluff-bastions.json", "facilityFluff", "facility"], ["object", "fluff-objects.json", "objectFluff", "object"],
	["recipe", "fluff-recipes.json", "recipeFluff", "recipe"], ["vehicle", "fluff-vehicles.json", "vehicleFluff", "vehicle"], ["pattern", "fluff-homecrafts.json", "crochetPatternFluff", "pattern"],
];

/** Lays the rest of the release beside the hero's data. Doing it twice changes nothing. */
export async function loadMore (db: Db, read: ReadJson): Promise<void> {
	if (db.all("trap").length) return;
	const [spellLore, beastLore] = await Promise.all([read("spells/fluff-index.json"), read("bestiary/fluff-index.json")]);
	const names = [...new Set([...MORE.map(m => m[1]), ...LORE.map(l => l[1])])], lore: [Kind, string, string][] = [...Object.values<string>(spellLore).map((f): [Kind, string, string] => ["spell", `spells/${f}`, "spellFluff"]), ...Object.values<string>(beastLore).map((f): [Kind, string, string] => ["creature", `bestiary/${f}`, "monsterFluff"])];
	const raw = new Map<string, any>();
	await Promise.all([...names, ...lore.map(l => l[1]), "bestiary/legendarygroups.json"].map(async f => { raw.set(f, await read(f)); }));
	if (db.all("trap").length) return;

	const lists = new Map<Kind, Ent[]>();
	for (const [kind, f, prop] of MORE) {
		const list: Ent[] = raw.get(f)[prop] ?? [];
		if (kind !== "table") resolveCopies(kind, list);
		else for (const e of list) if (/; /.test(e.name ?? "")) e._called = e.name.split("; ").slice(1).join("; ");
		// Tables cut out of the books may lack a name, or share one with another table of the same book
		for (const e of list) if (kind === "table") e.name = tableName(e);
		lists.set(kind, [...(lists.get(kind) ?? []), ...list]);
	}
	for (const [kind, list] of lists) {
		const seen = new Map<string, number>();
		if (kind === "table") for (const e of list) { const k = identity(kind, e), n = (seen.get(k) ?? 0) + 1; seen.set(k, n); if (n > 1) e._nth = n; }
		db.add(kind, list);
		for (const e of list) {
			e._line = LINE[kind]?.(e) ?? "";
			e._page = PAGE[kind]!(e, db);
		}
	}

	// Lore: what a book tells about an entry before its rules
	for (const [kind, f, prop, id] of LORE) lay(db, kind, raw.get(f)[prop] ?? [], id);
	for (const kind of ["spell", "creature"] as const) lay(db, kind, lore.filter(l => l[0] === kind).flatMap(l => raw.get(l[1])[l[2]] ?? []), kind);
	// Some creatures are only told about, such as "Archmages" as a whole. Their lore is an entry of its own
	const told = lore.filter(l => l[0] === "creature").flatMap(l => raw.get(l[1])[l[2]] ?? []).filter((f: Ent) => f.entries && !db.get("creature", identity("creature", f)));
	db.add("lore", [...new Map(told.map((f: Ent) => [identity("creature", f), {name: f.name, source: f.source, _line: "Lore", _page: f.entries} as unknown as Ent])).values()]);
	const lairs: Ent[] = raw.get("bestiary/legendarygroups.json").legendaryGroup;
	resolveCopies("legendaryGroup", lairs);
	const lair = new Map(lairs.map(l => [identity("legendaryGroup", l), l]));
	for (const c of db.all("creature")) {
		const l = c.legendaryGroup && lair.get(identity("legendaryGroup", c.legendaryGroup));
		if (l) c._lair = [...part("Lair actions", l.lairActions), ...part("Regional effects", l.regionalEffects), ...part("Mythic encounter", l.mythicEncounter)];
	}
}
function lay (db: Db, kind: Kind, list: Ent[], id: string): void {
	resolveCopies(`${kind}Fluff`, list);
	for (const f of list) { const k = `${kind}:${identity(id, f)}`; if (f.entries && !db.fluff.has(k)) db.fluff.set(k, f); }
}
function tableName (e: Ent): string {
	const n = e.name ?? e.caption;
	return e.tables?.[0]?.table ? `${n} (${/names?/i.test(n) || !e.tables[0].option ? "random table" : "names"})` : n ?? (e.parentEntity?.name ? `${e.parentEntity.name}: table` : `${e.chapter?.name ?? "Table"}: table`);
}
