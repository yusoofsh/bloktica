import { type FormEvent, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";

import {
	type BackgroundError,
	type ProtectionStatus,
	sendBackgroundRequest,
} from "../../src/browser/messages";
import { isValidPin } from "../../src/domain/pin";
import { parseProtectedWebsite } from "../../src/domain/website";
import {
	Button,
	HostnameSummary,
	Notice,
	PageShell,
	PinField,
	TextField,
} from "../../src/ui";
import "../../src/ui/global.css";

type SetupFields = {
	website: string;
	pin: string;
	confirmPin: string;
};

type SettingsFields = {
	website: string;
	newPin: string;
	confirmNewPin: string;
	enabled: boolean;
};

type SettingsStep = "summary" | "authorize" | "edit";

const blankSetup: SetupFields = { website: "", pin: "", confirmPin: "" };

function transportError(reason: unknown): string {
	return reason instanceof Error && reason.message
		? reason.message
		: "Bloktica could not reach its background service. Try again.";
}

function describeBackgroundError(error: BackgroundError): string {
	if (error.code === "cooldown" && error.cooldownRemainingMs !== undefined) {
		const seconds = Math.max(1, Math.ceil(error.cooldownRemainingMs / 1_000));
		const noun = seconds === 1 ? "second" : "seconds";
		return `Too many incorrect attempts. Try again in ${seconds} ${noun}.`;
	}
	if (error.attemptsRemaining !== undefined) {
		const noun = error.attemptsRemaining === 1 ? "attempt" : "attempts";
		return `${error.message} ${error.attemptsRemaining} ${noun} remaining.`;
	}
	return error.message;
}

async function requestExactOrigins(
	origins: readonly string[],
): Promise<boolean> {
	// Keep this as the first awaited browser operation in each submit handler.
	// Chrome requires permissions.request to retain the user's click activation.
	return browser.permissions.request({ origins: [...origins] });
}

async function removeOriginsBestEffort(
	origins: readonly string[],
): Promise<void> {
	if (origins.length === 0) return;
	try {
		await browser.permissions.remove({ origins: [...origins] });
	} catch {
		// The background result remains authoritative. A later settings pass can
		// retry cleanup if Chrome rejects this best-effort rollback.
	}
}

export function Popup() {
	const [status, setStatus] = useState<ProtectionStatus | null>(null);
	const [setup, setSetup] = useState<SetupFields>(blankSetup);
	const [settings, setSettings] = useState<SettingsFields>({
		website: "",
		newPin: "",
		confirmNewPin: "",
		enabled: true,
	});
	const [settingsStep, setSettingsStep] = useState<SettingsStep>("summary");
	const [currentPin, setCurrentPin] = useState("");
	const [authorizationToken, setAuthorizationToken] = useState<string | null>(
		null,
	);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		let active = true;
		void sendBackgroundRequest({ type: "get-status" })
			.then((result) => {
				if (!active) return;
				if (result.ok) setStatus(result.data);
				else setError(describeBackgroundError(result.error));
			})
			.catch((reason: unknown) => {
				if (active) setError(transportError(reason));
			});
		return () => {
			active = false;
		};
	}, []);

	function validateSetup(): string | null {
		const website = parseProtectedWebsite(setup.website);
		if (!website.ok) return website.error.message;
		if (!isValidPin(setup.pin)) return "PIN must contain 6 to 12 ASCII digits.";
		if (setup.pin !== setup.confirmPin)
			return "PIN confirmation does not match.";
		return null;
	}

	async function submitSetup(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setNotice(null);
		const validationError = validateSetup();
		if (validationError) {
			setError(validationError);
			return;
		}

		const website = parseProtectedWebsite(setup.website);
		if (!website.ok) return;
		setBusy(true);
		try {
			const granted = await requestExactOrigins(
				website.value.permissionOrigins,
			);
			if (!granted) {
				setError("Website access was denied. Protection was not enabled.");
				return;
			}
			const result = await sendBackgroundRequest({
				type: "setup-protection",
				websiteInput: setup.website,
				pin: setup.pin,
			});
			if (!result.ok) {
				await removeOriginsBestEffort(website.value.permissionOrigins);
				setError(describeBackgroundError(result.error));
				return;
			}
			setStatus(result.data);
			setSetup(blankSetup);
			setNotice("Protection enabled.");
		} catch (reason) {
			// Delivery is ambiguous: the background may have committed before the
			// response channel closed, so do not revoke permission automatically.
			setError(transportError(reason));
		} finally {
			setBusy(false);
		}
	}

	async function authorizeSettings(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setNotice(null);
		if (!isValidPin(currentPin)) {
			setError("Enter your current 6 to 12 digit PIN.");
			return;
		}

		setBusy(true);
		try {
			const result = await sendBackgroundRequest({
				type: "authorize-settings",
				pin: currentPin,
			});
			if (!result.ok) {
				setError(describeBackgroundError(result.error));
				return;
			}
			setAuthorizationToken(result.data.authorizationToken);
			setSettings({
				website: status?.hostname ?? "",
				newPin: "",
				confirmNewPin: "",
				enabled: status?.enabled ?? true,
			});
			setCurrentPin("");
			setSettingsStep("edit");
		} catch (reason) {
			setError(transportError(reason));
		} finally {
			setBusy(false);
		}
	}

	function validateSettings(): string | null {
		const website = parseProtectedWebsite(settings.website);
		if (!website.ok) return website.error.message;
		if (settings.newPin && !isValidPin(settings.newPin)) {
			return "New PIN must contain 6 to 12 ASCII digits.";
		}
		if (settings.newPin !== settings.confirmNewPin) {
			return "New PIN confirmation does not match.";
		}
		return null;
	}

	async function saveSettings(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setError(null);
		setNotice(null);
		if (!authorizationToken) {
			setSettingsStep("authorize");
			setError("Authorize settings again.");
			return;
		}
		const validationError = validateSettings();
		if (validationError) {
			setError(validationError);
			return;
		}

		const website = parseProtectedWebsite(settings.website);
		if (!website.ok) return;
		const changedHostname = website.value.hostname !== status?.hostname;
		setBusy(true);
		try {
			if (settings.enabled) {
				const granted = await requestExactOrigins(
					website.value.permissionOrigins,
				);
				if (!granted) {
					setError("Website access was denied. Settings were not changed.");
					return;
				}
			}
			const result = await sendBackgroundRequest({
				type: "update-protection",
				authorizationToken,
				websiteInput: settings.website,
				newPin: settings.newPin || null,
				enabled: settings.enabled,
			});
			if (!result.ok) {
				if (settings.enabled && changedHostname) {
					await removeOriginsBestEffort(website.value.permissionOrigins);
				}
				setAuthorizationToken(null);
				setSettingsStep("authorize");
				setError(describeBackgroundError(result.error));
				return;
			}
			setStatus(result.data);
			setAuthorizationToken(null);
			setSettingsStep("summary");
			setNotice("Settings saved.");
		} catch (reason) {
			setAuthorizationToken(null);
			setSettingsStep("authorize");
			setError(transportError(reason));
		} finally {
			setBusy(false);
		}
	}

	async function lockAllTabs() {
		setError(null);
		setNotice(null);
		setBusy(true);
		try {
			const result = await sendBackgroundRequest({ type: "lock-all-tabs" });
			if (result.ok)
				setNotice("All unlocked tabs will be locked on their next visit.");
			else setError(describeBackgroundError(result.error));
		} catch (reason) {
			setError(transportError(reason));
		} finally {
			setBusy(false);
		}
	}

	if (!status) {
		return (
			<PageShell
				popup
				eyebrow="Bloktica"
				title="Protect your focus"
				description="Loading your protection settings…"
			>
				<Notice
					tone={error ? "error" : "status"}
					title={error ? "Unable to load" : "Loading"}
				>
					{error ?? "Checking protection status."}
				</Notice>
			</PageShell>
		);
	}

	if (!status.configured) {
		return (
			<PageShell
				popup
				eyebrow="Bloktica"
				title="Protect your focus"
				description="Choose one website and put a little friction in front of it."
			>
				{error ? (
					<Notice tone="error" title="Setup not saved">
						{error}
					</Notice>
				) : null}
				<form onSubmit={submitSetup} noValidate>
					<TextField
						id="website"
						label="Website"
						description="Enter a hostname such as example.com."
						value={setup.website}
						onChange={(event) =>
							setSetup({ ...setup, website: event.currentTarget.value })
						}
						disabled={busy}
					/>
					<PinField
						id="pin"
						label="PIN"
						description="Use 6 to 12 digits."
						value={setup.pin}
						onChange={(event) =>
							setSetup({ ...setup, pin: event.currentTarget.value })
						}
						disabled={busy}
					/>
					<PinField
						id="confirm-pin"
						label="Confirm PIN"
						value={setup.confirmPin}
						onChange={(event) =>
							setSetup({ ...setup, confirmPin: event.currentTarget.value })
						}
						disabled={busy}
					/>
					<Button type="submit" disabled={busy}>
						{busy ? "Enabling…" : "Enable protection"}
					</Button>
				</form>
				<p>
					No PIN recovery is provided. Clearing extension data or uninstalling
					Bloktica resets it.
				</p>
			</PageShell>
		);
	}

	if (settingsStep !== "summary") {
		return (
			<PageShell
				popup
				eyebrow="Bloktica"
				title="Protection settings"
				description="Changes require your current PIN."
			>
				{error ? (
					<Notice tone="error" title="Settings not saved">
						{error}
					</Notice>
				) : null}
				{settingsStep === "authorize" ? (
					<form onSubmit={authorizeSettings} noValidate>
						<PinField
							id="current-pin"
							label="Current PIN"
							autoComplete="current-password"
							value={currentPin}
							onChange={(event) => setCurrentPin(event.currentTarget.value)}
							disabled={busy}
						/>
						<Button type="submit" disabled={busy}>
							{busy ? "Checking…" : "Continue"}
						</Button>
					</form>
				) : (
					<form onSubmit={saveSettings} noValidate>
						<TextField
							id="settings-website"
							label="Website"
							value={settings.website}
							onChange={(event) =>
								setSettings({ ...settings, website: event.currentTarget.value })
							}
							disabled={busy}
						/>
						<PinField
							id="new-pin"
							label="New PIN (optional)"
							description="Leave blank to keep your current PIN."
							value={settings.newPin}
							onChange={(event) =>
								setSettings({ ...settings, newPin: event.currentTarget.value })
							}
							disabled={busy}
						/>
						<PinField
							id="confirm-new-pin"
							label="Confirm new PIN"
							value={settings.confirmNewPin}
							onChange={(event) =>
								setSettings({
									...settings,
									confirmNewPin: event.currentTarget.value,
								})
							}
							disabled={busy || settings.newPin.length === 0}
						/>
						<label>
							<input
								type="checkbox"
								checked={settings.enabled}
								onChange={(event) =>
									setSettings({
										...settings,
										enabled: event.currentTarget.checked,
									})
								}
								disabled={busy}
							/>{" "}
							Enable protection
						</label>
						<Button type="submit" disabled={busy}>
							{busy ? "Saving…" : "Save settings"}
						</Button>
					</form>
				)}
				<Button
					variant="secondary"
					onClick={() => {
						setSettingsStep("summary");
						setAuthorizationToken(null);
						setError(null);
					}}
				>
					Cancel
				</Button>
			</PageShell>
		);
	}

	return (
		<PageShell
			popup
			eyebrow="Bloktica"
			title="Protection configured"
			description="One exact website is protected by your local PIN."
		>
			<HostnameSummary hostname={status.hostname ?? ""} />
			<Notice
				tone="status"
				title={status.enabled ? "Protection enabled" : "Protection paused"}
			>
				{status.enabled
					? "New visits will open the lock screen."
					: "The website is currently available."}
			</Notice>
			{notice ? (
				<Notice tone="status" title="Done">
					{notice}
				</Notice>
			) : null}
			{error ? (
				<Notice tone="error" title="Action failed">
					{error}
				</Notice>
			) : null}
			<Button
				variant="danger"
				onClick={() => void lockAllTabs()}
				disabled={busy}
			>
				Lock all tabs
			</Button>
			<Button
				variant="secondary"
				onClick={() => {
					setSettingsStep("authorize");
					setError(null);
					setNotice(null);
				}}
			>
				Change settings
			</Button>
		</PageShell>
	);
}

const root = document.querySelector("#root");
if (root instanceof HTMLElement) {
	createRoot(root).render(
		<StrictMode>
			<Popup />
		</StrictMode>,
	);
}
