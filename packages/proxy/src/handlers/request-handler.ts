import crypto from "node:crypto";
import { TIME_CONSTANTS, ValidationError } from "@better-ccflare/core";
import type { Provider } from "@better-ccflare/providers";
import {
	GATEWAY_INTERNAL_HEADERS,
	REPORT_UPSTREAM_MODEL_HEADER,
	type RequestMeta,
} from "@better-ccflare/types";
import { chatGptCloudflareCookieJar } from "../chatgpt-cloudflare-cookies";
import { ERROR_MESSAGES, INTERNAL_PROBE_SECRET_HEADER } from "./proxy-types";

/**
 * Internal proxy control headers that must NEVER be forwarded to the upstream
 * provider: they gate privileged proxy behaviour (see isInternalProbe), and a
 * provider or custom endpoint that received them — the probe secret above all —
 * could replay them with a marker to forge privileged requests.
 */
function stripInternalControlHeaders(headers: Headers): void {
	headers.delete(INTERNAL_PROBE_SECRET_HEADER);
	headers.delete("x-better-ccflare-auto-refresh");
	headers.delete("x-better-ccflare-keepalive");
	headers.delete("x-better-ccflare-request-id");
	headers.delete("x-better-ccflare-request-stream");
	headers.delete("x-better-ccflare-codex-custom-tools");
	headers.delete("x-better-ccflare-native-responses");
	headers.delete("x-better-ccflare-authenticated-caller");
	headers.delete("x-better-ccflare-exclude-providers");
	headers.delete("x-better-ccflare-codex-continuation");
	headers.delete("x-better-ccflare-prompt-cache-mode");
	headers.delete("x-better-ccflare-prompt-cache-ttl");
	headers.delete("x-better-ccflare-prompt-cache-breakpoint");
	headers.delete("x-better-ccflare-codex-path");
	headers.delete("x-better-ccflare-codex-transport");
	headers.delete("x-better-ccflare-bypass-session");
	headers.delete("x-better-ccflare-account-id");
	headers.delete("x-better-ccflare-skip-cache");
	headers.delete(REPORT_UPSTREAM_MODEL_HEADER);
	for (const name of GATEWAY_INTERNAL_HEADERS) headers.delete(name);
}

/**
 * Creates request metadata for tracking and analytics
 * @param req - The incoming request
 * @param url - The parsed URL
 * @returns Request metadata object
 */
export function createRequestMetadata(req: Request, url: URL): RequestMeta {
	// Extract X-CCFlare-Project header for project-level analytics
	const project = req.headers.get("X-CCFlare-Project") || null;

	// Optional explicit working-directory hint from the client (Path B attribution).
	// When present the resolver uses this directly instead of the heuristic project string.
	//
	// `X-CCFlare-Path` is an accepted alias carrying the same absolute path
	// (SB23-2268). Counted on the maintainer's host 2026-09-18: of the 21 files
	// under ~/Code that set ANTHROPIC_CUSTOM_HEADERS, one named X-CCFlare-CWD and
	// twenty named X-CCFlare-Path, so twenty projects were sending a header no
	// code read. The alias fixes all twenty without editing files this repo does
	// not own. It is a contract with configuration this tree cannot see: accept
	// it, never rename onto it, never withdraw it.
	//
	// The value is a filesystem PATH fed to the resolver, which is why it belongs
	// here and NOT in the project-NAME alias list at usage-collector.ts:135-153.
	// X-CCFlare-CWD wins when both are present.
	const cwdHint =
		req.headers.get("X-CCFlare-CWD") ||
		req.headers.get("X-CCFlare-Path") ||
		null;

	return {
		id: crypto.randomUUID(),
		method: req.method,
		path: url.pathname,
		timestamp: Date.now(),
		headers: req.headers,
		project,
		cwdHint,
	};
}

/**
 * Validates that the provider can handle the requested path
 * @param provider - The provider instance
 * @param pathname - The request path
 * @throws {ValidationError} If provider cannot handle the path
 */
export function validateProviderPath(
	provider: Provider,
	pathname: string,
): void {
	if (!provider.canHandle(pathname)) {
		throw new ValidationError(
			`${ERROR_MESSAGES.PROVIDER_CANNOT_HANDLE}: ${pathname}`,
			"path",
			pathname,
		);
	}
}

/**
 * Prepares request body for analytics and creates body stream factory
 * @param req - The incoming request
 * @returns Object containing the buffered body and stream factory
 */
export async function prepareRequestBody(req: Request): Promise<{
	buffer: ArrayBuffer | null;
	createStream: () => ReadableStream<Uint8Array> | undefined;
}> {
	let buffer: ArrayBuffer | null = null;

	if (req.body) {
		buffer = await req.arrayBuffer();
	}

	return {
		buffer,
		createStream: () => {
			if (!buffer) return undefined;
			return new Response(buffer).body ?? undefined;
		},
	};
}

/**
 * Makes the actual HTTP request to the provider
 * @param targetUrl - The target URL to fetch
 * @param method - HTTP method
 * @param headers - Request headers
 * @param createBodyStream - Function to create request body stream
 * @param hasBody - Whether the request has a body
 * @returns Promise resolving to the response
 */
export async function makeProxyRequest(
	target: string | Request,
	method?: string,
	headers?: Headers,
	createBodyStream?: () => ReadableStream<Uint8Array> | undefined,
	hasBody?: boolean,
	signal?: AbortSignal,
): Promise<Response> {
	// The caller's abort source: either passed explicitly, or already carried by
	// a Request target (Request derivation preserves the signal object). It must
	// survive the header phase — a client that disconnects mid-stream is the
	// primary reason this exists, and that happens long after the headers.
	const callerSignal =
		signal ?? (target instanceof Request ? target.signal : undefined);

	// The header-phase timeout is always armed, independent of the caller
	// signal, and disarmed in `finally` once the headers are in.
	const timeoutController = new AbortController();
	const timeoutId: ReturnType<typeof setTimeout> | null = setTimeout(
		() => timeoutController.abort(),
		TIME_CONSTANTS.PROXY_REQUEST_TIMEOUT_MS,
	);

	// Both reasons must be able to abort the same fetch. Combining them keeps
	// the caller signal live for the whole stream lifetime, whereas replacing
	// one with the other silently drops a client disconnect (upstream leak) or
	// the header timeout.
	const effectiveSignal = callerSignal
		? AbortSignal.any([callerSignal, timeoutController.signal])
		: timeoutController.signal;

	try {
		if (target instanceof Request) {
			const targetUrl = target.url;
			const mutableHeaders = new Headers(target.headers);
			stripInternalControlHeaders(mutableHeaders);
			chatGptCloudflareCookieJar.applyCookieHeader(targetUrl, mutableHeaders);

			const response = await fetch(
				new Request(target, {
					headers: mutableHeaders,
					signal: effectiveSignal,
				}),
			);
			chatGptCloudflareCookieJar.captureFromResponse(targetUrl, response);
			return response;
		}

		const mutableHeaders = new Headers(headers);
		stripInternalControlHeaders(mutableHeaders);
		chatGptCloudflareCookieJar.applyCookieHeader(target, mutableHeaders);

		const response = await fetch(target, {
			// WebIDL treats an `undefined` dictionary member like an absent one, so leaving
			// the key out when no method was passed is what `method: undefined`
			// already did: fetch defaults to GET.
			...(method !== undefined ? { method } : {}),
			headers: mutableHeaders,
			body: createBodyStream?.() ?? null,
			signal: effectiveSignal,
			...(hasBody ? ({ duplex: "half" } as RequestInit) : {}),
		});
		chatGptCloudflareCookieJar.captureFromResponse(target, response);
		return response;
	} finally {
		if (timeoutId) clearTimeout(timeoutId);
	}
}
