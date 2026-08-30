import { browser } from "wxt/browser";
import { createProtectionController } from "../src/background/controller";
import {
	createSpaGuardScriptingPort,
	reconcileSpaGuardRegistration,
} from "../src/browser/spa-guard";

const STATE_KEY = "bloktica-state";
const SESSION_KEY = "bloktica-session";

export default defineBackground(() => {
	const spaGuard = createSpaGuardScriptingPort(
		(browser as unknown as { scripting?: unknown }).scripting,
	);

	const controller = createProtectionController({
		extensionId: browser.runtime.id,
		lockPageUrl: browser.runtime.getURL("/lock.html"),
		storage: {
			get: async () => {
				const values = await browser.storage.local.get();
				return values[STATE_KEY];
			},
			set: async (value) => {
				await browser.storage.local.set({ [STATE_KEY]: value });
			},
		},
		session: {
			get: async () => {
				const values = await browser.storage.session.get();
				return values[SESSION_KEY];
			},
			set: async (value) => {
				await browser.storage.session.set({ [SESSION_KEY]: value });
			},
		},
		permissions: {
			contains: (origins) =>
				browser.permissions.contains({ origins: [...origins] }),
			remove: (origins) =>
				browser.permissions.remove({ origins: [...origins] }),
		},
		clientGuard: {
			reconcile: async (permissionOrigins) => {
				if (!spaGuard) {
					console.error(
						"Bloktica client route protection is unavailable in this browser.",
					);
					throw new Error("runtime content scripts unavailable");
				}
				await reconcileSpaGuardRegistration(spaGuard, permissionOrigins);
			},
		},
		rules: {
			updateDynamicRules: (options) =>
				browser.declarativeNetRequest.updateDynamicRules(options),
			updateSessionRules: (options) =>
				browser.declarativeNetRequest.updateSessionRules(options),
			clearSessionRules: async () => {
				const rules = await browser.declarativeNetRequest.getSessionRules();
				if (rules.length > 0) {
					await browser.declarativeNetRequest.updateSessionRules({
						removeRuleIds: rules.map((rule) => rule.id),
					});
				}
			},
		},
		tabs: {
			update: async (tabId, update) => {
				await browser.tabs.update(tabId, update);
			},
			query: async (urlPatterns) =>
				(await browser.tabs.query({ url: [...urlPatterns] })).map((tab) => ({
					...(tab.id === undefined ? {} : { id: tab.id }),
					...(tab.url === undefined ? {} : { url: tab.url }),
				})),
		},
	});

	void controller.initialize();

	browser.runtime.onMessage.addListener((message, sender) =>
		controller.handle(message, {
			...(sender.id === undefined ? {} : { id: sender.id }),
			...(sender.frameId === undefined ? {} : { frameId: sender.frameId }),
			...(sender.url === undefined ? {} : { url: sender.url }),
			...(sender.tab === undefined
				? {}
				: {
						tab: {
							...(sender.tab.id === undefined ? {} : { id: sender.tab.id }),
							...(sender.tab.url === undefined ? {} : { url: sender.tab.url }),
						},
					}),
		}),
	);

	browser.webNavigation.onBeforeNavigate.addListener((details) => {
		if (details.frameId === 0) {
			void controller.recordNavigation(details.tabId, details.url);
		}
	});

	browser.webNavigation.onHistoryStateUpdated?.addListener((details) => {
		if (details.frameId === 0) {
			void controller.recordClientNavigation(details.tabId, details.url);
		}
	});

	browser.webNavigation.onReferenceFragmentUpdated?.addListener((details) => {
		if (details.frameId === 0) {
			void controller.recordClientNavigation(details.tabId, details.url);
		}
	});

	browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
		if (typeof changeInfo.url === "string") {
			void controller.recordClientNavigation(tabId, changeInfo.url);
		}
	});

	browser.tabs.onRemoved.addListener((tabId) => {
		void controller.removeTab(tabId);
	});

	browser.permissions.onRemoved.addListener((details) => {
		void controller.handlePermissionsRemoved(details.origins ?? []);
	});
});
