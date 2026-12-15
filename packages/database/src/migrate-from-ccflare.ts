import { Database } from "bun:sqlite";
import {
	existsSync,
	mkdirSync,
	renameSync,
	statSync,
	unlinkSync,
} from "node:fs";
import { dirname } from "node:path";
import { restrictDbFiles } from "./file-modes";
import { restrictDbFilePermissions } from "./file-permissions";
import { getLegacyDbPath, resolveDbPath } from "./paths";

type LegacyPathKind = "absent" | "regular" | "other";

/**
 * Classify a legacy path without opening it.
 *
 * existsSync() returns true for a FIFO and copyFileSync() on one blocks
 * forever waiting for a writer that never arrives, with no timeout, no log
 * line and no error. This function runs on database creation at startup, and
 * the legacy path is environment-influenced through XDG_CONFIG_HOME, so an
 * unguarded copy is a silent startup hang. statSync() only stats, so it is
 * safe on a FIFO. readRegularFile() in packages/config/src/index.ts is the
 * same guard for the config file, added by PR #78.
 *
 * statSync() follows symlinks, so a symlink pointing at a real database still
 * migrates; a dangling one reports "absent". Any other stat failure (EACCES,
 * ELOOP) reports "other": it is not something this function can copy from.
 */
function classifyLegacyPath(target: string): LegacyPathKind {
	try {
		const info = statSync(target, { throwIfNoEntry: false });
		if (!info) {
			return "absent";
		}
		return info.isFile() ? "regular" : "other";
	} catch {
		return "other";
	}
}

/**
 * Whether the operator chose the database path explicitly, rather than the
 * path being derived from the platform config directory.
 */
function hasExplicitDbPath(): boolean {
	return Boolean(
		process.env.BETTER_CCFLARE_DB_PATH || process.env.ccflare_DB_PATH,
	);
}

/**
 * Migrate from legacy ccflare database to better-ccflare
 * This function:
 * 1. Skips entirely when a database path is set explicitly
 * 2. Checks if better-ccflare.db exists (if yes, no migration needed)
 * 3. Checks if legacy ccflare.db exists
 * 4. Copies ccflare.db and related files to better-ccflare.db location
 *
 * @returns true if migration was performed, false otherwise
 */
export function migrateFromCcflare(): boolean {
	// An explicit `BETTER_CCFLARE_DB_PATH` is a deliberate choice of database
	// — an isolated test instance, a container, a new deployment. Copying a
	// legacy database (accounts and their stored tokens included) into it is
	// never what the caller asked for, so honour the choice and do nothing.
	// The absence of the target file is the *trigger* for a default install,
	// not a licence to import into any path.
	if (hasExplicitDbPath()) {
		return false;
	}

	const newDbPath = resolveDbPath();
	const legacyDbPath = getLegacyDbPath();

	// If new DB already exists, no migration needed
	if (existsSync(newDbPath)) {
		return false;
	}

	// If legacy DB doesn't exist, no migration possible.
	//
	// A legacy path that exists but is not a regular file is logged rather than
	// skipped silently. Silence matches the surrounding code, but this branch is
	// reachable only when an operator has pointed XDG_CONFIG_HOME at a tree that
	// holds something odd at ccflare/ccflare.db, and then a migration they
	// expected does not happen for a reason nothing on stdout explains. The
	// startup hang this replaces was expensive precisely because it was silent.
	const legacyKind = classifyLegacyPath(legacyDbPath);
	if (legacyKind === "other") {
		console.error(
			`⚠️  The legacy database path ${legacyDbPath} is not a regular file, so it was not migrated.`,
		);
		return false;
	}
	if (legacyKind === "absent") {
		return false;
	}
	// VACUUM INTO opens the legacy database through SQLite, which opens its
	// -wal and -shm itself. A FIFO there blocks that open forever, so a
	// sidecar that exists and is not a regular file refuses the migration
	// before anything is opened. The legacy files are left as they are.
	for (const sidecar of [`${legacyDbPath}-wal`, `${legacyDbPath}-shm`]) {
		if (classifyLegacyPath(sidecar) === "other") {
			console.error(
				`⚠️  The legacy database sidecar ${sidecar} is not a regular file, so ${legacyDbPath} was not migrated.`,
			);
			return false;
		}
	}

	try {
		// Ensure target directory exists
		const newDbDir = dirname(newDbPath);
		if (!existsSync(newDbDir)) {
			mkdirSync(newDbDir, { recursive: true, mode: 0o700 });
		}

		// VACUUM INTO takes a consistent snapshot through SQLite's pager, so a
		// live legacy app (or a checkpoint mid-copy) can't leave the copied main
		// file paired with a stale -wal. The snapshot is self-contained, so the
		// legacy -wal/-shm are deliberately NOT copied afterwards.
		// Two-phase rename: VACUUM writes `<target>.partial` then the rename
		// makes the real path appear atomically, so a crash can't leave a
		// half-written database behind.
		const partialPath = `${newDbPath}.partial`;
		// Single-quote doubling is SQLite's literal escaping (backslash is not
		// special). VACUUM INTO does not accept host parameter binding for the
		// destination path.
		const escapedPartialPath = partialPath.replace(/'/g, "''");
		let legacyDb: Database | undefined;
		try {
			// An options object needs an explicit flag or bun:sqlite throws
			// SQLITE_MISUSE. VACUUM INTO only reads the source, so a read-only
			// handle suffices even while the legacy app holds the WAL open.
			legacyDb = new Database(legacyDbPath, {
				readonly: true,
				create: false,
			});
			// VACUUM INTO refuses if the target exists, and a crash during an
			// earlier attempt may have left one behind. Unlink directly and
			// swallow ENOENT (no exists+unlink TOCTOU window).
			try {
				unlinkSync(partialPath);
			} catch (e) {
				if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
			}
			legacyDb.exec(`VACUUM INTO '${escapedPartialPath}'`);
		} finally {
			legacyDb?.close();
		}

		renameSync(partialPath, newDbPath);
		restrictDbFilePermissions(newDbPath);
		console.log(`✅ Migrated database from ${legacyDbPath} to ${newDbPath}`);

		// VACUUM INTO takes the new file's mode from the umask, so under umask
		// 022 the snapshot is 0644 with every plaintext credential in it.
		// Opening the database restricts it anyway, but that can be a separate
		// process minutes later, so restrict it now.
		restrictDbFiles(newDbPath);

		console.log(`
⚠️  Migration complete! Your ccflare data has been copied to better-ccflare.
   The original ccflare files have been left intact for safety.
   You can delete them manually if desired: ${dirname(legacyDbPath)}/
`);

		return true;
	} catch (error) {
		// Best-effort cleanup of a half-written snapshot.
		try {
			unlinkSync(`${newDbPath}.partial`);
		} catch {
			// ENOENT is the normal case (VACUUM never created it).
		}
		console.error(`❌ Failed to migrate database: ${error}`);
		return false;
	}
}
