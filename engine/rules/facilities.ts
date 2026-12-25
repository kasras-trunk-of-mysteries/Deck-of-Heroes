// The rooms of a Bastion whose text asks for a choice or gives something that lasts. What an order brings stands in the room's own text.
import {num, type Option} from "../model.ts";
import {plain} from "../text.ts";
import type {Build, Owner, Rule} from "../derive/build.ts";
import {roomOf, type Room} from "../derive/bastion.ts";
import {rowsOf, tables} from "../chapters/cut.ts";
import {gainGift} from "../derive/extras.ts";
import {featOptions, gainFeat} from "../derive/feats.ts";
import {adv} from "./kit.ts";

type Extra = Omit<Rule, "kind" | "uid" | "quotes">;
const room = (uid: string, quotes: string[], r: Extra): Rule => ({kind: "facility", uid, quotes, ...r});
const here = (o: Owner): Room => roomOf.get(o)!.room;
const vast = (o: Owner): boolean => here(o).space === "vast";
/** Comes back when the hero sleeps at home. The rest in play mode asks where that was. */
export const HOME = "Long Rest in your Bastion";

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Asks something about a room and writes the answers down for its line on the sheet. */
function ask (b: Build, o: Owner, id: string, title: string, words: string, count: number, options: Option[], more: {optional?: boolean; rest?: string} = {}): string[] {
	const got = b.pick({id: `${o.id}:${id}`, kind: "list", title: `${here(o).name}: ${title}`, ask: words, count, options, owner: o, optional: more.optional, ...(more.rest ? {swap: {count, when: "rest" as const, quote: more.rest}} : {})});
	here(o).set.push(...got.map(g => options.find(x => x.id === g)!.label));
	return got;
}
/** The rows of a table in the room's text, by their first cell. */
const rows = (o: Owner, caption: string): Option[] => rowsOf(tables(o.ent.entries, t => t.caption === caption)[0]).map(([a, ...more]) => ({id: slug(plain(a)), label: plain(a), text: more}));
/** The lines of a list below a heading in a room's text. */
function lines (entries: any[], head: string): Option[] {
	const l = entries.find(x => x?.name === head)?.entries.find((x: any) => x?.type === "list");
	return l.items.map((i: any): Option => (typeof i === "string" ? {id: slug(plain(i)), label: plain(i), text: [i]} : {id: slug(i.name), label: i.name.replace(/:$/, ""), text: [i.entry]}));
}
/** One casting without a slot, given again by a night at home. */
const charm = (b: Build, o: Owner, uid: string, max = 1): void => b.onFinish(() => b.addSpell({uid, how: "innate", ability: b.casters[0]?.ability ?? null, from: o.src, free: {max: num(max, o.src.label, o.src), back: HOME}}));
const charmed = (uid: string, spell: string, quote: string): Rule => room(uid, [quote], {gain: (b, o) => charm(b, o, spell)});
/** A charm with an entry of its own. */
function gift (b: Build, o: Owner, uid: string, back = HOME): void {
	gainGift(b, "reward", uid, {id: `${o.id}:${uid}`, step: o.step, level: o.level, from: here(o).name});
	const e = b.db.need("reward", uid);
	b.resource(`${o.id}:${uid}`, e.name, num(1, here(o).name, o.src), back, {label: e.name, kind: "reward", uid});
	// The room gives the charm again after it is spent, so the count is the room's and not the charm's own
	b.onFinish(() => { for (const s of b.spells) if (s.from.uid === uid) { delete s.free; delete s.use; s.pay = [{pool: `${o.id}:${uid}`, n: 1, label: `With ${e.name}`}]; } b.resources = b.resources.filter(r => !r.id.startsWith(`${o.id}:${uid}:`) || r.back !== "never"); });
}
/** The charms a room's text names. */
const gifts = (b: Build, entries: any): Option[] => [...JSON.stringify(entries).matchAll(/\{@reward ([^|}]+)\|([^|}]+)/g)].map(m => `${m[1]}|${m[2]}`.toLowerCase()).map(u => { const e = b.db.need("reward", u); return {id: u, label: e.name, kind: "reward" as const, uid: u}; });

const BOOKS: Record<string, string> = {"bigby s handy arcana codex": "arcana", "the chronepsis chronicles": "history", "investigations of the inquisitive": "investigation", "material musings on the nature of the world": "nature", "the old faith and other religions": "religion"};
const books = (b: Build, o: Owner, count: number): void => {
	const from = b.db.need("facility", "archive|xdmg");
	for (const id of ask(b, o, "books", "reference books", `Choose ${count === 1 ? "the rare reference book" : `${count} rare reference books`} it holds.`, count, lines(from.entries, "Reference Book"))) b.note(`skill:${BOOKS[id]}`, "Advantage when you Study in your Bastion", o.src);
};
const ROLES: Record<string, string> = {enforcer: "intimidation", face: "deception", lookout: "perception", medic: "medicine", sneak: "stealth", thief: "sleight of hand"};

export const FACILITIES: Rule[] = [
	charmed("arcane study|xdmg", "identify|xphb", "The Charm allows you to cast Identify without expending a spell slot or using Material components."),
	charmed("observatory|xdmg", "contact other plane|xphb", "The Charm allows you to cast Contact Other Plane without expending a spell slot."),
	charmed("reliquary|xdmg", "greater restoration|xphb", "The Charm allows you to cast Greater Restoration once without expending a spell slot or using Material components."),
	charmed("sanctuary|xdmg", "healing word|xphb", "The Charm allows you to cast Healing Word once without expending a spell slot."),
	charmed("soup kitchen|au", "goodberry|xphb", "The Charm allows you to cast Goodberry once without expending a spell slot."),
	charmed("séance parlor|rhw", "speak with dead|xphb", "After spending a Long Rest in your Séance Parlor, you can cast Speak with Dead immediately without expending a spell slot or needing Material components."),
	room("lightning generator|rhw", ["You can expend 1 charge from the Charm to cast the Telekinesis spell.", "The Charm has 3 charges."], {gain: (b, o) => charm(b, o, "telekinesis|xphb", 3)}),
	room("sanctum|xdmg", ["The Charm allows you to cast Heal once without expending a spell slot.", "While the Sanctum exists, you always have the Word of Recall spell prepared."], {gain: (b, o) => {
		charm(b, o, "heal|xphb");
		b.onFinish(() => b.addSpell({uid: "word of recall|xphb", how: "always", ability: b.casters[0]?.ability ?? null, caster: b.casters[0]?.id, from: o.src}));
	}}),
	room("lighthouse|au", ["After spending a Long Rest in your Lighthouse, you gain the Charm of Darkvision (see the Dungeon Master's Guide)."], {gain: (b, o) => gift(b, o, "charm of darkvision|xdmg")}),
	room("ancient altar|rhw", ["After spending a Long Rest in your Ancient Altar, you gain a magical Charm that lasts for 7 days or until you use it."], {gain: (b, o) => gift(b, o, "blasphemous charm|rhw")}),
	room("spirit vault|rhw", ["After spending a Long Rest in your Spirit Vault, you gain one of the following magical Charms:", "Intelligence, Wisdom, or Charisma is your spellcasting ability for the Charm's spells (choose each time you gain this Charm)."], {gain: (b, o) => {
		const [uid] = ask(b, o, "charm", "charm", "Each Long Rest there gives you one of these. You may take the other one next time.", 1, gifts(b, o.ent.entries), {rest: "After spending a Long Rest in your Spirit Vault, you gain one of the following magical Charms:"});
		if (uid) gift(b, o, uid);
	}}),
	room("museum|efa", ["The effect of the Charm depends on the origin of the treasure in your Museum.", "If you do so, the Museum can have two treasures with different origins."], {gain: (b, o) => {
		for (const uid of ask(b, o, "charm", "treasure", "Where does the treasure in your Museum come from? It decides which charm studying it brings.", vast(o) ? 2 : 1, gifts(b, o.ent.entries))) gift(b, o, uid);
	}}),
	room("manifest zone|efa", ["Choose the plane when you build this facility."], {gain: (b, o) => {
		const [uid] = ask(b, o, "plane", "plane", "Choose the plane whose energy fills it. It decides which charm its rites bring.", 1, gifts(b, o.ent.entries).map(x => ({...x, label: x.label.replace("Manifest Charm of ", "")})));
		if (uid) gift(b, o, uid, "new order to the room");
	}}),

	room("archive|xdmg", ["You can choose one of the following options (your DM might make more options available):", "If you do so, you gain two additional reference books chosen from the list above."], {gain: (b, o) => books(b, o, vast(o) ? 3 : 1)}),
	room("cult of the dragon archive|frhof", ["You have Advantage on Intelligence (Nature or Religion) checks you make in your Bastion when you take the Study action to recall lore about Dragons, Tiamat, or the Cult of the Dragon.", "If you do so, you gain two reference books chosen from those listed in the Archive entry in chapter 8 of the Dungeon Master's Guide."], {gain: (b, o) => {
		adv(b, o, ["skill:nature", "skill:religion"], "Advantage when you Study dragon lore in your Bastion");
		if (vast(o)) books(b, o, 2);
	}}),
	room("garden|xdmg", ["Each time you add a Garden to your Bastion, choose its type from the options in the Garden Types table.", "A Vast Garden is equivalent to two Roomy Gardens and can include two of the same type of Garden or two different types."], {gain: (b, o) => {
		const kinds = () => rows(o, "Garden Types");
		ask(b, o, "type", "what grows there", "Choose what grows in it. Your people can plant something else later, which takes 21 days.", 1, kinds());
		if (vast(o)) ask(b, o, "type2", "the second garden", "A Vast garden is two gardens in one. Choose what grows in the other half.", 1, kinds());
	}}),
	room("guildhall|xdmg", ["Choose the type of guild from the options in the Sample Guilds table, or work with your DM to create a new guild."], {gain: (b, o) => { ask(b, o, "guild", "your guild", "You are its guild master. Choose the guild, or make your own with your DM.", 1, rows(o, "Sample Guilds")); }}),
	room("training area|xdmg", ["When a Training Area becomes part of your Bastion, choose one trainer from the Expert Trainers table."], {gain: (b, o) => { ask(b, o, "trainer", "trainer", "Choose who trains people there. You can replace the trainer on each Bastion turn.", 1, rows(o, "Expert Trainers")); }}),
	room("workshop|xdmg", ["The Workshop comes equipped with six different kinds of Artisan's Tools, chosen from the following list:", "If you do so, the Workshop gains two additional hirelings and three additional Artisan's Tools (chosen from the list above).", "After spending an entire Short Rest in your Workshop, you gain Heroic Inspiration."], {gain: (b, o) => {
		ask(b, o, "tools", "tools", "Choose the Artisan's Tools it is equipped with. They decide what can be made there.", vast(o) ? 9 : 6, lines(o.ent.entries, "Artisan's Tools"));
		b.resource(`${o.id}:inspiration`, "Source of Inspiration", num(1, "Workshop", o.src), "Long Rest", o.src);
	}}),
	room("sacristy|xdmg", ["Having a Sacristy allows you to regain one expended spell slot of level 5 or lower after spending an entire Short Rest in your Bastion."], {gain: (b, o) => b.resource(`${o.id}:slot`, "Spell Refreshment", num(1, "Sacristy", o.src), "Long Rest", o.src)}),
	room("pub|xdmg", ["The Pub has one magical beverage on tap, chosen from the options below:", "If you do so, the Pub can have two magical beverages from the Pub Special list on tap at a time."], {gain: (b, o) => { ask(b, o, "tap", "on tap", "Choose the magical drink it serves. You can switch at the start of a Bastion turn.", vast(o) ? 2 : 1, lines(o.ent.entries, "Pub Special")); }}),
	room("stable|xdmg", ["Each Stable you add to your Bastion comes with one Riding Horse or Camel and two Ponies or Mules"], {gain: (b, o) => {
		ask(b, o, "mount", "the large mount", "It comes with one of these.", 1, [["riding horse", "Riding Horse"], ["camel", "Camel"]].map(([u, label]) => ({id: u, label, kind: "creature" as const, uid: `${u}|xmm`})));
		ask(b, o, "small", "the small mounts", "It also comes with two of these.", 1, [["pony", "Two Ponies"], ["mule", "Two Mules"]].map(([u, label]) => ({id: u, label, kind: "creature" as const, uid: `${u}|xmm`})));
	}}),
	room("heist planning chamber|au", ["A character who prepares for a theft or infiltration using the model for at least 8 hours chooses one of the following roles.", "a character preparing for a heist can choose two roles, gaining the benefits of both.", "Advantage on Charisma (Intimidation) checks", "Advantage on Charisma (Deception) checks", "Advantage on Wisdom (Perception) checks", "Advantage on Wisdom (Medicine) checks", "Advantage on Dexterity (Stealth) checks", "Advantage on Dexterity (Sleight of Hand) checks"], {gain: (b, o) => {
		for (const id of ask(b, o, "role", "your role", "Once you have prepared with the model for 8 hours, choose your role in the heist. It counts for 7 days near that building.", vast(o) ? 2 : 1, lines(o.ent.entries, "Heist Preparations"), {optional: true})) b.note(`skill:${ROLES[id]}`, "Advantage within 1 mile of the building you prepared for", o.src);
	}}),
	room("dragonmark outpost|efa", ["When you finish a Long Rest in your Bastion, you gain one extra spell slot of level 2.", "When you add this facility to your Bastion, your Renown Score with your house increases by 1."], {gain: (b, o) => {
		if (b.features.some(f => f.kind === "feat" && /Dragonmark|\bMark of\b/.test(f.name))) b.resource(`${o.id}:slot`, "Level 2 slot for a dragonmark spell", num(1, "Dragonmark Outpost", o.src), HOME, o.src);
	}}),
	room("liminal space|rhw", ["At the end of the seventh day, you gain a Dark Gift feat of your choice."], {gain: (b, o) => {
		const [uid] = b.pick({id: `${o.id}:gift`, kind: "feat", title: "Liminal Space: Dark Gift", ask: "Once you have wandered inside for 7 days, the beings there give you a Dark Gift. Bargaining again replaces it.", count: 1, optional: true, owner: o, options: featOptions(b, f => f.category === "DG")});
		if (uid) gainFeat(b, uid, {id: `${o.id}:gift>${uid}`, step: o.step, level: b.level, from: here(o).name});
	}}),
	room("demiplane|xdmg", ["While in the Demiplane, you can take a Magic action to create a nonmagical object of your choice from nothing, causing it to appear in an unoccupied space in the Demiplane.", "You must finish a Long Rest before you can take this action again."], {gain: (b, o) => b.resource(`${o.id}:fabrication`, "Fabrication", num(1, "Demiplane", o.src), "Long Rest", o.src)}),
];

