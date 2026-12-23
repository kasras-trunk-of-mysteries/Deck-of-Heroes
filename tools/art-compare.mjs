// Lays originals beside their cards, to choose crops. node tools/art-compare.mjs <out.png> <name part ...>
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {chromium} from "@playwright/test";
const root = path.resolve(import.meta.dirname, "..");
const [to, ...parts] = process.argv.slice(2);
const keys = Object.keys(JSON.parse(fs.readFileSync(path.join(root, "art/art.json"), "utf8"))).filter(k => parts.some(p => k.includes(p)));
const file = k => k.replace("/", "-").replaceAll(" ", "-");
const url = p => pathToFileURL(path.join(root, p)).href;
const html = `<body style="margin:0;background:#222;color:#eee;font:15px sans-serif;display:grid;grid-template-columns:repeat(5,1fr);gap:10px;padding:10px">${keys.map(k => `<div>${k}<div style="display:flex;gap:4px;height:240px"><img src="${url(`build/art-src/${file(k)}.img`)}" style="height:100%"><img src="${url(`ui/public/art/${file(k)}.webp`)}" style="height:100%"></div></div>`).join("")}`;
const tmp = path.join(root, "build/art-compare.html");
fs.writeFileSync(tmp, html);
const b = await chromium.launch({channel: "msedge"});
const p = await b.newPage({viewport: {width: 1900, height: 900}});
await p.goto(pathToFileURL(tmp).href, {waitUntil: "load"});
await p.screenshot({path: to, fullPage: true});
await b.close();
