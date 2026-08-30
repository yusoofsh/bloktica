import { StrictMode, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
	type BackgroundError,
	type LockContext,
	sendBackgroundRequest,
} from "../../src/browser/messages";
import { isValidPin } from "../../src/domain/pin";
import {
	Button,
	HostnameSummary,
	Notice,
	PageShell,
	PinField,
} from "../../src/ui";
import "../../src/ui/global.css";

function formatCooldown(milliseconds: number): string {
	const seconds = Math.max(1, Math.ceil(milliseconds / 1_000));
	return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
}

function errorDetails(error: BackgroundError): string {
	if (error.code === "cooldown" && error.cooldownRemainingMs) {
		return `Try again in ${formatCooldown(error.cooldownRemainingMs)}.`;
	}
	if (error.attemptsRemaining !== undefined) {
		const noun = error.attemptsRemaining === 1 ? "attempt" : "attempts";
		return `${error.message} ${error.attemptsRemaining} ${noun} remaining.`;
	}
	return error.message;
}

export function LockScreen() {
	const [context, setContext] = useState<LockContext | null>(null);
	const [cooldownUntil, setCooldownUntil] = useState(0);
	const [clock, setClock] = useState(() => Date.now());
	const [loadError, setLoadError] = useState<BackgroundError | null>(null);
	const [pin, setPin] = useState("");
	const [error, setError] = useState<BackgroundError | null>(null);
	const [busy, setBusy] = useState(false);
	const [unlocked, setUnlocked] = useState(false);
	const contextRequest = useRef(0);

	const loadContext = useCallback(async () => {
		const request = ++contextRequest.current;
		setLoadError(null);
		setContext(null);
		try {
			const result = await sendBackgroundRequest({ type: "get-lock-context" });
			if (request !== contextRequest.current) return;
			if (result.ok) {
				setContext(result.data);
				setCooldownUntil(
					result.data.cooldownRemainingMs > 0
						? Date.now() + result.data.cooldownRemainingMs
						: 0,
				);
			} else setLoadError(result.error);
		} catch {
			if (request === contextRequest.current)
				setLoadError({
					code: "internal_error",
					message: "The lock screen could not be loaded.",
				});
		}
	}, []);

	useEffect(() => {
		void loadContext();
		return () => {
			contextRequest.current += 1;
		};
	}, [loadContext]);

	useEffect(() => {
		if (cooldownUntil <= Date.now()) return undefined;
		const timer = window.setInterval(() => {
			setClock(Date.now());
		}, 250);
		return () => window.clearInterval(timer);
	}, [cooldownUntil]);

	const cooldownRemainingMs = Math.max(0, cooldownUntil - clock);

	async function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!context || busy || cooldownRemainingMs > 0) return;
		if (!isValidPin(pin)) {
			setError({
				code: "invalid_pin",
				message: "PIN must contain 6 to 12 ASCII digits.",
			});
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const result = await sendBackgroundRequest({
				type: "unlock-tab",
				nonce: context.nonce,
				pin,
			});
			if (result.ok) {
				setUnlocked(true);
				setPin("");
			} else {
				setError(result.error);
				if (result.error.cooldownRemainingMs !== undefined) {
					const observedAt = Date.now();
					setClock(observedAt);
					setCooldownUntil(
						result.error.cooldownRemainingMs > 0
							? observedAt + result.error.cooldownRemainingMs
							: 0,
					);
				}
			}
		} catch {
			setError({
				code: "internal_error",
				message: "The unlock request could not be completed.",
			});
		} finally {
			setBusy(false);
		}
	}

	if (loadError) {
		return (
			<PageShell eyebrow="Bloktica" title="Lock screen unavailable">
				<Notice tone="error" title="Unable to verify this lock screen">
					{loadError.message}
				</Notice>
				<Button onClick={() => void loadContext()}>Try again</Button>
			</PageShell>
		);
	}
	if (!context) {
		return (
			<PageShell eyebrow="Bloktica" title="Checking access">
				<Notice tone="status" title="Loading lock screen">
					Verifying this tab…
				</Notice>
			</PageShell>
		);
	}

	const cooldown = cooldownRemainingMs > 0;
	return (
		<PageShell
			eyebrow="Bloktica"
			title={unlocked ? "Access granted" : "This website is locked"}
			description={
				unlocked
					? "This tab is unlocked."
					: "Enter your PIN to continue in this tab."
			}
		>
			<HostnameSummary hostname={context.hostname} />
			{unlocked ? (
				<Notice tone="status" title="Tab unlocked">
					You can return to the website.
				</Notice>
			) : null}
			{cooldown ? (
				<Notice tone="error" title="Too many incorrect attempts">
					Try again in {formatCooldown(cooldownRemainingMs)}.
				</Notice>
			) : null}
			{error && error.code !== "cooldown" ? (
				<Notice
					tone="error"
					title={
						error.code === "incorrect_pin"
							? "Incorrect PIN"
							: "Could not unlock"
					}
				>
					{errorDetails(error)}
				</Notice>
			) : null}
			{!unlocked ? (
				<form onSubmit={submit} noValidate>
					<PinField
						id="pin"
						label="PIN"
						value={pin}
						onChange={(event) => setPin(event.currentTarget.value)}
						minLength={6}
						maxLength={12}
						pattern="[0-9]{6,12}"
						required
						disabled={busy || cooldown}
						description="Use 6 to 12 digits."
					/>
					<Button type="submit" disabled={busy || cooldown || pin.length < 6}>
						{busy ? "Checking…" : "Unlock website"}
					</Button>
				</form>
			) : null}
		</PageShell>
	);
}

const root = document.querySelector("#root");
if (root instanceof HTMLElement) {
	createRoot(root).render(
		<StrictMode>
			<LockScreen />
		</StrictMode>,
	);
}
