import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendBackgroundRequest } = vi.hoisted(() => ({
	sendBackgroundRequest: vi.fn(),
}));

vi.mock("../../src/browser/messages", () => ({
	sendBackgroundRequest,
}));

import { LockScreen } from "../../entrypoints/lock/main";

describe("LockScreen", () => {
	beforeEach(() => {
		sendBackgroundRequest.mockReset();
	});

	it("loads and displays only the verified hostname", async () => {
		sendBackgroundRequest.mockResolvedValueOnce({
			ok: true,
			data: {
				hostname: "example.com",
				nonce: "secret-nonce",
				cooldownRemainingMs: 0,
				attemptsRemaining: 5,
			},
		});

		render(<LockScreen />);

		expect(screen.getByRole("status")).toHaveTextContent("Loading lock screen");
		await waitFor(() =>
			expect(screen.getByText("example.com")).toBeInTheDocument(),
		);
		expect(screen.queryByText("secret-nonce")).not.toBeInTheDocument();
		expect(screen.getByLabelText("PIN")).toHaveAttribute("type", "password");
	});

	it("shows context failures without rendering a PIN form", async () => {
		sendBackgroundRequest.mockResolvedValueOnce({
			ok: false,
			error: {
				code: "lock_context_unavailable",
				message: "This lock screen has expired.",
			},
		});

		render(<LockScreen />);

		await waitFor(() =>
			expect(screen.getByRole("alert")).toHaveTextContent(
				"This lock screen has expired.",
			),
		);
		expect(screen.queryByLabelText("PIN")).not.toBeInTheDocument();
	});

	it("retries loading after a context failure", async () => {
		sendBackgroundRequest
			.mockRejectedValueOnce(new Error("background disconnected"))
			.mockResolvedValueOnce({
				ok: true,
				data: {
					hostname: "example.com",
					nonce: "secret-nonce",
					cooldownRemainingMs: 0,
					attemptsRemaining: 5,
				},
			});
		render(<LockScreen />);
		await screen.findByText("The lock screen could not be loaded.");
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Try again" }));
		await screen.findByText("example.com");
		expect(sendBackgroundRequest).toHaveBeenCalledTimes(2);
	});

	it("submits the background nonce and keeps the destination out of the UI", async () => {
		sendBackgroundRequest
			.mockResolvedValueOnce({
				ok: true,
				data: {
					hostname: "example.com",
					nonce: "secret-nonce",
					cooldownRemainingMs: 0,
					attemptsRemaining: 5,
				},
			})
			.mockResolvedValueOnce({ ok: true, data: { unlocked: true } });

		render(<LockScreen />);
		await screen.findByText("example.com");
		await userEvent.setup().type(screen.getByLabelText("PIN"), "123456");
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Unlock website" }));

		await waitFor(() =>
			expect(sendBackgroundRequest).toHaveBeenLastCalledWith({
				type: "unlock-tab",
				nonce: "secret-nonce",
				pin: "123456",
			}),
		);
		expect(screen.queryByText(/https?:\/\//)).not.toBeInTheDocument();
	});

	it("shows incorrect PIN and cooldown responses", async () => {
		sendBackgroundRequest
			.mockResolvedValueOnce({
				ok: true,
				data: {
					hostname: "example.com",
					nonce: "secret-nonce",
					cooldownRemainingMs: 0,
					attemptsRemaining: 5,
				},
			})
			.mockResolvedValueOnce({
				ok: false,
				error: {
					code: "incorrect_pin",
					message: "Incorrect PIN.",
					attemptsRemaining: 3,
				},
			});

		render(<LockScreen />);
		await screen.findByText("example.com");
		const user = userEvent.setup();
		await user.type(screen.getByLabelText("PIN"), "123456");
		await user.click(screen.getByRole("button", { name: "Unlock website" }));

		await waitFor(() =>
			expect(screen.getByRole("alert")).toHaveTextContent("Incorrect PIN."),
		);
		expect(screen.getByRole("alert")).toHaveTextContent("3 attempts remaining");
	});
});
