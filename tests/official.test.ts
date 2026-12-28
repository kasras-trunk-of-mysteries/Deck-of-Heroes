// The official character sheet: what stands in which box, and that everything fits. The empty sheets lie beside the rules data.
import fs from "node:fs";
import {PDFDocument} from "pdf-lib";
import {beforeAll, describe, expect, it} from "vitest";
import {closed, derive, newCharacter} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";
import type {Db} from "../engine/loader/load.ts";
import {official, plainName, spellLines, spellRows, type Box} from "../ui/src/sheet/official.ts";
import {boxesOf, fill, fit, flowLines, paper, wrap} from "../ui/src/sheet/paper.ts";

let db: Db;
const blank: Record<string, Uint8Array> = {}, boxes: Record<string, Box[]> = {};
beforeAll(async () => { db = await getDb(); for (const e of ["2014", "2024"]) { blank[e] = fs.readFileSync(`rules-dev/sheets/${e}.pdf`); boxes[e] = await boxesOf(await PDFDocument.load(blank[e])); } });
const hero = (edition: "2014" | "2024", levels: string[], more: any = {}): any => ({...newCharacter(edition, "t", "now"), name: "Tamsin", levels: levels.map(cls => ({cls})), abilities: {method: "array", scores: {str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8}}, ...more});
const told = (h: any) => { const sheet = derive(h, db); return {hero: h, sheet, db, features: sheet.features.filter(f => !f.quiet), boxes: boxes[h.edition]}; };
const n = (cls: string, k: number): string[] => Array(k).fill(cls);

describe("the official character sheet", () => {
	it("has its spell lines where the levels are", () => {
		expect(spellLines(boxes["2014"]).map(l => l.length)).toEqual([8, 12, 13, 13, 13, 9, 9, 9, 7, 7]);
		expect(spellLines(boxes["2014"]).slice(1).flat().every(l => l.tick)).toBe(true);
		expect(new Set(spellLines(boxes["2014"]).flat().map(l => l.tick).filter(Boolean)).size).toBe(92);
		const rows = spellRows(boxes["2024"]);
		expect(rows.length).toBe(30);
		expect(new Set(rows.flatMap(r => Object.values(r))).size).toBe(240);
	});
	it("puts a 2014 hero's numbers into their boxes", () => {
		const [first, magic] = official(told(hero("2014", n("wizard|phb", 3), {species: "dwarf (hill)|phb"}))), t = first.text;
		// Hill dwarf: Constitution 13 + 2, Wisdom 10 + 1. Wizards save with Intelligence and Wisdom. Level 3: 6 + 4 + 4 for the d6, +2 each for Constitution, +1 each for Dwarven Toughness
		expect([t.CharacterName, t.ClassLevel, t.CON, t.CONmod, t.WISmod, t.ProfBonus, t.HPMax, t.HDTotal, t.Speed, t["ST Intelligence"], t["ST Strength"]]).toEqual(["Tamsin", ["Wizard 3", "Wizard 3"], "15", "+2", "+0", "+2", "23", "3d6", "25", "+3", "+2"]);
		expect(first.ticks).toEqual(expect.arrayContaining(["Check Box 20", "Check Box 21"]));
		expect(first.ticks).not.toContain("Check Box 11");
		expect([magic.text["Spellcasting Class 2"], magic.text["SlotsTotal 19"], magic.text["SlotsTotal 20"], magic.text["SlotsTotal 21"]]).toEqual(["Wizard", "4", "2", undefined]);
	});
	it("puts a 2024 hero's numbers into their boxes", () => {
		const [first] = official(told(hero("2024", n("fighter|xphb", 5), {species: "human|xphb", gear: [{uid: "longsword|xphb", qty: 1}, {uid: "chain mail|xphb", qty: 1}, {uid: "shield|xphb", qty: 1}]}))), t = first.text;
		// Strength 15 is +2, with +3 for proficiency +5 to hit. Chain mail 16 and a shield 2. 10 + 4 × 6 for the d10, +1 each for Constitution
		expect([t.Text7, t.Text11, t.Text13, t.Text16, t.Text19, t.Text21, t.Text64, t.Text91, t.Text30, t.Text31, t.Text32]).toEqual(["Fighter", "5", "18", "39", "+3", "+2", "15", "+5", "Longsword", "+5", ["1d8+2 / 1d10+2 Slashing", "1d8+2 Slashing"]]);
		// The shield, the saves of a fighter and all armor
		expect(first.ticks).toEqual(expect.arrayContaining(["Check Box3", "Check Box37", "Check Box32", "Check Box12", "Check Box13", "Check Box14", "Check Box15"]));
	});
	it("gives every spellcasting class of 2014 a page, and no spell is left out", () => {
		const h = hero("2014", [...n("wizard|phb", 5), ...n("cleric|phb", 2)]), first = derive(h, db);
		h.picks = Object.fromEntries(first.choices.filter(c => /spell|cantrip/.test(c.kind)).map(c => [c.id, c.options.filter(o => !o.blocked).slice(0, c.count).map(o => o.id)]));
		const t = told(h), copies = official(t), names = copies.slice(1).flatMap(c => Object.entries(c.text).filter(([k]) => /^Spells /.test(k)).map(([, v]) => [v].flat().at(-1)));
		expect(copies.map(c => c.pages)).toEqual([[0, 1], [2], [2]]);
		expect(new Set(names)).toEqual(new Set(t.sheet.spells.map(p => p.ent.name)));
	});
	it("knows every box it writes into, for every class", () => {
		const bad: string[] = [];
		for (const edition of ["2014", "2024"] as const) for (const cls of db.all("class")) if (!closed(db, cls, {edition} as any)) for (const l of [1, 11, 20]) {
			const have = new Set(boxes[edition].map(b => plainName(b.name)));
			for (const c of official(told(hero(edition, n(cls._uid, l))))) for (const k of [...Object.keys(c.text), ...c.ticks, ...c.flows.flatMap(f => f.boxes)]) if (!have.has(plainName(k))) bad.push(`${edition} ${cls._uid} ${l}: ${k}`);
		}
		expect(bad).toEqual([]);
	});
});

describe("writing it down", () => {
	const wide = (s: string, size: number) => s.length * size / 2;
	it("breaks lines, shrinks and cuts", () => {
		expect(wrap("one two three", s => s.length, 7)).toEqual(["one two", "three"]);
		expect(fit(["Long words here", "Short"], 30, 12, wide, 12, 5, false)).toEqual({lines: ["Short"], size: 12});
		expect(fit(["abcdefghijklmnop"], 20, 10, wide, 10, 5, false)).toEqual({lines: ["abcdefg…"], size: 5});
	});
	it("says when a rule goes on, and never stops inside a sentence", () => {
		const l = flowLines([{head: "Rage", more: ["You can rage.", "It ends early if you fall."]}], 20, 1000, s => s.length)[0].runs;
		expect(l.map(r => r.text)).toEqual(["Rage.", " You can rage.\u00a0…"]);
	});
	it("names everything, however little room there is", () => {
		const parts = Array.from({length: 12}, (_, i) => ({head: `Feature ${i}`, more: ["Some words."]}));
		const roomy = fill(parts, [{w: 200, h: 90}], wide), tight = fill(parts, [{w: 60, h: 30}], wide);
		expect([roomy.whole, roomy.boxes.flat().filter(l => l.runs[0].bold).length]).toEqual([true, 12]);
		expect([tight.whole, tight.boxes.flat().map(l => l.runs.map(r => r.text).join("")).join(" ")]).toEqual([false, expect.stringMatching(/^Feature 0 .*and \d+ more, on the next pages$/)]);
	});
	it("fills the real sheet and keeps its boxes open", async () => {
		const h = hero("2024", n("fighter|xphb", 3)), pens = {text: fs.readFileSync("ui/src/sheet/pens/pen.ttf"), bold: fs.readFileSync("ui/src/sheet/pens/pen-bold.ttf")}, rest = await PDFDocument.create();
		rest.addPage();
		const doc = await PDFDocument.load(await paper({blank: blank["2024"], copies: official(told(h)), fonts: pens, rest: await rest.save(), title: "Tamsin"})), form = doc.getForm();
		expect([doc.getPageCount(), doc.getTitle(), form.getTextField("Text1").getText(), form.getTextField("Text14").getText()]).toEqual([3, "Tamsin", "Tamsin", undefined]);
		expect(form.getCheckBox("Check Box37").isChecked()).toBe(true);
		form.getTextField("Text14").setText("12");
	});
});
