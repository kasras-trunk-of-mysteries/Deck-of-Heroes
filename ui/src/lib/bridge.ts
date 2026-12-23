// Talks to the Windows program around the page. In a plain browser (development and tests) it falls back to local storage.
type Reply = {id: number; ok: boolean; value?: any; error?: string};
export type Progress = {phase: "download" | "check" | "unpack"; done: number; total: number; note?: string};

const host = (window as any).chrome?.webview as {postMessage (m: any): void; addEventListener (t: "message", f: (e: {data: any}) => void): void} | undefined;
const waiting = new Map<number, {resolve: (v: any) => void; reject: (e: Error) => void}>();
let next = 1;
let onProgress: ((p: Progress) => void) | undefined;

host?.addEventListener("message", e => {
	const m = e.data;
	if (m.event === "progress") { onProgress?.(m); return; }
	const r = m as Reply;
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

export interface Start { rules: string; state: "ready" | "missing" | "blocked"; folder: string; reason?: string; settings?: Settings }
export interface Settings { still?: boolean }

const KEY = "deck-of-heroes:";
const local = {
	start: async (): Promise<Start> => ({rules: "/rules/data/", state: "ready", folder: "this browser", settings: JSON.parse(localStorage.getItem(`${KEY}settings`) || "{}")}),
	list: async (): Promise<string[]> => Object.keys(localStorage).filter(k => k.startsWith(`${KEY}hero:`)).map(k => localStorage.getItem(k)!),
	save: async (id: string, _name: string, json: string) => { localStorage.setItem(`${KEY}hero:${id}`, json); },
	discard: async (id: string) => { const k = `${KEY}hero:${id}`; localStorage.setItem(`${KEY}gone:${id}`, localStorage.getItem(k)!); localStorage.removeItem(k); },
	restore: async (id: string) => { const k = `${KEY}gone:${id}`; localStorage.setItem(`${KEY}hero:${id}`, localStorage.getItem(k)!); localStorage.removeItem(k); },
	settings: async (s: Settings) => { localStorage.setItem(`${KEY}settings`, JSON.stringify(s)); },
};

export const bridge = {
	inApp: !!host,
	start: (): Promise<Start> => (host ? ask("start") : local.start()),
	/** Downloads, checks and unpacks the rules data. Can be called again after a failure: it carries on where it stopped. */
	install: (progress: (p: Progress) => void): Promise<void> => { onProgress = progress; return host ? ask("install") : Promise.resolve(); },
	/** Lets the player pick another folder when this one can't be written to. */
	chooseFolder: (): Promise<Start> => (host ? ask("chooseFolder") : local.start()),
	list: (): Promise<string[]> => (host ? ask("list") : local.list()),
	save: (id: string, name: string, json: string): Promise<void> => (host ? ask("save", {hero: id, name, json}) : local.save(id, name, json)),
	discard: (id: string): Promise<void> => (host ? ask("discard", {hero: id}) : local.discard(id)),
	restore: (id: string): Promise<void> => (host ? ask("restore", {hero: id}) : local.restore(id)),
	settings: (s: Settings): Promise<void> => (host ? ask("settings", {value: s}) : local.settings(s)),
	openFolder: (): void => { if (host) void ask("openFolder"); },
};
