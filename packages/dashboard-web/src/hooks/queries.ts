import { getModelDisplayName } from "@better-ccflare/core";
import type {
	AgentUpdatePayload,
	ApiKeyResponse,
	ClaudeCodeEndpointConfig,
	OpenAIGatewayConfig,
	Project,
	WorktreeRule,
} from "@better-ccflare/types";
import { COMMON_MODELS } from "@better-ccflare/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	api,
	type OpenObserveConfigUpdate,
	type RequestPayload,
	type RequestSummary,
	type RetryConfigUpdate,
} from "../api";
import { REFRESH_INTERVALS } from "../constants";
import { queryKeys } from "../lib/query-keys";
import { getRequestsSseSeq } from "./useRequestStream";

/**
 * Fetch a snapshot, retrying while SSE events arrive mid-fetch so the cache is
 * only ever replaced by a snapshot that already includes those events.
 */
export async function fetchStableSnapshot<T>(
	fetchSnapshot: () => Promise<T>,
	getSeq: () => number,
	maxAttempts: number,
): Promise<T> {
	let snapshot: T;
	let attempt = 0;
	do {
		const seq = getSeq();
		snapshot = await fetchSnapshot();
		attempt++;
		if (getSeq() === seq) break;
	} while (attempt < maxAttempts);
	return snapshot;
}

/**
 * Build a lightweight RequestPayload from a RequestSummary.
 *
 * The list view only needs metadata; full bodies (which can be ~256KB each)
 * are lazy-loaded by RequestDetailsModal and CopyButton via /api/requests/payload/:id.
 * `meta.bodiesOmitted` signals to consumers that the bodies must be hydrated.
 */
export function summaryToPlaceholder(summary: RequestSummary): RequestPayload {
	// `accountUsed` is the resolved account name when the JOIN succeeds, else
	// the raw account ID. We put it in accountName so the row renders the
	// friendly name; the ID-only fallback is rare (only after account deletion).
	const accountName = summary.accountUsed ?? undefined;
	return {
		id: summary.id,
		request: { headers: {}, body: null },
		response:
			summary.statusCode != null
				? { status: summary.statusCode, headers: {}, body: null }
				: null,
		...(summary.errorMessage != null ? { error: summary.errorMessage } : {}),
		meta: {
			...(accountName !== undefined ? { accountName } : {}),
			timestamp: new Date(summary.timestamp).getTime(),
			success: summary.success,
			path: summary.path,
			method: summary.method,
			...(summary.agentUsed !== undefined
				? { agentUsed: summary.agentUsed }
				: {}),
			// Server derives this from statusCode === 429 so the list view can
			// render the Rate Limited badge without lazy-loading the body.
			...(summary.rateLimited !== undefined
				? { rateLimited: summary.rateLimited }
				: {}),
			bodiesOmitted: true,
		},
	};
}

/**
 * Filtered Claude service status. The server-side poller keeps the snapshot
 * warm, so this only has to read it; per the convention in this file it does
 * not poll in a hidden tab.
 */
export function serviceStatusQueryOptions() {
	return {
		queryKey: queryKeys.serviceStatus(),
		queryFn: () => api.getServiceStatus(),
		staleTime: 60_000,
		refetchInterval: 120_000,
		refetchIntervalInBackground: false,
	};
}

export const useServiceStatus = () => {
	return useQuery(serviceStatusQueryOptions());
};

export const useStorageInfo = (refetchInterval?: number) => {
	return useQuery({
		queryKey: queryKeys.storage(),
		queryFn: () => api.getStorageInfo(),
		staleTime: 30_000,
		// Cadence boost while a probe is in flight: a full check on a
		// multi-GB DB takes 25–90s, and a fixed 60s poll could miss the
		// transition entirely. While `integrity_status === "running"` poll
		// every 5s so the dashboard surfaces completion within seconds of
		// the worker finishing. Idle steady-state stays at 60s.
		refetchInterval: (query) => {
			if (refetchInterval !== undefined) return refetchInterval;
			const data = query.state.data;
			if (data?.integrity_status === "running") return 5_000;
			return 60_000;
		},
		refetchIntervalInBackground: false,
	});
};

export const useTriggerIntegrityCheck = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (kind: "quick" | "full") => api.triggerIntegrityCheck(kind),
		onError: (error) => {
			// 409 (scheduler already running), network errors, etc. — surface
			// via console so a misbehaving on-demand trigger is visible in
			// devtools. The mutation's `error` field is also exposed by
			// useMutation, so the calling component (StorageIntegrityCard)
			// renders the message inline next to the buttons.
			console.error("Integrity check trigger failed:", error);
		},
		onSettled: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.storage() });
		},
	});
};

export interface AccountsQueryOptions {
	// Keep polling while the tab is in the background. Off for every normal
	// dashboard caller -- a hidden tab has no viewer, so the refetch is waste.
	// The kiosk view (KioskTab) turns it on, because a background tab IS the
	// normal state for an ambient display left on a spare monitor, and that is
	// exactly the state React Query stops polling in by default.
	//
	// Deliberately scoped to this one query. The global default is not flipped,
	// and the version-status query keeps refetchIntervalInBackground: false on
	// purpose (PR #71 / SB23-1790): it polls GitHub every 15 minutes, and a
	// background tab doing that is how a rate limit gets hit.
	backgroundRefresh?: boolean | undefined;
}

/**
 * Query options for the accounts list, as a pure value so the background-refresh
 * behaviour can be asserted directly rather than inferred from a running query.
 */
export function accountsQueryOptions(options?: AccountsQueryOptions) {
	return {
		queryKey: queryKeys.accounts(),
		queryFn: () => api.getAccounts(),
		staleTime: 20000, // Consider data fresh for 20 seconds
		refetchInterval: 60000, // Refresh every minute for usage data
		refetchIntervalInBackground: options?.backgroundRefresh ?? false,
		gcTime: 5 * 60 * 1000, // Keep in cache for 5 minutes
	};
}

export const useAccounts = (options?: AccountsQueryOptions) => {
	return useQuery(accountsQueryOptions(options));
};

export const useRoutingObservations = () => {
	return useQuery({
		queryKey: queryKeys.routingObservations(),
		queryFn: () => api.getRoutingObservations(),
		staleTime: 20000, // Consider data fresh for 20 seconds
		refetchInterval: 60000, // Same cadence as useAccounts -- both drive the pool cards
		refetchIntervalInBackground: false, // Don't refresh when tab is not focused
		gcTime: 5 * 60 * 1000, // Keep in cache for 5 minutes
	});
};

export const useAgents = () => {
	return useQuery({
		queryKey: queryKeys.agents(),
		queryFn: () => api.getAgents(),
		staleTime: 60000, // Consider data fresh for 1 minute
		refetchInterval: 60000, // Increase from 30 to 60 seconds
		refetchIntervalInBackground: false, // Don't refresh when tab is not focused
		gcTime: 10 * 60 * 1000, // Keep in cache for 10 minutes
	});
};

interface ApiKeysListResponse {
	success: boolean;
	data: ApiKeyResponse[];
	count: number;
}

/**
 * The one reader of queryKeys.apiKeys(). Every consumer goes through it so the
 * cache under that key always holds the same shape: ApiKeysTab used to keep a
 * second query on a bare ["api-keys"] key returning the whole envelope, which
 * meant two different shapes depending on which tab had loaded last.
 */
export const useApiKeys = (options?: { enabled?: boolean }) => {
	return useQuery({
		queryKey: queryKeys.apiKeys(),
		queryFn: async () => {
			const res = await api.get<ApiKeysListResponse>("/api/api-keys");
			return res.data ?? [];
		},
		enabled: options?.enabled ?? true,
		staleTime: 60000,
		gcTime: 5 * 60 * 1000,
	});
};

export const useStats = (
	refetchInterval?: number,
	errorsSinceHours?: number,
) => {
	return useQuery({
		queryKey: queryKeys.stats(errorsSinceHours),
		queryFn: () => api.getStats({ errorsSinceHours }),
		staleTime: 15000, // Consider data fresh for 15 seconds
		refetchInterval: refetchInterval ?? 30000, // Default to 30 seconds instead of 10
		refetchIntervalInBackground: false, // Don't refresh when tab is not focused
		gcTime: 5 * 60 * 1000, // Keep in cache for 5 minutes
	});
};

export const useAnalytics = (
	timeRange: string,
	filters: {
		accounts?: string[] | undefined;
		models?: string[] | undefined;
		projects?: string[] | undefined;
		apiKeys?: string[] | undefined;
		status?: "all" | "success" | "error" | undefined;
	},
	viewMode: "normal" | "cumulative",
	modelBreakdown?: boolean,
) => {
	const logger = {
		debug: (message: string, ...args: unknown[]) => {
			console.debug(`[Analytics Query] ${message}`, ...args);
		},
		error: (message: string, ...args: unknown[]) => {
			console.error(`[Analytics Query] ${message}`, ...args);
		},
	};

	return useQuery({
		queryKey: queryKeys.analytics(timeRange, filters, viewMode, modelBreakdown),
		queryFn: async () => {
			logger.debug(`Starting analytics query`, {
				timeRange,
				filters,
				viewMode,
				modelBreakdown,
				timestamp: new Date().toISOString(),
			});

			try {
				const result = await api.getAnalytics(
					timeRange,
					filters,
					viewMode,
					modelBreakdown,
				);
				logger.debug(`Analytics query completed successfully`, {
					timeRange,
					filters,
					viewMode,
					modelBreakdown,
					resultType: Array.isArray(result) ? "array" : "object",
					timestamp: new Date().toISOString(),
				});
				return result;
			} catch (error) {
				logger.error(`Analytics query failed`, {
					timeRange,
					filters,
					viewMode,
					modelBreakdown,
					error: error instanceof Error ? error.message : String(error),
					errorStack: error instanceof Error ? error.stack : undefined,
					timestamp: new Date().toISOString(),
				});
				throw error;
			}
		},
		staleTime: 45000,
		refetchInterval: 60000,
		refetchIntervalInBackground: false,
		gcTime: 15 * 60 * 1000,
		enabled: !!timeRange,
		retry: (failureCount, error) => {
			logger.debug(`Analytics query retry attempt ${failureCount + 1}`, {
				error: error instanceof Error ? error.message : String(error),
				willRetry: failureCount < 3, // Retry up to 3 times
				timestamp: new Date().toISOString(),
			});
			return failureCount < 3;
		},
	});
};

export const useCacheInsights = (timeRange: string, threshold?: number) => {
	return useQuery({
		queryKey: queryKeys.insightsCache(timeRange, threshold),
		queryFn: () => api.getCacheInsights(timeRange, threshold),
		staleTime: 45000,
		refetchInterval: 60000,
		refetchIntervalInBackground: false,
		gcTime: 15 * 60 * 1000,
		enabled: !!timeRange,
	});
};

export const useUsageHistory = (account: string, range: string) => {
	return useQuery({
		queryKey: queryKeys.usageHistory(account, range),
		queryFn: () => api.getUsageHistory(account, range),
		staleTime: 45000,
		refetchInterval: 60000,
		refetchIntervalInBackground: false,
		gcTime: 15 * 60 * 1000,
		enabled: !!account,
	});
};

/**
 * One key's usage over one window, for the API Key Usage page.
 *
 * Same cadence as useUsageHistory: this drives a chart-heavy page that an
 * operator leaves open, and the underlying query is index-served per key
 * rather than a scan, so a 60s refresh is cheap.
 */
export const useApiKeyUsage = (
	keyId: string,
	range: string,
	from?: string,
	to?: string,
) => {
	return useQuery({
		queryKey: queryKeys.apiKeyUsage(keyId, range, from, to),
		queryFn: () => api.getApiKeyUsage(keyId, range, from, to),
		staleTime: 45000,
		refetchInterval: 60000,
		refetchIntervalInBackground: false,
		gcTime: 15 * 60 * 1000,
		enabled: !!keyId && (range !== "custom" || (!!from && !!to)),
	});
};

export const useContextInsights = (timeRange: string) => {
	return useQuery({
		queryKey: queryKeys.insightsContext(timeRange),
		queryFn: () => api.getContextInsights(timeRange),
		staleTime: 45000,
		refetchInterval: 60000,
		refetchIntervalInBackground: false,
		gcTime: 15 * 60 * 1000,
		enabled: !!timeRange,
	});
};

export const useAnomalyInsights = (timeRange: string) => {
	return useQuery({
		queryKey: queryKeys.insightsAnomalies(timeRange),
		queryFn: () => api.getAnomalyInsights(timeRange),
		staleTime: 45000,
		refetchInterval: 60000,
		refetchIntervalInBackground: false,
		gcTime: 15 * 60 * 1000,
		enabled: !!timeRange,
	});
};

export const useRequests = (limit: number, from?: number, to?: number) => {
	return useQuery({
		queryKey: queryKeys.requests(limit, from, to),
		queryFn: async () => {
			// Fetch only the summary endpoint - it has everything the list view needs.
			// Full request/response bodies are lazy-loaded per row when needed
			// (modal open, copy-as-JSON) via /api/requests/payload/:id.
			const requestsSummary = await fetchStableSnapshot(
				() => api.getRequestsSummary(limit, from, to),
				getRequestsSseSeq,
				3,
			);
			const detailsMap = new Map(
				requestsSummary.map((summary) => [summary.id, summary]),
			);
			const requests: RequestPayload[] =
				requestsSummary.map(summaryToPlaceholder);
			return { requests, detailsMap };
		},
		// Per-range caches are not kept live by SSE (it only updates the active
		// key), so a reactivated range must refetch rather than reuse a snapshot.
		staleTime: 0,
		gcTime: 10 * 60 * 1000, // Keep in cache for 10 minutes
		// SSE is the source of live updates; the stream reconnects indefinitely
		// and refetches on reconnect, tab visibility and coming back online
		refetchInterval: false,
	});
};

export const useLogHistory = () => {
	return useQuery({
		queryKey: queryKeys.logHistory(),
		queryFn: () => api.getLogHistory(),
		// Live logs arrive over SSE; a refetch would overwrite them with a
		// full log-file read. Only (re)load history when the tab mounts.
		refetchInterval: false,
		refetchOnWindowFocus: false,
		staleTime: 0,
	});
};

export const useProjects = () => {
	return useQuery({
		queryKey: queryKeys.projects(),
		queryFn: () => api.getProjects(),
		staleTime: 2 * 60 * 1000, // Consider data fresh for 2 minutes
		gcTime: 10 * 60 * 1000, // Keep in cache for 10 minutes
	});
};

// Mutations
export const useRemoveAccount = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			id,
			name,
			confirmInput,
		}: {
			id: string;
			name: string;
			confirmInput: string;
		}) => api.removeAccount(id, name, confirmInput),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.accounts() });
		},
	});
};

export const useRenameAccount = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			accountId,
			newName,
		}: {
			accountId: string;
			newName: string;
		}) => api.renameAccount(accountId, newName),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.accounts() });
		},
	});
};

export const useResetStats = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => api.resetStats(),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.stats() });
		},
	});
};

/**
 * Sentinel select value for "remove the explicit preference" — routed to
 * DELETE /api/agents/:id/preference instead of the POST update (which
 * requires a concrete model). Deliberately not a valid model id.
 */
export const AGENT_DEFAULT_MODEL_SENTINEL = "__agent_default__";

export const useUpdateAgentPreference = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ agentId, model }: { agentId: string; model: string }) =>
			model === AGENT_DEFAULT_MODEL_SENTINEL
				? api.clearAgentPreference(agentId)
				: api.updateAgentPreference(agentId, model),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.agents() });
		},
	});
};

export const useDefaultAgentModel = () => {
	return useQuery({
		queryKey: queryKeys.defaultAgentModel(),
		queryFn: () => api.getDefaultAgentModel(),
		staleTime: 2 * 60 * 1000, // Consider data fresh for 2 minutes
		refetchInterval: 5 * 60 * 1000, // Poll every 5 minutes instead of 1
		refetchIntervalInBackground: false, // Don't refresh when tab is not focused
		gcTime: 30 * 60 * 1000, // Keep in cache for 30 minutes
	});
};

export const useSetDefaultAgentModel = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (model: string) => api.setDefaultAgentModel(model),
		onSuccess: () => {
			queryClient.invalidateQueries({
				queryKey: queryKeys.defaultAgentModel(),
			});
			queryClient.invalidateQueries({ queryKey: queryKeys.agents() });
		},
	});
};

export const useBulkUpdateAgentPreferences = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (model: string) => api.setBulkAgentPreferences(model),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.agents() });
		},
	});
};

export const useModels = () => {
	return useQuery({
		queryKey: queryKeys.models(),
		queryFn: () => api.getModels(),
		staleTime: 2 * 60 * 1000, // Consider data fresh for 2 minutes
		refetchInterval: 5 * 60 * 1000, // Poll every 5 minutes
		refetchIntervalInBackground: false,
		gcTime: 30 * 60 * 1000, // Keep in cache for 30 minutes
	});
};

/**
 * Model select options, sourced from the live Anthropic model catalog when
 * available. Falls back to the bundled static list while the catalog is
 * loading or if it comes back empty for any reason.
 */
export const useModelOptions = (): { id: string; displayName: string }[] => {
	const { data: modelCatalog } = useModels();

	return modelCatalog && modelCatalog.models.length > 0
		? modelCatalog.models.map((m) => ({
				id: m.id,
				displayName: m.displayName,
			}))
		: COMMON_MODELS.map((id) => ({
				id,
				displayName: getModelDisplayName(id),
			}));
};

export const useRefreshModels = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => api.refreshModels(),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.models() });
		},
	});
};

export const useUpdateAgent = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			id,
			payload,
		}: {
			id: string;
			payload: AgentUpdatePayload;
		}) => api.updateAgent(id, payload),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.agents() });
		},
	});
};

// Note: Clear logs functionality appears to be removed from the API

// Retention settings
export const useRetention = () => {
	return useQuery({
		queryKey: ["retention"],
		queryFn: () => api.getRetention(),
	});
};

export const useSetRetention = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (partial: {
			payloadDays?: number | undefined;
			requestDays?: number | undefined;
			storePayloads?: boolean | undefined;
		}) => api.setRetention(partial),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["retention"] });
			// request-storage reports `persists`, which store_payloads decides too.
			queryClient.invalidateQueries({ queryKey: ["request-storage"] });
		},
	});
};

export const useGithubTokenConfig = () => {
	return useQuery({
		queryKey: ["github-token-config"],
		queryFn: () => api.getGithubTokenConfig(),
	});
};

export const useSetGithubToken = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (token: string) => api.setGithubToken(token),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["github-token-config"] });
			// The widget reads the token per request, so the next status refresh
			// already uses it. Invalidate so the card stops showing the old error.
			queryClient.invalidateQueries({ queryKey: queryKeys.versionStatus() });
		},
	});
};

export const useOpenObserveConfig = () => {
	return useQuery({
		queryKey: ["openobserve-config"],
		queryFn: () => api.getOpenObserveConfig(),
	});
};

export const useSetOpenObserveConfig = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (settings: OpenObserveConfigUpdate) =>
			api.setOpenObserveConfig(settings),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["openobserve-config"] });
		},
	});
};

export const useRetryConfig = () => {
	return useQuery({
		queryKey: ["retry-config"],
		queryFn: () => api.getRetryConfig(),
	});
};

export const useSetRetryConfig = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (settings: RetryConfigUpdate) => api.setRetryConfig(settings),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["retry-config"] });
		},
	});
};

export const useClaudeCodeEndpoints = () => {
	return useQuery({
		queryKey: ["claude-code-endpoints"],
		queryFn: () => api.getClaudeCodeEndpoints(),
	});
};

export const useSaveClaudeCodeEndpoint = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			name,
			config,
		}: {
			name: string;
			config: ClaudeCodeEndpointConfig;
		}) => api.putClaudeCodeEndpoint(name, config),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["claude-code-endpoints"] });
		},
	});
};

export const useDeleteClaudeCodeEndpoint = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (name: string) => api.deleteClaudeCodeEndpoint(name),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["claude-code-endpoints"] });
		},
	});
};

export const useOpenAIGateways = () => {
	return useQuery({
		queryKey: ["openai-gateways"],
		queryFn: () => api.getOpenAIGateways(),
	});
};

export const useSaveOpenAIGateway = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			name,
			config,
		}: {
			name: string;
			config: OpenAIGatewayConfig;
		}) => api.putOpenAIGateway(name, config),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["openai-gateways"] });
		},
	});
};

export const useDeleteOpenAIGateway = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (name: string) => api.deleteOpenAIGateway(name),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["openai-gateways"] });
		},
	});
};

export const useRequestStorage = () => {
	return useQuery({
		queryKey: ["request-storage"],
		queryFn: () => api.getRequestStorage(),
	});
};

export const useSetRequestStorage = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (body: { headersOnly: boolean }) => api.setRequestStorage(body),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["request-storage"] });
		},
	});
};

export const useKeepaliveTtl = () => {
	return useQuery({
		queryKey: ["keepalive"],
		queryFn: () => api.getCacheKeepaliveTtl(),
	});
};

export const useSetKeepaliveTtl = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (body: { ttlMinutes: number }) =>
			api.setCacheKeepaliveTtl(body),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["keepalive"] });
		},
	});
};

export const useSystemCacheTtl = () => {
	return useQuery({
		queryKey: ["system-cache-ttl"],
		queryFn: () => api.getSystemCacheTtl(),
	});
};

export const useSetSystemCacheTtl = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (enabled: boolean) => api.setSystemCacheTtl(enabled),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["system-cache-ttl"] });
		},
	});
};

export const useUsageThrottling = () => {
	return useQuery({
		queryKey: ["usage-throttling"],
		queryFn: () => api.getUsageThrottling(),
	});
};

export const useSetUsageThrottling = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (settings: {
			fiveHourEnabled: boolean;
			weeklyEnabled: boolean;
		}) => api.setUsageThrottling(settings),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["usage-throttling"] });
			queryClient.invalidateQueries({ queryKey: queryKeys.accounts() });
		},
	});
};

export const useStrategy = () => {
	return useQuery({
		queryKey: ["strategy"],
		queryFn: () => api.getStrategy(),
	});
};

export const useSetStrategy = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (strategy: string) => api.setStrategy(strategy),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["strategy"] });
			queryClient.invalidateQueries({ queryKey: queryKeys.accounts() });
		},
	});
};

export const useModelCapacityRouting = () => {
	return useQuery({
		queryKey: ["model-capacity-routing"],
		queryFn: () => api.getModelCapacityRouting(),
	});
};

export const useSetModelCapacityRouting = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (mode: "off" | "exhausted") =>
			api.setModelCapacityRouting(mode),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["model-capacity-routing"] });
		},
	});
};

export const useCleanupNow = () => {
	return useMutation({
		mutationFn: () => api.cleanupNow(),
	});
};

// PostgreSQL configuration
export const usePostgresConfig = () => {
	return useQuery({
		queryKey: ["postgres-config"],
		queryFn: () => api.getPostgresConfig(),
	});
};

export const useSetPostgresConfig = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (body: {
			enabled?: boolean | undefined;
			host?: string | undefined;
			port?: number | undefined;
			database?: string | undefined;
			user?: string | undefined;
			password?: string | undefined;
			sslMode?: "disable" | "require" | "verify-ca" | "verify-full" | undefined;
		}) => api.setPostgresConfig(body),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["postgres-config"] });
		},
	});
};

export const useAdminRestart = () => {
	return useMutation({
		mutationFn: () => api.adminRestart(),
	});
};

export const useCombos = () => {
	return useQuery({
		queryKey: queryKeys.combos(),
		queryFn: () => api.getCombos(),
	});
};

/**
 * Family → combo → slot flow view with 24h stats (GET /api/combos/flow).
 *
 * The poll refreshes topology, stats and cooldown state only, and stops while
 * the tab is hidden. Live request rows are not this query's job: they stream
 * through the shared request SSE (useRequestStream/useRequests), so a quiet
 * system costs one small query set a minute and nothing when hidden.
 */
export const useComboFlow = () => {
	return useQuery({
		queryKey: queryKeys.comboFlow(),
		queryFn: () => api.getComboFlow(),
		staleTime: 20000,
		refetchInterval: REFRESH_INTERVALS.slow,
		refetchIntervalInBackground: false,
	});
};

export const useFamilies = () => {
	return useQuery({
		queryKey: queryKeys.families(),
		queryFn: () => api.getFamilies(),
	});
};

export const useCreateCombo = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (params: {
			name: string;
			description?: string | undefined;
			enabled?: boolean | undefined;
		}) => api.createCombo(params),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.combos() });
		},
	});
};

export const useAssignFamily = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (params: {
			family: string;
			comboId: string | null;
			enabled: boolean;
		}) => api.assignFamily(params),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.families() });
			queryClient.invalidateQueries({ queryKey: queryKeys.combos() });
		},
	});
};

export const useDeleteCombo = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => api.deleteCombo(id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.combos() });
		},
	});
};

export const useUpdateCombo = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (params: {
			id: string;
			name?: string | undefined;
			description?: string | undefined;
			enabled?: boolean | undefined;
		}) => api.updateCombo(params.id, params),
		onSuccess: (_data, { id }) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.combos() });
			// Refresh the detail cache too, or reopening the edit dialog seeds
			// the pre-save name/description and a second save reverts the edit.
			queryClient.invalidateQueries({ queryKey: ["combo", id] });
		},
	});
};

export const useGetCombo = (id: string | null) => {
	return useQuery({
		queryKey: ["combo", id],
		// biome-ignore lint/style/noNonNullAssertion: queryFn only runs when `enabled: !!id` is true, so id is guaranteed non-null here — TS can't see the enabled/queryFn connection.
		queryFn: () => api.getCombo(id!),
		enabled: !!id,
		// Cadence boost while a slot is cooling: the cooldown deadline is held
		// in proxy memory and only reaches the client through this endpoint, so
		// a slot would otherwise keep showing "Cooling" after it returned (and
		// stay missing a badge when it newly cooled) until the next refetch.
		// Poll every 10s while any slot's deadline is in the future; idle
		// otherwise (the normal staleTime rules apply).
		refetchInterval: (query) => {
			const slots = query.state.data?.combo.slots;
			if (!slots) return false;
			const now = Date.now();
			return slots.some(
				(s) => s.cooldown_until !== null && s.cooldown_until > now,
			)
				? 10_000
				: false;
		},
	});
};

export const useAddComboSlot = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			comboId,
			params,
		}: {
			comboId: string;
			params: { account_id: string; model: string; enabled?: boolean };
		}) => api.addComboSlot(comboId, params),
		onSuccess: (_data, { comboId }) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.combos() });
			queryClient.invalidateQueries({ queryKey: ["combo", comboId] });
		},
	});
};

export const useUpdateComboSlot = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			comboId,
			slotId,
			params,
		}: {
			comboId: string;
			slotId: string;
			params: {
				model?: string | undefined;
				enabled?: boolean | undefined;
				max_utilization_percent?: number | null | undefined;
				min_reset_remaining_ms?: number | null | undefined;
			};
		}) => api.updateComboSlot(comboId, slotId, params),
		onSuccess: (_data, { comboId }) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.combos() });
			queryClient.invalidateQueries({ queryKey: ["combo", comboId] });
		},
	});
};

export const useRemoveComboSlot = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ comboId, slotId }: { comboId: string; slotId: string }) =>
			api.removeComboSlot(comboId, slotId),
		onSuccess: (_data, { comboId }) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.combos() });
			queryClient.invalidateQueries({ queryKey: ["combo", comboId] });
		},
	});
};

export const useReorderComboSlots = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			comboId,
			slotIds,
		}: {
			comboId: string;
			slotIds: string[];
		}) => api.reorderComboSlots(comboId, slotIds),
		onSuccess: (_data, { comboId }) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.combos() });
			queryClient.invalidateQueries({ queryKey: ["combo", comboId] });
		},
	});
};

// ── Projects ─────────────────────────────────────────────────────────────────

export const useProjectsAll = () => {
	return useQuery<Project[]>({
		queryKey: queryKeys.projectsAll(),
		queryFn: () => api.getProjectsAll(),
		staleTime: 2 * 60 * 1000,
		gcTime: 10 * 60 * 1000,
	});
};

export const useDiscoverProjects = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => api.discoverProjects(),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.projectsAll() });
			queryClient.invalidateQueries({ queryKey: queryKeys.projects() });
		},
	});
};

export function alertsQueryOptions() {
	return {
		queryKey: queryKeys.insightsAlerts(),
		queryFn: async () => {
			const res = await api.getAlerts(200);
			return res;
		},
		staleTime: 15_000,
		refetchInterval: 30_000,
		refetchIntervalInBackground: false,
	};
}

export const useAlerts = (options?: { enabled?: boolean | undefined }) => {
	// A key that may only read its own usage pages cannot read alerts.
	return useQuery({
		...alertsQueryOptions(),
		enabled: options?.enabled ?? true,
	});
};

/**
 * Fork release state, upstream sync gap and any open sync PR.
 *
 * The server caches the underlying GitHub reads for 15 minutes, so polling more
 * often than that only returns the stored snapshot. `retry: false` keeps a
 * GitHub outage from re-requesting: the endpoint already answers 200 with the
 * local identity and an explanatory error, so a failure here means the server
 * itself is unreachable.
 */
export const useVersionStatus = () => {
	return useQuery({
		queryKey: queryKeys.versionStatus(),
		queryFn: () => api.getVersionStatus(),
		staleTime: 5 * 60_000,
		refetchInterval: 15 * 60_000,
		refetchIntervalInBackground: false,
		retry: false,
	});
};

export const useAcknowledgeAlert = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => api.acknowledgeAlert(id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.insightsAlerts() });
		},
	});
};

/**
 * Acknowledges every member of one alert group, as a fan-out over the
 * existing per-id route.
 *
 * Member ids are captured by the caller at click time, so an alert that
 * arrives during the request (the ICLD condition re-fires hourly) is not
 * swallowed: it stays unacknowledged and re-opens the group on the refetch.
 * A server-side acknowledge-by-key could not make that promise.
 *
 * Promise.allSettled never rejects, and the per-id handler returns
 * `{ ok: true }` even when the service did not find the id, so neither the
 * settled results nor the response bodies carry the outcome. The refetch is
 * what reports success, and it runs once in onSettled regardless.
 *
 * Separate from useAcknowledgeAlert on purpose: sharing that mutation would
 * make one in-flight acknowledgement disable every button in the list.
 */
export const useAcknowledgeAlerts = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (ids: string[]) =>
			Promise.allSettled(ids.map((id) => api.acknowledgeAlert(id))),
		onSettled: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.insightsAlerts() });
		},
	});
};

export const useUpdateProject = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			id,
			body,
		}: {
			id: string;
			body: Partial<{
				display_name: string;
				enabled: boolean;
				parent_project_id: string | null;
			}>;
		}) => api.updateProject(id, body),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.projectsAll() });
			queryClient.invalidateQueries({ queryKey: queryKeys.projects() });
		},
	});
};

export const useCreateProject = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (body: {
			canonical_path: string;
			display_name?: string | undefined;
			parent_project_id?: string | null | undefined;
			enabled?: boolean | undefined;
		}) => api.createProject(body),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.projectsAll() });
			queryClient.invalidateQueries({ queryKey: queryKeys.projects() });
		},
	});
};

export const useDeleteProject = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => api.deleteProject(id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.projectsAll() });
			queryClient.invalidateQueries({ queryKey: queryKeys.projects() });
		},
	});
};

// ── Worktree Rules ────────────────────────────────────────────────────────────

export const useWorktreeRules = () => {
	return useQuery<WorktreeRule[]>({
		queryKey: queryKeys.worktreeRules(),
		queryFn: () => api.getWorktreeRules(),
		staleTime: 2 * 60 * 1000,
		gcTime: 10 * 60 * 1000,
	});
};

export const useCreateWorktreeRule = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (body: {
			kind: string;
			pattern: string;
			parent_project_id?: string | null | undefined;
			priority?: number | undefined;
		}) => api.createWorktreeRule(body),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.worktreeRules() });
		},
	});
};

export const useUpdateWorktreeRule = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			id,
			body,
		}: {
			id: string;
			body: Partial<{
				kind: string;
				pattern: string;
				parent_project_id: string | null;
				priority: number;
				enabled: boolean;
			}>;
		}) => api.updateWorktreeRule(id, body),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.worktreeRules() });
		},
	});
};

export const useDeleteWorktreeRule = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => api.deleteWorktreeRule(id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.worktreeRules() });
		},
	});
};

export const useAcknowledgeAllAlerts = () => {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => api.acknowledgeAllAlerts(),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.insightsAlerts() });
		},
	});
};
