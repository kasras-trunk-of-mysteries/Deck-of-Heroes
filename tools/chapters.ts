// The parts of the books' chapters that players choose from, cut out for the program. See engine/chapters.
import fs from "node:fs";
import path from "node:path";
import {cutChapters} from "../engine/chapters/index.ts";

/** Not a file of the 5etools release: it is made from it. */
export const CHAPTERS = "chapters.json";
export const makeChapters = (data: string): string => JSON.stringify(cutChapters(f => JSON.parse(fs.readFileSync(path.join(data, f), "utf8").replace(/^\uFEFF/, ""))));
