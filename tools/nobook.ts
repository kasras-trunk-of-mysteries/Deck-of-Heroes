// The program itself carries no book text. Hand-written rules quote the book so the audit can check them;
// in the finished program each quote is replaced by a short code, and what a player reads comes from the downloaded data.
import type {Plugin} from "vite";
import {plain, sentences, textBits} from "../engine/index.ts";
import {getDb, readJson} from "./read-node.ts";

const words = (s: string): number => s.trim().split(/\s+/).length;
const code = (s: string): string => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0; return `§${h.toString(36)}`; };
const flat = (s: string): string => s.replace(/[’‘]/g, "'").replace(/[“”]/g, "\"").replace(/\s+/g, " ");

let cached: Promise<{text: string; lines: string[]}> | undefined;
/** Every sentence of the rules the program covers, and the Player's Handbook chapters. */
export const bookText = (): Promise<{text: string; lines: string[]}> => (cached ??= (async () => {
	const db = await getDb();
	const lines: string[] = [];
	const add = (x: any): void => { for (const b of textBits([x])) lines.push(flat(b.text)); };
	for (const kind of db.kinds()) for (const e of db.all(kind)) {
		if (!["XPHB", "PHB"].includes(e.source)) continue;
		for (const k of ["entries", "entriesHigherLevel", "additionalEntries"]) if (e[k]) add(e[k]);
	}
	for (const f of db.fluff.values()) if (["XPHB", "PHB"].includes(f.source)) add(f.entries ?? []);
	const walk = (x: any): void => {
		if (typeof x === "string") lines.push(flat(plain(x)));
		else if (Array.isArray(x)) x.forEach(walk);
		else if (x && typeof x === "object") { walk(x.entries); walk(x.entry); walk(x.items); walk(x.rows); }
	};
	walk((await readJson("book/book-xphb.json")).bookData[0].data);
	return {text: lines.join("\n"), lines};
})());

export const noBookText = (): Plugin => ({
	name: "no-book-text", apply: "build", enforce: "pre",
	async transform (src, id) {
		if (!/[\\/]engine[\\/](rules|derive)[\\/]/.test(id)) return;
		const {text} = await bookText();
		const out = src.replace(/"(?:[^"\\\n]|\\.)*"/g, lit => {
			const s = flat(JSON.parse(lit) as string);
			return words(s) >= 5 && text.includes(s) ? JSON.stringify(code(s)) : lit;
		});
		return {code: out, map: null};
	},
});

/** Sentences of nine words or more that still appear in a finished file. */
export async function bookTextIn (file: string): Promise<string[]> {
	const {lines} = await bookText();
	const f = flat(file.replace(/\\"/g, "\""));
	return [...new Set(lines.flatMap(l => sentences(l)))].filter(s => words(s) >= 9 && f.includes(s));
}
