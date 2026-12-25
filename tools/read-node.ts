// Reads the rules data from disk, for tests and build tools.
import fs from "node:fs";
import path from "node:path";
import {loadRules, type Db} from "../engine/loader/load.ts";
import {CHAPTERS, makeChapters} from "./chapters.ts";

const root = path.resolve(import.meta.dirname, "..");
export const RULES_DIR = process.env.DOH_RULES || path.join(root, "rules-dev");

export const readJson = async (f: string) => f === CHAPTERS ? JSON.parse(makeChapters(path.join(RULES_DIR, "data"))) : JSON.parse(fs.readFileSync(path.join(RULES_DIR, "data", f), "utf8").replace(/^\uFEFF/, ""));

let cached: Promise<Db> | undefined;
export const getDb = (): Promise<Db> => (cached ??= loadRules(readJson));
