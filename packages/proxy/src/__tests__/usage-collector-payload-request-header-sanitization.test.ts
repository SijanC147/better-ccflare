/**
 * Refusal-path payloads must not persist the client's raw auth headers.
 * `preparePayloadForFinalization` writes `startMessage.requestHeaders` into the
 * stored payload JSON, and refusal paths pass the incoming request headers
 * verbatim. Assert the stored payload is sanitized there too.
 *
 * The fork redacts credential header values to "[redacted]" through
 * `redactRequestHeadersForStorage` rather than deleting the keys, so the
 * assertions check the value is replaced and no secret survives anywhere in
 * the stored JSON.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, unlinkSync } from "node:fs";

import {
	AsyncDbWriter,
	DatabaseFactory,
	type DatabaseOperations,
} from "@better-ccflare/database";
import { UsageCollector } from "../usage-collector";
import type { StartMessage } from "../worker-messages";

const TEST_DB_PATH = `${process.env.TMPDIR || "/tmp"}/test-usage-collector-payload-header-sanitization-${process.pid}.db`;

type StoredPayload = {
	request?: { headers?: Record<string, string> };
};

describe("UsageCollector - stored payload request headers are sanitized", () => {
	let dbOps: DatabaseOperations;
	let asyncWriter: AsyncDbWriter;
	let collector: UsageCollector;

	beforeAll(() => {
		try {
			if (existsSync(TEST_DB_PATH)) unlinkSync(TEST_DB_PATH);
		} catch (error) {
			console.warn("Failed to clean up existing test database:", error);
		}
		DatabaseFactory.initialize(TEST_DB_PATH);
		dbOps = DatabaseFactory.getInstance();
		asyncWriter = new AsyncDbWriter();
		collector = new UsageCollector(
			dbOps,
			asyncWriter,
			() => true, // store payloads
			() => {},
		);
	});

	afterAll(async () => {
		collector.dispose();
		try {
			if (existsSync(TEST_DB_PATH)) unlinkSync(TEST_DB_PATH);
		} catch (error) {
			console.warn("Failed to clean up existing test database:", error);
		}
		// Release the singleton, or the next file in this process inherits a
		// handle on the unlinked database (SQLITE_IOERR_VNODE).
		DatabaseFactory.reset();
	});

	function makeStart(
		overrides: Partial<StartMessage> & { requestId: string },
	): StartMessage {
		return {
			type: "start",
			messageId: `msg-${overrides.requestId}`,
			accountId: null,
			method: "POST",
			path: "/v1/messages",
			timestamp: Date.now(),
			requestHeaders: {},
			requestBody: null,
			project: null,
			projectId: null,
			worktreePath: null,
			appliedModel: null,
			originalModel: null,
			responseStatus: 429,
			responseHeaders: {},
			isStream: false,
			providerName: "anthropic",
			accountBillingType: null,
			accountAutoPauseOnOverageEnabled: null,
			accountName: null,
			agentUsed: null,
			comboName: null,
			apiKeyId: null,
			apiKeyName: null,
			retryAttempt: 0,
			failoverAttempts: 0,
			...overrides,
		};
	}

	test("redacts authorization, x-api-key and cookie in the persisted payload", async () => {
		const requestId = "payload-header-sanitize-refusal";
		collector.handleStart(
			makeStart({
				requestId,
				requestHeaders: {
					authorization: "Bearer secret",
					"x-api-key": "secret",
					cookie: "s=1",
					"content-type": "application/json",
				},
			}),
		);
		await collector.handleEnd({ type: "end", requestId, success: false });
		await collector.drain();

		const payload = (await dbOps.getRequestPayload(
			requestId,
		)) as StoredPayload | null;
		if (!payload) throw new Error("expected a stored payload");

		const serialized = JSON.stringify(payload);
		expect(serialized).not.toContain("Bearer secret");
		expect(serialized).not.toContain("secret");
		expect(serialized).not.toContain("s=1");

		const headers = payload.request?.headers;
		if (!headers) throw new Error("expected stored request headers");
		expect(headers["content-type"]).toBe("application/json");
		expect(headers.authorization).toBe("[redacted]");
		expect(headers["x-api-key"]).toBe("[redacted]");
		expect(headers.cookie).toBe("[redacted]");
	});

	test("does nothing when request headers are undefined", async () => {
		const requestId = "payload-header-sanitize-undefined";
		const start = makeStart({ requestId }) as StartMessage;
		start.requestHeaders = undefined as unknown as Record<string, string>;
		collector.handleStart(start);
		await collector.handleEnd({ type: "end", requestId, success: false });
		await collector.drain();

		const payload = (await dbOps.getRequestPayload(
			requestId,
		)) as StoredPayload | null;
		if (!payload) throw new Error("expected a stored payload");
		// redactRequestHeadersForStorage returns an empty record for absent
		// headers, so nothing is invented and the start does not throw.
		expect(payload.request?.headers).toEqual({});
	});
});
