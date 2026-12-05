import {
	formatCost,
	formatDuration,
	formatTokens,
	formatTokensPerSecond,
} from "@better-ccflare/ui-common";
import {
	Bot,
	Calendar,
	ChevronDown,
	ChevronRight,
	Clock,
	Coins,
	Eye,
	Filter,
	FolderOpen,
	GitBranch,
	Hash,
	Key,
	RefreshCw,
	Sparkles,
	User,
	X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { api, type RequestPayload, type RequestSummary } from "../api";
import { useAccounts, useApiKeys, useRequests } from "../hooks/queries";
import { useRequestStream } from "../hooks/useRequestStream";
import { attributionSourceLabel } from "../lib/attribution";
import { formatHistoryTime } from "../lib/inbound";
import {
	isAnthropicPeakHour,
	isDeepseekPeakHour,
	isZaiPeakHour,
} from "../utils/provider-utils";
import { CopyButton } from "./CopyButton";
import { InboundBadge } from "./InboundBadge";
import { RequestDetailsModal } from "./RequestDetailsModal";
import { TokenUsageDisplay } from "./TokenUsageDisplay";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "./ui/card";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "./ui/select";
import { Switch } from "./ui/switch";

// Available limit options for the request list selector
const LIMIT_OPTIONS = [50, 100, 250, 500, 1000] as const;
type LimitOption = (typeof LIMIT_OPTIONS)[number];

const LS_LIMIT_KEY = "bcf:requests:limit";

function readStoredLimit(): LimitOption {
	try {
		const stored = localStorage.getItem(LS_LIMIT_KEY);
		if (stored) {
			const parsed = Number(stored);
			if ((LIMIT_OPTIONS as readonly number[]).includes(parsed)) {
				return parsed as LimitOption;
			}
		}
	} catch {
		// ignore
	}
	return 50;
}

/** Calculate cache-hit percentage, returning "0%" when totals are zero (no NaN). */
function calcCacheHitPct(summary: RequestSummary | undefined): string {
	if (!summary) return "0%";
	const read = summary.cacheReadInputTokens ?? 0;
	const creation = summary.cacheCreationInputTokens ?? 0;
	const input = summary.inputTokens ?? summary.promptTokens ?? 0;
	const total = read + creation + input;
	if (total === 0) return "0%";
	return `${Math.round((read / total) * 100)}%`;
}

// Helper function to generate deterministic color for account names
function getAccountBadgeColor(accountName?: string): {
	borderClass: string;
	textClass: string;
} {
	if (!accountName)
		return { borderClass: "border-gray-400", textClass: "text-gray-600" };

	// Simple hash function for deterministic color generation
	let hash = 0;
	for (let i = 0; i < accountName.length; i++) {
		hash = (hash << 5) - hash + accountName.charCodeAt(i);
		hash = hash & hash; // Convert to 32bit integer
	}

	const colors = [
		{ borderClass: "border-blue-500", textClass: "text-blue-600" },
		{ borderClass: "border-purple-500", textClass: "text-purple-600" },
		{ borderClass: "border-pink-500", textClass: "text-pink-600" },
		{ borderClass: "border-green-500", textClass: "text-green-600" },
		{ borderClass: "border-yellow-600", textClass: "text-yellow-700" },
		{ borderClass: "border-red-500", textClass: "text-red-600" },
		{ borderClass: "border-indigo-500", textClass: "text-indigo-600" },
		{ borderClass: "border-cyan-500", textClass: "text-cyan-600" },
	];

	const index = Math.abs(hash) % colors.length;
	return colors[index];
}

// Deterministic color mapping for model badges
function getModelColor(model: string): { border: string; text: string } {
	if (!model) {
		return {
			border: "border-gray-400",
			text: "text-gray-600 dark:text-gray-300",
		};
	}

	const modelLower = model.toLowerCase();

	// Special cases for known providers
	if (modelLower.includes("claude-sonnet")) {
		return {
			border: "border-blue-500",
			text: "text-blue-600 dark:text-blue-400",
		};
	}
	if (modelLower.includes("claude-haiku")) {
		return {
			border: "border-green-500",
			text: "text-green-600 dark:text-green-400",
		};
	}
	if (modelLower.includes("claude-opus")) {
		return {
			border: "border-purple-500",
			text: "text-purple-600 dark:text-purple-400",
		};
	}
	if (modelLower.includes("z-ai") || modelLower.includes("zai")) {
		return {
			border: "border-orange-500",
			text: "text-orange-600 dark:text-orange-400",
		};
	}
	if (modelLower.includes("gpt") || modelLower.includes("openai")) {
		return {
			border: "border-emerald-500",
			text: "text-emerald-600 dark:text-emerald-400",
		};
	}

	// Hash-based fallback for unknown models
	let hash = 0;
	for (let i = 0; i < model.length; i++) {
		hash = (hash << 5) - hash + model.charCodeAt(i);
		hash = hash & hash;
	}

	const colorPalette = [
		{ border: "border-red-500", text: "text-red-600 dark:text-red-400" },
		{ border: "border-pink-500", text: "text-pink-600 dark:text-pink-400" },
		{ border: "border-rose-500", text: "text-rose-600 dark:text-rose-400" },
		{
			border: "border-indigo-500",
			text: "text-indigo-600 dark:text-indigo-400",
		},
		{
			border: "border-violet-500",
			text: "text-violet-600 dark:text-violet-400",
		},
		{ border: "border-cyan-500", text: "text-cyan-600 dark:text-cyan-400" },
		{ border: "border-sky-500", text: "text-sky-600 dark:text-sky-400" },
		{ border: "border-amber-500", text: "text-amber-600 dark:text-amber-400" },
		{ border: "border-lime-500", text: "text-lime-600 dark:text-lime-400" },
		{ border: "border-teal-500", text: "text-teal-600 dark:text-teal-400" },
	];

	const colorIndex = Math.abs(hash) % colorPalette.length;
	return colorPalette[colorIndex];
}

export function RequestsTab() {
	const [expandedRequests, setExpandedRequests] = useState<Set<string>>(
		new Set(),
	);
	const [modalRequest, setModalRequest] = useState<RequestPayload | null>(null);
	const modalSummaryRef = useRef<{
		id: string;
		summary: RequestSummary;
	} | null>(null);
	const [accountFilter, setAccountFilter] = useState<string>("all");
	const [agentFilter, setAgentFilter] = useState<string>("all");
	const [apiKeyFilter, setApiKeyFilter] = useState<string>("all");
	const [dateFrom, setDateFrom] = useState<string>("");
	const [dateTo, setDateTo] = useState<string>("");
	const [showFilters, setShowFilters] = useState(false);
	const [statusCodeFilters, setStatusCodeFilters] = useState<Set<string>>(
		new Set(),
	);
	const [withTokensOnly, setWithTokensOnly] = useState(false);
	const [modelFilters, setModelFilters] = useState<Set<string>>(new Set());
	const [projectFilters, setProjectFilters] = useState<Set<string>>(new Set());
	const [groupByProject, setGroupByProject] = useState(() => {
		return localStorage.getItem("ccflare-group-by-project") === "true";
	});
	const [limit, setLimit] = useState<LimitOption>(readStoredLimit);

	const handleLimitChange = (value: string) => {
		const parsed = Number(value) as LimitOption;
		setLimit(parsed);
		try {
			localStorage.setItem(LS_LIMIT_KEY, String(parsed));
		} catch {
			// ignore
		}
	};

	// Same epoch bounds as the client-side filter below: the API query has to
	// reach older rows, which filtering the newest 50 could never show.
	const dateBounds = useMemo(
		() => ({
			from: dateFrom
				? new Date(new Date(dateFrom).setHours(0, 0, 0, 0)).getTime()
				: undefined,
			to: dateTo
				? new Date(new Date(dateTo).setHours(23, 59, 59, 999)).getTime()
				: undefined,
		}),
		[dateFrom, dateTo],
	);

	const {
		data: requestsData,
		isLoading: loading,
		error,
		refetch: loadRequests,
	} = useRequests(limit, dateBounds.from, dateBounds.to);

	// Enable real-time updates — pass limit so the stream prunes to the same cap
	useRequestStream(limit, dateBounds.from, dateBounds.to);

	const { data: accounts } = useAccounts();
	const { data: configuredApiKeys } = useApiKeys();
	// Memoised because this tab re-renders on every SSE summary event; the
	// accounts query itself only changes on refetch (60s) or mutation.
	const { zaiAccountNames, deepseekAccountNames, oauthAccountNames } = useMemo(
		() => ({
			zaiAccountNames: new Set(
				(accounts ?? []).filter((a) => a.provider === "zai").map((a) => a.name),
			),
			deepseekAccountNames: new Set(
				(accounts ?? [])
					.filter((a) => a.provider === "deepseek")
					.map((a) => a.name),
			),
			oauthAccountNames: new Set(
				(accounts ?? [])
					.filter((a) => a.provider === "anthropic")
					.map((a) => a.name),
			),
		}),
		[accounts],
	);

	// Transform the data to match the expected structure - memoized to avoid recalculation on SSE updates
	const data = useMemo(() => {
		if (!requestsData) return null;
		return {
			requests: requestsData.requests,
			summaries:
				requestsData.detailsMap instanceof Map
					? (requestsData.detailsMap as Map<string, RequestSummary>)
					: new Map<string, RequestSummary>(
							Array.isArray(requestsData.detailsMap)
								? (requestsData.detailsMap as RequestSummary[]).map(
										(s) => [s.id, s] as [string, RequestSummary],
									)
								: [],
						),
		};
	}, [requestsData]);

	// Keep the open modal's summary after its request is pruned from the bounded list.
	const liveModalSummary = modalRequest
		? data?.summaries.get(modalRequest.id)
		: undefined;
	if (modalRequest && liveModalSummary) {
		modalSummaryRef.current = {
			id: modalRequest.id,
			summary: liveModalSummary,
		};
	}
	const modalSummary =
		liveModalSummary ??
		(modalSummaryRef.current?.id === modalRequest?.id
			? modalSummaryRef.current?.summary
			: undefined);

	// Filter dropdown options come from dedicated endpoints (not from the loaded
	// requests slice) so every configured account/API key is selectable, even
	// when it doesn't appear in the most recent N requests.
	const uniqueAccounts = useMemo(() => {
		const fromConfig = (accounts ?? []).map((a) => a.name).filter(Boolean);
		const fromRequests = (data?.requests ?? [])
			.map((r) => r.meta.accountName || r.meta.accountId)
			.filter((v): v is string => Boolean(v));
		return Array.from(new Set([...fromConfig, ...fromRequests])).sort();
	}, [accounts, data]);

	// Extract unique status codes for filter - memoized
	const uniqueStatusCodes = useMemo(() => {
		if (!data) return [];
		return Array.from(
			new Set(
				data.requests
					.map((r) => r.response?.status)
					.filter((status): status is number => status !== undefined),
			),
		).sort((a, b) => a - b);
	}, [data]);

	// Extract unique agents for filter - memoized
	const uniqueAgents = useMemo(() => {
		if (!data) return [];
		return Array.from(
			new Set(
				data.requests
					.map((r) => {
						const summary = data.summaries.get(r.id);
						return summary?.agentUsed || r.meta.agentUsed;
					})
					.filter(Boolean),
			),
		).sort();
	}, [data]);

	// API key filter: union of all configured keys (from /api/api-keys) and any
	// keys observed in the loaded request slice (covers historical keys that
	// were deleted but still appear on past requests).
	const uniqueApiKeys = useMemo(() => {
		const fromConfig = (configuredApiKeys ?? []).map((k) => k.name);
		const fromRequests = data
			? Array.from(data.summaries.values())
					.map((s) => s.apiKeyName)
					.filter((v): v is string => Boolean(v))
			: [];
		return Array.from(new Set([...fromConfig, ...fromRequests])).sort();
	}, [configuredApiKeys, data]);

	// Extract unique models for filter - memoized
	const uniqueModels = useMemo(() => {
		if (!data) return [];
		return Array.from(
			new Set(
				data.requests
					.map((r) => {
						const summary = data.summaries.get(r.id);
						return summary?.model;
					})
					.filter((model): model is string => !!model),
			),
		).sort();
	}, [data]);

	// Extract unique projects for filter - memoized
	const uniqueProjects = useMemo(() => {
		if (!data) return [];
		return Array.from(
			new Set(
				data.requests
					.map((r) => {
						const summary = data.summaries.get(r.id);
						return summary?.project || r.meta.project;
					})
					.filter((project): project is string => !!project),
			),
		).sort();
	}, [data]);

	// Filter requests based on selected filters - memoized to avoid recalculation on every render
	const filteredRequests = useMemo(() => {
		if (!data) return [];
		return data.requests.filter((request) => {
			// Account filter
			if (accountFilter !== "all") {
				const requestAccount =
					request.meta.accountName || request.meta.accountId;
				if (requestAccount !== accountFilter) return false;
			}

			// Agent filter
			if (agentFilter !== "all") {
				const summary = data.summaries.get(request.id);
				const requestAgent = summary?.agentUsed || request.meta.agentUsed;
				if (requestAgent !== agentFilter) return false;
			}

			// API key filter
			if (apiKeyFilter !== "all") {
				const summary = data.summaries.get(request.id);
				const requestApiKey = summary?.apiKeyName;
				if (apiKeyFilter === "no-api-key") {
					if (requestApiKey) return false;
				} else {
					if (requestApiKey !== apiKeyFilter) return false;
				}
			}

			// Status code filter
			if (statusCodeFilters.size > 0 && request.response?.status) {
				if (!statusCodeFilters.has(request.response.status.toString())) {
					return false;
				}
			}

			// Date range filter
			const requestDate = new Date(request.meta.timestamp);
			if (dateFrom) {
				const fromDate = new Date(dateFrom);
				fromDate.setHours(0, 0, 0, 0);
				if (requestDate < fromDate) return false;
			}
			if (dateTo) {
				const toDate = new Date(dateTo);
				toDate.setHours(23, 59, 59, 999);
				if (requestDate > toDate) return false;
			}

			// With tokens filter
			if (withTokensOnly) {
				const summary = data.summaries.get(request.id);
				const hasTokens =
					(summary?.totalTokens && summary.totalTokens > 0) ||
					(summary?.costUsd && summary.costUsd > 0);
				if (!hasTokens) return false;
			}

			// Model filter
			if (modelFilters.size > 0) {
				const summary = data.summaries.get(request.id);
				const model = summary?.model;
				if (!model || !modelFilters.has(model)) return false;
			}

			// Project filter
			if (projectFilters.size > 0) {
				const summary = data.summaries.get(request.id);
				const project = summary?.project || request.meta.project;
				if (!project || !projectFilters.has(project)) return false;
			}

			return true;
		});
	}, [
		data,
		accountFilter,
		agentFilter,
		apiKeyFilter,
		statusCodeFilters,
		dateFrom,
		dateTo,
		withTokensOnly,
		modelFilters,
		projectFilters,
	]);

	// Group requests by project when toggle is enabled - memoized
	const groupedRequests = useMemo(() => {
		if (!groupByProject) return null;

		const groups = new Map<string | null, typeof filteredRequests>();
		for (const request of filteredRequests) {
			const summary = data?.summaries.get(request.id);
			const project = summary?.project || request.meta.project || null;
			if (!groups.has(project)) {
				groups.set(project, []);
			}
			groups.get(project)?.push(request);
		}

		// Sort groups: named projects alphabetically, then "No Project" last
		const sortedGroups = Array.from(groups.entries()).sort((a, b) => {
			const aIsNull = a[0] === null || a[0] === "";
			const bIsNull = b[0] === null || b[0] === "";
			if (aIsNull && bIsNull) return 0;
			if (aIsNull) return 1; // null/empty goes last
			if (bIsNull) return -1;
			return (a[0] || "").localeCompare(b[0] || "");
		});

		return sortedGroups;
	}, [groupByProject, filteredRequests, data?.summaries]);

	const toggleExpanded = (id: string) => {
		setExpandedRequests((prev) => {
			const next = new Set(prev);
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
			return next;
		});
	};

	// Date preset helpers
	const applyDatePreset = (preset: string) => {
		const now = new Date();
		const toDate = now.toISOString().slice(0, 16);

		switch (preset) {
			case "1h": {
				const fromDate = new Date(now.getTime() - 60 * 60 * 1000);
				setDateFrom(fromDate.toISOString().slice(0, 16));
				setDateTo(toDate);
				break;
			}
			case "24h": {
				const fromDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
				setDateFrom(fromDate.toISOString().slice(0, 16));
				setDateTo(toDate);
				break;
			}
			case "7d": {
				const fromDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
				setDateFrom(fromDate.toISOString().slice(0, 16));
				setDateTo(toDate);
				break;
			}
			case "30d": {
				const fromDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
				setDateFrom(fromDate.toISOString().slice(0, 16));
				setDateTo(toDate);
				break;
			}
		}
	};

	const toggleStatusCode = (code: string) => {
		setStatusCodeFilters((prev) => {
			const next = new Set(prev);
			if (next.has(code)) {
				next.delete(code);
			} else {
				next.add(code);
			}
			return next;
		});
	};

	const toggleModel = (model: string) => {
		setModelFilters((prev) => {
			const next = new Set(prev);
			if (next.has(model)) {
				next.delete(model);
			} else {
				next.add(model);
			}
			return next;
		});
	};

	const toggleProject = (project: string) => {
		setProjectFilters((prev) => {
			const next = new Set(prev);
			if (next.has(project)) {
				next.delete(project);
			} else {
				next.add(project);
			}
			return next;
		});
	};

	const handleToggleGroupByProject = (checked: boolean) => {
		setGroupByProject(checked);
		localStorage.setItem(
			"ccflare-group-by-project",
			checked ? "true" : "false",
		);
	};

	const formatTime = (timestamp: number | string): string =>
		formatHistoryTime(timestamp);

	const getStatusCodeColor = (code: number) => {
		if (code >= 200 && code < 300) return "text-green-600";
		if (code >= 400 && code < 500) return "text-yellow-600";
		if (code >= 500) return "text-red-600";
		return "text-gray-600";
	};

	const clearAllFilters = () => {
		setAccountFilter("all");
		setAgentFilter("all");
		setApiKeyFilter("all");
		setDateFrom("");
		setDateTo("");
		setStatusCodeFilters(new Set());
		setWithTokensOnly(false);
		setModelFilters(new Set());
		setProjectFilters(new Set());
	};

	const hasActiveFilters =
		accountFilter !== "all" ||
		agentFilter !== "all" ||
		apiKeyFilter !== "all" ||
		dateFrom ||
		dateTo ||
		statusCodeFilters.size > 0 ||
		withTokensOnly ||
		modelFilters.size > 0 ||
		projectFilters.size > 0;

	const decodeBase64 = (str: string | null): string => {
		if (!str) return "No data";
		try {
			// Handle edge cases like "[streamed]" from older data
			if (str === "[streamed]") {
				return "[Streaming data not captured]";
			}
			return atob(str);
		} catch (error) {
			console.error("Failed to decode base64:", error, "Input:", str);
			return `Failed to decode: ${str}`;
		}
	};

	/**
	 * Copy the given request to the clipboard as pretty-printed JSON, with
	 * any base64-encoded bodies already decoded for easier debugging.
	 */
	// copyRequest helper removed – handled inline by CopyButton

	// Helper component to render a single request row
	const RequestRow = ({
		request,
		isExpanded,
		onToggleExpand,
	}: {
		request: RequestPayload;
		isExpanded: boolean;
		onToggleExpand: () => void;
	}) => {
		const isError = request.error || !request.meta.success;
		const statusCode = request.response?.status;
		const summary = data?.summaries.get(request.id);

		return (
			<div
				key={request.id}
				className={`border rounded-lg p-3 transition-all duration-300 ${
					isError ? "border-destructive/50" : "border-border"
				} ${request.meta.pending ? "animate-pulse opacity-70" : "opacity-100"}`}
			>
				<button
					type="button"
					className="flex items-center justify-between cursor-pointer w-full text-left"
					onClick={onToggleExpand}
				>
					<div className="flex items-center gap-2 flex-wrap">
						{isExpanded ? (
							<ChevronDown className="h-4 w-4" />
						) : (
							<ChevronRight className="h-4 w-4" />
						)}
						<span className="text-sm font-mono">
							{formatTime(request.meta.timestamp)}
						</span>
						{(request.meta.method || summary?.method) && (
							<span className="text-sm font-medium">
								{request.meta.method || summary?.method}
							</span>
						)}
						{(request.meta.path || summary?.path) && (
							<span className="text-sm text-muted-foreground font-mono">
								{request.meta.path || summary?.path}
							</span>
						)}
						{statusCode && (
							<span
								className={`text-sm font-medium ${
									statusCode >= 200 && statusCode < 300
										? "text-green-600"
										: statusCode >= 400 && statusCode < 500
											? "text-yellow-600"
											: "text-red-600"
								}`}
							>
								{statusCode}
							</span>
						)}
						{summary?.model && (
							<Badge
								variant="outline"
								className={`text-xs ${
									getModelColor(summary.model).border
								} ${getModelColor(summary.model).text}`}
							>
								{summary.model}
							</Badge>
						)}
						{(summary?.project || request.meta.project) && (
							<Badge
								variant="outline"
								className="text-xs border-violet-500 text-violet-600 dark:text-violet-400"
							>
								<FolderOpen className="h-3 w-3 mr-1" />
								{summary?.project || request.meta.project}
							</Badge>
						)}
						{(summary?.worktreePath || request.meta.worktreePath) && (
							<Badge
								variant="outline"
								className="text-xs border-teal-500 text-teal-600 dark:text-teal-400"
							>
								<GitBranch className="h-3 w-3 mr-1" />
								{(summary?.worktreePath || request.meta.worktreePath || "")
									.split("/")
									.filter(Boolean)
									.pop() || "worktree"}
							</Badge>
						)}
						{(summary?.agentUsed || request.meta.agentUsed) && (
							<Badge variant="secondary" className="text-xs">
								Agent: {summary?.agentUsed || request.meta.agentUsed}
							</Badge>
						)}
						<InboundBadge
							format={summary?.inboundFormat}
							gateway={summary?.inboundGateway}
						/>
						{summary?.comboName && (
							<Badge
								variant="outline"
								className="text-xs border-purple-500 text-purple-500"
							>
								Combo: {summary.comboName}
							</Badge>
						)}
						{summary?.apiKeyName && (
							<Badge variant="outline" className="text-xs">
								<Key className="h-3 w-3 mr-1" />
								{summary.apiKeyName}
							</Badge>
						)}
						{(summary?.totalTokens || request.meta.pending) && (
							<Badge variant="outline" className="text-xs">
								{summary?.totalTokens
									? formatTokens(summary.totalTokens)
									: "--"}{" "}
								tokens
							</Badge>
						)}
						{(summary?.costUsd || request.meta.pending) && (
							<Badge variant="default" className="text-xs">
								{summary?.costUsd && summary.costUsd > 0
									? formatCost(summary.costUsd)
									: "--"}
							</Badge>
						)}
						{summary?.billingType === "overage" && (
							<Badge
								variant="outline"
								className="text-xs border-orange-500 text-orange-500"
							>
								Overage
							</Badge>
						)}
						{summary?.billingType === "plan" && (
							<Badge
								variant="outline"
								className="text-xs border-teal-500 text-teal-500"
							>
								Plan
							</Badge>
						)}
						{summary?.tokensPerSecond && summary.tokensPerSecond > 0 && (
							<Badge variant="secondary" className="text-xs">
								{formatTokensPerSecond(summary.tokensPerSecond)}
							</Badge>
						)}
						{summary && (
							<Badge
								variant="outline"
								className="text-xs border-sky-500 text-sky-600 dark:text-sky-400"
								title="Cache hit %: cache_read / (cache_read + cache_creation + input)"
							>
								{calcCacheHitPct(summary)} cache
							</Badge>
						)}
						{(request.meta.accountName || request.meta.accountId) && (
							<span className="text-sm text-muted-foreground">
								via{" "}
								{request.meta.accountName ||
									`${request.meta.accountId?.slice(0, 8)}...`}
							</span>
						)}
						{request.meta.rateLimited && (
							<Badge variant="warning" className="text-xs">
								Rate Limited
							</Badge>
						)}
						{zaiAccountNames.has(request.meta.accountName ?? "") &&
							isZaiPeakHour(request.meta.timestamp) && (
								<Badge
									variant="outline"
									className="text-xs border-orange-500 text-orange-500"
								>
									Peak
								</Badge>
							)}
						{oauthAccountNames.has(request.meta.accountName ?? "") &&
							isAnthropicPeakHour(request.meta.timestamp) && (
								<Badge
									variant="outline"
									className="text-xs border-orange-500 text-orange-500"
								>
									Peak
								</Badge>
							)}
						{(summary?.responseTimeMs || request.meta.pending) && (
							<span>
								{summary?.responseTimeMs
									? formatDuration(summary.responseTimeMs)
									: "--"}
							</span>
						)}
						{request.meta.retry !== undefined && request.meta.retry > 0 && (
							<span>Retry {request.meta.retry}</span>
						)}
						{(request.meta.accountName || request.meta.accountId) &&
							(() => {
								const color = getAccountBadgeColor(request.meta.accountName);
								return (
									<Badge
										variant="outline"
										className={`text-xs ${color.borderClass} ${color.textClass}`}
									>
										{request.meta.accountName ||
											`${request.meta.accountId?.slice(0, 8)}...`}
									</Badge>
								);
							})()}
						<span>ID: {request.id.slice(0, 8)}...</span>
					</div>
				</button>

				{/* Action buttons */}
				<div className="flex justify-end gap-2 mt-2">
					<Button
						variant="ghost"
						size="icon"
						onClick={() => setModalRequest(request)}
						title="View Details"
					>
						<Eye className="h-4 w-4" />
					</Button>
					<CopyButton
						variant="ghost"
						size="icon"
						title="Copy as JSON"
						getValue={() => {
							const decoded: RequestPayload & { decoded?: true } = {
								...request,
								request: {
									...request.request,
									body: request.request.body
										? decodeBase64(request.request.body)
										: null,
								},
								response: request.response
									? {
											...request.response,
											body: request.response.body
												? decodeBase64(request.response.body)
												: null,
										}
									: null,
								decoded: true,
							};
							return JSON.stringify(decoded, null, 2);
						}}
					/>
				</div>

				{isExpanded && (
					<div className="mt-3 space-y-3">
						<TokenUsageDisplay summary={summary} />
						<Button
							variant="outline"
							size="sm"
							onClick={() => setModalRequest(request)}
							className="w-full"
						>
							<Eye className="h-4 w-4 mr-2" />
							View More Details
						</Button>
					</div>
				)}
			</div>
		);
	};

	if (loading) {
		return (
			<Card>
				<CardContent className="pt-6">
					<p className="text-muted-foreground">Loading requests...</p>
				</CardContent>
			</Card>
		);
	}

	if (error) {
		return (
			<Card>
				<CardContent className="pt-6">
					<p className="text-destructive">
						Error: {error instanceof Error ? error.message : String(error)}
					</p>
					<Button
						onClick={() => loadRequests()}
						variant="outline"
						size="sm"
						className="mt-2"
					>
						<RefreshCw className="mr-2 h-4 w-4" />
						Retry
					</Button>
				</CardContent>
			</Card>
		);
	}

	return (
		<Card>
			<CardHeader>
				<div className="flex items-center justify-between">
					<div>
						<CardTitle>Request History</CardTitle>
						<CardDescription>
							Detailed request and response data (last {limit})
						</CardDescription>
					</div>
					<div className="flex gap-2 items-center">
						<div className="flex items-center gap-2">
							<Label htmlFor="limit-select" className="text-sm font-medium">
								Show
							</Label>
							<Select value={String(limit)} onValueChange={handleLimitChange}>
								<SelectTrigger id="limit-select" className="h-8 w-24">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{LIMIT_OPTIONS.map((opt) => (
										<SelectItem key={opt} value={String(opt)}>
											{opt}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						<div className="flex items-center gap-2">
							<Label
								htmlFor="group-by-project"
								className="text-sm font-medium cursor-pointer"
							>
								Group by Project
							</Label>
							<Switch
								id="group-by-project"
								checked={groupByProject}
								onCheckedChange={handleToggleGroupByProject}
							/>
						</div>
						<Button
							onClick={() => setShowFilters(!showFilters)}
							variant={showFilters ? "default" : "outline"}
							size="sm"
							className="relative"
						>
							<Filter className="h-4 w-4 mr-2" />
							Filters
							{hasActiveFilters && !showFilters && (
								<span className="absolute -top-1 -right-1 h-2 w-2 bg-primary rounded-full animate-pulse" />
							)}
						</Button>
						<Button onClick={() => loadRequests()} variant="ghost" size="icon">
							<RefreshCw className="h-4 w-4" />
						</Button>
					</div>
				</div>
			</CardHeader>
			<CardContent>
				{/* Active Filters Display */}
				{hasActiveFilters && (
					<div className="mb-4 p-3 bg-muted/50 rounded-lg">
						<div className="flex flex-wrap items-center gap-2">
							{accountFilter !== "all" && (
								<Badge variant="outline" className="gap-1.5 pr-1">
									<User className="h-3 w-3" />
									{accountFilter}
									<button
										type="button"
										onClick={() => setAccountFilter("all")}
										className="ml-1 p-0.5 hover:bg-destructive/20 rounded"
									>
										<X className="h-3 w-3" />
									</button>
								</Badge>
							)}
							{agentFilter !== "all" && (
								<Badge variant="outline" className="gap-1.5 pr-1">
									<Bot className="h-3 w-3" />
									{agentFilter}
									<button
										type="button"
										onClick={() => setAgentFilter("all")}
										className="ml-1 p-0.5 hover:bg-destructive/20 rounded"
									>
										<X className="h-3 w-3" />
									</button>
								</Badge>
							)}
							{apiKeyFilter !== "all" && (
								<Badge variant="outline" className="gap-1.5 pr-1">
									<Hash className="h-3 w-3" />
									{apiKeyFilter === "no-api-key" ? "No API Key" : apiKeyFilter}
									<button
										type="button"
										onClick={() => setApiKeyFilter("all")}
										className="ml-1 p-0.5 hover:bg-destructive/20 rounded"
									>
										<X className="h-3 w-3" />
									</button>
								</Badge>
							)}
							{statusCodeFilters.size > 0 && (
								<Badge variant="outline" className="gap-1.5 pr-1">
									<Hash className="h-3 w-3" />
									{Array.from(statusCodeFilters).join(", ")}
									<button
										type="button"
										onClick={() => setStatusCodeFilters(new Set())}
										className="ml-1 p-0.5 hover:bg-destructive/20 rounded"
									>
										<X className="h-3 w-3" />
									</button>
								</Badge>
							)}
							{(dateFrom || dateTo) && (
								<Badge variant="outline" className="gap-1.5 pr-1">
									<Calendar className="h-3 w-3" />
									{dateFrom && dateTo
										? "Custom range"
										: dateFrom
											? `From ${new Date(dateFrom).toLocaleDateString()}`
											: `Until ${new Date(dateTo).toLocaleDateString()}`}
									<button
										type="button"
										onClick={() => {
											setDateFrom("");
											setDateTo("");
										}}
										className="ml-1 p-0.5 hover:bg-destructive/20 rounded"
									>
										<X className="h-3 w-3" />
									</button>
								</Badge>
							)}
							{withTokensOnly && (
								<Badge variant="outline" className="gap-1.5 pr-1">
									<Coins className="h-3 w-3" />
									With tokens
									<button
										type="button"
										onClick={() => setWithTokensOnly(false)}
										className="ml-1 p-0.5 hover:bg-destructive/20 rounded"
									>
										<X className="h-3 w-3" />
									</button>
								</Badge>
							)}
							{modelFilters.size > 0 && (
								<Badge variant="outline" className="gap-1.5 pr-1">
									<Sparkles className="h-3 w-3" />
									{Array.from(modelFilters).length === 1
										? Array.from(modelFilters)[0]
										: `${modelFilters.size} models`}
									<button
										type="button"
										onClick={() => setModelFilters(new Set())}
										className="ml-1 p-0.5 hover:bg-destructive/20 rounded"
									>
										<X className="h-3 w-3" />
									</button>
								</Badge>
							)}
							{projectFilters.size > 0 && (
								<Badge variant="outline" className="gap-1.5 pr-1">
									<FolderOpen className="h-3 w-3" />
									{Array.from(projectFilters).length === 1
										? Array.from(projectFilters)[0]
										: `${projectFilters.size} projects`}
									<button
										type="button"
										onClick={() => setProjectFilters(new Set())}
										className="ml-1 p-0.5 hover:bg-destructive/20 rounded"
									>
										<X className="h-3 w-3" />
									</button>
								</Badge>
							)}
							<div className="ml-auto flex items-center gap-2">
								<span className="text-xs text-muted-foreground">
									{filteredRequests.length} of {data?.requests.length || 0}{" "}
									requests
								</span>
								<Button
									variant="ghost"
									size="sm"
									onClick={clearAllFilters}
									className="h-7 text-xs"
								>
									Clear all
								</Button>
							</div>
						</div>
					</div>
				)}

				{/* Filters Panel */}
				{showFilters && (
					<div className="mb-6 border rounded-lg bg-card">
						<div className="p-4 border-b">
							<div className="flex items-center justify-between">
								<h3 className="font-medium">Filters</h3>
								<Button
									variant="ghost"
									size="sm"
									onClick={() => setShowFilters(false)}
									className="h-8 w-8 p-0"
								>
									<X className="h-4 w-4" />
								</Button>
							</div>
						</div>

						<div className="p-4 space-y-4">
							{/* Time Range Section */}
							<div>
								<h4 className="text-sm font-medium mb-3 flex items-center gap-2">
									<Clock className="h-4 w-4" />
									Time Range
								</h4>
								<div className="flex flex-wrap gap-2 mb-3">
									<Button
										variant={dateFrom || dateTo ? "outline" : "secondary"}
										size="sm"
										onClick={() => applyDatePreset("1h")}
									>
										Last hour
									</Button>
									<Button
										variant={dateFrom || dateTo ? "outline" : "secondary"}
										size="sm"
										onClick={() => applyDatePreset("24h")}
									>
										Last 24h
									</Button>
									<Button
										variant={dateFrom || dateTo ? "outline" : "secondary"}
										size="sm"
										onClick={() => applyDatePreset("7d")}
									>
										Last 7 days
									</Button>
									<Button
										variant={dateFrom || dateTo ? "outline" : "secondary"}
										size="sm"
										onClick={() => applyDatePreset("30d")}
									>
										Last 30 days
									</Button>
								</div>
								<div className="grid grid-cols-2 gap-3">
									<div>
										<Label htmlFor="date-from" className="text-xs">
											From
										</Label>
										<Input
											id="date-from"
											type="datetime-local"
											value={dateFrom}
											onChange={(e) => setDateFrom(e.target.value)}
											className="h-9 text-sm"
										/>
									</div>
									<div>
										<Label htmlFor="date-to" className="text-xs">
											To
										</Label>
										<Input
											id="date-to"
											type="datetime-local"
											value={dateTo}
											onChange={(e) => setDateTo(e.target.value)}
											className="h-9 text-sm"
										/>
									</div>
								</div>
							</div>

							<div className="h-px bg-border" />

							{/* Resource Filters */}
							<div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
								{/* Account Filter */}
								<div>
									<Label className="text-xs flex items-center gap-1 mb-2">
										<User className="h-3 w-3" />
										Account
									</Label>
									<Select
										value={accountFilter}
										onValueChange={setAccountFilter}
									>
										<SelectTrigger className="h-9">
											<SelectValue placeholder="All accounts" />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="all">All accounts</SelectItem>
											{uniqueAccounts.map((account) => (
												<SelectItem key={account} value={account || ""}>
													{account}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>

								{/* Agent Filter */}
								<div>
									<Label className="text-xs flex items-center gap-1 mb-2">
										<Bot className="h-3 w-3" />
										Agent
									</Label>
									<Select value={agentFilter} onValueChange={setAgentFilter}>
										<SelectTrigger className="h-9">
											<SelectValue placeholder="All agents" />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="all">All agents</SelectItem>
											{uniqueAgents.map((agent) => (
												<SelectItem key={agent} value={agent || ""}>
													{agent}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>

								{/* API Key Filter */}
								<div>
									<Label className="text-xs flex items-center gap-1 mb-2">
										<Key className="h-3 w-3" />
										API Key
									</Label>
									<Select value={apiKeyFilter} onValueChange={setApiKeyFilter}>
										<SelectTrigger className="h-9">
											<SelectValue placeholder="All API keys" />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="all">All API keys</SelectItem>
											<SelectItem value="no-api-key">No API Key</SelectItem>
											{uniqueApiKeys.map((key) => (
												<SelectItem key={key} value={key || ""}>
													{key}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>

								{/* Status Code Filter */}
								<div>
									<Label className="text-xs flex items-center gap-1 mb-2">
										<Hash className="h-3 w-3" />
										Status Code
									</Label>
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												variant="outline"
												className="h-9 w-full justify-between font-normal"
											>
												{statusCodeFilters.size > 0
													? `${statusCodeFilters.size} selected`
													: "All codes"}
												<ChevronDown className="h-4 w-4 opacity-50" />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent className="w-56 max-h-64 overflow-y-auto">
											<div className="p-2">
												<div className="text-xs font-medium text-muted-foreground mb-2">
													Select status codes
												</div>
												{uniqueStatusCodes.map((code) => (
													<button
														key={code}
														type="button"
														className="flex items-center gap-2 p-2 hover:bg-accent rounded cursor-pointer w-full text-left"
														onClick={() => toggleStatusCode(code.toString())}
													>
														<div
															className={`w-4 h-4 border rounded-sm flex items-center justify-center ${
																statusCodeFilters.has(code.toString())
																	? "bg-primary border-primary"
																	: "border-input"
															}`}
														>
															{statusCodeFilters.has(code.toString()) && (
																<svg
																	className="w-3 h-3 text-primary-foreground"
																	fill="none"
																	viewBox="0 0 24 24"
																	stroke="currentColor"
																	aria-label="Selected"
																>
																	<title>Selected</title>
																	<path
																		strokeLinecap="round"
																		strokeLinejoin="round"
																		strokeWidth={3}
																		d="M5 13l4 4L19 7"
																	/>
																</svg>
															)}
														</div>
														<span
															className={`text-sm font-medium ${getStatusCodeColor(code)}`}
														>
															{code}
														</span>
													</button>
												))}
											</div>
										</DropdownMenuContent>
									</DropdownMenu>
								</div>

								{/* Model Filter */}
								<div>
									<Label className="text-xs flex items-center gap-1 mb-2">
										<Sparkles className="h-3 w-3" />
										Model
									</Label>
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												variant="outline"
												className="h-9 w-full justify-between font-normal"
											>
												{modelFilters.size > 0
													? `${modelFilters.size} selected`
													: "All models"}
												<ChevronDown className="h-4 w-4 opacity-50" />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent className="w-56 max-h-64 overflow-y-auto">
											<div className="p-2">
												<div className="text-xs font-medium text-muted-foreground mb-2">
													Select models
												</div>
												{uniqueModels.map((model) => (
													<button
														key={model}
														type="button"
														className="flex items-center gap-2 p-2 hover:bg-accent rounded cursor-pointer w-full text-left"
														onClick={() => toggleModel(model)}
													>
														<div
															className={`w-4 h-4 border rounded-sm flex items-center justify-center ${
																modelFilters.has(model)
																	? "bg-primary border-primary"
																	: "border-input"
															}`}
														>
															{modelFilters.has(model) && (
																<svg
																	className="w-3 h-3 text-primary-foreground"
																	fill="none"
																	viewBox="0 0 24 24"
																	stroke="currentColor"
																	aria-label="Selected"
																>
																	<title>Selected</title>
																	<path
																		strokeLinecap="round"
																		strokeLinejoin="round"
																		strokeWidth={3}
																		d="M5 13l4 4L19 7"
																	/>
																</svg>
															)}
														</div>
														<span className="text-sm font-medium truncate">
															{model}
														</span>
													</button>
												))}
											</div>
										</DropdownMenuContent>
									</DropdownMenu>
								</div>

								{/* Project Filter */}
								<div>
									<Label className="text-xs flex items-center gap-1 mb-2">
										<FolderOpen className="h-3 w-3" />
										Project
									</Label>
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												variant="outline"
												className="h-9 w-full justify-between font-normal"
											>
												{projectFilters.size > 0
													? `${projectFilters.size} selected`
													: "All projects"}
												<ChevronDown className="h-4 w-4 opacity-50" />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent className="w-56 max-h-64 overflow-y-auto">
											<div className="p-2">
												<div className="text-xs font-medium text-muted-foreground mb-2">
													Select projects
												</div>
												{uniqueProjects.length === 0 ? (
													<div className="text-xs text-muted-foreground p-2">
														No projects found. Set X-CCFlare-Project header in
														your requests.
													</div>
												) : (
													uniqueProjects.map((project) => (
														<button
															key={project}
															type="button"
															className="flex items-center gap-2 p-2 hover:bg-accent rounded cursor-pointer w-full text-left"
															onClick={() => toggleProject(project)}
														>
															<div
																className={`w-4 h-4 border rounded-sm flex items-center justify-center ${
																	projectFilters.has(project)
																		? "bg-primary border-primary"
																		: "border-input"
																}`}
															>
																{projectFilters.has(project) && (
																	<svg
																		className="w-3 h-3 text-primary-foreground"
																		fill="none"
																		viewBox="0 0 24 24"
																		stroke="currentColor"
																		aria-label="Selected"
																	>
																		<title>Selected</title>
																		<path
																			strokeLinecap="round"
																			strokeLinejoin="round"
																			strokeWidth={3}
																			d="M5 13l4 4L19 7"
																		/>
																	</svg>
																)}
															</div>
															<span className="text-sm font-medium truncate">
																{project}
															</span>
														</button>
													))
												)}
											</div>
										</DropdownMenuContent>
									</DropdownMenu>
								</div>
							</div>

							<div className="h-px bg-border" />

							{/* Token Usage Filter */}
							<div>
								<h4 className="text-sm font-medium mb-3 flex items-center gap-2">
									<Coins className="h-4 w-4" />
									Token Usage
								</h4>
								<button
									type="button"
									className="flex items-center gap-2 p-2 hover:bg-accent rounded cursor-pointer"
									onClick={() => setWithTokensOnly(!withTokensOnly)}
								>
									<div
										className={`w-4 h-4 border rounded-sm flex items-center justify-center ${
											withTokensOnly
												? "bg-primary border-primary"
												: "border-input"
										}`}
									>
										{withTokensOnly && (
											<svg
												className="w-3 h-3 text-primary-foreground"
												fill="none"
												viewBox="0 0 24 24"
												stroke="currentColor"
												aria-label="Selected"
											>
												<title>Selected</title>
												<path
													strokeLinecap="round"
													strokeLinejoin="round"
													strokeWidth={3}
													d="M5 13l4 4L19 7"
												/>
											</svg>
										)}
									</div>
									<span className="text-sm">
										Show only requests with token usage
									</span>
								</button>
							</div>
						</div>
					</div>
				)}

				{!data ? (
					<p className="text-muted-foreground">No requests found</p>
				) : filteredRequests.length === 0 ? (
					<p className="text-muted-foreground">
						No requests match the selected filters
					</p>
				) : groupByProject && groupedRequests ? (
					<div className="space-y-4">
						{groupedRequests.map(([project, requests]) => (
							<Card key={project || "no-project"} className="border">
								<CardHeader className="pb-3">
									<div className="flex items-center justify-between">
										<div className="flex items-center gap-2">
											<FolderOpen className="h-4 w-4 text-violet-600" />
											<CardTitle className="text-base">
												{project || "No Project"}
											</CardTitle>
											<Badge variant="secondary" className="ml-2 text-xs">
												{requests.length}
											</Badge>
										</div>
									</div>
								</CardHeader>
								<CardContent className="space-y-2 max-h-[400px] overflow-y-auto">
									{requests.map((request) => (
										<RequestRow
											key={request.id}
											request={request}
											isExpanded={expandedRequests.has(request.id)}
											onToggleExpand={() => toggleExpanded(request.id)}
										/>
									))}
								</CardContent>
							</Card>
						))}
					</div>
				) : (
					<div className="space-y-2">
						{filteredRequests.map((request) => {
							const isExpanded = expandedRequests.has(request.id);
							const isError = request.error || !request.meta.success;
							const statusCode = request.response?.status;
							const summary = data?.summaries.get(request.id);
							const method = request.meta.method || summary?.method;
							const path = request.meta.path || summary?.path;
							const accountLabel =
								request.meta.accountName ||
								(request.meta.accountId
									? `${request.meta.accountId.slice(0, 8)}...`
									: null);
							const agent = summary?.agentUsed || request.meta.agentUsed;
							const project = summary?.project || request.meta.project;
							const worktreePath =
								summary?.worktreePath || request.meta.worktreePath;
							const agentSrcLabel = attributionSourceLabel(
								summary?.agentAttributionSource ||
									request.meta.agentAttributionSource,
							);
							const projectSrcLabel = attributionSourceLabel(
								summary?.projectAttributionSource,
							);
							// Which peak window applies is a property of the ACCOUNT,
							// not of the server value: /api/requests returns
							// `peakHours` for every provider with a peak concept, so
							// the provider still has to be resolved here for copy.
							const accountName = request.meta.accountName ?? "";
							const peakProvider = deepseekAccountNames.has(accountName)
								? "deepseek"
								: zaiAccountNames.has(accountName)
									? "zai"
									: oauthAccountNames.has(accountName)
										? "anthropic"
										: null;
							// Prefer the server's evaluation — DeepSeek's window
							// excludes Chinese public holidays, a calendar only the
							// server has. The local rules are the fallback for
							// summaries that predate the field.
							//
							// A request still in flight has no summary yet. The local
							// DeepSeek rule cannot see holidays, so it is withheld while
							// pending: showing it would badge a weekday holiday as Peak
							// and then clear the badge when the summary lands.
							const isPeak =
								summary?.peakHours != null
									? summary.peakHours.active
									: peakProvider === "deepseek"
										? !request.meta.pending &&
											isDeepseekPeakHour(request.meta.timestamp)
										: peakProvider === "zai"
											? isZaiPeakHour(request.meta.timestamp)
											: peakProvider === "anthropic"
												? isAnthropicPeakHour(request.meta.timestamp)
												: false;
							const statusClass =
								statusCode == null
									? ""
									: statusCode >= 200 && statusCode < 300
										? "bg-green-500/10 text-green-600 dark:text-green-400"
										: statusCode >= 400 && statusCode < 500
											? "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400"
											: statusCode >= 500
												? "bg-red-500/10 text-red-600 dark:text-red-400"
												: "bg-muted text-muted-foreground";
							const modelColor = summary?.model
								? getModelColor(summary.model)
								: null;
							const accountColor = getAccountBadgeColor(
								request.meta.accountName,
							);

							return (
								<div
									key={request.id}
									className={`border rounded-lg transition-all duration-300 ${
										isError ? "border-destructive/50" : "border-border"
									} ${request.meta.pending ? "animate-pulse opacity-70" : "opacity-100"}`}
								>
									{/* Header row: single line, never wraps */}
									<div className="flex items-center gap-2 p-3">
										<button
											type="button"
											className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
											onClick={() => toggleExpanded(request.id)}
											aria-expanded={isExpanded}
										>
											{isExpanded ? (
												<ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
											) : (
												<ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
											)}
											<span className="text-xs font-mono tabular-nums text-muted-foreground shrink-0">
												{formatTime(request.meta.timestamp)}
											</span>
											{statusCode != null && (
												<span
													className={`text-xs font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded shrink-0 ${statusClass}`}
												>
													{statusCode}
												</span>
											)}
											{method && (
												<span className="text-xs font-semibold uppercase shrink-0">
													{method}
												</span>
											)}
											{path && (
												<span className="text-xs font-mono text-muted-foreground truncate min-w-0 flex-1">
													{path}
												</span>
											)}
											{summary?.responseTimeMs != null && (
												<span
													className="text-xs font-mono tabular-nums text-muted-foreground shrink-0"
													title="Response time"
												>
													{formatDuration(summary.responseTimeMs)}
												</span>
											)}
											<span
												className="text-[11px] font-mono text-muted-foreground/70 shrink-0 hidden sm:inline"
												title={request.id}
											>
												{request.id.slice(0, 8)}
											</span>
										</button>

										{/* Action buttons stay outside the toggle-expand button so they
										    never get cut off by flex shrinking and have their own hit area. */}
										<div className="flex items-center gap-1 shrink-0">
											<Button
												variant="ghost"
												size="icon"
												onClick={() => setModalRequest(request)}
												title="View Details"
											>
												<Eye className="h-4 w-4" />
											</Button>
											<CopyButton
												variant="ghost"
												size="icon"
												title="Copy as JSON"
												getValueAsync={async () => {
													const full = request.meta.bodiesOmitted
														? await api.getRequestPayload(request.id)
														: request;
													const decoded: RequestPayload & {
														decoded?: true | undefined;
													} = {
														...full,
														request: full.request
															? {
																	...full.request,
																	body: full.request.body
																		? decodeBase64(full.request.body)
																		: null,
																}
															: full.request,
														response: full.response
															? {
																	...full.response,
																	body: full.response.body
																		? decodeBase64(full.response.body)
																		: null,
																}
															: null,
														decoded: true,
													};
													return JSON.stringify(decoded, null, 2);
												}}
											/>
										</div>
									</div>

									{/* Badges row: wraps freely, holds all the non-essential context */}
									{(summary?.model ||
										summary?.completionTier ||
										summary?.project ||
										agent ||
										project ||
										worktreePath ||
										summary?.inboundFormat ||
										summary?.comboName ||
										summary?.apiKeyName ||
										summary?.totalTokens != null ||
										summary?.costUsd != null ||
										summary?.billingType ||
										(summary?.tokensPerSecond ?? 0) > 0 ||
										summary != null ||
										accountLabel ||
										request.meta.rateLimited ||
										isPeak) && (
										<div className="flex flex-wrap items-center gap-1.5 px-3 pb-2 pl-9 text-xs">
											{summary?.model && modelColor && (
												<Badge
													variant="outline"
													className={`text-xs ${modelColor.border} ${modelColor.text}`}
												>
													{summary.model}
												</Badge>
											)}
											{summary?.completionTier && (
												<Badge
													variant="outline"
													className="text-xs"
													title="Provider-reported completion tier"
												>
													Tier: {summary.completionTier}
												</Badge>
											)}
											{project && (
												<Badge
													variant="outline"
													className="text-xs border-violet-500 text-violet-600 dark:text-violet-400"
												>
													<FolderOpen className="h-3 w-3 mr-1" />
													{project}
													{projectSrcLabel && (
														<span className="text-muted-foreground/70 ml-1">
															· {projectSrcLabel}
														</span>
													)}
												</Badge>
											)}
											{worktreePath && (
												<Badge
													variant="outline"
													className="text-xs border-teal-500 text-teal-600 dark:text-teal-400"
												>
													<GitBranch className="h-3 w-3 mr-1" />
													{worktreePath.split("/").filter(Boolean).pop() ||
														"worktree"}
												</Badge>
											)}
											{agent && (
												<Badge variant="secondary" className="text-xs">
													<Bot className="h-3 w-3 mr-1" />
													{agent}
													{agentSrcLabel && (
														<span className="text-muted-foreground/70 ml-1">
															· {agentSrcLabel}
														</span>
													)}
												</Badge>
											)}
											<InboundBadge
												format={summary?.inboundFormat}
												gateway={summary?.inboundGateway}
											/>
											{summary?.comboName && (
												<Badge
													variant="outline"
													className="text-xs border-purple-500 text-purple-500"
												>
													Combo: {summary.comboName}
												</Badge>
											)}
											{summary?.apiKeyName && (
												<Badge variant="outline" className="text-xs">
													<Key className="h-3 w-3 mr-1" />
													{summary.apiKeyName}
												</Badge>
											)}
											{summary?.totalTokens != null && (
												<Badge variant="outline" className="text-xs">
													{formatTokens(summary.totalTokens)} tokens
												</Badge>
											)}
											{summary?.costUsd != null && summary.costUsd > 0 && (
												<Badge variant="default" className="text-xs">
													{formatCost(summary.costUsd)}
												</Badge>
											)}
											{summary?.billingType === "overage" && (
												<Badge
													variant="outline"
													className="text-xs border-orange-500 text-orange-500"
												>
													Overage
												</Badge>
											)}
											{summary?.billingType === "plan" && (
												<Badge
													variant="outline"
													className="text-xs border-teal-500 text-teal-500"
												>
													Plan
												</Badge>
											)}
											{summary?.tokensPerSecond != null &&
												summary.tokensPerSecond > 0 && (
													<Badge variant="secondary" className="text-xs">
														{formatTokensPerSecond(summary.tokensPerSecond)}
													</Badge>
												)}
											{summary && (
												<Badge
													variant="outline"
													className="text-xs border-sky-500 text-sky-600 dark:text-sky-400"
													title="Cache hit %: cache_read / (cache_read + cache_creation + input)"
												>
													{calcCacheHitPct(summary)} cache
												</Badge>
											)}
											{accountLabel && (
												<Badge
													variant="outline"
													className={`text-xs ${accountColor.borderClass} ${accountColor.textClass}`}
												>
													{accountLabel}
												</Badge>
											)}
											{request.meta.rateLimited && (
												<Badge variant="warning" className="text-xs">
													Rate Limited
												</Badge>
											)}
											{isPeak && (
												<Badge
													variant="outline"
													className="text-xs border-orange-500 text-orange-500"
													title={
														peakProvider === "deepseek"
															? "Served during DeepSeek peak hours (01:00–04:00 and 06:00–10:00 UTC, weekdays, excluding Chinese public holidays)"
															: "Served during the provider's peak pricing window"
													}
												>
													Peak
												</Badge>
											)}
										</div>
									)}

									{request.error && (
										<div className="text-xs text-destructive px-3 pb-2 pl-9 break-words">
											Error: {request.error}
										</div>
									)}

									{isExpanded && (
										<div className="px-3 pb-3 pl-9 space-y-3">
											<TokenUsageDisplay summary={summary} />
											<Button
												variant="outline"
												size="sm"
												onClick={() => setModalRequest(request)}
												className="w-full"
											>
												<Eye className="h-4 w-4 mr-2" />
												View More Details
											</Button>
										</div>
									)}
								</div>
							);
						})}
					</div>
				)}
			</CardContent>

			{modalRequest && (
				<RequestDetailsModal
					request={modalRequest}
					summary={modalSummary}
					isOpen={true}
					onClose={() => setModalRequest(null)}
				/>
			)}
		</Card>
	);
}
