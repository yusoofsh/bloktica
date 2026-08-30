import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendBackgroundRequest, permissions } = vi.hoisted(() => ({
	sendBackgroundRequest: vi.fn(),
	permissions: { contains: vi.fn(), request: vi.fn(), remove: vi.fn() },
}));
vi.mock("../../src/browser/messages", () => ({ sendBackgroundRequest }));
vi.mock("wxt/browser", () => ({ browser: { permissions } }));

import { Popup } from "../../entrypoints/popup/main";

describe("Popup", () => {
	beforeEach(() => {
		sendBackgroundRequest.mockReset();
		permissions.contains.mockReset();
		permissions.request.mockReset();
		permissions.remove.mockReset();
		permissions.contains.mockResolvedValue(false);
		permissions.request.mockResolvedValue(true);
		permissions.remove.mockResolvedValue(true);
	});

	it("requests exact origins before sending setup and rolls them back on failure", async () => {
		sendBackgroundRequest.mockResolvedValueOnce({
			ok: true,
			data: {
				configured: false,
				enabled: false,
				hostname: null,
				cooldownRemainingMs: 0,
				attemptsRemaining: 5,
			},
		});
		sendBackgroundRequest.mockResolvedValueOnce({
			ok: false,
			error: { code: "internal_error", message: "Could not save." },
		});
		render(<Popup />);
		await screen.findByLabelText("Website");
		const user = userEvent.setup();
		await user.type(screen.getByLabelText("Website"), "example.com");
		await user.type(screen.getByLabelText("PIN"), "123456");
		await user.type(screen.getByLabelText("Confirm PIN"), "123456");
		await user.click(screen.getByRole("button", { name: "Enable protection" }));
		await waitFor(() =>
			expect(sendBackgroundRequest).toHaveBeenLastCalledWith({
				type: "setup-protection",
				websiteInput: "example.com",
				pin: "123456",
			}),
		);
		expect(permissions.request).toHaveBeenCalledWith({
			origins: ["http://example.com/*", "https://example.com/*"],
		});
		expect(permissions.remove).toHaveBeenCalledWith({
			origins: ["http://example.com/*", "https://example.com/*"],
		});
	});

	it("does not send setup when access is denied", async () => {
		sendBackgroundRequest.mockResolvedValueOnce({
			ok: true,
			data: {
				configured: false,
				enabled: false,
				hostname: null,
				cooldownRemainingMs: 0,
				attemptsRemaining: 5,
			},
		});
		permissions.request.mockResolvedValue(false);
		render(<Popup />);
		await screen.findByLabelText("Website");
		const user = userEvent.setup();
		await user.type(screen.getByLabelText("Website"), "example.com");
		await user.type(screen.getByLabelText("PIN"), "123456");
		await user.type(screen.getByLabelText("Confirm PIN"), "123456");
		await user.click(screen.getByRole("button", { name: "Enable protection" }));
		await screen.findByText(
			"Website access was denied. Protection was not enabled.",
		);
		expect(sendBackgroundRequest).toHaveBeenCalledTimes(1);
	});

	it("shows field-level setup errors before requesting website access", async () => {
		sendBackgroundRequest.mockResolvedValueOnce({
			ok: true,
			data: {
				configured: false,
				enabled: false,
				hostname: null,
				cooldownRemainingMs: 0,
				attemptsRemaining: 5,
			},
		});
		render(<Popup />);
		const website = await screen.findByLabelText("Website");
		const pin = screen.getByLabelText("PIN");
		const confirmation = screen.getByLabelText("Confirm PIN");
		const user = userEvent.setup();
		await user.type(website, "not a host");
		await user.type(pin, "12a");
		await user.type(confirmation, "34");
		await user.click(screen.getByRole("button", { name: "Enable protection" }));

		expect(website).toHaveAttribute("aria-invalid", "true");
		expect(pin).toHaveAccessibleErrorMessage(
			"PIN must contain 6 to 12 ASCII digits.",
		);
		expect(confirmation).toHaveAccessibleErrorMessage(
			"PIN confirmation does not match.",
		);
		expect(permissions.request).not.toHaveBeenCalled();
		expect(sendBackgroundRequest).toHaveBeenCalledTimes(1);
	});

	it("retries an unavailable background service", async () => {
		sendBackgroundRequest
			.mockRejectedValueOnce(new Error("service unavailable"))
			.mockResolvedValueOnce({
				ok: true,
				data: {
					configured: false,
					enabled: false,
					hostname: null,
					cooldownRemainingMs: 0,
					attemptsRemaining: 5,
				},
			});
		render(<Popup />);
		await screen.findByText("service unavailable");
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Try again" }));
		await screen.findByLabelText("Website");
		expect(sendBackgroundRequest).toHaveBeenCalledTimes(2);
	});

	it("gates settings behind the current PIN and submits an authorized update", async () => {
		sendBackgroundRequest
			.mockResolvedValueOnce({
				ok: true,
				data: {
					configured: true,
					enabled: true,
					hostname: "example.com",
					cooldownRemainingMs: 0,
					attemptsRemaining: 5,
				},
			})
			.mockResolvedValueOnce({
				ok: true,
				data: { authorizationToken: "one-use-token" },
			})
			.mockResolvedValueOnce({
				ok: true,
				data: {
					configured: true,
					enabled: false,
					hostname: "example.net",
					cooldownRemainingMs: 0,
					attemptsRemaining: 5,
				},
			});
		permissions.contains.mockResolvedValue(true);
		render(<Popup />);
		await screen.findByText("example.com");
		const user = userEvent.setup();
		await user.click(screen.getByRole("button", { name: "Change settings" }));
		await user.type(screen.getByLabelText("Current PIN"), "123456");
		await user.click(screen.getByRole("button", { name: "Continue" }));
		await screen.findByLabelText("New PIN (optional)");
		await user.clear(screen.getByLabelText("Website"));
		await user.type(screen.getByLabelText("Website"), "example.net");
		await user.click(
			screen.getByRole("checkbox", { name: /enable protection/i }),
		);
		await user.click(screen.getByRole("button", { name: "Save settings" }));
		await waitFor(() =>
			expect(sendBackgroundRequest).toHaveBeenLastCalledWith({
				type: "update-protection",
				authorizationToken: "one-use-token",
				websiteInput: "example.net",
				newPin: null,
				enabled: false,
			}),
		);
	});

	it("locks all tabs from the configured summary", async () => {
		sendBackgroundRequest
			.mockResolvedValueOnce({
				ok: true,
				data: {
					configured: true,
					enabled: true,
					hostname: "example.com",
					cooldownRemainingMs: 0,
					attemptsRemaining: 5,
				},
			})
			.mockResolvedValueOnce({ ok: true, data: { locked: true } });
		render(<Popup />);
		await screen.findByText("example.com");
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Lock all tabs" }));
		await waitFor(() =>
			expect(sendBackgroundRequest).toHaveBeenLastCalledWith({
				type: "lock-all-tabs",
			}),
		);
	});
});
