// Runs the real exe the way a player would, from an empty folder, and through everything that can go wrong on the first day.
// node tests/exe/run.mjs [case ...]     DOH_ZIP must point at the 5etools release zip
import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import {chromium} from "@playwright/test";

const root = path.resolve(import.meta.dirname, "../..");
const EXE = path.join(root, "dist/Deck of Heroes.exe");
const ZIP = process.env.DOH_ZIP;
const shots = path.join(root, "build/exe");
fs.mkdirSync(shots, {recursive: true});
const wait = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const {port} = s.address(); s.close(() => r(port)); }); });

/** A stand-in for the download page that can misbehave on request. */
async function shop (trick = {}) {
	const size = fs.statSync(ZIP).size;
	const seen = [];
	const s = http.createServer((q, a) => {
		const from = Number(/bytes=(\d+)-/.exec(q.headers.range ?? "")?.[1] ?? 0);
		seen.push({from, agent: q.headers["user-agent"]});
		const turn = seen.length;
		a.writeHead(from ? 206 : 200, {"content-length": size - from, ...(from ? {"content-range": `bytes ${from}-${size - 1}/${size}`} : {})});
		let sent = 0;
		const file = fs.createReadStream(ZIP, {start: from, highWaterMark: 1 << 18});
		file.on("data", d => {
			if (trick.spoil === turn && !sent) { d = Buffer.from(d); d[1000] ^= 255; }
			sent += d.length;
			if (!a.write(d)) { file.pause(); a.once("drain", () => file.resume()); }
			if (trick.cut?.[turn - 1] && sent > trick.cut[turn - 1]) { file.destroy(); q.socket.destroy(); }
		});
		file.on("end", () => a.end());
		a.on("close", () => file.destroy());
	});
	await new Promise(r => s.listen(trick.port ?? 0, "127.0.0.1", r));
	return {url: `http://127.0.0.1:${s.address().port}/rules.zip`, seen, close: () => { s.closeAllConnections(); s.close(); }};
}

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
	async start (source) {
		const port = await freePort();
		this.proc = spawn(path.join(this.dir, "Deck of Heroes.exe"), [], {cwd: os.tmpdir(), env: {
			// Nothing but Windows itself on the path: no Node, no Git, no .NET SDK
			SystemRoot: process.env.SystemRoot, windir: process.env.windir, PATH: `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}`, TEMP: process.env.TEMP, TMP: process.env.TMP,
			USERPROFILE: process.env.USERPROFILE, LOCALAPPDATA: process.env.LOCALAPPDATA, APPDATA: process.env.APPDATA, ProgramData: process.env.ProgramData, "ProgramFiles(x86)": process.env["ProgramFiles(x86)"], ProgramFiles: process.env.ProgramFiles,
			...(source && {DOH_SOURCE: source}), DOH_CACHE: this.cache, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --disable-features=CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows`,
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

const NOWHERE = "http://127.0.0.1:9/rules.zip";
const cases = {
	async "first day, with the connection cut twice" (w) {
		const s = await shop({cut: [9e6, 14e6]});
		const p = await w.start(s.url);
		await w.see("Fetching the rulebooks");
		await w.shot("download");
		await w.see("New hero");
		s.close();
		assert.deepEqual(s.seen.map(x => x.from > 0), [false, true, true], "it carries on instead of starting over");
		assert.ok(s.seen[2].from > s.seen[1].from);
		assert.equal(s.seen[0].agent, "rules-download/1.0");
		assert.deepEqual(fs.readdirSync(w.dir).sort(), ["Deck of Heroes Data", "Deck of Heroes.exe"], "only the data folder appears beside the exe");
		assert.deepEqual(fs.readdirSync(w.data).sort(), ["characters", "rules"]);
		assert.deepEqual(fs.readdirSync(path.join(w.data, "rules")).sort(), ["data", "version.txt"], "no leftovers from the download");
		assert.ok(!fs.existsSync(path.join(w.data, "rules/data/adventure")));
		assert.ok(fs.existsSync(path.join(w.data, "rules/data/book/book-xphb.json")));
		await w.shot("table");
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
		// The next day, without any internet
		const q = await w.start(NOWHERE);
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
	async "a damaged download is thrown away and fetched again" (w) {
		const s = await shop({spoil: 1});
		await w.start(s.url);
		await w.see("New hero", 60000);
		s.close();
		assert.deepEqual(s.seen.map(x => x.from), [0, 0]);
	},
	async "no internet, then internet" (w) {
		const port = await freePort();
		const p = await w.start(`http://127.0.0.1:${port}/rules.zip`);
		await w.see("The download stopped", 60000);
		await w.see("no internet connection");
		await w.shot("no-internet");
		const s = await shop({port});
		await p.getByText("Carry on").click();
		await w.see("New hero", 60000);
		s.close();
	},
	async "a folder that can't be written to" (w) {
		const who = `${process.env.USERDOMAIN}\\${process.env.USERNAME}`;
		execFileSync("icacls", [w.dir, "/deny", `${who}:(OI)(CI)(WD,AD)`], {stdio: "ignore"});
		try {
			await w.start(NOWHERE);
			await w.see("This folder can't be written to");
			await w.shot("read-only");
			assert.deepEqual(fs.readdirSync(w.dir), ["Deck of Heroes.exe"]);
		} finally { execFileSync("icacls", [w.dir, "/remove:d", who], {stdio: "ignore"}); }
	},
	async "the rules zip lying beside the exe is used without internet" (w) {
		fs.copyFileSync(ZIP, path.join(w.dir, "5etools-v2.42.0.zip"));
		const p = await w.start(NOWHERE);
		await w.see("New hero", 60000);
		// Damaged rules are noticed, explained, and can be fetched again
		await w.close();
		fs.writeFileSync(path.join(w.data, "rules/data/feats.json"), "{");
		const q = await w.start(NOWHERE);
		await w.see("The deck couldn't be opened");
		await w.shot("damaged");
		await q.getByText("Fetch the rulebooks again").click();
		await w.see("New hero", 60000);
		void p;
	},
};

// Fetches 48 MB from the real release page, so it only runs when asked for by name
cases["real: straight from the release page"] = async w => {
	const p = await w.start(undefined);
	await w.see("New hero", 170000);
	await build(p, "Tarn");
	assert.deepEqual(w.trouble, []);
};
const wanted = process.argv.slice(2);
const list = Object.entries(cases).filter(([n]) => (wanted.length ? wanted.some(x => n.includes(x)) : !n.startsWith("real")));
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
