import { describe, expect, it, mock } from "bun:test";
import type {
	Account,
	ComboWithSlots,
	RequestMeta,
} from "@better-ccflare/types";
import { makeProxyContext } from "../../__tests__/proxy-context-fixture";
import {
	getComboSlotInfo,
	selectAccountsForRequest,
} from "../account-selector";
import type { ProxyContext } from "../proxy-types";

// The combos switch decides whether combo routing runs at all. These tests
// pin the switch to routing; dashboard visibility is deliberately independent.

function makeAccount(overrides: Partial<Account> = {}): Account {
	return {
		night_window_enabled: false,
		plan_monthly_usd: null,
		id: "acc-1",
		name: "test-account",
		provider: "anthropic",
		api_key: null,
		refresh_token: "rt",
		access_token: "at",
		expires_at: Date.now() + 3_600_000,
		request_count: 0,
		total_requests: 0,
		last_used: null,
		created_at: Date.now(),
		rate_limited_until: null,
		session_start: null,
		session_request_count: 0,
		paused: false,
		rate_limit_reset: null,
		rate_limit_status: null,
		rate_limit_remaining: null,
		priority: 0,
		auto_fallback_enabled: false,
		auto_refresh_enabled: false,
		auto_pause_on_overage_enabled: false,
		custom_endpoint: null,
		model_mappings: null,
		cross_region_mode: null,
		model_fallbacks: null,
		rate_limited_reason: null,
		rate_limited_at: null,
		requires_reauth: false,
		peak_hours_pause_enabled: false,
		request_transformer: null,
		billing_type: null,
		pause_reason: null,
		refresh_token_issued_at: null,
		last_manual_reauth_at: null,
		consecutive_rate_limits: 0,
		renewal_day: null,
		usage_pause_five_hour_threshold: null,
		usage_pause_weekly_threshold: null,
		usage_pause_five_hour_enabled: false,
		usage_pause_weekly_enabled: false,
		usage_pause_five_hour_min_reset_remaining_ms: null,
		usage_pause_weekly_min_reset_remaining_ms: null,
		...overrides,
	};
}

function makeRequestMeta(): RequestMeta {
	return {
		id: "req-1",
		method: "POST",
		path: "/v1/messages",
		timestamp: Date.now(),
		headers: new Headers(),
	};
}

function makeCombo(accountId: string, model: string): ComboWithSlots {
	return {
		id: "combo-1",
		name: "Opus Combo",
		description: null,
		enabled: true,
		created_at: Date.now(),
		updated_at: Date.now(),
		slots: [
			{
				id: "slot-1",
				combo_id: "combo-1",
				account_id: accountId,
				model,
				priority: 0,
				enabled: true,
				max_utilization_percent: null,
				min_reset_remaining_ms: null,
			},
		],
	};
}

function makeCtx(opts: {
	accounts: Account[];
	combo: ComboWithSlots | null;
	/** undefined models a context built without a config, as callers/tests do. */
	combosEnabled?: boolean;
}) {
	const getActiveComboForFamily = mock(async () => opts.combo);
	const overrides = {
		strategy: {
			select: mock((_all: Account[], _meta: RequestMeta) => opts.accounts),
		},
		dbOps: {
			getAllAccounts: mock(async () => opts.accounts),
			getActiveComboForFamily,
		},
		asyncWriter: { enqueue: mock(() => true) },
	};
	const combosEnabled = opts.combosEnabled;
	if (combosEnabled === undefined) {
		// Kept as an assertion on purpose: this case pins the `ctx.config?.`
		// guard for a context built with no config at all, and makeProxyContext()
		// always supplies one, so the missing field cannot be expressed through it.
		const ctx = {
			...makeProxyContext(overrides),
			config: undefined,
		} as unknown as ProxyContext;
		return { ctx, getActiveComboForFamily };
	}
	const ctx = makeProxyContext({
		...overrides,
		config: {
			getCombosEnabled: () => combosEnabled,
			// Required on Config: each returns its read site's fallback, so the default branch runs.
			getForceAccountModel: () => false,
			getModelScopedCapacityRouting: () => "off",
		},
	});
	return { ctx, getActiveComboForFamily };
}

describe("selectAccountsForRequest — combos switch", () => {
	it("routes through the combo when combos are enabled", async () => {
		const account = makeAccount({ id: "acc-combo" });
		const { ctx, getActiveComboForFamily } = makeCtx({
			accounts: [account],
			combo: makeCombo("acc-combo", "claude-opus-4"),
			combosEnabled: true,
		});
		const meta = makeRequestMeta();

		const result = await selectAccountsForRequest(meta, ctx, "claude-opus-4");

		expect(getActiveComboForFamily).toHaveBeenCalled();
		expect(result.map((a) => a.id)).toEqual(["acc-combo"]);
		expect(getComboSlotInfo(meta)?.comboName).toBe("Opus Combo");
	});

	it("never looks a combo up when combos are disabled", async () => {
		const account = makeAccount({ id: "acc-combo" });
		const { ctx, getActiveComboForFamily } = makeCtx({
			accounts: [account],
			combo: makeCombo("acc-combo", "claude-opus-4"),
			combosEnabled: false,
		});
		const meta = makeRequestMeta();

		const result = await selectAccountsForRequest(meta, ctx, "claude-opus-4");

		// The combo exists in the database and is deliberately ignored: the
		// request goes through normal pool routing, and no combo state is left
		// on the meta for downstream code to act on.
		expect(getActiveComboForFamily).not.toHaveBeenCalled();
		expect(getComboSlotInfo(meta)).toBeNull();
		expect(result.map((a) => a.id)).toEqual(["acc-combo"]);
	});

	it("keeps routing through combos when the context has no config at all", async () => {
		// A missing config means there is no operator to ask — not that the
		// feature is off. Treating it as off here would silently disable combo
		// routing for every caller that builds a context without one.
		const account = makeAccount({ id: "acc-combo" });
		const { ctx, getActiveComboForFamily } = makeCtx({
			accounts: [account],
			combo: makeCombo("acc-combo", "claude-opus-4"),
		});

		await selectAccountsForRequest(makeRequestMeta(), ctx, "claude-opus-4");

		expect(getActiveComboForFamily).toHaveBeenCalled();
	});
});

describe("selectAccountsForRequest stale key routing overrides", () => {
	for (const disabled of [false, true]) {
		it(`uses the global combo when an override is ${disabled ? "disabled" : "deleted"}`, async () => {
			const account = makeAccount({ id: "global-account" });
			const { ctx, getActiveComboForFamily } = makeCtx({
				accounts: [account],
				combo: makeCombo(account.id, "claude-opus-4"),
				combosEnabled: true,
			});
			Object.assign(ctx.dbOps, {
				getCombo: mock(async () =>
					disabled
						? {
								...makeCombo(account.id, "claude-opus-4"),
								id: "stale",
								enabled: false,
							}
						: null,
				),
			});
			const meta = makeRequestMeta();
			await selectAccountsForRequest(meta, ctx, "claude-opus-4", {
				familyComboOverrides: { opus: "stale" },
			});
			expect(getActiveComboForFamily).toHaveBeenCalledWith("opus");
			expect(getComboSlotInfo(meta)?.comboName).toBe("Opus Combo");
		});
	}
});
