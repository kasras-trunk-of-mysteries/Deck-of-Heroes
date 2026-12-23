import type {Character} from "../../../engine/index.ts";
import {artOf} from "../cards/deck.ts";

const name = (uid?: string) => uid?.split("|")[0] ?? "";
/** The picture chosen for the hero, or else that of the species, background or class. */
export const portrait = (c: Character): string => (c.details.portrait && artOf(c.details.portrait)) || artOf(`species/${name(c.species)}`) || artOf(`background/${name(c.background)}`) || artOf(`class/${name(c.levels[0]?.cls)}`) || artOf("table/new hero")!;
