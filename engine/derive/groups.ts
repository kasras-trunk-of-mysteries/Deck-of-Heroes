// Everyone a hero belongs to: factions, guilds, houses, gods, patrons, a position in a company, and life at Strixhaven.
// The player says who and how high they stand. What that brings is read from the book like any other feature.
import {plain} from "../text.ts";
import type {Ent} from "../loader/copy.ts";
import type {GroupInfo, Rank} from "../chapters/index.ts";
import {sum, type Num, type Part, type Src} from "../model.ts";
import {gainOption} from "./classes.ts";
import {gainFeat} from "./feats.ts";
import {gainGift} from "./extras.ts";
import {gainAll} from "./gains.ts";
import {hasRoom} from "./bastion.ts";
import type {Build, Owner, Rule} from "./build.ts";

export interface Membership { /** Its own mark: the uid, or the uid and a number when there are two of a kind. */ id: string; uid: string; /** What was earned in play, on top of what the hero starts with. */ score?: number; /** Which dale, which crew. */ which?: string; /** A fellow student who became a Beloved. */ beloved?: boolean }
export interface Joined { id: string; uid: string; name: string; which?: string; ent: Ent; sort: GroupInfo["sort"]; word?: string; score?: Num; min: number; max: number; ranks: {title: string; at: number; under?: boolean; reached: boolean; entries: any[]}[]; beloved?: boolean; /** The question which one of several it is. */ asks?: string }

/** The house each dragonmark belongs to, from the houses' own descriptions. */
const MARKS: Record<string, string[]> = {detection: ["medani"], finding: ["tharashk"], handling: ["vadalis"], healing: ["jorasco"], hospitality: ["ghallanda"], making: ["cannith"], passage: ["orien"], scribing: ["sivis"], sentinel: ["deneith"], shadow: ["phiarlan", "thuranni"], storm: ["lyrandar"], warding: ["kundarak"]};
/** Sentences from the chapters that nothing but this file carries out. */
export const GROUP_RULES: Rule[] = [
	{kind: "variantrule", uid: "group-houses", book: "book/book-efa", by: "startOf", quotes: ["The House Agent background grants a starting Renown Score of 3 with a character's house.", "A house heir background (such as House Cannith Heir) grants a starting Renown Score of 5 with a character's house.", "Acquiring a Dragonmark feat (except the Aberrant Dragonmark feat) after level 1 increases a character's Renown Score with the associated house by 1.", "increases a character's Renown Score with that house by 2.", "increases a character's Renown Score with the associated house by 3.", "Acquiring any aberrant dragonmark reduces a character's Renown Score with each dragonmarked house by 2"]},
	{kind: "variantrule", uid: "group-guilds", book: "book/book-ggr", by: "startOf", quotes: ["When you join a guild as a starting character, your renown score with that guild is 1."]},
	{kind: "variantrule", uid: "group-azeroth", book: "book/book-wow", by: "startOf reads it from the species", quotes: ["Most characters created using the origins in chapter 2 have a starting Renown Score of 3 with one of the subfactions associated with either the Alliance or the Horde."]},
	{kind: "variantrule", uid: "group-gods", book: "book/book-mot", by: "the score a god starts with", quotes: ["When you choose a god to worship as a beginning character, your piety score related to that god is 1."]},
	{kind: "variantrule", uid: "group-company", book: "book/book-ai", by: "franchiseRank", quotes: ["Your character's position rank is equal to your franchise's rank.", "Each time the franchise gains a rank (normally at levels 5, 11, and 17), your character is promoted to that new rank in their position and gains the appropriate benefits."]},
	{kind: "variantrule", uid: "group-students", book: "book/book-scc", by: "student", quotes: ["A Student Die is a d4 the player can roll and add to an ability check that the character makes, provided the check uses one of the skills listed in the Extracurricular's description.", "After rolling a Student Die, a player can't roll it again until the character finishes a long rest.", "A student who works a Job gains 5 gp at the start of each week that they hold the Job.", "a character regains a number of uses of Beloved Inspiration after each long rest equal to the number of Beloveds they have, not to exceed a number equal to their proficiency bonus"]},
];

const info = (e: Ent) => e as unknown as Ent & GroupInfo;
/** What a hero's own past gives them with a group before the first adventure. */
export function startOf (b: Build, e: Ent, m: Membership): Part[] {
	const g = info(e), out: Part[] = [];
	if (!g.score) return out;
	if (g.score.start) out.push({label: "Where everyone starts", value: g.score.start});
	const bg = b.char.background ? b.db.get("background", b.char.background) : undefined;
	if (e.source === "GGR") out.push({label: "A member from the start", value: 1});
	if (e.source === "EFA") {
		// "When you add this facility to your Bastion, your Renown Score with your house increases by 1"
		if (hasRoom(b.char, "dragonmark outpost|efa") && b.char.groups?.find(x => b.db.get("group", x.uid)?.source === "EFA")?.id === m.id) out.push({label: "Dragonmark Outpost", value: 1, src: {label: "Dragonmark Outpost", kind: "facility", uid: "dragonmark outpost|efa"}});
		const house = e.name.replace("House ", "").toLowerCase(), first = b.char.groups?.find(x => b.db.get("group", x.uid)?.source === "EFA")?.id === m.id;
		if (bg?.source === "EFA" && bg.name === "House Agent" && first) out.push({label: bg.name, value: 3});
		if (bg?.source === "EFA" && bg.name === `${e.name} Heir`) out.push({label: bg.name, value: 5});
		for (const f of b.features) if (f.kind === "feat" && f.ent.source === "EFA") {
			const mark = /^(Greater )?Mark of (\w+)$/.exec(f.name), src: Src = {label: f.name, kind: "feat", uid: f.uid};
			if (mark && MARKS[mark[2].toLowerCase()]?.includes(house)) { if (mark[1]) out.push({label: f.name, value: 2, src}); else if (f.level > 1) out.push({label: f.name, value: 1, src}); }
			if (f.name === "Boon of Siberys" && b.features.some(x => { const y = /^(?:Greater )?Mark of (\w+)$/.exec(x.name); return y && MARKS[y[1].toLowerCase()]?.includes(house); })) out.push({label: f.name, value: 3, src});
			if (/^Aberrant Dragonmark$|^Greater Aberrant Mark$/.test(f.name)) out.push({label: f.name, value: -2, src});
		}
	}
	if (e.source === "WoW" && peopleOf(b).includes(e.name)) out.push({label: "Your people", value: 3});
	return out;
}
/** The groups the text of the hero's species names under "Orc Renown". */
function peopleOf (b: Build): string {
	const s = b.char.species ? b.db.get("species", b.char.species) : undefined;
	if (s?.source !== "WoW") return "";
	let out = "";
	const walk = (x: any): void => { if (Array.isArray(x)) return x.forEach(walk); if (!x || typeof x !== "object") return; if (/ Renown$/.test(x.name ?? "")) { out += plain(JSON.stringify(x.entries)); return; } Object.values(x).forEach(walk); };
	walk(b.db.fluff.get(`species:${s._uid}`)?.entries ?? b.db.fluff.get(`race:${s._uid}`)?.entries);
	return out;
}
/** Groups the hero's own choices point to, for the player to join with one tap. */
export function pointedAt (b: Build): string[] {
	const bg = b.char.background ? b.db.get("background", b.char.background) : undefined, people = peopleOf(b), out: string[] = [];
	// Worked out with every change on the screen, so nothing is looked at that can't point anywhere
	if (!people && !b.char.details.faith && bg?.source !== "GGR" && bg?.source !== "EFA") return out;
	const said = bg?.source === "GGR" ? plain(JSON.stringify([bg.name, bg.entries])).toLowerCase() : "";
	for (const e of b.db.all("group")) {
		if (e.source === "GGR" && bg?.source === "GGR" && (said.includes(e.name.toLowerCase()) || bg.name.split(" ").some((w: string) => w.length > 4 && e.name.includes(w))) && !out.length) out.push(e._uid);
		if (e.source === "EFA" && bg?.source === "EFA" && bg.name === `${e.name} Heir`) out.push(e._uid);
		if (e.source === "WoW" && people.includes(e.name)) out.push(e._uid);
		if (e.source === "MOT" && b.char.details.faith === e._uid) out.push(e._uid);
	}
	return out.filter(u => !b.char.groups?.some(m => m.uid === u));
}

const franchiseRank = (level: number): number => (level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1);

export function gainGroups (b: Build): Joined[] {
	const out: Joined[] = [];
	for (const m of b.char.groups ?? []) {
		const e = b.db.get("group", m.uid);
		if (!e) continue;
		const g = info(e), name = m.which ? `${m.which} (${e.name.replace(/^A /, "")})` : e.name, src: Src = {label: name, kind: "group", uid: e._uid};
		let score: Num | undefined;
		if (g.score) {
			const parts = g.sort === "company" ? [{label: `Your level (${b.level})`, value: franchiseRank(b.level)}] : startOf(b, e, m);
			if (m.score) parts.push({label: g.sort === "company" ? "Your DM's decision" : "Earned in play", value: m.score});
			score = sum(parts);
			score.value = Math.max(g.score.min, Math.min(g.score.max, score.value));
		}
		const reached = (r: Rank) => !score || (r.under ? score.value <= r.at : score.value >= r.at);
		out.push({id: m.id, uid: e._uid, name, which: m.which, ent: e, sort: g.sort, word: g.score?.word, score, min: g.score?.min ?? 0, max: g.score?.max ?? 0, beloved: m.beloved, asks: g.which, ranks: g.ranks.map(r => ({title: r.title, at: r.at, under: r.under, reached: reached(r), entries: r.entries}))});
		for (const r of g.ranks) if (reached(r)) gainRank(b, e, name, src, m, r);
		if (e._mine) gainAll(b, e._gains, {id: `group:${m.id}`, src, ent: e, step: "features", level: b.level, from: name});
		if (g.sort === "club") {
			const skills = /"Skills:?","entr(?:y|ies)":\[?"([^"]+)"/.exec(JSON.stringify(e._lore))?.[1] ?? "";
			b.resource(`group:${m.id}:die`, "Student Die", {value: 1, parts: [{label: name, value: 1, src}]}, "Long Rest", src, "d4");
			for (const s of plain(skills).split(/, | or /)) if (s) b.note(`skill:${s.toLowerCase()}`, "Student Die: add 1d4 after seeing the roll, once per Long Rest", src);
		}
		if (g.sort === "job") b.feature({uid: `${e._uid}#wage`, kind: "group", name: `Job: ${name}`, ent: e, from: name, level: 1, entries: ["You earn 5 GP at the start of each week that you hold this job."]});
	}
	const beloved = out.filter(g => g.beloved && (g.score?.value ?? 0) >= 1);
	if (beloved.length) b.onFinish(() => { const n = Math.min(beloved.length, b.pb); b.resource("group:beloved", "Beloved Inspiration", {value: n, parts: beloved.slice(0, n).map(g => ({label: g.name, value: 1}))}, "Long Rest", {label: beloved[0].name, kind: "group", uid: beloved[0].uid}); });
	return out;
}

function gainRank (b: Build, e: Ent, name: string, src: Src, m: Membership, r: Rank): void {
	const at = {id: `group:${m.id}:${r.title.toLowerCase()}`, step: "features" as const, level: b.level, cls: undefined, from: `${name}${r.at ? `, ${r.title.split(":")[0]}` : ""}`};
	if (r.ref?.kind === "reward") return gainGift(b, "reward", r.ref.uid, at);
	if (r.ref?.kind === "feat") { gainFeat(b, r.ref.uid, at); return; }
	if (r.ref?.kind === "optionalfeature") { gainOption(b, r.ref.uid, at, at.from); return; }
	const uid = `${e._uid}#${r.title.toLowerCase()}`, title = r.name || `${name}: ${r.title}`;
	const ent = {...e, _uid: uid, name: title, entries: r.entries} as Ent;
	const o: Owner = {...at, src: {...src, label: title}, ent};
	const rule = b.rules.get(`group:${uid}`);
	if (!rule?.quiet) b.feature({uid, kind: "group", name: title, ent, from: at.from, level: 1, entries: r.entries});
	// What a player wrote counts by the effects they chose, never by its wording
	if (e._mine) return gainAll(b, (r as any)._gains, o);
	const read = b.read(o, ent, r.entries, rule);
	rule?.gain?.(b, o);
	read.gain();
	b.onFinish(() => b.finishOwner(o, rule));
}
