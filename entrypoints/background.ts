import { browser } from "wxt/browser";
import { createProtectionController } from "../src/background/controller";

const STATE_KEY = "bloktica-state";
const SESSION_KEY = "bloktica-session";

export default defineBackground(() => {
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

	browser.tabs.onRemoved.addListener((tabId) => {
		void controller.removeTab(tabId);
	});

	browser.permissions.onRemoved.addListener((details) => {
		void controller.handlePermissionsRemoved(details.origins ?? []);
	});
});
