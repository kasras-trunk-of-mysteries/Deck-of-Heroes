// The campaign's world: bonus feats, gifts, secrets and Dark Gifts, worked out by hand from the chapters they stand in.
import {describe, expect, it} from "vitest";
import {derive, newCharacter, WORLDS, type Character, type Choice, type Sheet} from "../engine/index.ts";
import {getDb} from "../tools/read-node.ts";

const db = await getDb();
const scores = {str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8};
const hero = (edition: "2014" | "2024", cls: string, n: number, more: Partial<Character> = {}): Sheet =>
	derive({...newCharacter(edition, "t", "Test"), levels: Array.from({length: n}, () => ({cls})), abilities: {method: "array", scores}, ...more}, db);
const ask = (s: Sheet, id: string): Choice | undefined => s.choices.find(c => c.id === id);
const free = (c?: Choice) => c?.options.filter(o => !o.blocked).map(o => o.label);

describe("Dragonlance", () => {
	const at = (n: number, more: Partial<Character> = {}, cls = "fighter|phb") => hero("2014", cls, n, {...more, picks: {world: ["dragonlance"], ...more.picks}});
	it("changes nothing until it is chosen", () => { const s = hero("2014", "fighter|phb", 4, {background: "soldier|phb"}); expect(ask(s, "world:feat")).toBeUndefined(); expect(ask(s, "world:feat4")).toBeUndefined(); expect(ask(s, "world")!.optional).toBe(true); });
	it("gives Skilled or Tough at level 1 if the background has no feat", () => {
		expect(free(ask(at(1, {background: "soldier|phb"}), "world:feat"))).toEqual(["Skilled", "Tough"]);
		// "Your hit point maximum increases by an amount equal to twice your level": 10 + 2 (Constitution) + 2
		expect(at(1, {background: "soldier|phb", picks: {"world:feat": ["tough|phb"]}}).hp.value).toBe(14);
	});
	it("gives no feat on top of a Knight of Solamnia's own", () => { const s = at(1, {background: "knight of solamnia|dsotdq"}); expect(ask(s, "world:feat")).toBeUndefined(); expect(s.features.map(f => f.name)).toContain("Squire of Solamnia"); });
	it("waits for a background", () => expect(ask(at(1), "world:feat")).toBeUndefined());
	it("gives another feat at level 4, whatever the background, with its requirements", () => {
		expect(ask(at(3, {background: "soldier|phb"}), "world:feat4")).toBeUndefined();
		const plain = ask(at(4, {background: "soldier|phb"}), "world:feat4")!;
		expect(plain.options.map(o => o.label)).toEqual(["Adept of the Black Robes", "Adept of the Red Robes", "Adept of the White Robes", "Alert", "Divinely Favored", "Knight of the Crown", "Knight of the Rose", "Knight of the Sword", "Mobile", "Sentinel", "Skilled", "Tough", "War Caster"]);
		expect(free(plain)).toEqual(["Alert", "Divinely Favored", "Mobile", "Sentinel", "Skilled", "Tough"]);
		expect(free(ask(at(4, {background: "knight of solamnia|dsotdq"}), "world:feat4"))).toEqual(["Alert", "Divinely Favored", "Knight of the Crown", "Knight of the Rose", "Knight of the Sword", "Mobile", "Sentinel", "Skilled", "Tough"]);
		// Skilled twice is not allowed, and a caster may take War Caster
		expect(free(ask(at(4, {background: "soldier|phb", picks: {"world:feat": ["skilled|phb"]}}, "wizard|phb"), "world:feat4"))).toEqual(["Alert", "Divinely Favored", "Mobile", "Sentinel", "Tough", "War Caster"]);
	});
	it("comes on top of the class's own improvement", () => { const s = at(4, {background: "soldier|phb"}); expect(s.choices.some(c => /Level 4: improve/.test(c.title))).toBe(true); });
	it("uses the new printings for a 2024 hero, whose background has a feat already", () => {
		const s = hero("2024", "fighter|xphb", 4, {background: "soldier|xphb", picks: {world: ["dragonlance"]}});
		expect(ask(s, "world:feat")).toBeUndefined();
		expect(ask(s, "world:feat4")!.options.map(o => o.id)).toEqual(expect.arrayContaining(["speedy|xphb", "war caster|xphb", "tough|xphb", "divinely favored|dsotdq"]));
	});
});

describe("other worlds", () => {
	const in2014 = (world: string, more: Partial<Character> = {}) => hero("2014", "fighter|phb", 1, {background: "soldier|phb", ...more, picks: {world: [world], ...more.picks}});
	it("Spelljammer offers Magic Initiate as well", () => expect(free(ask(in2014("spelljammer"), "world:feat"))).toEqual(expect.arrayContaining(["Skilled", "Tough"])));
	it("Spelljammer: every Magic Initiate counts", () => expect(ask(in2014("spelljammer"), "world:feat")!.options.some(o => /^Magic Initiate/.test(o.label))).toBe(true));
	it("Planescape and giants give Skilled or Tough", () => { for (const w of ["planescape", "giants"]) expect(free(ask(in2014(w), "world:feat"))).toEqual(["Skilled", "Tough"]); });
	it("Theros gives one of nine gifts, or a feat if the DM allows it", () => {
		const c = ask(in2014("theros"), "world:gift")!;
		expect([c.options.length, !!c.optional]).toEqual([10, false]);
		expect(in2014("theros", {picks: {"world:gift": ["anvilwrought|mot"]}}).features.map(f => f.name)).toContain("Anvilwrought");
		expect(ask(in2014("theros", {picks: {"world:gift": ["feat"]}}), "world:gift:feat")!.options.length).toBeGreaterThan(40);
	});
	it("Icewind Dale has seventeen secrets, two of them for some peoples only", () => {
		const c = ask(in2014("icewind", {species: "elf (high)|phb"}), "world:gift")!;
		expect([c.options.length, c.options.filter(o => o.blocked).map(o => o.label), c.optional]).toEqual([17, ["Alagondar Scion", "Reghed Heir"], true]);
	});
	it("Ravenloft lets another feature stand in for the background's own", () => {
		const s = in2014("ravenloft", {picks: {"bg:feature": ["traveler|vrgr"]}});
		expect(s.features.map(f => f.name)).toContain("Traveler");
		expect(s.features.map(f => f.name)).not.toContain("Military Rank");
		expect(in2014("ravenloft").features.map(f => f.name)).toContain("Military Rank");
	});
	it("Ravenloft gives a 2024 hero a Dark Gift in place of an Origin feat", () => {
		const at = (picks: Record<string, string[]>) => hero("2024", "fighter|xphb", 1, {background: "soldier|xphb", picks: {world: ["ravenloft"], ...picks}});
		expect(ask(at({}), "bg:feat:dark")!.options.length).toBe(9);
		expect(at({}).features.map(f => f.name)).toContain("Savage Attacker");
		const dark = at({"bg:feat:dark": ["echoing soul|rhw"]}).features.map(f => f.name);
		expect(dark).toContain("Echoing Soul");
		expect(dark).not.toContain("Savage Attacker");
		// A human's Origin feat is a choice, so the Dark Gifts stand among the others
		expect(ask(hero("2024", "fighter|xphb", 1, {species: "human|xphb", picks: {world: ["ravenloft"]}}), "sp:feat")!.options.map(o => o.label)).toEqual(expect.arrayContaining(["Echoing Soul", "Alert"]));
	});
	it("every world has a book in the data, and each can be chosen in both editions", () => {
		for (const w of WORLDS) {
			for (const s of w.books) expect(db.books.has(s), `${w.name}: ${s}`).toBe(true);
			for (const [ed, cls] of [["2014", "fighter|phb"], ["2024", "fighter|xphb"]] as const) { const c = ask(hero(ed, cls, 4, {picks: {world: [w.id]}}), "world")!; expect(c.picked).toEqual([w.id]); expect(c.options.find(o => o.id === w.id)!.text!.length).toBeGreaterThan(0); }
		}
	});
});
