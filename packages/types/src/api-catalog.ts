/**
 * The inventory of every HTTP route `packages/http-api/src/router.ts` serves.
 * Two consumers: the dashboard's API playground, and `GET /api/meta/routes`,
 * which serves this array verbatim.
 *
 * **This is not the whole served surface, and never has been.** The proxy
 * endpoints under `/v1/*` and `/messages/*` are passthroughs to the upstream
 * provider, handled in `apps/server/src/server.ts` and shaped by the provider
 * adapters, so they never reach this router and belong in no entry here.
 * `GET /v1/models` and `GET /v1/models/{id}` both ship and both are absent
 * on purpose: their OpenAI-shaped bodies are produced in
 * `processResponse` (`packages/providers/src/providers/anthropic/provider.ts`),
 * not by a handler this file can name. Adding a `/v1/` entry would put a
 * route in the playground that the router cannot serve.
 *
 * It lives in `@better-ccflare/types` rather than in the dashboard because
 * the server has to import it and does not depend on `dashboard-web`. It is
 * hand-authored on purpose: generating it from the router would lose the
 * `description`, `category` and parameter metadata the playground needs.
 *
 * The authority is `packages/http-api/src/router.ts`, not this file and not
 * any document. Static routes are registered there as
 * `this.handlers.set("<METHOD>:<path>", ...)`; dynamic routes are matched by
 * prefix in `handleRequest` and appear here with `:param` placeholders.
 *
 * `packages/dashboard-web/src/lib/__tests__/api-catalog.test.ts` re-reads
 * router.ts and fails if a static route exists there but not here, so this
 * list cannot quietly fall behind the router. The dynamic half is guarded
 * more weakly; see that file.
 *
 * **Nothing guards the `query` arrays.** That test compares paths and methods
 * only, so a query name here can be wrong, missing, or name a parameter no
 * handler reads, and every suite still passes. When editing a handler's
 * parameters, edit its entry by hand.
 *
 * A handler's parameters are not all in the handler. Every endpoint that
 * calls `buildRequestFilters` (`packages/http-api/src/utils/query-filters.ts`)
 * also reads `accounts`, `models`, `apiKeys`, `status` and `projects` through
 * it, and those belong in the entry too: a caller building a request from
 * `GET /api/meta/routes` cannot see the helper. Conversely `bucket` is
 * derived from `range` inside `getRangeConfig` and is read from no query
 * string, so it belongs in no entry.
 */

export type ApiCategory =
	| "Accounts"
	| "Agents"
	| "API keys"
	| "Combos"
	| "Config"
	| "Debug"
	| "Insights"
	| "Logs"
	| "Maintenance"
	| "Meta"
	| "Models"
	| "OAuth"
	| "Projects"
	| "Requests"
	| "Search"
	| "Stats"
	| "System";

export interface ApiRoute {
	method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
	/** Path template. `:name` marks a path parameter the caller must fill. */
	path: string;
	category: ApiCategory;
	/** One line on what the route does. */
	summary: string;
	/**
	 * Server-Sent Events. The playground reads these incrementally and never
	 * waits for the response to finish.
	 */
	stream?: boolean;
	/**
	 * Irreversible, or disruptive enough that a mis-click costs real work.
	 * The playground makes the caller type CONFIRM before it fires.
	 */
	dangerous?: boolean;
	/**
	 * Shown above the body editor where the expected shape is not obvious
	 * from the path.
	 */
	bodyHint?: string;
	/** Query parameters the handler reads, for the query builder. */
	query?: string[];
	/**
	 * Shown as a warning on the route itself. Used for the routes whose name
	 * misdescribes them.
	 */
	note?: string;
}

/** A path parameter placeholder, e.g. `:id` in `/api/projects/:id`. */
export function pathParams(path: string): string[] {
	return path
		.split("/")
		.filter((segment) => segment.startsWith(":"))
		.map((segment) => segment.slice(1));
}

/** Substitute `:param` placeholders with caller-supplied values. */
export function fillPath(path: string, values: Record<string, string>): string {
	return path
		.split("/")
		.map((segment) =>
			segment.startsWith(":")
				? encodeURIComponent(values[segment.slice(1)] ?? "")
				: segment,
		)
		.join("/");
}

/** Every route is mutating unless it is a GET. */
export function isMutating(route: ApiRoute): boolean {
	return route.method !== "GET";
}

export const API_ROUTES: ApiRoute[] = [
	// ---------------------------------------------------------------- System
	{
		method: "GET",
		path: "/health",
		category: "System",
		summary: "Liveness of the proxy process itself.",
		note: "Not a check of account health. The only statically auth-exempt route.",
	},
	{
		method: "GET",
		path: "/api/system/info",
		category: "System",
		summary: "Host, runtime and build information.",
	},
	{
		method: "GET",
		path: "/api/version/check",
		category: "System",
		summary: "Latest published version. Auth-exempt, read-only.",
	},
	{
		method: "GET",
		path: "/api/version/status",
		category: "System",
		summary: "This build against upstream and the fork's own releases.",
		query: ["refresh"],
	},
	{
		method: "GET",
		path: "/api/storage",
		category: "System",
		summary: "Database and WAL size, plus the last integrity check.",
	},
	{
		method: "GET",
		path: "/api/service-status",
		category: "System",
		summary:
			"Claude service status, filtered to the components this proxy forwards to. Always 200.",
		query: ["refresh"],
	},
	{
		method: "POST",
		path: "/api/storage/integrity/check",
		category: "System",
		summary: "Run an integrity check over the database.",
		bodyHint: '{ "kind": "quick" | "full" }',
	},
	{
		method: "GET",
		path: "/api/aws/profiles",
		category: "System",
		summary: "AWS profiles available for Bedrock accounts.",
	},
	{
		method: "GET",
		path: "/api/workspaces",
		category: "System",
		summary: "Agent workspaces discovered on disk.",
	},

	// ----------------------------------------------------------------- Stats
	{
		method: "GET",
		path: "/api/stats",
		category: "Stats",
		summary: "Aggregate request statistics with per-account rows.",
		query: ["errorsSinceHours"],
	},
	{
		method: "POST",
		path: "/api/stats/reset",
		category: "Stats",
		summary: "Clear all accumulated statistics.",
		dangerous: true,
	},
	{
		method: "GET",
		path: "/api/analytics",
		category: "Stats",
		summary: "Time-bucketed analytics series.",
		query: [
			"range",
			"mode",
			"modelBreakdown",
			"accounts",
			"models",
			"apiKeys",
			"status",
			"projects",
		],
	},
	{
		method: "GET",
		path: "/api/analytics/models",
		category: "Stats",
		summary: "Per-model tokens, cost and counts. Uncapped.",
		query: [
			"range",
			"groupBy",
			"accounts",
			"models",
			"apiKeys",
			"status",
			"projects",
		],
	},
	{
		method: "GET",
		path: "/api/usage-history",
		category: "Stats",
		summary: "Token and cost usage over time.",
		// `account` is required: the handler returns 400 without it
		// (`packages/http-api/src/handlers/usage-history.ts:22-26`).
		query: ["range", "account", "window"],
	},
	{
		method: "GET",
		path: "/api/routing/observations",
		category: "Stats",
		summary: "What the load balancer observed when routing.",
	},

	// -------------------------------------------------------------- Accounts
	{
		method: "GET",
		path: "/api/accounts",
		category: "Accounts",
		summary: "Every configured account with its live state.",
	},
	{
		method: "POST",
		path: "/api/accounts",
		category: "Accounts",
		summary: "Add an account (generic entry point).",
		bodyHint: "Provider-specific. See the per-provider routes below.",
	},
	{
		method: "POST",
		path: "/api/accounts/zai",
		category: "Accounts",
		summary: "Add a Z.ai account.",
	},
	{
		method: "POST",
		path: "/api/accounts/minimax",
		category: "Accounts",
		summary: "Add a MiniMax account.",
	},
	{
		method: "POST",
		path: "/api/accounts/deepseek",
		category: "Accounts",
		summary: "Add a DeepSeek account.",
	},
	{
		method: "POST",
		path: "/api/accounts/vertex-ai",
		category: "Accounts",
		summary: "Add a Google Vertex AI account.",
	},
	{
		method: "POST",
		path: "/api/accounts/bedrock",
		category: "Accounts",
		summary: "Add an AWS Bedrock account.",
	},
	{
		method: "POST",
		path: "/api/accounts/alibaba-coding-plan",
		category: "Accounts",
		summary: "Add an Alibaba coding-plan account.",
	},
	{
		method: "POST",
		path: "/api/accounts/kilo",
		category: "Accounts",
		summary: "Add a Kilo account.",
	},
	{
		method: "POST",
		path: "/api/accounts/openrouter",
		category: "Accounts",
		summary: "Add an OpenRouter account.",
	},
	{
		method: "POST",
		path: "/api/accounts/nanogpt",
		category: "Accounts",
		summary: "Add a NanoGPT account.",
	},
	{
		method: "POST",
		path: "/api/accounts/anthropic-compatible",
		category: "Accounts",
		summary: "Add an Anthropic-compatible endpoint.",
	},
	{
		method: "POST",
		path: "/api/accounts/ollama",
		category: "Accounts",
		summary: "Add a local Ollama account.",
	},
	{
		method: "POST",
		path: "/api/accounts/ollama-cloud",
		category: "Accounts",
		summary: "Add an Ollama Cloud account.",
	},
	{
		method: "POST",
		path: "/api/accounts/openai-compatible",
		category: "Accounts",
		summary: "Add an OpenAI-compatible endpoint.",
	},
	{
		method: "POST",
		path: "/api/accounts/meta",
		category: "Accounts",
		summary: "Add a Meta account.",
	},
	{
		method: "PATCH",
		path: "/api/accounts/:accountId",
		category: "Accounts",
		summary:
			"Update an account's provider settings and subscription renewal day.",
	},
	{
		method: "DELETE",
		path: "/api/accounts/:accountId",
		category: "Accounts",
		summary: "Remove an account and its stored credentials.",
		dangerous: true,
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/pause",
		category: "Accounts",
		summary: "Stop routing new requests to this account.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/resume",
		category: "Accounts",
		summary: "Resume routing to a paused account.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/reload",
		category: "Accounts",
		summary: "Reload the account's stored configuration.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/refresh-usage",
		category: "Accounts",
		summary: "Force a usage poll and token refresh.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/force-reset-rate-limit",
		category: "Accounts",
		summary: "Clear a recorded rate limit before it expires.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/rename",
		category: "Accounts",
		summary: "Rename an account.",
		bodyHint: '{ "name": "new-name" }',
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/priority",
		category: "Accounts",
		summary: "Set the account's routing priority.",
		bodyHint: '{ "priority": 0 }',
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/auto-fallback",
		category: "Accounts",
		summary: "Toggle automatic fallback for this account.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/auto-pause-on-overage",
		category: "Accounts",
		summary: "Toggle auto-pause when the account goes over quota.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/peak-hours-pause",
		category: "Accounts",
		summary: "Toggle peak-hours pausing. Z.ai accounts only.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/billing-type",
		category: "Accounts",
		summary: "Set the account's billing type.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/night-window",
		category: "Accounts",
		summary: "Toggle the provider night window (off-peak completion tier).",
		bodyHint: '{ "enabled": true }',
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/plan-price",
		category: "Accounts",
		summary: "Set the account's monthly plan price, for cost tracking.",
		bodyHint: '{ "planMonthlyUsd": 200 } (null clears it)',
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/auto-refresh",
		category: "Accounts",
		summary: "Toggle automatic token refresh.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/custom-endpoint",
		category: "Accounts",
		summary: "Point the account at a custom base URL.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/model-mappings",
		category: "Accounts",
		summary: "Replace the account's model mappings.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/request-transformer",
		category: "Accounts",
		summary: "Set the account's request transformer.",
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/usage-pause-thresholds",
		category: "Accounts",
		summary:
			"Set when the account pauses itself on each of its 5-hour and weekly usage windows: at a usage percentage, while the window's reset is still at least some time away, or both, each window switchable on its own.",
		bodyHint:
			'{ "fiveHour": { "enabled": true, "percent": 80, "minResetRemainingMs": 7200000 }, "weekly": { "enabled": false, "percent": null, "minResetRemainingMs": null } }',
	},
	{
		method: "POST",
		path: "/api/accounts/:accountId/model-fallbacks",
		category: "Accounts",
		summary: "Replace the account's model fallbacks.",
	},
	{
		method: "GET",
		path: "/api/token-health",
		category: "Accounts",
		summary: "OAuth token expiry across all accounts.",
	},
	{
		method: "GET",
		path: "/api/token-health/reauth-needed",
		category: "Accounts",
		summary: "Accounts whose tokens need re-authentication.",
	},
	{
		method: "GET",
		path: "/api/token-health/account/:accountName",
		category: "Accounts",
		summary: "OAuth token health for one account, by name.",
	},
	{
		method: "GET",
		path: "/api/sessions/:sessionId/account",
		category: "Accounts",
		summary: "Which account served a session. Auth-exempt, GET only.",
	},

	// ----------------------------------------------------------------- OAuth
	{
		method: "POST",
		path: "/api/oauth/init",
		category: "OAuth",
		summary: "Begin an OAuth flow and get the authorize URL.",
	},
	{
		method: "POST",
		path: "/api/oauth/callback",
		category: "OAuth",
		summary: "Exchange an OAuth code for stored tokens.",
	},
	{
		method: "POST",
		path: "/api/oauth/qwen/init",
		category: "OAuth",
		summary: "Begin the Qwen device flow.",
	},
	{
		method: "POST",
		path: "/api/oauth/qwen/reauth",
		category: "OAuth",
		summary: "Re-authenticate an existing Qwen account.",
	},
	{
		method: "GET",
		path: "/api/oauth/qwen/status/:sessionId",
		category: "OAuth",
		summary: "Poll a Qwen device-flow session. Auth-exempt, read-only.",
	},
	{
		method: "POST",
		path: "/api/oauth/codex/init",
		category: "OAuth",
		summary: "Begin the Codex device flow.",
	},
	{
		method: "POST",
		path: "/api/oauth/codex/reauth",
		category: "OAuth",
		summary: "Re-authenticate an existing Codex account.",
	},
	{
		method: "GET",
		path: "/api/oauth/codex/status/:sessionId",
		category: "OAuth",
		summary: "Poll a Codex device-flow session. Auth-exempt, read-only.",
	},
	{
		method: "POST",
		path: "/api/oauth/codebuddy/init",
		category: "OAuth",
		summary: "Begin the CodeBuddy device flow.",
	},
	{
		method: "POST",
		path: "/api/oauth/codebuddy/reauth",
		category: "OAuth",
		summary: "Re-authenticate an existing CodeBuddy account.",
	},
	{
		method: "GET",
		path: "/api/oauth/codebuddy/status/:sessionId",
		category: "OAuth",
		summary: "Poll a CodeBuddy device-flow session. Auth-exempt, read-only.",
	},
	{
		method: "POST",
		path: "/api/oauth/anthropic/reauth/init",
		category: "OAuth",
		summary: "Begin Anthropic re-authentication.",
	},
	{
		method: "POST",
		path: "/api/oauth/anthropic/reauth/callback",
		category: "OAuth",
		summary: "Complete Anthropic re-authentication.",
	},

	// -------------------------------------------------------------- Requests
	{
		method: "GET",
		path: "/api/requests",
		category: "Requests",
		summary: "Recent requests, newest first.",
		query: ["limit", "offset", "accountId", "projectId", "model", "status"],
	},
	{
		method: "GET",
		path: "/api/requests/detail",
		category: "Requests",
		summary: "Requests with their full metadata.",
		query: ["limit", "offset"],
	},
	{
		method: "GET",
		path: "/api/requests/payload/:requestId",
		category: "Requests",
		summary: "Stored request and response payload for one request.",
	},
	{
		method: "GET",
		path: "/api/requests/stream",
		category: "Requests",
		summary: "Live request events.",
		stream: true,
	},

	// ------------------------------------------------------------------ Logs
	{
		method: "GET",
		path: "/api/logs/history",
		category: "Logs",
		summary: "Buffered recent log lines.",
	},
	{
		method: "GET",
		path: "/api/logs/stream",
		category: "Logs",
		summary: "Live application logs.",
		stream: true,
	},
	{
		method: "POST",
		path: "/api/logs/stream/token",
		category: "Logs",
		summary:
			"Mint a short-lived stream token. Handled inline in handleRequest, not via the handlers map.",
	},

	// ---------------------------------------------------------------- Config
	{
		method: "GET",
		path: "/api/config",
		category: "Config",
		summary: "The whole runtime configuration.",
	},
	{
		method: "GET",
		path: "/api/strategies",
		category: "Config",
		summary: "Load-balancing strategies available.",
	},
	{
		method: "GET",
		path: "/api/config/strategy",
		category: "Config",
		summary: "The active load-balancing strategy.",
	},
	{
		method: "POST",
		path: "/api/config/strategy",
		category: "Config",
		summary: "Set the load-balancing strategy.",
		bodyHint: '{ "strategy": "session" }',
	},
	{
		method: "GET",
		path: "/api/config/model",
		category: "Config",
		summary: "The default model.",
	},
	{
		method: "POST",
		path: "/api/config/model",
		category: "Config",
		summary: "Set the default model.",
	},
	{
		method: "GET",
		path: "/api/config/retention",
		category: "Config",
		summary: "How long request rows are kept.",
	},
	{
		method: "POST",
		path: "/api/config/retention",
		category: "Config",
		summary: "Set the retention window.",
	},
	{
		method: "GET",
		path: "/api/config/request-storage",
		category: "Config",
		summary:
			"The headers-only and store_payloads switches, and what each request's payload row persists as a result.",
	},
	{
		method: "POST",
		path: "/api/config/request-storage",
		category: "Config",
		summary:
			"Turn headers-only storage on or off: headers kept, bodies dropped.",
	},
	{
		method: "GET",
		path: "/api/config/keepalive",
		category: "Config",
		summary: "Cache keep-alive settings.",
	},
	{
		method: "POST",
		path: "/api/config/keepalive",
		category: "Config",
		summary: "Change cache keep-alive settings.",
	},
	{
		method: "GET",
		path: "/api/config/cache-ttl",
		category: "Config",
		summary: "Prompt cache TTL.",
	},
	{
		method: "POST",
		path: "/api/config/cache-ttl",
		category: "Config",
		summary: "Set the prompt cache TTL.",
	},
	{
		method: "GET",
		path: "/api/config/usage-throttling",
		category: "Config",
		summary: "Usage throttling settings.",
	},
	{
		method: "POST",
		path: "/api/config/usage-throttling",
		category: "Config",
		summary: "Change usage throttling.",
	},
	{
		method: "GET",
		path: "/api/config/postgres",
		category: "Config",
		summary: "Postgres connection settings. The password is never returned.",
	},
	{
		method: "POST",
		path: "/api/config/postgres",
		category: "Config",
		summary: "Set Postgres connection settings.",
		bodyHint:
			"Carries pg_password. The playground never logs a request body — see the PR body.",
	},
	{
		method: "GET",
		path: "/api/config/provider-model-defaults",
		category: "Config",
		summary: "Per-provider default models.",
	},
	{
		method: "POST",
		path: "/api/config/provider-model-defaults",
		category: "Config",
		summary: "Set per-provider default models.",
	},
	{
		method: "GET",
		path: "/api/openai-gateways",
		category: "Config",
		summary:
			"Named OpenAI-compatible gateways, each with its /v1/gateways/<name> base path, plus stored entries skipped as invalid: `errors` as messages and `invalid` as { name, error } by the stored key DELETE takes.",
	},
	{
		method: "PUT",
		path: "/api/openai-gateways/:name",
		category: "Config",
		summary: "Create or replace one named gateway.",
		bodyHint: '{"exclude_providers": ["anthropic-oauth"], "description": ""}',
	},
	{
		method: "DELETE",
		path: "/api/openai-gateways/:name",
		category: "Config",
		summary: "Delete one named gateway.",
		dangerous: true,
	},
	{
		method: "GET",
		path: "/api/claude-code-endpoints",
		category: "Config",
		summary:
			"Claude Code project endpoints, each a name mapped to a host directory and served at /<name>/v1, plus stored entries skipped as invalid: `errors` as messages and `invalid` as { name, error } by the stored key DELETE takes.",
	},
	{
		method: "GET",
		path: "/api/claude-code-endpoints/:name",
		category: "Config",
		summary:
			"One Claude Code project endpoint with its base path and whether its directory exists.",
	},
	{
		method: "PUT",
		path: "/api/claude-code-endpoints/:name",
		category: "Config",
		summary:
			"Create or replace one Claude Code project endpoint. The directory must exist; a name held by an OpenAI gateway is refused with 409.",
		bodyHint:
			'{"directory": "/abs/path/to/project", "models": ["default", "sonnet"], "permission_mode": "bypassPermissions", "max_concurrency": 2}',
	},
	{
		method: "DELETE",
		path: "/api/claude-code-endpoints/:name",
		category: "Config",
		summary: "Delete one Claude Code project endpoint.",
		dangerous: true,
	},
	{
		method: "GET",
		path: "/api/config/model-capacity-routing",
		category: "Config",
		summary: "Whether routing considers model capacity.",
	},
	{
		method: "POST",
		path: "/api/config/model-capacity-routing",
		category: "Config",
		summary: "Toggle model-capacity routing.",
	},
	{
		method: "GET",
		path: "/api/config/combos-enabled",
		category: "Config",
		summary: "Whether combos are enabled.",
	},
	{
		method: "POST",
		path: "/api/config/combos-enabled",
		category: "Config",
		summary: "Enable or disable combos.",
	},
	{
		method: "GET",
		path: "/api/config/combo-session-fallback",
		category: "Config",
		summary: "Combo session fallback behaviour.",
	},
	{
		method: "POST",
		path: "/api/config/combo-session-fallback",
		category: "Config",
		summary: "Set combo session fallback behaviour.",
	},
	{
		method: "GET",
		path: "/api/config/force-account-model",
		category: "Config",
		summary: "Whether an account's model overrides the request's.",
	},
	{
		method: "POST",
		path: "/api/config/force-account-model",
		category: "Config",
		summary: "Toggle account model forcing.",
	},
	{
		method: "GET",
		path: "/api/config/use-extra-usage",
		category: "Config",
		summary:
			"Whether a spent plan window may keep serving on Anthropic extra usage.",
	},
	{
		method: "POST",
		path: "/api/config/use-extra-usage",
		category: "Config",
		summary: "Toggle serving past a spent plan window on extra usage.",
	},
	{
		method: "GET",
		path: "/api/config/reasoning-efforts",
		category: "Config",
		summary:
			"The per-model reasoning-effort capability overrides, and where they come from.",
	},
	{
		method: "POST",
		path: "/api/config/reasoning-efforts",
		category: "Config",
		summary: "Replace the per-model reasoning-effort capability overrides.",
		bodyHint: '{ "overrides": { "<model>": ["low", "medium", "high"] } }',
	},
	{
		method: "GET",
		path: "/api/config/cost-tracking",
		category: "Config",
		summary: "Whether cost tracking is on, and where the setting comes from.",
	},
	{
		method: "POST",
		path: "/api/config/cost-tracking",
		category: "Config",
		summary: "Turn cost tracking on or off.",
		bodyHint: '{ "enabled": true }',
	},
	{
		method: "PUT",
		path: "/api/config/cost-tracking",
		category: "Config",
		summary: "Turn cost tracking on or off. Same as the POST.",
		bodyHint: '{ "enabled": true }',
	},
	{
		method: "POST",
		path: "/api/config/cost-tracking/reload",
		category: "Config",
		summary: "Re-read the cost-tracking setting from config. Answers 204.",
	},
	{
		method: "GET",
		path: "/api/config/github-token",
		category: "Config",
		summary: "Whether a GitHub token is stored. The token is never returned.",
	},
	{
		method: "POST",
		path: "/api/config/github-token",
		category: "Config",
		summary: "Store a GitHub token.",
		bodyHint:
			"Carries a credential. The playground never logs a request body — see the PR body.",
	},
	{
		method: "GET",
		path: "/api/config/upstream-maintainer",
		category: "Config",
		summary: "The upstream maintainer App's configuration.",
	},
	{
		method: "GET",
		path: "/api/config/credential-masking",
		category: "Config",
		summary: "Whether credential masking of stored and proxied payloads is on.",
	},
	{
		method: "POST",
		path: "/api/config/credential-masking",
		category: "Config",
		summary: "Turn credential masking on or off.",
		bodyHint: '{"enabled": true}',
	},
	{
		method: "GET",
		path: "/api/config/openobserve",
		category: "Config",
		summary: "OpenObserve settings. The token is never returned.",
	},
	{
		method: "POST",
		path: "/api/config/openobserve",
		category: "Config",
		summary: "Set OpenObserve settings.",
		bodyHint:
			"Carries openobserve_token. The playground never logs a request body — see the PR body.",
	},
	{
		method: "GET",
		path: "/api/config/retry",
		category: "Config",
		summary:
			"Upstream retry settings, the bounds the write enforces, and whether a restart is needed.",
	},
	{
		method: "POST",
		path: "/api/config/retry",
		category: "Config",
		summary:
			"Set retry_attempts, retry_delay_ms and retry_backoff. Out-of-range values are rejected.",
	},

	// ----------------------------------------------------------- Maintenance
	{
		method: "POST",
		path: "/api/admin/restart",
		category: "Maintenance",
		summary: "Restart the server process.",
		dangerous: true,
	},
	{
		method: "POST",
		path: "/api/admin/self-update",
		category: "Maintenance",
		summary: "Download and install a new version, then restart.",
		dangerous: true,
	},
	{
		method: "POST",
		path: "/api/maintenance/cleanup",
		category: "Maintenance",
		summary: "Delete rows past the retention window.",
		dangerous: true,
	},
	{
		method: "POST",
		path: "/api/upstream/sync-dispatch",
		category: "Maintenance",
		summary: "Trigger an upstream sync run on GitHub.",
		dangerous: true,
	},

	// -------------------------------------------------------------- Insights
	{
		method: "GET",
		path: "/api/insights/cache",
		category: "Insights",
		summary: "Prompt cache hit rates and savings.",
		query: [
			"range",
			"threshold",
			"accounts",
			"models",
			"apiKeys",
			"status",
			"projects",
		],
	},
	{
		method: "GET",
		path: "/api/insights/anomalies",
		category: "Insights",
		summary: "Detected anomalies in traffic or cost.",
		query: [
			"range",
			"zScoreThreshold",
			"minBaselineRequests",
			"loopWindowMinutes",
			"loopMinRequests",
			"loopSimilarityTolerance",
			"misroutingMaxTotalTokens",
			"misroutingMinOutputRateUsd",
			"misroutingMinRequests",
			"maxEventsPerDetector",
			"accounts",
			"models",
			"apiKeys",
			"status",
			"projects",
		],
	},
	{
		method: "GET",
		path: "/api/insights/context",
		category: "Insights",
		summary: "Context-window pressure across requests.",
		query: [
			"range",
			"limit",
			"topContributors",
			"sessionGapMinutes",
			"accounts",
			"models",
			"apiKeys",
			"status",
			"projects",
		],
	},
	{
		method: "GET",
		path: "/api/insights/alerts",
		category: "Insights",
		summary: "Raised alerts and the unacknowledged count.",
		query: ["limit"],
	},
	{
		method: "POST",
		path: "/api/insights/alerts",
		category: "Insights",
		summary: "Update the alert configuration.",
	},
	{
		method: "GET",
		path: "/api/insights/alerts/config",
		category: "Insights",
		summary: "The current alert thresholds.",
	},
	{
		method: "POST",
		path: "/api/insights/alerts/acknowledge-all",
		category: "Insights",
		summary: "Acknowledge every outstanding alert.",
	},
	{
		method: "POST",
		path: "/api/insights/alerts/:alertId",
		category: "Insights",
		summary: "Acknowledge one alert by id.",
	},
	{
		method: "GET",
		path: "/api/insights/alerts/stream",
		category: "Insights",
		summary: "Live alert events.",
		stream: true,
	},

	// ---------------------------------------------------------------- Agents
	{
		method: "GET",
		path: "/api/agents",
		category: "Agents",
		summary: "Agents from every workspace, global and plugin source.",
	},
	{
		method: "PATCH",
		path: "/api/agents/:agentId",
		category: "Agents",
		summary: "Update one agent.",
	},
	{
		method: "POST",
		path: "/api/agents/:agentId/preference",
		category: "Agents",
		summary: "Pin a model preference for one agent.",
		bodyHint: '{ "model": "claude-opus-5" }',
	},
	{
		method: "DELETE",
		path: "/api/agents/:agentId/preference",
		category: "Agents",
		summary: "Revert the agent to its frontmatter default.",
	},
	{
		method: "POST",
		path: "/api/agents/bulk-preference",
		category: "Agents",
		summary: "Set a model preference across many agents at once.",
	},

	// -------------------------------------------------------------- API keys
	{
		method: "GET",
		path: "/api/api-keys",
		category: "API keys",
		summary: "Every API key, without its secret.",
	},
	{
		method: "POST",
		path: "/api/api-keys",
		category: "API keys",
		summary: "Generate a new API key. The secret is shown once.",
		bodyHint:
			'{ "name": "my-key", "role": "admin" | "api-only", "allowedModels"?: [..] | null, "allowedAccounts"?: [..] | null, "allowedProviders"?: [..] | null, "limitUsd"?: 5 }',
	},
	{
		method: "GET",
		path: "/api/api-keys/stats",
		category: "API keys",
		summary: "Per-key usage counters.",
	},
	{
		method: "GET",
		path: "/api/auth/session",
		category: "API keys",
		summary:
			"The calling key's id and whether it can manage keys. Handled inline in handleRequest.",
	},
	{
		method: "GET",
		path: "/api/api-keys/:keyIdOrName",
		category: "API keys",
		summary: "One key, without its secret.",
	},
	{
		method: "GET",
		path: "/api/api-keys/:keyIdOrName/usage",
		category: "API keys",
		summary:
			"One key's usage over a range. A non-admin key may read only its own.",
		query: ["range", "from", "to"],
		note: "from and to are read only when range is custom.",
	},
	{
		method: "GET",
		path: "/api/api-keys/:keyIdOrName/limits",
		category: "API keys",
		summary: "A key's spend limits and window mode. Requires an admin key.",
	},
	{
		method: "PUT",
		path: "/api/api-keys/:keyIdOrName/limits",
		category: "API keys",
		summary: "Replace a key's spend limits. Requires an admin key.",
		bodyHint:
			'{ "mode": "calendar" | "rolling", "limits": [{ "window": "day", "usd": 5, "scopeModel"?: "opus" }] }',
	},
	{
		method: "PATCH",
		path: "/api/api-keys/:keyIdOrName/routing",
		category: "API keys",
		summary: "Set a key's per-family combo overrides. Requires an admin key.",
		bodyHint: '{ "familyComboOverrides": { "<family>": "<comboId>" } | null }',
	},
	{
		method: "PATCH",
		path: "/api/api-keys/:keyIdOrName/restrictions",
		category: "API keys",
		summary:
			"Set which accounts, models and providers a key may use. Requires an admin key.",
		bodyHint:
			'{ "allowedAccounts": [..] | null, "allowedModels": [..] | null, "allowedProviders": [..] | null }',
	},
	{
		method: "PATCH",
		path: "/api/api-keys/:keyIdOrName/limit",
		category: "API keys",
		summary: "Set or clear a key's single spend limit. Requires an admin key.",
		bodyHint:
			'{ "limitUsd": 5 | null, "limitWindow"?: ..., "limitEnforce"?: ... }',
	},
	{
		method: "POST",
		path: "/api/api-keys/:keyIdOrName/reset-spend",
		category: "API keys",
		summary:
			"Reset spend against a key's limits, keeping the limits and history. Requires an admin key.",
		dangerous: true,
	},
	{
		method: "POST",
		path: "/api/api-keys/:keyIdOrName/reload-spend",
		category: "API keys",
		summary:
			"Re-read a key's persisted spend reset into the running server. Requires an admin key.",
	},
	{
		method: "PATCH",
		path: "/api/api-keys/:keyIdOrName/role",
		category: "API keys",
		summary: "Change a key's role. Requires an admin key.",
		bodyHint: '{ "role": "admin" | "api-only" }',
	},
	{
		method: "POST",
		path: "/api/api-keys/:keyIdOrName/disable",
		category: "API keys",
		summary: "Disable a key without deleting it.",
	},
	{
		method: "POST",
		path: "/api/api-keys/:keyIdOrName/enable",
		category: "API keys",
		summary: "Re-enable a disabled key.",
	},
	{
		method: "DELETE",
		path: "/api/api-keys/:keyIdOrName",
		category: "API keys",
		summary: "Delete a key permanently.",
		dangerous: true,
	},

	// -------------------------------------------------------------- Projects
	{
		method: "GET",
		path: "/api/projects",
		category: "Projects",
		summary: "Projects, optionally as a tree.",
		query: ["tree"],
	},
	{
		method: "POST",
		path: "/api/projects",
		category: "Projects",
		summary: "Create a project.",
	},
	{
		method: "POST",
		path: "/api/projects/discover",
		category: "Projects",
		summary: "Scan disk for projects and worktrees.",
	},
	{
		method: "GET",
		path: "/api/projects/:projectId",
		category: "Projects",
		summary: "One project.",
	},
	{
		method: "PATCH",
		path: "/api/projects/:projectId",
		category: "Projects",
		summary: "Update a project.",
	},
	{
		method: "DELETE",
		path: "/api/projects/:projectId",
		category: "Projects",
		summary: "Delete a project.",
		dangerous: true,
	},
	{
		method: "GET",
		path: "/api/worktree-rules",
		category: "Projects",
		summary: "Rules that map worktree paths to projects.",
	},
	{
		method: "POST",
		path: "/api/worktree-rules",
		category: "Projects",
		summary: "Create a worktree rule.",
	},
	{
		method: "POST",
		path: "/api/worktree-rules/test",
		category: "Projects",
		summary: "Test a rule against a path without saving it.",
		bodyHint: '{ "pattern": "...", "path": "/Users/..." }',
	},
	{
		method: "PATCH",
		path: "/api/worktree-rules/:ruleId",
		category: "Projects",
		summary: "Update a worktree rule.",
	},
	{
		method: "DELETE",
		path: "/api/worktree-rules/:ruleId",
		category: "Projects",
		summary: "Delete a worktree rule.",
	},

	// ---------------------------------------------------------------- Search
	{
		method: "GET",
		path: "/api/web-search/settings",
		category: "Search",
		summary:
			"The web search master switch, result size cap and bypass header flag.",
	},
	{
		method: "PATCH",
		path: "/api/web-search/settings",
		category: "Search",
		summary: "Change any of the three web search settings.",
		bodyHint:
			'{"enabled": true, "maxResultChars": 20000, "bypassHeader": false}',
	},
	{
		method: "GET",
		path: "/api/search-providers",
		category: "Search",
		summary: "Every configured web search provider, API keys masked.",
	},
	{
		method: "POST",
		path: "/api/search-providers",
		category: "Search",
		summary: "Add a web search provider.",
		bodyHint: '{"provider": "tavily", "label": "Tavily", "apiKey": "..."}',
	},
	{
		method: "GET",
		path: "/api/search-providers/meta",
		category: "Search",
		summary: "The catalog of provider kinds and their config fields.",
	},
	{
		method: "PATCH",
		path: "/api/search-providers/free-tier",
		category: "Search",
		summary: "Turn every keyless free-tier search provider on or off at once.",
		bodyHint: '{"enabled": true}',
	},
	{
		method: "GET",
		path: "/api/web-tool-calls",
		category: "Search",
		summary: "Recent web search and fetch tool calls served locally.",
		query: ["limit", "status", "since", "providerKind"],
	},
	{
		method: "GET",
		path: "/api/web-tool-calls/summary",
		category: "Search",
		summary: "Web tool call counts and outcomes over a time window.",
		query: ["hours"],
	},
	{
		method: "GET",
		path: "/api/search-providers/:id",
		category: "Search",
		summary: "One search provider, API key masked.",
	},
	{
		method: "PATCH",
		path: "/api/search-providers/:id",
		category: "Search",
		summary: "Update a search provider. Omit apiKey to keep the stored key.",
	},
	{
		method: "DELETE",
		path: "/api/search-providers/:id",
		category: "Search",
		summary: "Delete a search provider.",
		dangerous: true,
	},
	{
		method: "POST",
		path: "/api/search-providers/:id/test",
		category: "Search",
		summary: "Send one test query through the provider and report its latency.",
		note: "Calls the provider's real API with the stored key.",
	},
	{
		method: "POST",
		path: "/api/search-providers/:id/reorder",
		category: "Search",
		summary: "Set a search provider's routing priority.",
		bodyHint: '{"priority": 1}',
	},

	// ---------------------------------------------------------------- Combos
	{
		method: "GET",
		path: "/api/combos",
		category: "Combos",
		summary: "Every combo with its slots.",
	},
	{
		method: "GET",
		path: "/api/combos/flow",
		category: "Combos",
		summary:
			"Recent routing flow through each combo: assignments, per-slot stats and errors.",
	},
	{
		method: "POST",
		path: "/api/combos",
		category: "Combos",
		summary: "Create a combo.",
	},
	{
		method: "GET",
		path: "/api/combos/:comboId",
		category: "Combos",
		summary: "One combo.",
	},
	{
		method: "PUT",
		path: "/api/combos/:comboId",
		category: "Combos",
		summary: "Replace a combo.",
	},
	{
		method: "DELETE",
		path: "/api/combos/:comboId",
		category: "Combos",
		summary: "Delete a combo.",
		dangerous: true,
	},
	{
		method: "POST",
		path: "/api/combos/:comboId/slots",
		category: "Combos",
		summary: "Add a slot to a combo.",
	},
	{
		method: "PUT",
		path: "/api/combos/:comboId/slots/reorder",
		category: "Combos",
		summary: "Reorder a combo's slots.",
	},
	{
		method: "PUT",
		path: "/api/combos/:comboId/slots/:slotId",
		category: "Combos",
		summary: "Update one slot.",
	},
	{
		method: "DELETE",
		path: "/api/combos/:comboId/slots/:slotId",
		category: "Combos",
		summary: "Remove one slot.",
	},
	{
		method: "GET",
		path: "/api/families",
		category: "Combos",
		summary: "Model families and their combo assignments.",
	},
	{
		method: "PUT",
		path: "/api/families/:family",
		category: "Combos",
		summary: "Assign a combo to a model family.",
	},

	// ---------------------------------------------------------------- Models
	{
		method: "GET",
		path: "/api/models",
		category: "Models",
		summary: "The model catalog.",
		query: ["provider", "refresh"],
	},
	{
		method: "GET",
		path: "/api/model-prices",
		category: "Models",
		summary: "Per-model token prices, per million tokens in USD.",
	},
	{
		method: "POST",
		path: "/api/models/refresh",
		category: "Models",
		summary: "Re-fetch the catalog from every provider.",
	},
	{
		method: "POST",
		path: "/api/models/preview",
		category: "Models",
		summary: "Preview how a model string resolves, without routing.",
	},

	// ------------------------------------------------------------------ Meta
	{
		method: "GET",
		path: "/api/meta/routes",
		category: "Meta",
		summary: "This catalog, served by the server itself.",
		note: "Dynamic routes are returned with their `:param` placeholders intact, exactly as they appear here.",
	},

	// ----------------------------------------------------------------- Debug
	{
		method: "GET",
		path: "/api/debug/heap",
		category: "Debug",
		summary: "V8 heap statistics.",
	},
	{
		method: "GET",
		path: "/api/debug/rss",
		category: "Debug",
		summary: "Resident set size of the process.",
	},
	{
		method: "GET",
		path: "/api/debug/snapshot",
		category: "Debug",
		summary: "Write a heap snapshot.",
		note: "The response can be very large. The playground shows headers and a size instead of the body.",
	},
];

export const API_CATEGORIES: ApiCategory[] = [
	"System",
	"Stats",
	"Accounts",
	"OAuth",
	"Requests",
	"Logs",
	"Config",
	"Maintenance",
	"Insights",
	"Agents",
	"API keys",
	"Projects",
	"Combos",
	"Models",
	"Search",
	"Meta",
	"Debug",
];
