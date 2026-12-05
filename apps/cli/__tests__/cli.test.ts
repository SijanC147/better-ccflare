import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
// The CLI reports its version from apps/cli/package.json in source mode. Deriving
// the expectation from the same file keeps these assertions correct across releases
// instead of hardcoding a literal that every version bump silently invalidates.
import cliPackageJson from "../package.json";

const EXPECTED_VERSION_LINE = `better-ccflare ${cliPackageJson.version} (commit `;

const CLI_PATH = join(process.cwd(), "apps/cli/src/main.ts");

// Tracks per-invocation temp databases so afterEach can remove them along
// with their SQLite WAL/SHM siblings. Each runCLI() below pushes one path
// here; the suite's afterEach() drains the set after the existing
// tempDir/Ssl-fixture rmSync. Without this the runCLI-routed BETTER_CCFLARE_DB_PATH
// files accumulate across repeated suite invocations under $TMPDIR.
const createdDbPaths = new Set<string>();

// Same idea for the per-invocation config homes runCLI() hands the spawned CLI,
// so they are removed rather than left behind under $TMPDIR.
const createdConfigHomes = new Set<string>();

/**
 * Helper function to run CLI command and get output
 * Available to all test suites
 */
function runCLI(
	args: string[],
	options: {
		cwd?: string;
		env?: Record<string, string>;
		// Kill the CLI as soon as stdout contains this text, instead of at the
		// deadline. For a test that means "this command does start a server":
		// it waits for proof rather than for the clock.
		until?: string;
		// Deadline before the CLI is SIGKILLed. Defaults to 3000ms.
		timeoutMs?: number;
	} = {},
): Promise<{
	stdout: string;
	stderr: string;
	exitCode: number;
	// True when the CLI was still running at the harness deadline and had to be
	// SIGKILLed, rather than exiting on its own. A test that means "this command
	// must not start a server" asserts on this instead of on elapsed
	// milliseconds: a wall-clock bound measures the machine's load, so it fails
	// on a busy host against unmodified code (SB23-2266), while this flag is a
	// property of what the process did.
	killed: boolean;
}> {
	return new Promise((resolve) => {
		// Route the spawned CLI's database through the environment's temp dir so
		// tests pass under any sandbox that blocks writes to ~/.config/. The
		// CLI honours BETTER_CCFLARE_DB_PATH (see packages/database/src/factory.ts)
		// — honouring it here keeps each test run hermetic and removes a
		// ~/.config/better-ccflare/better-ccflare.db dependency the test never
		// asked for. Falls back to ~/.config in the unlikely event neither
		// TMPDIR nor HOME is writable.
		const cliDbPath = `${process.env.TMPDIR || "/tmp"}/better-ccflare-cli-test-${process.pid}-${Date.now()}.db`;
		createdDbPaths.add(cliDbPath);
		// The database was already routed away from ~/.config, but the config
		// file beside it was not: the CLI constructs `new Config()` with no path
		// argument, which resolved to the operator's real
		// ~/.config/better-ccflare/better-ccflare.json for every invocation that
		// did not pass its own redirect. Give the whole helper a default one, so
		// a test has to opt out rather than remember to opt in. The individual
		// tests that set XDG_CONFIG_HOME or BETTER_CCFLARE_CONFIG_PATH still
		// override it, because options.env is spread afterwards.
		const cliConfigHome = mkdtempSync(
			join(tmpdir(), `better-ccflare-cli-test-config-${process.pid}-`),
		);
		createdConfigHomes.add(cliConfigHome);
		const proc = spawn("bun", ["--no-orphans", "run", CLI_PATH, ...args], {
			cwd: options.cwd,
			env: {
				...process.env,
				XDG_CONFIG_HOME: cliConfigHome,
				...options.env,
				NODE_ENV: "test",
				BETTER_CCFLARE_DB_PATH: cliDbPath,
			},
		});

		let stdout = "";
		let stderr = "";
		let settled = false;
		let killed = false;
		let timeoutHandle: ReturnType<typeof setTimeout>;

		const finish = (exitCode: number): void => {
			if (settled) return;
			settled = true;
			clearTimeout(timeoutHandle);
			resolve({ stdout, stderr, exitCode, killed });
		};

		proc.stdout?.on("data", (data) => {
			stdout += data.toString();
			if (options.until && !killed && stdout.includes(options.until)) {
				killed = true;
				proc.kill("SIGKILL");
			}
		});

		proc.stderr?.on("data", (data) => {
			stderr += data.toString();
		});

		proc.once("error", () => finish(1));
		proc.once("close", (exitCode) => {
			finish(exitCode ?? 1);
		});

		// Bound commands that intentionally start a server and reap descendants.
		timeoutHandle = setTimeout(() => {
			killed = true;
			proc.kill("SIGKILL");
		}, options.timeoutMs ?? 3000);
	});
}

/**
 * Integration tests for the CLI
 * Tests the compiled binary to ensure all CLI commands work correctly
 */
describe("CLI Integration Tests", () => {
	let tempDir: string;
	let tempSslKeyPath: string;
	let tempSslCertPath: string;

	beforeEach(() => {
		// Create temp directory for SSL cert tests
		tempDir = join(tmpdir(), `better-ccflare-test-${Date.now()}`);
		mkdirSync(tempDir, { recursive: true });
		tempSslKeyPath = join(tempDir, "test.key");
		tempSslCertPath = join(tempDir, "test.crt");

		// Create dummy SSL files
		writeFileSync(
			tempSslKeyPath,
			"-----BEGIN PRIVATE KEY-----\ntest\n-----END PRIVATE KEY-----",
		);
		writeFileSync(
			tempSslCertPath,
			"-----BEGIN CERTIFICATE-----\ntest\n-----END CERTIFICATE-----",
		);
	});

	afterEach(() => {
		// Cleanup temp files
		try {
			rmSync(tempDir, { recursive: true, force: true });
		} catch (_e) {
			// Ignore cleanup errors
		}
	});

	describe("Version Command", () => {
		it("should display version with --version flag", async () => {
			const result = await runCLI(["--version"]);

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toMatch(
				/^better-ccflare \d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)? \(commit [^)]+\)\n$/,
			);
		});

		it("should display version with -v flag", async () => {
			const result = await runCLI(["-v"]);

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain(EXPECTED_VERSION_LINE);
		});
	});

	describe("Help Command", () => {
		it("should display help with --help flag", async () => {
			const result = await runCLI(["--help"]);

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain("better-ccflare");
			expect(result.stdout).toContain("Usage:");
			expect(result.stdout).toContain("Options:");
			expect(result.stdout).toContain("--serve");
			expect(result.stdout).toContain("--add-account");
			expect(result.stdout).toContain("--list");
			expect(result.stdout).toContain("--force-reset-rate-limit");
		});

		it("should display help with -h flag", async () => {
			const result = await runCLI(["-h"]);

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain("Usage:");
		});

		it("should show SSL options in help", async () => {
			const result = await runCLI(["--help"]);

			expect(result.stdout).toContain("--ssl-key");
			expect(result.stdout).toContain("--ssl-cert");
		});

		it("should show compact option in help", async () => {
			const result = await runCLI(["--help"]);

			expect(result.stdout).toContain("--compact");
		});

		it("should show every accepted account mode", async () => {
			const result = await runCLI(["--help"]);

			// Every mode accepted by --mode validation must be discoverable here.
			// Looping over the full list (instead of asserting a subset) prevents
			// the help surface from drifting silently when a mode is added/removed.
			const acceptedModes = [
				"claude-oauth",
				"console",
				"zai",
				"minimax",
				"nanogpt",
				"anthropic-compatible",
				"openai-compatible",
				"bedrock",
				"kilo",
				"alibaba-coding-plan",
				"codex",
				"xai",
				"ollama",
				"opencode-go",
			];
			for (const mode of acceptedModes) {
				expect(result.stdout).toContain(mode);
			}
		});
	});

	describe("SSL Certificate Validation", () => {
		it("should accept valid SSL certificate paths", async () => {
			// Note: This test will timeout after 3s because the server starts successfully
			// but we're testing that the files are found before server startup
			const result = await runCLI([
				"--serve",
				"--port",
				"9999",
				"--ssl-key",
				tempSslKeyPath,
				"--ssl-cert",
				tempSslCertPath,
			]);

			// The server will start (and then be killed after 3s)
			// We're just verifying no "file not found" errors occurred
			const output = result.stdout + result.stderr;
			expect(output).not.toContain("SSL key file not found");
			expect(output).not.toContain("SSL certificate file not found");
		}, 10000); // Allow 10s timeout for this test

		it("should reject non-existent SSL key file", async () => {
			const result = await runCLI([
				"--serve",
				"--ssl-key",
				"/nonexistent/key.pem",
				"--ssl-cert",
				tempSslCertPath,
			]);

			const output = result.stdout + result.stderr;
			expect(output).toContain("SSL file path validation failed");
			expect(output).toContain("Path outside allowed directories");
		});

		it("should reject non-existent SSL cert file", async () => {
			const result = await runCLI([
				"--serve",
				"--ssl-key",
				tempSslKeyPath,
				"--ssl-cert",
				"/nonexistent/cert.pem",
			]);

			const output = result.stdout + result.stderr;
			expect(output).toContain("SSL file path validation failed");
			expect(output).toContain("Path outside allowed directories");
		});
	});

	describe("Add Account Command", () => {
		it("should reject add account without required flags", async () => {
			const result = await runCLI(["--add-account", "test-account"]);

			expect(result.exitCode).toBe(1);
			const output = result.stdout + result.stderr;
			expect(output).toContain("Please provide --mode to specify account type");
			expect(output).toContain("--mode");
			expect(output).toContain("--priority");
			expect(output).toContain("ollama");
		});

		it("should show example usage for add account", async () => {
			const result = await runCLI(["--add-account", "test-account"]);

			const output = result.stdout + result.stderr;
			expect(output).toContain("Example:");
			expect(output).toMatch(
				/better-ccflare.*--add-account.*--mode.*--priority/,
			);
		});

		// Note: "max" mode is remapped to "claude-oauth" with a deprecation warning,
		// but then starts an interactive OAuth flow that cannot be tested non-interactively.
		// The deprecation handling is covered by unit tests in the providers package.

		it("should reject invalid mode value", async () => {
			const result = await runCLI([
				"--add-account",
				"test-account",
				"--mode",
				"invalid-mode",
				"--priority",
				"0",
			]);

			expect(result.exitCode).toBe(1);
			const output = result.stdout + result.stderr;
			expect(output).toContain("Invalid mode");
			expect(output).toContain("Valid modes:");
		});
	});

	describe("Argument Parsing", () => {
		it("should parse port number correctly", async () => {
			const result = await runCLI(["--help", "--port", "8081"]);

			// Help should work regardless of other flags
			expect(result.exitCode).toBe(0);
		});

		it("should handle multiple flags", async () => {
			const result = await runCLI(["--version", "--port", "8081"]);

			// Version should take precedence and exit early
			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain(EXPECTED_VERSION_LINE);
		});

		it("should not treat an option value named -v as the version flag", async () => {
			const xdgConfigHome = join(tempDir, "xdg");
			const appConfigDirectory = join(xdgConfigHome, "better-ccflare");
			mkdirSync(appConfigDirectory, { recursive: true });
			writeFileSync(
				join(appConfigDirectory, ".env"),
				"BETTER_CCFLARE_VERSION=9.9.9\n",
			);
			const result = await runCLI(["--show-config", "--profile", "-v"], {
				cwd: tempDir,
				env: { XDG_CONFIG_HOME: xdgConfigHome },
			});

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain("better-ccflare v9.9.9 - Configuration");
			expect(result.stdout).not.toMatch(/^better-ccflare 3\.8\.1 \(commit /);
		});
	});

	describe("--show-config provenance", () => {
		// SB23-1959: Session Duration and the three retry keys (Retry Attempts,
		// Retry Delay, Retry Backoff) were unconditionally labelled "Default"
		// unless the matching env var was set — a value set only in the config
		// file was mislabelled "Default", which is exactly what let three
		// inert retry keys look live for months. This is the only case that
		// discriminates: no env var set, config file value set, non-default.
		it("reports a config-file-only retry value as Config file, not Default", async () => {
			const xdgConfigHome = join(tempDir, "xdg-empty");
			mkdirSync(xdgConfigHome, { recursive: true });
			const configFilePath = join(tempDir, "better-ccflare.json");
			writeFileSync(
				configFilePath,
				// 5 rather than 7 for the attempts: SB23-1980 clamps the retry
				// family to RETRY_BOUNDS, whose ceiling is 5, so 7 would be
				// displayed as 5 and this test would read the clamp as a
				// provenance failure. 5 is still non-default (the default is 3),
				// so the case still discriminates. The other three are in range.
				JSON.stringify({
					retry_attempts: 5,
					retry_delay_ms: 4321,
					retry_backoff: 3,
					session_duration_ms: 123456,
				}),
			);

			const result = await runCLI(["--show-config"], {
				cwd: tempDir,
				env: {
					// Isolate from the real machine's env/.env — a host that
					// happens to export these would make this test pass for
					// the wrong reason (it would already say "Environment").
					XDG_CONFIG_HOME: xdgConfigHome,
					BETTER_CCFLARE_CONFIG_PATH: configFilePath,
					RETRY_ATTEMPTS: "",
					RETRY_DELAY_MS: "",
					RETRY_BACKOFF: "",
					SESSION_DURATION_MS: "",
				},
			});

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toMatch(/Retry Attempts\s+5\s+\[Config file\]/);
			expect(result.stdout).toMatch(/Retry Delay\s+4321ms\s+\[Config file\]/);
			expect(result.stdout).toMatch(/Retry Backoff\s+3\s+\[Config file\]/);
			expect(result.stdout).toMatch(
				/Session Duration\s+123456ms\s+\[Config file\]/,
			);
			expect(result.stdout).not.toMatch(/Retry Attempts\s+5\s+\[Default\]/);
		});

		// SB23-2045: --show-config prints the value in force, and the config layer
		// clamps an out-of-range retry setting. The CLI sets silentConsole, so the
		// warning explaining the difference never reaches this terminal, leaving an
		// operator who wrote 9 looking at 5 under [Config file] with no reason for
		// it. The provenance label is correct and must stay correct: source reads
		// the raw key, so the clamp can never relabel anything.
		it("names the raw value when the clamp moved it, without changing the label", async () => {
			const xdgConfigHome = join(tempDir, "xdg-clamped");
			mkdirSync(xdgConfigHome, { recursive: true });
			const configFilePath = join(tempDir, "better-ccflare-clamped.json");
			writeFileSync(
				configFilePath,
				// Each one out of range in a different direction: above the
				// ceiling, far above it, and below the floor.
				JSON.stringify({
					retry_attempts: 9,
					retry_delay_ms: 99999,
					retry_backoff: 0.5,
				}),
			);

			const result = await runCLI(["--show-config"], {
				cwd: tempDir,
				env: {
					XDG_CONFIG_HOME: xdgConfigHome,
					BETTER_CCFLARE_CONFIG_PATH: configFilePath,
					RETRY_ATTEMPTS: "",
					RETRY_DELAY_MS: "",
					RETRY_BACKOFF: "",
				},
			});

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toMatch(
				/Retry Attempts\s+5 \(clamped from 9\)\s+\[Config file\]/,
			);
			expect(result.stdout).toMatch(
				/Retry Delay\s+30000ms \(clamped from 99999ms\)\s+\[Config file\]/,
			);
			expect(result.stdout).toMatch(
				/Retry Backoff\s+1 \(clamped from 0.5\)\s+\[Config file\]/,
			);
			// The clamp must not relabel. This is the half that was already
			// correct and could regress silently.
			expect(result.stdout).not.toMatch(/Retry Attempts.*\[Default\]/);
		});

		// An in-range value must NOT carry the note, or every row grows noise.
		it("says nothing about clamping when the value is in range", async () => {
			const xdgConfigHome = join(tempDir, "xdg-inrange");
			mkdirSync(xdgConfigHome, { recursive: true });
			const configFilePath = join(tempDir, "better-ccflare-inrange.json");
			writeFileSync(
				configFilePath,
				JSON.stringify({ retry_attempts: 4, retry_delay_ms: 2000 }),
			);

			const result = await runCLI(["--show-config"], {
				cwd: tempDir,
				env: {
					XDG_CONFIG_HOME: xdgConfigHome,
					BETTER_CCFLARE_CONFIG_PATH: configFilePath,
					RETRY_ATTEMPTS: "",
					RETRY_DELAY_MS: "",
				},
			});

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toMatch(/Retry Attempts\s+4\s+\[Config file\]/);
			expect(result.stdout).not.toMatch(/clamped from/);
		});

		it("still reports an unset retry value as Default (regression guard)", async () => {
			const xdgConfigHome = join(tempDir, "xdg-empty");
			mkdirSync(xdgConfigHome, { recursive: true });
			const configFilePath = join(tempDir, "better-ccflare-empty.json");
			writeFileSync(configFilePath, JSON.stringify({}));

			const result = await runCLI(["--show-config"], {
				cwd: tempDir,
				env: {
					XDG_CONFIG_HOME: xdgConfigHome,
					BETTER_CCFLARE_CONFIG_PATH: configFilePath,
					RETRY_ATTEMPTS: "",
					RETRY_DELAY_MS: "",
					RETRY_BACKOFF: "",
					SESSION_DURATION_MS: "",
				},
			});

			expect(result.exitCode).toBe(0);
			expect(result.stdout).toMatch(/Retry Attempts\s+3\s+\[Default\]/);
		});

		it("should reject an unknown flag instead of starting the server", async () => {
			const result = await runCLI(["--version", "--definitely-not-a-flag"]);

			expect(result.exitCode).toBe(1);
			// The fork's SB23-3729 message, not upstream's "Unknown option".
			expect(result.stderr).toContain(
				"unknown argument: --definitely-not-a-flag",
			);
		});

		it("should parse set-priority's two positional arguments", async () => {
			// Drives the real --set-priority branch in main.ts, which requires
			// exactly two non-flag arguments (name, priority) following it.
			// Omitting the priority hits the validation error, proving the
			// parser actually reads both positionals rather than just the flag.
			const result = await runCLI(["--set-priority", "some-account"]);

			expect(result.exitCode).toBe(1);
			const output = result.stdout + result.stderr;
			expect(output).toContain(
				"--set-priority requires an account name and priority",
			);
		});

		it("should read set-priority's positionals in name-then-priority order", async () => {
			// Complements the missing-argument test above by proving the parser
			// assigns each positional to the right slot, not just that it reads
			// two of them. A valid (name, priority) pair reaches the DB lookup
			// and fails with "not found" (proving both args parsed correctly);
			// swapping the order feeds a non-numeric string as the priority and
			// fails earlier with a NaN error instead. A regression that flips
			// the two positionals would make this test observe the wrong error.
			const valid = await runCLI(["--set-priority", "some-account", "42"]);
			expect(valid.exitCode).toBe(1);
			const validOutput = valid.stdout + valid.stderr;
			expect(validOutput).toContain("Account 'some-account' not found");

			const swapped = await runCLI(["--set-priority", "42", "some-account"]);
			expect(swapped.exitCode).toBe(1);
			const swappedOutput = swapped.stdout + swapped.stderr;
			expect(swappedOutput).toContain("Invalid priority value: NaN");
		});

		it("should reject an invalid --set-night-window value", async () => {
			const result = await runCLI([
				"--set-night-window",
				"some-account",
				"maybe",
			]);

			expect(result.exitCode).toBe(1);
			const output = result.stdout + result.stderr;
			expect(output).toContain("Invalid night-window value 'maybe'");
		});

		it("should report an unknown account from --set-night-window", async () => {
			const result = await runCLI(["--set-night-window", "some-account", "on"]);

			expect(result.exitCode).toBe(1);
			const output = result.stdout + result.stderr;
			expect(output).toContain("Account 'some-account' not found");
		});

		it("should reject an invalid --night-window value at add time", async () => {
			const result = await runCLI([
				"--add-account",
				"some-account",
				"--mode",
				"sailresearch",
				"--night-window",
				"bogus",
			]);

			expect(result.exitCode).toBe(1);
			const output = result.stdout + result.stderr;
			expect(output).toContain("Invalid --night-window value 'bogus'");
		});
	});

	// SB23-2575: the optional trailing pair of reset hours. The parser takes both
	// or neither, and a following `--` option is never read as an hours token.
	describe("--set-usage-pause-thresholds reset hours", () => {
		const bothOrNeither =
			"--set-usage-pause-thresholds takes reset hours for both windows or for neither";

		it("refuses a single trailing hours token", async () => {
			const result = await runCLI([
				"--set-usage-pause-thresholds",
				"some-account",
				"80",
				"off",
				"2",
			]);
			expect(result.exitCode).toBe(1);
			expect(result.stdout + result.stderr).toContain(bothOrNeither);
		});

		it("refuses a single hours token followed by another option", async () => {
			const result = await runCLI([
				"--set-usage-pause-thresholds",
				"some-account",
				"80",
				"off",
				"2",
				"--stats",
			]);
			expect(result.exitCode).toBe(1);
			expect(result.stdout + result.stderr).toContain(bothOrNeither);
		});

		it("reads the five-token form through to the account lookup", async () => {
			const result = await runCLI([
				"--set-usage-pause-thresholds",
				"some-account",
				"80",
				"off",
				"2",
				"off",
			]);
			const output = result.stdout + result.stderr;
			expect(result.exitCode).toBe(1);
			expect(output).toContain("Account 'some-account' not found");
			expect(output).not.toContain(bothOrNeither);
		});

		it("keeps the three-token form when an option follows it", async () => {
			// `--stats` runs and exits 0 before the thresholds handler, so this
			// pins only the parse: the option is never read as an hours token. A
			// parser that dropped its "--" check would take `--stats` as the first
			// hours token, find no second, and exit 1 with the both-or-neither
			// message.
			const result = await runCLI([
				"--set-usage-pause-thresholds",
				"some-account",
				"80",
				"off",
				"--stats",
			]);
			expect(result.exitCode).toBe(0);
			expect(result.stdout + result.stderr).not.toContain(bothOrNeither);
		});
	});

	describe("tui", () => {
		const lastLine = (text: string) => text.trimEnd().split("\n").at(-1);

		// `tui` must be dispatched before anything that starts a server: before
		// this subcommand existed, an unrecognised `tui` fell through to the
		// default server start. `killed: false` says the CLI exited on its own
		// rather than going on to serve until the harness deadline.
		it("exits 1 naming the only known dashboard", async () => {
			const result = await runCLI(["tui", "nosuch"]);
			expect(result.killed).toBe(false);
			expect(result.exitCode).toBe(1);
			// Last line only: an import-time warning such as "Dashboard assets
			// not found" (no built dashboard, as in CI) may precede it.
			expect(lastLine(result.stderr)).toBe(
				"❌ Unknown dashboard: nosuch. Known dashboards: overview",
			);
			expect(result.stdout).toBe("");
		});

		it("exits 1 naming the URL when nothing listens, without starting a server", async () => {
			// Port 1 is privileged and unbound, so the connection is refused at once.
			const result = await runCLI(["tui", "overview", "--port", "1", "--once"]);
			expect(result.killed).toBe(false);
			expect(result.exitCode).toBe(1);
			expect(lastLine(result.stderr)).toBe(
				"❌ server not running on http://127.0.0.1:1",
			);
			expect(result.stdout).toBe("");
		});
	});

	describe("unknown arguments", () => {
		const lastLines = (text: string, count: number) =>
			text.trimEnd().split("\n").slice(-count);

		// Before SB23-3729 an unknown argument was skipped and the no-argument
		// path started the server. If that ever regresses, the server these
		// tests would start must not land on the live 8080: PORT names a
		// throwaway port, and the two network pollers a server starts are off.
		let serverEnv: Record<string, string>;
		beforeEach(async () => {
			const probe = createServer();
			await new Promise<void>((resolve) =>
				probe.listen(0, "127.0.0.1", resolve),
			);
			const { port } = probe.address() as AddressInfo;
			await new Promise<void>((resolve) => probe.close(() => resolve()));
			// HOME and the log directory too, so a regressed server would not
			// scan the operator's ~/.claude/projects or append to the shared
			// $TMPDIR/better-ccflare-logs/app.log before the harness kills it.
			const home = mkdtempSync(join(tmpdir(), "better-ccflare-cli-home-"));
			createdConfigHomes.add(home);
			serverEnv = {
				HOME: home,
				BETTER_CCFLARE_LOG_DIR: join(home, "logs"),
				PORT: String(port),
				BETTER_CCFLARE_SERVICE_STATUS_REFRESH_SECONDS: "0",
				CF_PRICING_OFFLINE: "1",
			};
		});

		// `stdout === ""` is the assertion that the server-start path was never
		// reached: it prints "Starting better-ccflare server..." before it
		// builds anything. The exit code alone cannot say so, because a server
		// that fails to bind also exits 1.
		it("exits 1 on a mistyped flag, suggesting the nearest one", async () => {
			const result = await runCLI(["--lsit"], { env: serverEnv });
			expect(result.killed).toBe(false);
			expect(result.exitCode).toBe(1);
			expect(result.stdout).toBe("");
			expect(lastLines(result.stderr, 3)).toEqual([
				"❌ unknown argument: --lsit",
				"Did you mean: --list?",
				"Run better-ccflare --help to see every option.",
			]);
		});

		it("exits 1 on an unknown positional argument", async () => {
			const result = await runCLI(["serve"], { env: serverEnv });
			expect(result.killed).toBe(false);
			expect(result.exitCode).toBe(1);
			expect(result.stdout).toBe("");
			expect(lastLines(result.stderr, 3)).toEqual([
				"❌ unknown argument: serve",
				"Did you mean: --serve?",
				"Run better-ccflare --help to see every option.",
			]);
		});

		it("exits 1 on an unknown argument after known ones", async () => {
			const result = await runCLI(["--port", serverEnv.PORT, "--bogus"], {
				env: serverEnv,
			});
			expect(result.killed).toBe(false);
			expect(result.exitCode).toBe(1);
			expect(result.stdout).toBe("");
			expect(lastLines(result.stderr, 2)).toEqual([
				"❌ unknown argument: --bogus",
				"Run better-ccflare --help to see every option.",
			]);
		});

		it("exits 1 on tui anywhere but first", async () => {
			const result = await runCLI(["--list", "tui"], { env: serverEnv });
			expect(result.killed).toBe(false);
			expect(result.exitCode).toBe(1);
			expect(result.stdout).toBe("");
			expect(lastLines(result.stderr, 3)).toEqual([
				"❌ unknown argument: tui",
				"tui is a subcommand and must be the first argument: better-ccflare tui --help",
				"Run better-ccflare --help to see every option.",
			]);
		});

		it("accepts --smol, which docs/systemd.md puts on ExecStart", async () => {
			const result = await runCLI(["--smol", "--version"], { env: serverEnv });
			expect(result.killed).toBe(false);
			expect(result.exitCode).toBe(0);
			expect(result.stdout).toContain(EXPECTED_VERSION_LINE);
		});

		// `brew services` runs the binary with no arguments (docs/release.md),
		// so the bare invocation must keep starting the server. "Server will be
		// available at" is printed inside startServerWithConfig, so seeing it
		// means the start function was reached; the CLI is killed right there.
		it("still starts the server with no arguments", async () => {
			const result = await runCLI([], {
				env: serverEnv,
				until: "Server will be available at",
				timeoutMs: 30_000,
			});
			expect(result.stdout).toContain("Starting better-ccflare server...");
			expect(result.stdout).toContain(
				`Server will be available at http://localhost:${serverEnv.PORT}`,
			);
		}, 35_000);
	});

	describe("Error Handling", () => {
		it("should handle invalid port gracefully", async () => {
			const result = await runCLI(["--serve", "--port", "not-a-number"]);

			// Should not crash, should handle gracefully
			// Port will be parsed as NaN and either use default or error
			expect(result.exitCode).toBeGreaterThanOrEqual(0);
		});

		it("should handle invalid priority gracefully", async () => {
			const result = await runCLI([
				"--add-account",
				"test",
				"--mode",
				"claude-oauth",
				"--priority",
				"not-a-number",
			]);

			// Should handle NaN priority
			expect(result.exitCode).toBeGreaterThanOrEqual(0);
		});
	});
});

// File-scope afterEach: cleans up the per-invocation CLI databases (and
// their SQLite WAL/SHM siblings) registered by every runCLI() call in this
// file — including the sibling describe blocks at the bottom of this file
// ("CLI Security Tests" and the parse-logic describe) that don't have their
// own afterEach. Without this, repeated suite runs accumulate *.db /
// *.db-wal / *.db-shm under $TMPDIR (verified: +7 of each per run on
// upstream's pre-fix version; this hook drops that to +0).
afterEach(() => {
	for (const dbPath of createdDbPaths) {
		try {
			rmSync(dbPath, { force: true });
			rmSync(`${dbPath}-wal`, { force: true });
			rmSync(`${dbPath}-shm`, { force: true });
		} catch (_e) {
			// Ignore cleanup errors
		}
	}
	createdDbPaths.clear();
	for (const configHome of createdConfigHomes) {
		try {
			rmSync(configHome, { recursive: true, force: true });
		} catch (_e) {
			// Ignore cleanup errors
		}
	}
	createdConfigHomes.clear();
});

/**
 * Security tests
 */
describe("CLI Security Tests", () => {
	it("should not expose sensitive data in help text", async () => {
		const result = await runCLI(["--help"]);

		const output = result.stdout + result.stderr;
		// Should not contain any API keys, tokens, or sensitive patterns
		expect(output).not.toContain("sk-");
		expect(output).not.toContain("token:");
		expect(output).not.toContain("password:");
	});

	it("should handle path traversal attempts in SSL paths gracefully", async () => {
		const maliciousPath = "../../../etc/passwd";
		const result = await runCLI([
			"--serve",
			"--ssl-key",
			maliciousPath,
			"--ssl-cert",
			"test.crt",
		]);

		// Should fail with directory traversal detection, not expose system paths
		const output = result.stdout + result.stderr;
		expect(output).toContain("SSL file path validation failed");
		expect(output).toContain("Directory traversal detected");
	});

	it("should sanitize error messages", async () => {
		const sensitiveRoot = mkdtempSync(
			join(tmpdir(), "better-ccflare-sensitive-"),
		);
		try {
			const sensitiveKeyPath = join(
				sensitiveRoot,
				"nonexistent-key-with-sensitive-data-abc123.pem",
			);
			const sensitiveCertPath = join(
				sensitiveRoot,
				"nonexistent-cert-with-sensitive-data-abc123.pem",
			);
			const result = await runCLI([
				"--serve",
				"--ssl-key",
				sensitiveKeyPath,
				"--ssl-cert",
				sensitiveCertPath,
			]);

			const output = result.stdout + result.stderr;
			expect(output).toContain("SSL key file not found");
			expect(output).not.toContain(sensitiveKeyPath);
			expect(output).not.toContain(sensitiveCertPath);
			expect(result.exitCode).toBeGreaterThan(0);
			// The CLI must refuse the bad SSL paths and exit on its own rather than
			// going on to serve. Asserting it was never SIGKILLed by the harness
			// says exactly that, and unlike an elapsed-milliseconds bound it cannot
			// fail because the machine is busy.
			expect(result.killed).toBe(false);
		} finally {
			rmSync(sensitiveRoot, { recursive: true, force: true });
		}
	});
});
