// Takes a screenshot with the Edge that is already part of Windows.
// node tools/shot.mjs <page or file> <picture.png> [width] [height]
import path from "node:path";
import {chromium} from "@playwright/test";
const [page, out, w = "1600", h = "1000"] = process.argv.slice(2);
const browser = await chromium.launch({channel: "msedge"});
const p = await browser.newPage({viewport: {width: Number(w), height: Number(h)}});
await p.goto(/^https?:/.test(page) ? page : `file:///${path.resolve(page).replaceAll("\\", "/")}`, {waitUntil: "load"});
await p.waitForTimeout(300);
await p.screenshot({path: out});
await browser.close();
