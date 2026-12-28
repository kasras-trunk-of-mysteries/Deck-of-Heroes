// The official character sheet as a PDF: saves it for four heroes from the sheet itself and reads back what stands in its boxes.
//   node tools/sheet.mjs     (needs the interface and the empty sheets in rules-dev/sheets). The PDFs land in build/walks/sheet
import fs from "node:fs";
import {PDFDocument} from "pdf-lib";
import {hero, levels, stage} from "./stage.mjs";

const heroes = [
	hero({id: "a", name: "Tamsin Reed", levels: levels("fighter|xphb", 5), gear: [{uid: "longsword|xphb", qty: 1}, {uid: "chain mail|xphb", qty: 1}, {uid: "shield|xphb", qty: 1}]}),
	hero({id: "b", name: "Old Marrow", edition: "2014", species: "elf (high)|phb", background: "sage|phb", levels: levels("wizard|phb", 3)}),
	hero({id: "c", name: "رستم", edition: "2014", species: "dwarf (hill)|phb", background: "sage|phb", levels: levels("cleric|phb", 1)}),
	hero({id: "d", name: "Mirelle", levels: [...levels("wizard|xphb", 9), ...levels("cleric|xphb", 3)]}),
];
await stage("sheet", heroes, async ({p, at, say, button, open}) => {
	const save = async (who, click = "Save as PDF") => {
		await open(who);
		const [d] = await Promise.all([p.waitForEvent("download", {timeout: 60000}), button(click).click()]);
		const file = `build/walks/sheet/${at}-${{"رستم": "rostam"}[who] ?? who}.pdf`;
		await d.saveAs(file);
		await button("Back to the table").click(); await p.waitForTimeout(300);
		const doc = await PDFDocument.load(fs.readFileSync(file)), form = doc.getForm();
		return {pages: doc.getPageCount(), text: n => form.getTextField(n).getText() ?? "", ticked: n => form.getCheckBox(n).isChecked()};
	};
	const a = await save("Tamsin Reed");
	// Chain mail 16 and a shield 2. Level 5: Proficiency Bonus +3
	say(a.pages === 2 && a.text("Text1") === "Tamsin Reed" && a.text("Text13") === "18" && a.ticked("Check Box3") && a.text("Text19") === "+3" && a.text("Text11") === "5", `${at} the 2024 sheet has its numbers`);
	const b = await save("Old Marrow");
	say(b.pages === 3 && b.text("CharacterName") === "Old Marrow" && b.text("SlotsTotal 19") === "4" && b.text("SlotsTotal 20") === "2" && b.text("Spellcasting Class 2") === "Wizard", `${at} a 2014 wizard has a page for spells`);
	const c = await save("رستم", "Print");
	say(c.pages === 3 && c.text("CharacterName") === "" && c.text("ClassLevel").startsWith("Cleric"), `${at} a name in Persian is painted`);
	const d = await save("Mirelle");
	say(d.pages === 2 && d.text("Text7") === "Wizard 9 / Cleric 3" && d.text("Text111") === "Intelligence / Wisdom", `${at} two classes share a sheet`);
}, [[1366, 768]]);
