/**
 * Utility functions for provider-specific logic in the web UI
 */
import { providerSupportsProviderRouting } from "@better-ccflare/core";
import {
	getDefaultEndpoint,
	isKnownProvider,
	PROVIDER_NAMES,
	requiresSessionDurationTracking,
} from "@better-ccflare/types";
import { resolvePeakOccurrence } from "./peak-hours";

/**
 * Check if a provider supports auto-fallback and auto-refresh features
 * Currently only Anthropic OAuth accounts support these features
 */
export function providerSupportsAutoFeatures(provider: string): boolean {
	return (
		provider === PROVIDER_NAMES.ANTHROPIC ||
		provider === PROVIDER_NAMES.CODEX ||
		provider === PROVIDER_NAMES.ZAI
	);
}

/**
 * Providers whose upstream answers by the SAME model ids the client asks for.
 *
 * This is the one and only definition of the passthrough rule. An empty model
 * field means "forward whatever model the client sent, untouched" — which is
 * only meaningful when the upstream natively accepts Claude model ids, i.e.
 * Anthropic OAuth accounts and Claude Console API accounts.
 *
 * On every other provider the Claude id sent by the client lands on a foreign
 * catalog and gets coerced by an embedded default map. That is the exact path
 * that produced `400 The 'gpt-5.3-codex' model is not supported...` on a codex
 * account. So outside this list, choosing a model is mandatory.
 *
 * Never compare `provider === "anthropic"` at a call site: use the helper
 * below, so the criterion stays in a single place.
 */
export const PASSTHROUGH_PROVIDERS: readonly string[] = [
	PROVIDER_NAMES.ANTHROPIC,
	PROVIDER_NAMES.CLAUDE_CONSOLE_API,
];

/**
 * True when the model field may be left empty (passthrough) for this provider.
 *
 * An absent/unknown provider (no account picked yet) is NOT passthrough: we
 * cannot promise a behaviour we do not know the upstream supports.
 */
export function providerAllowsClientModelPassthrough(
	provider?: string | null,
): boolean {
	return PASSTHROUGH_PROVIDERS.includes((provider ?? "").trim());
}

/**
 * True when the model field of this provider accepts the inference-provider
 * routing suffix (`model {"only":["deepseek"]}` -> body `provider` object).
 *
 * Separate from `providerAllowsClientModelPassthrough`: that one is about an
 * EMPTY field, this one about a provider routing object. The list of
 * providers lives in core, so the dashboard and the proxy cannot drift.
 */
export function providerSupportsInferenceProviderRouting(
	provider?: string | null,
): boolean {
	return providerSupportsProviderRouting(provider);
}

/**
 * Check if a provider supports custom billing type configuration
 * (anthropic-compatible and openai-compatible providers)
 */
export function providerSupportsCustomBilling(provider: string): boolean {
	return (
		provider === PROVIDER_NAMES.ANTHROPIC_COMPATIBLE ||
		provider === PROVIDER_NAMES.OPENAI_COMPATIBLE
	);
}

/**
 * Check if a provider shows quota-window usage information on the account page.
 * Anthropic and Codex show 5-hour and 7-day windows, NanoGPT shows daily/monthly,
 * and Zai exposes time/token quota windows.
 */
/**
 * Check if a provider uses session-based usage windows (e.g. Anthropic 5h, Codex 5h).
 * Only these providers should show the session token breakdown on account cards.
 */
export function providerHasSessionWindow(provider: string): boolean {
	return requiresSessionDurationTracking(provider);
}

export function providerShowsWeeklyUsage(provider: string): boolean {
	return (
		provider === PROVIDER_NAMES.ANTHROPIC ||
		provider === PROVIDER_NAMES.CODEX ||
		provider === PROVIDER_NAMES.NANOGPT ||
		provider === PROVIDER_NAMES.ZAI ||
		provider === PROVIDER_NAMES.XAI ||
		// Alibaba Coding Plan emits its own five_hour/weekly/monthly shape
		// (see AlibabaCodingPlanUsageData + alibaba-coding-plan-usage-fetcher).
		// Without this entry the isAlibabaData branch in RateLimitProgress and
		// the pool-usage eligibility set both silently never render.
		provider === PROVIDER_NAMES.ALIBABA_CODING_PLAN ||
		// MiniMax Token Plan normalizes its native weekly window to the
		// canonical `seven_day` key (see minimax-usage-fetcher.ts). Without
		// this entry AccountListItem passes showWeekly=false and both 5h
		// and 7d windows collapse to a single fallback bar — the bug
		// fixed in this branch.
		provider === PROVIDER_NAMES.MINIMAX ||
		// OpenCode Go has a rolling 5-hour allowance plus a weekly cap. Its
		// fetcher normalises Go's rolling/weekly percent meters into the
		// canonical five_hour/seven_day keys, so both windows render.
		provider === PROVIDER_NAMES.OPENCODE_GO ||
		// TokenHarbor's Pass and free-model allowances share one seven_day
		// window; the dashboard payload carries it alongside `tokenharbor`.
		provider === PROVIDER_NAMES.TOKENHARBOR
	);
}

/**
 * Check if a provider shows a credit balance (USD remaining) instead of utilization windows
 */
export function providerShowsCreditsBalance(provider: string): boolean {
	return (
		provider === PROVIDER_NAMES.KILO || provider === PROVIDER_NAMES.OPENROUTER
	);
}

/**
 * Check if a provider supports custom endpoints
 */
export function providerSupportsCustomEndpoints(provider: string): boolean {
	// Most providers support custom endpoints, but we can add specific logic if needed
	return isKnownProvider(provider);
}

/**
 * Get the default endpoint for a provider
 */
export function getDefaultEndpointForProvider(provider: string): string {
	return getDefaultEndpoint(provider);
}

/**
 * A recurring peak-hour window, expressed as a half-open range of clock hours in
 * the vendor's own timezone.
 *
 * These constants are the single source of truth for both the "is it peak right
 * now" predicates below and the localized labels rendered by the dashboard. The
 * predicate and the label both go through `resolvePeakOccurrence`, so the badge
 * text can never disagree with the colour of the dot beside it.
 *
 * The window is stated in the vendor's zone rather than in UTC because that is
 * where the vendor fixes it. A vendor zone that observes DST moves against UTC
 * twice a year: `America/Los_Angeles` is UTC-7 on PDT and UTC-8 otherwise, so a
 * hardcoded UTC range is right for only part of the year. Never write an offset
 * here — name the IANA zone and let `Intl` resolve it for the date in question.
 */
export interface PeakWindow {
	/** IANA zone the window is fixed in, e.g. `America/Los_Angeles`. */
	timeZone: string;
	/** Inclusive start, as an hour of the day in `timeZone`. */
	startHour: number;
	/** Exclusive end, as an hour of the day in `timeZone`. */
	endHour: number;
	/**
	 * When true, the window does not occur on Saturday or Sunday **in
	 * `timeZone`**. The vendor's weekend is the vendor's own, not UTC's; the two
	 * disagree in the early hours of UTC Monday and of UTC Saturday.
	 */
	weekdaysOnly: boolean;
}

/**
 * Zai peak hours: 14:00–18:00 Singapore time, Monday to Friday in Singapore.
 *
 * Singapore has not observed DST since 1935, so this is a constant UTC
 * 06:00–10:00. Stating it as `Asia/Singapore` is behaviour-identical and keeps
 * one shape for both windows.
 *
 * Z.ai's own docs, read 2026-09-30: "Peak hours: Monday to Friday, 14:00–18:00 Singapore Standard Time (UTC+8)" (docs.z.ai/devpack/overview, and the 2026-07-30 plan update at docs.z.ai/devpack/notice/usage-revision). That evidence is what SB23-1867 asked for before aligning this
 * window with the Anthropic one; the earlier every-day rule predates it.
 */
export const ZAI_PEAK_WINDOW: PeakWindow = {
	timeZone: "Asia/Singapore",
	startHour: 14,
	endHour: 18,
	weekdaysOnly: true,
};

/** Anthropic OAuth peak hours: 5am–11am PT, weekdays in Los Angeles. */
export const ANTHROPIC_PEAK_WINDOW: PeakWindow = {
	timeZone: "America/Los_Angeles",
	startHour: 5,
	endHour: 11,
	weekdaysOnly: true,
};

function isWithinPeakWindow(window: PeakWindow, ts: number): boolean {
	// Deliberately the same resolver the label uses. A second implementation of
	// the arithmetic here is how the text and the colour drift apart.
	return resolvePeakOccurrence(window, ts).active;
}

/**
 * Per-provider description of what the night window actually requests, keyed
 * by the provider that registers a tier adapter on the server. Keep in sync
 * with the `registerTierAdapter` calls under packages/providers/src.
 */
const NIGHT_WINDOW_TIERS: Record<string, string> = {
	[PROVIDER_NAMES.SAILRESEARCH]: "balanced",
};

/**
 * Check if a provider offers a cheaper completion tier the night window can
 * request. Only these providers show the toggle.
 */
export function providerSupportsNightWindow(provider: string): boolean {
	return provider in NIGHT_WINDOW_TIERS;
}

/**
 * Tooltip for the night-window toggle: names the tier that will be requested.
 * The window itself is server-side (NIGHT_WINDOW / NIGHT_TZ), so it is
 * deliberately not restated here.
 */
export function nightWindowTitle(provider: string): string {
	const tier = NIGHT_WINDOW_TIERS[provider];
	const tierText = tier
		? `the cheaper "${tier}" completion tier`
		: "a cheaper completion tier";
	return `During the configured night window (server NIGHT_WINDOW / NIGHT_TZ), request ${tierText} from this account instead of the default. No header is sent outside the window.`;
}

/**
 * Tooltip for the peak-hours pause toggle.
 *
 * Zai and DeepSeek pause the whole account during a fixed window. TokenHarbor
 * has no provider-wide window: only the models its listing marks as
 * peak-priced are avoided, and only during their own peak window, so the
 * account keeps serving the flat-priced models at the same moment.
 */
export function peakHoursPauseTitle(account: {
	provider: string;
	peakPricedModels?: string[] | null;
}): string {
	if (account.provider === "deepseek") {
		return "Automatically pause this account during DeepSeek peak hours (01:00–04:00 and 06:00–10:00 UTC, weekdays, excluding Chinese public holidays)";
	}
	if (account.provider === "zai") {
		return "Automatically pause this account during Zai peak hours (14:00–18:00 SGT)";
	}
	const models = account.peakPricedModels;
	const which =
		models && models.length > 0
			? `the models this account lists as peak-priced (${models.join(", ")})`
			: "the models this account lists as peak-priced";
	return `Try this account for ${which} only after flat-priced plan accounts during their peak hours, when those models cost full price, and still before any account on overage. Flat-priced models keep using this account. The window and model list come from the account's own /v1/models listing.`;
}

/**
 * Check if a given timestamp (default: now) falls within Zai peak hours.
 * Zai peak hours are 14:00–18:00 Singapore time, Monday to Friday there.
 */
export function isZaiPeakHour(ts?: number): boolean {
	return isWithinPeakWindow(ZAI_PEAK_WINDOW, ts ?? Date.now());
}

/**
 * Check if a given timestamp (default: now) falls within DeepSeek peak hours.
 * DeepSeek peak hours are 01:00–04:00 and 06:00–10:00 UTC, Monday–Friday,
 * excluding Chinese public holidays.
 *
 * Keep in sync with isDeepseekPeakHour in packages/proxy/src/peak-hours.ts.
 * This copy exists for RequestsTab's historical timestamps; live state comes
 * from the server (`peakHours` on /api/accounts and on each request summary).
 *
 * Known gap: the holiday calendar is server-side only, so a request on a
 * Chinese public holiday that falls on a weekday is shown as peak here. The
 * server-computed `summary.peakHours` is preferred wherever it is available.
 */
export function isDeepseekPeakHour(ts?: number): boolean {
	const d = new Date(ts ?? Date.now());
	const day = d.getUTCDay();
	if (day === 0 || day === 6) return false;
	const utcHour = d.getUTCHours() + d.getUTCMinutes() / 60;
	return (utcHour >= 1 && utcHour < 4) || (utcHour >= 6 && utcHour < 10);
}

/**
 * Check if a given timestamp (default: now) falls within Anthropic OAuth peak hours.
 * Peak hours are 5am–11am in Los Angeles, Monday–Friday there. That is 13:00–19:00
 * UTC while PDT is in effect and 14:00–20:00 UTC the rest of the year.
 * During these windows, 5-hour sessions consume a larger share of the weekly budget.
 * Keep in sync with isAnthropicPeakHour in
 * packages/proxy/src/peak-hours.ts. This copy exists for RequestsTab's
 * historical timestamps; live state comes from /api/accounts.
 */
export function isAnthropicPeakHour(ts?: number): boolean {
	return isWithinPeakWindow(ANTHROPIC_PEAK_WINDOW, ts ?? Date.now());
}
