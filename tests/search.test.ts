// The search must find what was meant: typos, half words, missing spaces, initials. Tried against every name in the rules.
import {beforeAll, expect, it} from "vitest";
import type {Db, Ent} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {score, search, tidy} from "../ui/src/lib/search.ts";

let db: Db;
beforeAll(async () => { db = await getDb(); });
const find = (typed: string, kind: "spell" | "species" | "feat" | "item" | "subclass" = "spell"): string[] => search<Ent>(typed, db.all(kind).filter(e => !e._versionBase), e => e.name).hits.map(e => e.name);

it.each([
	["firbal", "Fireball"], ["fierball", "Fireball"], ["fire ball", "Fireball"], ["fireblt", "Fire Bolt"], ["mm", "Magic Missile"], ["majic misle", "Magic Missile"], ["cure wonds", "Cure Wounds"],
	["eldrich blst", "Eldritch Blast"], ["sheild", "Shield"], ["invis", "Invisibility"], ["couterspell", "Counterspell"], ["helish rebuk", "Hellish Rebuke"], ["tashas", "Tasha's Hideous Laughter"], ["guiding", "Guiding Bolt"],
	["poly", "Polymorph"], ["mage arm", "Mage Armor"], ["misti step", "Misty Step"], ["hunters mark", "Hunter's Mark"], ["wrd of radience", "Word of Radiance"],
])("spells: %s finds %s", (typed, name) => { expect(find(typed).slice(0, 4)).toContain(name); });

it.each([["dragonbron", "Dragonborn"], ["tifling", "Tiefling"], ["half elf", "Half-Elf"], ["tabaxy", "Tabaxi"], ["golaith", "Goliath"], ["yuanti", "Yuan-ti"], ["warforge", "Warforged"]])("species: %s finds %s", (typed, name) => { expect(find(typed, "species").slice(0, 4).map(tidy)).toContain(tidy(name)); });
it.each([["grate weapon", "Great Weapon Master"], ["sharpshoter", "Sharpshooter"], ["wr caster", "War Caster"], ["polarm", "Polearm Master"]])("feats: %s finds %s", (typed, name) => { expect(find(typed, "feat").slice(0, 4)).toContain(name); });
it.each([["longsord", "Longsword"], ["bag of hlding", "Bag of Holding"], ["cloak protection", "Cloak of Protection"], ["heeling potion", "Potion of Healing"]])("gear: %s finds %s", (typed, name) => { expect(find(typed, "item").slice(0, 8)).toContain(name); });
it.each([["samuri", "Samurai"], ["echo nite", "Echo Knight"], ["cavaleer", "Cavalier"], ["rune", "Rune Knight"], ["bladsinger", "Bladesinger"]])("subclasses: %s finds %s", (typed, name) => { expect(find(typed, "subclass").slice(0, 4)).toContain(name); });

it("always offers the closest names, even for nonsense", () => {
	const r = search("zzqqx", db.all("spell"), e => e.name);
	expect([r.guess, r.hits.length]).toEqual([true, 6]);
});
it("finds every spell, species and feat by its own name, first", () => {
	for (const kind of ["spell", "species", "feat"] as const) {
		const names = [...new Set(db.all(kind).filter(e => !e._versionBase).map(e => e.name as string))];
		for (const n of names) expect(tidy(search(n, names, x => x).hits[0]), n).toBe(tidy(n));
	}
});
it("finds a name with one letter dropped, doubled or swapped", () => {
	const names = [...new Set(db.all("spell").map(e => e.name as string))];
	let tried = 0; const missed: string[] = [];
	for (const [i, n] of names.entries()) {
		if (n.length < 6) continue;
		const at = 1 + i % (n.length - 3);
		for (const typo of [n.slice(0, at) + n.slice(at + 1), n.slice(0, at) + n[at] + n.slice(at), n.slice(0, at) + n[at + 1] + n[at] + n.slice(at + 2)]) {
			tried++;
			if (!search(typo, names, x => x).hits.slice(0, 5).includes(n)) missed.push(`${typo} → ${n}`);
		}
	}
	expect(tried).toBeGreaterThan(1500);
	expect(missed.slice(0, 20)).toEqual([]);
});
it("puts a true match above a distant likeness", () => { expect(score("fire", "Fireball")).toBeGreaterThan(score("fire", "Friends")); });
