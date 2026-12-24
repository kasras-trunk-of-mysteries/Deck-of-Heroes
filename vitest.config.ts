import os from "node:os";
import {svelte} from "@sveltejs/vite-plugin-svelte";
import {defineConfig} from "vitest/config";

// Each worker loads all rules (about 400 MB). Takes what is free, and leaves two gigabytes for whatever else the PC is doing
const workers = Math.max(1, Math.min(6, Math.floor((os.freemem() - 2e9) / 4e8)));

export default defineConfig({
	plugins: [svelte({configFile: false})],
	// Sweeps build thousands of heroes, so one test may take longer than the usual five seconds
	test: {pool: "threads", maxWorkers: workers, include: ["tests/**/*.test.ts"], setupFiles: ["tests/setup.ts"], testTimeout: 60000, hookTimeout: 60000},
});
