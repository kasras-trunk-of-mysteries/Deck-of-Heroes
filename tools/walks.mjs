// Every walk through the interface at once, at the sizes people really have. Needs "npm run dev".
// node tools/walks.mjs      pictures land in build/walks/<name>
import {spawn} from "node:child_process";
import path from "node:path";
const walks = {
	"laptop": ["walk.mjs", 1366, 768, 4],
	"small": ["walk.mjs", 1024, 600, 1],
	"tall": ["walk.mjs", 1080, 1300, 3],
	"laptop-side": ["walk2.mjs", 1366, 768],
	"large-side": ["walk2.mjs", 1920, 1080],
};
const run = ([name, [file, ...args]]) => new Promise(done => {
	const c = spawn(process.execPath, [path.join(import.meta.dirname, file), `build/walks/${name}`, ...args.map(String)], {stdio: ["ignore", "pipe", "pipe"]});
	let said = "";
	c.stdout.on("data", d => { said += d; }); c.stderr.on("data", d => { said += d; });
	c.on("close", code => { console.log(`${code ? "FAIL" : "ok  "} ${name}: ${said.trim().slice(0, 3000)}`); if (code) process.exitCode = 1; done(); });
});
await Promise.all(Object.entries(walks).map(run));
