// Small shared helpers. 5etools globals (Parser, Renderer, DataUtil, SourceUtil) are used where noted.

export const ABILS = ["str", "dex", "con", "int", "wis", "cha"];
export const ABIL_NAME = {str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma"};

export const SKILLS = {
	"acrobatics": "dex", "animal handling": "wis", "arcana": "int", "athletics": "str",
	"deception": "cha", "history": "int", "insight": "wis", "intimidation": "cha",
	"investigation": "int", "medicine": "wis", "nature": "int", "perception": "wis",
	"performance": "cha", "persuasion": "cha", "religion": "int", "sleight of hand": "dex",
	"stealth": "dex", "survival": "wis",
};
export const SKILL_LIST = Object.keys(SKILLS);

export const ARTISAN_TOOLS = ["alchemist's supplies", "brewer's supplies", "calligrapher's supplies", "carpenter's tools", "cartographer's tools", "cobbler's tools", "cook's utensils", "glassblower's tools", "jeweler's tools", "leatherworker's tools", "mason's tools", "painter's supplies", "potter's tools", "smith's tools", "tinker's tools", "weaver's tools", "woodcarver's tools"];
export const INSTRUMENTS = ["bagpipes", "drum", "dulcimer", "flute", "horn", "lute", "lyre", "pan flute", "shawm", "viol"];
export const GAMING_SETS = ["dice set", "dragonchess set", "playing card set", "three-dragon ante set"];
export const OTHER_TOOLS = ["disguise kit", "forgery kit", "herbalism kit", "navigator's tools", "poisoner's kit", "thieves' tools", "vehicles (land)", "vehicles (water)"];
export const ALL_TOOLS = [...ARTISAN_TOOLS, ...INSTRUMENTS, ...GAMING_SETS, ...OTHER_TOOLS];

export const mod = score => Math.floor((score - 10) / 2);
export const fmtMod = n => (n >= 0 ? `+${n}` : `${n}`);
export const pbForLevel = lvl => Math.ceil(Math.max(1, lvl) / 4) + 1;
const SMALL = new Set(["of", "the", "and", "a", "an", "in", "on", "to", "with", "or"]);
export const cap = s => String(s ?? "").split(/(\s+|-|\/|\()/).map((w, i) => (i > 0 && SMALL.has(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join("");
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"}[c]));

export const uid = (name, source) => `${String(name).toLowerCase()}|${String(source || "").toLowerCase()}`;
export const entUid = ent => uid(ent.name, ent.source);

/** Parse a 5etools reference "name|source|display" or "name|source". */
export function parseRef (str, defaultSource = "PHB") {
	const [rawName, src] = String(str).split("#")[0].split("|");
	return {name: rawName.trim(), source: (src || defaultSource).trim()};
}

/** Strip 5etools {@tag text|...} markup to plain text. */
export function stripTags (str) {
	if (str == null) return "";
	try { return Renderer.stripTags(String(str)); } catch { return String(str).replace(/\{@\w+ ([^|}]+)[^}]*\}/g, "$1"); }
}

export function srcShort (source) {
	try { return Parser.sourceJsonToAbv(source); } catch { return source; }
}
export function srcFull (source) {
	try { return Parser.sourceJsonToFull(source); } catch { return source; }
}

/** Render a list of 5etools entries to HTML with the site's renderer. */
export function renderEntries (entries) {
	if (!entries) return "";
	try {
		return Renderer.get().setFirstSection(true).render({type: "entries", entries: Array.isArray(entries) ? entries : [entries]});
	} catch (e) {
		return `<p>${esc(JSON.stringify(entries).slice(0, 500))}</p>`;
	}
}

export function deepClone (o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }

export function ordinal (n) { return `${n}${["th", "st", "nd", "rd"][((n % 100) - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th"}`; }

export function sum (arr) { return arr.reduce((a, b) => a + b, 0); }

export function debounce (fn, ms) {
	let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** Average hit points per level for a hit die (5e fixed value). */
export const hdAverage = faces => Math.floor(faces / 2) + 1;
