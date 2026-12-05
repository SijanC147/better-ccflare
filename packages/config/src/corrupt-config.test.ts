import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Config } from "./index";

/**
 * A config file that fails to parse must not be silently replaced. The next
 * write (any set(), or a get() that falls back to a default) serialises the
 * whole in-memory object, so starting from {} would erase every setting on
 * disk.
 *
 * Upstream preserves the bad file by renaming it to `<path>.corrupt-<ts>` and
 * writing a fresh one. The fork keeps its own contract instead (#224,
 * SB23-2469): an unreadable config is left exactly where it is, saves are
 * refused, and the process runs on in-memory values. These cases are
 * upstream's two scenarios, asserted against the fork's contract (SB23-17121).
 */
describe("corrupt config file", () => {
	let dir: string;
	let configPath: string;

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "better-ccflare-config-corrupt-"));
		configPath = join(dir, "config.json");
	});

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	it("leaves the unparseable file untouched when the next access writes", () => {
		const corruptContent = '{"lb_strategy": "cost", "broken":';
		writeFileSync(configPath, corruptContent, {
			encoding: "utf8",
			mode: 0o600,
		});

		const config = new Config(configPath);
		// Boot survives on defaults rather than throwing.
		expect(config.get("lb_strategy")).toBeUndefined();

		config.set("lb_strategy", "round-robin");
		// In-memory state still works.
		expect(config.get("lb_strategy")).toBe("round-robin");

		// The file on disk is the only copy and is never replaced or renamed.
		expect(readFileSync(configPath, "utf8")).toBe(corruptContent);
		expect(readdirSync(dir)).toEqual(["config.json"]);
	});

	it("leaves it untouched when the first access is a get() with a default", () => {
		const corruptContent = "not json at all";
		writeFileSync(configPath, corruptContent, {
			encoding: "utf8",
			mode: 0o600,
		});

		const config = new Config(configPath);
		expect(config.get("lb_strategy", "round-robin")).toBe("round-robin");

		expect(readFileSync(configPath, "utf8")).toBe(corruptContent);
		expect(readdirSync(dir)).toEqual(["config.json"]);
	});
});
