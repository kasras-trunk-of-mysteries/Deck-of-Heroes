// Runs the real exe the way a player would: from an empty folder, with nothing on the path but Windows and no internet.
// node tests/exe/run.mjs [case ...]
import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import {chromium} from "@playwright/test";

const root = path.resolve(import.meta.dirname, "../..");
const EXE = path.join(root, "dist/Deck of Heroes.exe");
const shots = path.join(root, "build/exe");
fs.mkdirSync(shots, {recursive: true});
const wait = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const {port} = s.address(); s.close(() => r(port)); }); });

class Player {
	constructor (name) {
		this.base = fs.mkdtempSync(path.join(os.tmpdir(), `doh-${name}-`));
		this.dir = path.join(this.base, "Character Builder");
		this.cache = path.join(this.base, "cache");
		fs.mkdirSync(this.dir); fs.mkdirSync(this.cache);
		fs.copyFileSync(EXE, path.join(this.dir, "Deck of Heroes.exe"));
		this.data = path.join(this.dir, "Deck of Heroes Data");
		// Side by side, because Windows stops drawing a window that is completely covered
		const n = Number(name);
		fs.writeFileSync(path.join(this.cache, "window.txt"), `  1300 800 normal`);
	}
	async start () {
		const port = await freePort();
		this.proc = spawn(path.join(this.dir, "Deck of Heroes.exe"), [], {cwd: os.tmpdir(), env: {
			// Nothing but Windows itself on the path: no Node, no Git, no .NET SDK
			SystemRoot: process.env.SystemRoot, windir: process.env.windir, PATH: `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}`, TEMP: process.env.TEMP, TMP: process.env.TMP,
			USERPROFILE: process.env.USERPROFILE, LOCALAPPDATA: process.env.LOCALAPPDATA, APPDATA: process.env.APPDATA, ProgramData: process.env.ProgramData, "ProgramFiles(x86)": process.env["ProgramFiles(x86)"], ProgramFiles: process.env.ProgramFiles,
			DOH_CACHE: this.cache, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --proxy-server=127.0.0.1:9 --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows`,
		}});
		this.gone = new Promise(r => this.proc.once("exit", r));
		for (let i = 0; ; i++) {
			try { this.browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); break; } catch (e) { if (i > 60) throw e; await wait(200); }
		}
		for (let i = 0; i < 50 && !this.page; i++) { this.page = this.browser.contexts()[0].pages().find(p => p.url().startsWith("https://deck.example")); if (!this.page) await wait(100); }
		this.page.setDefaultTimeout(8000);
		this.trouble = [];
		this.page.on("pageerror", e => this.trouble.push(e.message));
		return this.page;
	}
	see (text, ms = 40000) { return this.page.getByText(text).first().waitFor({timeout: ms}); }
	async shot (name) { await wait(450); await this.page.screenshot({path: path.join(shots, `${name}.png`)}); }
	/** Closes the window as a person would. */
	async close () {
		execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${this.proc.pid}).CloseMainWindow() | Out-Null`]);
		await Promise.race([this.gone, wait(8000).then(() => { throw new Error("The window did not close"); })]);
		this.page = null;
	}
	async clean () { try { this.proc?.kill(); await wait(400); fs.rmSync(this.base, {recursive: true, force: true, maxRetries: 8, retryDelay: 250}); } catch (e) { console.log(`(left behind: ${this.base}: ${e.message})`); } }
	heroes () { return fs.readdirSync(path.join(this.data, "characters")).filter(f => f.endsWith(".json")); }
}

/** Clicks through a whole hero with whatever is allowed first. */
async function build (p, name) {
	await p.click(".new");
	const plate = () => p.locator(".plate").last();
	await plate().click();
	for (let i = 0; i < 60; i++) {
		await wait(280);
		const called = p.locator("input.name");
		if (await called.count()) { await called.fill(name); await called.blur(); }
		if (await p.locator(".screen .book").count()) return;
		for (let k = 0; k < 40 && await plate().isDisabled(); k++) {
			const point = p.locator('.steps button[aria-label^="Add"]:not([disabled])').first(), row = p.locator(".row[aria-pressed=false]").nth(k), box = p.locator("input.name");
			if (await box.count()) { await box.fill(name); await box.blur(); } else if (await point.count()) await point.click(); else await row.click();
			await wait(30);
		}
		const last = await p.locator("input.name").count();
		await plate().click();
		// The wax seal takes a moment to set before the sheet opens
		if (last) { await p.locator(".screen .book").waitFor(); return; }
	}
	throw new Error("The hero was never finished");
}

const cases = {
	async "first day, next day, no internet" (w) {
		const p = await w.start();
		const asked = [];
		p.context().on("request", r => { if (!r.url().startsWith("https://deck.example/")) asked.push(r.url()); });
		await w.see("New hero");
		await w.shot("table");
		assert.deepEqual(fs.readdirSync(w.dir).sort(), ["Deck of Heroes Data", "Deck of Heroes.exe"], "only the data folder appears beside the exe");
		assert.deepEqual(fs.readdirSync(w.data), ["characters"], "and it holds nothing but the heroes");
		await build(p, "Mirelle: \"the Quick\"?");
		await w.shot("sheet");
		await wait(700);
		assert.deepEqual(w.heroes(), ["Mirelle the Quick.json"]);
		// Close right after a change: the last words must still be written
		await p.locator("nav button", {hasText: "Story"}).click();
		await p.locator("textarea").fill("Owes the ferryman two silver.");
		await p.locator("textarea").blur();
		await w.close();
		assert.match(fs.readFileSync(path.join(w.data, "characters", w.heroes()[0]), "utf8"), /Owes the ferryman two silver\./);
		assert.deepEqual(w.trouble, []);
		assert.deepEqual(asked, [], "nothing is ever asked of the internet");
		// The next day
		const q = await w.start();
		await w.see("Mirelle");
		await w.shot("next-day");
		await q.locator(".wrap .hero").click();
		await q.locator("nav button", {hasText: "Story"}).click();
		assert.equal(await q.locator("textarea").inputValue(), "Owes the ferryman two silver.");
		// Printing, through the same engine the print dialog uses
		const cdp = await q.context().newCDPSession(q);
		const pdf = Buffer.from((await cdp.send("Page.printToPDF", {printBackground: true, preferCSSPageSize: true})).data, "base64");
		fs.writeFileSync(path.join(shots, "sheet.pdf"), pdf);
		assert.ok(pdf.length > 60000);
		// Copy, remove, bring back
		await q.getByText("Back to the table").click();
		await q.locator(".wrap").hover(); await q.locator(".wrap .more").click(); await q.getByText("Make a copy").click(); await wait(300);
		assert.equal(w.heroes().length, 2);
		await q.locator(".wrap").first().hover(); await q.locator(".wrap .more").first().click(); await q.getByText("Remove from the table").click(); await wait(300);
		assert.equal(w.heroes().length, 1);
		await q.getByText("Bring back").click(); await wait(300);
		assert.equal(w.heroes().length, 2);
		// A second start only brings the first window forward
		const again = spawn(path.join(w.dir, "Deck of Heroes.exe"), [], {env: {...process.env, DOH_CACHE: w.cache}});
		assert.equal(await Promise.race([new Promise(r => again.once("exit", r)), wait(6000).then(() => "still open")]), 0);
		await w.close();
	},
	async "a folder that can't be written to" (w) {
		const who = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
		execFileSync("icacls", [w.dir, "/deny", `${who}:(OI)(CI)(WD,AD)`], {stdio: "ignore"});
		try {
			await w.start();
			await w.see("This folder can't be written to");
			await w.shot("read-only");
			assert.deepEqual(fs.readdirSync(w.dir), ["Deck of Heroes.exe"]);
		} finally { execFileSync("icacls", [w.dir, "/remove:d", who], {stdio: "ignore"}); }
	},
	async "a folder from the first version, with its downloaded rules and a hero" (w) {
		fs.mkdirSync(path.join(w.data, "rules/data"), {recursive: true}); fs.mkdirSync(path.join(w.data, "characters"));
		fs.writeFileSync(path.join(w.data, "rules/version.txt"), "old");
		for (const f of fs.readdirSync(path.join(root, "tests/heroes"))) fs.copyFileSync(path.join(root, "tests/heroes", f), path.join(w.data, "characters", f));
		const before = w.heroes().length;
		const p = await w.start();
		await w.see("New hero");
		assert.equal(await p.locator(".wrap .hero").count(), before);
		await p.locator(".wrap .hero").first().click();
		await p.locator(".screen .book").waitFor();
		await w.shot("old-folder");
		assert.deepEqual(w.trouble, []);
		assert.ok(fs.existsSync(path.join(w.data, "rules/version.txt")), "it leaves what it doesn't need alone");
		await w.close();
	},
	async "a damaged hero doesn't keep the others from opening" (w) {
		fs.mkdirSync(path.join(w.data, "characters"), {recursive: true});
		fs.writeFileSync(path.join(w.data, "characters/broken.json"), "{");
		const f = fs.readdirSync(path.join(root, "tests/heroes"))[0];
		fs.copyFileSync(path.join(root, "tests/heroes", f), path.join(w.data, "characters", f));
		const p = await w.start();
		await w.see("New hero");
		assert.equal(await p.locator(".wrap .hero").count(), 1);
		assert.equal(fs.readFileSync(path.join(w.data, "characters/broken.json"), "utf8"), "{", "the damaged file is left as it is");
		await w.close();
	},
};
const wanted = process.argv.slice(2);
const list = Object.entries(cases).filter(([n]) => !wanted.length || wanted.some(x => n.includes(x)));
const results = await Promise.all(list.map(async ([name, f], i) => {
	await wait(i * 700);
	const w = new Player(String(i));
	const t = Date.now();
	try { await f(w); return `ok    ${name} (${((Date.now() - t) / 1000).toFixed(0)} s)`; } catch (e) {
		await w.shot(`failed-${i}`).catch(() => {});
		const log = path.join(w.cache, "trouble.txt");
		process.exitCode = 1;
		return `FAIL  ${name}\n      ${String(e.message).split("\n").slice(0, 8).join("\n      ")}${fs.existsSync(log) ? `\n${fs.readFileSync(log, "utf8").slice(0, 1500)}` : ""}`;
	} finally { await w.clean(); }
}));
console.log(results.join("\n"));
process.exit();
