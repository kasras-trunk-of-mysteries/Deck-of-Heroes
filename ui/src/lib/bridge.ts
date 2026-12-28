// Talks to the Windows program around the page. In a plain browser (development and tests) it falls back to local storage.
type Reply = {id: number; ok: boolean; value?: any; error?: string};

const host = (window as any).chrome?.webview as {postMessage (m: any): void; addEventListener (t: "message", f: (e: {data: any}) => void): void} | undefined;
const waiting = new Map<number, {resolve: (v: any) => void; reject: (e: Error) => void}>();
let next = 1;

host?.addEventListener("message", e => {
	const r = e.data as Reply;
	const w = waiting.get(r.id);
	waiting.delete(r.id);
	if (r.ok) w?.resolve(r.value);
	else w?.reject(new Error(r.error));
});

const ask = <T = any>(op: string, args: Record<string, unknown> = {}): Promise<T> => new Promise((resolve, reject) => {
	const id = next++;
	waiting.set(id, {resolve, reject});
	host!.postMessage({id, op, ...args});
});

export interface Start { rules: string; state: "ready" | "blocked"; folder: string; reason?: string; settings?: Settings }
/** `place`: where the table stands at the next start, and `window` the colours the window has there before anything is drawn. */
export interface Settings { still?: boolean; dice?: {theme?: string; quiet?: boolean}; place?: string; wander?: boolean; window?: Dress }
export interface Dress { night: string; bar: string; text: string }

/** `mended`: heroes whose damaged file was replaced by its latest copy. */
export interface Laid { heroes: string[]; mended: string[] }

const KEY = "deck-of-heroes:";
const copies = (id: string): string[] => JSON.parse(localStorage.getItem(`${KEY}earlier:${id}`) || "[]");
const local = {
	start: async (): Promise<Start> => ({rules: "/rules/data/", state: "ready", folder: "this browser", settings: JSON.parse(localStorage.getItem(`${KEY}settings`) || "{}")}),
	list: async (): Promise<Laid> => ({heroes: Object.keys(localStorage).filter(k => k.startsWith(`${KEY}hero:`)).map(k => localStorage.getItem(k)!), mended: []}),
	keep: async (id: string) => { const now = localStorage.getItem(`${KEY}hero:${id}`), had = copies(id); if (now && had[0] !== now) localStorage.setItem(`${KEY}earlier:${id}`, JSON.stringify([now, ...had].slice(0, 40))); },
	play: async (id: string): Promise<string | null> => localStorage.getItem(`${KEY}play:${id}`),
	savePlay: async (id: string, json: string) => { localStorage.setItem(`${KEY}play:${id}`, json); },
	save: async (id: string, _name: string, json: string) => { localStorage.setItem(`${KEY}hero:${id}`, json); },
	discard: async (id: string) => { const k = `${KEY}hero:${id}`; localStorage.setItem(`${KEY}gone:${id}`, localStorage.getItem(k)!); localStorage.removeItem(k); },
	restore: async (id: string) => { const k = `${KEY}gone:${id}`; localStorage.setItem(`${KEY}hero:${id}`, localStorage.getItem(k)!); localStorage.removeItem(k); },
	settings: async (s: Settings) => { localStorage.setItem(`${KEY}settings`, JSON.stringify(s)); },
};

export const bridge = {
	inApp: !!host,
	start: (): Promise<Start> => (host ? ask("start") : local.start()),
	/** Lets the player pick another folder when this one can't be written to. */
	chooseFolder: (): Promise<Start> => (host ? ask("chooseFolder") : local.start()),
	list: (): Promise<Laid> => (host ? ask("list") : local.list()),
	/** Puts a dated copy of the hero, as last saved, with its earlier versions. */
	keep: (id: string): Promise<void> => (host ? ask("keep", {hero: id}) : local.keep(id)),
	/** The earlier versions of a hero, newest first. */
	versions: (id: string): Promise<string[]> => (host ? ask("versions", {hero: id}) : Promise.resolve(copies(id))),
	/** What happened to a hero during play. */
	play: (id: string): Promise<string | null> => (host ? ask("play", {hero: id}) : local.play(id)),
	savePlay: (id: string, json: string): Promise<void> => (host ? ask("savePlay", {hero: id, json}) : local.savePlay(id, json)),
	/** The pages behind the character sheet, as they would be printed. A plain browser can't make them. */
	pages: async (): Promise<Uint8Array | null> => (host ? Uint8Array.from(atob(await ask<string>("pages")), c => c.charCodeAt(0)) : null),
	/** Saves the finished PDF and returns where it lies. A plain browser downloads it. */
	pdf: async (name: string, bytes: Uint8Array): Promise<string> => {
		if (host) {
			let data = "";
			for (let i = 0; i < bytes.length; i += 32768) data += String.fromCharCode(...bytes.subarray(i, i + 32768));
			return ask("pdf", {name, data: btoa(data)});
		}
		const a = document.createElement("a"), url = URL.createObjectURL(new Blob([bytes as BlobPart], {type: "application/pdf"}));
		a.href = url; a.download = `${name}.pdf`; a.click();
		setTimeout(() => URL.revokeObjectURL(url), 60000);
		return a.download;
	},
	/** Opens the saved sheet in the program Windows reads PDFs with, where it can be printed. */
	openSheet: async (file: string): Promise<void> => { if (host) await ask("openSheet", {file}); },
	showFile: (file: string): void => { if (host) void ask("showFile", {file}); },
	save: (id: string, name: string, json: string): Promise<void> => (host ? ask("save", {hero: id, name, json}) : local.save(id, name, json)),
	discard: (id: string): Promise<void> => (host ? ask("discard", {hero: id}) : local.discard(id)),
	restore: (id: string): Promise<void> => (host ? ask("restore", {hero: id}) : local.restore(id)),
	/** The title bar goes along with the place. */
	dress: async (d: Dress): Promise<void> => { if (host) await ask("dress", {value: d}); },
	settings: (s: Settings): Promise<void> => (host ? ask("settings", {value: s}) : local.settings(s)),
	/** Writes down what broke, in `trouble.txt` beside the program's cache. It never leaves the computer. */
	trouble: (text: string): void => { if (host) void ask("trouble", {text}).catch(() => {}); },
	openFolder: (): void => { if (host) void ask("openFolder"); },
};
