// What the dice can be made of. Colours are light as it bounces off, 0 to 1, not screen colours.
import type {V3} from "./solids.ts";
import drawings from "./drawings.json";

export type Drawing = keyof typeof drawings;
export interface Theme {
	id: string; name: string;
	/** One line about them, and two colours for the little die that stands for them. */
	say: string; swatch: [string, string];
	/** Three drawings, used in turn. The first one is on the highest face. */
	art: [Drawing, Drawing, Drawing];
	font: string; weight: number;
	/** Two colours that run into each other, and how: 0 even, 1 swirls, 2 veins of stone, 3 cracks, 4 worn metal, 5 bone. */
	a: V3; b: V3; pattern: number;
	metal: number; rough: number;
	/** How much light goes in instead of bouncing off, how far it gets in centimetres, and how milky the inside is. */
	clear: number; depth: number; milk: number;
	/** Sparkles in the resin. */
	glitter: number;
	/** The colour in the engraving. `glow` lights up the table around it. */
	ink: V3; inkMetal: number; inkRough: number; glow: V3;
	/** The lining of the tray they are thrown in. */
	felt: V3;
	/** How they sound: pitch of the material, and how long it rings. */
	pitch: number; ring: number;
}
export const THEMES: Theme[] = [
	{id: "dragon", name: "Dragon's Hoard", say: "Old gold with red enamel", swatch: ["#e2b04a", "#7c1710"], art: ["spiked-dragon-head", "wyvern", "dragon-spiral"], font: "New Rocker", weight: 400,
		a: [.93, .63, .24], b: [.42, .2, .06], pattern: 4, metal: 1, rough: .2, clear: 0, depth: 0, milk: 0, glitter: 0, ink: [.32, .012, .008], inkMetal: 0, inkRough: .12, glow: [0, 0, 0], felt: [.105, .016, .014], pitch: 1.5, ring: 5},
	{id: "night", name: "Night Sky", say: "Midnight blue, full of stars", swatch: ["#1d2f7a", "#dfe6f5"], art: ["moon", "star-swirl", "owl"], font: "Cinzel Decorative", weight: 900,
		a: [.008, .02, .16], b: [.07, .022, .22], pattern: 1, metal: 0, rough: .06, clear: .75, depth: .8, milk: .6, glitter: .5, ink: [.88, .9, .96], inkMetal: 1, inkRough: .22, glow: [0, 0, 0], felt: [.03, .032, .05], pitch: 1, ring: 1},
	{id: "forest", name: "Old Forest", say: "Green jade with gold leaves", swatch: ["#2f7a45", "#e6c063"], art: ["stag-head", "oak-leaf", "acorn"], font: "Uncial Antiqua", weight: 400,
		a: [.03, .27, .09], b: [.25, .5, .2], pattern: 2, metal: 0, rough: .1, clear: .55, depth: .55, milk: .85, glitter: 0, ink: [.95, .7, .3], inkMetal: .45, inkRough: .2, glow: [0, 0, 0], felt: [.045, .03, .014], pitch: .9, ring: 1.3},
	{id: "frost", name: "Deep Winter", say: "Clear as ice, numbers in dark blue", swatch: ["#cfe8f6", "#173a72"], art: ["snowflake-2", "wolf-howl", "crystal-growth"], font: "Metamorphous", weight: 400,
		a: [.5, .78, .93], b: [.86, .95, 1], pattern: 1, metal: 0, rough: .03, clear: 1, depth: 2.2, milk: .3, glitter: .1, ink: [.006, .022, .13], inkMetal: 0, inkRough: .25, glow: [0, 0, 0], felt: [.02, .05, .1], pitch: 1.25, ring: 1.8},
	{id: "ember", name: "Dragonfire", say: "Black stone, glowing from inside", swatch: ["#1b1512", "#ff7a1c"], art: ["flame", "volcano", "small-fire"], font: "New Rocker", weight: 400,
		a: [.022, .018, .017], b: [.06, .045, .04], pattern: 3, metal: 0, rough: .13, clear: 0, depth: 0, milk: 0, glitter: 0, ink: [.9, .3, .05], inkMetal: 0, inkRough: .4, glow: [7.5, 1.75, .16], felt: [.05, .042, .038], pitch: .85, ring: 1.4},
	{id: "bone", name: "Graveyard", say: "Yellowed bone and black ink", swatch: ["#dccba0", "#1d1712"], art: ["crowned-skull", "raven", "skull-crossed-bones"], font: "Pirata One", weight: 400,
		a: [.76, .64, .43], b: [.42, .29, .14], pattern: 5, metal: 0, rough: .34, clear: 0, depth: 0, milk: 0, glitter: 0, ink: [.018, .013, .01], inkMetal: 0, inkRough: .6, glow: [0, 0, 0], felt: [.028, .045, .026], pitch: .7, ring: .7},
	{id: "fairy", name: "Fairy Ring", say: "Rose and lilac, written in plum", swatch: ["#dc93bd", "#4a1238"], art: ["fairy", "lotus-flower", "butterfly"], font: "Uncial Antiqua", weight: 400,
		a: [.86, .3, .48], b: [.4, .32, .9], pattern: 1, metal: 0, rough: .07, clear: .6, depth: .8, milk: .9, glitter: .7, ink: [.075, .006, .05], inkMetal: 0, inkRough: .18, glow: [0, 0, 0], felt: [.042, .022, .05], pitch: 1.05, ring: 1},
	{id: "dwarf", name: "Dwarven Forge", say: "Dark iron inlaid with copper", swatch: ["#4a4a4f", "#d5814a"], art: ["dwarf-helmet", "anvil", "crossed-axes"], font: "Metamorphous", weight: 400,
		a: [.3, .3, .32], b: [.13, .115, .11], pattern: 4, metal: 1, rough: .34, clear: 0, depth: 0, milk: 0, glitter: 0, ink: [.96, .46, .23], inkMetal: 1, inkRough: .16, glow: [0, 0, 0], felt: [.075, .035, .014], pitch: 1.2, ring: 6},
	{id: "sea", name: "Deep Sea", say: "Teal water with mother of pearl", swatch: ["#1a7f86", "#e9f1ea"], art: ["octopus", "nautilus-shell", "seahorse"], font: "Cinzel Decorative", weight: 900,
		a: [.01, .2, .25], b: [.5, .86, .78], pattern: 1, metal: 0, rough: .05, clear: .8, depth: 1.1, milk: .6, glitter: .35, ink: [.93, .93, .86], inkMetal: .3, inkRough: .2, glow: [0, 0, 0], felt: [.075, .055, .032], pitch: 1, ring: 1},
];
export const themeOf = (id?: string): Theme => THEMES.find(t => t.id === id) ?? THEMES[0];
export const outline = (d: Drawing): string => drawings[d];
