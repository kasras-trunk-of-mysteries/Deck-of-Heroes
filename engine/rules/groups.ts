// What factions, guilds, houses, patrons and company positions change on the sheet. Everything else they give is told in the book's words.
import {num} from "../model.ts";
import {gainGift} from "../derive/extras.ts";
import {askTable} from "../derive/tables.ts";
import type {Build, Owner, Rule} from "../derive/build.ts";
import type {Option} from "../model.ts";
import {adv} from "./kit.ts";

type Extra = Omit<Rule, "kind" | "uid" | "quotes">;
/** One step of a group: `step("harpers|frhof", "renown 10", [...], {...})`. */
const step = (group: string, title: string, quotes: string[], r: Extra): Rule => ({kind: "group", uid: `${group}#${title}`, quotes, ...r});

/** Adds what was taken to the feature's own text, so the sheet shows it. */
const show = (b: Build, o: Owner, entries: any[]): void => { const f = b.features.find(x => x.uid === o.ent._uid); if (f && entries.length) f.entries = [...f.entries, ...entries]; };
const rowsText = (l: Option[]) => l.map(x => ({type: "entries", name: "Yours", entries: x.text ?? [x.label]}));
/** "Roll on the Harper Trinkets table": the table stands in the trinket's own entry. */
const trinket = (group: string, item: string, quote: string): Rule => step(group, "trinket", [quote], {gain: (b, o) => {
	const t = b.db.need("item", item).entries!.find((e: any) => e.type === "table");
	show(b, o, rowsText(askTable(b, o, t, {title: `${o.src.label.split(":")[0]}: trinket`, ask: "Roll for your trinket, or take the one you like."})));
}});
/** One thing to learn from a list of languages, tools and skills. It takes time in the story, so it can wait. */
function learn (b: Build, o: Owner, r: {langs?: string[]; tools?: string[]; skills?: string[]; ask: string; optional?: boolean}): void {
	b.defer(23, () => {
		const langs = r.langs?.[0] === "any" ? b.db.all("language").filter(l => l._mine || l.source === b.coreSource.toUpperCase() || (l.source === "WoW" && o.ent.source === "WoW")).filter(l => l.type !== "secret").map(l => l.name) : r.langs ?? [];
		const tools = r.tools?.[0] === "any" ? b.toolList() : r.tools?.[0]?.startsWith("type:") ? r.tools.flatMap(t => (t.startsWith("type:") ? b.toolList(t.slice(5)) : b.db.get("item", b.toolUid(t)) ?? [])) : (r.tools ?? []).flatMap(t => b.db.get("item", b.toolUid(t)) ?? b.db.get("item", `${t}|phb`) ?? []);
		const options: Option[] = [
			...b.skillOptions(r.skills ?? []).map(x => ({...x, id: `skill:${x.id}`, group: "Skills"})),
			...b.toolOptions(tools).map(x => ({...x, id: `tool:${x.id}`, group: "Tools"})),
			...[...new Set(langs)].toSorted().map((l): Option => { const have = b.languages.get(l.toLowerCase()), e = b.db.all("language").find(x => x.name === l && (x.source === o.ent.source || x.source === b.coreSource.toUpperCase())); return {id: `lang:${l}`, label: l, group: "Languages", ...(e ? {kind: "language" as const, uid: e._uid} : {}), blocked: have ? `You already know this from ${have.from.label}` : undefined}; }),
		];
		if (new Set(options.map(x => x.group)).size < 2) for (const x of options) delete x.group;
		for (const id of b.pick({id: `${o.id}:learn`, kind: "skillOrTool", title: `${o.src.label}: training`, ask: r.ask, count: 1, options, owner: o, optional: r.optional ?? true, again: x => { const [k, n] = [x.slice(0, x.indexOf(":")), x.slice(x.indexOf(":") + 1)]; return k === "skill" ? b.hasSkill(n) : k === "tool" ? b.hasTool(n) : undefined; }})) {
			const [kind, name] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
			if (kind === "skill") b.trainSkill(name, o.src);
			else if (kind === "tool") b.trainTool(b.db.get("item", b.toolUid(name)) ? b.toolUid(name) : `${name}|phb`, o.src);
			else b.addLanguage(name, o.src);
		}
	});
}
const TRAINER = "If you spent 30 days with the trainer, choose what you learned.";
/** Azeroth: "You can spend 30 days with a trainer to learn Goblin or gain proficiency with Alchemist's Supplies". */
const trainer = (group: string, name: string, quote: string, langs: string[], tools: string[] = [], skills: string[] = []): Rule =>
	step(`${group}|wow`, `renown 3+: ${name}: friendly`, [quote], {gain: (b, o) => learn(b, o, {langs, tools, skills, ask: TRAINER})});
/** A blessing that lasts as long as the score does. */
const blessed = (group: string, title: string, reward: string, quote: string): Rule => step(group, title, [quote], {gain: (b, o) => gainGift(b, "reward", reward, {id: `${o.id}:gift`, step: o.step, level: o.level, cls: undefined, from: o.from})});
const spell30 = (group: string, spell: string): Rule => step(`${group}|au`, "renown 30", ["Intelligence, Wisdom, or Charisma is your spellcasting ability for this spell (choose when you gain this reward)."], {gain: (b, o) => b.spellField([{ability: {choose: ["int", "wis", "cha"]}, prepared: {_: {daily: {"1": [`${spell}|xphb`]}}}}], o)});
const skill = (group: string, title: string, quote: string, s: string): Rule => step(group, title, [quote], {gain: (b, o) => b.trainSkill(s, o.src)});
const RELIGION = "Each member of your party gains proficiency in the Religion skill, if the character doesn't already have it.";
/** "Each member of the party can grant advantage…": once per long rest. */
const assist = (group: string, quote: string, src: "Long Rest" = "Long Rest"): Rule => step(group, "group assistance", [quote], {uses: () => [{max: num(1, "Once"), back: src}], gain: (b, o) => b.note("checks", "Another member of your group can give you Advantage, once per Long Rest each", o.src)});
const ASSIST_TCE = "Once a party member grants this advantage, that individual can't do so again until they finish a long rest.";
const KIT = "proficiencies and starting equipment";
const job = (position: string, quote: string, r: {tools: string[]; choose?: string[]}): Rule => step(`${position}|ai`, `rank 1+: ${KIT}`, [quote], {gain: (b, o) => { for (const t of r.tools) b.trainTool(`${t}|phb`, o.src); if (r.choose) learn(b, o, {tools: r.choose, ask: "Choose what your position trained you in.", optional: false}); }});

const FRHOF: [string, string, string][] = [
	["cult of the dragon", "cult of the dragon trinket", "Roll on the Cult of the Dragon Trinkets table to determine what trinket you have from your time with the Cult of the Dragon."],
	["emerald enclave", "emerald enclave trinket", "Roll on the Emerald Enclave Trinkets table to determine what trinket you have from your time with the Emerald Enclave."],
	["harpers", "harper trinket", "Roll on the Harper Trinkets table to determine what trinket you have from your time with the Harpers."],
	["lords' alliance", "lords' alliance trinket", "Roll on the Lords' Alliance Trinkets table to determine what trinket you have from your time with the Lords' Alliance."],
	["order of the gauntlet", "order of the gauntlet trinket", "Roll on the Gauntlet Trinkets table to determine what trinket you have from your time with the Order of the Gauntlet."],
	["the purple dragon knights", "purple dragon knight trinket", "Roll on the Purple Dragon Knight Trinkets table to determine what trinket you have from your time with the Purple Dragon Knights."],
	["red wizards", "red wizard trinket", "Roll on the Red Wizard Trinkets table to determine what trinket you have from your time with the Red Wizards."],
	["zhentarim", "zhentarim trinket", "Roll on the Zhentarim Trinkets table to determine what trinket you have from your time with the Zhentarim."],
];
const AU: [string, string, string][] = [
	["bejeweled conclave", "enthrall", "Roll on the Bejeweled Conclave Trinkets table to determine what trinket you have from your time with the Bejeweled Conclave."],
	["bringers of cosmic dawn", "alter self", "Roll on the Bringers of Cosmic Dawn Trinkets table to determine what trinket you have from your time with the Bringers of Cosmic Dawn."],
	["covenant of the grave", "speak with dead", "Roll on the Covenant of the Grave Trinkets table to determine what trinket you have from your time with the covenant."],
	["crucible keepers", "daylight", "Roll on the Crucible Keepers Trinkets table to determine what trinket you have from your time in the Crucible Keepers."],
	["horizon weavers", "misty step", "Roll on the Horizon Weavers Trinkets table to determine what trinket you have from your time with the Horizon Weavers."],
	["ninth quill", "nondetection", "Roll on the Ninth Quill Trinkets table to determine what trinket you have from your time with the Ninth Quill."],
	["phantasmic circus", "mirror image", "Roll on the Phantasmic Circus Trinkets table to determine what trinket you have from your time with the Phantasmic Circus."],
	["seers of sea and sky", "locate object", "Roll on the Seers of Sea and Sky Trinkets table to determine what trinket you have from your time with the Seers of Sea and Sky."],
	["sheltering hands", "warding bond", "Roll on the Sheltering Hands Trinkets table to determine what trinket you have from your time with the Sheltering Hands."],
];
const SCHOOLING = ["arcana", "history", "nature", "religion"];
const persona = (title: string, quote: string): Rule => step("harpers|frhof", title, [quote], {gain: (b, o) => {
	const t = b.db.need("group", "harpers|frhof")._tables.find((x: any) => x.caption === "Harper Personas");
	show(b, o, rowsText(askTable(b, o, t, {title: "Harper persona", ask: "Roll for the false identity you learn, or take the one you like."})));
}});

export const GROUPS: Rule[] = [
	...FRHOF.map(([g, item, q]) => trinket(`${g}|frhof`, `${item}|frhof`, q)),
	...AU.map(([g, , q]) => trinket(`${g}|au`, `${g} trinket|au`, q)),
	...AU.map(([g, s]) => spell30(g, s)),
	persona("renown 10", "The first time your Renown Score reaches 10, you learn one persona from the Harper Personas table."),
	persona("renown 25", "The first time your Renown Score reaches 25, you receive a Harper Pin (silver) and learn an additional persona from the Harper Personas table."),
	persona("renown 40", "The first time your Renown Score reaches 40, you receive a Harper Pin (golden) and learn an additional persona from the Harper Personas table."),
	step("emerald enclave|frhof", "renown 10", ["The first time your Renown Score reaches 10, a Caretaker teaches you Druidic."], {gain: (b, o) => b.addLanguage("Druidic", o.src)}),
	step("red wizards|frhof", "renown 15+", ["You have Advantage on ability checks made to influence a creature while bartering to buy or sell a magic item."], {gain: (b, o) => adv(b, o, ["checks"], "Advantage to influence a creature while bartering for a magic item")}),
	step("zhentarim|frhof", "renown 40+", ["In Zhentarim-controlled settlements, you have Advantage on Charisma (Intimidation) checks made to influence others."], {gain: (b, o) => adv(b, o, ["skill:intimidation"], "Advantage in settlements the Zhentarim control")}),
	step("bringers of cosmic dawn|au", "renown 50+", ["You have Advantage on saving throws made to avoid or end the Grappled and Poisoned conditions."], {gain: (b, o) => adv(b, o, ["saves"], "Advantage to avoid or end the Grappled and Poisoned conditions")}),
	step("flaming fist|fraif", "renown 15+", ["You have Advantage on any ability checks made to influence residents of the Lower City, as such residents fear the consequences if they aren't polite."], {gain: (b, o) => adv(b, o, ["checks"], "Advantage to influence residents of the Lower City")}),
	step("commoner crew|fraif", "renown 10", ["The first time your Renown Score reaches 10, you gain proficiency with one Artisan's Tools set of your choice."], {gain: (b, o) => learn(b, o, {tools: ["type:AT"], ask: "Choose the artisan's tools you learn.", optional: false})}),
	step("genie faction|fraif", "renown 50", ["The first time your Renown Score reaches 50, the ruler grants you a Blessing of your choice (see chapter 3 of the Dungeon Master's Guide)."], {gain: (b, o) => {
		const list = b.db.all("reward").filter(e => e.type === "Blessing" && e.source === "XDMG");
		for (const u of b.pick({id: `${o.id}:blessing`, kind: "list", title: "The ruler's Blessing", ask: "Choose the Blessing you are granted.", count: 1, owner: o, options: list.map(e => ({id: e._uid, label: e.name, kind: "reward" as const, uid: e._uid}))})) gainGift(b, "reward", u, {id: `${o.id}:gift`, step: o.step, level: o.level, cls: undefined, from: o.from});
	}}),

	trainer("darnassus", "darnassus", "You can spend 30 days with a trainer to learn Darnassian or Thalassian or to gain proficiency with the Herbalism Kit", ["Darnassian", "Thalassian"], ["herbalism kit"]),
	trainer("exodar", "exodar", "You can spend 30 days with a trainer to learn the Draenei language or gain proficiency with Glassblower's Tools or Jeweler's Tools", ["Draenei"], ["glassblower's tools", "jeweler's tools"]),
	trainer("gilneas", "gilneas", "You can spend 30 days with a trainer to learn Common or Common Sign Language or gain proficiency with Leatherworker's Tools", ["Common", "Common Sign Language"], ["leatherworker's tools"]),
	trainer("gnomeregan", "gnomeregan", "You can spend 30 days with a trainer to learn Gnomish or gain proficiency with Tinker's Tools", ["Gnomish"], ["tinker's tools"]),
	trainer("ironforge", "ironforge", "You can spend 30 days with a trainer to learn Dwarven or gain proficiency with Mason's Tools or Smith's Tools", ["Dwarven"], ["mason's tools", "smith's tools"]),
	trainer("obsidian warders", "obsidian warders", "You can spend 30 days with a trainer to learn Draconic or gain proficiency in History", ["Draconic"], [], ["history"]),
	trainer("stormwind", "stormwind", "You can spend 30 days with a trainer to learn Common or Common Sign Language or gain proficiency with Weaver's Tools", ["Common", "Common Sign Language"], ["weaver's tools"]),
	trainer("tushui", "tushui", "You can spend 30 days with a trainer to learn the Pandaren language or gain proficiency with Brewer's Supplies or Cook's Utensils", ["Pandaren"], ["brewer's supplies", "cook's utensils"]),
	trainer("bilgewater cartel", "bilgewater cartel", "You can spend 30 days with a trainer to learn the Goblin language or gain proficiency with Alchemist's Supplies", ["Goblin"], ["alchemist's supplies"]),
	trainer("dark talons", "dark talons", "You can spend 30 days with a trainer to learn Draconic or gain proficiency in History", ["Draconic"], [], ["history"]),
	trainer("darkspear tribe", "darkspear tribe", "You can spend 30 days with a trainer to learn Zandali or gain proficiency in Religion", ["Zandali"], [], ["religion"]),
	trainer("huojin", "huojin", "You can spend 30 days with a trainer to learn the Pandaren language or gain proficiency with Brewer's Supplies or Cook's Utensils", ["Pandaren"], ["brewer's supplies", "cook's utensils"]),
	trainer("orgrimmar", "orgrimmar", "You can spend 30 days with a trainer to learn Orcish, Orcish Sign Language, or Vulpera or to gain proficiency with Leatherworker's Tools", ["Orcish", "Orcish Sign Language", "Vulpera"], ["leatherworker's tools"]),
	trainer("silvermoon city", "silvermoon city", "You can spend 30 days with a trainer to learn Shalassian or Thalassian or to gain proficiency with Carpenter's Tools, Potter's Tools, or Woodcarver's Tools", ["Shalassian", "Thalassian"], ["carpenter's tools", "potter's tools", "woodcarver's tools"]),
	trainer("thunder bluff", "thunder bluff", "You can spend 30 days with a trainer to learn Taur-ahe or gain proficiency with the Herbalism Kit", ["Taur-ahe"], ["herbalism kit"]),
	trainer("undercity", "undercity", "You can spend 30 days with a trainer to learn the Forsaken language or gain proficiency with Alchemist's Supplies", ["Forsaken"], ["alchemist's supplies"]),
	trainer("cenarion circle", "cenarion circle", "You can spend 30 days with a trainer to learn Druidic or gain proficiency in Nature", ["Druidic"], [], ["nature"]),
	trainer("earthen ring", "earthen ring", "You can spend 30 days with a trainer to learn the Kalimag language", ["Kalimag"]),
	trainer("steamwheedle cartel", "steamwheedle cartel", "You can spend 30 days with a trainer to learn the Goblin language or gain proficiency with Alchemist's Supplies or Tinker's Tools", ["Goblin"], ["alchemist's supplies", "tinker's tools"]),
	trainer("valdrakken accord", "valdrakken accord", "You can spend 30 days with a trainer to learn Draconic", ["Draconic"]),
	...["explorers' league", "reliquary"].flatMap(g => [
		trainer(g, "explorers' league/reliquary", "You can spend 30 days with a trainer to learn any language from the language tables in chapter 2 or gain proficiency in History", ["any"], [], ["history"]),
		step(`${g}|wow`, "renown 10+: explorers' league/reliquary: honored", ["you have Advantage on Intelligence (History) checks to assemble fragments into a complete relic."], {gain: (b, o) => adv(b, o, ["skill:history"], "Advantage to assemble fragments into a complete relic")}),
	]),
	step("kirin tor|wow", "renown 10+: kirin tor: honored", ["An archmage spends 30 days teaching you, so you learn a language from the tables in chapter 2 or gain proficiency with a tool"], {gain: (b, o) => learn(b, o, {langs: ["any"], tools: ["any"], ask: "If an archmage spent 30 days teaching you, choose what you learned."})}),
	step("gilneas|wow", "renown 10+: gilneas: honored", ["You gain a +2 bonus to ability checks you make to skin a creature"], {gain: (b, o) => b.note("checks", "+2 to skin a creature", o.src)}),
	step("huojin|wow", "renown 10+: huojin: honored", ["You have Advantage on Initiative rolls as long as your Renown Score with the Huojin is 10+."], {gain: (b, o) => adv(b, o, ["initiative"])}),
	blessed("huojin|wow", "renown 25+: huojin: revered", "blessing of health|xdmg", "You receive the Blessing of Health"),
	blessed("tushui|wow", "renown 25+: tushui: revered", "blessing of understanding|xdmg", "You receive the Blessing of Understanding"),
	blessed("valdrakken accord|wow", "renown 10+: valdrakken accord: honored", "blessing of the proto-whelp|wow", "You receive the Blessing of the Proto-Whelp."),

	...["academy", "ancient being", "aristocrat", "criminal syndicate", "guild", "military force", "religious order", "sovereign"].map(g => assist(`${g}|tce`, ASSIST_TCE)),
	...["archmage", "esoteric institution", "magical entity", "political faction", "trickster", "wizards' circle"].map(g => assist(`${g}|au`, "As a result of this connection, each member of your party can grant Advantage on a D20 Test made by another member of the party.")),
	assist("morgrave university|efa", "As a result of this unity, each member of your party can grant Advantage to a D20 Test made by another member of the party."),
	...["adventurer's guild", "candlekeep", "church of sune", "emerald enclave", "flaming fist", "harpers", "knights of bahamut", "order of icarus", "raven circle", "shadow thieves"].map(g => assist(`${g}|mabjov`, "Once a party member grants this advantage that individual can't do so again until they finish a long rest.")),
	skill("religious order|tce", "proficiencies", RELIGION, "religion"), skill("religious order|erlw", "proficiencies", RELIGION, "religion"), skill("church of sune|mabjov", "proficiencies", RELIGION, "religion"),
	skill("emerald enclave|mabjov", "proficiencies", "Each member of your party gains proficiency in the Survival skill, if the character doesn't already have it.", "survival"),
	step("guild|tce", "equipment", ["When you make an ability check with a set of artisan's tools using the guild's equipment, add double your normal proficiency bonus to the check."], {gain: (b, o) => b.note("checks", "Double your Proficiency Bonus with artisan's tools and the guild's equipment", o.src)}),
	step("academy|tce", "training", ["In addition, you can gain proficiency in the Arcana, History, Nature, or Religion skills by this method, as if you were learning a language.", "A character can learn only one of these skills in this way."], {gain: (b, o) => learn(b, o, {skills: SCHOOLING, ask: "If you spent the time and the money, choose the skill the academy taught you."})}),
	step("university|erlw", "training", ["In addition, you can gain proficiency in the Arcana, History, Nature, or Religion skills by this method, as if you were learning a language.", "A character can only learn one of these skills in this way."], {gain: (b, o) => learn(b, o, {skills: SCHOOLING, ask: "If you spent the time and the money, choose the skill the university taught you."})}),
	step("esoteric institution|au", "training", ["You can spend 30 days in classes to gain one of the following benefits of your choice:", "You can gain proficiency in only one skill in this way.", "You gain proficiency with a tool of your choice.", "You learn a language of your choice."], {gain: (b, o) => learn(b, o, {skills: SCHOOLING, tools: ["any"], langs: ["any"], ask: "If you spent 30 days in classes, choose what you learned."})}),
	step("morgrave university|efa", "training", ["You can spend 30 days in classes to gain one of the following benefits:", "You gain proficiency with a tool.", "You learn a language."], {gain: (b, o) => learn(b, o, {skills: SCHOOLING, tools: ["any"], langs: ["any"], ask: "If you spent 30 days in classes, choose what you learned."})}),
	step("candlekeep|mabjov", "languages", ["You can learn a new language while at Candlekeep."], {gain: (b, o) => learn(b, o, {langs: ["any"], ask: "If you spent the workweeks at Candlekeep, choose the language you learned."})}),
	step("magical entity|au", "name drop", ["When you make a Charisma (Intimidation) check to influence a creature, you can name your group patron, granting you Advantage on the check."], {gain: (b, o) => adv(b, o, ["skill:intimidation"], "Advantage when you name your group's patron")}),

	job("cartographer", "As a rank 1 cartographer, you gain proficiency with cartographer's tools, and your choice of vehicles (land) or vehicles (water).", {tools: ["cartographer's tools"], choose: ["vehicles (land)", "vehicles (water)"]}),
	job("decisionist", "As a rank 1 decisionist, you gain proficiency with a musical instrument (horn).", {tools: ["horn"]}),
	job("documancer", "As a rank 1 documancer, you gain proficiency with calligrapher's supplies.", {tools: ["calligrapher's supplies"]}),
	step("documancer|ai", "rank 1+: gift of words", ["At rank 1, you are fluent in the semi-arcane language of documancy.", "This knowledge grants you advantage on Intelligence checks to decipher codes or similar scripts."], {gain: (b, o) => { b.addLanguage("Documancy", o.src); adv(b, o, ["checks"], "Advantage on Intelligence checks to decipher codes"); }}),
	step("documancer|ai", "rank 3+: document flexibility", ["Also at rank 3, you gain proficiency with a forgery kit."], {gain: (b, o) => b.trainTool("forgery kit|phb", o.src)}),
	job("hoardsperson", "As a rank 1 hoardsperson, you gain proficiency with jeweler's tools.", {tools: ["jeweler's tools"]}),
	job("loremonger", "As a rank 1 loremonger, you gain one of the following proficiencies of your choice: artisan's tools (choose type), navigator's tools, vehicles (land), or vehicles (water).", {tools: [], choose: ["type:AT", "navigator's tools", "vehicles (land)", "vehicles (water)"]}),
	job("obviator", "As a rank 1 obviator, you gain proficiency with alchemist's supplies.", {tools: ["alchemist's supplies"]}),
	step("obviator|ai", "rank 3+: travel alchemical kit", ["You gain proficiency with a poisoner's kit as part of this upgrade."], {gain: (b, o) => b.trainTool("poisoner's kit|phb", o.src)}),
	job("occultant", "As a rank 1 occultant, you gain proficiency with one of the following of your choice: cook's utensils, leatherworker's tools, or weaver's tools.", {tools: [], choose: ["cook's utensils", "leatherworker's tools", "weaver's tools"]}),
	job("secretarian", "As a rank 1 secretarian, you gain proficiency with one of the following of your choice: gaming set, musical instrument, or disguise kit.", {tools: [], choose: ["type:GS", "type:INS", "disguise kit"]}),
	step("cartographer|ai", "rank 4+: elder cartographer's glossography", ["The elder cartographer's glossography grants advantage on Intelligence or Wisdom checks related to geographical features or locations."], {gain: (b, o) => adv(b, o, ["checks"], "Advantage on Intelligence or Wisdom checks about places and geography")}),
];
