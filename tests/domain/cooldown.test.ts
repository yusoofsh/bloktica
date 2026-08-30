import { describe, expect, it } from "vitest";

import {
	clearCooldown,
	createCooldownState,
	getCooldownRemaining,
	recordFailedAttempt,
	recordSuccessfulAttempt,
} from "../../src/domain/cooldown";

describe("PIN cooldown policy", () => {
	it("starts a 30-second cooldown after five failures", () => {
		let state = createCooldownState();
		for (let attempt = 0; attempt < 5; attempt += 1) {
			state = recordFailedAttempt(state, 1_000 + attempt * 100).state;
		}

		expect(state.failedAttempts).toBe(5);
		expect(state.cooldownUntil).toBe(31_400);
		expect(getCooldownRemaining(state, 1_500)).toBe(29_900);
	});

	it("does not count attempts during cooldown, then counts after expiry", () => {
		let state = createCooldownState();
		for (let attempt = 0; attempt < 5; attempt += 1) {
			state = recordFailedAttempt(state, attempt).state;
		}
		const during = recordFailedAttempt(state, 10);
		expect(during.accepted).toBe(false);
		expect(during.state.failedAttempts).toBe(state.failedAttempts);
		expect(during.state.cooldownUntil).toBe(state.cooldownUntil);

		const after = recordFailedAttempt(state, 30_004);
		expect(after.accepted).toBe(true);
		expect(after.state).toEqual({
			failedAttempts: 1,
			cooldownUntil: null,
			lastObservedAt: 30_004,
		});
	});

	it("clears on success and handles clock rollback without early expiry", () => {
		let state = createCooldownState();
		for (let attempt = 0; attempt < 5; attempt += 1) {
			state = recordFailedAttempt(state, 1_000 + attempt).state;
		}
		const rollback = recordFailedAttempt(state, 900);
		expect(rollback.accepted).toBe(false);
		expect(rollback.state.cooldownUntil).toBe(31_004);
		expect(getCooldownRemaining(rollback.state, 900)).toBe(30_000);
		expect(recordSuccessfulAttempt(rollback.state)).toEqual(
			createCooldownState(),
		);
		expect(clearCooldown(rollback.state)).toEqual(createCooldownState());
	});
});
