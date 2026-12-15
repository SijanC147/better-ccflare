import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	spyOn,
} from "bun:test";
import { Logger } from "@better-ccflare/logger";
import type { Account } from "@better-ccflare/types";
import { makeAccount } from "../../../testing/account-fixture";
import { AnthropicProvider } from "../provider";

const KNOWN_REFRESH_TOKEN = "fake-refresh-token-do-not-log-0123456789abcdef";
const NEW_ACCESS_TOKEN = "fake-access-token-do-not-log-0123456789abcdef";
const NEW_REFRESH_TOKEN = "fake-new-refresh-token-do-not-log-0123456789abcdef";

function oauthAccount(overrides: Partial<Account> = {}): Account {
	return makeAccount({
		id: "anthropic-1",
		name: "anthropic-test",
		provider: "anthropic",
		refresh_token: KNOWN_REFRESH_TOKEN,
		access_token: "expired-access-token",
		expires_at: 1,
		...overrides,
	});
}

describe("AnthropicProvider.refreshToken logging", () => {
	let originalFetch: typeof fetch;
	let debugSpy: ReturnType<typeof spyOn>;
	let infoSpy: ReturnType<typeof spyOn>;
	let warnSpy: ReturnType<typeof spyOn>;
	let errorSpy: ReturnType<typeof spyOn>;

	beforeEach(() => {
		originalFetch = globalThis.fetch;
		debugSpy = spyOn(Logger.prototype, "debug");
		infoSpy = spyOn(Logger.prototype, "info");
		warnSpy = spyOn(Logger.prototype, "warn");
		errorSpy = spyOn(Logger.prototype, "error");
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
		mock.restore();
	});

	it("never logs the refresh token, only metadata", async () => {
		let sentBody = "";
		globalThis.fetch = mock(async (_input: unknown, init?: RequestInit) => {
			sentBody = String(init?.body ?? "");
			return new Response(
				JSON.stringify({
					access_token: NEW_ACCESS_TOKEN,
					expires_in: 3600,
					refresh_token: NEW_REFRESH_TOKEN,
				}),
				{ status: 200, headers: { "content-type": "application/json" } },
			);
		}) as unknown as typeof fetch;

		const provider = new AnthropicProvider();
		await provider.refreshToken(oauthAccount(), "test-client");

		// The refresh path really did send the live credential to the endpoint.
		expect(sentBody).toContain(KNOWN_REFRESH_TOKEN);

		const logged = JSON.stringify([
			...(debugSpy.mock.calls as unknown[][]),
			...(infoSpy.mock.calls as unknown[][]),
			...(warnSpy.mock.calls as unknown[][]),
			...(errorSpy.mock.calls as unknown[][]),
		]);

		expect(logged).not.toContain(KNOWN_REFRESH_TOKEN);
		// No substring of the secret either (e.g. a 30-char preview).
		expect(logged).not.toContain(KNOWN_REFRESH_TOKEN.substring(0, 30));
		expect(logged).not.toContain(NEW_ACCESS_TOKEN);
		expect(logged).not.toContain(NEW_REFRESH_TOKEN);

		// Metadata the operator needs is still there.
		expect(logged).toContain("refreshTokenLength");
		expect(logged).toContain("hasRefreshToken");
		expect(logged).toContain("test-client");
		expect(logged).toContain("anthropic-test");
	});
});
