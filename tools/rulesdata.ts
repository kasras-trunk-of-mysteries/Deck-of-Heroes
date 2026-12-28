// The rules data that goes into the exe: everything in the 5etools release. The adventures are read by the Grimoire only.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {CHAPTERS, makeChapters} from "./chapters.ts";

const root = path.resolve(import.meta.dirname, "..");
export const DATA = path.join(root, "rules-dev/data");
/** Of the 5etools 2.42.0 release. A different number means the data on this PC was changed or is incomplete. */
export const PRINT = "2f0dd68f43814a2753298e00bb9037a0b1a4f22f16e44637dc42eb82d9990570";
/** The same for the adventures. */
export const STORIES = "d879541604ff320d2561ee59b710677d81aad3f5181222b4d9df30534c0689ee";

/** The empty official character sheets. Wizards of the Coast gives them away for personal use, so like the rules data they go into the private exe and never into the repository. */
export const SHEETS: Record<string, {from: string; print: string}> = {
	"2014.pdf": {from: "https://media.dndbeyond.com/compendium-images/marketing/dnd_5e_charactersheet_formfillable.pdf", print: "37e63eb0e4d2b58b28f4aea1b1465eb77567ebb72ee64deb8d96c0cdfc13f605"},
	"2024.pdf": {from: "https://media.dndbeyond.com/compendium-images/free-rules/downloads/2024-character-sheet.pdf", print: "ff9e402c311424b0db10bab511e4c42d3099b9e97f71ce9887247f74d96c546f"},
};
const BLANK = path.join(root, "rules-dev/sheets");

const isStory = (f: string): boolean => f.startsWith("adventure/");
export const files = (dir = DATA): string[] => (fs.readdirSync(dir, {recursive: true, withFileTypes: true}))
	.filter(e => e.isFile()).map(e => path.relative(dir, path.join(e.parentPath, e.name)).replaceAll("\\", "/")).sort();

export function fingerprint (stories = false, dir = DATA): string {
	const all = crypto.createHash("sha256");
	for (const f of files(dir).filter(x => isStory(x) === stories)) all.update(f).update("\0").update(crypto.createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest());
	return all.digest("hex");
}

/** Lays the files out for packing and returns how many there are. */
export function layOut (to: string): number {
	for (const [stories, print] of [[false, PRINT], [true, STORIES]] as const) {
		const found = fingerprint(stories);
		if (found !== print) throw new Error(`rules-dev/data is not the 5etools 2.42.0 release (${stories ? "adventures" : "rules"}: ${found})`);
	}
	fs.rmSync(to, {recursive: true, force: true});
	const list = files();
	for (const f of list) { fs.mkdirSync(path.dirname(path.join(to, f)), {recursive: true}); fs.copyFileSync(path.join(DATA, f), path.join(to, f)); }
	fs.writeFileSync(path.join(to, CHAPTERS), makeChapters(DATA));
	fs.mkdirSync(path.join(to, "sheets"));
	for (const [f, {from, print}] of Object.entries(SHEETS)) {
		const file = path.join(BLANK, f);
		if (!fs.existsSync(file) || crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== print) throw new Error(`rules-dev/sheets/${f} is missing or another version. It comes from ${from}`);
		fs.copyFileSync(file, path.join(to, "sheets", f));
	}
	return list.length + 1 + Object.keys(SHEETS).length;
}
