import {svelte} from "@sveltejs/vite-plugin-svelte";
import {defineConfig} from "vitest/config";

export default defineConfig({
	plugins: [svelte({configFile: false})],
	// Sweeps build thousands of heroes, so one test may take longer than the usual five seconds
	test: {include: ["tests/**/*.test.ts"], setupFiles: ["tests/setup.ts"], testTimeout: 60000, hookTimeout: 60000},
});
