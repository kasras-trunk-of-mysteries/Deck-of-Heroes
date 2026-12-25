// "Customizing Your Origin" from Tasha's Cauldron of Everything: a 2014 species whose increases, languages and proficiencies the player moves. Off unless the table uses it.
import {ABILITIES, ABILITY_NAME, cap, signed, type Ability, type Option} from "../model.ts";
import type {Ent} from "../loader/copy.ts";
import {SKILLS, type Build, type Owner} from "./build.ts";

/** "a language from the following list" */
const LANGUAGES = ["abyssal", "celestial", "common", "deep speech", "draconic", "dwarvish", "elvish", "giant", "gnomish", "goblin", "halfling", "infernal", "orc", "primordial", "sylvan", "undercommon"];
const free = (from: string[], of: number): boolean => from.length >= of;

/** Asks what to swap, asks for the replacements, and returns the species without what was given up. */
export function ownOrigin (b: Build, e: Ent, o: Owner, skip: string[]): Ent {
	if (!b.char.table?.origin || b.edition !== "2014" || !e.ability || skip.includes("ability")) return e;
	const has = (f: string): any => (skip.includes(f) || e[f]?.length !== 1 ? undefined : {...e[f][0]});
	const own: Owner = {...o, id: "sp:own"}, out: Ent = {...e};
	const options: Option[] = [], give = new Map<string, () => void>();
	const offer = (id: string, label: string, note: string, act: () => void) => { options.push({id, label, note}); give.set(id, act); };

	// "take any ability score increase you gain in your race or subrace and apply it to an ability score of your choice. If you gain more than one increase, you can't apply those increases to the same ability score"
	const rises = (a: any): number[] => [...ABILITIES.filter(k => a[k] > 0).map(k => a[k]), ...(a.choose?.weighted?.weights ?? (a.choose ? Array(a.choose.count ?? 1).fill(a.choose.amount ?? 1) : []))].sort((x, y) => y - x);
	const bound = (a: any): boolean => ABILITIES.some(k => a[k] > 0) || (a.choose && !free(a.choose.weighted?.from ?? a.choose.from, ABILITIES.length));
	if (e.ability.some(bound) && !b.counted(o.src)) {
		const now = e.ability.length === 1 ? ABILITIES.filter(k => e.ability[0][k] > 0).map(k => `${ABILITY_NAME[k]} ${signed(e.ability[0][k])}`).join(", ") : "";
		offer("ability", "Ability score increases", now, () => {
			const lists = e.ability.map((a: any) => ({...Object.fromEntries(ABILITIES.filter(k => a[k] < 0).map(k => [k, a[k]])), choose: {weighted: {from: [...ABILITIES], weights: rises(a)}}}));
			b.abilityField(lists.filter((x: any, i: number) => lists.findIndex((y: any) => JSON.stringify(y) === JSON.stringify(x)) === i), own);
			o.ability ??= own.ability as Ability | undefined;
			delete out.ability;
		});
	}

	// "you may replace each language in your Languages trait with a language from the following list"
	let languages = 0;
	const l = has("languageProficiencies");
	for (const k of Object.keys(l ?? {})) if (l[k] === true && k !== "other") offer(`language:${k}`, cap(k), "Language", () => { delete l[k]; out.languageProficiencies = [l]; languages++; });

	// "Skill: Skill"
	let skills = 0;
	const s = has("skillProficiencies");
	for (const k of Object.keys(s ?? {})) {
		if (s[k] === true) offer(`skill:${k}`, cap(k), "Skill", () => { delete s[k]; out.skillProficiencies = [s]; skills++; });
		else if (k === "choose" && !free(s[k].from, Object.keys(SKILLS).length)) offer("skill:choose", `The choice of ${s[k].from.map(cap).join(", ")}`, "Skill", () => { skills += s[k].count ?? 1; delete s[k]; out.skillProficiencies = [s]; });
	}

	// "Armor: Simple/martial weapon or tool", "Martial weapon: Simple/martial weapon or tool", "Simple weapon: Simple weapon or tool", "Tool: Tool or simple weapon"
	let any = 0, simple = 0;
	const a = has("armorProficiencies");
	for (const k of Object.keys(a ?? {})) if (a[k] === true) offer(`armor:${k}`, k === "shield" ? "Shields" : `${cap(k)} armor`, "Armor", () => { delete a[k]; out.armorProficiencies = [a]; any++; });
	const w = has("weaponProficiencies");
	for (const k of Object.keys(w ?? {})) {
		const item = w[k] === true ? b.db.get("item", k) : undefined;
		if (item) offer(`weapon:${k}`, item.name, `${cap(item.weaponCategory)} weapon`, () => { delete w[k]; out.weaponProficiencies = [w]; item.weaponCategory === "simple" ? simple++ : any++; });
		else if (k === "choose" && /martial/.test(w[k].fromFilter ?? "")) offer("weapon:choose", `The choice of ${w[k].count ?? 1} martial weapons`, "Martial weapon", () => { any += w[k].count ?? 1; delete w[k]; out.weaponProficiencies = [w]; });
	}
	const t = has("toolProficiencies");
	for (const k of Object.keys(t ?? {})) {
		if (t[k] === true) offer(`tool:${k}`, cap(k), "Tool", () => { delete t[k]; out.toolProficiencies = [t]; simple++; });
		else offer(`tool:${k.toLowerCase()}`, k === "choose" ? `The choice of ${t[k].from.map((x: string) => cap(x.split("|")[0])).join(", ")}` : "The tool you choose", "Tool", () => { simple += k === "choose" ? t[k].count ?? 1 : t[k]; delete t[k]; out.toolProficiencies = [t]; });
	}
	if (!options.length) return e;

	const got = b.pick({
		id: own.id, kind: "option", title: `${o.src.label}: an origin of your own`, count: options.length, options, owner: o, optional: true,
		ask: "Mark what your hero should not have from their people. You choose something else for each. Leave everything unmarked to keep the species as printed.",
	});
	for (const id of got) give.get(id)!();
	if (languages) b.askLanguage("sp:own:language", ["standard", "exotic"], languages, own, {title: `${o.src.label}: other languages`}, LANGUAGES);
	if (skills) b.askProf("sp:own:skill", "skill", Object.keys(SKILLS), skills, own);
	for (const [id, n, all] of [["sp:own:training", any, true], ["sp:own:training2", simple, false]] as const) if (n) b.defer(23, () => {
		const weapons = [...b.weaponsBy("type=simple weapon"), ...(all ? b.weaponsBy("type=martial weapon") : [])];
		const list: Option[] = [
			...weapons.map(i => ({id: i._uid, label: i.name, note: `${cap(i.weaponCategory)} weapon`, kind: "item" as const, uid: i._uid, blocked: b.knowsWeapon(i) ? "You are already proficient with it" : undefined})),
			...b.toolOptions(b.toolList()).map(x => ({...x, id: x.uid!, note: "Tool"})),
		];
		const what = `${n === 1 ? "one" : n} ${all ? "" : "simple "}${n === 1 ? "weapon or tool" : "weapons or tools"}`;
		for (const u of b.pick({id, kind: "tool", title: `${o.src.label}: ${all ? "weapons or tools" : "simple weapons or tools"}`, ask: `Choose ${what} to be proficient with instead.`, count: n, options: list, owner: own})) {
			const i = b.db.need("item", u);
			i.weapon ? b.trainWeapon(u, i.name, o.src) : b.trainTool(u, o.src);
		}
	});
	return out;
}
