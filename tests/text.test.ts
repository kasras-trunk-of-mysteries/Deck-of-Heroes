// Nothing the book says may get lost on its way to the screen.
// Every string in the raw data is looked up in the page the player reads. The walk below knows nothing about how pages are drawn.
import {render} from "svelte/server";
import {beforeAll, describe, expect, it} from "vitest";
import {plain, type Db, type Ent, type Kind} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {game} from "../ui/src/lib/game.svelte.ts";
import {prerequisite} from "../ui/src/lib/facts.ts";
import {classUid, optionUid, subclassUid} from "../ui/src/lib/refs.ts";
import Reading from "../ui/src/text/Reading.svelte";

/** Keys that hold layout or addresses, never words for the reader. Any key not listed here counts as text. */
const LAYOUT = new Set(["type", "style", "colStyles", "rowStyles", "source", "page", "id", "tag", "data", "href", "width", "height", "isStriped", "roll", "alternateNames", "srd", "srd52", "basicRules", "basicRules2024", "displayName", "collapsible", "columns"]);
const REF: Record<string, [Kind, string, (r: string) => string]> = {
	refClassFeature: ["classFeature", "classFeature", classUid], refSubclassFeature: ["subclassFeature", "subclassFeature", subclassUid],
	refOptionalfeature: ["optionalfeature", "optionalfeature", optionUid], refFeat: ["feat", "feat", optionUid],
};

const tight = (s: string): string => s.replace(/[\s\u00a0]+/g, "");
const NAMED: Record<string, string> = {amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " "};
const words = (html: string): string => tight(html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, "").replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (_, d, x, n) => (d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : NAMED[n] ?? "?")));

function leaves (db: Db, x: any, out: string[] = []): string[] {
	if (typeof x === "string" || typeof x === "number") { const t = plain(String(x)); if (t) out.push(t); } else if (Array.isArray(x)) for (const y of x) leaves(db, y, out);
	else if (x && typeof x === "object") {
		if (x.type === "image" || x.type === "gallery") return out;
		if (REF[x.type]) { const [kind, key, uid] = REF[x.type]; const e = db.need(kind, uid(x[key])); out.push(e.name); return leaves(db, e.entries, out); }
		for (const [k, v] of Object.entries(x)) if (!LAYOUT.has(k)) leaves(db, v, out);
	}
	return out;
}
const TEXT = ["entries", "entriesHigherLevel", "additionalEntries"];

let db: Db;
beforeAll(async () => { db = await getDb(); game.db = db; });

function lost (kind: Kind, e: Ent): string[] {
	const page = words(render(Reading, {props: {kind, uid: e._uid}}).body);
	const say = TEXT.flatMap(k => leaves(db, e[k]));
	const fluff = db.fluff.get(`${kind}:${e._uid}`);
	if (fluff && ["class", "subclass", "species", "background"].includes(kind)) say.push(...leaves(db, fluff.entries));
	// "Elf; High Elf Lineage" is the data's way of writing a variant, not the book's
	const name = String(e.name ?? e.entries[0].name).split(/; ?/);
	return [...new Set([...name, ...say].filter(s => !page.includes(tight(s))))];
}

const KINDS: Kind[] = ["class", "subclass", "classFeature", "subclassFeature", "species", "background", "feat", "optionalfeature", "spell", "item", "itemProperty", "itemMastery", "language", "skill", "sense", "condition", "disease", "status", "action", "variantrule"];

/** Every other field an entry can have, and where the player meets it. A field missing here fails the test, so nothing new slips by. */
const FIELDS: Record<string, string> = {
	page: "primaryAbility hd proficiency startingProficiencies startingEquipment classTableGroups subclassTableGroups classFeatures subclassFeatures creatureTypes size speed sizeEntry category prerequisite level school time range components duration meta type weight weightNote value crew vehAc vehHp vehSpeed vehDmgThresh capPassenger capCargo carryingCapacity packContents property mastery dmg1 dmg2 dmgType ammoType ac strength stealth items focus origin script dialects",
	"in the entry's own words too": "darkvision resist senses skillProficiencies toolProficiencies armorProficiencies weaponProficiencies savingThrowProficiencies skillToolLanguageProficiencies expertise feats additionalSpells ability consumes containerCapacity light poison scalingLevelDice damageInflict savingThrow conditionInflict affectsCreatureType damageResist damageVulnerable damageImmune conditionImmune spellAttack abilityCheck group scfType repeatable optionalfeatureProgression featProgression itemMasteries itemMasteriesProgression spellcastingAbility casterProgression preparedSpellsProgression preparedSpellsChange cantripProgression spellsKnownProgressionFixed spellsKnownProgressionFixedByLevel spellsKnownProgressionFixedAllowLowerLevel",
	"on the class page, as a second class": "multiclassing",
	"the data's own bookkeeping": "name source page edition srd srd52 basicRules basicRules2024 freeRules2024 referenceSources otherSources additionalSources reprintedAs hasFluff hasFluffImages alias header subclassShortName subclassSource shortName className classSource subclassTitle featureType ruleType abbreviation template rarity weaponCategory weapon armor sword axe club dagger hammer mace spear lance rapier polearm staff bow crossbow firearm arrow bolt needleBlowgun bulletSling bulletFirearm seeAlsoAction seeAlsoVehicle repeatableHidden soundClip miscTags areaTags traitTags languageTags attachedSpells additionalEntries entries entriesHigherLevel fluff foundrySystem",
};
it("the page of every class opens, sidekicks and all", () => {
	for (const k of ["class", "subclass"] as const) for (const e of db.all(k)) expect(words(render(Reading, {props: {kind: k, uid: e._uid}}).body), e._uid).toContain(tight(e.name));
});

it("every data field is shown or accounted for", () => {
	const known = new Set(Object.values(FIELDS).join(" ").split(" "));
	const odd = new Map<string, string>();
	for (const kind of KINDS) for (const e of db.all(kind)) if (e.source === "XPHB") for (const k of Object.keys(e)) if (!k.startsWith("_") && !known.has(k)) odd.set(`${kind}.${k}`, `${e.name}: ${JSON.stringify(e[k]).slice(0, 120)}`);
	expect(Object.fromEntries(odd)).toEqual({});
});
it("every prerequisite is spelled out in full", () => {
	for (const kind of ["feat", "optionalfeature"] as Kind[]) for (const e of db.all(kind)) if (e.source === "XPHB") for (const p of e.prerequisite ?? []) for (const [k, v] of Object.entries(p)) expect(prerequisite({prerequisite: [{[k]: v}]} as any), `${e.name}: ${k}`).not.toBe("");
});

describe("the page shows every word of the Player's Handbook entry", () => {
	for (const kind of KINDS) it(kind, () => {
		const all = db.all(kind).filter(e => e.source === "XPHB");
		expect(Object.fromEntries(all.map(e => [e._uid, (() => { try { return lost(kind, e); } catch (x) { return [`BROKEN ${(x as Error).message.split("\n")[0]}`]; } })()]).filter(r => r[1].length))).toEqual({});
	});
});

it("links and markings print the words of the book, not the address behind them", () => {
	const says: [string, string][] = [
		["{@subclass Alchemist|Artificer|EFA|EFA}", "Alchemist"], ["{@subclass Berserker|Barbarian|XPHB|XPHB|Berserker's}", "Berserker's"], ["{@class Cleric|PHB|War|War}", "War"],
		["{@d20 8} to hit", "+8 to hit"], ["{@d20 1d20+5}", "1d20+5"], ["{@area B13|04d}", "area B13"], ["{@area Chapter 1|004|x}", "Chapter 1"], ["{@ability int 12}", "12 (+1)"], ["{@ability str 7}", "7 (−2)"],
	];
	for (const [tagged, want] of says) expect(plain(tagged)).toBe(want);
});
