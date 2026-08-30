import { sendBackgroundRequest } from "../src/browser/messages";

export default defineContentScript({
	registration: "runtime",
	runAt: "document_start",
	noScriptStartedPostMessage: true,
	main(ctx) {
		const report = (url: string) => {
			void sendBackgroundRequest({ type: "client-navigation", url }).catch(
				() => undefined,
			);
		};

		report(location.href);
		ctx.addEventListener(window, "wxt:locationchange", (event) => {
			report(event.newUrl.href);
		});
	},
});
