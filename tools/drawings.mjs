// Takes the drawings on the dice out of the game-icons.net collection (CC BY 3.0, see art/CREDITS.md). Run it after changing the list.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const USED = ["spiked-dragon-head", "wyvern", "dragon-spiral", "moon", "star-swirl", "polar-star", "owl", "oak-leaf", "stag-head", "acorn", "holy-oak", "snowflake-2", "wolf-howl", "crystal-growth", "flame", "volcano", "small-fire",
	"crowned-skull", "raven", "skull-crossed-bones", "fairy", "butterfly", "lotus-flower", "unicorn", "anvil", "crossed-axes", "dwarf-helmet", "octopus", "nautilus-shell", "seahorse", "trident"];
const all = JSON.parse(fs.readFileSync(path.join(root, "node_modules/@iconify-json/game-icons/icons.json"), "utf8")).icons;
const out = {};
for (const name of USED) {
	const d = [...all[name].body.matchAll(/ d="([^"]+)"/g)].map(m => m[1]);
	if (!d.length) throw new Error(`${name} has no outline`);
	out[name] = d.join(" ");
}
fs.writeFileSync(path.join(root, "ui/src/dice/drawings.json"), JSON.stringify(out, null, "\t") + "\n");
console.log(`${USED.length} drawings`);
