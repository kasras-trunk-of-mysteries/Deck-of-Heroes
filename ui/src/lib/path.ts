// The order decisions are made in. Worked out fresh from the character each time, so new choices slot in by themselves.
import {ABILITIES, extrasOf, type Character, type Choice, type Sheet} from "../../../engine/index.ts";

export const GROUPS = ["Class", "Species", "Background", "Abilities", "Training", "Spells", "Gear", "Bastion", "Name"] as const;
export type Group = (typeof GROUPS)[number];
export type View = "class" | "level" | "species" | "background" | "abilities" | "raise" | "cards" | "book" | "shop" | "finish" | "hp" | "gained";
/** `offer`: nothing has to be chosen here, but the player should hear of it once. */
export interface Stop { id: string; group: Group; view: View; title: string; done: boolean; offer?: boolean; choice?: Choice }

/** Choices small enough, and different enough, to lie on the table as cards. The rest open as a book. */
const AS_CARDS = new Set(["subclass", "lineage", "size", "gear"]);
export const viewOf = (c: Choice): View =>
	c.kind === "points" || (c.kind === "ability" && /:ability\d*$/.test(c.id)) ? "raise"
		: AS_CARDS.has(c.kind) && !c.id.endsWith(":kind") ? "cards"
			: "book";

/** How many can really be taken: a hero who already has nearly everything on a list may find less than the rules give. */
export const mostOf = (c: Choice): number => (c.kind === "points" ? c.count : Math.min(c.count, c.options.filter(o => !o.blocked || c.picked.includes(o.id)).length));
/** What the Dungeon Master gives on top may stay unused. */
export const choiceDone = (c: Choice): boolean => !!c.optional || c.picked.length >= Math.min(mostOf(c), c.given);

const GROUP_OF: Record<Choice["step"], Group> = {class: "Training", species: "Species", background: "Background", abilities: "Abilities", languages: "Training", features: "Training", spells: "Spells", gear: "Gear", bastion: "Bastion"};
const stopFor = (c: Choice, group: Group): Stop => ({id: c.id, group, view: viewOf(c), title: c.title, done: choiceDone(c), offer: !!c.optional && !c.picked.length, choice: c});

export function buildPath (c: Character, s: Sheet): Stop[] {
	const out: Stop[] = [{id: "class", group: "Class", view: "class", title: "Class", done: c.levels.length > 0}];
	if (c.levels.length) out.push({id: "level", group: "Class", view: "level", title: "Level", done: !!c.sealed?.includes("level")});
	const side = s.choices.find(x => x.id.endsWith("sidekick|tce:creature"));
	if (side) {
		// A sidekick is a creature already, so nobody asks for its species, background or scores. The creature comes first, since its Hit Dice decide the rest
		out.splice(1, 0, stopFor(side, "Class"));
		const rest = (x: Choice["step"]) => s.choices.filter(c => c.step === x && c !== side).map(c => stopFor(c, GROUP_OF[x]));
		for (const x of ["class", "features", "languages", "spells", "gear", "species", "background"] as const) out.push(...rest(x));
		out.push({id: "shop", group: "Gear", view: "shop", title: "Gear", done: !!c.sealed?.includes("shop")}, {id: "finish", group: "Name", view: "finish", title: "Name", done: !!c.name.trim()});
		return out;
	}
	const boost = s.choices.filter(x => x.id === "bg:ability"), world = s.choices.filter(x => x.id === "world");
	if (c.levels.length) out.push(...world.map(x => stopFor(x, "Class")));
	const of = (step: Choice["step"]) => s.choices.filter(x => x.step === step && !boost.includes(x) && !world.includes(x)).map(x => stopFor(x, GROUP_OF[step]));
	out.push({id: "species", group: "Species", view: "species", title: "Species", done: !!s.species}, ...of("species"));
	out.push({id: "background", group: "Background", view: "background", title: "Background", done: !!s.background}, ...of("background"));
	out.push({id: "abilities", group: "Abilities", view: "abilities", title: "Ability scores", done: [...ABILITIES, ...extrasOf(c)].every(a => c.abilities.scores[a] != null)}, ...boost.map(x => stopFor(x, "Abilities")));
	out.push(...of("class"), ...of("features"), ...of("languages"), ...of("spells"), ...of("gear"));
	if (c.levels.length) out.push({id: "shop", group: "Gear", view: "shop", title: "Gear", done: !!c.sealed?.includes("shop")});
	// The seal of the Bastion only stays for a table that plays with one
	const none = c.picks.bastion?.[0] === "no";
	out.push(...of("bastion").map(x => (none ? {...x, group: "Training" as const} : x)));
	out.push({id: "finish", group: "Name", view: "finish", title: "Name", done: !!c.name.trim()});
	return out;
}

/** What a new level brings: Hit Points first, then new picks, then the swaps the rules allow. */
export interface Rise { from: number; before: Record<string, string[]>; counts: Record<string, number> }
export function risePath (c: Character, s: Sheet, r: Rise): Stop[] {
	// New spells that come already filled in, and may be traded for others, are left for the sheet to mention
	const grown = s.choices.filter(x => x.count > (r.counts[x.id] ?? 0) && !(x.optional && !(x.id in r.counts) && x.picked.length));
	const swaps = s.choices.filter(x => x.swap?.when === "level" && !grown.includes(x) && r.before[x.id]?.length);
	return [
		{id: "hp", group: "Class", view: "hp", title: "Hit Points", done: !!c.sealed?.includes(`hp${s.level}`)},
		...grown.map(x => stopFor(x, GROUP_OF[x.step])),
		...swaps.map(x => stopFor(x, GROUP_OF[x.step])),
		{id: "gained", group: "Name", view: "gained", title: `Level ${s.level}`, done: false},
	];
}

/** Picks that must stay, because the rules only let some of them change. Null when everything is still free. */
export function kept (choice: Choice, before: string[] | undefined, mode: "level" | "rest" | null, all: Choice[], beforeAll: Record<string, string[]>): {locked: boolean; left: number} {
	if (!mode || !before?.length) return {locked: false, left: Infinity};
	const s = choice.swap;
	if (!s || s.when !== mode) return {locked: true, left: 0};
	// "One of the spells you chose for this feat" is one swap for all of that feat's lists together
	const family = all.filter(x => x.swap?.quote === s.quote && x.from.uid === choice.from.uid);
	const used = family.reduce((n, x) => n + (beforeAll[x.id] ?? []).filter(id => !x.picked.includes(id)).length, 0);
	return {locked: true, left: Math.max(0, s.count - used)};
}
