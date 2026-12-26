// Turns 5etools' tagged text into plain words, exactly as the book prints them.
import type {Ent} from "./loader/copy.ts";

// Tags whose visible text is not in the usual place (third part, else first)
const SHOW_FIRST = new Set([
	"filter", "book", "adventure", "link", "5etools", "tip", "note", "i", "italic", "b", "bold", "u", "underline", "s", "strike",
	"sup", "sub", "kbd", "code", "color", "style", "highlight", "font", "footnote", "homebrew", "comic", "comicH1", "comicNote", "help", "loader", "unit",
]);
const SHOW_AT: Record<string, number> = {subclass: 4, classFeature: 5, subclassFeature: 7, deity: 3, card: 3, quickref: 4};

/** "mw,rw" stands for "Melee or Ranged Weapon". */
function attackWords (codes: string): string {
	const seen = new Set<string>();
	const groups = codes.toLowerCase().split(",").map(g => [...g.trim()]).filter(g => g.length).reverse().map(g => g.filter(c => !seen.has(c) && seen.add(c))).reverse();
	const has = (g: string[], words: Record<string, string>) => Object.entries(words).find(([k]) => g.includes(k))?.[1] ?? "";
	return groups.map(g => [has(g, {m: "Melee", r: "Ranged", g: "Magical", a: "Area"}), has(g, {w: "Weapon", s: "Spell", p: "Power"})].filter(Boolean).join(" ")).filter(Boolean).join(" or ");
}
const ABILITY_WORD: Record<string, string> = {str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma"};
const NTH: Record<string, string> = {1: "First ", 2: "Second ", 3: "Third "};

/** The parts of a tag. A tag inside it keeps its own. */
export function cut (body: string): string[] {
	if (!body.includes("{")) return body.split("|");
	const out = [""];
	let deep = 0;
	for (const c of body) { if (c === "{") deep++; else if (c === "}") deep--; if (c === "|" && !deep) out.push(""); else out[out.length - 1] += c; }
	return out;
}
/** The words a tag shows on the page. */
export function tagText (tag: string, body: string): string {
	const p = cut(body);
	switch (tag) {
		case "dc": return `DC ${p[1] || p[0]}`;
		case "hit": return p[1] || (/^[+-]/.test(p[0]) ? p[0] : `+${p[0]}`);
		case "d20": return p[1] || (/^\d+$/.test(p[0]) ? `+${p[0]}` : p[0]);
		case "ability": { const [, score] = p[0].split(" "), mod = Math.floor((Number(score) - 10) / 2); return p[1] || `${score} (${mod < 0 ? "−" : "+"}${Math.abs(mod)})`; }
		case "area": return p[2]?.includes("x") ? p[0] : `${p[2]?.includes("u") ? "Area" : "area"} ${p[0]}`;
		case "dice": case "damage": case "initiative": return p[1] || p[0].replace(/;/g, "/");
		case "scaledice": case "scaledamage": return p[4] || p[2];
		case "chance": case "savingThrow": case "skillCheck": case "abilityCheck": return p[1] || (tag === "chance" ? `${p[0]} percent` : p[0]);
		case "coinflip": return p[0] || "flip a coin";
		case "h": return "Hit: ";
		case "recharge": return `(Recharge ${p[0] || 6}${p[0] && p[0] !== "6" ? "–6" : ""})`;
		case "m": return "Miss: ";
		case "hom": return "Hit or Miss: ";
		case "atk": return `${attackWords(p[0])} Attack:`.trim();
		case "atkr": return `${attackWords(p[0])} Attack Roll:`.trim();
		case "actSave": return `${ABILITY_WORD[p[0]] ?? p[0]} Saving Throw:`;
		case "actSaveSuccess": return "Success:";
		case "actSaveFail": return `${NTH[p[0]] ?? ""}Failure:`;
		case "actSaveFailBy": return `Failure by ${p[0]} or More:`;
		case "actSaveSuccessOrFail": return "Failure or Success:";
		case "actTrigger": return "Trigger:";
		case "actResponse": return p[0].includes("d") ? "Response—" : "Response:";
		case "dcYourSpellSave": return p[0] || "your spell save DC";
		case "hitYourSpellAttack": return p[0] || "your spell attack modifier";
	}
	if (SHOW_FIRST.has(tag)) return p[0];
	return p[SHOW_AT[tag] ?? 2] || p[0];
}

const TAG = /\{@(\w+)(?: ((?:[^{}]|\{(?!@)[^{}]*\})*))?\}/g;

/** The same sentences are read again on every click, so their plain words are kept. */
const plainOf = new Map<string, string>();
/** Strips every tag, innermost first. */
export function plain (s: string): string {
	const had = plainOf.get(s);
	if (had != null) return had;
	if (plainOf.size > 30000) plainOf.clear();
	const out = strip(s);
	plainOf.set(s, out);
	return out;
}
function strip (s: string): string {
	for (let i = 0; i < 8 && s.includes("{@"); i++) s = s.replace(TAG, (_, tag: string, body = "") => tagText(tag, body));
	return s.replace(/ /g, " ").replace(/\s+/g, " ").trim();
}

export interface TextBit { head: string[]; text: string; table?: boolean }

/** Every piece of text in an entry tree, with the headings it stands under. References to other entries are left out. */
export function textBits (entries: any, head: string[] = [], out: TextBit[] = []): TextBit[] {
	if (entries == null) return out;
	if (typeof entries === "string" || typeof entries === "number") {
		const text = plain(String(entries));
		if (text) out.push({head, text});
		return out;
	}
	if (Array.isArray(entries)) {
		for (const e of entries) textBits(e, head, out);
		return out;
	}
	const h = entries.name ? [...head, plain(entries.name)] : head;
	if (entries.type === "table" || entries.rows) {
		for (const row of [entries.colLabels || [], ...(entries.rows || [])]) {
			for (const cell of Array.isArray(row) ? row : row.row || []) {
				const before = out.length;
				textBits(typeof cell === "object" && cell && !cell.entry && !cell.entries ? "" : cell, [...h, entries.caption || "table"], out);
				for (let i = before; i < out.length; i++) out[i].table = true;
			}
		}
		return out;
	}
	for (const k of ["entry", "entries", "items", "entriesHigherLevel"]) if (entries[k]) textBits(entries[k], h, out);
	return out;
}

/** Splits text into sentences without breaking on "vs.", "ft." or numbers. */
export function sentences (text: string): string[] {
	return text.split(/(?<=[.!?]["”)]?)\s+(?=[A-Z"“(•])/).map(s => s.trim()).filter(Boolean);
}

/** A short, stable fingerprint of an entry's rules, used to notice when a data update changes them. */
export function fingerprint (ent: Ent): string {
	const skip = new Set(["page", "srd", "srd52", "basicRules", "basicRules2024", "hasFluff", "hasFluffImages", "referenceSources", "otherSources", "additionalSources", "reprintedAs", "_versions", "_lists", "_kind", "_uid", "fluff", "foundrySystem"]);
	const norm = (x: any): any => Array.isArray(x) ? x.map(norm)
		: x && typeof x === "object" ? Object.fromEntries(Object.keys(x).filter(k => !skip.has(k)).sort().map(k => [k, norm(x[k])]))
			: x;
	const s = JSON.stringify(norm(ent));
	let a = 0x811c9dc5, b = 0x1b873593;
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i);
		a = Math.imul(a ^ c, 0x01000193);
		b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 13);
	}
	return (a >>> 0).toString(36).padStart(7, "0") + (b >>> 0).toString(36).padStart(7, "0");
}

/** One sentence of rules text, with the heading it stands under and the line that introduces its list. */
export interface Said {
	/** The sentence as printed. */
	full: string;
	/** Without a lead-in such as "Starting at 7th level," so that both editions read alike. */
	text: string;
	head: string;
	intro: string;
	/** The class or character level its own lead-in names, or 0. */
	from: number;
	/** Something under the same heading only lasts for a while, so this sentence may too. */
	passing: boolean;
	/** Which paragraph it stands in, counted through the entry. */
	at: number;
}

const LEAD = /^(?:(?:Starting|Beginning) (?:at|when|from|with)|At|By the time|By|When you (?:choose|take|adopt|select|join|enter|swear|make|begin|reach|become|gain this|gain a level)|Upon reaching|Also(?: (?:starting )?at)?|Thanks to|Because of|Adapted to|Channeling|Trained for|As an? (?=embodiment|result)|Due to|Additionally|In addition|Moreover|Furthermore|Finally|As a result|Thereafter|Eventually)\b[^,.:;]*,\s*(?=\S)/;
const LASTS = /\bfor (?:1|10|one|ten|up to|the next|the duration)\b|\buntil (?:the (?:start|end)|your next|it ends|you (?:end|dismiss|are|die|use|drop))|\blasts? (?:for|until)|\bduration\b|\bends? early\b/i;
const levelIn = (s: string): number => Number(/(?:(\d+)(?:st|nd|rd|th)[ -]level|[Ll]evel (\d+))/.exec(s)?.slice(1).find(Boolean) ?? 0);

/** Every sentence of an entry, outside tables and references to other entries. */
export function said (entries: any): Said[] {
	const out: Said[] = [];
	let at = -1;
	const go = (x: any, head: string, intro: string): void => {
		if (x == null) return;
		if (typeof x === "string") {
			at++;
			for (const full of sentences(plain(x))) {
				let text = full, from = 0;
				for (let m = LEAD.exec(text); m; m = LEAD.exec(text)) {
					from = Math.max(from, levelIn(m[0]));
					text = text.slice(m[0].length);
					text = text[0].toUpperCase() + text.slice(1);
				}
				out.push({full, text, head, intro, from, passing: false, at});
			}
			return;
		}
		if (Array.isArray(x)) {
			let last = intro;
			for (const e of x) {
				go(e, head, typeof e === "string" ? intro : last);
				if (typeof e === "string") { const s = sentences(plain(e)).at(-1) ?? ""; last = /:$|\bfollowing\b/.test(s) ? s : intro; }
			}
			return;
		}
		if (x.type === "table" || x.rows || String(x.type).startsWith("ref")) return;
		const h = x.name ? (head ? `${head} > ${plain(x.name)}` : plain(x.name)) : head;
		for (const k of ["entry", "entries", "items", "entriesHigherLevel"]) if (x[k]) go(x[k], h, intro);
	};
	go(entries, "", "");
	const lasting = new Set(out.filter(s => LASTS.test(s.full)).map(s => s.head));
	// "While in a Wild Shape form, you gain the following benefits."
	const during = (i: string) => /^(?:While|When|Whenever|During|As long as|If)\b/.test(i) && !/wearing|wielding|choose this|gain this feature|are unarmed/i.test(i);
	for (const s of out) s.passing = LASTS.test(s.intro) || during(s.intro) || lasting.has(s.head) || [...lasting].some(h => h && s.head.startsWith(`${h} >`));
	return out;
}
