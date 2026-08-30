import stylex from "@stylexjs/unplugin";
import { defineConfig } from "wxt";

export default defineConfig({
	manifest: {
		name: "Bloktica",
		description: "Protect one website behind a local PIN.",
		permissions: [
			"declarativeNetRequestWithHostAccess",
			"storage",
			"webNavigation",
		],
		optional_host_permissions: ["http://*/*", "https://*/*"],
		web_accessible_resources: [
			{
				resources: ["lock.html"],
				matches: ["<all_urls>"],
			},
		],
	},
	modules: ["@wxt-dev/module-react"],
	vite: (configEnvironment) => ({
		plugins: [
			stylex.vite({
				dev: configEnvironment.mode === "development",
				runtimeInjection: false,
				useCSSLayers: true,
			}),
		],
	}),
});
