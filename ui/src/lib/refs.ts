// Full identities for the short references the data uses.
export {classFeatureUid as classUid, subclassFeatureUid as subclassUid} from "../../../engine/loader/load.ts";
export const optionUid = (r: string): string => { const [n, s] = r.toLowerCase().split("|"); return `${n}|${s || "phb"}`; };
