// Measures how clean the ray traced dice are while they roll: the picture of a moment in mid-throw against one of the same moment that was given
// 360 rounds of rays. For dice, cloth and rim it says how far they are off, how grainy they are, how many lone sparks there are, and how bright.
// Every run rolls the same throw. Needs the interface running and a graphics card.
//   node tools/grain.mjs <folder> <themes> <step of STEPS in tracer.ts> <pictures of the throw, 60 a second>
import {mkdirSync, writeFileSync} from "node:fs";
import {chromium} from "playwright";

const [out = "build/walks/grain", themes = "dragon,frost,night,ember", step = "7", stops = "90"] = process.argv.slice(2);
mkdirSync(out, {recursive: true});
const b = await chromium.launch({channel: "msedge", args: ["--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu"]});
const p = await b.newPage({viewport: {width: 1920, height: 990}});
p.on("pageerror", e => console.log("ERR", e.message));
await p.goto(process.env.DOH_URL ?? "http://localhost:5317/"); await p.getByRole("button", {name: "Roll dice"}).waitFor();
for (const id of themes.split(",")) {
	const r = await p.evaluate(async ([W, H, id, step, stops]) => {
		const {Tracer, WHOLE} = await import("/src/dice/tracer.ts"), T = await import("/src/dice/throw.ts"), {themeOf} = await import("/src/dice/themes.ts");
		await T.ready();
		const c = document.createElement("canvas"); c.width = W; c.height = H; document.body.append(c);
		const eye = new Tracer(c), tick = () => new Promise(requestAnimationFrame); await eye.ready(); await eye.wear(themeOf(id));
		// Always the same amount of work, whatever this card can do
		const each = [6e-6, 6e-6]; eye.pace = () => {}; eye.step = step; eye.each = each; eye.measure = () => { while (eye.asked.length) eye.gl.deleteQuery(eye.asked.shift().q); };
		// And always the same throw: for this one moment chance isn't chance
		const dice = ["d6", "d6", "d6", "d8", "d20", "d20", "d12"], n = dice.length * 7, tray = T.trayFor(dice.length, W / H), real = crypto.getRandomValues.bind(crypto); let x = 12345;
		crypto.getRandomValues = a => { for (let i = 0; i < a.length; i++) { x = Math.imul(x, 1103515245) + 12345 >>> 0; a[i] = x ^ x >>> 13; } return a; };
		const t = T.throwDice(dice, tray); crypto.getRandomValues = real;
		const at = f => { const i = Math.floor(Math.min(t.frames - 1, f)); return t.track.slice(i * n, i * n + n); };
		const flat = document.createElement("canvas"); flat.width = W; flat.height = H; const g = flat.getContext("2d", {willReadFrequently: true}), pics = {}, say = [];
		const grab = name => { g.drawImage(c, 0, 0); pics[name] = flat.toDataURL("image/png"); return g.getImageData(0, 0, W, H).data; };
		/** What each point shows, by the numbers of the guide: dice are 64 and more, the cloth is 8, the rim 24. */
		const guide = () => {
			const gl = eye.gl, {seen} = eye.last.work, v = new Float32Array(seen.w * seen.h * 4);
			gl.bindFramebuffer(gl.FRAMEBUFFER, seen.frame); gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(0, 0, seen.w, seen.h, gl.RGBA, gl.FLOAT, v); gl.readBuffer(gl.COLOR_ATTACHMENT0);
			return (x, y) => v[(Math.floor((H - 1 - y + .5) / H * seen.h) * seen.w + Math.floor((x + .5) / W * seen.w)) * 4 + 3];
		};
		const compare = (a, ref) => {
			const what = guide(), all = {dice: [0, 0, 0, 0, 0, 0], cloth: [0, 0, 0, 0, 0, 0], rim: [0, 0, 0, 0, 0, 0]};
			for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
				const w = what(x, y), s = w >= 64 ? all.dice : w === 8 ? all.cloth : w === 24 ? all.rim : null, i = (y * W + x) * 4; if (!s) continue;
				let far = 0, rough = 0;
				for (const j of [i, i + 1, i + 2]) { const off = k => a[k] - ref[k], u = off(j); far += u * u; rough += Math.abs(u - (off(j - 4) + off(j + 4) + off(j - W * 4) + off(j + W * 4)) / 4); s[4] += a[j]; s[5] += ref[j]; }
				s[0]++; s[1] += far / 3; s[2] += rough / 3; if (rough > 72) s[3]++;
			}
			return Object.entries(all).map(([k, s]) => `${k} off ${Math.sqrt(s[1] / s[0]).toFixed(1)}, grain ${(s[2] / s[0]).toFixed(2)}, sparks ${s[3]}, bright ${(s[4] / s[5] * 100).toFixed(0)}%`).join(" | ");
		};
		let f = 0;
		for (const stop of stops) {
			for (; f <= stop; f += 1.45) { eye.draw({dice, at: at(f)}, tray, WHOLE, false); await tick(); }
			f -= 1.45; eye.draw({dice, at: at(f)}, tray, WHOLE, false); const moving = grab(`${stop}-moving`);
			for (let i = 1; i <= 360; i++) { eye.draw({dice, at: at(f)}, tray, WHOLE, true); if (i % 6 === 0) await tick(); }
			say.push(`${id} ${stop}: ${compare(moving, grab(`${stop}-clean`))}`); f += 1.45;
		}
		c.remove(); eye.end(); return {pics, say};
	}, [1828, 571, id, Number(step), stops.split(",").map(Number)]);
	for (const [k, v] of Object.entries(r.pics)) writeFileSync(`${out}/${id}-${k}.png`, Buffer.from(v.split(",")[1], "base64"));
	console.log(r.say.join("\n"));
}
await b.close();
