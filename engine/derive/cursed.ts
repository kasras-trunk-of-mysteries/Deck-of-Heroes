// Lycanthropy and vampirism: what the Monster Manual says a character gains from them, with the creature's own traits and actions.
import {opening, parts} from "../chapters/cut.ts";
import type {Ent} from "../loader/copy.ts";
import type {Db} from "../loader/load.ts";
import {cap, num, sum, type Ability, type Src} from "../model.ts";
import {mapStrings} from "../loader/copy.ts";
import {plain} from "../text.ts";
import type {Build, Rule} from "./build.ts";
import {naturalAttack} from "./creature.ts";

const LYCANTHROPES = "player characters as lycanthropes|mm", VAMPIRES = "player characters as vampires|mm";
const rule = (uid: string, quotes: string[]): Rule => ({kind: "variantrule", uid, by: "gainCurse", quotes});
export const CURSE_RULES: Rule[] = [
	rule(LYCANTHROPES, ["The character gains the lycanthrope's speeds in non-humanoid form, damage immunities, traits, and actions that don't involve equipment.", "The character is proficient with the lycanthrope's natural attacks",
		"(DC 8 + the lycanthrope's proficiency bonus + the lycanthrope's Constitution modifier)", "For the Charge trait, the DC is 8 + the character's proficiency bonus + Strength modifier.", "For the Pounce trait, the DC is 8 + the character's proficiency bonus + Strength modifier.",
		"a +1 bonus to AC while in bear or hybrid form (from natural armor)", "based on whichever is higher of the character's Strength and Dexterity", "based on the character's Strength or Dexterity score, whichever is higher", "becomes a werewolf (see above)"]),
	rule(VAMPIRES, ["the character's Strength, Dexterity, and Constitution scores become 18 if they aren't higher", "the character gains the vampire's damage resistances, darkvision, traits, and actions", "Attack and damage rolls for the vampire's attacks are based on Strength.",
		"The save DC for Charm is 8 + the vampire's proficiency bonus + the vampire's Charisma modifier."]),
];

/** One entry for each kind of lycanthrope and vampire, put together from the rule and the creature it names. */
export function curses (db: Db): Ent[] {
	const were = db.need("variantrule", LYCANTHROPES), dead = db.need("variantrule", VAMPIRES), all = opening(were);
	const make = (name: string, creature: string, from: Ent, entries: any[], text: string, book = creature): Ent => {
		const c = db.need("creature", book);
		return {name, source: c.source, page: c.page, creature, rule: from._uid, entries, says: text} as unknown as Ent;
	};
	const kinds = parts(were).map(p => {
		const [, name, source = "MM"] = /\{@creature ([^|}]+)\|?([^|}]*)/.exec(p.name) ?? [];
		if (!name) throw new Error(`"${p.name}" names no creature`);
		const text = plain(p.entries.join(" ")), as = /becomes a werewolf/.test(text) ? "werewolf|mm" : `${name}|${source || "MM"}`.toLowerCase();
		return make(`${name} Lycanthropy`, as, were, [...p.entries, {type: "entries", name: "Every Lycanthrope", entries: all.slice(0, -1)}], as.startsWith("werewolf") && !/^Werewolf/.test(name) ? plain(parts(were).find(x => /@creature Werewolf/.test(x.name)).entries.join(" ")) : text, `${name}|${source || "MM"}`.toLowerCase());
	});
	return [...kinds, ...["Vampire Spawn", "Vampire"].map(n => make(`Vampirism: ${n}`, `${n}|mm`.toLowerCase(), dead, opening(dead), plain(opening(dead).join(" "))))];
}

/** "The character gains a Strength of 19 if his or her score isn't already higher" */
const least = (e: Ent): [Ability, number][] => {
	if (e.rule === VAMPIRES) return [["str", 18], ["dex", 18], ["con", 18]];
	const m = /gains a (Strength|Dexterity) of (\d+)/.exec(e.says);
	return m ? [[m[1] === "Strength" ? "str" : "dex", Number(m[2])]] : [];
};

export function gainCurse (b: Build, uid: string, from: string): void {
	const e = b.db.get("curse", uid);
	if (!e) return;
	const c = b.db.need("creature", e.creature), src: Src = {label: e.name, kind: "curse", uid}, vampire = e.rule === VAMPIRES;
	// Items that set a score work the same way: a score that is already higher stays
	b.setScores.push(...least(e).map(([a, n]) => ({a, n, src})));
	b.feature({uid, kind: "curse", name: e.name, ent: e, from, level: b.level, entries: e.entries});
	const part = (t: any, when?: "action" | "bonus" | "reaction"): void => {
		const name = plain(t.name).replace(/ \((?:Recharges after|\d+\/Day).*\)$/, ""), id = `${uid}#${name.toLowerCase()}`, per = /\((\d+)\/Day/.exec(t.name)?.[1], rest = /Recharges after a (Short or Long Rest|Long Rest)/i.exec(t.name)?.[1];
		const f = b.feature({uid: id, kind: "curse", name, ent: e, from, level: b.level, parent: uid, entries: t.entries, when: when ?? (/can use its action to/.test(JSON.stringify(t.entries)) ? "action" : undefined)});
		if (per || rest) b.resource(id, name, num(Number(per ?? 1), "Stat block", src), rest ?? "Long Rest", {...src, uid: id, label: name});
		// The DC in the text is the creature's. A character uses their own
		b.onFinish(() => {
			const a: Ability | null = /^(?:Charge|Pounce)/.test(name) ? "str" : /^Charm$/.test(name) ? "cha" : null;
			if (!a) return;
			const dc = b.dc(a);
			f.numbers.push({label: "Save DC", num: dc});
			f.entries = mapStrings(f.entries, s => s.replace(/\{@dc \d+\}/, `{@dc ${dc.value}}`));
		});
	};
	for (const t of c.trait ?? []) part(t);
	const gear = (t: any): boolean => /\{@atk/.test(JSON.stringify(t.entries)) && !!b.db.get("item", `${plain(t.name).replace(/ \(.*$/, "").toLowerCase()}|phb`);
	for (const t of c.action ?? []) if (!gear(t) && !/\{@atk/.test(JSON.stringify(t.entries))) part(t, "action");
	const was = {str: c.str, dex: c.dex};
	b.onFinish(() => {
		const either = /whichever is higher/.test(e.says), a: Ability = either && b.mod("dex") > b.mod("str") ? "dex" : "str";
		const p = (n: number) => Math.floor((n - 10) / 2), printed = either ? p(Math.max(was.str, was.dex)) : p(was.str);
		for (const t of c.action ?? []) if (/\{@atk/.test(JSON.stringify(t.entries)) && !gear(t)) {
			const text = mapStrings(t, s => s.replace(/\{@dc \d+\}(?= Constitution saving throw or be cursed)/, `{@dc ${b.dc("con").value}}`).replace(/(\{@h\}\d+ [^{]*? in \w+ form, or )(\d+) \(\{@damage (\d+)d(\d+) \+ (\d+)\}\)/, (all, before, _avg, n, faces, flat) => (Number(flat) === printed ? `${before}${Math.floor(Number(n) * (Number(faces) + 1) / 2) + b.mod(a)} ({@damage ${n}d${faces}${b.mod(a) < 0 ? ` - ${-b.mod(a)}` : ` + ${b.mod(a)}`}})` : all)));
			for (const at of naturalAttack(text, {hit: sum([b.modPart(a), {label: "Proficiency Bonus", value: b.pb, src}]), mod: b.modPart(a), was: printed}, src)) b.naturals.push({...at, name: plain(t.name)});
		}
		const armor = /a \+1 bonus to AC while in ([\w ]+ form)/.exec(e.says)?.[1];
		if (armor) b.acSometimes.push({label: `in ${armor}`, part: () => ({label: `Natural armor in ${armor}`, value: 1, src})});
	});
	if (vampire) b.addSense("Darkvision", Number(/darkvision (\d+)/.exec(JSON.stringify(c.senses))![1]), src);
	else {
		const swift = /^\((.+)\)$/.exec(c.speed?.walk?.condition ?? "")?.[1];
		if (swift) b.note("speed", swift, src);
	}
	const each = (l: any[], give: (type: string, when?: string) => void, key: string): void => { for (const x of l ?? []) { if (typeof x === "string") give(cap(x)); else for (const t of x[key] ?? []) give(cap(t), plain(x.note ?? "") || undefined); } };
	if (vampire) each(c.resist, (t, w) => b.addResist(t, src, w), "resist"); else each(c.immune, (t, w) => b.addDefense("immune", t, src, w), "immune");
}
