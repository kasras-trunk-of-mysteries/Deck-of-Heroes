// Runs the real exe the way a player would: from an empty folder, with nothing on the path but Windows and no internet.
// node tests/exe/run.mjs [case ...]
import {PDFDocument} from "pdf-lib";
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
		fs.writeFileSync(path.join(this.cache, "window.txt"), `${n * 60} ${n * 30} 1300 800 normal`);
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
		this.port = port;
		return this.reach();
	}
	async reach () {
		this.page = null;
		for (let i = 0; ; i++) {
			try { this.browser = await chromium.connectOverCDP(`http://127.0.0.1:${this.port}`); break; } catch (e) { if (i > 60) throw e; await wait(200); }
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
		// Without /F this only asks the window to close. On the desktop nobody sees (quiet.ps1) the first asking may not reach it. On a real one it has to
		let out = false; void this.gone.then(() => { out = true; });
		for (let i = 0; i < (process.env.DOH_QUIET ? 5 : 1) && !out; i++) { try { execFileSync("taskkill", ["/PID", String(this.proc.pid)], {stdio: "ignore"}); } catch { /* gone meanwhile */ } await Promise.race([this.gone, wait(process.env.DOH_QUIET ? 2000 : 8000)]); }
		if (!out) throw new Error("The window did not close");
		this.page = null;
	}
	async clean () { try { this.proc?.kill(); await wait(400); fs.rmSync(this.base, {recursive: true, force: true, maxRetries: 8, retryDelay: 250}); } catch (e) { console.log(`(left behind: ${this.base}: ${e.message})`); } }
	heroes () { return fs.readdirSync(path.join(this.data, "characters")).filter(f => f.endsWith(".json")); }
}

/** What a person would see on paper: white to the edges, and dark ink. */
function printed (file) {
	const pages = execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(root, "tests/exe/pdf.ps1"), "-pdf", file], {encoding: "utf8"}).trim().split(/\s*\n/).map(l => l.split(" "));
	assert.ok(pages.length > 1);
	for (const [edge, dark] of pages) { assert.equal(edge, "ffffffff", "the paper's edge is white"); assert.ok(Number(dark) < 25, `the ink is dark (${dark} of 100)`); }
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
	async "Windows ends the browser" (w) {
		// It may when memory runs out, for example beside a big game. The window must not stay empty, and must still close
		const kept = path.join(w.data, "characters"); fs.mkdirSync(kept, {recursive: true});
		fs.writeFileSync(path.join(kept, "Mira.json"), JSON.stringify({v: 1, id: "mira", created: "2026-12-25T23:01:01.587Z", updated: "2026-12-25T23:02:53.549Z", edition: "2014", name: "Mira", levels: [{cls: "wizard|phb"}], abilities: {method: "array", scores: {int: 15, con: 14, dex: 13, wis: 12, cha: 10, str: 8}, auto: true}, picks: {}}));
		await w.start(); await w.see("Mira");
		const end = kind => execFileSync("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -like '*${path.basename(w.base)}*' -and $_.CommandLine ${kind === "page" ? "-match" : "-notmatch"} '--type=${kind === "page" ? "renderer" : ""}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $_.ProcessId }`], {encoding: "utf8"}).trim().split(/\s+/).filter(Boolean).length;
		for (const kind of ["page", "browser"]) {
			assert.ok(end(kind) > 0, `there was a ${kind} to end`);
			await w.browser.close().catch(() => {}); await wait(2500);
			const p = await w.reach(); await w.see("Mira");
			await p.locator(".wrap .hero", {hasText: "Mira"}).click(); await p.locator(".build").waitFor(); await w.shot(`again-${kind}`);
		}
		assert.match(fs.readFileSync(path.join(w.cache, "trouble.txt"), "utf8"), /RenderProcessExited[\s\S]*BrowserProcessExited/);
		await w.close();
	},
	async "a hero that can't be drawn" (w) {
		// Such a hero once kept all others from being opened until it was removed. Orla is one it happened to: Booming Blade below level 5
		const kept = path.join(w.data, "characters"); fs.mkdirSync(kept, {recursive: true});
		const orla = {"v":1,"id":"wizard-with-a-blade","created":"2026-12-25T23:01:01.587Z","updated":"2026-12-25T23:02:53.549Z","edition":"2014","name":"Orla","levels":[{"cls":"wizard|phb"},{"cls":"wizard|phb"},{"cls":"wizard|phb"}],"abilities":{"method":"array","scores":{"int":15,"con":14,"dex":13,"wis":12,"cha":10,"str":8},"auto":true},"picks":{"world":["faerun"],"bg:language":["Chondathan","Dambrathan"],"wizard|phb:skill":["history","investigation"],"wizard|phb:variants":["cantrip formulas|wizard|phb|3|tce"],"wizard|phb:subclass":["chronurgy|wizard|phb|egw"],"wizard|phb:cantrips":["control flames|xge","druidcraft|phb","booming blade|tce"],"wizard|phb:book":["chromatic orb|phb","burning hands|phb","alarm|phb","false life|phb","warding wind|xge","suggestion|phb","magnify gravity|egw","distort value|ai","charm person|phb","tasha's hideous laughter|phb"],"wizard|phb:spells":["burning hands|phb","distort value|ai","magnify gravity|egw","suggestion|phb","warding wind|xge","false life|phb"],"wizard|phb:gear:way":["gold"]},"gear":[],"details":{"alignment":"Neutral"},"sealed":["level","world","wizard|phb:variants","shop","hero"],"species":"gnome (deep/svirfneblin)|scag","background":"simic scientist|ggr"};
		fs.writeFileSync(path.join(kept, "Orla.json"), JSON.stringify(orla));
		fs.writeFileSync(path.join(kept, "Broken.json"), JSON.stringify({...orla, id: "broken", name: "Broken", levels: [null]}));
		fs.writeFileSync(path.join(kept, "Hollow.json"), JSON.stringify({id: "hollow", name: "Hollow"}));
		const p = await w.start(), open = n => p.locator(".wrap .hero", {hasText: n}).click(), back = async () => { await p.getByRole("button", {name: "Back to the table"}).first().click(); await p.locator(".new").waitFor(); };
		await w.see("New hero");
		await open("Broken"); await w.see("The cards got stuck"); await w.shot("stuck"); await back();
		// A file that lacks nearly everything is filled in like a new hero
		await open("Hollow"); await p.locator(".build").waitFor(); assert.equal(await p.getByText("The cards got stuck").count(), 0); await p.locator(".build .top button").first().click(); await p.locator(".new").waitFor();
		await open("Orla"); await p.locator(".screen .book").waitFor();
		await p.locator("nav button", {hasText: "My turn"}).click(); await w.see("Booming Blade"); await w.shot("wizard");
		await p.getByRole("button", {name: "Start playing"}).click(); await w.see("Take a rest");
		assert.equal(await p.getByText("The cards got stuck").count(), 0);
		assert.match(fs.readFileSync(path.join(w.cache, "trouble.txt"), "utf8"), /null|undefined/, "what went wrong stands in the log");
	},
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
		// The official character sheet, with its boxes still open to be written in, and the full texts behind it
		const sheets = path.join(w.data, "sheets");
		await q.getByRole("button", {name: "Save as PDF"}).click();
		await w.see("Saved as Mirelle the Quick.pdf", 60000);
		const pdf = fs.readFileSync(path.join(sheets, "Mirelle the Quick.pdf"));
		fs.writeFileSync(path.join(shots, "sheet.pdf"), pdf);
		printed(path.join(shots, "sheet.pdf"));
		const doc = await PDFDocument.load(pdf);
		assert.ok(doc.getPageCount() > 3, "the full texts stand behind it");
		assert.equal(doc.getForm().getTextField(doc.getForm().getFields().some(f => f.getName() === "Text1") ? "Text1" : "CharacterName").getText(), "Mirelle: \"the Quick\"?");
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
	async "the Omniscient Grimoire, with every book and adventure" (w) {
		const p = await w.start();
		await w.see("New hero");
		await p.getByRole("button", {name: "Omniscient Grimoire"}).click();
		await p.locator(".group").first().waitFor({timeout: 40000});
		const from = Date.now();
		await p.waitForFunction(() => !document.querySelector(".reading"), null, {timeout: 60000});
		console.log(`     all books open ${((Date.now() - from) / 1000).toFixed(1)} s after the first list`);
		await w.see("69 books and 104 adventures");
		const look = async words => { await p.getByLabel("Search everything").fill(words); await wait(600); };
		await look("firebal");
		assert.match(await p.locator(".row").first().innerText(), /^Fireball/);
		await look("lord soth");
		await p.getByRole("button", {name: "Show them"}).click();
		await p.locator(".row", {hasText: /Shadow of the Dragon Queen, Chapter/}).first().click();
		await p.locator(".right .way", {hasText: "Dragonlance: Shadow of the Dragon Queen"}).waitFor();
		await w.shot("grimoire");
		assert.deepEqual(w.trouble, []);
		assert.deepEqual(fs.readdirSync(w.data), ["characters"], "reading leaves nothing behind in the folder");
		await w.close();
	},
	async "the dice, without internet" (w) {
		const p = await w.start();
		await w.see("New hero");
		const from = Date.now();
		await p.getByRole("button", {name: "Roll dice"}).click();
		await p.locator(".dicebox .here").waitFor({timeout: 30000});
		const kind = await p.locator(".dicebox .tray").getAttribute("data-kind");
		console.log(`     the dice are ${kind}, ${((Date.now() - from) / 1000).toFixed(1)} s after the click`);
		await p.getByRole("radio", {name: "Dragonfire"}).click();
		for (const d of ["d6", "d6", "d100"]) await p.getByRole("button", {name: `Take a ${d}`}).click();
		await p.getByRole("radio", {name: "Advantage", exact: true}).click();
		await p.getByRole("button", {name: "Roll", exact: true}).click();
		await p.locator(".told strong").waitFor({timeout: 20000});
		const [sum, why] = await p.evaluate(() => [Number(document.querySelector(".dicebox .told strong").innerText), document.querySelector(".dicebox .told span").innerText]);
		const n = why.replace(/A natural \S+/, "").split("·").flatMap(s => s.replace(/\(not \d+\)/, "").split(":")[1].split(",").map(Number));
		assert.equal(n.length, 4); assert.equal(n.reduce((a, b) => a + b, 0), sum, why);
		await wait(2500);
		await w.shot("dice");
		await p.getByRole("button", {name: "Put the dice away"}).click();
		assert.deepEqual(w.trouble, []);
		await w.close();
		const again = await w.start();
		await w.see("New hero");
		await again.getByRole("button", {name: "Roll dice"}).click();
		await again.locator(".dicebox .name", {hasText: "Dragonfire"}).waitFor();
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
	async "a damaged hero comes back from its latest copy" (w) {
		const kept = path.join(w.data, "characters/earlier/tamsin"), whole = fs.readFileSync(path.join(root, "tests/heroes/tamsin.json"), "utf8");
		fs.mkdirSync(kept, {recursive: true});
		fs.writeFileSync(path.join(kept, "2026-01-01 10.00.00.json"), whole.replace("Tamsin Underbough", "An older name"));
		fs.writeFileSync(path.join(kept, "2026-01-02 10.00.00.json"), whole);
		// Half a file, as a power cut leaves it
		fs.writeFileSync(path.join(w.data, "characters/Tamsin Underbough.json"), whole.slice(0, whole.length / 2));
		await w.start();
		await w.see("The file of Tamsin Underbough was damaged, so the latest copy took its place.");
		await w.shot("mended");
		assert.equal(fs.readFileSync(path.join(w.data, "characters/Tamsin Underbough.json"), "utf8"), whole);
		assert.equal(fs.readFileSync(path.join(w.data, "characters/removed/Tamsin Underbough, damaged.json"), "utf8"), whole.slice(0, whole.length / 2), "the damaged file isn't thrown away");
		assert.deepEqual(w.trouble, []);
		await w.close();
	},
	async "a theme, kept from one start to the next, and a different one every time" (w) {
		const file = path.join(w.cache, "settings.json"), saved = () => JSON.parse(fs.readFileSync(file, "utf8")), here = async () => (await p.waitForFunction(() => document.documentElement.dataset.place)).jsonValue();
		let p = await w.start();
		await w.see("New hero");
		assert.equal(await here(), "tavern", "the first time it is the tavern");
		await p.getByRole("button", {name: "Themes", exact: true}).click();
		await p.getByRole("button", {name: /Frozen North/}).click(); await wait(500);
		assert.equal(await here(), "frost");
		await p.getByRole("button", {name: "Play here"}).click(); await w.shot("frost");
		assert.equal(await p.evaluate(() => document.fonts.check('700 20px "Title of Frost"')), true, "its letters are in the exe");
		await w.close();
		assert.equal(saved().place, "frost");
		assert.match(saved().window.night, /^#[0-9a-f]{6}$/, "the window's colours are kept for the next start");
		p = await w.start();
		assert.equal(await here(), "frost", "it opens where it was left, from the first picture on");
		await w.see("New hero");
		// A different one every time: three starts, never the same twice in a row
		await p.getByRole("button", {name: "Themes", exact: true}).click();
		await p.locator(".all input[type=checkbox]").check(); await p.getByRole("button", {name: "Play here"}).click(); await wait(300);
		let last = await here();
		for (let i = 0; i < 2; i++) { await w.close(); p = await w.start(); await w.see("New hero"); assert.notEqual(await here(), last, "somewhere else"); last = await here(); }
		assert.deepEqual(w.trouble, []);
		await w.close();
		// Settings nobody can read only cost the theme
		fs.writeFileSync(file, '{"place": "nowhere", "window": {"night": "purple-ish", "bar": 7');
		p = await w.start(); await w.see("New hero"); assert.deepEqual(w.trouble, []); await w.close();
		fs.writeFileSync(file, '{"place": "nowhere", "wander": false, "window": {"night": "purple-ish", "bar": 7}}');
		p = await w.start(); await w.see("New hero"); assert.equal(await here(), "tavern"); assert.deepEqual(w.trouble, []);
		await w.close();
	},
	async "a game, an earlier version and the sheet as a PDF" (w) {
		const file = path.join(w.data, "characters/Brannoch.json"), read = f => JSON.parse(fs.readFileSync(f, "utf8"));
		fs.mkdirSync(path.dirname(file), {recursive: true});
		fs.copyFileSync(path.join(root, "tests/heroes/brannoch.json"), file);
		const before = read(file);
		// In the darkest place, where even the paper is black: what is printed has to stay white all the same
		fs.writeFileSync(path.join(w.cache, "settings.json"), '{"place": "castle"}');
		let p = await w.start();
		await w.see("New hero");
		assert.equal(await p.evaluate(() => document.documentElement.dataset.place), "castle");
		const open = async () => { await p.locator(".wrap .hero").first().click(); await p.locator(".screen .book").waitFor(); };
		const hp = async () => Number(await p.locator(".now b").textContent());
		// Playing, and the window closed in the middle of a fight
		await open();
		await p.getByRole("button", {name: "Start playing"}).click();
		await p.locator(".now b").waitFor();
		const full = await hp();
		await p.getByLabel("How many Hit Points").fill("5");
		await p.getByRole("button", {name: "Damage", exact: true}).click();
		assert.equal(await hp(), full - 5);
		await w.close();
		assert.equal(read(path.join(w.data, "characters/play/brannoch.json")).id, "brannoch", "the game has a file of its own");
		const {updated: _a, ...is} = read(file), {updated: _b, ...was} = before;
		assert.deepEqual(is, was, "playing doesn't touch the hero");
		p = await w.start();
		await w.see("Brannoch");
		await open();
		await p.getByRole("button", {name: "Start playing"}).click();
		await p.locator(".now b").waitFor();
		assert.equal(await hp(), full - 5, "the next day the hero is as hurt as before");
		await w.shot("play");
		await p.getByRole("button", {name: "Back to the sheet"}).click();
		// The sheet as a PDF, twice, and once more while the first is open in another program
		const sheets = path.join(w.data, "sheets"), save = async name => { await p.getByRole("button", {name: "Save as PDF"}).click(); await w.see(`Saved as ${name}`); await wait(300); };
		await p.getByRole("button", {name: "Save as PDF"}).waitFor();
		await save("Brannoch.pdf"); await w.shot("pdf-saved");
		const pdf = fs.readFileSync(path.join(sheets, "Brannoch.pdf"));
		assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
		fs.writeFileSync(path.join(shots, "saved.pdf"), pdf);
		printed(path.join(shots, "saved.pdf"));
		await wait(4600);
		await save("Brannoch.pdf");
		assert.deepEqual(fs.readdirSync(sheets), ["Brannoch.pdf"], "a new one takes the place of the old one");
		const reader = spawn("powershell", ["-NoProfile", "-Command", "$f = [IO.File]::Open($env:DOH_F, 'Open', 'Read', 'Read'); 'open'; Start-Sleep 20"], {env: {...process.env, DOH_F: path.join(sheets, "Brannoch.pdf")}});
		await new Promise(r => reader.stdout.once("data", r));
		try { await wait(4600); await save("Brannoch (2).pdf"); } finally { reader.kill(); }
		// A change, then back to the version before it
		await p.locator("nav button", {hasText: "Story"}).click();
		await p.locator("textarea").first().fill("Sold the family axe."); await p.locator("textarea").first().blur();
		await p.getByText("Back to the table").click(); await wait(500);
		assert.match(fs.readFileSync(file, "utf8"), /Sold the family axe/);
		const copies = () => fs.readdirSync(path.join(w.data, "characters/earlier/brannoch")).sort();
		for (const f of copies()) assert.match(f, /^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.json$/);
		await p.locator(".wrap").first().hover(); await p.locator(".wrap .more").first().click(); await p.getByText("Go back to an earlier version").click();
		await p.getByRole("button", {name: "Go back to this"}).first().waitFor(); await w.shot("earlier");
		await p.getByRole("button", {name: "Go back to this"}).last().click(); await w.see("Brannoch is as before."); await wait(300);
		assert.doesNotMatch(fs.readFileSync(file, "utf8"), /Sold the family axe/, "the older version lies on the table again");
		assert.ok(copies().some(f => /Sold the family axe/.test(fs.readFileSync(path.join(w.data, "characters/earlier/brannoch", f), "utf8"))), "and the newer one is kept");
		assert.deepEqual(w.heroes(), ["Brannoch.json"], "copies are not heroes of their own");
		assert.deepEqual(w.trouble, []);
		await w.close();
	},
};
const wanted = process.argv.slice(2);
const list = Object.entries(cases).filter(([n]) => !wanted.length || wanted.some(x => n.includes(x)));
// Six windows at once. Eleven kept each other waiting until a click took longer than any person would wait
const places = Array.from({length: 6}, (_, i) => wait(i * 700));
const results = await Promise.all(list.map(async ([name, f], i) => {
	let free; const before = places[i % 6]; places[i % 6] = new Promise(r => { free = r; });
	await before;
	const w = new Player(String(i));
	const t = Date.now();
	try { await f(w); return `ok    ${name} (${((Date.now() - t) / 1000).toFixed(0)} s)`; } catch (e) {
		await w.shot(`failed-${i}`).catch(() => {});
		const log = path.join(w.cache, "trouble.txt");
		process.exitCode = 1;
		return `FAIL  ${name}\n      ${String(e.message).split("\n").slice(0, 8).join("\n      ")}${w.trouble?.length ? `\n      on the page: ${w.trouble.join("; ")}` : ""}${fs.existsSync(log) ? `\n${fs.readFileSync(log, "utf8").slice(0, 1500)}` : ""}`;
	} finally { await w.clean(); free(); }
}));
console.log(results.join("\n"));
process.exit();
