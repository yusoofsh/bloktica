// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
	Button,
	HostnameSummary,
	Notice,
	PageShell,
	PinField,
	TextField,
} from "../../src/ui";

describe("Bloktica UI foundation", () => {
	it("renders a responsive page shell and hostname summary", () => {
		render(
			<PageShell
				eyebrow="Bloktica"
				title="Protect your focus"
				description="Choose one website to protect."
			>
				<HostnameSummary hostname="example.com" />
			</PageShell>,
		);

		expect(screen.getByRole("main")).toHaveAccessibleName("Protect your focus");
		expect(screen.getByText("Bloktica")).toBeInTheDocument();
		expect(
			screen.getByText("Choose one website to protect."),
		).toBeInTheDocument();
		expect(screen.getByText("example.com")).toBeInTheDocument();
	});

	it("connects visible labels, descriptions, and errors to fields", async () => {
		const user = userEvent.setup();
		const onChange = vi.fn();

		render(
			<form>
				<TextField
					id="website"
					label="Website"
					description="Use a hostname such as example.com."
					error="Enter a valid hostname."
					value=""
					onChange={onChange}
				/>
				<PinField
					id="pin"
					label="PIN"
					description="Use 6 to 12 digits."
					value=""
					onChange={onChange}
				/>
			</form>,
		);

		const website = screen.getByRole("textbox", { name: "Website" });
		const pin = screen.getByLabelText("PIN");
		expect(website).toHaveAccessibleDescription(
			"Use a hostname such as example.com. Enter a valid hostname.",
		);
		expect(website).toHaveAccessibleErrorMessage("Enter a valid hostname.");
		expect(pin).toHaveAttribute("inputmode", "numeric");
		expect(pin).toHaveAttribute("pattern", "[0-9]{6,12}");
		expect(pin).toHaveAttribute("minlength", "6");
		expect(pin).toHaveAttribute("maxlength", "12");
		expect(pin).toHaveAccessibleDescription("Use 6 to 12 digits.");

		await user.type(website, "example.com");
		expect(onChange).toHaveBeenCalled();
	});

	it("provides native buttons and status/error notices", async () => {
		const onClick = vi.fn();
		render(
			<>
				<Button onClick={onClick}>Unlock</Button>
				<Button variant="secondary">Settings</Button>
				<Button variant="danger">Lock all tabs</Button>
				<Notice tone="status" title="Protected">
					This tab is unlocked.
				</Notice>
				<Notice tone="error" title="Could not unlock">
					Try again.
				</Notice>
			</>,
		);

		const unlock = screen.getByRole("button", { name: "Unlock" });
		expect(unlock).toHaveAttribute("type", "button");
		await userEvent.setup().click(unlock);
		expect(onClick).toHaveBeenCalledOnce();
		expect(screen.getByRole("status")).toHaveTextContent(
			"ProtectedThis tab is unlocked.",
		);
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Could not unlockTry again.",
		);
	});
});
