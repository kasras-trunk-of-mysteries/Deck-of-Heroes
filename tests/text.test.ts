// Nothing the book says may get lost on its way to the screen.
// Every string in the raw data is looked up in the page the player reads. The walk below knows nothing about how pages are drawn.
import {render} from "svelte/server";
import {beforeAll, describe, expect, it} from "vitest";
import {plain, type Db, type Ent, type Kind} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import {game} from "../ui/src/lib/game.svelte.ts";
import {classUid, optionUid, subclassUid} from "../ui/src/lib/refs.ts";
import Reading from "../ui/src/text/Reading.svelte";

/** Keys that hold layout or addresses, never words for the reader. Any key not listed here counts as text. */
const LAYOUT = new Set(["type", "style", "colStyles", "rowStyles", "source", "page", "id", "tag", "data", "href", "width", "height", "isStriped", "roll", "alternateNames", "srd", "srd52", "basicRules", "basicRules2024", "displayName", "collapsible"]);
const REF: Record<string, [Kind, string, (r: string) => string]> = {
	refClassFeature: ["classFeature", "classFeature", classUid], refSubclassFeature: ["subclassFeature", "subclassFeature", subclassUid],
	refOptionalfeature: ["optionalfeature", "optionalfeature", optionUid], refFeat: ["feat", "feat", optionUid],
};

const tight = (s: string): string => s.replace(/[\s\u00a0]+/g, "");
const NAMED: Record<string, string> = {amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " "};
const words = (html: string): string => tight(html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]*>/g, "").replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (_, d, x, n) => (d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : NAMED[n] ?? "?")));

function leaves (db: Db, x: any, out: string[] = []): string[] {
	if (typeof x === "string" || typeof x === "number") { const t = plain(String(x)); if (t) out.push(t); } else if (Array.isArray(x)) for (const y of x) leaves(db, y, out);
	else if (x && typeof x === "object") {
		if (x.type === "image" || x.type === "gallery") return out;
		if (REF[x.type]) { const [kind, key, uid] = REF[x.type]; const e = db.need(kind, uid(x[key])); out.push(e.name); return leaves(db, e.entries, out); }
		for (const [k, v] of Object.entries(x)) if (!LAYOUT.has(k)) leaves(db, v, out);
	}
	return out;
}
const TEXT = ["entries", "entriesHigherLevel", "additionalEntries"];

let db: Db;
beforeAll(async () => { db = await getDb(); game.db = db; });

function lost (kind: Kind, e: Ent): string[] {
	const page = words(render(Reading, {props: {kind, uid: e._uid}}).body);
	const say = TEXT.flatMap(k => leaves(db, e[k]));
	const fluff = db.fluff.get(`${kind}:${e._uid}`);
	if (fluff && ["class", "subclass", "species", "background"].includes(kind)) say.push(...leaves(db, fluff.entries));
	return [...new Set([e.name, ...say].filter(s => !page.includes(tight(s))))];
}

const KINDS: Kind[] = ["class", "subclass", "classFeature", "subclassFeature", "species", "background", "feat", "optionalfeature", "spell", "item", "itemProperty", "itemMastery", "language", "skill", "sense", "condition", "disease", "status", "action", "variantrule"];

describe("the page shows every word of the Player's Handbook entry", () => {
	for (const kind of KINDS) it(kind, () => {
		const all = db.all(kind).filter(e => e.source === "XPHB");
		expect(Object.fromEntries(all.map(e => [e._uid, (() => { try { return lost(kind, e); } catch (x) { return [`BROKEN ${(x as Error).message.split("\n")[0]}`]; } })()]).filter(r => r[1].length))).toEqual({});
	});
});
