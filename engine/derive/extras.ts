// Things a Dungeon Master gives beyond the rules: gear, charms, blessings, dark gifts, an extra feat, training, a skill, a spell.
import {plain} from "../text.ts";
import type {Db, Kind} from "../loader/load.ts";
import type {Ent} from "../loader/copy.ts";
import {ABILITIES, ABILITY_NAME, cap, type Ability, type Option, type Src} from "../model.ts";
import {gainOption} from "./classes.ts";
import {gainCurse} from "./cursed.ts";
import {gainFeat, printed} from "./feats.ts";
import {SKILLS, type Build, type Owner} from "./build.ts";
import {isMagic} from "./magic.ts";
import {DAMAGE_TYPES} from "./readers.ts";

/** What can be given, with the heading it is listed under. */
export const EXTRA_KINDS: [kind: string, title: string][] = [
	["gear", "Weapons, armor and gear"], ["magic", "Magic items"], ["weapon", "Proficiency with weapons"], ["tool", "Proficiency with tools"], ["armor", "Armor training"],
	["reward", "Charms, blessings and boons"], ["charoption", "Supernatural gifts and secrets"], ["feat", "Feats"], ["curse", "Lycanthropy and vampirism"], ["optionalfeature", "Class options"], ["spell", "Spells"],
	["skill", "Skills"], ["expert", "Expertise"], ["save", "Saving throws"], ["language", "Languages"], ["resist", "Resistances"],
];
const ARMOR: Record<string, string> = {light: "Light armor", medium: "Medium armor", heavy: "Heavy armor", shield: "Shields"};
const WEAPON: Record<string, string> = {simple: "Simple weapons", martial: "Martial weapons", firearms: "Firearms", improvised: "Improvised weapons"};
/** Vehicles have no line of their own among the tools, but backgrounds teach them all the same. */
const VEHICLES = ["land", "water", "air", "space"].map(v => `vehicles (${v})`);
const split = (key: string): [string, string] => [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];

export function extraName (db: Db, key: string): string {
	const [kind, id] = split(key);
	switch (kind) {
		case "skill": return `${cap(id)} proficiency`;
		case "expert": return `Expertise in ${cap(id)}`;
		case "save": return `${ABILITY_NAME[id as Ability]} saving throws`;
		case "armor": return ARMOR[id];
		case "weapon": return WEAPON[id] ?? `${db.get("item", id)?.name ?? cap(id.split("|")[0])} proficiency`;
		case "resist": return `Resistance to ${id}`;
		case "tool": return `${db.get("item", id)?.name ?? cap(id.split("|")[0])} proficiency`;
		case "item": return db.get("item", id)?.name ?? cap(id.split("|")[0]);
		default: { const e = db.get(kind as Kind, id); return e ? printed(e) : cap(id.split("|")[0]); }
	}
}
/** Everything that can be given of one kind. Its id is what `Character.extras` stores. */
export function extraList (db: Db, kind: string, shut: (e: Ent) => boolean, newer: boolean): Option[] {
	const plainly = (ids: string[]): Option[] => ids.map(i => ({id: `${kind}:${i}`, label: extraName(db, `${kind}:${i}`)}));
	const entries = (k: Kind, list = db.all(k), id = (e: Ent) => e._uid): Option[] => list.filter(e => !shut(e)).map(e => ({id: `${kind}:${id(e)}`, label: printed(e), kind: k, uid: e._uid, book: db.bookName(e.source)})).sort((x, y) => x.label.localeCompare(y.label));
	const core = newer ? "XPHB" : "PHB";
	switch (kind) {
		case "skill": case "expert": return Object.keys(SKILLS).map(s => ({id: `${kind}:${s}`, label: cap(s), kind: "skill" as const, uid: `${s}|${core}`.toLowerCase()}));
		case "save": return plainly(ABILITIES);
		case "armor": return plainly(Object.keys(ARMOR));
		case "weapon": {
			const all = db.all("item").filter(i => (i._isBase || i._mine) && i.weapon && !shut(i)), named = new Map<string, Ent>();
			// The same weapon stands in several books: the hero's own Player's Handbook comes first
			for (const i of [...all.filter(i => i.source === core), ...all.filter(i => i.source !== core)]) if (!named.has(i.name)) named.set(i.name, i);
			return [...Object.keys(WEAPON).map(w => ({id: `weapon:${w}`, label: WEAPON[w], note: "all of them"})), ...[...named.values()].map(i => ({id: `weapon:${i._uid}`, label: i.name as string, note: i.weaponCategory ? `${i.weaponCategory} weapon` : undefined, kind: "item" as const, uid: i._uid as string})).sort((x, y) => x.label.localeCompare(y.label))];
		}
		case "resist": return plainly(DAMAGE_TYPES.map(cap));
		case "tool": return [...entries("item", db.all("item").filter(i => (i.source === core || i._mine) && !i._isGroup && /^(AT|INS|GS|T)(\||$)/.test(i.type || ""))), ...VEHICLES.map(v => ({id: `tool:${v}|${core.toLowerCase()}`, label: cap(v)}))];
		// Things for the pack. They are kept there, not among the gifts
		case "gear": case "magic": return db.all("item").filter(i => !i._isGroup && !i._isVariant && !i.type?.startsWith("$") && isMagic(i) === (kind === "magic") && (kind === "magic" || i.source === core || !db.get("item", `${i.name}|${core}`.toLowerCase())) && !shut(i))
			.map(i => ({id: `item:${i._uid}`, label: i.name as string, note: kind === "magic" ? cap(i.rarity) : undefined, kind: "item" as const, uid: i._uid as string, book: db.bookName(i.source)})).sort((x, y) => x.label.localeCompare(y.label));
		// An answer of one's own belongs to its question
		case "charoption": return entries("charoption", db.all("charoption").filter(e => !e.optionType?.includes("OWN")));
		default: return entries(kind as Kind);
	}
}

/** Some charms say in words alone which ability their spell uses: "using your Intelligence, Wisdom, or Charisma as the spellcasting ability (your choice)". */
function spellWords (e: Ent): Ent {
	if (!e.additionalSpells || e.additionalSpells.some((g: any) => g.ability)) return e;
	const t = plain(JSON.stringify(e.entries ?? ""));
	const ability = /Intelligence, Wisdom, or Charisma (?:as the spellcasting ability|\(your choice)/.test(t) ? {choose: ["int", "wis", "cha"]} : /using your Intelligence as the spellcasting ability/.test(t) ? "int" : null;
	return ability ? {...e, additionalSpells: e.additionalSpells.map((g: any) => ({...g, ability}))} : e;
}

const GIVER = "Given by your DM";
/** A charm, blessing, supernatural gift or secret. */
export function gainGift (b: Build, kind: "reward" | "charoption", uid: string, at: Omit<Owner, "ent" | "src">): void {
	const e = b.db.get(kind, uid);
	if (!e) return;
	const o: Owner = {...at, ent: e, src: {label: e.name, kind, uid}};
	const rule = b.rules.get(`${kind}:${uid}`);
	b.feature({uid, kind, name: e.name, ent: e, from: at.from, level: b.level, entries: e.entries ?? []});
	b.fields(spellWords(e), o, rule?.replaces);
	const read = b.read(o, e, e.entries, rule);
	rule?.gain?.(b, o);
	read.gain();
	const dc = Number(/save DC (\d+)/.exec(plain(JSON.stringify(e.entries ?? "")))?.[1] ?? 0);
	if (dc) for (const s of b.spells) if (s.from === o.src) s.dc = dc;
	b.onFinish(() => b.finishOwner(o, rule));
}
export function gainExtras (b: Build): void {
	for (const key of b.char.extras ?? []) {
		const [kind, id] = split(key);
		const at = {id: `dm:${key}`, step: "features" as const, level: b.level, cls: undefined, from: GIVER};
		const given: Src = {label: GIVER};
		switch (kind) {
			case "feat": if (b.db.get("feat", id)) gainFeat(b, id, at); break;
			case "optionalfeature": if (b.db.get("optionalfeature", id)) gainOption(b, id, at, GIVER); break;
			case "reward": case "charoption": gainGift(b, kind, id, at); break;
			case "curse": gainCurse(b, id, GIVER); break;
			case "spell": { const s = b.db.get("spell", id); if (s) b.onFinish(() => b.addSpell({uid: id, how: s.level ? "always" : "cantrip", ability: b.casters[0]?.ability ?? null, caster: b.casters[0]?.id, from: given})); break; }
			case "skill": b.trainSkill(id, given); break;
			case "expert": b.trainSkill(id, given); b.defer(1, () => b.expertSkill(id, given)); break;
			case "save": b.saves.set(id as Ability, b.saves.get(id as Ability) ?? given); break;
			case "tool": b.trainTool(id, given); break;
			case "language": { const l = b.db.get("language", id); if (l) b.addLanguage(l.name, given); break; }
			case "armor": b.trainArmor(id, given); break;
			case "weapon": b.trainWeapon(id, WEAPON[id] ?? b.db.get("item", id)?.name ?? cap(id.split("|")[0]), given); break;
			case "resist": b.addResist(id, given); break;
		}
	}
}
