// Builds the one file to hand over: dist/Deck of Heroes.exe
// npm run build
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {bookTextIn} from "./nobook.ts";

const root = path.resolve(import.meta.dirname, "..");
const run = (cmd: string, args: string[]) => execFileSync(cmd, args, {cwd: root, stdio: ["ignore", "ignore", "inherit"], env: {...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: "1", DOTNET_NOLOGO: "1"}});
const say = (s: string) => console.log(s);

run(process.execPath, ["tools/audit.ts"]);
say("Rules audit passed");

run(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--config", "ui/vite.config.ts", "--logLevel", "error"]);
const assets = path.join(root, "dist/ui/assets");
for (const f of fs.readdirSync(assets).filter(x => /\.(js|css|html)$/.test(x))) {
	const found = await bookTextIn(fs.readFileSync(path.join(assets, f), "utf8"));
	if (found.length) throw new Error(`${f} carries book text:\n${found.slice(0, 20).join("\n")}`);
}
say("Interface built, and it carries no book text");
// Every browser this runs in reads the smaller woff2 fonts
for (const f of fs.readdirSync(assets).filter(x => x.endsWith(".woff"))) fs.rmSync(path.join(assets, f));

const art = JSON.parse(fs.readFileSync(path.join(root, "art/art.json"), "utf8"));
const gone = Object.keys(art).filter(k => !fs.existsSync(path.join(root, "dist/ui/art", `${k.replace("/", "-").replaceAll(" ", "-")}.webp`)));
if (gone.length && !process.argv.includes("--draft")) throw new Error(`Pictures missing: ${gone.join(", ")}`);
if (gone.length) say(`DRAFT: ${gone.length} pictures missing`);

const dotnet = fs.existsSync("C:/Program Files/dotnet/dotnet.exe") ? "C:/Program Files/dotnet/dotnet.exe" : "dotnet";
execFileSync(dotnet, ["build", "app/DeckOfHeroes.csproj", "-c", "Release", "-v", "quiet", "-nologo"], {cwd: root, stdio: ["ignore", "inherit", "inherit"], env: {...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: "1", DOTNET_GENERATE_ASPNET_CERTIFICATE: "false"}});
const exe = path.join(root, "dist/Deck of Heroes.exe");
fs.copyFileSync(path.join(root, "app/bin/Release/net48/Deck of Heroes.exe"), exe);
say(`${exe}: ${(fs.statSync(exe).size / 1048576).toFixed(1)} MB`);
