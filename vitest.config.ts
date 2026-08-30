import stylex from "@stylexjs/unplugin";
import { defineConfig } from "vitest/config";
import { WxtVitest } from "wxt/testing/vitest-plugin";

export default defineConfig({
	// WxtVitest configures WXT globals and extension API mocks, but does not
	// include the app's custom Vite plugins. Compile StyleX in tests explicitly.
	plugins: [
		// Vitest only needs StyleX's transform hook. The Rollup adapter avoids
		// starting the Vite dev CSS middleware (and its long-lived HMR timer).
		stylex.rollup({
			dev: false,
			runtimeInjection: false,
			useCSSLayers: true,
		}),
		WxtVitest(),
	],
	test: {
		environment: "jsdom",
		include: ["tests/**/*.test.{ts,tsx}"],
		setupFiles: ["./tests/setup.ts"],
		// PBKDF2 tests intentionally exercise production-strength work factors.
		testTimeout: 10_000,
	},
});
