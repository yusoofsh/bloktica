import stylex from "@stylexjs/unplugin";
import { defineConfig } from "wxt";

export default defineConfig({
	targetBrowsers: ["chrome", "edge", "firefox", "safari"],
	manifest: (env) => ({
		name: "Bloktica",
		description: "Protect one website behind a local PIN.",
		minimum_chrome_version:
			env.browser === "chrome" || env.browser === "edge" ? "102" : undefined,
		browser_specific_settings:
			env.browser === "firefox"
				? {
						gecko: {
							id: "@bloktica.yusoofsh",
							strict_min_version: "142.0",
							data_collection_permissions: { required: ["none"] },
						},
					}
				: env.browser === "safari"
					? { safari: { strict_min_version: "16.4" } }
					: undefined,
		icons: {
			16: "icon-16.png",
			32: "icon-32.png",
			48: "icon-48.png",
			96: "icon-96.png",
			128: "icon-128.png",
			256: "icon-256.png",
			512: "icon-512.png",
			1024: "icon-1024.png",
		},
		permissions: [
			"declarativeNetRequestWithHostAccess",
			"scripting",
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
		action: {
			default_title: "Bloktica",
			default_icon: {
				16: "icon-16.png",
				32: "icon-32.png",
				48: "icon-48.png",
				96: "icon-96.png",
				128: "icon-128.png",
			},
		},
	}),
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
