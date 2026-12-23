// Lays a folder of screenshots out on one picture, for a quick look at everything.
// node tools/contact.mjs <folder> <picture.png> [columns] [from] [to]     from and to count the pictures, in order
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
const [dir, out, cols = "2", from = "0", to = "99"] = process.argv.slice(2);
const files = fs.readdirSync(dir).filter(f => /\d+[- ].*\.png$/.test(f)).sort((a, b) => a.localeCompare(b, undefined, {numeric: true})).slice(Number(from), Number(to) + 1);
const html = path.join(path.resolve(dir), `contact-${process.pid}.html`);
fs.writeFileSync(html, `<meta charset=utf8><body style="margin:0;background:#333;color:#fff;font:15px sans-serif;display:grid;grid-template-columns:repeat(${cols},1fr);gap:6px;padding:6px">${files.map(f => `<div>${f}<img src="${f}" style="width:100%;display:block"></div>`).join("")}`);
const browser = await chromium.launch({channel: "msedge"});
const p = await browser.newPage({viewport: {width: 1960, height: 800}});
await p.goto(`file:///${html.replaceAll("\\", "/")}`);
await p.screenshot({path: out, fullPage: true});
await browser.close();
fs.rmSync(html);
