// Small tools the hand-written rules share.
import {num, sum, type Ability, type Num, type Option, type Part} from "../model.ts";
import {SKILLS, type Build, type Owner, type Rule} from "../derive/build.ts";
import {tableValue} from "../derive/classes.ts";
import {cell, hooksOf} from "../derive/derive.ts";
import type {Ent} from "../loader/copy.ts";
import {baseWeapon} from "../derive/combat.ts";
import {parseSpellFilter, spellsFor} from "../derive/spellfilter.ts";

type Extra = Omit<Rule, "kind" | "uid" | "quotes">;
/** A class feature: `cls("bard|phb", 2, "jack of all trades", [...])`. The book it is printed in only matters when it isn't the class's own. */
export const cls = (c: string, level: number, name: string, quotes: string[], r: Extra = {}, src = c.split("|")[1]): Rule => ({kind: "classFeature", uid: `${name}|${c}|${level}|${src}`, quotes, ...r});
/** A subclass feature: `sub("fighter|phb", "samurai|xge", 7, "elegant courtier", [...])`. */
export const sub = (c: string, s: string, level: number, name: string, quotes: string[], r: Extra = {}, src = s.split("|")[1]): Rule => ({kind: "subclassFeature", uid: `${name}|${c}|${s}|${level}|${src}`, quotes, ...r});
export const feat = (uid: string, quotes: string[], r: Extra = {}): Rule => ({kind: "feat", uid, quotes, ...r});
export const option = (uid: string, quotes: string[], r: Extra = {}): Rule => ({kind: "optionalfeature", uid, quotes, ...r});
export const trait = (uid: string, quotes: string[], r: Extra = {}): Rule => ({kind: "species", uid, quotes, ...r});

/** "Choose one of the following benefits", where each benefit does something of its own on the sheet: `[id, name, what it says, what it does]`. */
export function askOne (b: Build, o: Owner, id: string, title: string, ask: string, list: [string, string, string, () => void][], swap?: string, optional?: boolean): string | undefined {
	const [got] = b.pick({id: `${o.id}:${id}`, kind: "option", title, ask, count: 1, options: list.map(([id, label, note]) => ({id, label, note})), owner: o, optional, swap: swap ? {count: 1, when: "rest", quote: swap} : undefined});
	list.find(([id]) => id === got)?.[3]();
	return got;
}
/** "One skill or tool of your choice", in one list. With `languages`, those stand in it too. */
export function askSkillOrTool (b: Build, o: Owner, id: string, title: string, ask: string, count: number, more: {swap?: string; optional?: boolean; languages?: boolean} = {}): void {
	b.defer(25, () => {
		const options: Option[] = [
			...b.skillOptions(Object.keys(SKILLS)).map(x => ({...x, id: `skill:${x.id}`})), ...b.toolOptions(b.toolList()).map(x => ({...x, id: `tool:${x.id}`, note: "Tool"})),
			...(more.languages ? b.db.all("language").filter(l => l.source === b.coreSource.toUpperCase()).map(l => ({id: `language:${l.name}`, label: l.name, note: "Language", kind: "language" as const, uid: l._uid, blocked: b.languages.has(l.name.toLowerCase()) ? "You already know this" : undefined})) : []),
		];
		for (const got of b.pick({id: `${o.id}:${id}`, kind: "skillOrTool", title, ask, count, options, owner: o, optional: more.optional, swap: more.swap ? {count, when: "rest", quote: more.swap} : undefined})) {
			const name = got.slice(got.indexOf(":") + 1);
			got.startsWith("skill:") ? b.trainSkill(name, o.src) : got.startsWith("tool:") ? b.trainTool(b.toolUid(name), o.src) : b.addLanguage(name, o.src);
		}
	});
}
export const pbPart = (b: Build): Part => ({label: "Proficiency Bonus", value: b.pb});
export const level = (b: Build, o: Owner): number => b.clsLevel(o);
/** A number that steps up at certain levels: `steps(b, o, [[1, 2], [6, 3]])`. */
export function steps (b: Build, o: Owner, by: [number, number][]): Num {
	const l = level(b, o);
	const [at, n] = by.filter(([x]) => x <= l).at(-1) ?? by[0];
	return num(n, `Level ${at}${at < l ? " and up" : ""}`, o.src);
}
export const die = (b: Build, o: Owner, by: [number, string][]): string => (by.filter(([x]) => x <= level(b, o)).at(-1) ?? by[0])[1];
/** The class table's own number for this level. */
export function column (b: Build, o: Owner, label: string): Num {
	const c = b.db.need("class", o.cls!);
	const v = cell(tableValue(c.classTableGroups, new RegExp(`^${label}$`), level(b, o)));
	return num(/unlimited/i.test(v) ? 99 : Number(/\d+/.exec(v)?.[0] ?? 0), `${c.name} ${level(b, o)}, ${label} column`, o.src);
}
export const columnText = (b: Build, o: Owner, label: string): string => cell(tableValue(b.db.need("class", o.cls!).classTableGroups, new RegExp(`^${label}$`), level(b, o)));
/** An ability modifier that never counts as less than 1. */
export const least1 = (b: Build, a: Ability): Num => (b.mod(a) < 1 ? num(1, "At least one") : sum([b.modPart(a)]));
export const plus = (label: string, ...parts: Part[]) => ({label, num: sum(parts), plus: true});
export const levelPart = (b: Build, o: Owner, times = 1): Part => ({label: `${times === 1 ? "" : `${times} × `}${o.cls ? b.db.need("class", o.cls).name : "Character"} level ${level(b, o)}`, value: level(b, o) * times});
export const hooks = (b: Build) => hooksOf.get(b)!;
export const prop = (i: Ent, p: string): boolean => (i.property || []).some((x: any) => String(x.uid ?? x).split("|")[0] === p);
export const isMelee = (i: Ent): boolean => String(i.type).split("|")[0] === "M" || !!i.dmg1 && !isRanged(i);
/** "quarterstaff" for the plain weapon and for everything magic made from it. */
export const weaponName = (i: Ent): string => baseWeapon(i).split("|")[0];
export const isRanged = (i: Ent): boolean => String(i.type).split("|")[0] === "R";
/** "Whenever you gain a sorcerer level, you can replace one spell you gained from this feature": the spells it gave, each swappable for one of the same level. */
export function swapGranted (b: Build, o: Owner, schools: string[], lists: string[]): void {
	b.defer(40, () => {
		const mine = b.spells.filter(s => s.from.uid === b.char.picks[`${o.cls}:subclass`]?.[0] && s.ent.level > 0 && s.how === "always");
		const swaps = level(b, o) - 1;
		let used = 0;
		for (const l of [...new Set(mine.map(s => s.ent.level as number))]) {
			const own = mine.filter(s => s.ent.level === l), had = own.map(s => s.uid);
			const id = `${o.id}:swap${l}`, now = b.char.picks[id] ?? had;
			const changed = now.filter(u => !had.includes(u)).length;
			const pool = spellsFor(b.db, [parseSpellFilter(`level=${l}|school=${schools.join(";")}|class=${lists.join(";")}`)], b.edition, b.allowed).filter(s => !had.includes(s._uid));
			const options = b.spellOptions([...own.map(s => s.ent), ...pool], uid => (!had.includes(uid) && !now.includes(uid) && used + changed >= swaps ? `One swap for each level after the first, and all ${swaps} are used` : undefined));
			const got = b.pick({id, kind: "spell", title: `${o.src.label}: level ${l}`, ask: `These ${own.length} come with your subclass. Each time you gain a level you may trade one for another of the same level.`, count: own.length, options, owner: o, step: "spells", optional: true, fallback: had});
			used += got.filter(u => !had.includes(u)).length;
			b.spells = b.spells.filter(s => !own.includes(s) || got.includes(s.uid));
			for (const u of got) if (!had.includes(u)) b.addSpell({uid: u, how: "always", ability: own[0].ability, from: own[0].from});
		}
	});
}
/** Advantage, always on or with the condition named. */
export const adv = (b: Build, o: Owner, on: string[], text = "Advantage"): void => { for (const x of on) b.note(x, text, o.src); };
