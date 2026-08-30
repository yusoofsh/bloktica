export const COOLDOWN_FAILURE_LIMIT = 5;
export const COOLDOWN_DURATION_MS = 30_000;

export type CooldownState = {
	failedAttempts: number;
	cooldownUntil: number | null;
	lastObservedAt: number;
};

export type FailedAttemptResult = {
	state: CooldownState;
	accepted: boolean;
};

export function createCooldownState(): CooldownState {
	return { failedAttempts: 0, cooldownUntil: null, lastObservedAt: 0 };
}

function effectiveNow(state: CooldownState, now: number): number {
	return Number.isFinite(now)
		? Math.max(now, state.lastObservedAt)
		: state.lastObservedAt;
}

export function recordFailedAttempt(
	state: CooldownState,
	now: number,
): FailedAttemptResult {
	const current = effectiveNow(state, now);
	if (state.cooldownUntil !== null && current < state.cooldownUntil) {
		return { state: { ...state, lastObservedAt: current }, accepted: false };
	}
	const failedAttempts =
		state.cooldownUntil !== null && current >= state.cooldownUntil
			? 1
			: state.failedAttempts + 1;
	return {
		accepted: true,
		state: {
			failedAttempts,
			cooldownUntil:
				failedAttempts >= COOLDOWN_FAILURE_LIMIT
					? current + COOLDOWN_DURATION_MS
					: null,
			lastObservedAt: current,
		},
	};
}

export function getCooldownRemaining(
	state: CooldownState,
	now: number,
): number {
	if (state.cooldownUntil === null) return 0;
	return Math.max(0, state.cooldownUntil - effectiveNow(state, now));
}

export function recordSuccessfulAttempt(_state: CooldownState): CooldownState {
	return createCooldownState();
}

export function clearCooldown(_state: CooldownState): CooldownState {
	return createCooldownState();
}
