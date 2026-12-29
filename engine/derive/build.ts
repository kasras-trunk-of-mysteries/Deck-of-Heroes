// The workbench a character is built on: it collects what each rule grants and every choice still to make.
import type {Db, Kind} from "../loader/load.ts";
import type {Ent} from "../loader/copy.ts";
import type {Attack} from "../model.ts";
import {
	ABILITIES, ABILITY_NAME, cap, DM, modOf, num, sum,
	type Ability, type Caster, type Character, type Defense, type Choice, type ChoiceKind, type Companion, type PetBonus, type Edition, type Feature, type FeatureNumber, type GrantedSpell, type Note, type Num, type Option, type Own, type Part, type Phase, type Resource, type Src, type Step, signed,
} from "../model.ts";
import {parseSpellFilter, spellsFor, type SpellFilter} from "./spellfilter.ts";
import {plain, said} from "../text.ts";
import type {Sidekick} from "./companions.ts";
import {tonguesOf, type Tongue, type World} from "./worlds.ts";
import {gainAll} from "./gains.ts";
import {nameOfOwn, optionId} from "../own.ts";
import {readDcs, readFree, readUses, type Uses} from "./autonumbers.ts";
import {tellWhence} from "./whence.ts";
import {limitCasting, mergeSame, namedIn, rootOf, sameRoot, settleCosts, settleFree, settleLevels} from "./free.ts";
import {inField, readable} from "./readers.ts";
import {baseWeapon, type Worn} from "./combat.ts";
import {stranger} from "./beyond.ts";

/** Something that grants rules: a species, a feat taken in one place, a class feature and so on. */
export interface Owner {
	/** Prefix for its choice ids. Must stay the same between versions, or saved picks are lost. */
	id: string;
	src: Src;
	ent: Ent;
	step: Step;
	/** Character level at which it was gained. */
	level: number;
	/** The class whose level counts for it, if any. */
	cls?: string;
	/** The ability a feat raised, for rules that say "the ability increased by this feat". */
	ability?: Ability;
	from: string;
}

/** A bonus to spells, for all of them or only for those of some classes or of one ability. */
export interface SpellPart extends Part { only?: {classes?: string[]; ability?: Ability} }

export interface Rule {
	kind: Kind;
	uid: string;
	/** The sentences this rule implements, word for word from the book. Checked by the audit. */
	quotes: string[];
	/** Runs when the feature is gained: proficiencies, choices, spells. */
	gain? (b: Build, o: Owner): void;
	/** Runs once every score is known: numbers. */
	finish? (b: Build, o: Owner): void;
	/** Replaces how a structured field is applied, because the text says more than the field. */
	replaces?: string[];
	/** The sentences are in a rulebook chapter rather than in the entry itself: "xphb", or the file for an adventure. */
	book?: string;
	/** For a rule that only quotes: which other part of the engine carries it out. */
	by?: string;
	/** The named blocks of this feature are alternatives, although the data doesn't mark them as a list to choose from. */
	choose?: {count?: number; under?: string};
	/** A caster whose spells must come from certain schools, apart from a few that may be any. `any` steps up by class level. */
	schools?: {of: string[]; names: string; any: [number, number][]};
	/** Not shown on the sheet, because the feat or pick it gives is shown instead. */
	quiet?: boolean;
	/** Corrects starting gear where a data field leaves out what the text says. */
	gear?: (list: any[]) => any[];
	/** Rules for changing a pick later, by the name of the pick. Their quotes are checked too. */
	swaps?: Record<string, NonNullable<Choice["swap"]>>;
	/** Limited uses, when the plain reading of the text would miss a table or a later increase. */
	uses?: (b: Build, o: Owner) => {name?: string; max: Num; back: string; die?: string}[];
	/** Sentences of an item that are true for this hero although something has to happen or be so first. The reader carries them out. */
	holds?: string[];
	/** Whether what `holds` names is true for this hero. Without it, it always is. */
	when?: (b: Build, o: Owner) => boolean;
	/** What an item does before anyone can say which armor is worn: scores and training. */
	early?: (b: Build, o: Owner) => void;
	/** What an item changes about how many spells a class prepares. Runs before they are chosen, long before the rest of the gear. */
	study?: (b: Build, src: Src) => void;
	/** What an item does for somebody who isn't attuned to it. */
	unattuned?: (b: Build, o: Owner) => void;
	/** This rule says itself how its spells are cast without a slot, so their wording isn't read again. */
	casts?: boolean;
}

export interface PickRequest {
	id: string;
	kind: ChoiceKind;
	title: string;
	ask: string;
	count: number;
	options: Option[];
	owner: Owner;
	each?: number;
	optional?: boolean;
	roll?: string;
	swap?: Choice["swap"];
	step?: Step;
	/** Taken when nothing has been saved, because the text names a starting pick. */
	fallback?: string[];
	/** Asked again once everything is settled: did a later choice bring this option already? */
	again?: (id: string) => string | undefined;
}

export const SKILLS: Record<string, Ability> = {
	"acrobatics": "dex", "animal handling": "wis", "arcana": "int", "athletics": "str", "deception": "cha", "history": "int", "insight": "wis", "intimidation": "cha", "investigation": "int",
	"medicine": "wis", "nature": "int", "perception": "wis", "performance": "cha", "persuasion": "cha", "religion": "int", "sleight of hand": "dex", "stealth": "dex", "survival": "wis",
};
const TOOL_GROUP: Record<string, string> = {anyartisanstool: "AT", anymusicalinstrument: "INS", anygamingset: "GS"};
const DAMAGE_NAME = (t: string) => cap(t);
/** Languages named in "You can speak, read, and write Common, Quori, and one other language", apart from Common. */
function languagesIn (entries: any): string[] {
	const m = /(?:speak, read, and write|speak|know) ((?:[A-Z][\w'-]*(?: [A-Z][\w'-]*)*(?:, (?:and )?| and )?)+)/.exec(JSON.stringify(entries ?? "").replace(/\{@\w+ ([^|}]+)[^}]*\}/g, "$1"));
	return (m?.[1] ?? "").split(/, (?:and )?| and /).map(s => s.trim()).filter(s => s && s !== "Common");
}

export class Build {
	char: Character;
	db: Db;
	edition: Edition;
	level: number;
	rules: Map<string, Rule>;
	allowed: (e: Ent) => boolean;
	/** The character level being worked through, so prerequisites are checked as of that level. */
	now = 1;
	classLevels = new Map<string, number>();

	scores = Object.fromEntries(ABILITIES.map(a => [a, [] as Part[]])) as unknown as Record<Ability, Part[]>;
	skills = new Map<string, {trained: Src; expert?: Src}>();
	tools = new Map<string, {name: string; uid: string; from: Src; expert?: Src}>();
	languages = new Map<string, {name: string; from: Src}>();
	armor = new Map<string, Src>();
	/** Single suits the hero can wear without being trained in their kind, by item key. */
	armorAs = new Map<string, Src>();
	/** The armor and shield worn now, chosen as soon as every score is known. */
	worn: Worn | null = null;
	/** Numbers of an item that its data has but that aren't always there, by item key. */
	notNow = new Map<string, Set<string>>();
	weapons = new Map<string, {name: string; from: Src}>();
	/** Weapons covered by a group such as "Martial weapons that are Finesse or Light". */
	weaponsQuiet = new Set<string>();
	saves = new Map<Ability, Src>();
	resist: {type: string; from: Src; when?: string}[] = [];
	/** Immunities, vulnerabilities and conditions that can't affect the hero. */
	defenses: Defense[] = [];
	senses = new Map<string, {num: Num}>();
	notes: Note[] = [];
	hp: Part[] = [];
	initiative: Part[] = [];
	/** Bonuses to saving throws and checks beyond ability and proficiency. Worked out at the end, when all scores are known. */
	saveBonus: {on: Ability[] | "all"; part: () => Part}[] = [];
	skillBonus: {on: (skill: string, a: Ability) => boolean; part: () => Part}[] = [];
	/** Half proficiency where the hero has none, as with Jack of All Trades. */
	/** Scores that something sets to at least a number, applied once all raises are counted. */
	setScores: {a: Ability; n: number; src: Src}[] = [];
	/** Teeth and claws with attack lines of their own. */
	naturals: Attack[] = [];
	/** Raises of the Sanity score, where the table uses one. */
	sanity: Part[] = [];
	plays (id: string): boolean { return !!this.char.table?.rules?.includes(id); }
	/** `initiative`: rolling Initiative is a check it counts for as well. */
	halfSkill: {on: (skill: string, a: Ability) => boolean; up: boolean; initiative?: boolean; src: Src}[] = [];
	passiveBonus: Part[] = [];
	speed: Part[] = [];
	/** Speeds that follow the walking speed, and speeds with a number of their own. */
	speedAs = new Map<string, {times: number; from: Src}>();
	speedFixed = new Map<string, Num>();
	/** Speed that depends on the armor worn. */
	speedIf: {value: number; src: Src; when: "none" | "notHeavy"}[] = [];
	acFormulas: {label: string; make: (b: Build) => Num; noShield?: boolean; from?: Src}[] = [];
	acBonus: {value: number; src: Src; when: (s: {armor: Ent | null; shield: boolean}) => boolean}[] = [];
	mediumDexCap: {value: number; src: Src} | null = null;
	attackCount: Num = num(1, "One attack");
	critOn: Num = num(20, "Critical Hit on a 20");
	masteries: string[] = [];
	flags = new Map<string, Src>();
	features: Feature[] = [];
	resources: Resource[] = [];
	phases: Phase[] = [];
	companions: Companion[] = [];
	petBonus: PetBonus[] = [];
	/** The creature a sidekick started as, and the magic its role gives. */
	side: Sidekick | null = null;
	sideCasts: {ability: Ability; lists: SpellFilter} | null = null;
	spells: GrantedSpell[] = [];
	casters: Caster[] = [];
	feats: string[] = [];
	species: Ent | null = null;
	background: Ent | null = null;
	/** The world the campaign plays in. */
	world: World | undefined;
	/** Maneuvers, invocations and other options taken. */
	options = new Set<string>();
	/** Which sentences of an entry nothing here carries out. Set by the ledger. */
	openIn: (e: Ent, entries: any) => string[] = () => [];
	choices: Choice[] = [];
	warnings: {text: string; from?: Src}[] = [];
	/** Spells a feature takes out of the number a caster may choose freely, by caster. */
	fewer = new Map<string, number>();
	/** Spells a class may prepare on top of its table, such as with a Grimoire Infinitus. */
	morePrepared = new Map<string, Part[]>();
	/** What magic items add to spells and to the Proficiency Bonus. */
	spellAttack: SpellPart[] = [];
	spellDc: SpellPart[] = [];
	pbMore: Part[] = [];
	/** Spell slots beyond what the classes give. */
	slotMore: {level: number; value: number; src: Src}[] = [];
	attuneMax: Num = num(3, "Three at a time");
	/** Gear and money something homemade brings along. Copper pieces. */
	gearMore: {id: string; uid: string; qty: number; from: string}[] = [];
	coinsMore = 0;
	priceCut: {percent: number; src: Src} | null = null;
	/** Spells added to what a class can choose from, by a patron, a dragonmark or a guild. */
	expanded: {uid?: string; filter?: SpellFilter; slot: number; cls?: string; from: Src; group?: string; since?: number}[] = [];
	/** Rules this app can't carry out yet. Always shown, never skipped. */
	unfinished: {text: string; from: Src}[] = [];
	carrySize = 0;
	/** Set by a feature that changes what the hero is. */
	creatureNow: string | null = null;
	psionics = new Set<string>();
	/** Set by a species whose size changes with level. */
	sizeNow: string | null = null;
	carryTimes = 1;
	/** Bonuses to Armor Class that only sometimes apply, shown as a second number. */
	acSometimes: {label: string; part: () => Part}[] = [];
	private finishers: (() => void)[] = [];
	private waiting: {order: number; run: () => void}[] = [];

	constructor (char: Character, db: Db, rules: Map<string, Rule>, allowed: (e: Ent) => boolean) {
		this.char = char;
		this.db = db;
		this.edition = char.edition;
		this.rules = rules;
		this.allowed = allowed;
		this.level = Math.max(1, char.levels.length);
		// These two are felt everywhere, so the Dungeon Master's change is in from the start
		this.pbMore.push(...this.dm("pb"));
		this.passiveBonus.push(...this.dm("passive"));
	}

	// ------------------------------------------------------------ numbers

	get pb (): number { return Math.floor((this.level + 7) / 4) + this.pbMore.reduce((t, p) => t + p.value, 0); }
	pbNum (label = "Proficiency Bonus"): Num { return sum([{label, value: Math.floor((this.level + 7) / 4), src: {label: `Level ${this.level}`, kind: "variantrule", uid: "proficiency|xphb"}}, ...this.pbMore]); }
	/** What the Dungeon Master adds to a number, as one more line of its sum. */
	dm (id: string): Part[] { const v = this.char.dm?.num?.[id]; return v ? [{label: DM, value: v, dm: true}] : []; }
	/** The finished number with the Dungeon Master's change, if there is one. */
	tuned (id: string, n: Num): Num { const p = this.dm(id); return p.length ? {value: n.value + p[0].value, parts: [...n.parts, ...p], id} : {...n, id}; }
	/** A score as the rules give it, without the Dungeon Master's change. */
	private plainScore (a: Ability): number { return this.scores[a].reduce((t, p) => t + p.value, 0); }
	score (a: Ability): number { return this.plainScore(a) + (this.scores[a].length ? this.char.dm?.num?.[`score:${a}`] ?? 0 : 0); }
	mod (a: Ability): number { return modOf(this.score(a) || 10); }
	modPart (a: Ability): Part { return {label: `${ABILITY_NAME[a]} modifier`, value: this.mod(a)}; }
	dc (a: Ability): Num { return sum([{label: "Base", value: 8}, this.modPart(a), {label: "Proficiency Bonus", value: this.pb}]); }
	clsLevel (o: Owner): number { return o.cls ? this.classLevels.get(o.cls) || 0 : this.level; }

	/** Raises a score, never past the limit the rule states. */
	raise (a: Ability, by: number, max: number, src: Src): void {
		if (this.counted(src)) return;
		// "a character can increase his or her Sanity through level advancement"
		if ((a as string) === "san") { this.sanity.push({label: src.label, value: by, src}); return; }
		const now = this.plainScore(a);
		const gain = Math.max(0, Math.min(by, max - now));
		if (gain) this.scores[a].push({label: src.label, value: gain, src});
	}

	/** The Dungeon Master handed out finished scores, so what species and background add is in them already. A feat they give still counts. */
	counted (src: Src): boolean { return !!this.char.abilities.final && (src.kind === "species" || src.kind === "background"); }

	// ------------------------------------------------------------ order of work

	/** Runs after everything gained at this level is known, so duplicates can be seen. Lower order runs first. */
	defer (order: number, run: () => void): void { this.waiting.push({order, run}); }
	/** While levels are still being added, picks that depend on the finished list of spells (39 and up) keep waiting. */
	settle (all = false): void {
		for (;;) {
			this.waiting.sort((a, b) => a.order - b.order);
			if (!this.waiting.length || (!all && this.waiting[0].order >= 39)) return;
			this.waiting.shift()!.run();
		}
	}
	onFinish (run: () => void): void { this.finishers.push(run); }
	finish (): void { for (const f of this.finishers) f(); mergeSame(this); settleCosts(this); settleLevels(this); tellWhence(this); this.crossCheck(); }
	/** Marks what a later choice already brought, so picking it here too can't quietly undo that choice. */
	private crossCheck (): void {
		for (const [c, again] of this.again) {
			const why = new Map(c.options.flatMap(o => { const w = !o.blocked && !o.allowed && !c.picked.includes(o.id) ? again(o.id) : undefined; return w ? [[o.id, w] as const] : []; }));
			// Never at the price of leaving too little to choose from
			if (why.size && c.options.filter(o => !o.blocked && !why.has(o.id)).length >= c.count) c.options = c.options.map(o => (why.has(o.id) ? {...o, blocked: why.get(o.id)} : o));
		}
	}
	private again: [Choice, (id: string) => string | undefined][] = [];
	hasSkill = (s: string): string | undefined => { const h = this.skills.get(s); return h && `You already have this from ${h.trained.label}`; };
	hasTool = (t: string): string | undefined => { const h = this.tools.get(t); return h && `You already have this from ${h.from.label}`; };

	// ------------------------------------------------------------ choices

	/** Where each feat was taken, and as which of its versions. */
	featAt: {uid: string; id: string; as?: string}[] = [];
	/** "Initiate of High Sorcery (Lunitari)": whether a feat was taken with this answer to its own question, or as this version of it. */
	tookAs (uid: string, kind: string): boolean { return this.featAt.some(f => f.uid === uid && (!!f.as && kind.startsWith(f.as) || (this.char.picks[`${f.id}:spells`] ?? []).includes(kind))); }

	/** The ability chosen for the spells of a feat taken earlier. */
	abilityOf (feat: string): Ability | undefined {
		const at = this.featAt.find(f => f.uid.split("|")[0] === feat.toLowerCase());
		return at && (this.char.picks[`${at.id}:spellAbility`]?.[0] as Ability | undefined);
	}

	/** Registers a choice and returns the saved picks that are still legal. */
	pick (r: PickRequest): string[] {
		const saved = this.char.picks[r.id] ?? r.fallback ?? [];
		const allow = this.char.dm?.allow?.filter(x => x.startsWith(`${r.id}>`)).map(x => x.slice(r.id.length + 1));
		let options = allow?.length ? r.options.map(o => (o.blocked && allow.includes(o.id) ? {...o, blocked: undefined, allowed: o.blocked, askDm: undefined} : o)) : r.options;
		const further = allow?.filter(id => !r.options.some(o => o.id === id)).flatMap(id => stranger(this.db, r, id, this.allowed) ?? []) ?? [];
		if (further.length) options = [...options, ...further];
		const count = Math.max(0, r.count + (this.char.dm?.num?.[`count:${r.id}`] ?? 0));
		// One more answer, made at this table
		const mine = (this.char.own ?? []).filter(x => x.kind === "choice" && x.f.at === r.id);
		if (mine.length) options = [...options, ...mine.map((x): Option => ({id: optionId(x), label: nameOfOwn(x), kind: "charoption", uid: `${x.tag}|own`, group: "Made by you"}))];
		const byId = new Map(options.map(o => [o.id, o]));
		const picked: string[] = [];
		const lost: Choice["lost"] = [];
		for (const id of saved) {
			const o = byId.get(id);
			const same = picked.filter(p => p === id).length;
			if (!o) lost.push({id, why: "is no longer one of the options"});
			else if (o.blocked) lost.push({id, why: o.blocked});
			else if (r.kind === "points" ? same >= (r.each ?? 1) : same > 0) lost.push({id, why: "was picked twice"});
			else if (picked.length >= count) lost.push({id, why: "is one more than you can take"});
			else picked.push(id);
		}
		this.choices.push({
			id: r.id, kind: r.kind, title: r.title, ask: r.ask, count, given: r.count, options, picked, lost, each: r.each, optional: r.optional, roll: r.roll,
			swap: r.swap, step: r.step ?? r.owner.step, level: r.owner.level, from: r.owner.src,
		});
		if (r.again) this.again.push([this.choices.at(-1)!, r.again]);
		if (!mine.length) return picked;
		for (const x of mine) if (picked.includes(optionId(x))) this.gainOwn(x, r);
		return picked.filter(p => !p.startsWith("own:"));
	}
	/** An answer made at this table does what its own form says, since no rule of the book knows it. */
	private gainOwn (x: Own, r: PickRequest): void {
		const e = this.db.get("charoption", `${x.tag}|own`);
		if (!e) return;
		const o: Owner = {...r.owner, id: `${r.id}>${optionId(x)}`, ent: e, src: {label: e.name, kind: "charoption", uid: e._uid}, step: r.step ?? r.owner.step};
		if (e.entries.length) this.feature({uid: e._uid, kind: "charoption", name: e.name, ent: e, from: r.title, level: r.owner.level, entries: e.entries});
		gainAll(this, e._gains, o);
	}

	/** If too few options are free, options the hero already has are allowed again, so nobody can get stuck. */
	private free (options: Option[], count: number): Option[] {
		const open = options.filter(o => !o.blocked).length;
		return open >= count ? options : options.map(o => ({...o, blocked: undefined}));
	}

	// ------------------------------------------------------------ grants

	trainSkill (skill: string, src: Src): void { if (!this.skills.has(skill)) this.skills.set(skill, {trained: src}); }
	expertSkill (skill: string, src: Src): void {
		const s = this.skills.get(skill);
		if (s && !s.expert) s.expert = src;
	}
	trainTool (uid: string, src: Src): void {
		const item = this.db.get("item", uid);
		const key = uid.split("|")[0];
		if (!this.tools.has(key)) this.tools.set(key, {name: item?.name ?? cap(key), uid, from: src});
	}
	addLanguage (name: string, src: Src): void { if (!this.languages.has(name.toLowerCase())) this.languages.set(name.toLowerCase(), {name, from: src}); }
	trainArmor (kind: string, src: Src): void { if (!this.armor.has(kind)) this.armor.set(kind, src); }
	trainWeapon (key: string, name: string, src: Src): void { if (!this.weapons.has(key)) this.weapons.set(key, {name, from: src}); }
	addSense (name: string, range: number, src: Src): void {
		const had = this.senses.get(name);
		if (!had || had.num.value < range) this.senses.set(name, {num: num(range, src.label, src)});
	}
	/** Every source of a resistance, also those that add nothing: "if you already have resistance from another source". */
	resistFrom: {type: string; from: Src}[] = [];
	addResist (type: string, src: Src, when?: string): void {
		if (!when) this.resistFrom.push({type, from: src});
		if (!this.resist.some(r => r.type === type && r.when === when)) this.resist.push({type, from: src, when});
	}
	addDefense (kind: Defense["kind"], type: string, from: Src, when?: string): void {
		if (!this.defenses.some(d => d.kind === kind && d.type === type && d.when === when)) this.defenses.push({kind, type, from, when});
	}
	widenSense (name: string, by: number, src: Src): void {
		// Waits, because another source at this level may still grant the sense itself
		this.onFinish(() => { const had = this.senses.get(name); if (had && had.num.parts[0].src !== src) had.num = sum([...had.num.parts, {label: src.label, value: by, src}]); });
	}
	/** Kinds of armor ("MA", "HA", "LA") in which a way of moving can't be used. */
	noSpeedIn = new Map<string, {armor: string[]; from: Src}>();
	moveAs (name: string, times: number, from: Src): void { const had = this.speedAs.get(name); if (!had || had.times < times) this.speedAs.set(name, {times, from}); }
	moveFixed (name: string, value: number, src: Src): void { const had = this.speedFixed.get(name); if (!had || had.value < value) this.speedFixed.set(name, num(value, src.label, src)); }
	moreSpeed (value: number, src: Src, when?: "none" | "notHeavy"): void { when ? this.speedIf.push({value, src, when}) : this.speed.push({label: src.label, value, src}); }
	/** Another way to work out Armor Class. Only one applies at a time, and the best is used. */
	addArmorFormula (o: Owner, base: number, abilities: Ability[], noShield = false): void {
		this.acFormulas.push({label: o.src.label, noShield, from: o.src, make: b => sum([{label: "Base", value: base, src: o.src}, ...abilities.map(a => b.modPart(a))])});
	}
	byHand (o: Owner, text: string): void { this.unfinished.push({text, from: o.src}); }
	note (on: string, text: string, from: Src): void { this.notes.push({on, text, from}); }
	flag (name: string, src: Src): void { if (!this.flags.has(name)) this.flags.set(name, src); }

	resource (id: string, name: string, max: Num, back: string, from: Src, die?: string): void {
		const had = this.resources.find(r => r.id === id);
		if (had) Object.assign(had, {max, back, die: die ?? had.die});
		else this.resources.push({id, name, max, back, from, die});
	}

	feature (f: Omit<Feature, "numbers"> & {numbers?: FeatureNumber[]}): Feature {
		const made: Feature = {numbers: [], ...f};
		this.features.push(made);
		return made;
	}

	// ------------------------------------------------------------ option lists

	skillOptions (from: string[], mode: "train" | "expert" = "train"): Option[] {
		return from.map(s => {
			const have = this.skills.get(s);
			const blocked = mode === "train"
				? (have ? `You already have this from ${have.trained.label}` : undefined)
				: (!have ? "You need proficiency in it first" : have.expert ? "You already have Expertise in it" : undefined);
			return {id: s, label: cap(s), note: ABILITY_NAME[SKILLS[s]], kind: "skill" as Kind, uid: `${s}|${this.edition === "2024" ? "xphb" : "phb"}`, blocked};
		});
	}

	get coreSource (): string { return this.edition === "2024" ? "xphb" : "phb"; }

	toolList (type?: string): Ent[] {
		const src = this.coreSource.toUpperCase();
		// Holy symbols, druidic and arcane focuses
		if (type?.startsWith("SCF:")) return this.db.all("item").filter(i => (i.source === src || i._mine) && !i._isGroup && i.scfType === type.slice(4)).sort((a, b) => a.name.localeCompare(b.name));
		return this.db.all("item").filter(i => (i.source === src || i._mine) && !i._isGroup && (type ? i.type?.startsWith(`${type}|`) || i.type === type : /^(AT|INS|GS|T)(\||$)/.test(i.type || ""))).sort((a, b) => a.name.localeCompare(b.name));
	}
	toolOptions (list: Ent[]): Option[] {
		return list.map(i => {
			const have = this.tools.get(i.name.toLowerCase());
			return {id: i.name.toLowerCase(), label: i.name, kind: "item" as Kind, uid: i._uid, blocked: have ? `You already have this from ${have.from.label}` : undefined};
		});
	}
	toolUid (name: string): string { return `${name}|${this.coreSource}`; }

	spellOptions (list: Ent[], taken: (uid: string) => string | undefined, recommended: Set<string> = new Set()): Option[] {
		return list.map(s => ({id: s._uid, label: s.name, kind: "spell" as Kind, uid: s._uid, blocked: taken(s._uid), recommended: recommended.has(s._uid) || undefined}))
			.sort((a, b) => a.label.localeCompare(b.label));
	}

	// ------------------------------------------------------------ structured fields

	/** Applies every structured field of an entry. Fields a hand-written rule replaces are skipped. */
	fields (e: Ent, o: Owner, skip: string[] = []): void {
		const has = (f: string) => e[f] != null && !skip.includes(f);
		if (has("ability")) this.abilityField(e.ability, o);
		if (has("skillProficiencies")) this.profField(e.skillProficiencies, o, "skill");
		if (has("toolProficiencies")) this.profField(e.toolProficiencies, o, "tool");
		if (has("languageProficiencies")) this.languageField(e.languageProficiencies, o);
		if (has("skillToolLanguageProficiencies")) this.mixedField(e.skillToolLanguageProficiencies, o);
		if (has("expertise")) this.expertiseField(e.expertise, o);
		if (has("savingThrowProficiencies")) this.saveField(e.savingThrowProficiencies, o);
		if (has("armorProficiencies")) for (const g of e.armorProficiencies) for (const k of Object.keys(g)) this.trainArmor(k, o.src);
		if (has("weaponProficiencies")) this.weaponField(e.weaponProficiencies, o);
		if (has("resist")) this.resistField(e.resist, o);
		if (has("immune")) for (const t of e.immune) this.addDefense("immune", cap(t), o.src);
		if (has("vulnerable")) for (const t of e.vulnerable) this.addDefense("vulnerable", cap(t), o.src);
		if (has("conditionImmune")) for (const t of e.conditionImmune) this.addDefense("condition", cap(t), o.src);
		if (has("darkvision")) this.addSense("Darkvision", e.darkvision, o.src);
		if (has("blindsight")) this.addSense("Blindsight", e.blindsight, o.src);
		if (has("senses")) for (const g of e.senses) for (const [k, v] of Object.entries<number>(g)) this.addSense(cap(k), v, o.src);
		if (has("bonusSenses")) for (const g of e.bonusSenses) for (const [k, v] of Object.entries<number>(g)) this.widenSense(cap(k), v, o.src);
		if (has("additionalSpells")) this.spellField(e.additionalSpells, o);
	}

	/** Some fields offer alternatives, such as artisan's tools or an instrument. The first pick decides which one applies. */
	private oneOf (list: any[], o: Owner, field: string, title: string, label: (x: any, i: number) => string, why: (x: any) => string | undefined = () => undefined, more?: {ask?: string; text: (x: any) => any[] | undefined}): any {
		// "You gain the Strixhaven Initiate feat and must choose Lorehold within it."
		const must = o.id.startsWith("bg:") ? /must choose (\w+) within it/.exec(JSON.stringify(this.background?.entries ?? ""))?.[1] : undefined;
		if (must && list.some(x => String(x.name).startsWith(must))) list = list.filter(x => String(x.name).startsWith(must));
		if (list.length === 1) return list[0];
		const options = list.map((x, i) => ({id: String(x.name ?? i).toLowerCase(), label: label(x, i), blocked: why(x), text: more?.text(x)}));
		const got = this.pick({id: `${o.id}:${field}`, kind: "list", title: `${o.src.label}: ${title}`, ask: more?.ask ?? "Choose one.", count: 1, options, owner: o, swap: this.swap(o.ent, field)})[0];
		return got == null ? null : list[options.findIndex(x => x.id === got)];
	}

	abilityField (list: any[], o: Owner): void {
		if (this.counted(o.src)) return;
		const spread = (from: Ability[], points: number, each: number, max: number, ask: string, by = 1, id = `${o.id}:ability`): string[] => {
			// What the Dungeon Master added to a finished number doesn't use up what the rules give
			const extra: Option[] = /:L\d+:/.test(`${o.id}:`) && this.plays("new ability scores: honor and sanity|dmg#sanity") && from.length === 6 ? [{id: "san", label: "Sanity", max}] : [];
			const options: Option[] = from.map(a => ({id: a, label: ABILITY_NAME[a], note: `${this.score(a) || "–"}`, max, blocked: this.plainScore(a) >= max ? `Already ${max}, the most this can give` : undefined}));
			// A second point in the same score must still fit under the limit
			// High scores can leave room for fewer points than the rules give. Asking for the rest would never end
			const room = from.reduce((n, a) => n + Math.max(0, Math.min(each, Math.floor((max - this.plainScore(a)) / by))), 0);
			const got = this.pick({id, kind: points > 1 ? "points" : "ability", title: `${o.src.label}: ability scores`, ask, count: Math.min(points, room), each, options: [...options, ...extra], owner: o});
			// Two points in one score are one line of the sum
			for (const a of new Set(got)) this.raise(a as Ability, by * got.filter(x => x === a).length, max, o.src);
			o.ability ??= got[0] as Ability | undefined;
			return got;
		};
		const max = list[0].max ?? 20;
		const weights = list.map(a => a.choose?.weighted?.weights?.join());
		if (list.length === 2 && weights.includes("2,1") && weights.includes("1,1,1")) {
			return void spread(list[0].choose.weighted.from, 3, 2, max, "Raise one by 2 and another by 1, or raise all three by 1.");
		}
		if (list.length === 2 && list[0].choose?.amount === 2 && list[1].choose?.count === 2) {
			return void spread(list[0].choose.from, 2, 2, max, "Raise one score by 2, or two scores by 1.");
		}
		const words = (a: any): string => [
			...ABILITIES.filter(k => a[k]).map(k => `${ABILITY_NAME[k]} ${signed(a[k])}`),
			...(a.choose ? [a.choose.weighted ? a.choose.weighted.weights.map((w: number) => signed(w)).join(" and ") + " to different scores" : `${signed(a.choose.amount ?? 1)} to ${a.choose.count ?? 1} of your choice`] : []),
		].join(", ");
		const a = this.oneOf(list, o, "abilityKind", "ability scores", words);
		if (!a) return;
		for (const k of ABILITIES) if (a[k]) { this.raise(k, a[k], max, o.src); o.ability ??= k; }
		if (!a.choose) return;
		if (a.choose.weighted) {
			const {from, weights: w} = a.choose.weighted as {from: Ability[]; weights: number[]};
			if (w.every(x => x === w[0])) return void spread(from, w.length, 1, max, `Raise ${w.length} different scores by ${w[0]}.`, w[0]);
			let left = from;
			for (const [i, by] of w.entries()) {
				const got = spread(left, 1, 1, max, `Raise one of these by ${by}.`, by, `${o.id}:ability${i || ""}`);
				if (!got.length) return;
				left = left.filter(x => !got.includes(x));
			}
			return;
		}
		const n = a.choose.count ?? 1, by = a.choose.amount ?? 1;
		spread(a.choose.from, n, 1, max, n > 1 ? `Raise ${n} different scores by ${by}.` : `Raise one of these by ${by}, to at most ${max}.`, by);
	}

	profField (list: any[], o: Owner, kind: "skill" | "tool"): void {
		const words = (p: any): string => Object.entries<any>(p).map(([k, v]) => {
			const g = {anyartisanstool: "artisan's tools", anymusicalinstrument: "a musical instrument", anygamingset: "a gaming set", any: `any ${kind}`, anytool: "any tool"}[k.toLowerCase()];
			if (g) return v > 1 ? `${v} of: ${g}` : cap(g.charAt(0)) + g.slice(1);
			return k === "choose" ? `${v.count ?? 1} of ${v.from.map(cap).join(", ")}` : cap(k.split("|")[0]);
		}).join(" and ");
		const p = this.oneOf(list, o, `${kind}Kind`, kind === "skill" ? "skills" : "tools", words);
		if (!p) return;
		let asked = 0;
		const ask = (from: string[], n: number) => this.askProf(`${o.id}:${kind}${asked++ ? asked : ""}`, kind, from, n, o);
		const toolGroup = (k: string): string[] => this.toolList(TOOL_GROUP[k.toLowerCase()]).map(i => i.name.toLowerCase());
		for (const [k, v] of Object.entries<any>(p)) {
			if (v === true) kind === "skill" ? this.trainSkill(k, o.src) : this.trainTool(this.toolUid(k), o.src);
			else if (k === "choose") ask(kind === "skill" ? v.from : v.from.flatMap((n: string) => (TOOL_GROUP[n.toLowerCase()] ? toolGroup(n) : [n.toLowerCase().split("|")[0]])), v.count ?? 1);
			else if (k === "any" && kind === "skill") ask(Object.keys(SKILLS), v);
			else if (k === "any" || k === "anyTool") ask(this.toolList().map(i => i.name.toLowerCase()), v);
			else if (TOOL_GROUP[k.toLowerCase()]) ask(toolGroup(k), v);
			else this.byHand(o, `${cap(kind)} proficiency: ${k}`);
		}
	}

	/** Asks for skills or tools after everything fixed at this level is known, so nothing the hero already has is offered. */
	askProf (id: string, kind: "skill" | "tool", from: string[], count: number, o: Owner, extra: Partial<PickRequest> = {}): void {
		this.defer(kind === "skill" ? 20 : 21, () => {
			// A skill made at this table is on no class's list, so it is offered everywhere
			const options = kind === "skill" ? this.skillOptions([...from, ...this.db.all("skill").flatMap(s => (s._mine && !from.includes(s.name.toLowerCase()) ? [s.name.toLowerCase()] : []))]) : this.toolOptions(from.flatMap(n => this.db.get("item", this.toolUid(n)) ?? this.db.get("item", `${n}|phb`) ?? []));
			const noun = kind === "skill" ? (count === 1 ? "skill" : "skills") : (count === 1 ? "tool" : "tools");
			for (const s of this.pick({id, kind, title: `${o.src.label}: ${noun}`, ask: `Choose ${count} ${noun} to be proficient in.`, count, options: this.free(options, count), owner: o, again: kind === "skill" ? this.hasSkill : this.hasTool, ...extra})) {
				kind === "skill" ? this.trainSkill(s, o.src) : this.trainTool(this.toolUid(s), o.src);
			}
		});
	}

	/** "Proficiency with a weapon or a tool of your choice". Tools are known by their name here, as everywhere else, or by their uid where saved heroes have it so. */
	askArms (id: string, count: number, o: Owner, extra: Partial<PickRequest> = {}, only: {simple?: boolean; toolUid?: boolean} = {}): void {
		this.defer(23, () => {
			const weapons = [...this.weaponsBy("type=simple weapon"), ...(only.simple ? [] : this.weaponsBy("type=martial weapon"))];
			const options: Option[] = [
				...weapons.map(i => ({id: i._uid, label: i.name, note: `${cap(i.weaponCategory)} weapon`, kind: "item" as const, uid: i._uid, blocked: this.knowsWeapon(i) ? "You are already proficient with it" : undefined})),
				...this.toolOptions(this.toolList()).map(x => ({...x, id: only.toolUid ? x.uid! : x.id, note: "Tool"})),
			];
			const what = count === 1 ? "one weapon or tool" : `${count} weapons or tools`;
			for (const x of this.pick({id, kind: "tool", title: `${o.src.label}: ${count === 1 ? "a weapon or tool" : "weapons or tools"}`, ask: `Choose ${what} to be proficient with.`, count, options, owner: o, ...extra})) {
				const i = this.db.get("item", x);
				i?.weapon ? this.trainWeapon(x, i.name, o.src) : this.trainTool(i ? x : this.toolUid(x), o.src);
			}
		});
	}

	languageField (list: any[], o: Owner): void {
		const words = (p: any): string => Object.entries<any>(p).map(([k, v]) => (v === true ? cap(k) : `${v.count ?? v} of your choice`)).join(", ");
		const p = this.oneOf(list, o, "languageKind", "languages", words);
		if (!p) return;
		let asked = 0;
		const ask = (types: string[], n: number, only?: string[]) => this.askLanguage(`${o.id}:language${asked++ ? asked : ""}`, types, n, o, {}, only);
		for (const [k, v] of Object.entries<any>(p)) {
			if (k === "other") for (const l of languagesIn(o.ent.entries)) this.addLanguage(l, o.src);
			else if (v === true) this.addLanguage(cap(k), o.src);
			else if (k === "anyStandard") ask(["standard"], v);
			else if (k === "any" || k === "anyLanguage") ask(["standard", "rare", "exotic"], v);
			else if (k === "anyExotic" || k === "anyRare") ask(["exotic", "rare"], v);
			else if (k === "choose") ask(["standard", "rare", "exotic", "secret"], v.count ?? 1, v.from);
			else this.byHand(o, `Language: ${k}`);
		}
	}

	/** "If you already have this proficiency, you gain another of your choice": looks at what this same feature tried to give. */
	replaceKnown (o: Owner, kind: "tool" | "skill", from?: string[]): void {
		const named = readable(o.ent, o.ent.entries, this).flatMap(r => (/proficiency (?:with|in)/.test(r.s.text) ? [r.s.text.toLowerCase()] : []));
		const had = kind === "tool" ? [...this.tools].filter(([k, t]) => t.from.uid !== o.src.uid && named.some(n => n.includes(k))) : [...this.skills].filter(([k, t]) => t.trained.uid !== o.src.uid && named.some(n => n.includes(k)));
		if (!had.length) return;
		if (kind === "tool") this.askProf(`${o.id}:instead`, "tool", from ?? this.toolList("AT").map(i => i.name.toLowerCase()), had.length, o);
		else this.askProf(`${o.id}:instead`, "skill", from ?? Object.keys(SKILLS), had.length, o);
	}

	askLanguage (id: string, types: string[], count: number, o: Owner, extra: Partial<PickRequest> = {}, only?: string[]): void {
		this.defer(22, () => {
			// "With your DM's permission, you can instead choose a language from the Exotic Languages table or a secret language": shown, but closed until the DM allows it
			const askDm = !only && types.length === 1 && types[0] === "standard";
			const ours = tonguesOf(this).filter(l => l.sorts.has("mine") || (askDm || types.some(t => l.sorts.has(t))) && (!only || only.includes(l.name.toLowerCase())));
			const open = (l: Tongue) => !askDm || l.sorts.has("standard") || l.sorts.has("mine");
			const options = [...ours.filter(open), ...ours.filter(l => !open(l))].map((l): Option => {
				const have = this.languages.get(l.name.toLowerCase()), closed = !open(l);
				return {id: l.name, label: l.name, note: l.ent.typicalSpeakers?.map(plain).join(", "), kind: "language" as Kind, uid: l.ent._uid, group: l.world && this.world ? `Spoken in ${this.world.name.replace(/ \(.*/, "")}` : undefined, blocked: have ? `You already know this from ${have.from.label}` : closed ? (this.edition === "2014" ? "Only with your DM's permission" : "A rare language, only with your DM's permission") : undefined, askDm: closed && !have || undefined};
			});
			for (const l of this.pick({id, kind: "language", title: `${o.src.label}: languages`, ask: `Choose ${count} ${count === 1 ? "language" : "languages"}.`, count, options, owner: o, again: x => { const h = this.languages.get(x.toLowerCase()); return h && `You already know this from ${h.from.label}`; }, ...extra})) this.addLanguage(l, o.src);
		});
	}

	mixedField (list: any[], o: Owner): void {
		const words = (p: any): string => Object.entries<any>(p).map(([k, v]) => `${v} ${k === "anyLanguage" ? "language" : "tool"}${v > 1 ? "s" : ""}`).join(" and ");
		const p = this.oneOf(list, o, "mixedKind", "training", words);
		if (!p) return;
		if (p.anyLanguage) this.askLanguage(`${o.id}:language3`, ["standard", "rare", "exotic"], p.anyLanguage, o);
		if (p.anyTool) this.askProf(`${o.id}:tool`, "tool", this.toolList().map(i => i.name.toLowerCase()), p.anyTool, o);
		for (const [i, c] of (p.choose ?? []).entries()) {
			const n = c.count ?? 1;
			this.defer(23, () => {
				const from: string[] = c.from;
				const options = [
					...this.skillOptions(from.includes("anySkill") ? Object.keys(SKILLS) : from.filter(f => f in SKILLS)).map(x => ({...x, id: `skill:${x.id}`})),
					...(from.includes("anyTool") ? this.toolOptions(this.toolList()).map(x => ({...x, id: `tool:${x.id}`, note: "Tool"})) : []),
				];
				for (const id of this.pick({id: `${o.id}:mixed${i || ""}`, kind: "skillOrTool", title: `${o.src.label}: skills or tools`, ask: `Choose any mix of ${n} skills or tools.`, count: n, options, owner: o, again: x => (x.startsWith("skill:") ? this.hasSkill(x.slice(6)) : this.hasTool(x.slice(5)))})) {
					const [kind, name] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
					kind === "skill" ? this.trainSkill(name, o.src) : this.trainTool(this.toolUid(name), o.src);
				}
			});
		}
	}

	expertiseField (list: any[], o: Owner): void {
		for (const e of list) for (const [k, v] of Object.entries<any>(e)) {
			if (k === "anyProficientSkill") this.askExpertise(`${o.id}:expertise`, Object.keys(SKILLS), v, o);
			else if (k in SKILLS) this.defer(29, () => this.expertSkill(k, o.src));
			else this.byHand(o, `Expertise: ${k}`);
		}
	}
	askExpertise (id: string, from: string[], count: number, o: Owner, tools: string[] = [], more: Partial<PickRequest> = {}): void {
		this.defer(30, () => {
			const ask = `Choose ${count} ${count === 1 ? "skill" : "skills"} you are proficient in. Your Proficiency Bonus is doubled for ${count === 1 ? "it" : "them"}.`;
			const extra: Option[] = tools.map(t => {
				const have = this.tools.get(t);
				return {id: t, label: have?.name ?? cap(t), note: "Tool", kind: "item" as Kind, uid: this.toolUid(t), blocked: !have ? "You need proficiency with it first" : have.expert ? "You already have Expertise with it" : undefined};
			});
			for (const s of this.pick({id, kind: "expertise", title: `${o.src.label}: Expertise`, ask, count, options: [...this.skillOptions(from, "expert"), ...extra], owner: o, ...more})) {
				if (tools.includes(s)) { const t = this.tools.get(s); if (t) t.expert = o.src; } else this.expertSkill(s, o.src);
			}
		});
	}

	saveField (list: any[], o: Owner): void {
		const s = this.oneOf(list, o, "saveKind", "saving throws", p => ABILITIES.filter(a => p[a]).map(a => ABILITY_NAME[a]).join(", "));
		if (!s) return;
		for (const a of ABILITIES) if (s[a]) this.saves.set(a, this.saves.get(a) ?? o.src);
		if (!s.choose) return;
		// Resilient: "You gain proficiency in saving throws using the chosen ability."
		if (o.ent.ability?.[0]?.choose && /using the chosen ability|saving throws? (?:using|with) (?:that|the chosen)/i.test(JSON.stringify(o.ent.entries))) {
			if (o.ability) this.saves.set(o.ability, this.saves.get(o.ability) ?? o.src);
		} else this.askSave(`${o.id}:save`, s.choose.from, o);
	}
	askSave (id: string, from: Ability[], o: Owner): void {
		this.defer(24, () => {
			const options = from.map(a => ({id: a, label: ABILITY_NAME[a], blocked: this.saves.has(a) ? `You already have this from ${this.saves.get(a)!.label}` : undefined}));
			for (const a of this.pick({id, kind: "save", title: `${o.src.label}: saving throw`, ask: "Choose a saving throw to be proficient in.", count: 1, options: this.free(options, 1), owner: o})) this.saves.set(a as Ability, this.saves.get(a as Ability) ?? o.src);
		});
	}

	weaponField (list: any[], o: Owner): void {
		for (const g of list) for (const [k, v] of Object.entries<any>(g)) {
			if (k === "choose") {
				const from: Ent[] = v.fromFilter ? this.weaponsBy(v.fromFilter) : v.from.flatMap((u: string) => this.db.get("item", u) ?? []);
				const n = v.count ?? 1;
				this.defer(21, () => {
					const options = from.map(i => ({id: i._uid, label: i.name, kind: "item" as Kind, uid: i._uid, blocked: this.knowsWeapon(i) ? "You are already proficient with it" : undefined}));
					for (const u of this.pick({id: `${o.id}:weapon`, kind: "tool", title: `${o.src.label}: weapons`, ask: `Choose ${n} ${n === 1 ? "weapon" : "weapons"} to be proficient with.`, count: n, options: this.free(options, n), owner: o})) this.trainWeapon(u, this.db.need("item", u).name, o.src);
				});
			} else if (k === "all") {
				const what = v.fromFilter as string;
				const label = /property=([\w;]+)/.exec(what)?.[1].split(";").map(cap).join(" or ");
				for (const i of this.weaponsBy(what)) this.weaponsQuiet.add(i._uid);
				this.trainWeapon(what, label ? `Martial weapons that are ${label}` : cap(what), o.src);
			} else if (k === "simple" || k === "martial") this.trainWeapon(k, `${cap(k)} weapons`, o.src);
			else if (k === "improvised") this.trainWeapon(k, "Improvised weapons", o.src);
			else if (k === "firearms") this.trainWeapon(k, "Firearms", o.src);
			else this.trainWeapon(k.toLowerCase(), this.db.get("item", k)?.name ?? cap(k.split("|")[0]), o.src);
		}
	}
	/** Plain weapons matching a 5etools filter such as "type=martial weapon|property=finesse;light". */
	weaponsBy (filter: string): Ent[] {
		const f = Object.fromEntries(filter.split("|").map(p => { const [k, v] = p.split("="); return [k.trim().toLowerCase(), v.toLowerCase().split(";").map(x => x.trim())]; })) as Record<string, string[]>;
		const src = this.coreSource.toUpperCase();
		const props = (f.property ?? []).map(p => p[0].toUpperCase());
		return this.db.all("item").filter(i => i._isBase && i.weapon && (i.source === src || i._mine)
			&& (!f.type || f.type.filter(t => /simple|martial/.test(t)).every(t => t.startsWith(i.weaponCategory)))
			&& (!f.type?.some(t => t.startsWith("melee")) || String(i.type).startsWith("M")) && (!f.type?.some(t => t.startsWith("ranged")) || String(i.type).startsWith("R"))
			&& (!props.length || props.some(p => (i.property || []).some((x: any) => String(x.uid ?? x).split("|")[0] === p))));
	}

	resistField (list: any[], o: Owner): void {
		for (const r of list) {
			if (typeof r === "string") this.addResist(DAMAGE_NAME(r), o.src);
			else if (r.choose) {
				const count = r.choose.count ?? 1;
				const options = r.choose.from.map((t: string) => ({id: t, label: DAMAGE_NAME(t)}));
				for (const t of this.pick({id: `${o.id}:resist`, kind: "damage", title: `${o.src.label}: resistance`, ask: `Choose ${count} damage ${count === 1 ? "type" : "types"} to resist.`, count, options, owner: o, swap: this.swap(o.ent, "resist")})) this.addResist(DAMAGE_NAME(t), o.src);
			} else if (r.resist) for (const t of r.resist) this.addResist(DAMAGE_NAME(t), o.src, plain(r.note ?? r.cond ?? ""));
			else this.byHand(o, `Resistance: ${JSON.stringify(r)}`);
		}
	}

	// ------------------------------------------------------------ granted spells

	/** A spell as this hero knows it. Older books name the 2014 printing, and a 2024 hero uses the newer one. */
	spellUid (raw: string): string {
		const [name, src] = raw.replace(/#\w$/i, "").toLowerCase().split("|");
		return this.newest("spell", `${name}|${src || "phb"}`);
	}

	/** The printing of an entry this hero uses: for 2024 heroes the newest one, when an older book names the 2014 version. */
	newest (kind: Kind, uid: string): string {
		let at = uid.toLowerCase();
		for (let i = 0; i < 3 && this.edition === "2024"; i++) {
			const next = this.db.get(kind, at)?.reprintedAs?.[0];
			if (!next) break;
			at = String(next.uid ?? next).toLowerCase();
		}
		return this.db.get(kind, at) ? at : uid.toLowerCase();
	}

	/** The ability spells from this source are cast with, when the source itself doesn't say. */
	castingAbility (o: Owner): Ability | null {
		if (!o.cls) return null;
		const cls = this.db.need("class", o.cls);
		if (cls.spellcastingAbility) return cls.spellcastingAbility;
		const sub = [...this.char.picks[`${o.cls}:subclass`] ?? []].map(u => this.db.get("subclass", u))[0];
		return sub?.spellcastingAbility ?? null;
	}

	/** The text of an entry, with the text of its features when it is a subclass. */
	wordsOf (o: Owner): string {
		const e = o.ent;
		const own = e._kind === "subclass" ? this.db.all("subclassFeature").filter(f => f.subclassShortName === e.shortName && f.subclassSource === e.source && f.className === e.className && f.classSource === e.classSource) : [];
		return JSON.stringify([e.entries, own.map(f => f.entries)]);
	}

	/** Adds the spells a species, feat or subclass grants. Returns the ability they are cast with. */
	spellField (list: any[], o: Owner): Ability | null {
		const names = (x: any): string => {
			const out: string[] = [];
			JSON.stringify({...x, ability: undefined}, (k, v) => { if (typeof v === "string" && k !== "name" && k !== "resourceName" && !v.includes("=")) out.push(cap(v.replace(/#c$/i, "").split("|")[0])); return v; });
			return out.join(", ");
		};
		const at = o.cls ? this.clsLevel(o) : this.level;
		// A choice that only starts to matter at a later level is asked then
		const starts = (g: any): number => Math.min(...["known", "innate", "prepared", "expanded"].flatMap(m => Object.keys(g[m] || {}).map(k => (k === "_" || k[0] === "s" ? 1 : Number(k)))));
		if (list.length > 1 && Math.min(...list.map(starts)) > at) return null;
		// A list with nothing on it that fits is a dead end, so it can't be taken: Spell Sniper offers the Bard's list, which has no attack cantrip in some books
		const empty = (x: any): boolean => [x.known?._, x.innate?._, x.prepared?._].flat().some(s => typeof s?.choose === "string" && spellsFor(this.db, [parseSpellFilter(s.choose)], this.edition, this.allowed).length < (s.count ?? 1));
		// Three moons, five planes or a college: the question says what it is about, in the book's own sentence where there is one, and every answer shows its spells
		const called = list.map(x => x.name).filter(Boolean) as string[], plainly = called.length === list.length && !called.some(n => /\d$/.test(n));
		const own = plainly && list.length > 1 ? said(o.ent.entries).find(s => /\bchoose\b/i.test(s.text) && (called.filter(n => s.text.includes(n)).length > 1 || /^Choose an? (?:type|kind) of/.test(s.text)))?.text : undefined;
		const links = (x: any): any[] | undefined => {
			const all = new Set<string>();
			JSON.stringify({...x, ability: undefined}, (k, v) => { if (typeof v === "string" && k !== "name" && k !== "resourceName" && !v.includes("=")) all.add(this.spellUid(v)); return v; });
			const known = [...all].flatMap(u => this.db.get("spell", u) ?? []);
			return known.length ? [`Brings or offers ${known.map(s => `{@spell ${s.name}|${s.source}}`).join(", ")}.`] : undefined;
		};
		const g = this.oneOf(list, o, "spells", plainly && list.length < 4 && own ? `${called.slice(0, -1).join(", ")} or ${called.at(-1)}` : own ? "which one" : "spells", x => (/\d$/.test(x.name ?? "") ? `${x.name.replace(/ \d+$/, "")}: ${names(x)}` : x.name ?? names(x)), x => (list.length > 1 && empty(x) ? "Nothing on this list fits" : undefined), {ask: own, text: links});
		if (!g) return null;
		// "Lorehold 1" and "Lorehold 2" differ only in how their spells are chosen
		const group = list.length > 1 && g.name ? String(g.name).replace(/ \d+$/, "") : undefined, lists = group ? list.map(x => JSON.stringify(x).toLowerCase()) : [];
		// What every one of the lists gives has nothing to do with the choice between them
		const groupOf = (s: any): string | undefined => (lists.every(l => l.includes(JSON.stringify(s).toLowerCase())) ? undefined : group);
		let since: number | undefined;
		const abilityOf = (): Ability | null => {
			if (!g.ability) return this.castingAbility(o);
			if (g.ability === "inherit") return o.ability ?? null;
			if (typeof g.ability === "string") return g.ability;
			const from: Ability[] = g.ability.choose;
			// "The spell's spellcasting ability is the one chosen when you gained the Initiate of High Sorcery feat"
			const as = /spellcasting ability is the one (?:you )?chos(?:en|e) when you (?:gained|selected|took) the ([\w' ]+?) feat/i.exec(plain(this.wordsOf(o)))?.[1];
			const same = as && this.abilityOf(as);
			if (same) return same;
			const got = this.pick({id: `${o.id}:spellAbility`, kind: "ability", title: `${o.src.label}: spellcasting ability`, ask: "Choose the ability you cast these spells with.", count: 1, options: from.map(a => ({id: a, label: ABILITY_NAME[a], note: this.char.abilities.scores[a] == null ? undefined : signed(this.mod(a))})), owner: o, step: "spells"});
			return (got[0] as Ability) ?? null;
		};
		const ability = abilityOf();
		type Use = Pick<GrantedSpell, "free" | "use" | "pay" | "cost">;
		const atWill = /\bat will\b/i.test(JSON.stringify(o.ent.entries ?? ""));
		const add = (uid: string, how: GrantedSpell["how"], use: Use = {}, at: Pick<GrantedSpell, "group" | "since" | "chosen"> = {}) => {
			const id = this.spellUid(uid);
			if (!this.db.get("spell", id)) return this.byHand(o, `Spell: ${cap(id.split("|")[0])}`);
			const cantrip = this.db.need("spell", id).level === 0;
			// "If you already know this cantrip, you learn a different wizard cantrip of your choice."
			const other = cantrip && typeof uid === "string" && /If you already know (?:it|this cantrip), you learn a different (\w+) cantrip of your choice/i.exec(this.wordsOf(o))?.[1];
			if (other) this.defer(40, () => {
				if (!this.spells.some(s => s.uid === id)) return this.addSpell({uid: id, how: "cantrip", ability, from: o.src, ...at});
				this.askSpells(`${o.id}:instead`, [parseSpellFilter(`level=0|class=${other}`)], 1, true, o, x => this.addSpell({uid: x, how: "cantrip", ability, from: o.src, ...at, chosen: true}));
			});
			else this.addSpell({uid: id, how: cantrip && !use.free ? "cantrip" : how, ability, from: o.src, ...at, ...use, ...(use.pay && {pay: [...use.pay]}), ...(use.free && {free: use.free})});
		};
		let asked = 0;
		const times = (key: string, back: string): Use => {
			const n = key.replace(/e$/, "");
			if (ABILITIES.includes(n as Ability)) {
				const free = {max: num(1, "At least one", o.src), back};
				this.onFinish(() => { free.max = this.mod(n as Ability) < 1 ? num(1, "At least one", o.src) : sum([this.modPart(n as Ability)]); });
				return {free};
			}
			return {free: {max: n === "pb" ? this.pbNum() : num(Number(n), "Uses", o.src), back}};
		};
		const each = (entries: any, how: GrantedSpell["how"], use: Use = {}): void => {
			for (const s of Array.isArray(entries) ? entries : [entries]) {
				const from = {group: groupOf(s), since};
				if (typeof s === "string") add(s, how, use, from);
				else if (s && typeof s === "object" && "choose" in s) {
					const n = s.count ?? s.choose.count ?? 1;
					const id = `${o.id}:spell${asked++ ? asked : ""}`;
					const more = {swap: this.swap(o.ent, "spells")};
					if (typeof s.choose === "string") {
						const f = parseSpellFilter(s.choose);
						const cantrip = f.levels?.length === 1 && f.levels[0] === 0;
						this.askSpells(id, [f], n, cantrip, o, uid => add(uid, cantrip ? "cantrip" : how, use, {...from, chosen: true}), more);
					} else {
						const some = (s.choose.from as string[]).flatMap(u => this.db.get("spell", this.spellUid(u)) ?? []);
						this.askSpells(id, some, n, some.every(x => x.level === 0), o, uid => add(uid, how, use, {...from, chosen: true}), more);
					}
				} else if (s && typeof s === "object") sorts(s, how);
				else this.byHand(o, "A spell of its own");
			}
		};
		const sorts = (body: any, how: GrantedSpell["how"]): void => {
			if (Array.isArray(body) || "choose" in body) return each(body, how, how === "innate" && atWill ? {use: "At will"} : {});
			for (const [sort, inner] of Object.entries<any>(body)) {
				if (sort === "_") each(inner, how);
				else if (sort === "daily") for (const [key, l] of Object.entries<any>(inner)) each(l, how === "innate" ? "always" : how, times(key, "Long Rest"));
				else if (sort === "rest") for (const [key, l] of Object.entries<any>(inner)) each(l, how === "innate" ? "always" : how, times(key, "Short or Long Rest"));
				else if (sort === "limited") for (const [key, l] of Object.entries<any>(inner)) {
					const max = num(parseInt(key, 10), "Uses", o.src);
					// "You can cast hold person, command, or counterspell. The charm vanishes after you activate it": one use for all of them
					if (!/e$/.test(key) && [l].flat().length > 1) {
						const pool = `${o.id}:${o.src.label.toLowerCase()}`;
						this.resource(pool, o.src.label, max, "never", o.src);
						each(l, "innate", {pay: [{pool, n: 1, label: `With ${o.src.label}`}]});
					} else each(l, "innate", {free: {max, back: "never"}});
				}
				else if (sort === "resource") for (const [key, l] of Object.entries<any>(inner)) each(l, "innate", {cost: {n: Number(key), name: g.resourceName}});
				else if (sort === "will") each(inner, "innate", {use: "At will"});
				else if (sort === "ritual") each(inner, "ritual");
				else this.byHand(o, `Spells: ${sort}`);
			}
		};
		for (const mode of ["known", "innate", "prepared"] as const) {
			for (const [lvl, body] of Object.entries<any>(g[mode] || {})) {
				const how = mode === "innate" ? "innate" as const : "always" as const;
				const slot = /^s(\d)$/.exec(lvl);
				// "s3" waits until the hero has a spell slot of level 3
				since = Number(lvl) || undefined;
				if (slot) this.defer(39, () => { since = undefined; if (this.casters.some(c => c.maxSpellLevel >= Number(slot[1]) && (!o.cls || c.id.startsWith(o.cls)))) sorts(body, how); });
				else if (lvl === "_" || Number(lvl) <= at) sorts(body, how);
			}
		}
		const first = Math.min(...Object.keys(g.expanded || {}).map(Number).filter(Boolean));
		since = Number.isFinite(first) ? first : undefined;
		for (const [lvl, body] of Object.entries<any>(g.expanded || {})) {
			const slot = Number(/^s(\d)$/.exec(lvl)?.[1] ?? 0);
			if (!slot && lvl !== "_" && Number(lvl) > at) continue;
			for (const s of [body].flat()) {
				if (typeof s === "string") this.expanded.push({uid: this.spellUid(s), slot, cls: o.cls, from: o.src, group: groupOf(s), since});
				else if (s.all) this.expanded.push({filter: parseSpellFilter(s.all), slot, cls: o.cls, from: o.src, group: groupOf(s), since});
			}
		}
		return ability;
	}

	/** Asks for spells once this level is settled. Spells the hero already has elsewhere are marked, and lists stay in book order. */
	askSpells (id: string, from: SpellFilter[] | Ent[], count: number, cantrip: boolean, o: Owner, use: (uid: string) => void, extra: Partial<PickRequest> = {}): void {
		this.defer(40, () => {
			const list = from.length && "_uid" in from[0] ? from as Ent[] : spellsFor(this.db, from as SpellFilter[], this.edition, this.allowed);
			const have = new Map(this.spells.map(s => [s.uid, s.from.label]));
			const noun = cantrip ? (count === 1 ? "cantrip" : "cantrips") : (count === 1 ? "spell" : "spells");
			const options = this.spellOptions(list, uid => (have.has(uid) ? `You already have this from ${have.get(uid)}` : undefined));
			for (const uid of this.pick({id, kind: cantrip ? "cantrip" : "spell", title: `${o.src.label}: ${noun}`, ask: `Choose ${count} ${noun}.`, count, options: this.free(options, count), owner: o, step: "spells", again: x => { const h = this.spells.find(s => s.uid === x && s.how !== "book"); return h && `You already have this from ${h.from.label}`; }, ...extra})) use(uid);
		});
	}

	// ------------------------------------------------------------ shared by the rules

	swap (e: Ent, what: string): Choice["swap"] {
		const base = e._versionBase ? this.rules.get(`${e._kind}:${e._versionBase.name}|${e._versionBase.source}`.toLowerCase()) : undefined;
		return (this.rules.get(`${e._kind}:${e._uid}`) ?? base)?.swaps?.[what];
	}

	/** Kinds of weapon whose mastery property the hero can use. Only weapons with proficiency count. */
	askMastery (id: string, count: number, o: Owner, swap?: Choice["swap"]): void {
		this.defer(35, () => {
			// Only the 2024 weapons have mastery properties, also for a hero of the older rules at a table that mixes both
			const src = "XPHB";
			// A Barbarian's mastery covers melee weapons only
			const melee = /Melee weapons of your choice/.test(JSON.stringify(o.ent.classFeatures ? this.features.filter(f => f.name === "Weapon Mastery" && f.ent.className === o.ent.name).map(f => f.entries) : ""));
			const options: Option[] = this.db.all("item").filter(i => i._isBase && (i.source === src || i._mine) && i.weapon && i.mastery?.length && (!melee || String(i.type).startsWith("M"))).map(i => ({
				id: i._uid, label: i.name, kind: "item" as Kind, uid: i._uid, note: i.mastery.map((m: string) => m.split("|")[0]).join(", "),
				blocked: this.masteries.includes(i._uid) ? "You already chose this weapon" : this.knowsWeapon(i) ? undefined : "You need proficiency with it first",
			}));
			const ask = `Choose ${count} ${count === 1 ? "kind of weapon" : "kinds of weapon"} whose mastery property you can use.`;
			this.masteries.push(...this.pick({id, kind: "mastery", title: "Weapon Mastery", ask, count, options, owner: o, swap}));
		});
	}
	knowsWeapon (i: Ent): boolean {
		const base = baseWeapon(i).split("|")[0];
		return this.weapons.has(i.weaponCategory) || this.weapons.has(i._uid) || this.weapons.has(i.name.toLowerCase()) || this.weapons.has(base.toLowerCase()) || this.weapons.has(`${base}|${this.coreSource}`.toLowerCase())
			|| this.weaponsQuiet.has(`${base}|${this.coreSource}`.toLowerCase()) || (!!i.firearm && this.weapons.has("firearms"));
	}

	/** Every spell the hero has or has picked, also those chosen on a later screen. */
	knownSpells (): Ent[] {
		const picked = Object.entries(this.char.picks).filter(([k]) => /:(?:cantrips|spells|book|spell\d*|arcanum\d)$/.test(k)).flatMap(([, v]) => v);
		return [...this.spells.map(s => s.ent), ...picked.flatMap(u => this.db.get("spell", u) ?? [])];
	}

	/** The skills a class may choose from at level 1, for features that offer them again. */
	classSkills (name: string, o: Owner): string[] | null {
		const cls = o.cls ? this.db.need("class", o.cls) : undefined;
		const c = cls?.name.toLowerCase() === name.toLowerCase() ? cls : this.db.all("class").find(x => x.name.toLowerCase() === name.toLowerCase() && x.source === this.coreSource.toUpperCase());
		const p = c?.startingProficiencies?.skills?.[0];
		return p ? p.choose?.from ?? Object.keys(SKILLS) : null;
	}

	/** Class levels this hero ends up with, for rules that name a later level. */
	finalLevel (cls: string): number { return this.char.levels.filter(l => l.cls === cls).length; }

	/** Applies the sentences of an entry that this app understands, except where a data field or a hand-written rule already does. */
	read (o: Owner, e: Ent, entries: any, rule?: Rule): {gain: () => void} {
		if (e._mine) {
			// Something homemade says itself what it changes. Only what it took over from a book is read like the book
			const base = e._like && !String(e._uid).includes("#") ? this.db.get(e._kind, e._like) : undefined, read = base && this.read(o, base, base.entries, rule);
			return {gain: () => { read?.gain(); gainAll(this, e._gains, o); }};
		}
		const at = o.cls ? this.finalLevel(o.cls) : this.level;
		const mine = readable(e, entries, this).filter(r => r.s.from <= at && !r.fields.some(f => inField(e, f, r.s.full))
			&& !rule?.quotes.some(q => r.s.full.includes(q) || q.includes(r.s.full)));
		for (const r of mine) if (r.when === "finish") this.onFinish(() => r.apply!(this, o));
		return {gain: () => { for (const r of mine) if (r.when === "gain") r.apply!(this, o); }};
	}

	/** Works out a feature's numbers: hand-written ones first, then save DCs and uses read from its text. */
	finishOwner (o: Owner, rule?: Rule): void {
		const f = this.features.find(x => x.uid === o.ent._uid && x.kind === o.ent._kind) ?? this.features.find(x => x.uid === o.ent._uid);
		rule?.finish?.(this, o);
		if (!f || o.ent._mine && !o.ent._like) return;
		const open = this.openIn(o.ent, f.entries);
		if (open.length) f.open = open;
		for (const n of readDcs(this, o, f.entries)) if (!f.numbers.some(x => x.label === n.label)) f.numbers.push(n);
		const names = namedIn(f.entries);
		const uses: (Uses & {die?: string})[] = rule?.uses ? rule.uses(this, o).map(u => ({name: o.src.label, ...u})) : readUses(this, o, f.entries, o.src, [...names.keys()]);
		for (const u of uses) {
			const pool = `${o.id}:${u.name.toLowerCase()}`;
			// A limit on casting one spell stands with that spell, and isn't counted a second time here
			if (!u.spells?.length || !limitCasting(this, o, {...u, spells: u.spells, alone: !!u.alone}, pool, names)) this.resource(pool, u.name, u.max, u.back, o.src, u.die);
			f.numbers.push({label: uses.length > 1 ? u.name : "Uses", num: u.max, note: `per ${u.back}`});
		}
		// Once a day, but it still costs a slot. The data marks these as if they were free
		if (/\bonce using a warlock spell slot\b/.test(plain(JSON.stringify(f.entries)))) for (const s of this.spells) if (s.from.uid === o.src.uid && s.free) s.free.slot = true;
		// Free castings the data doesn't mark, only the text does
		const back = rule?.uses || uses.length ? null : readFree(f.entries);
		if (back) {
			const once = () => num(1, "Uses", o.src);
			const cast = this.spells.filter(s => s.how !== "cantrip" && s.how !== "book");
			const mine = cast.filter(s => s.from.uid === o.src.uid);
			// Often the subclass gives the spell and the feature only names it
			const named = new Map([...JSON.stringify(f.entries).matchAll(/\{@spell ([^|}]+)(?:\|([^|}]*))?/g)].map(m => [m[1].toLowerCase(), `${m[1]}|${m[2] || "PHB"}`.toLowerCase()]));
			// The hero may know the same spell from somewhere else as well. That one stays as it is
			const near = cast.filter(s => named.has(s.uid.split("|")[0]) && s.how !== "prepared"), theirs = near.some(s => sameRoot(o, s)) ? near.filter(s => sameRoot(o, s)) : near;
			if (mine.length) { if (!mine.some(s => s.free || s.use)) for (const s of mine) s.free = {max: once(), back}; }
			else if (theirs.length) { for (const s of theirs) s.free ??= {max: once(), back}; }
			// Named only in the text, with no field that knows about lineages and levels: the hero can cast it this way and no other
			else if (named.size && !o.ent.additionalSpells) for (const uid of named.values()) this.addSpell({uid, how: "innate", ability: o.ability ?? this.castingAbility(o), from: o.src, free: {max: once(), back}});
			else if (!this.spells.some(s => s.from.uid === o.src.uid && s.free)) {
				this.resource(`${o.id}:${o.src.label.toLowerCase()}`, o.src.label, once(), back, o.src);
				f.numbers.push({label: "Uses", num: once(), note: `per ${back}`});
			}
		}
		if (!rule?.casts) settleFree(this, o, f.entries);
	}
	/** Adds a number to a feature's card. */
	show (o: Owner, n: FeatureNumber): void { this.features.find(x => x.uid === o.ent._uid)?.numbers.push(n); }

	/** Marks a spell the hero has as castable without a slot. By name, because a table that mixes editions may use the other printing. */
	freeCast (o: Owner, name: string, max: Num, back: string, phase?: string): void { 
		const all = this.spells.filter(s => s.uid.split("|")[0] === name.split("|")[0] && s.how !== "book"), own = all.filter(s => sameRoot(o, s));
		const free = {max, back, ...(phase && {phase})};
		for (const s of own.length ? own : all) s.free = free;
	}
	addSpell (s: Omit<GrantedSpell, "ent">): void {
		// The same spell from the same feature is one spell, whether a field or a sentence names it. Lying in the book and being prepared are two things
		if (this.spells.some(x => x.uid === s.uid.toLowerCase() && (x.how === "book") === (s.how === "book") && (x.from.uid === s.from.uid && x.from.label === s.from.label || s.how === "cantrip" && x.how === "cantrip" && x.ability === s.ability && !s.free && !x.free && x.from.kind !== "feat"))) return;
		// "You always have Hunter's Mark prepared" stands in the feature and in the class's own field. That is one spell, with one count
		const root = ["always", "innate"].includes(s.how) ? rootOf(s.from) : undefined, had = root && this.spells.find(x => x.uid === s.uid.toLowerCase() && ["always", "innate"].includes(x.how) && rootOf(x.from) === root);
		if (had) {
			if (s.how === "always") had.how = "always";
			had.free ??= s.free;
			had.cost ??= s.cost;
			had.use = [had.use, s.use].filter(Boolean).join(". ") || undefined;
			if (s.pay) had.pay = [...had.pay ?? [], ...s.pay];
			return;
		}
		this.spells.push({...s, uid: s.uid.toLowerCase(), ent: this.db.need("spell", s.uid)});
	}
}
