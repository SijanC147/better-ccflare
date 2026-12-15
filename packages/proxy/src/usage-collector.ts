import {
	BUFFER_SIZES,
	estimateCostUSD,
	getCostTrackingEpoch,
	isCostTrackingEnabled,
	isCredentialMaskingEnabled,
	redactCredentialsResponseText,
	TIME_CONSTANTS,
} from "@better-ccflare/core";
import { AsyncDbWriter, DatabaseOperations } from "@better-ccflare/database";
import { redactRequestHeadersForStorage } from "@better-ccflare/http-common";
import {
	Logger,
	openObserveEnabled,
	openObserveShipsPayloads,
	shipRequestRecord,
} from "@better-ccflare/logger";
import {
	servedProviderBodyField,
	servedProviderFromBody,
} from "@better-ccflare/providers";
import {
	type AgentAttributionSource,
	NO_ACCOUNT_ID,
	type ProjectAttributionSource,
	type RequestResponse,
} from "@better-ccflare/types";
// Cycle-free subpath (see packages/types/src/request.ts header) — same guard
// the REST handler uses, so both write surfaces narrow identically.
import {
	type PayloadPersistence,
	resolvePayloadPersistence,
	toStreamTerminalState,
} from "@better-ccflare/types/request";
import { formatCost } from "@better-ccflare/ui-common";
import { cacheBodyStore } from "./cache-body-store";
import {
	extractGatewayHintHeadersFromParts,
	type GatewayHintHeaders,
} from "./gateway-hint-headers";
import { tryGetApiKeySpendCounter } from "./handlers/api-key-spend";
import {
	extractInboundMarkerFromParts,
	type InboundMarker,
} from "./inbound-marker";
import { getPeakHoursState } from "./peak-hours";
import {
	extractProjectAttributionFromParts,
	sanitizeProjectName,
} from "./project-attribution";
import { combineChunks } from "./stream-tee";
import { getTokenHarborPeakState } from "./tokenharbor-peak";
import {
	type EndMessage,
	isModelRewrite,
	type StartMessage,
} from "./worker-messages";

interface RequestState {
	costTrackingEpoch: number | null;
	startMessage: StartMessage;
	buffer: string;
	streamDecoder: TextDecoder;
	chunks: Uint8Array[];
	chunksBytes: number;
	chunksTruncated: boolean;
	usage: {
		model?: string | undefined;
		inputTokens?: number;
		cacheReadInputTokens?: number;
		cacheCreationInputTokens?: number;
		outputTokens?: number;
		outputTokensComputed?: number | undefined;
		totalTokens?: number;
		costUsd?: number | undefined;
		/** Cost the provider itself reported; wins over the local estimate. */
		providerCostUsd?: number;
		tokensPerSecond?: number;
		/** Backend named by the provider's own response body (non-stream only). */
		providerServed?: string | undefined;
		/** Provider-reported (applied) tier, from response `usage.service_tier`. */
		completionTier?: string | undefined;
	};
	lastActivity: number;
	createdAt: number; // Capacity eviction ordering
	agentUsed?: string;
	agentAttributionSource?: AgentAttributionSource | null;
	project?: string | null;
	projectAttributionSource?: ProjectAttributionSource | null;
	gatewayHint: GatewayHintHeaders;
	inbound: InboundMarker;
	billingType?: string;
	firstTokenTimestamp?: number;
	lastTokenTimestamp?: number;
	providerFinalOutputTokens?: number;
	shouldSkipLogging?: boolean;
	currentEvent?: string | undefined; // Track SSE event type across chunks
	payloadReleased: boolean;
	/**
	 * Bodies were dropped to bound memory while the header set was kept, so the
	 * row is still written, headers-only. Distinct from payloadReleased, which
	 * drops the header set too and writes no row.
	 */
	bodiesReleased: boolean;
	/**
	 * A memory bound dropped body bytes that had been captured, or refused ones
	 * about to be. Drives meta.bodiesReleased, so a headers-only row, which
	 * never held a body, does not claim one was dropped.
	 */
	bodiesDropped: boolean;
	retainedPayloadBytes: number;
}

interface PreparedPayload {
	/** The `request_payloads` row, or null when this request persists nothing. */
	json: string | null;
	/** Bytes of `json`, reserved against the finalizer and writer bounds. */
	bytes: number;
	/**
	 * The copy the OpenObserve exporter decodes, when it has to differ from
	 * `json`: bodies are shipped but not persisted. Null when `json` serves both
	 * or when nothing is shipped.
	 */
	shipJson: string | null;
	/** Bytes of `shipJson`, reserved alongside `bytes` until it is shipped. */
	shipBytes: number;
}

const log = new Logger("UsageCollector");

/**
 * Turn a serialized payload snapshot into the fields an OpenObserve request
 * record carries.
 *
 * Bodies are stored base64 and are decoded to text here, because a base64 blob
 * is unsearchable. Headers and bodies are shipped as strings and never as
 * nested objects: OpenObserve flattens nested JSON into columns, and a
 * conversation's `messages[]` array would explode the stream's schema.
 *
 * Request headers arrive already passed through redactRequestHeadersForStorage
 * by preparePayloadForFinalization, so credential and x-better-ccflare-* values
 * read "[redacted]" here.
 */
function decodePayloadForShipping(
	payloadJson: string,
): Record<string, unknown> | null {
	try {
		const parsed = JSON.parse(payloadJson) as {
			request?: { headers?: unknown; body?: string | null };
			response?: { status?: number; headers?: unknown; body?: string | null };
		};
		const decodeBody = (
			body: string | null | undefined,
		): string | undefined => {
			if (!body) return undefined;
			return Buffer.from(body, "base64").toString("utf-8");
		};
		const stringifyHeaders = (headers: unknown): string | undefined => {
			if (!headers) return undefined;
			try {
				return JSON.stringify(headers);
			} catch {
				return undefined;
			}
		};
		return {
			requestHeaders: stringifyHeaders(parsed.request?.headers),
			requestBody: decodeBody(parsed.request?.body),
			responseHeaders: stringifyHeaders(parsed.response?.headers),
			responseBody: decodeBody(parsed.response?.body),
		};
	} catch {
		return null;
	}
}

/**
 * The serving account's name and provider, for the record shipped to
 * OpenObserve, so one request stream can be split by account. The account's id
 * already ships as `accountUsed`.
 *
 * Empty when no account served the request. `providerName` on a start message
 * falls back to the server's default provider when there is no account
 * (`response-handler.ts`, and every `accountId: null` start in `proxy.ts`), so
 * shipping it unconditionally would name a provider for an account that does
 * not exist. Never a credential: the name is the operator's own label.
 *
 * Added at the ship site rather than to the `summary` literal, which is typed
 * as the dashboard's `RequestResponse` and feeds the live request feed.
 */
function shippedAccountAttributes(
	startMessage: StartMessage,
): Record<string, string> {
	if (!startMessage.accountId || startMessage.accountId === NO_ACCOUNT_ID) {
		return {};
	}
	const attributes: Record<string, string> = {
		accountProvider: startMessage.providerName,
	};
	if (startMessage.accountName) {
		attributes.accountName = startMessage.accountName;
	}
	return attributes;
}

// Limits to prevent unbounded growth
const MAX_REQUESTS_MAP_SIZE = 10000;
const MAX_MISSING_STATE_WARNINGS = 1000;
const DEFAULT_PRICING_TIMEOUT_MS = 5_000;
const MAX_PRICING_TIMEOUT_MS = 60_000;
const MAX_RESPONSE_BODY_BYTES = 256 * 1024; // 256KB - cap stored response body
const MAX_REQUEST_BODY_BYTES = 4 * 1024 * 1024; // 4MB - afterburn needs full conversation history
const REQUEST_PAYLOAD_RETENTION_MS = 2 * 60 * 1000;
const MAX_ACTIVE_PAYLOAD_BYTES = 100 * 1024 * 1024;
// Detached finalizers are outside requests-map capacity. Bound their serialized
// payload snapshots to the same count/byte envelope as AsyncDbWriter's payload
// queue so a pricing outage cannot retain unbounded conversation bodies.
const MAX_PENDING_PAYLOAD_COUNT = 1000;
const MAX_PENDING_PAYLOAD_BYTES = 100 * 1024 * 1024;

/**
 * Fork header alias: upstream's extractor recognises `x-better-ccflare-project`
 * and the legacy `x-project`, but this fork also ships `X-CCFlare-Project`
 * (see createRequestMetadata). Direct/legacy producers that set only the fork
 * header would otherwise lose project attribution on this fallback path, so map
 * it onto the namespaced name — which also keeps upstream's slug/secret
 * validation applied to it. Explicit `x-better-ccflare-project` always wins.
 */
function withForkProjectHeaderAlias(
	headers: Record<string, string> | null | undefined,
): Record<string, string> | null | undefined {
	if (!headers) return headers;
	let forkValue: string | undefined;
	for (const [key, value] of Object.entries(headers)) {
		const lower = key.toLowerCase();
		if (lower === "x-better-ccflare-project") return headers;
		if (lower === "x-ccflare-project") forkValue = value;
	}
	if (forkValue === undefined) return headers;
	return { ...headers, "x-better-ccflare-project": forkValue };
}

// Check if a request should be logged
function shouldLogRequest(path: string, status: number): boolean {
	// Skip logging .well-known 404s
	if (path.startsWith("/.well-known/") && status === 404) {
		return false;
	}
	return true;
}

function getPricingTimeoutMs(): number {
	const configured = Number(process.env.CF_PRICING_TIMEOUT_MS);
	return Number.isSafeInteger(configured) &&
		configured >= 1 &&
		configured <= MAX_PRICING_TIMEOUT_MS
		? configured
		: DEFAULT_PRICING_TIMEOUT_MS;
}

// Parse SSE lines to extract usage (reuse existing logic)
function parseSSELine(line: string): { event?: string; data?: string } {
	// Handle both "event: message_start" and "event:message_start" formats
	// Some providers use no space after colon, Anthropic uses space
	if (line.startsWith("event: ") || line.startsWith("event:")) {
		const event = line.startsWith("event: ")
			? line.slice(7).trim()
			: line.slice(6).trim();
		return { event };
	}
	// Handle both "data: {...}" and "data:{...}" formats
	if (line.startsWith("data: ") || line.startsWith("data:")) {
		const data = line.startsWith("data: ")
			? line.slice(6).trim()
			: line.slice(5).trim();
		return { data };
	}
	return {};
}

export function shouldParseSSEData(data: string, eventType: string): boolean {
	if (!data.startsWith("{")) return false;

	switch (eventType) {
		case "message_start":
		case "message_delta":
		case "content_block_start":
			return true;
		case "content_block_delta":
			// Text/tool deltas carry no usage; only parse when a usage/message/
			// response key could be present (false positives are harmless).
			return (
				data.includes('"usage"') ||
				data.includes('"message_') ||
				data.includes('"response.')
			);
		default:
			return (
				data.includes("usage") ||
				data.includes("message") ||
				data.includes("model")
			);
	}
}

function processSSELine(line: string, state: RequestState): void {
	const trimmed = line.trim();
	if (!trimmed) return;

	const parsed = parseSSELine(trimmed);
	if (parsed.event) {
		state.currentEvent = parsed.event;
	} else if (
		parsed.data &&
		state.currentEvent &&
		(shouldParseSSEData(parsed.data, state.currentEvent) ||
			// A provider that names its serving backend may do so on a frame the
			// usage gate would skip (message_delta carries `provider` alongside
			// its usage, but a final frame that only carries the label is just as
			// valid). One substring check, and only for those providers.
			(servedProviderBodyField(state.startMessage.providerName) !== null &&
				parsed.data.includes('"provider"')))
	) {
		extractUsageFromData(parsed.data, state.currentEvent, state);
	}
}

/**
 * The provider-reported (applied) completion/service tier, from a `usage`
 * object's `service_tier`. String values only, and empty strings count as
 * absent — this is the tier the provider says it RAN the request on, never a
 * fallback to the tier the client asked for.
 */
function reportedCompletionTier(usage: unknown): string | undefined {
	if (!usage || typeof usage !== "object") return undefined;
	const tier = (usage as { service_tier?: unknown }).service_tier;
	return typeof tier === "string" && tier.length > 0 ? tier : undefined;
}

// Extract usage data from non-stream JSON response bodies
function extractUsageFromJson(
	json: {
		model?: string;
		usage?: {
			input_tokens?: number;
			cache_read_input_tokens?: number;
			cache_creation_input_tokens?: number;
			output_tokens?: number;
			service_tier?: unknown;
		};
	},
	state: RequestState,
): void {
	if (!json) return;

	// The serving backend comes from the same already-parsed body, at zero
	// extra cost. Only providers that state it (OpenRouter `provider`) yield a
	// value; this runs for whole non-stream JSON bodies only, never per SSE
	// frame, and `message_start` carries no such field.
	state.usage.providerServed =
		servedProviderFromBody(state.startMessage.providerName, json) ?? undefined;

	const usageObj = json.usage;
	if (!usageObj) return;

	state.usage.model = json.model ?? state.usage.model;

	const completionTier = reportedCompletionTier(usageObj);
	if (completionTier) state.usage.completionTier = completionTier;

	state.usage.inputTokens = usageObj.input_tokens ?? 0;
	state.usage.cacheReadInputTokens = usageObj.cache_read_input_tokens ?? 0;
	state.usage.cacheCreationInputTokens =
		usageObj.cache_creation_input_tokens ?? 0;
	state.usage.outputTokens = usageObj.output_tokens ?? 0;

	// Calculate total tokens
	const prompt =
		(state.usage.inputTokens ?? 0) +
		(state.usage.cacheReadInputTokens ?? 0) +
		(state.usage.cacheCreationInputTokens ?? 0);
	const completion = state.usage.outputTokens ?? 0;
	state.usage.totalTokens = prompt + completion;
}

function extractUsageFromData(
	data: string,
	eventType: string,
	state: RequestState,
): void {
	try {
		const parsed = JSON.parse(data);

		// The serving backend (OpenRouter `provider`) is named on the terminal
		// frame of a stream. Read it before the usage branches below — one of
		// them returns early on its own usage block, and it must be recorded
		// even on a stream too long for the collector to re-parse at the end.
		const served = servedProviderFromBody(
			state.startMessage.providerName,
			parsed,
		);
		if (served) state.usage.providerServed = served;

		// The provider-reported (applied) tier rides in `usage` on both
		// message_start (`message.usage`) and message_delta (`usage`). Read it
		// before the branches below — message_delta returns early once it has
		// processed its usage block. A frame that names a tier overwrites an
		// earlier frame's value: message_delta is the last report before the
		// stream closes, so its tier is the most current applied one.
		const frameTier =
			reportedCompletionTier(parsed.message?.usage) ??
			reportedCompletionTier(parsed.response?.usage) ??
			reportedCompletionTier(parsed.usage);
		if (frameTier) state.usage.completionTier = frameTier;

		// Handle message_start - check both parsed.type and eventType
		// (Some providers put type in event line, Anthropic puts it in JSON)
		const isMessageStart =
			parsed.type === "message_start" || eventType === "message_start";
		if (isMessageStart) {
			if (parsed.message?.usage) {
				const usage = parsed.message.usage;
				state.usage.inputTokens = usage.input_tokens || 0;
				state.usage.cacheReadInputTokens = usage.cache_read_input_tokens || 0;
				state.usage.cacheCreationInputTokens =
					usage.cache_creation_input_tokens || 0;
				state.usage.outputTokens = usage.output_tokens || 0;
			}
			if (parsed.message?.model) {
				state.usage.model = parsed.message.model;
			}
		}

		// Track streaming start time on first content block
		if (parsed.type === "content_block_start" && !state.firstTokenTimestamp) {
			state.firstTokenTimestamp = Date.now();
		}

		// Handle message_delta - check both parsed.type and eventType
		const isMessageDelta =
			parsed.type === "message_delta" || eventType === "message_delta";
		if (isMessageDelta) {
			state.lastTokenTimestamp = Date.now();

			if (parsed.usage) {
				// Update all token counts from message_delta (authoritative for zai)
				if (parsed.usage.output_tokens !== undefined) {
					state.providerFinalOutputTokens = parsed.usage.output_tokens;
					state.usage.outputTokens = parsed.usage.output_tokens;
				}
				if (parsed.usage.input_tokens !== undefined) {
					state.usage.inputTokens = parsed.usage.input_tokens;
				}
				if (parsed.usage.cache_read_input_tokens !== undefined) {
					state.usage.cacheReadInputTokens =
						parsed.usage.cache_read_input_tokens;
				}
				return; // No further processing needed
			}
			// Even if no usage info, we still set the timestamp for duration calculation
		}

		// Codex Responses-API passthrough streams (declared custom tools bypass
		// the Anthropic transform) carry usage only on the terminal response.*
		// event, nested under response.usage with OpenAI's cache-inclusive
		// input_tokens. Normalize to Anthropic's additive semantics so input
		// excludes cache reads instead of double-counting them.
		const isResponsesTerminal =
			parsed.type === "response.completed" ||
			parsed.type === "response.incomplete" ||
			eventType === "response.completed" ||
			eventType === "response.incomplete";
		if (isResponsesTerminal && parsed.response) {
			state.lastTokenTimestamp = Date.now();
			if (parsed.response.model && !state.usage.model) {
				state.usage.model = parsed.response.model;
			}
			const usage = parsed.response.usage;
			if (usage) {
				const cachedTokens =
					typeof usage.input_tokens_details?.cached_tokens === "number"
						? usage.input_tokens_details.cached_tokens
						: 0;
				if (typeof usage.input_tokens === "number") {
					state.usage.inputTokens = Math.max(
						0,
						usage.input_tokens - cachedTokens,
					);
					state.usage.cacheReadInputTokens = cachedTokens;
				}
				if (
					typeof usage.input_tokens_details?.cache_creation_input_tokens ===
					"number"
				) {
					state.usage.cacheCreationInputTokens =
						usage.input_tokens_details.cache_creation_input_tokens;
				}
				if (typeof usage.output_tokens === "number") {
					state.providerFinalOutputTokens = usage.output_tokens;
					state.usage.outputTokens = usage.output_tokens;
				}
			}
			return;
		}

		// Note: tiktoken-based outputTokensComputed was removed (see refactor notes).
		// The provider's authoritative token counts are used instead.

		// Handle any usage field in the data
		if (parsed.usage) {
			if (parsed.usage.input_tokens !== undefined) {
				state.usage.inputTokens = parsed.usage.input_tokens;
			}
			if (parsed.usage.output_tokens !== undefined) {
				state.usage.outputTokens = parsed.usage.output_tokens;
			}
			if (parsed.usage.cache_read_input_tokens !== undefined) {
				state.usage.cacheReadInputTokens = parsed.usage.cache_read_input_tokens;
			}
			if (parsed.usage.cache_creation_input_tokens !== undefined) {
				state.usage.cacheCreationInputTokens =
					parsed.usage.cache_creation_input_tokens;
			}
		}
	} catch {
		// Silent fail for non-JSON lines
	}
}

function processStreamChunk(
	chunk: Uint8Array,
	state: RequestState,
	maxBufferSize: number,
): void {
	const text = state.streamDecoder.decode(chunk, { stream: true });
	state.buffer += text;
	state.lastActivity = Date.now();

	// Limit buffer size - preserve event boundaries
	if (state.buffer.length > maxBufferSize) {
		const excess = state.buffer.length - maxBufferSize;
		// Find the first newline after cutting the excess to avoid cutting mid-event
		const firstNewlineAfterCut = state.buffer.indexOf("\n", excess);
		if (firstNewlineAfterCut !== -1) {
			state.buffer = state.buffer.slice(firstNewlineAfterCut + 1);
		} else {
			// Fallback: if no newline found, slice from end but this might cut mid-event
			state.buffer = state.buffer.slice(-maxBufferSize);
		}
		// Event context is lost after truncation — a partial event: line may have
		// been discarded, so the next data: line must not inherit a stale type.
		state.currentEvent = undefined;
	}

	let lineStart = 0;
	for (;;) {
		const lineEnd = state.buffer.indexOf("\n", lineStart);
		if (lineEnd === -1) break;

		processSSELine(state.buffer.slice(lineStart, lineEnd), state);
		lineStart = lineEnd + 1;
	}

	if (lineStart > 0) {
		state.buffer = state.buffer.slice(lineStart);
	}
}

/** Release the captured bodies while keeping the header set for the row. */
function releaseBodyState(state: RequestState): void {
	state.chunks.length = 0;
	state.chunksBytes = 0;
	state.chunksTruncated = true;
	state.bodiesReleased = true;
	// Without this, orphaned requests retain full request bodies until the
	// inactivity cleanup configured by CF_STREAM_TIMEOUT_MS runs. See #67.
	state.startMessage.requestBody = null;
}

/** Release payload-only fields while retaining the stream parser/token state. */
function releasePayloadState(state: RequestState): void {
	releaseBodyState(state);
	state.payloadReleased = true;
	state.startMessage.requestHeaders = {};
	state.startMessage.responseHeaders = {};
}

export interface UsageCollectorHealth {
	state: "ready";
}

/**
 * UsageCollector — drop-in replacement for the post-processor Worker.
 *
 * Runs entirely on the main thread so Bun never has a chance to leak the
 * backing stores of Uint8Array values sent across a Worker boundary via
 * structured clone (oven-sh/bun#5709).
 */
export class UsageCollector {
	private readonly requests = new Map<string, RequestState>();
	private readonly missingStateWarnings = new Set<string>();
	private readonly pendingHandleEnds = new Set<Promise<void>>();
	private readonly pendingRequestEnds = new Map<string, number>();
	/** States whose finalizer is running; still open to setProviderCost. */
	private readonly finalizingRequests = new Map<string, RequestState>();
	private readonly pendingPricingFallbacks = new Set<() => void>();
	private cleanupInterval: Timer | null = null;
	// Permanent once drain() is called — collector cannot estimate costs after this.
	private draining = false;
	private activePayloadBytes = 0;
	private pendingPayloadBytes = 0;
	private pendingPayloadCount = 0;
	/** Payloads skipped because their request row was dropped (rate-limits the warn). */
	private payloadsSkippedWithDroppedRow = 0;

	private readonly maxBufferSize: number;
	private readonly pricingTimeoutMs: number;
	private readonly timeoutMs: number;
	/** Whether this collector is the one `tryGetUsageCollector()` returns. */
	private isSingleton = false;

	constructor(
		private readonly dbOps: DatabaseOperations,
		private readonly asyncWriter: AsyncDbWriter,
		private readonly getStorePayloads: () => boolean,
		private readonly onSummary: (summary: RequestResponse) => void,
		// Fork feature: when true, payloads are persisted with request/response
		// bodies stripped (headers + metadata only), whether or not
		// getStorePayloads is on. See persistsHeaders / persistsBodies.
		private readonly getHeadersOnly: () => boolean = () => false,
	) {
		this.maxBufferSize =
			Number(
				process.env.CF_STREAM_USAGE_BUFFER_KB ||
					BUFFER_SIZES.STREAM_USAGE_BUFFER_KB,
			) * 1024;
		this.pricingTimeoutMs = getPricingTimeoutMs();
		this.timeoutMs = Number(
			process.env.CF_STREAM_TIMEOUT_MS || TIME_CONSTANTS.STREAM_TIMEOUT_DEFAULT,
		);

		// A collector built directly (tests, embedded use) is not the global one:
		// it must not replace or clear the singleton.
		this.isSingleton = _usageCollector === null;
		if (this.isSingleton) _usageCollector = this;
		this.startCleanupInterval();
	}

	handleStart(msg: StartMessage): void {
		// A reused request ID is a new lifecycle and should be eligible for a fresh
		// missing-state warning if it is later evicted.
		this.missingStateWarnings.delete(msg.requestId);
		const replacedState = this.requests.get(msg.requestId);
		if (replacedState) {
			this.freeRequestState(replacedState);
			this.requests.delete(msg.requestId);
			tryGetApiKeySpendCounter()?.releaseReservation(msg.requestId);
		}

		// Check if we should skip logging this request
		const shouldSkip = !shouldLogRequest(msg.path, msg.responseStatus);

		// Emergency cleanup if map is at capacity (shouldn't happen with periodic cleanup)
		if (this.requests.size >= MAX_REQUESTS_MAP_SIZE) {
			log.error(
				`Requests map at capacity (${MAX_REQUESTS_MAP_SIZE})! Running emergency cleanup...`,
			);
			this.cleanupStaleRequests();

			// If still at capacity after cleanup, force evict oldest 10%
			if (this.requests.size >= MAX_REQUESTS_MAP_SIZE) {
				const toRemove = Math.floor(MAX_REQUESTS_MAP_SIZE * 0.1);
				const sortedByAge = Array.from(this.requests.entries()).sort(
					(a, b) => a[1].createdAt - b[1].createdAt,
				);

				log.error(
					`Emergency cleanup insufficient, force evicting ${toRemove} oldest entries...`,
				);

				for (let i = 0; i < toRemove; i++) {
					const [id, state] = sortedByAge[i];
					this.freeRequestState(state);
					this.requests.delete(id);
					tryGetApiKeySpendCounter()?.releaseReservation(id);
				}
			}
		}

		// Create request state
		const now = Date.now();
		const state: RequestState = {
			costTrackingEpoch:
				msg.costTrackingEpoch !== undefined
					? msg.costTrackingEpoch
					: isCostTrackingEnabled()
						? getCostTrackingEpoch()
						: null,
			startMessage: msg,
			buffer: "",
			streamDecoder: new TextDecoder(),
			chunks: [],
			chunksBytes: 0,
			chunksTruncated: false,
			usage: {},
			lastActivity: now,
			createdAt: now,
			// Pure observability metadata (see gateway-hint-headers.ts) — extracted
			// once here from the raw header map every StartMessage already
			// carries, regardless of which code path constructed it. Absent
			// headers (the normal case) resolve to an all-null object.
			gatewayHint: extractGatewayHintHeadersFromParts(msg.requestHeaders),
			inbound: extractInboundMarkerFromParts(msg.requestHeaders),
			shouldSkipLogging: shouldSkip,
			payloadReleased: false,
			bodiesReleased: false,
			bodiesDropped: false,
			retainedPayloadBytes: 0,
		};

		// Use agent from message if provided
		if (msg.agentUsed) {
			state.agentUsed = msg.agentUsed;
			log.debug(`Agent '${msg.agentUsed}' used for request ${msg.requestId}`);
		}
		state.agentAttributionSource = msg.agentAttributionSource ?? "none";

		// Tri-state source contract: an authoritative source label on the StartMessage
		// (a concrete value or "none") is honored without recomputation; a legacy
		// message that carries a project but no source is tagged "none"; a fully
		// legacy/direct message with neither is recomputed via the shared helper.
		if (msg.projectAttributionSource != null) {
			// Authoritative source, but still sanitize the value — a legacy/direct
			// producer could pair a real source label with an unsanitized project
			// (control chars, ANSI, overlong). Drop to "none" if nothing survives.
			const sanitized = sanitizeProjectName(msg.project);
			state.project = sanitized;
			state.projectAttributionSource = sanitized
				? msg.projectAttributionSource
				: "none";
		} else if (msg.project) {
			// Legacy message: project set, no source. Sanitize and tag "none".
			state.project = sanitizeProjectName(msg.project);
			state.projectAttributionSource = "none";
		} else {
			const extracted = extractProjectAttributionFromParts(
				withForkProjectHeaderAlias(msg.requestHeaders),
				msg.requestBody,
			);
			state.project = extracted.project;
			state.projectAttributionSource = extracted.projectAttributionSource;
		}
		if (state.project) {
			log.debug(
				`Project '${state.project}' extracted for request ${msg.requestId}`,
			);
		}

		// Detect billing type from response headers
		const overageInUse =
			msg.responseHeaders["anthropic-ratelimit-unified-overage-in-use"];
		const overageStatus =
			msg.responseHeaders["anthropic-ratelimit-unified-overage-status"];
		if (overageInUse === "true") {
			state.billingType = "overage";
			// Auto-pause on overage: if the account has auto_pause_on_overage enabled and we're
			// in overage mode, pause the account so future requests route to other accounts
			if (msg.accountAutoPauseOnOverageEnabled === 1 && msg.accountId) {
				const accountId = msg.accountId;
				const accountName = msg.accountName || "unknown";
				log.info(
					`Auto-pausing account '${accountName}' (${accountId}) due to overage detection (auto-pause-on-overage enabled)`,
				);
				this.asyncWriter.enqueue(async () => {
					await this.dbOps.pauseAccount(accountId, "overage");
				});
			}
		} else if (
			overageStatus === "rejected" ||
			overageStatus === "org_level_disabled"
		) {
			state.billingType = "plan";
		} else if (msg.accountBillingType) {
			// Account has explicit billing type override
			state.billingType = msg.accountBillingType;
		} else {
			// Providers with subscription plans default to "plan" billing;
			// all others (anthropic-compatible, openai-compatible, etc.) are API
			const planProviders = new Set([
				"anthropic",
				"zai",
				"alibaba-coding-plan",
				"ollama",
				"ollama-cloud",
				"qwen",
				"codex",
			]);
			state.billingType = planProviders.has(msg.providerName) ? "plan" : "api";
		}

		if (!this.shouldRetainPayload()) {
			this.releaseRequestPayload(state);
		} else if (!this.retainsBodies()) {
			// Headers-only: the header set is kept for the payload row, the body is
			// not needed by anything past this point (project attribution above has
			// already read it), so it is not held for the request's lifetime.
			state.startMessage.requestBody = null;
		} else {
			const requestBodyBytes = msg.requestBody
				? Buffer.byteLength(msg.requestBody)
				: 0;
			if (
				this.activePayloadBytes + requestBodyBytes >
				MAX_ACTIVE_PAYLOAD_BYTES
			) {
				this.asyncWriter.recordPayloadDrop(requestBodyBytes);
				log.warn(
					`Active payload budget exceeded; disabling payload capture for ${msg.requestId} (request_bytes=${requestBodyBytes}, active_payload_bytes=${this.activePayloadBytes})`,
				);
				this.releaseRetainedBodies(state, true);
			} else {
				state.retainedPayloadBytes = requestBodyBytes;
				this.activePayloadBytes += requestBodyBytes;
			}
		}

		this.requests.set(msg.requestId, state);

		// Skip all database operations for ignored requests
		if (shouldSkip) {
			log.debug(`Skipping logging for ${msg.path} (${msg.responseStatus})`);
			return;
		}

		// Account usage counters are incremented once per upstream response by
		// processProxyResponse (updateAccountMetadata). Incrementing here too
		// doubled request_count/total_requests/session_request_count.
	}

	handleChunk(requestId: string, data: Uint8Array): void {
		const state = this.requests.get(requestId);
		if (!state) {
			this.warnMissingState(requestId);
			return;
		}

		if (!this.shouldRetainPayload() && !state.payloadReleased) {
			this.releaseRequestPayload(state);
		}

		// Store chunk for later payload saving (capped at MAX_RESPONSE_BODY_BYTES).
		// Headers-only storage never needs the response body, so nothing is held.
		if (
			this.retainsBodies() &&
			!state.payloadReleased &&
			!state.chunksTruncated
		) {
			const remaining = MAX_RESPONSE_BODY_BYTES - state.chunksBytes;
			const bytesToCapture = Math.min(data.byteLength, Math.max(0, remaining));
			if (this.activePayloadBytes + bytesToCapture > MAX_ACTIVE_PAYLOAD_BYTES) {
				this.asyncWriter.recordPayloadDrop(
					state.retainedPayloadBytes + bytesToCapture,
				);
				log.warn(
					`Active payload budget exceeded; disabling payload capture for ${requestId} (incoming_bytes=${bytesToCapture}, request_payload_bytes=${state.retainedPayloadBytes}, active_payload_bytes=${this.activePayloadBytes})`,
				);
				this.releaseRetainedBodies(state, true);
			} else {
				if (bytesToCapture > 0) {
					// Always copy: an incoming view can cover only a few bytes of a much
					// larger backing ArrayBuffer. Retaining the view would defeat byte
					// accounting by keeping the entire backing allocation alive.
					const captured = data.slice(0, bytesToCapture);
					state.chunks.push(captured);
					state.chunksBytes += bytesToCapture;
					state.retainedPayloadBytes += bytesToCapture;
					this.activePayloadBytes += bytesToCapture;
				}
				if (bytesToCapture < data.byteLength) state.chunksTruncated = true;
			}
		}

		// Always process for usage extraction regardless of truncation
		processStreamChunk(data, state, this.maxBufferSize);
	}

	hasPendingRequest(requestId: string): boolean {
		return (
			this.requests.has(requestId) || this.pendingRequestEnds.has(requestId)
		);
	}

	handleEnd(msg: EndMessage): Promise<void> {
		this.pendingRequestEnds.set(
			msg.requestId,
			(this.pendingRequestEnds.get(msg.requestId) ?? 0) + 1,
		);
		const promise = this._handleEndInternal(msg);
		this.pendingHandleEnds.add(promise);
		const cleanup = () => {
			this.pendingHandleEnds.delete(promise);
			const remaining = (this.pendingRequestEnds.get(msg.requestId) ?? 1) - 1;
			if (remaining > 0) this.pendingRequestEnds.set(msg.requestId, remaining);
			else this.pendingRequestEnds.delete(msg.requestId);
			if (!this.hasPendingRequest(msg.requestId))
				tryGetApiKeySpendCounter()?.releaseReservation(msg.requestId);
		};
		promise.then(cleanup, cleanup);
		return promise;
	}

	/**
	 * Await all in-flight handleEnd promises then flush the AsyncDbWriter
	 * queue to completion before process exit.
	 */
	async drain(): Promise<void> {
		this.draining = true;
		for (const forceFallback of [...this.pendingPricingFallbacks]) {
			forceFallback();
		}
		// handleEnd can register more work while an earlier snapshot is settling.
		// Keep taking snapshots until the finalizer set is genuinely quiescent so
		// writer disposal cannot race later metadata/payload enqueues.
		while (this.pendingHandleEnds.size > 0) {
			await Promise.allSettled([...this.pendingHandleEnds]);
		}
		await this.asyncWriter.dispose();
	}

	/**
	 * Seed the serving backend discovered outside the collector (the response
	 * processor reads it from the provider's body as soon as the response
	 * arrives). Seeding the state means the row `handleEnd` INSERTs already
	 * carries it — the label no longer depends on a later UPDATE racing that
	 * INSERT — and a body over the capture cap, which the collector cannot
	 * re-parse at the end, still records it.
	 *
	 * Returns false when the collector holds no state for `requestId` (it
	 * never started it, or already finalised it); the caller then writes the
	 * row itself.
	 */
	setProviderServed(requestId: string, providerServed: string): boolean {
		const state = this.requests.get(requestId);
		if (!state) return false;
		state.usage.providerServed = providerServed;
		return true;
	}

	/**
	 * Seed the cost the provider reported for a request. The collector
	 * estimates only when this is absent, so the provider's own number is what
	 * the row and the per-API-key spend counter use.
	 *
	 * Returns false when the collector holds no state for `requestId`; the
	 * caller then writes the row itself.
	 */
	setProviderCost(requestId: string, costUsd: number): boolean {
		const state =
			this.requests.get(requestId) ?? this.finalizingRequests.get(requestId);
		if (!state) return false;
		state.usage.providerCostUsd = costUsd;
		return true;
	}

	getHealth(): UsageCollectorHealth {
		return { state: "ready" };
	}

	dispose(): void {
		this.stopCleanupInterval();
	}

	private async _handleEndInternal(msg: EndMessage): Promise<void> {
		const state = this.requests.get(msg.requestId);
		if (!state) {
			this.warnMissingState(msg.requestId);
			return;
		}
		// Atomically transfer ownership to this finalizer before its first await.
		// This keeps capacity cleanup from freeing the state while pricing resolves,
		// and prevents this lifecycle from later deleting a reused request ID.
		// The state stays reachable until pricing and spend recording finish, so
		// a provider cost discovered during the pricing await still lands on this
		// request (see setProviderCost) instead of falling back to a row UPDATE
		// that races the INSERT below. It lives in its own map, not `requests`:
		// capacity cleanup and missing-state checks must keep treating the
		// request as gone.
		this.requests.delete(msg.requestId);

		const { startMessage } = state;
		const responseTime = Date.now() - startMessage.timestamp;

		// Skip all database operations for ignored requests
		if (state.shouldSkipLogging) {
			this.freeRequestState(state);
			return;
		}

		// Registered only past every early return: an entry left behind here is
		// never visited by cleanup.
		this.finalizingRequests.set(msg.requestId, state);

		// Flush any incomplete multi-byte UTF-8 sequences held in the streaming decoder
		const trailing = state.streamDecoder.decode();
		if (trailing) {
			state.buffer += trailing;
			const lines = state.buffer.split("\n");
			state.buffer = lines.pop() ?? "";
			for (const line of lines) {
				processSSELine(line, state);
			}
		}

		// For non-stream responses, extract usage data from response body
		if (!state.usage.model && msg.responseBody) {
			try {
				const decoded = Buffer.from(msg.responseBody, "base64").toString(
					"utf-8",
				);
				const json = JSON.parse(decoded);
				extractUsageFromJson(json, state);
			} catch {
				// Ignore parse errors
			}
		}

		// Payload serialization must happen before pricing yields. Once the bounded
		// snapshot is reserved, the detached finalizer no longer needs to retain the
		// original multi-megabyte request/chunk/header graph.
		let preparedPayload = this.preparePayloadForFinalization(state, msg);
		this.freeRequestState(state);

		// Calculate total tokens and cost
		let spendRecordedAt: number | undefined;
		if (state.usage.model) {
			const model = state.usage.model;
			// Use provider's authoritative count if available, fallback to computed
			const finalOutputTokens =
				state.providerFinalOutputTokens ??
				state.usage.outputTokens ??
				state.usage.outputTokensComputed ??
				0;

			// Update usage with final values
			state.usage.outputTokens = finalOutputTokens;
			state.usage.outputTokensComputed = undefined; // Clear to avoid confusion

			state.usage.totalTokens =
				(state.usage.inputTokens || 0) +
				finalOutputTokens +
				(state.usage.cacheReadInputTokens || 0) +
				(state.usage.cacheCreationInputTokens || 0);

			try {
				if (
					isCostTrackingEnabled() &&
					state.costTrackingEpoch === getCostTrackingEpoch()
				) {
					// The provider's own number is authoritative; the catalogue
					// estimate only fills in when the provider reported none. Read
					// it after the await: the provider parser may seed it while
					// pricing is in flight.
					const estimate = await this.estimateCostWithDeadline(
						startMessage.requestId,
						model,
						() =>
							estimateCostUSD(model, {
								inputTokens: state.usage.inputTokens,
								outputTokens: finalOutputTokens,
								cacheReadInputTokens: state.usage.cacheReadInputTokens,
								cacheCreationInputTokens: state.usage.cacheCreationInputTokens,
							}),
					);
					state.usage.costUsd = state.usage.providerCostUsd ?? estimate;
				}
				if (
					!isCostTrackingEnabled() ||
					state.costTrackingEpoch !== getCostTrackingEpoch()
				) {
					state.usage.costUsd = undefined;
				}
			} catch (error) {
				if (preparedPayload) {
					this.releasePreparedPayload(preparedPayload);
					preparedPayload = null;
				}
				throw error;
			}
			// Spend becomes chargeable when pricing finishes, which can be after
			// EOF and an operator's reset. Keep this separate from response latency
			// and persist the same instant even when the async writer runs later.
			spendRecordedAt =
				state.usage.costUsd === undefined ? undefined : Date.now();

			// Per-API-key spend counter: the request's cost has just become
			// known, and this is the only place in the process where that is
			// true. The api key id is already on the StartMessage, so the
			// increment costs one Map lookup and no query.
			//
			// It runs BEFORE the row is enqueued for the async writer, on
			// purpose: the counter is the thing the proxy enforces against and
			// must not lag behind a write that may be queued, delayed or (under
			// backpressure) dropped. The periodic resync is what reconciles the
			// two afterwards.
			//
			// `tryGet...` and never `get...`: a key with no limit has no counter
			// entry and a deployment with no limits at all has no counter, and
			// neither may pay for this feature.
			if (state.usage.costUsd !== undefined)
				tryGetApiKeySpendCounter()?.record(
					startMessage.apiKeyId,
					state.usage.costUsd,
					state.usage.model,
					spendRecordedAt,
					startMessage.requestId,
					startMessage.limitModel ?? startMessage.originalModel ?? null,
				);

			// Calculate tokens per second - zai specific vs other providers
			if (finalOutputTokens > 0) {
				const totalDurationSec = responseTime / 1000;

				if (totalDurationSec > 0) {
					// Check if this is a zai model (glm-*)
					const isZaiModel = state.usage.model?.startsWith("glm-");

					if (isZaiModel) {
						// For zai models, use total response time (more intuitive for users)
						state.usage.tokensPerSecond = finalOutputTokens / totalDurationSec;
						if (
							process.env.DEBUG?.includes("worker") ||
							process.env.DEBUG === "true" ||
							process.env.NODE_ENV === "development"
						) {
							log.debug(
								`ZAI token/s calculation: ${finalOutputTokens} tokens / ${totalDurationSec}s = ${state.usage.tokensPerSecond} tok/s (using total response time: ${responseTime}ms)`,
							);
						}
					} else {
						// For other providers (like Anthropic), use streaming duration if available
						if (state.firstTokenTimestamp && state.lastTokenTimestamp) {
							const streamingDurationMs =
								state.lastTokenTimestamp - state.firstTokenTimestamp;
							const streamingDurationSec = streamingDurationMs / 1000;

							if (streamingDurationMs > 0) {
								// Use streaming duration for generation speed
								state.usage.tokensPerSecond =
									finalOutputTokens / streamingDurationSec;
								if (
									process.env.DEBUG?.includes("worker") ||
									process.env.DEBUG === "true" ||
									process.env.NODE_ENV === "development"
								) {
									log.info(
										`Token/s calculation (streaming): ${finalOutputTokens} tokens / ${streamingDurationSec}s = ${state.usage.tokensPerSecond} tok/s (streaming duration: ${streamingDurationMs}ms)`,
									);
								}
							} else {
								// Fallback to total response time
								state.usage.tokensPerSecond =
									finalOutputTokens / totalDurationSec;
								if (
									process.env.DEBUG?.includes("worker") ||
									process.env.DEBUG === "true" ||
									process.env.NODE_ENV === "development"
								) {
									log.info(
										`Token/s calculation (fallback): ${finalOutputTokens} tokens / ${totalDurationSec}s = ${state.usage.tokensPerSecond} tok/s (total response time: ${responseTime}ms)`,
									);
								}
							}
						} else {
							// No streaming timestamps available, use total response time
							state.usage.tokensPerSecond =
								finalOutputTokens / totalDurationSec;
							if (
								process.env.DEBUG?.includes("worker") ||
								process.env.DEBUG === "true" ||
								process.env.NODE_ENV === "development"
							) {
								log.info(
									`Token/s calculation (no timestamps): ${finalOutputTokens} tokens / ${totalDurationSec}s = ${state.usage.tokensPerSecond} tok/s (total response time: ${responseTime}ms)`,
								);
							}
						}
					}
				} else {
					// If response time is 0, use a very small duration
					state.usage.tokensPerSecond = finalOutputTokens / 0.001;
					if (
						process.env.DEBUG?.includes("worker") ||
						process.env.DEBUG === "true" ||
						process.env.NODE_ENV === "development"
					) {
						log.info(
							`Token/s calculation (instant): ${finalOutputTokens} tokens / 0.001s = ${state.usage.tokensPerSecond} tok/s`,
						);
					}
				}
			}
		}

		// Update request with final data
		if (
			process.env.DEBUG?.includes("worker") ||
			process.env.DEBUG === "true" ||
			process.env.NODE_ENV === "development"
		) {
			log.debug(`Saving final request data for ${startMessage.requestId}`);
		}
		const projectAtEnd = state.project ?? null;
		const modelRewritten = isModelRewrite(
			startMessage.originalModel,
			startMessage.appliedModel,
		);
		// Pricing is done and the usage below is final: a later setProviderCost
		// must fall back to a row UPDATE rather than mutate this snapshot.
		this.finalizingRequests.delete(msg.requestId);

		// A provider cost is known even when the model is not (a body the
		// collector could not parse), and finalization below only prices inside
		// its model branch. Charge it here so the spend counter does not miss it.
		if (!state.usage.model && state.usage.providerCostUsd !== undefined) {
			if (
				isCostTrackingEnabled() &&
				state.costTrackingEpoch === getCostTrackingEpoch()
			) {
				tryGetApiKeySpendCounter()?.record(
					startMessage.apiKeyId,
					state.usage.providerCostUsd,
					null,
					Date.now(),
					startMessage.requestId,
					startMessage.limitModel ?? startMessage.originalModel ?? null,
				);
			}
		}
		// No preliminary INSERT needed — dashboard tracks pending requests via SSE events, not DB queries.
		const rowQueued = this.asyncWriter.enqueue(async () => {
			try {
				await this.dbOps.saveRequest(
					startMessage.requestId,
					startMessage.method,
					startMessage.path,
					startMessage.accountId,
					startMessage.responseStatus,
					msg.success,
					msg.error || null,
					responseTime,
					startMessage.failoverAttempts,
					state.usage.model
						? {
								model: state.usage.model,
								promptTokens:
									(state.usage.inputTokens || 0) +
									(state.usage.cacheReadInputTokens || 0) +
									(state.usage.cacheCreationInputTokens || 0),
								completionTokens: state.usage.outputTokens,
								totalTokens: state.usage.totalTokens,
								costUsd: state.usage.costUsd,
								// Keep original breakdown for payload
								inputTokens: state.usage.inputTokens,
								outputTokens: state.usage.outputTokens,
								cacheReadInputTokens: state.usage.cacheReadInputTokens,
								cacheCreationInputTokens: state.usage.cacheCreationInputTokens,
								tokensPerSecond: state.usage.tokensPerSecond,
								providerServed: state.usage.providerServed,
								completionTier: state.usage.completionTier,
							}
						: undefined,
					state.agentUsed,
					startMessage.apiKeyId || undefined,
					startMessage.apiKeyName || undefined,
					projectAtEnd,
					state.billingType,
					startMessage.comboName || null,
					// Only persist when an actual rewrite occurred — leaves both
					// columns null for the (overwhelmingly common) unchanged case
					// instead of duplicating the `model` column's value.
					modelRewritten ? startMessage.originalModel : null,
					modelRewritten ? startMessage.appliedModel : null,
					state.projectAttributionSource ?? null,
					state.agentAttributionSource ?? null,
					msg.streamTerminalState ?? null,
					startMessage.clientSessionId ?? null,
					state.gatewayHint.requestClass,
					state.gatewayHint.agentType,
					state.gatewayHint.prevToolDurations,
					state.gatewayHint.compaction,
					state.gatewayHint.contextCompacted,
					// Stamp the row with the request's start, not the moment this
					// queued write runs: the live summary already reports the start
					// timestamp, and any reload must classify the same request the
					// same way (e.g. peak vs off-peak near a window boundary).
					startMessage.timestamp,
					startMessage.limitModel ?? null,
					spendRecordedAt,
					// Fork path-based attribution (resolver-derived project id +
					// worktree path) and the inbound marker. Positional, and
					// deliberately kept after upstream's parameters so upstream's
					// list stays a contiguous prefix — see
					// DatabaseOperations.saveRequest.
					startMessage.projectId ?? null,
					startMessage.worktreePath ?? null,
					state.inbound.format,
					state.inbound.gateway,
				);
			} catch (error) {
				log.error(
					`Failed to save request for ${startMessage.requestId}:`,
					error,
				);
			}
		});

		const requestId = startMessage.requestId;
		// Bodies for the OpenObserve record are taken here, at the exact point
		// the payload is either handed to the database or dropped. When
		// store_payloads is off the snapshot is released immediately after, so
		// nothing this ships is ever written to disk.
		let shippedBodies: Record<string, unknown> | null = null;
		if (preparedPayload) {
			if (openObserveShipsPayloads()) {
				const shipSource = preparedPayload.shipJson ?? preparedPayload.json;
				if (shipSource) shippedBodies = decodePayloadForShipping(shipSource);
			}
			if (preparedPayload.json !== null && rowQueued) {
				this.enqueuePreparedPayload(requestId, preparedPayload);
			} else {
				if (preparedPayload.json !== null) {
					// The row was dropped by metadata backpressure, so queueing the
					// payload would violate request_payloads' FK and fail as a job.
					// Count it as a drop and release the reserved bytes instead.
					this.asyncWriter.recordPayloadDrop(preparedPayload.bytes);
					this.payloadsSkippedWithDroppedRow++;
					if (this.payloadsSkippedWithDroppedRow % 100 === 1) {
						log.warn(
							`Skipping payload for dropped request row ${requestId} (bytes=${preparedPayload.bytes}). Total skipped: ${this.payloadsSkippedWithDroppedRow}`,
						);
					}
				}
				this.releasePreparedPayload(preparedPayload);
			}
			preparedPayload = null;
		}

		// Log if we have usage
		if (state.usage.model && startMessage.accountId !== NO_ACCOUNT_ID) {
			if (
				process.env.DEBUG?.includes("worker") ||
				process.env.DEBUG === "true" ||
				process.env.NODE_ENV === "development"
			) {
				log.debug(
					`Usage for request ${startMessage.requestId}: Model: ${state.usage.model}, ` +
						`Tokens: ${state.usage.totalTokens || 0}, Cost: ${formatCost(state.usage.costUsd)}`,
				);
			}
		}

		// Build summary for real-time updates
		const summary: RequestResponse = {
			id: startMessage.requestId,
			timestamp: new Date(startMessage.timestamp).toISOString(),
			method: startMessage.method,
			path: startMessage.path,
			accountUsed: startMessage.accountId,
			statusCode: startMessage.responseStatus,
			success: msg.success,
			errorMessage: msg.error || null,
			responseTimeMs: responseTime,
			failoverAttempts: startMessage.failoverAttempts,
			model: state.usage.model,
			promptTokens: state.usage.inputTokens,
			completionTokens: state.usage.outputTokens,
			totalTokens: state.usage.totalTokens,
			inputTokens: state.usage.inputTokens,
			cacheReadInputTokens: state.usage.cacheReadInputTokens,
			cacheCreationInputTokens: state.usage.cacheCreationInputTokens,
			outputTokens: state.usage.outputTokens,
			costUsd: state.usage.costUsd,
			agentUsed: state.agentUsed,
			tokensPerSecond: state.usage.tokensPerSecond,
			apiKeyId: startMessage.apiKeyId || undefined,
			apiKeyName: startMessage.apiKeyName || undefined,
			project: state.project ?? undefined,
			billingType: state.billingType,
			originalModel: startMessage.originalModel || undefined,
			limitModel: startMessage.limitModel || undefined,
			appliedModel: startMessage.appliedModel || undefined,
			comboName: startMessage.comboName || undefined,
			// The REST list derives this from the persisted status_code
			// (http-api handlers/requests.ts); this is the status handed to
			// saveRequest above, so the live row and a later fetch agree on the
			// Rate Limited badge (SB23-3995).
			rateLimited: startMessage.responseStatus === 429,
			projectAttributionSource: state.projectAttributionSource ?? undefined,
			agentAttributionSource: state.agentAttributionSource ?? undefined,
			clientSessionId: startMessage.clientSessionId ?? undefined,
			// Same values handed to saveRequest above — see the comment on
			// streamTerminalState just below for why the live summary and the
			// persisted row must agree instead of only converging after reload.
			gatewayHintRequestClass: state.gatewayHint.requestClass ?? undefined,
			gatewayHintAgentType: state.gatewayHint.agentType ?? undefined,
			gatewayHintPrevToolDurations:
				state.gatewayHint.prevToolDurations ?? undefined,
			gatewayHintCompaction: state.gatewayHint.compaction ?? undefined,
			gatewayHintContextCompacted:
				state.gatewayHint.contextCompacted ?? undefined,
			inboundFormat: state.inbound.format ?? undefined,
			inboundGateway: state.inbound.gateway ?? undefined,
			providerServed: state.usage.providerServed,
			completionTier: state.usage.completionTier,
			// Peak state at the request's own timestamp, for the provider that
			// served it — the same server-computed shape /api/accounts serves.
			// The Requests tab badges a row from this summary alone, and the
			// dashboard cannot compute it itself: DeepSeek's rule needs the
			// Chinese holiday calendar, which only the server holds. A summary
			// that disagreed with createRequestsSummaryHandler would make the
			// badge appear on the live tick and vanish on reload.
			// TokenHarbor has no provider-wide window: its peak state is a
			// property of the model the account actually called, so that model
			// narrows the question. Prefer the served model — `usage.model`,
			// then the agent-rewritten `appliedModel` — because the persisted
			// row is classified from the same one; using the client's model
			// (`limitModel`/`originalModel`) here would let a rewrite show the
			// badge live and drop it on reload, or the reverse. The helper still
			// resolves the account's own remaps onto the listing's ids.
			peakHours:
				startMessage.accountId && startMessage.accountId !== NO_ACCOUNT_ID
					? (getPeakHoursState(
							startMessage.providerName,
							startMessage.timestamp,
						) ??
						getTokenHarborPeakState(
							startMessage.accountId,
							state.usage.model ??
								startMessage.appliedModel ??
								startMessage.limitModel ??
								startMessage.originalModel ??
								null,
							startMessage.timestamp,
							false,
						))
					: null,
			// Same value handed to saveRequest above, so a dashboard does not have
			// to reload before a request shows its terminal state. Note this is
			// the value as REPORTED, not as persisted: the save is an
			// AsyncDbWriter job that may be dropped when the metadata queue is
			// saturated, and its own failures are logged rather than propagated —
			// so under write pressure the live summary can show a state that no
			// later /api/requests fetch will confirm. That gap predates this field
			// and applies to the whole row, not just this value.
			//
			// Narrowed with the same guard as the REST path even though the
			// producer only emits known states: both surfaces feed one field, and
			// hardening one of them is how the two drift apart.
			streamTerminalState: toStreamTerminalState(msg.streamTerminalState),
		};

		if (openObserveEnabled()) {
			shipRequestRecord({
				...summary,
				worktreePath: startMessage.worktreePath ?? undefined,
				projectId: startMessage.projectId ?? undefined,
				...shippedAccountAttributes(startMessage),
				...(shippedBodies ?? {}),
			});
		}

		// Notify cacheBodyStore and emit summary for real-time updates
		cacheBodyStore.onSummary(
			startMessage.requestId,
			state.usage.cacheCreationInputTokens,
		);
		this.onSummary(summary);
	}

	/**
	 * Whether a `request_payloads` row is written at all. Headers-only storage
	 * writes one (headers and metadata, no bodies) even with store_payloads off:
	 * store_payloads governs bodies, and the headers-only switch promises
	 * headers. SB23-2572: before this, headers-only was a sub-mode of
	 * store_payloads and silently wrote nothing when store_payloads was off.
	 */
	private persistsHeaders(): boolean {
		return this.payloadPersistence() !== "none";
	}

	/** Whether that row carries the request and response bodies. */
	private persistsBodies(): boolean {
		return this.payloadPersistence() === "full";
	}

	private payloadPersistence(): PayloadPersistence {
		return resolvePayloadPersistence(
			this.getStorePayloads(),
			this.getHeadersOnly(),
		);
	}

	/**
	 * Whether the payload snapshot (headers, and bodies when retainsBodies) must
	 * be kept in memory to the end of the lifecycle. Local persistence is one
	 * reason; shipping bodies to OpenObserve is the other, and it is
	 * independent: with nothing persisted and shipping on, the bodies are held
	 * only long enough to be posted and are never written to the database.
	 */
	private shouldRetainPayload(): boolean {
		return this.persistsHeaders() || openObserveShipsPayloads();
	}

	/** Whether the request and response bodies are needed at finalization. */
	private retainsBodies(): boolean {
		return this.persistsBodies() || openObserveShipsPayloads();
	}

	private releaseRequestPayload(state: RequestState): void {
		this.activePayloadBytes = Math.max(
			0,
			this.activePayloadBytes - state.retainedPayloadBytes,
		);
		state.retainedPayloadBytes = 0;
		releasePayloadState(state);
	}

	/**
	 * Drop what a memory bound says must go. Bodies always; the header set only
	 * when no row will be written, because it is a few KB and it is the part of
	 * the row headers-only storage exists to keep. Before SB23-2572 a long
	 * stream lost its header set here and wrote no row at all.
	 *
	 * `dropped` says whether body bytes are actually being lost, which is what
	 * meta.bodiesReleased reports; the release itself runs either way, because
	 * it also stops any later capture on the request.
	 */
	private releaseRetainedBodies(state: RequestState, dropped: boolean): void {
		if (!this.persistsHeaders()) {
			this.releaseRequestPayload(state);
			return;
		}
		if (dropped) state.bodiesDropped = true;
		this.activePayloadBytes = Math.max(
			0,
			this.activePayloadBytes - state.retainedPayloadBytes,
		);
		state.retainedPayloadBytes = 0;
		releaseBodyState(state);
	}

	/** Whether the state holds any body bytes a release would drop. */
	private holdsBodies(state: RequestState): boolean {
		return (
			state.retainedPayloadBytes > 0 ||
			state.chunks.length > 0 ||
			state.startMessage.requestBody !== null
		);
	}

	private freeRequestState(state: RequestState): void {
		this.releaseRequestPayload(state);
		state.buffer = "";
	}

	private preparePayloadForFinalization(
		state: RequestState,
		msg: EndMessage,
	): PreparedPayload | null {
		if (!this.shouldRetainPayload() || state.payloadReleased) return null;

		const { startMessage } = state;
		// Three independent decisions. The row is written when headers are
		// persisted; it carries bodies only when store_payloads is on and
		// headers-only is off; OpenObserve gets bodies whenever it ships them,
		// which is why a headers-only row can need a second, full copy.
		const persistHeaders = this.persistsHeaders();
		const persistBodies = this.persistsBodies();
		const shipBodies = openObserveShipsPayloads();
		const needBodies = persistBodies || shipBodies;
		const separateShipCopy = shipBodies && !persistBodies;
		const estimatedRequestBytes = needBodies
			? (startMessage.requestBody?.length ?? 0)
			: 0;
		// msg.responseBody is already a text string (no inflation needed), but
		// state.chunksBytes is raw bytes that get base64-encoded before storage
		// (see combineChunks(...).toString("base64") below), which inflates
		// size by ~33% — scale the estimate accordingly for the streaming case.
		const estimatedResponseBytes = needBodies
			? (msg.responseBody?.length ?? Math.ceil((state.chunksBytes * 4) / 3))
			: 0;
		const estimatedPayloadBytes =
			estimatedRequestBytes +
			estimatedResponseBytes +
			2048 +
			(separateShipCopy && persistHeaders ? 2048 : 0);
		const estimatedPendingBytes =
			this.pendingPayloadBytes + estimatedPayloadBytes;

		if (
			this.pendingPayloadCount >= MAX_PENDING_PAYLOAD_COUNT ||
			estimatedPendingBytes > MAX_PENDING_PAYLOAD_BYTES ||
			!this.asyncWriter.canAcceptPayload(estimatedPendingBytes)
		) {
			this.asyncWriter.recordPayloadDrop(estimatedPayloadBytes);
			log.warn(
				`Backpressure: skipping payload persistence for ${startMessage.requestId} (estimated_bytes=${estimatedPayloadBytes}, pending_finalizer_bytes=${this.pendingPayloadBytes}, pending_finalizer_count=${this.pendingPayloadCount})`,
			);
			return null;
		}

		let responseBody: string | null = null;
		let requestBody: string | null = null;
		if (needBodies) {
			if (msg.responseBody) {
				responseBody = msg.responseBody;
			} else if (state.chunks.length > 0) {
				const combined = combineChunks(state.chunks);
				if (combined.length > 0) responseBody = combined.toString("base64");
			}

			// Request bodies are already masked at ingress; only the stored response
			// needs scrubbing here.
			if (isCredentialMaskingEnabled() && responseBody) {
				const decoded = Buffer.from(responseBody, "base64").toString("utf8");
				if (decoded.length > 0) {
					const redacted = redactCredentialsResponseText(decoded);
					if (redacted !== decoded) {
						responseBody = Buffer.from(redacted, "utf8").toString("base64");
					}
				}
			}

			requestBody = startMessage.requestBody;
			if (requestBody) {
				const rawBytes = Buffer.byteLength(requestBody, "base64");
				if (rawBytes > MAX_REQUEST_BODY_BYTES) {
					requestBody = Buffer.from(requestBody, "base64")
						.subarray(0, MAX_REQUEST_BODY_BYTES)
						.toString("base64");
				}
			}
		}

		// Redacted here, at the one point every producer's header set passes on
		// its way to the database or OpenObserve, and not only at the producer:
		// the refusal and pool-exhausted paths in proxy.ts stage raw req.headers.
		const requestHeaders = redactRequestHeadersForStorage(
			startMessage.requestHeaders,
		);
		const meta = {
			accountId: startMessage.accountId || NO_ACCOUNT_ID,
			timestamp: startMessage.timestamp,
			success: msg.success,
			isStream: startMessage.isStream,
			retry: startMessage.retryAttempt,
			project: state.project ?? undefined,
			projectAttributionSource: state.projectAttributionSource ?? undefined,
			agentAttributionSource: state.agentAttributionSource ?? undefined,
			// A memory bound dropped the bodies before the request finished, so a
			// null body here means "not kept", not "empty".
			bodiesReleased: state.bodiesDropped || undefined,
			// Only for providers that expose one — other payloads unchanged.
			providerRequestId: startMessage.providerRequestId ?? undefined,
		};
		const serialize = (withBodies: boolean): string =>
			JSON.stringify({
				request: {
					headers: requestHeaders,
					body: withBodies ? requestBody : null,
				},
				response: {
					status: startMessage.responseStatus,
					headers: startMessage.responseHeaders,
					body: withBodies ? responseBody : null,
				},
				meta,
			});
		const payloadJson = persistHeaders ? serialize(persistBodies) : null;
		const shipJson = separateShipCopy ? serialize(true) : null;
		responseBody = null;
		requestBody = null;

		const payloadBytes = payloadJson ? Buffer.byteLength(payloadJson) : 0;
		const shipBytes = shipJson ? Buffer.byteLength(shipJson) : 0;
		const totalPendingBytes =
			this.pendingPayloadBytes + payloadBytes + shipBytes;
		if (
			totalPendingBytes > MAX_PENDING_PAYLOAD_BYTES ||
			!this.asyncWriter.canAcceptPayload(totalPendingBytes)
		) {
			this.asyncWriter.recordPayloadDrop(payloadBytes + shipBytes);
			log.warn(
				`Backpressure: skipping payload persistence for ${startMessage.requestId} after serialization (bytes=${payloadBytes + shipBytes}, pending_finalizer_bytes=${this.pendingPayloadBytes})`,
			);
			return null;
		}

		this.pendingPayloadBytes = totalPendingBytes;
		this.pendingPayloadCount++;
		return { json: payloadJson, bytes: payloadBytes, shipJson, shipBytes };
	}

	private enqueuePreparedPayload(
		requestId: string,
		payload: PreparedPayload,
	): void {
		// Both reservations return in the finally below; from there the writer's
		// own enqueuePayload accounting covers the row.
		const json = payload.json;
		if (json === null) {
			this.releasePreparedPayload(payload);
			return;
		}
		try {
			const accepted = this.asyncWriter.enqueuePayload(
				requestId,
				payload.bytes,
				async () => {
					try {
						await this.dbOps.saveRequestPayloadRaw(requestId, json);
					} catch (error) {
						log.error(`Failed to save payload for ${requestId}:`, error);
					}
				},
			);
			if (!accepted) {
				log.warn(
					`Payload write rejected post-serialization for ${requestId} (bytes=${payload.bytes})`,
				);
			}
		} finally {
			this.releasePreparedPayload(payload);
		}
	}

	private releaseShipCopy(payload: PreparedPayload): void {
		if (payload.shipBytes === 0 && payload.shipJson === null) return;
		this.pendingPayloadBytes = Math.max(
			0,
			this.pendingPayloadBytes - payload.shipBytes,
		);
		payload.shipBytes = 0;
		payload.shipJson = null;
	}

	private releasePreparedPayload(payload: PreparedPayload): void {
		this.releaseShipCopy(payload);
		this.pendingPayloadBytes = Math.max(
			0,
			this.pendingPayloadBytes - payload.bytes,
		);
		this.pendingPayloadCount = Math.max(0, this.pendingPayloadCount - 1);
	}

	private cleanupStaleRequests(): void {
		const now = Date.now();
		let removedCount = 0;

		// 1. Bound payload retention independently of stream lifetime. Active
		// streams keep their parser/token state, but pings cannot keep multi-MB
		// request bodies and captured response chunks alive indefinitely.
		for (const [id, state] of this.requests) {
			const age = now - state.createdAt;
			if (
				!state.payloadReleased &&
				!state.bodiesReleased &&
				age > REQUEST_PAYLOAD_RETENTION_MS
			) {
				// A headers-only request never held a body, so there is nothing to
				// warn about; the release still runs to stop any later capture.
				const held = this.holdsBodies(state);
				if (held) {
					log.warn(
						`Request ${id} is still active after ${Math.round(age / 1000)}s; releasing retained payload fields`,
					);
				}
				this.releaseRetainedBodies(state, held);
			}
		}

		// 2. Remove inactive requests (orphaned). A stream may legitimately run
		// for much longer than the inactivity timeout, so lifecycle age alone must
		// never evict it while chunks (including provider pings) are still arriving.
		for (const [id, state] of this.requests) {
			const inactivity = now - state.lastActivity;
			if (inactivity > this.timeoutMs) {
				log.warn(
					`Request ${id} appears orphaned (no activity for ${Math.round(inactivity / 1000)}s), removing...`,
				);
				this.freeRequestState(state);
				this.requests.delete(id);
				tryGetApiKeySpendCounter()?.releaseReservation(id);
				removedCount++;
			}
		}

		// 3. Enforce size limit by evicting oldest entries
		if (this.requests.size > MAX_REQUESTS_MAP_SIZE) {
			const excess = this.requests.size - MAX_REQUESTS_MAP_SIZE;
			const sortedByAge = Array.from(this.requests.entries()).sort(
				(a, b) => a[1].createdAt - b[1].createdAt,
			);

			log.warn(
				`Requests map size (${this.requests.size}) exceeds limit (${MAX_REQUESTS_MAP_SIZE}), evicting ${excess} oldest entries...`,
			);

			for (let i = 0; i < excess; i++) {
				const [id, state] = sortedByAge[i];
				this.freeRequestState(state);
				this.requests.delete(id);
				tryGetApiKeySpendCounter()?.releaseReservation(id);
				removedCount++;
			}
		}

		if (removedCount > 0 || this.requests.size > 0) {
			log.info(
				`requests.size=${this.requests.size} after cleanup (removed=${removedCount})`,
			);
		}
	}

	private async estimateCostWithDeadline(
		requestId: string,
		model: string,
		estimate: () => Promise<number>,
	): Promise<number> {
		if (this.draining) {
			log.warn(
				"Pricing estimate skipped during drain; using zero-cost fallback",
				{
					model,
					requestId,
				},
			);
			return 0;
		}

		let timeoutHandle: Timer | undefined;
		let settled = false;
		let resolveFallback: (value: number) => void = () => {};
		const fallback = new Promise<number>((resolve) => {
			resolveFallback = resolve;
			timeoutHandle = setTimeout(() => {
				if (settled) return;
				settled = true;
				log.warn("Pricing estimate timed out; using zero-cost fallback", {
					model,
					requestId,
					timeoutMs: this.pricingTimeoutMs,
				});
				resolve(0);
			}, this.pricingTimeoutMs);
		});
		const forceFallback = () => {
			if (settled) return;
			settled = true;
			log.warn(
				"Pricing estimate cancelled during drain; using zero-cost fallback",
				{ model, requestId },
			);
			resolveFallback(0);
		};
		this.pendingPricingFallbacks.add(forceFallback);

		const estimatePromise = Promise.resolve()
			.then(estimate)
			.then(
				(value) => {
					settled = true;
					return value;
				},
				(error) => {
					settled = true;
					throw error;
				},
			);
		try {
			return await Promise.race([estimatePromise, fallback]);
		} finally {
			this.pendingPricingFallbacks.delete(forceFallback);
			if (timeoutHandle) clearTimeout(timeoutHandle);
		}
	}

	private warnMissingState(requestId: string): void {
		if (this.missingStateWarnings.has(requestId)) return;

		log.warn(`No state found for request ${requestId}`);
		this.missingStateWarnings.add(requestId);

		if (this.missingStateWarnings.size > MAX_MISSING_STATE_WARNINGS) {
			const oldestRequestId = this.missingStateWarnings.keys().next().value;
			if (oldestRequestId !== undefined) {
				this.missingStateWarnings.delete(oldestRequestId);
			}
		}
	}

	private startCleanupInterval(): void {
		if (!this.cleanupInterval) {
			// Run cleanup every 30 seconds
			this.cleanupInterval = setInterval(() => {
				this.cleanupStaleRequests();
			}, 30000);
			// Allow process to exit if no other work is pending
			this.cleanupInterval.unref();
		}
	}

	private stopCleanupInterval(): void {
		if (this.cleanupInterval) {
			clearInterval(this.cleanupInterval);
			this.cleanupInterval = null;
		}
		if (this.isSingleton && _usageCollector === this) _usageCollector = null;
	}
}

// Singleton — instantiated lazily by initUsageCollector()
let _usageCollector: UsageCollector | null = null;

/**
 * Initialize (or return the existing) singleton UsageCollector.
 * Must be called after initPayloadEncryption() and after DatabaseFactory
 * is set up, because it creates its own DatabaseOperations + AsyncDbWriter
 * (unless a shared instance is passed via `sharedDbOps`).
 *
 * Awaits schema setup/migrations (initializeAsync is idempotent — safe to
 * call on an already-initialized shared instance) before returning, so no
 * caller can enqueue a write against a PostgreSQL database that hasn't been
 * migrated yet.
 *
 * The `onSummary` callback is called once per completed request and should
 * emit requestEvents + drive cacheBodyStore.
 */
export async function initUsageCollector(
	getStorePayloads: () => boolean,
	onSummary: (summary: RequestResponse) => void,
	sharedDbOps?: DatabaseOperations,
	getHeadersOnly: () => boolean = () => false,
): Promise<UsageCollector> {
	if (_usageCollector) return _usageCollector;

	const dbOps = sharedDbOps ?? new DatabaseOperations();
	await dbOps.initializeAsync();
	const asyncWriter = new AsyncDbWriter();

	_usageCollector = new UsageCollector(
		dbOps,
		asyncWriter,
		getStorePayloads,
		onSummary,
		getHeadersOnly,
	);
	return _usageCollector;
}

/**
 * Returns the singleton UsageCollector. Throws if initUsageCollector() has
 * not been called yet.
 */
export function getUsageCollector(): UsageCollector {
	if (!_usageCollector) {
		throw new Error(
			"UsageCollector not initialized — call initUsageCollector() first",
		);
	}
	return _usageCollector;
}

/**
 * Returns the singleton or null if not yet initialized.
 * Use in shutdown / health paths where a pre-init call must be a no-op.
 */
export function tryGetUsageCollector(): UsageCollector | null {
	return _usageCollector;
}

/**
 * Hand a provider-reported cost to the collector, mirroring
 * recordDiscoveredProviderServed: seeding the state means the row `handleEnd`
 * INSERTs and the per-API-key spend counter both use the provider's number.
 * When the collector holds no state for the request — it already finalised it
 * — the row is written via `write` (a COALESCE UPDATE), as the fallback only.
 *
 * Returns true when the value was dealt with, false when the fallback write
 * failed (the collector never throws).
 */
export async function recordProviderCost(
	collector: UsageCollector | null,
	requestId: string,
	costUsd: number,
	write: (requestId: string, costUsd: number) => Promise<void>,
): Promise<boolean> {
	if (collector?.setProviderCost(requestId, costUsd)) return true;
	try {
		await write(requestId, costUsd);
		return true;
	} catch {
		return false;
	}
}

/**
 * Record the serving backend the response processor discovered, through the
 * same collector the response handler feeds with start/chunk/end.
 *
 * Prefers seeding the collector state (see UsageCollector.setProviderServed):
 * the label is then part of the row `handleEnd` INSERTs, independent of the
 * order in which the two background jobs finish. When the collector holds no
 * state for the request — it already finalised it, or there is none — the row
 * is written via `write` (updateRequestProviderServed) as the fallback only.
 *
 * Returns true when the value was dealt with, false when the fallback write
 * failed (the collector never throws).
 */
export async function recordDiscoveredProviderServed(
	collector: UsageCollector | null,
	requestId: string,
	providerServed: string,
	write: (requestId: string, providerServed: string) => Promise<void>,
): Promise<boolean> {
	if (collector?.setProviderServed(requestId, providerServed)) return true;
	try {
		await write(requestId, providerServed);
		return true;
	} catch {
		return false;
	}
}
