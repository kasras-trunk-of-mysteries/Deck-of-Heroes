// The books' dice tables as choices: roll for a line, or pick the one you like.
import {plain} from "../text.ts";
import {rowsOf} from "../chapters/cut.ts";
import type {Option} from "../model.ts";
import type {Build, Owner, PickRequest} from "./build.ts";

const isDie = (label: string | undefined): string | null => /^\{?@?(?:dice )?(\d*d\d+)\}?$/.exec(plain(label ?? "").trim())?.[1] ?? null;
/** The dice a table is rolled with, or null when it isn't a dice table. */
export const dieOf = (t: any): string | null => isDie(t?.colLabels?.[0]);
/** The rolls that lead to a row: "01-15", "2–3", "7". */
function range (cell: unknown): [number, number] {
	const [a, b] = plain(String(cell?.valueOf() instanceof Object ? (cell as any).roll?.exact ?? `${(cell as any).roll?.min}-${(cell as any).roll?.max}` : cell)).split(/[-–]/).map(x => (x.trim() === "00" ? 100 : Number(x)));
	return [a, Number.isFinite(b) ? b : a];
}
/** One option per row. Its id is the row's own number, which stays the same as long as the book does. */
export function optionsOf (t: any): Option[] {
	const labels: string[] = (t.colLabels ?? []).slice(1).map((l: string) => plain(l));
	return rowsOf(t).map(([roll, ...cells], i) => {
		const words = cells.map(c => plain(typeof c === "string" ? c : JSON.stringify(c?.entries ?? c ?? "")));
		return {id: String(i + 1), label: words[0], on: range(roll), text: cells.map((c, k) => (cells.length > 1 && labels[k] ? {type: "entries", name: labels[k], entries: [c]} : c))};
	});
}
/** Asks for a line of a table, and says which was taken. It never has to be answered. */
export function askTable (b: Build, o: Owner, t: any, r: {id?: string; title: string; ask: string; count?: number; step?: PickRequest["step"]}): Option[] {
	const die = dieOf(t), options = optionsOf(t);
	const got = b.pick({id: r.id ?? `${o.id}:table`, kind: "list", title: r.title, ask: r.ask, count: r.count ?? 1, options, owner: o, optional: true, roll: die ?? undefined, step: r.step});
	return got.map(id => options.find(x => x.id === id)!);
}
