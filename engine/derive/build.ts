// The workbench a character is built on: it collects what each rule grants and every choice still to make.
import type {Db, Kind} from "../loader/load.ts";
import type {Ent} from "../loader/copy.ts";
import {
	ABILITIES, ABILITY_NAME, cap, modOf, num, sum,
	type Ability, type Caster, type Character, type Choice, type ChoiceKind, type Edition, type Feature, type FeatureNumber, type GrantedSpell, type Note, type Num, type Option, type Part, type Resource, type Src, type Step, signed,
} from "../model.ts";
import {parseSpellFilter, spellsFor} from "./spellfilter.ts";
import {plain} from "../text.ts";
import {readDcs, readUses} from "./autonumbers.ts";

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
	/** The sentences are in a rulebook chapter rather than in the entry itself. */
	book?: string;
	/** For a rule that only quotes: which other part of the engine carries it out. */
	by?: string;
	/** Not shown on the sheet, because the feat or pick it gives is shown instead. */
	quiet?: boolean;
	/** Corrects starting gear where a data field leaves out what the text says. */
	gear?: (list: any[]) => any[];
	/** Rules for changing a pick later, by the name of the pick. Their quotes are checked too. */
	swaps?: Record<string, NonNullable<Choice["swap"]>>;
	/** Limited uses, when the plain reading of the text would miss a table or a later increase. */
	uses?: (b: Build, o: Owner) => {name?: string; max: Num; back: string; die?: string}[];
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
	swap?: Choice["swap"];
	step?: Step;
	/** Taken when nothing has been saved, because the text names a starting pick. */
	fallback?: string[];
}

export const SKILLS: Record<string, Ability> = {
	"acrobatics": "dex", "animal handling": "wis", "arcana": "int", "athletics": "str", "deception": "cha", "history": "int", "insight": "wis", "intimidation": "cha", "investigation": "int",
	"medicine": "wis", "nature": "int", "perception": "wis", "performance": "cha", "persuasion": "cha", "religion": "int", "sleight of hand": "dex", "stealth": "dex", "survival": "wis",
};
const TOOL_GROUP: Record<string, string> = {anyartisanstool: "AT", anymusicalinstrument: "INS", anygamingset: "GS"};
const DAMAGE_NAME = (t: string) => cap(t);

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
	tools = new Map<string, {name: string; uid: string; from: Src}>();
	languages = new Map<string, {name: string; from: Src}>();
	armor = new Map<string, Src>();
	weapons = new Map<string, {name: string; from: Src}>();
	saves = new Map<Ability, Src>();
	resist: {type: string; from: Src; when?: string}[] = [];
	senses = new Map<string, {num: Num}>();
	notes: Note[] = [];
	hp: Part[] = [];
	initiative: Part[] = [];
	speed: Part[] = [];
	speedAs = new Map<string, {times: number; from: Src}>();
	acFormulas: {label: string; make: (b: Build) => Num; needs?: "noArmor"}[] = [];
	acBonus: {value: number; src: Src; when: (s: {armor: Ent | null; shield: boolean}) => boolean}[] = [];
	mediumDexCap: {value: number; src: Src} | null = null;
	attackCount: Num = num(1, "One attack");
	critOn: Num = num(20, "Critical Hit on a 20");
	masteries: string[] = [];
	flags = new Map<string, Src>();
	features: Feature[] = [];
	resources: Resource[] = [];
	spells: GrantedSpell[] = [];
	casters: Caster[] = [];
	feats: string[] = [];
	choices: Choice[] = [];
	warnings: {text: string; from?: Src}[] = [];
	priceCut: {percent: number; src: Src} | null = null;
	carrySize = 0;
	private finishers: (() => void)[] = [];
	private waiting: {order: number; run: () => void}[] = [];

	constructor (char: Character, db: Db, rules: Map<string, Rule>, allowed: (e: Ent) => boolean) {
		this.char = char;
		this.db = db;
		this.edition = char.edition;
		this.rules = rules;
		this.allowed = allowed;
		this.level = Math.max(1, char.levels.length);
	}

	// ------------------------------------------------------------ numbers

	get pb (): number { return Math.floor((this.level + 7) / 4); }
	pbNum (label = "Proficiency Bonus"): Num { return num(this.pb, label, {label: `Level ${this.level}`, kind: "variantrule", uid: "proficiency|xphb"}); }
	score (a: Ability): number { return this.scores[a].reduce((t, p) => t + p.value, 0); }
	mod (a: Ability): number { return modOf(this.score(a) || 10); }
	modPart (a: Ability): Part { return {label: `${ABILITY_NAME[a]} modifier`, value: this.mod(a)}; }
	dc (a: Ability): Num { return sum([{label: "Base", value: 8}, this.modPart(a), {label: "Proficiency Bonus", value: this.pb}]); }
	clsLevel (o: Owner): number { return o.cls ? this.classLevels.get(o.cls) || 0 : this.level; }

	/** Raises a score, never past the limit the rule states. */
	raise (a: Ability, by: number, max: number, src: Src): void {
		const now = this.score(a);
		const gain = Math.max(0, Math.min(by, max - now));
		if (gain) this.scores[a].push({label: src.label, value: gain, src});
	}

	// ------------------------------------------------------------ order of work

	/** Runs after everything gained at this level is known, so duplicates can be seen. Lower order runs first. */
	defer (order: number, run: () => void): void { this.waiting.push({order, run}); }
	settle (): void {
		while (this.waiting.length) {
			this.waiting.sort((a, b) => a.order - b.order);
			this.waiting.shift()!.run();
		}
	}
	onFinish (run: () => void): void { this.finishers.push(run); }
	finish (): void { for (const f of this.finishers) f(); }

	// ------------------------------------------------------------ choices

	/** Registers a choice and returns the saved picks that are still legal. */
	pick (r: PickRequest): string[] {
		const saved = this.char.picks[r.id] ?? r.fallback ?? [];
		const byId = new Map(r.options.map(o => [o.id, o]));
		const picked: string[] = [];
		const lost: Choice["lost"] = [];
		for (const id of saved) {
			const o = byId.get(id);
			const same = picked.filter(p => p === id).length;
			if (!o) lost.push({id, why: "is no longer one of the options"});
			else if (o.blocked) lost.push({id, why: o.blocked});
			else if (r.kind === "points" ? same >= (r.each ?? 1) : same > 0) lost.push({id, why: "was picked twice"});
			else if (picked.length >= r.count) lost.push({id, why: "is one more than you can take"});
			else picked.push(id);
		}
		this.choices.push({
			id: r.id, kind: r.kind, title: r.title, ask: r.ask, count: r.count, options: r.options, picked, lost, each: r.each, optional: r.optional,
			swap: r.swap, step: r.step ?? r.owner.step, level: r.owner.level, from: r.owner.src,
		});
		return picked;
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
	addResist (type: string, src: Src, when?: string): void {
		if (!this.resist.some(r => r.type === type && r.when === when)) this.resist.push({type, from: src, when});
	}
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
		return this.db.all("item").filter(i => i.source === src && !i._isGroup && (type ? i.type?.startsWith(`${type}|`) || i.type === type : /^(AT|INS|GS|T)(\||$)/.test(i.type || ""))).sort((a, b) => a.name.localeCompare(b.name));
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
		if (has("darkvision")) this.addSense("Darkvision", e.darkvision, o.src);
		if (has("senses")) for (const g of e.senses) for (const [k, v] of Object.entries<number>(g)) this.addSense(cap(k), v, o.src);
		if (has("additionalSpells")) this.spellField(e.additionalSpells, o);
	}

	private oneOf (list: any[], field: string): any {
		if (list.length !== 1) throw new Error(`${field} offers alternatives, which need a hand-written rule`);
		return list[0];
	}

	abilityField (list: any[], o: Owner): void {
		const spread = (from: Ability[], points: number, each: number, max: number, ask: string) => {
			const options: Option[] = from.map(a => ({id: a, label: ABILITY_NAME[a], note: `${this.score(a) || "–"}`, blocked: this.score(a) >= max ? `Already ${max}, the most this can give` : undefined}));
			// A second point in the same score must still fit under the limit
			const got = this.pick({id: `${o.id}:ability`, kind: points > 1 ? "points" : "ability", title: `${o.src.label}: ability scores`, ask, count: points, each, options, owner: o});
			for (const a of got) this.raise(a as Ability, 1, max, o.src);
			o.ability = got[0] as Ability | undefined;
		};
		const max = list[0].max ?? 20;
		const weights = list.map(a => a.choose?.weighted?.weights?.join());
		if (list.length === 2 && weights.includes("2,1") && weights.includes("1,1,1")) {
			return spread(list[0].choose.weighted.from, 3, 2, max, "Raise one by 2 and another by 1, or raise all three by 1.");
		}
		if (list.length === 2 && list[0].choose?.amount === 2 && list[1].choose?.count === 2) {
			return spread(list[0].choose.from, 2, 2, max, "Raise one score by 2, or two scores by 1.");
		}
		const a = this.oneOf(list, "ability");
		for (const k of ABILITIES) if (a[k]) { this.raise(k, a[k], max, o.src); o.ability = k; }
		if (a.choose) {
			if (a.choose.weighted || (a.choose.count ?? 1) > 1 || (a.choose.amount ?? 1) > 1) throw new Error(`${o.src.label}: this ability choice needs a hand-written rule`);
			spread(a.choose.from, 1, 1, max, `Raise one of these by 1, to at most ${max}.`);
		}
	}

	profField (list: any[], o: Owner, kind: "skill" | "tool"): void {
		const p = this.oneOf(list, `${kind}Proficiencies`);
		const label = kind === "skill" ? "skill" : "tool";
		for (const [k, v] of Object.entries<any>(p)) {
			if (v === true) kind === "skill" ? this.trainSkill(k, o.src) : this.trainTool(this.toolUid(k), o.src);
			else if (k === "choose") this.askProf(`${o.id}:${kind}`, kind, v.from, v.count ?? 1, o);
			else if (k === "any" && kind === "skill") this.askProf(`${o.id}:skill`, "skill", Object.keys(SKILLS), v, o);
			else if (k === "any" || k === "anyTool") this.askProf(`${o.id}:tool`, "tool", this.toolList().map(i => i.name.toLowerCase()), v, o);
			else if (TOOL_GROUP[k.toLowerCase()]) this.askProf(`${o.id}:tool`, "tool", this.toolList(TOOL_GROUP[k.toLowerCase()]).map(i => i.name.toLowerCase()), v, o);
			else throw new Error(`${o.src.label}: unknown ${label} proficiency "${k}"`);
		}
	}

	/** Asks for skills or tools after everything fixed at this level is known, so nothing the hero already has is offered. */
	askProf (id: string, kind: "skill" | "tool", from: string[], count: number, o: Owner, extra: Partial<PickRequest> = {}): void {
		this.defer(kind === "skill" ? 20 : 21, () => {
			const options = kind === "skill" ? this.skillOptions(from) : this.toolOptions(from.map(n => this.db.need("item", this.toolUid(n))));
			const noun = kind === "skill" ? (count === 1 ? "skill" : "skills") : (count === 1 ? "tool" : "tools");
			for (const s of this.pick({id, kind, title: `${o.src.label}: ${noun}`, ask: `Choose ${count} ${noun} to be proficient in.`, count, options: this.free(options, count), owner: o, ...extra})) {
				kind === "skill" ? this.trainSkill(s, o.src) : this.trainTool(this.toolUid(s), o.src);
			}
		});
	}

	languageField (list: any[], o: Owner): void {
		const p = this.oneOf(list, "languageProficiencies");
		for (const [k, v] of Object.entries<any>(p)) {
			if (v === true) this.addLanguage(cap(k), o.src);
			else if (k === "anyStandard") this.askLanguage(`${o.id}:language`, ["standard"], v, o);
			else if (k === "any") this.askLanguage(`${o.id}:language`, ["standard", "rare"], v, o);
			else throw new Error(`${o.src.label}: unknown language proficiency "${k}"`);
		}
	}

	askLanguage (id: string, types: string[], count: number, o: Owner, extra: Partial<PickRequest> = {}): void {
		this.defer(22, () => {
			const src = this.coreSource.toUpperCase();
			const options = this.db.all("language").filter(l => l.source === src && types.includes(l.type)).map(l => {
				const have = this.languages.get(l.name.toLowerCase());
				return {id: l.name, label: l.name, note: l.typicalSpeakers?.map(plain).join(", "), kind: "language" as Kind, uid: l._uid, blocked: have ? `You already know this from ${have.from.label}` : undefined};
			});
			for (const l of this.pick({id, kind: "language", title: `${o.src.label}: languages`, ask: `Choose ${count} ${count === 1 ? "language" : "languages"}.`, count, options, owner: o, ...extra})) this.addLanguage(l, o.src);
		});
	}

	mixedField (list: any[], o: Owner): void {
		const c = this.oneOf(this.oneOf(list, "skillToolLanguageProficiencies").choose, "skillToolLanguageProficiencies");
		if (c.from.some((f: string) => f !== "anySkill" && f !== "anyTool")) throw new Error(`${o.src.label}: unknown mixed proficiency`);
		this.defer(23, () => {
			const options = [...this.skillOptions(Object.keys(SKILLS)).map(x => ({...x, id: `skill:${x.id}`})), ...this.toolOptions(this.toolList()).map(x => ({...x, id: `tool:${x.id}`, note: "Tool"}))];
			for (const id of this.pick({id: `${o.id}:mixed`, kind: "skillOrTool", title: `${o.src.label}: skills or tools`, ask: `Choose any mix of ${c.count} skills or tools.`, count: c.count, options, owner: o})) {
				const [kind, name] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
				kind === "skill" ? this.trainSkill(name, o.src) : this.trainTool(this.toolUid(name), o.src);
			}
		});
	}

	expertiseField (list: any[], o: Owner): void {
		const e = this.oneOf(list, "expertise");
		if (Object.keys(e).join() !== "anyProficientSkill") throw new Error(`${o.src.label}: unknown expertise "${Object.keys(e)}"`);
		this.askExpertise(`${o.id}:expertise`, Object.keys(SKILLS), e.anyProficientSkill, o);
	}
	askExpertise (id: string, from: string[], count: number, o: Owner): void {
		this.defer(30, () => {
			const ask = `Choose ${count} ${count === 1 ? "skill" : "skills"} you are proficient in. Your Proficiency Bonus is doubled for ${count === 1 ? "it" : "them"}.`;
			for (const s of this.pick({id, kind: "expertise", title: `${o.src.label}: Expertise`, ask, count, options: this.skillOptions(from, "expert"), owner: o})) this.expertSkill(s, o.src);
		});
	}

	saveField (list: any[], o: Owner): void {
		const s = this.oneOf(list, "savingThrowProficiencies");
		for (const a of ABILITIES) if (s[a]) this.saves.set(a, this.saves.get(a) ?? o.src);
		if (s.choose) throw new Error(`${o.src.label}: this saving throw choice needs a hand-written rule`);
	}

	weaponField (list: any[], o: Owner): void {
		for (const g of list) for (const [k, v] of Object.entries(g)) {
			if (v !== true) throw new Error(`${o.src.label}: this weapon choice needs a hand-written rule`);
			if (k === "simple" || k === "martial") this.trainWeapon(k, `${cap(k)} weapons`, o.src);
			else if (k === "improvised") this.trainWeapon(k, "Improvised weapons", o.src);
			else this.trainWeapon(k.toLowerCase(), this.db.get("item", k)?.name ?? cap(k.split("|")[0]), o.src);
		}
	}

	resistField (list: any[], o: Owner): void {
		for (const r of list) {
			if (typeof r === "string") this.addResist(DAMAGE_NAME(r), o.src);
			else if (r.choose) {
				const count = r.choose.count ?? 1;
				const options = r.choose.from.map((t: string) => ({id: t, label: DAMAGE_NAME(t)}));
				for (const t of this.pick({id: `${o.id}:resist`, kind: "damage", title: `${o.src.label}: resistance`, ask: `Choose ${count} damage ${count === 1 ? "type" : "types"} to resist.`, count, options, owner: o, swap: this.swap(o.ent, "resist")})) this.addResist(DAMAGE_NAME(t), o.src);
			} else throw new Error(`${o.src.label}: unknown resistance`);
		}
	}

	// ------------------------------------------------------------ granted spells

	/** Adds the spells a species, feat or subclass grants. Returns the ability they are cast with. */
	spellField (list: any[], o: Owner): Ability | null {
		const g = this.oneOf(list, "additionalSpells");
		const at = o.cls ? this.clsLevel(o) : this.level;
		const abilityOf = (): Ability | null => {
			if (!g.ability) return null;
			if (g.ability === "inherit") return o.ability ?? null;
			if (typeof g.ability === "string") return g.ability;
			const from: Ability[] = g.ability.choose;
			const got = this.pick({id: `${o.id}:spellAbility`, kind: "ability", title: `${o.src.label}: spellcasting ability`, ask: "Choose the ability you cast these spells with.", count: 1, options: from.map(a => ({id: a, label: ABILITY_NAME[a], note: this.char.abilities.scores[a] == null ? undefined : signed(this.mod(a))})), owner: o, step: "spells"});
			return (got[0] as Ability) ?? null;
		};
		const ability = abilityOf();
		const add = (uid: string, how: GrantedSpell["how"], free?: GrantedSpell["free"]) => this.addSpell({uid: uid.replace(/#c$/i, ""), how: /#c$/i.test(uid) ? "cantrip" : how, ability, free, from: o.src});
		let asked = 0;
		const each = (entries: any, how: GrantedSpell["how"], level: number, free?: GrantedSpell["free"]) => {
			for (const s of Array.isArray(entries) ? entries : [entries]) {
				if (typeof s === "string") add(s, how, free);
				else if (s?.choose) {
					const f = parseSpellFilter(s.choose);
					const n = s.count ?? 1;
					const cantrip = f.levels?.length === 1 && f.levels[0] === 0;
					const id = `${o.id}:spell${asked++ ? asked : ""}`;
					this.askSpells(id, [f], n, cantrip, o, uid => add(uid, cantrip ? "cantrip" : how, free), {swap: this.swap(o.ent, "spells")});
				} else throw new Error(`${o.src.label}: unknown spell entry at level ${level}`);
			}
		};
		const daily = (key: string): {max: Num; back: string} => {
			const n = key.replace(/e$/, "");
			return {max: n === "pb" ? this.pbNum() : num(Number(n), "Uses", o.src), back: "Long Rest"};
		};
		for (const mode of ["known", "innate", "prepared"] as const) {
			for (const [lvl, body] of Object.entries<any>(g[mode] || {})) {
				const need = lvl === "_" ? 1 : Number(lvl);
				if (Number.isNaN(need)) throw new Error(`${o.src.label}: unknown spell level "${lvl}"`);
				if (need > at) continue;
				const how = "always" as const;
				if (Array.isArray(body)) { each(body, how, need); continue; }
				for (const [sort, inner] of Object.entries<any>(body)) {
					if (sort === "_") each(inner, how, need);
					else if (sort === "daily") for (const [key, l] of Object.entries<any>(inner)) each(l, how, need, daily(key));
					else if (sort === "ritual") each(inner, "ritual", need);
					else throw new Error(`${o.src.label}: unknown spell use "${sort}"`);
				}
			}
		}
		return ability;
	}

	/** Asks for spells once this level is settled. Spells the hero already has elsewhere are marked, and lists stay in book order. */
	askSpells (id: string, filters: ReturnType<typeof parseSpellFilter>[], count: number, cantrip: boolean, o: Owner, use: (uid: string) => void, extra: Partial<PickRequest> = {}): void {
		this.defer(40, () => {
			const list = spellsFor(this.db, filters, this.edition, this.allowed);
			const have = new Map(this.spells.map(s => [s.uid, s.from.label]));
			const noun = cantrip ? (count === 1 ? "cantrip" : "cantrips") : (count === 1 ? "spell" : "spells");
			const options = this.spellOptions(list, uid => (have.has(uid) ? `You already have this from ${have.get(uid)}` : undefined));
			for (const uid of this.pick({id, kind: cantrip ? "cantrip" : "spell", title: `${o.src.label}: ${noun}`, ask: `Choose ${count} ${noun}.`, count, options, owner: o, step: "spells", ...extra})) use(uid);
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
			const src = this.coreSource.toUpperCase();
			const options: Option[] = this.db.all("item").filter(i => i._isBase && i.source === src && i.weapon && i.mastery?.length).map(i => ({
				id: i._uid, label: i.name, kind: "item" as Kind, uid: i._uid, note: i.mastery.map((m: string) => m.split("|")[0]).join(", "),
				blocked: this.masteries.includes(i._uid) ? "You already chose this weapon" : this.knowsWeapon(i) ? undefined : "You need proficiency with it first",
			}));
			const ask = `Choose ${count} ${count === 1 ? "kind of weapon" : "kinds of weapon"} whose mastery property you can use.`;
			this.masteries.push(...this.pick({id, kind: "mastery", title: "Weapon Mastery", ask, count, options, owner: o, swap}));
		});
	}
	knowsWeapon (i: Ent): boolean { return this.weapons.has(i.weaponCategory) || this.weapons.has(i._uid) || this.weapons.has(i.name.toLowerCase()); }

	/** Works out a feature's numbers: hand-written ones first, then save DCs and uses read from its text. */
	finishOwner (o: Owner, rule?: Rule): void {
		const f = this.features.find(x => x.uid === o.ent._uid && x.kind === o.ent._kind) ?? this.features.find(x => x.uid === o.ent._uid);
		rule?.finish?.(this, o);
		if (!f) return;
		for (const n of readDcs(this, o, f.entries)) if (!f.numbers.some(x => x.label === n.label)) f.numbers.push(n);
		const uses = rule?.uses ? rule.uses(this, o).map(u => ({name: o.src.label, ...u})) : readUses(this, o, f.entries, o.src);
		for (const u of uses) {
			this.resource(`${o.id}:${u.name.toLowerCase()}`, u.name, u.max, u.back, o.src, "die" in u ? u.die as string : undefined);
			f.numbers.push({label: uses.length > 1 ? u.name : "Uses", num: u.max, note: `per ${u.back}`});
		}
	}
	/** Adds a number to a feature's card. */
	show (o: Owner, n: FeatureNumber): void { this.features.find(x => x.uid === o.ent._uid)?.numbers.push(n); }

	addSpell (s: Omit<GrantedSpell, "ent">): void { this.spells.push({...s, uid: s.uid.toLowerCase(), ent: this.db.need("spell", s.uid)}); }
}
