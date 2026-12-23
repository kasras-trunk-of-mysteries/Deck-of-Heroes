// Draws the program's icon: a twenty-sided die pressed into red sealing wax. node tools/icon.mjs
import fs from "node:fs";
import path from "node:path";
import {chromium} from "@playwright/test";
const out = path.resolve(import.meta.dirname, "../app/icon.ico");
const svg = small => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
<defs><radialGradient id="w" cx=".36" cy=".28" r=".85"><stop offset="0" stop-color="#cf4a3c"/><stop offset=".5" stop-color="#96221b"/><stop offset="1" stop-color="#4b0d0a"/></radialGradient>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8e2a4"/><stop offset="1" stop-color="#b78a3c"/></linearGradient></defs>
<path fill="url(#w)" d="M50 2c10-2 15 4 23 7s17 6 20 15-2 13 2 22 5 16-2 23-7 14-14 19-16 3-23 8-15 5-24 0-15-2-21-9-4-15-8-22-4-17 2-24 4-16 11-21 14-4 20-9 7-8 14-9z"/>
<g fill="none" stroke="url(#b)" stroke-width="${small ? 7 : 3.6}" stroke-linejoin="round"><path d="M50 19 77 34.500v31L50 81 23 65.500v-31z"/><path d="M50 ${small ? 34 : 31} 66 ${small ? 60 : 59}H34z"/>
${small ? "" : `<path stroke-width="2.6" d="M50 19v12M23 34.500 34 59M77 34.500 66 59M23 34.500 50 31l27 3.500M23 65.500 34 59l16 22 16-22 11 6.500"/>`}</g></svg>`;
const browser = await chromium.launch({channel: "msedge"});
const pngs = [];
for (const s of [256, 128, 64, 48, 32, 24, 16]) {
	const p = await browser.newPage({viewport: {width: s, height: s}});
	await p.setContent(`<body style="margin:0;background:transparent">${svg(s < 40)}`);
	pngs.push([s, await p.screenshot({omitBackground: true})]);
	await p.close();
}
await browser.close();
const head = Buffer.alloc(6 + 16 * pngs.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
let at = head.length;
pngs.forEach(([s, b], i) => { const o = 6 + 16 * i; head[o] = s % 256; head[o + 1] = s % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12); at += b.length; });
fs.writeFileSync(out, Buffer.concat([head, ...pngs.map(p => p[1])]));
if (process.argv[2]) fs.writeFileSync(process.argv[2], pngs[0][1]);
console.log(`${out} ${at} bytes`);
