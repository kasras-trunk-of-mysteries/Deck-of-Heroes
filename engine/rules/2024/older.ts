// Species and backgrounds from older books, used by a 2024 character.
import type {Rule} from "../../derive/build.ts";
import {askFeat} from "../../derive/classes.ts";
import {ABILITIES} from "../../model.ts";

export const OLDER_BOOKS: Rule[] = [{
	kind: "variantrule", uid: "attunement-limit", book: "xphb", quotes: ["You can be attuned to no more than three magic items at a time."], by: "The sheet counts attuned items and warns past the limit",
}, {
	kind: "variantrule", uid: "older-books", book: "xphb",
	quotes: [
		"If you're using a background from an older book, adjust your ability scores by increasing one score by 2 and a different one by 1, or increase three scores by 1. None of these increases can raise a score above 20.",
		"If you're using a species from an older book, ignore those increases and use only the ones given by your background.",
		"Also, if the background you choose doesn't provide a feat, you gain an Origin feat of your choice.",
	],
	gain: (b, o) => {
		if (!o.ent.ability) b.abilityField([[2, 1], [1, 1, 1]].map(weights => ({choose: {weighted: {from: ABILITIES, weights}}})), o);
		if (!o.ent.feats) askFeat(b, {...o, id: "bg:feat"}, {title: `${o.src.label}: feat`, ask: "Older backgrounds have no feat, so you choose any Origin feat.", wanted: f => f.category === "O"});
	},
}];
