// Writes a few complete sample heroes to tests/heroes, for looking at the interface with a full table.
import fs from "node:fs";
import path from "node:path";
import type {Character} from "../engine/index.ts";
import {fighter, fill, scores, SUB} from "../tests/helpers.ts";
import {getDb} from "./read-node.ts";

const db = await getDb();
const dir = path.resolve(import.meta.dirname, "../tests/heroes");
fs.mkdirSync(dir, {recursive: true});
const make = (id: string, name: string, level: number, sub: string | null, species: string, background: string, picks: Record<string, string[]>, more: Partial<Character> = {}): void => {
	const c = fighter(level, {species, background, name, picks: {...(sub ? {"fighter|xphb:subclass": [SUB(sub)]} : {}), ...picks}, sealed: ["level", "shop", "hero"], ...more});
	const {char} = fill(c, db, id.length + level);
	const day = `2026-0${level}-02T12:00:00.000Z`;
	fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({...char, id, created: day, updated: day}, null, "\t") + "\n");
};
make("ysolde", "Ysolde of the Reeds", 6, "eldritch knight", "elf|xphb", "sage|xphb", {"sp:lineage": ["elf; high elf lineage|xphb"], "fighter|xphb:gear": ["A"], "fighter|xphb:L4:ability score improvement": ["war caster|xphb"]}, {abilities: {method: "array", scores: scores(15, 13, 14, 12, 10, 8)}, details: {alignment: "Neutral Good", story: "Left the library at Candlewick with one stolen book and no plan to return it.", trinket: "A glass orb filled with moving smoke"}});
make("brannoch", "Brannoch", 3, "champion", "dwarf|xphb", "soldier|xphb", {"fighter|xphb:gear": ["A"]});
make("tamsin", "Tamsin Underbough", 1, null, "halfling|xphb", "sailor|xphb", {"fighter|xphb:gear": ["B"]}, {abilities: {method: "array", scores: scores(8, 15, 14, 10, 12, 13)}});
console.log(fs.readdirSync(dir).join(", "));
