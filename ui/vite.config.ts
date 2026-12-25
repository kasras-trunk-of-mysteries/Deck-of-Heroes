import fs from "node:fs";
import path from "node:path";
import {CHAPTERS, makeChapters} from "../tools/chapters.ts";
import {svelte} from "@sveltejs/vite-plugin-svelte";
import {defineConfig, type Plugin} from "vite";

const here = import.meta.dirname;
const rules = process.env.DOH_RULES || path.resolve(here, "../rules-dev");

/** While developing, the rules data comes from rules-dev. In the exe it comes from inside the exe. */
let chapters: string | undefined;
const serveRules = (): Plugin => {
	const use = (server: {middlewares: {use: (path: string, f: (req: any, res: any) => void) => void}}) => {
		server.middlewares.use("/rules", (req, res) => {
			const f = path.join(rules, decodeURIComponent(String(req.url).split("?")[0]));
			if (path.basename(f) === CHAPTERS) { res.setHeader("content-type", "application/json"); res.end(chapters ??= makeChapters(path.dirname(f))); return; }
			if (!f.startsWith(rules) || !fs.existsSync(f)) { res.statusCode = 404; res.end(); return; }
			res.setHeader("content-type", "application/json");
			fs.createReadStream(f).pipe(res);
		});
	};
	return {name: "serve-rules", configureServer: use, configurePreviewServer: use};
};

export default defineConfig({
	root: here,
	base: "./",
	plugins: [svelte(), serveRules()],
	build: {outDir: "../dist/ui", emptyOutDir: true, target: "es2022", assetsInlineLimit: 0, chunkSizeWarningLimit: 1500},
	server: {port: 5317, strictPort: true},
	preview: {port: 5318, strictPort: true},
});
