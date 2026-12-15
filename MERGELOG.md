# MERGELOG

Chronological record of upstream synchronizations into the **SijanC147/better-ccflare**
fork from **tombii/better-ccflare**. Maintained by the `/sync-upstream` slash command.
Newest entries first. Do not hand-edit the `last-sync-sha` marker — `/sync-upstream`
owns it for idempotency.

<!-- last-sync-sha: 69bfef5ea8fa31aa7e4bda5c2f1db5ac42a2fdf4 -->

## Sync History

| Date | Upstream Branch | SHA Range | Commits | Conflicts | Strategy | Verification | PR |
|------|-----------------|-----------|---------|-----------|----------|--------------|----|
| 2026-12-15 | main | `a79c0104..69bfef5e` | 35 (32 non-merge) | 11 files (all UU) | merge --no-ff | see the entry below | see the sync PR |
| 2026-12-05 | main | `132fd644..a79c0104` | 74 (61 non-merge) | 53 files (47 UU, 6 modify/delete) | merge --no-ff | see the entry below | see the PR for SB23-17121 |
| 2026-11-23 | main | `9c444e45..132fd644` | 5 (non-merge) | 4 files (all UU) | merge --no-ff | see the entry below | see the PR for SB23-13649 |
| 2026-11-18 | main | `55e69473..9c444e45` | 111 (non-merge) | 68 files (66 UU, 2 DU) | merge --no-ff | see the entry below | see the PR for SB23-12667 |
| 2026-11-08 | main | `15cff50e..55e69473` | 124 (95 non-merge) | 20 files (all UU) | merge --no-ff | see the entry below | see the PR for SB23-11280 |
| 2026-10-30 | main | `ba82474c..15cff50e` | 88 (71 non-merge) | 34 files (33 UU, 1 DU) | merge --no-ff | see the entry below | see the PR for SB23-10879 |
| 2026-10-20 | main | `b4fe14b6..ba82474c` | 26 (22 non-merge) | 15 files (all UU) | merge --no-ff | see the entry below | see the PR for SB23-9312 |
| 2026-10-16 | main | `4f3f8b57..b4fe14b6` | 97 (84 non-merge) | 20 files (all UU) | merge --no-ff | see the entry below | see the PR for SB23-8189 |
| 2026-09-30 | main | `e8042927..4f3f8b57` | 3 | 3 files (resolved by the maintainer App; one clean merge corrected, see below) | merge (two-parent) | pass (CI at `7f85ad53`, both required checks) | [#250](https://github.com/SijanC147/better-ccflare/pull/250) |
| 2026-09-21 | main | `ea0e3320..e8042927` | 114 | 27 files (25 UU, 1 DU, 1 UD) | merge --no-ff | pass (5,614 tests at the probe head, 2 macOS-only fail; final line in the PR) | [#231](https://github.com/SijanC147/better-ccflare/pull/231) |
| 2026-09-13 | main | `4d27cb22..ea0e3320` | 106 | resolved by the maintainer App | merge (two-parent) | pass (4,275 tests, 2 macOS-only fail) | [#52](https://github.com/SijanC147/better-ccflare/pull/52) |
| 2026-08-27 | main | `412e6326..4d27cb22` | 624 | 37 files / 72 hunks | merge --no-ff | pass (3967 tests, 11 inherited-upstream fail) | [#41](https://github.com/SijanC147/better-ccflare/pull/41) |
| 2026-07-03 | main | `ab677460..412e6326` | 206 | 23 files | merge --no-ff | pass (1960 tests, 0 fail) | [#33](https://github.com/SijanC147/better-ccflare/pull/33) |
| 2026-05-19 | main | `5cdabaa8..ab677460` | 125 | 15 files | merge --no-ff | pass (1582 tests, 0 fail) | [#32](https://github.com/SijanC147/better-ccflare/pull/32) |
| 2026-05-17 | main | `3c08c994..5cdabaa8` | 195 | 4 git + 4 semantic | merge --no-ff | pass (1291 tests, 0 fail) | [#27](https://github.com/SijanC147/better-ccflare/pull/27) |

---

<!-- New sync entries are appended below this line, newest first. -->

## 2026-12-15: `a79c0104..69bfef5e` (32 upstream commits)

Upstream themes: credential masking for proxied and stored payloads (`credential_masking_enabled`), SQLite and backup file permission hardening (`file-permissions.ts`), Bedrock tool and cache-token translation, OAuth state checked on the Codex CLI callback, agents directory symlink handling, http-api 400 and 4xx fixes, zai probe suppression, stopping OAuth refresh-token logging.

Conflicts, 11 files, all UU:
- `package.json`, `apps/cli/package.json`: kept the fork's version 3.51.0, Bun 1.4.4 and biome 2.4.10. Upstream's Bun 1.4.5 and biome 2.6.9 were not adopted (`SB23-17123`).
- `agents/discovery.ts`, `config/index.ts`: union, with `| undefined` for `exactOptionalPropertyTypes`.
- `cli-commands/account.ts`, `core/index.ts`: union of imports and exports.
- `migrate-from-ccflare.ts`, `migrations.ts`, `database-operations.ts`: both sides' chmod helpers kept. In the directory `mkdir` hunk the fork wins: the fork never chmods an existing directory it may not own, and its Config class corrects the default directory.
- `http-api/oauth.ts`: upstream's best-effort `deleteOAuthSession` cleanup.
- `proxy/usage-collector.ts`: the fork's header redaction and OpenObserve ship copy kept, upstream's response-body credential masking added inside the bodies block.

Upstream tests were adjusted to the fork's strict types (`exactOptionalPropertyTypes`, fork-only `Account` and `StartMessage` fields).

Follow-ups: two chmod helper modules now coexist (`file-modes.ts`, `file-permissions.ts`), worth folding into one.

## 2026-12-05: `132fd644..a79c0104` (61 upstream commits)

**Strategy:** `merge --no-ff` by hand (lane BTCF-17121, SB23-17121), following `docs/upstream-sync.md`.
**Conflicts:** 53 paths, 6 of them modify/delete. Hextap files untouched. Manifests kept at the fork's 3.50.0;
upstream's `version` not adopted. Bun stays 1.4.4 and biome 2.4.10 (upstream moved to Bun 1.4.5 and biome 2.6.9).

### Upstream features arriving

- **Security**: the probe secret is required for every session bypass (`8cabb030`, `2a81a63c`, `8ba5be4f`);
  internal routing headers are stripped before forwarding (`ac536bcd`); a forced account whose provider is
  excluded is refused with 503 `provider_excluded` (`26f4f39c`); debug endpoints answer only loopback
  (`ef18b2de`); reauth-needed no longer returns credentials (`9b26c924`); client credentials are stripped for
  openai-compatible upstreams (`023d8bab`); reauth sessions are bound to `oauth_sessions.account_id` (`300aeddf`).
- **Counters**: each proxied request counts once in account usage (`753fba61`), and migration
  `recount_account_requests_v1` corrects existing double-counted counters once on first boot (`c2fe094c`).
- **TokenHarbor** becomes its own provider with usage polling and peak-pricing grace (`9297fdb1`, `9227cd2a`);
  existing TokenHarbor accounts are moved to provider `tokenharbor` on first boot.
- **Database**: a legacy-DB migration takes a `VACUUM INTO` snapshot (`ff3fa808`); the async writer reports
  row and payload loss on queue overflow and `enqueue` returns a boolean (`936b0725`); combo slots survive the
  legacy accounts rebuild (`812e7bf9`).
- **API**: combo slot updates and deletes are scoped to the combo in the URL (`91871140`); unknown alert ids
  answer 404; `/health` is liveness only, degraded answers 200 (`e55662e6`); non-finite alert values are refused
  (`a64c2972`); daily-spend alerts use the configured day (`a7061306`).
- **Streams**: in-band upstream errors surface in streamed responses (`ff526af0`); truncated upstream streams
  report as failed (`c62fb8db`); closed content blocks reopen correctly (`bbdb6536`).
- `output_config.effort` reaches non-Anthropic upstreams on model fallback (`eb42979d`).

### Resolutions

- Modify/delete kept deleted: `.bun-version`, `.github/workflows/release.yml`, `help.ts`, `token-health.ts`,
  `runner.ts`, and upstream's own deleted Ollama transformer test.
- `package.json` family, `biome.json`, `docker-compose.postgres.yml`, `signpath-test.yml`, `apps/cli/README.md`:
  the fork's. `overrides.bun` reset to 1.4.4 after it auto-merged to 1.4.5. `bun.lock` regenerated at 1.4.4.
- Config: the fork's behaviour stands. An unparseable config is left in place and saves are refused; upstream's
  `.corrupt-<time>` rename and `writesDisabled` fields are not adopted. Upstream's finite-value guards on the
  alert setters are adopted. Upstream's `corrupt-config.test.ts` is rewritten to the fork's contract.
- Migrations: `oauth_sessions.account_id` added to SQLite and PostgreSQL; the fork's combo-slot columns kept.
- `migrate-from-ccflare.ts`: upstream's snapshot plus the fork's FIFO guard and `restrictDbFiles`.
  A `-wal` or `-shm` sidecar that is not a regular file now refuses the migration before SQLite opens the
  legacy database, because SQLite opens the sidecars itself and a FIFO there would block it.
- Tests: every fork mock of `asyncWriter.enqueue` returns `true` for the new boolean contract.
- Combo slots: a PUT through the wrong combo now answers 404 (upstream); a DELETE through the wrong combo stays
  400 (fork), and upstream's `combo-slot-combo-scoping.test.ts` is adapted to that.
- CLI: the fork's `unknown argument:` message and nearest-flag suggestion stand; upstream's test is adapted.
- `/health`: upstream's liveness rule is adopted, so the fork's `health-circuit.test.ts` now expects 200
  `degraded` for a paused pool.
- Two upstream tests were changed to pass the fork's CI gates: `own-key-page.test.tsx` (an optional call after a
  presence assertion) and `reauth-account-id.test.ts` (a per-pid database path).

### Behaviour changes

- `/health` answers 200 when degraded; only a broken runtime or no accounts answers 503.
- A client's bare `x-better-ccflare-bypass-session` header no longer bypasses session stickiness; only the probe
  secret does. The bypass, account-id and skip-cache headers are not forwarded upstream.
- A forced account whose provider is excluded for the request gets 503 `provider_excluded`.
- Debug endpoints answer only loopback callers. A request carrying a Cloudflare tunnel header (`cf-connecting-ip`,
  `cf-ray`, `cdn-loop`) is refused too, because cloudflared connects from loopback (fork addition).
- Account request counters count each request once; first boot rewrites existing counters once.
- First boot moves TokenHarbor accounts to provider `tokenharbor`. Neither boot rewrite was rehearsed against a
  copy of the live database.

### Not adopted

- Upstream's Bun 1.4.5 and biome 2.6.9 (follow-ups). The fork's Bun pin stays 1.4.4.
- Upstream's `.corrupt-<time>` config rename and `writesDisabled` fields.


## 2026-11-23: `9c444e45..132fd644` (5 upstream commits)

**Strategy:** `merge --no-ff` by hand (lane BTCF-13649, SB23-13649). **Conflicts:** 4 paths, all content
(UU). Hextap files untouched. Manifests kept at the fork's 3.49.0; upstream's `version` (3.6.12) not adopted.

### Upstream features arriving

- **Configurable pool-exhausted status** (`e5c0bc86`): `CCFLARE_POOL_EXHAUSTED_STATUS=429` answers the
  empty-selection pool refusal as `rate_limit_error` / `code: pool_exhausted` with
  `anthropic-ratelimit-unified-status`, `anthropic-ratelimit-unified-reset` and `x-should-retry`. Default
  stays 503. Environment variable only, read per request; no config key. The auto-refresh scheduler treats
  that 429 as a local refusal by `error.code`.
- **Dashboard**: the Priority badge reads "Priority: N (tie-break)" with a tooltip under the drain-soonest
  strategies (`c73aa5c0`, `f9a14abc`).
- `CLAUDE_CLI_VERSION` 2.1.330, `CODEX_VERSION` 0.171.0.

### Resolutions

- `package.json`, `apps/cli/package.json`: kept the fork's version and scripts.
- `AccountList.tsx`, `AccountListItem.tsx`: kept the fork's card (toolbar, compact grid, three rows) and
  added upstream's `drainSoonestStrategy` prop and tooltip on the fork's Priority badge.

### How the 429 setting meets the fork's terminal paths

- The setting changes only `createPoolExhaustedResponse(..., "pool_exhausted")`, called when selection
  returns no account at all (`proxy.ts` near 1417). Nothing was attempted there, so no native failure exists
  to replay.
- The all-accounts-failed terminal (step 11) never calls it. `#316`'s native replay
  (`createRelevantExhaustionResponse`) and `#323`'s all-402 replay (`createAll402ExhaustionResponse`) still
  run first and win; the generic fallthrough is still `ServiceUnavailableError`, a 503 the setting does not
  touch.
- `#326`'s plan, peak plan, then overage order is a selection order; an overage account still selectable
  keeps the pool non-empty, so the refusal is reached only when nothing is selectable, as before.
- Pinned by `pool-exhaustion-all-402.test.ts` and `pool-exhaustion-relevant-error.test.ts`, each with the
  setting at 429.

## 2026-11-18: `55e69473..9c444e45` (111 upstream commits)

**Strategy:** `merge --no-ff` by hand (lane BTCF-12667, SB23-12667), four helper sub-agents on disjoint
file sets (proxy core, database/config/core/types, server/http-api/providers/cli, proxy tests), the lead on
docs, manifests and the dashboard. **Conflicts:** 68 paths, 66 content (UU) and 2 modify/delete (DU).
Hextap files untouched. Manifests kept at the fork's 3.48.0; upstream's `version` not adopted.
`bun install --frozen-lockfile` passes under Bun 1.4.4 with the auto-merged `bun.lock`.

### Upstream features arriving

- **Per-API-key controls** (`3664fa51` … `97ecd0ce`): restrict a key to accounts, models and providers;
  spend limits per hour/day/week/month (calendar or rolling), blocking or warning; spend reset; routing
  overrides (family combo per key); per-key usage pages (`/api-key-usage`). New `api_key_limits` table and
  `api_keys` columns `limit_window_mode`, `family_combo_overrides`, `spend_reset_at`, `spend_reset_by`
  (PG also gains `allowed_*` and `limit_*` ALTERs it lacked).
- **Cost tracking** switch and a model prices page; "prefer the provider's reported cost" (`de5f8751`).
- **Accounts**: `plan_monthly_usd` (monthly subscription price) and `night_window_enabled` (Sail Research
  cheaper completion tier inside `NIGHT_WINDOW` / `NIGHT_TZ`). Requests: `completion_tier`, `limit_model`,
  `spend_recorded_at`; index `idx_requests_combo_timestamp`.
- **Providers**: OpenCode Go, Sail Research, Mistral pod affinity and US endpoint, Nimble and Linkup search,
  TokenHarbor model-aware peak-hours pause.
- **Proxy**: reasoning effort forwarded to every account in its native form, clamped per model, retried
  without the field on rejection; served-model and serving-account response headers; model allowlist on
  account-fallback retries; windowless 429s benched with bounded backoff, scoped to the upstream model.
- **Dashboard**: Combo Flow view, combo rename, API key usage pages, cost tracking card, model prices.
- `CLAUDE_CLI_VERSION` 2.1.326. `debug_usage.ts` deleted upstream too.

### Resolutions

- `help.ts`, `runner.ts` (DU): kept the fork's deletion (#296); upstream's `cli-options.test.ts`, which only
  tests the dead runner, removed with them. Their new flags (`--set-night-window`, `--night-window`,
  opencode-go) already live in `apps/cli/src/main.ts`; `unknown-argument.ts` `KNOWN_FLAGS` gained 13 flags.
- **Vertex** (`299290aa`): kept the fork's per-attempt `ProviderRequestContext` (#301/#304) and dropped
  upstream's `ProviderRequestState`; adopted `getTargetModel(account, context)` so the served-model header
  works through the carrier. `vertex-target-model.test.ts` ported to the carrier.
- **#316 / #323**: `failsOverAsForeignError` sites, the all-402 native replay and `selectOverageLast` /
  `orderOverageLast` are unchanged. Overage-last runs on upstream's key-permitted pool, after the TokenHarbor
  peak reorder, and wraps upstream's all-cooled fallback sort. Gateway ladders now also apply key restrictions
  (additive; upstream has no ladders).
- **#234** shared retry budget threaded through every in-place loop; upstream's reasoning retry added beside it.
- **Served headers vs `x-better-ccflare-model-substituted`**: distinct names, both emitted on translated
  responses.
- **saveRequest** positional tail: upstream's `timestamp, limitModel, spendRecordedAt` first, then the fork's
  `projectId, worktreePath, inboundFormat, inboundGateway`. The `codebuddy_gateway_rejection` audit row now
  spreads `auditTail` too (a pre-existing fork omission).
- **Accounts columns**: both new columns in all ten places; `plan_monthly_usd`'s ALTER moved above both
  rebuilds so the SB23-3919 gate holds. Dedup merge: `night_window_enabled` MAX / `bool_or`,
  `plan_monthly_usd` own-then-freshest.
- **Anthropic peak hours**: upstream moved the peak checks to `peak-hours.ts` with a fixed 13:00-19:00 UTC
  rule; the fork's Los Angeles wall-clock rule (#93, SB23-8195) moved there with them.
- **Role gates**: upstream's four new admin-only checks answer 403, not 401 (SB23-3746).
- **Dashboard**: the account card keeps the fork's overflow menu; night window joins it as a toggle and the
  peak-hours toggle keys on the server's `peakHoursPauseSupported`; the plan price input sits in the provider
  row (never rendered in a browser). The auth probe keeps `runAuthProbe` and gains the usage-page session
  check (`repromptOn403: false`). Upstream's update checker in the sidebar dropped in favour of the fork's
  version cards.
- **Fork gates on upstream code**: 15 shared temp DB paths gained `process.pid`; 3 silent-skip `?.` replaced
  by throws; 6 new hour formatters pinned to `hourCycle: "h23"`; two unredacted body logs in `api.ts` now go
  through `redactForLog`; `exactOptionalPropertyTypes` fallout widened to `?: T | undefined`.

### Follow-ups

- SB23-12668: per-key restrictions and spend limits do not reach `/v1/chat/completions`, `/v1/completions`,
  named gateways or Claude Code endpoints (combination gap; auth is off on the host).
- SB23-12669: regenerate and push the Postman collection for the 22 new catalog routes.

## 2026-11-08: `15cff50e..55e69473` (124 upstream commits, 95 non-merge)

**Strategy:** `merge --no-ff` by hand (lane BTCF-11280, SB23-11280). Upstream release 3.6.5.
**Scale:** 143 files staged by the merge, +25,047 / -198. **Conflicts:** 20 paths, all content (UU).
Hextap files untouched: `.hextap.json` and `.hextap/tap-registration.json` both `4e1ad4a1…`.
Manifests kept at the fork's 3.46.0. `bun.lock` unchanged and `bun install --frozen-lockfile`
passes under the pinned Bun 1.4.4. The four inline workers regenerate byte-identical under 1.4.4
(no worker source changed in the range).

### Upstream features arriving

- **Local web search** (`df2bbe97` … `f60ada1c`, `76c4878f`): Claude Code's `web_search` helper
  requests are answered by a configured search provider (Tavily, Exa, Parallel, DeepSeek, Serper,
  Brave, Keenable, Firecrawl, tinyfish) with a fallback chain; anything unserved goes upstream
  unchanged. New `web_tool_calls` table (SQLite and PostgreSQL, both schema and migration paths),
  pruned with request retention. New `search_providers.tier` column (SQLite and PostgreSQL, with
  the PG backfill mirrored), a keyless free tier for Keenable and Firecrawl (`aed8a593`).
- **New routes**, added to `api-catalog.ts`: `PATCH /api/search-providers/free-tier`,
  `GET /api/web-tool-calls`, `GET /api/web-tool-calls/summary`.
- **Upstream 402 failover** (`c3f12ea3`, `bb7131ed`, `9f9dc519`): a 402 fails over to the next
  account without benching it, recorded as `upstream_402_out_of_credits`, and does not trip the
  circuit breaker.
- **Model-scoped combo 429 cooldowns** (`9c69c2b6`, `3c123de2`, `15a9c5fd`): a 429 on a combo
  slot cools only the (account, model) pair; the dashboard shows a "Cooling" badge on the slot.
- **Vision capability** (`b133bccf` … `d6a295d6`): image blocks pass through to OpenAI-compatible
  providers and Codex; routes known to refuse images are skipped, and a request whose every
  eligible route refuses the image answers 400 `vision_unsupported`.
- **Mistral cache_control retry** (`56086e24`).
- `CLAUDE_CLI_VERSION` 2.1.319; `.gitignore` ignores `.env*` except `.env.example`.

### Resolutions

- **Manifests** (`package.json`, `apps/cli/package.json`): kept the fork's version (3.46.0) and
  the fork's build scripts (`build.ts`, `prepare-workers.ts`, `build-target.ts`). Upstream's
  `version-define.ts` (`CCFLARE_BUILD_SUFFIX`) arrives as a file but no fork build calls it,
  because Hextap rejects SemVer build metadata (standing resolution).
- **`apps/cli/build-multi-arch.ts`**: kept the fork's Hextap shape. Upstream's version reads a
  `.bun-version` file the fork does not carry (`bun-version-check.yml` stays `.disabled`).
- **`apps/cli/README.md`**: upstream's edit reverted to the fork copy (fork-owned).
- **Types** (`api.ts`, `search-provider.ts`): union; upstream's new optional fields written in the
  fork's `exactOptionalPropertyTypes` style (`?: T | undefined`).
- **`router.ts`, `handlers/index.ts`, `accounts.ts`, `database-operations.ts`**: import unions.
- **`migrations-pg.ts`**: kept the fork's API-key role backfill and added upstream's
  `search_providers.tier` backfill beside it.
- **`account-selector.ts`**: upstream's new combo slot logic is replayed into the fork's
  `collectAvailableComboSlots` helper, which gains an exclusion predicate argument and returns
  `accountMap` and `permittedAccountIds`. Order inside it: enabled, known account, available,
  model cooldown, slot throttle (#107/#112), capacity, exclusion. Exclusion is the fork's
  SB23-2781 OAuth-refusal skip or upstream's `isProviderExcluded`. Upstream's deferred vision
  candidates live in a new `recordDeferredComboSlots()` that returns `definitionSlots`. The family
  path's old post-filter re-exclusion is gone, because it dropped accounts without their slots and
  broke index alignment. **Behaviour change:** a gateway ladder now also skips cooling slots and
  records vision deferrals, which neither side did before.
- **`combos.ts`**: slot DELETE keeps the fork's "slot does not belong to combo" 400 (Codex P2)
  first, then upstream's `removeComboSlot` (now returning the removed account id) and
  `clearVisionCapability`. Upstream's test that expected 200 for an already-gone slot now expects
  400: with no slot-by-id lookup the two cases cannot be told apart.
- **`ComboSlotBuilder.tsx`**: both `comboId` and `cooldownUntil`; flex-wrap row, the disabled
  badge and opacity, the Cooling badge and the throttle summary line.
- **`proxy-operations.ts`, `proxy.ts`**: union. Upstream's injected `resolveForwardToClient(ctx)`
  with every call site still passing `cwdHint` and `project`; upstream's shared no-fallback 429
  audit row with the fork's `auditTail` columns added back. The refusal path orders the #316
  native-failure response, then `vision_unsupported`, then `combo_session_fallback_disabled`.
- **Upstream 402 failover and #316 (SB23-10878).** Upstream's 402 classifier runs before #316's
  check at three sites, which would have turned #316's own incident (native 429s, then META's
  foreign 402) back into a generic 503. The fork's foreign-model behaviour is kept and upstream's
  402 sits next to it: the 402 branch first asks `failsOverAsForeignError()`, so a foreign 402
  after a native failure is recorded `foreign_model_error` and the client gets the native
  failure; every other 402 takes upstream's path (`upstream_402_out_of_credits`, not benched,
  fails over). Deleting that check fails 4 of the 9 #316 tests.
  **Behaviour changes:** a foreign 402 with no native failure before it now fails over instead of
  reaching the client (the #316 test asserting the old forward is updated); a pool of only
  foreign accounts all answering 402 ends in the generic 503 instead of the 402.
- **#234 retry budget**: unchanged. A 402 is never retried in place; upstream added no new
  in-place retry loop; the Mistral cache_control retry is one-shot (400 widened to 422).
- **Five proxy test files**: union, no test dropped. Upstream's `globalThis.fetch` assignments use
  the fork's `fetchSlot`; upstream's local `makeProxyContext` helper gives way to the fork's
  fixture. The issue-273 discard-site count is 25 (20, plus the fork's foreign-model site, plus
  upstream's four).
- **Post-merge type fixes**: upstream's web-tools, web-tool-calls and search-provider types
  widened to the fork's `?: T | undefined` style; `upstream_402_out_of_credits` added to the
  dashboard's `RATE_LIMIT_REASON_KIND` as `quota`; the proxy test fixture gained defaults for the
  web search config getters and a `forwardToClient` override; `ERROR_TYPES` in
  `failover-relevance.ts` gains `402: "billing_error"` (UNVERIFIED against Anthropic's error
  docs), since a native 402 can now be the status the client gets.

### Follow-ups

- The zai 1305 in-place retry (`checkZai1305`) calls `makeProxyRequest` directly, bypassing
  `forwardUpstream`, so its stored status is stale (pre-existing at `cf019b23`).
- The `codebuddy_gateway_rejection` audit row has no `auditTail` (pre-existing).
- Upstream's `version-define.ts` and `.bun-version` gate in `build-multi-arch.ts` not adopted.
- Postman collection not regenerated for the three new routes.
- No live-database migration rehearsal for `web_tool_calls` and `search_providers.tier`; the
  dashboard Search and Cooling changes were not rendered in a browser.

## 2026-10-30: `ba82474c..15cff50e` (88 upstream commits, 71 non-merge)

**Strategy:** `merge --no-ff` by hand (lane BCCF-10879, SB23-10879). Upstream release 3.5.109.
**Scale:** 151 upstream files, +16,867 / −646. **Conflicts:** 34 paths, 33 content (UU) and
`.github/workflows/release.yml` delete/modify (kept deleted, standing resolution).
Hextap files untouched: `.hextap.json` and `.hextap/tap-registration.json` both `328f95a7…`.
Manifests kept at the fork's 3.44.0. `bun.lock` unchanged: no dependency change arrived.
The four inline workers regenerate byte-identical under the pinned Bun 1.3.14.

### Upstream features arriving

- **Web search providers** (`66159ecf`, `41b205c6`, `bd71d649`, `792b588a`, `7f1a6173`): a
  `search_providers` table, repository, CRUD API, `/api/web-search/settings` and a `/search`
  dashboard page. Upstream already ported the table to PostgreSQL (`ensureSchemaPg` and
  `runMigrationsPg`). The ten routes are added to `api-catalog.ts` under a new `Search` category,
  and the local Postman collection is regenerated (not pushed).
- **Per-model pinning and exclusion of inference providers** (`7c274918`), with
  `applyModelAndRouting` replacing the fork's model re-patch on the model-fallback path.
- **`POST /api/accounts` accepts every provider** (`d441ac2e`) and a CLI-style `mode`.
- **Provider request id and served backend** (`42948a67`, `21ef1efd`): new `requests.provider_served`
  column (SQLite and PostgreSQL) and `providerRequestId` in the stored payload meta.
- **Binary payload column** (`c1daa30b`): new `request_payloads.payload` BLOB / BYTEA. Rows written
  after the upgrade use it; a rollback to 3.44.x cannot read them.
- **CodeBuddy 11128 failover and terminal replay** (`922738f2` … `4e971b01`), two new discard sites
  (the issue-273 site count goes 18 to 20).
- **Cache-token fixes** in `openai-formats` (`e01a0fe6`, `24af8013`) and Codex response-clone guards
  (`c1c00b5e`, `7ffee27a`).
- **429 reset honouring becomes a switch** (`f961135a`): `CCFLARE_RATE_LIMIT_HONOR_EXPLICIT_RESET`,
  default true. With the default, v3.44.0's rule stands: a 429 naming an upstream reset benches until
  that reset, capped at eight days. What changes: a 429 whose only deadline is ccflare's own 60s
  default no longer benches a full minute; it follows the `CCFLARE_RATE_LIMIT_BACKOFF_*` ramp. Set
  the variable to `false` to restore `min(reset, now + backoff)` for every 429.

### Resolutions

- **Bun 1.4.4 pin not taken** (`7b629eb0`, `ab73314d`): `.bun-version`, `packageManager`, the
  `engines` bump, `overrides.bun`, `build-multi-arch.ts`'s version gate and the `bun-version-file`
  workflow inputs all conflict with the Hextap 1.3.14 recovery boundary. Kept the fork's files; the
  new `bun-version-check.yml` is renamed `.disabled`. The advisories upstream cites are fixed only in
  1.4.4, so moving the pin is a follow-up for Sean. Taken later in SB23-10882 (#318), which
  moved the pin to 1.4.4 and adopted `overrides.bun`.
- **Accounts rebuilds**: kept the fork's explicit column lists and canonical rebuild (SB23-3918,
  SB23-3919, SB23-2531), guarded by `accounts-rebuild-gate.test.ts`; upstream's dynamic rebuild and
  its CTAS `account_tier` branch were not taken. Upstream's later `ensureUniqueAccountsIndex` and
  priority-index shape check remain and are idempotent.
- `idx_accounts_priority` is now `(priority DESC, request_count DESC, last_used)` upstream; the fork's
  shape check in `performance-indexes.ts` now targets that key.
- `getActiveComboForFamily`: took upstream's single joined query and added both per-slot threshold
  columns to it, so SB23-3390 does not return.
- `combos.ts`: kept the fork's threshold validation and slot-ownership check, and took upstream's
  duplicate-slot `409`.
- `providerRequestId` is keyed on the serving account's provider, not `ctx.provider.name`.
- The model-fallback re-patch still leaves `model` out of a body the provider removed it from
  (vertex-ai, SB23-3971).
- `apps/cli/__tests__/cli.test.ts`: kept the fork's hermetic temp and config-home handling; upstream's
  private run-directory refactor was not taken.
- Kept: #236 Codex credits rule, #234 `InPlaceRetryBudget`, #128 `getRuntime().sessionDurationMs`,
  the fork `CLAUDE.md`.
- Upstream's new code and tests widened for `exactOptionalPropertyTypes` (`?: T | undefined`,
  runtime-identical), and upstream test fixtures corrected where they named types that do not exist.

## 2026-10-20: `b4fe14b6..ba82474c` (26 upstream commits, 22 non-merge)

**Strategy:** `merge --no-ff` by hand (lane BCCF-9312, SB23-9312). Upstream release 3.5.101.
**Scale:** 71 upstream files, +6,902 / −79. **Conflicts:** 15 paths, all content (UU).
Hextap files untouched: `.hextap.json` and `.hextap/tap-registration.json` both `328f95a7…`.
Manifests kept at the fork's 3.43.0; `bun.lock` unchanged. No migration arrived, so no PostgreSQL port.

### Upstream features arriving

- **CodeBuddy provider** (`01d0f095` and follow-ups): device-flow OAuth, an always-streamed upstream
  aggregated for JSON clients, and the rate-limit window parsed from the 429 body. Fork wiring added
  by hand: the account menu's reauth action (`account-menu-items.ts`, which replaced upstream's inline
  buttons), the three `/api/oauth/codebuddy/*` routes in `api-catalog.ts`, and the CLI provider unions.
- **WAL cap and periodic `wal_checkpoint(TRUNCATE)` on a worker** (`7d145542`, `21f89256`,
  `aeeec2da`, `4f0e4f33`): a new tracked generated file, `inline-wal-truncate-worker.ts`, built by the
  fork's `apps/cli/prepare-workers.ts` (upstream's inline build-script hunks were not taken). Its
  `.d.ts` joins the typecheck-coverage allowlist, and the maintainer gate's worker list gains it.
- **Integrity check on a low-memory connection** (`87bcae41`): the regenerated
  `inline-integrity-check-worker.ts` changes for that reason only.
- **429 cooldown provenance** (`02e927f8`, `5bd12a4e`, `e543bb91`). Behaviour change: a 429 with an
  upstream-reported reset now benches until that reset, capped at eight days, instead of
  `min(reset, backoff)`. A provider-invented reset (`resetIsInferred`, Codex's one hour, Anthropic's
  60s) stays on the ramp. The in-place retry budget (#234) is untouched. The model-fallback 429 paths
  also bench until a usage-cache window with no ramp cap, so a header-less 429 on an account whose
  usage cache names a reset days out benches for days. The mid-stream SSE 429 now benches exactly its
  60s default rather than `min(60s, ramp)`.

### Resolutions

- `/api/config` `sessionDurationMs`: kept the fork's `config.getRuntime().sessionDurationMs` (#128).
  Upstream's zero-duration fix is already true there.
- Manifests, `apps/cli/build-multi-arch.ts`, `.gitignore`: kept the fork's.
- New optional fields widened to `?: T | undefined` for `exactOptionalPropertyTypes`. Upstream's
  CodeBuddy tests moved onto the shared `makeAccount` fixture; its 429 provider-reset tests moved onto
  the fork's `fetchSlot` and the throwing `makeProxyContext` fixture.
- Inline workers regenerated by `apps/cli/prepare-workers.ts` run under Bun 1.3.14 (`bun --version`
  printed 1.3.14); both vacuum workers came out byte-identical.
- Two repo gates found one offence each in upstream's new tests (a fixed TMPDIR database path, an
  optional chain after `not.toBeNull`), fixed in place.

## 2026-10-16: `4f3f8b57..b4fe14b6` (97 upstream commits, 84 non-merge)

**Strategy:** `merge --no-ff` by hand (lane BCCF-8189, SB23-8189). Upstream release 3.5.98.
**Scale:** 138 upstream files, +10,058 / −888. **Conflicts:** 20 paths, all content (UU).
Hextap files untouched: `.hextap.json` and `.hextap/tap-registration.json` both `328f95a7…f9fb`.
Manifests kept at the fork's 3.42.0; `bun.lock` unchanged (upstream changed no dependency).

### Upstream features arriving

- **zstd payload compression at rest** (`3f982a77`, `0a7fe81f`, `f7dcb115`): `zst:` + base64 in the
  existing TEXT `request_payloads.json` column, compress-then-encrypt. No schema change, so no
  PostgreSQL port: the codec runs in the repository on both engines, and rows without the prefix
  read back unchanged. Every read path goes through `decodePayloadFromStorage`.
- **Requests index rework**: twelve redundant `requests` indexes dropped after the new ones exist
  (`dropRedundantRequestIndexes`); on PostgreSQL built `CONCURRENTLY` with `lock_timeout`, already
  ported upstream in `migrations-pg.ts`. None of the fork's own `idx_requests_project*` indexes is
  on the drop list.
- **Opt-in "Use Extra Usage"** (`cc839b87`, `94564887`): `use_extra_usage` config,
  `GET`/`POST /api/config/use-extra-usage`, off by default.
- **OpenRouter** credit balance, period utilization and API-key usage polling; **DeepSeek
  peak-hours auto-pause** with a Chinese holiday calendar; peak-hours state served from
  `/api/accounts`; streaming usage idle timeout (`CCFLARE_STREAM_READ_TIMEOUT_MS`); `/v1/responses`
  input guards (`sanitize.ts`); SSE keepalive; stats TTL caches; Docker base on trixie.

### Conflicts and how each was resolved

| Path | Resolution |
|---|---|
| `package.json`, `apps/cli/package.json` | ours: 3.42.0 |
| `README.md` | ours plus upstream's "stream read timeout" wording |
| `packages/core/src/index.ts`, `apps/server/src/server.test.ts`, `packages/proxy/src/handlers/usage-throttling.ts`, `proxy-operations.ts`, `http-api/src/router.ts`, `migrations.ts`, `request-translator.ts` | union of both sides' imports/registrations; the translator keeps the fork's tool-history flatten (SB23-2727) after upstream's `warnings` argument |
| `http-api/src/handlers/config.ts` | theirs (new imports) |
| `packages/types/src/account.ts` | ours (`ExtraUsageData`, `extra_usage`), with upstream's note on `credits` |
| `packages/providers/src/providers/codex/usage.ts`, `usage-fetcher.ts` | ours: the fork's credits parser, `carryCodexCredits` and `creditsObservedAt` stamp; upstream's `carryForwardCodexCredits` deleted |
| `packages/http-api/src/handlers/accounts.ts` | ours, plus upstream's new imports |
| `usage-throttling.test.ts` | both suites, upstream's calls given the fork's required `provider` argument |
| dashboard: `AccountListItem.tsx`, `RateLimitProgress.tsx`, `provider-utils.test.ts`, `useRequestStream.ts` | see the PR body; the fork's card layout and Codex rendering kept, upstream's peak-hours toggle moved into the overflow menu |

### Forks kept

- **Codex credits: one parser, one carry, the fork's.** Upstream independently added
  `x-codex-credits-*` parsing (both flags required), a body `credits` parser in
  `usage-endpoint.ts`, and `carryForwardCodexCredits` on the traffic path. The fork keeps its
  codex-rs rule (gated on `has-credits` alone) and routes upstream's body parser through that same
  rule, so the cache's `credits` field has one meaning. `carryForwardCodexCredits` is deleted and
  `response-processor.ts` is back to the fork's write: carrying credits there re-dated them with
  `set`'s default stamp, which is the immortal-balance defect PR #236 fixed. Two new polling tests
  pin it (a body balance is dated by its poll; a carried one keeps its own stamp).
- **Codex credit admission stays unconditional** (SB23-2289, Sean 2026-09-21). Upstream made
  credits opt-in behind `use_extra_usage`; here the switch adds Anthropic extra-usage admission and
  changes nothing for Codex. Upstream's tests asserting a credit-covered Codex account is excluded
  while the switch is off were rewritten to the fork rule, and the switch's own coverage moved to
  an Anthropic overage case. The account list label now also reads `codexCreditsExcludeWeekly`, so
  a credit-covered Codex card says `extra_usage` instead of `usage_exhausted` while it is routed.
- **"Codex usage rendered as Grok credits"** (`a5668f16`): the fork's #154/#236 fix kept.
- `debug_usage.ts` stays deleted; upstream workflow edits land in `*.yml.disabled` only.

### Found by the first full suite, fixed in the PR

- **Upstream's server-side `isAnthropicPeakHour`** was the fixed 13:00-19:00 UTC rule #93 replaced in
  the dashboard, an hour late through PDT, and it now feeds `peakHours` on `/api/accounts`. It now
  reads the window in `America/Los_Angeles` (SB23-8195), with PDT and PST edge tests; the PDT test
  fails against upstream's rule.
- `APIRouter` now subscribes its stats cache to `dbOps.onRequestsDeleted`; the fork's two router
  test mocks (`router-auth-status`, `router-openai-gateways`) gained the method.
- One upstream `?.` silent skip (`request-payload-compression.test.ts`) converted to a throw, so
  `check:optional-chain-silent-skip` reads 0.
- Upstream's "no logBus listeners" logger test depended on file order; it now clears and restores
  the listeners itself.
- **Security review (one round, APPROVE WITH FINDINGS at `78dde5f9`), the Medium fixed:** with
  `use_extra_usage` on, upstream's `hasExtraUsageCapacity` treated Codex `has_credits || unlimited`
  as capacity, admitting a zero, null or unparseable balance. It now calls the fork's
  `codexCreditsCoverExhaustedWeekly`, so Codex has one credit rule on every path. The five Lows are
  filed as follow-ups.
- `outbound-proxy.test.ts` (pre-existing, fails at `a8a9c87a` too): Bun 1.4.3 throws
  `ERR_PROXY_TUNNEL` where 1.3.14 returns the proxy's 502; the test reads either as the status.

### Typing upstream's tests

Upstream's new tests were written without `exactOptionalPropertyTypes` and literal-union typing:
seven fixtures adjusted (conditional spreads for `extraUsageAvailable`, `as const` on a reason, a
widened `string[]`, and `as T | null` where a callback assignment is invisible to narrowing).


## 2026-09-30: `e8042927..4f3f8b57` (3 upstream commits, PR #250)

**Resolver:** the upstream maintainer App (controller run https://github.com/SijanC147/upstream-maintainer/actions/runs/36374648751), corrected by hand before merging.

- **Taken:** `CLAUDE_CLI_VERSION` 2.1.276 → 2.1.283 and `CODEX_VERSION` 0.155.0 → 0.157.1 (user-agent strings). Manifest versions kept at the fork's.
- **Corrected:** the App rejected upstream's "restrict zai peak-hours pause to weekdays" to preserve the fork's every-day rule (SB23-1867), and reverted the clean scheduler merge to match. Z.ai's own docs say peak is Monday to Friday, 14:00–18:00 SGT, so upstream was right: `7f85ad53` adopts the weekday gate in `auto-refresh-scheduler.ts` and `ZAI_PEAK_WINDOW.weekdaysOnly`, with tests inverted.
- **Marker:** advanced by hand after the merge, in a follow-up PR, because the App still does not write it and the checklist step was missed at merge time. The dashboard's "behind upstream" widget reads this marker at build time, so v3.31.1 reported 3 commits behind although all three were merged.

## 2026-09-21 — upstream `ea0e3320..e8042927` (114 commits)

**PR:** see the sync table above · **Strategy:** `merge --no-ff` (hand `/sync-upstream`, lane BTCF-SYNC, SB23-2512)
**Scale:** 194 files changed against `origin/main` · +18,097 / −1,917 · 114 non-merge commits, 126 with merges
**Conflicts:** 27 paths, all resolved in the merge commit; the rule applied to each is listed below

### Verification

| Gate | Result |
|---|---|
| `bun install --frozen-lockfile` | pass against the committed lock, "348 packages (no changes)", at local Bun 1.4.2 (CI pins 1.3.14) |
| `bun run typecheck` | 0 errors after 100 fixture errors in 62 files were fixed (see "Typing upstream's tests") |
| `bunx biome check .` | 0 errors, 30 warnings, 4 infos (the pre-existing set) |
| `bun run check:boolean-widening` | 528 files, 12,849 boolean contexts, 0 offences |
| `bun run check:optional-chain-silent-skip` | 435 test files, 1,428 optional chains, 0 offences |
| `bun test` | the final line is in the PR body; the probe run at `f1de89a5` read 5,529 pass / 65 skip / 20 fail of 5,614 across 436 files, and the 18 non-macOS failures are settled below |
| `shasum -a 256 .hextap.json .hextap/tap-registration.json` | both `328f95a7…f9fb`, unchanged |

`bun.lock` moved by one line during `bun install` (`apps/cli` 3.23.0 → 3.24.0, the pre-existing
SB23-2491 drift). Upstream changed no dependency in this range, so the lock was restored and is
not part of this sync.

### Upstream features arriving

- **Transient upstream 5xx path** (`e85520c9`, `930bc73b`): a 500/502/503/504 is retried once in
  place, then the account is benched with the new `upstream_5xx_server_error` reason for
  `CCFLARE_SERVER_ERROR_COOLDOWN_MS` (60 s) and the request fails over. Kill switch
  `CCFLARE_SERVER_ERROR_RETRY_ENABLED=false`. The in-place error classifiers in
  `proxy-operations.ts` are now named closures so a retry's answer is classified like a first
  answer. **On this fork the retry budget is `retry_attempts` (3), not upstream's 2**, the same
  widening #113 documented for the 529 loop.
- **Usage-pause thresholds** (`0c6d8aaf`, `3a01a16d`, `c34257fe`): four new `accounts` columns
  (`usage_pause_five_hour_threshold`, `usage_pause_weekly_threshold`, and their `_enabled`
  flags), `POST /api/accounts/:accountId/usage-pause-thresholds`, a CLI flag
  `--set-usage-pause-thresholds`, and a dashboard dialog. On this fork the dialog opens from the
  card's overflow menu (`usage-thresholds` action) rather than from a card button.
- **Adaptive vacuum scheduler** (`83daf88b`, `bcc5f450`, `5269cdee`, `a5a68aed`, `b3a5e634`):
  `apps/server/src/vacuum-scheduler.ts`, a 5-minute catch-up tick, `auto_vacuum_enabled` /
  `BETTER_CCFLARE_AUTO_VACUUM`, and a `vacuum` block on `/api/health`.
- **Codex usage polling** (`5503fca2`, `d238d575`, `0263759b`, `2a2129a7`, `420f93b0`): usage
  from the ChatGPT backend usage endpoint through the shared fetcher, and a free-first manual
  refresh.
- **Gateway hint headers** (`894ecf23`, `532c255f`): five `gateway_hint_*` columns on `requests`,
  in both migration paths, shown in request details.
- **Runaway-loop alert scope** now length-prefixes every segment (a collision fix).
- Codex usage windows the headers did not report are **omitted** rather than minted as 0%.

### Conflict resolutions

| Path | Rule | Resolution |
|---|---|---|
| `.github/workflows/release.yml` (DU) | standing | `git rm`; one `v*` publisher only |
| `packages/http-api/src/handlers/__tests__/accounts-integration.test.ts` (UD) | rubric 8 | **kept the fork's copy**. Upstream deleted it in `65d50ad2` as duplicate coverage; the fork's SB23-2441 typing work lives in it (90+/26−). Consequences: every future sync re-conflicts on this path, and if upstream's claim holds we run a duplicate. Follow-up filed to decide whether the typing should move to a file upstream also has. Not done here |
| `README.md`, `apps/cli/README.md` | rubric 7 | upstream's three new contributor lines |
| `package.json`, `apps/cli/package.json` | rubric 3 | fork version `3.24.0` kept; `3.5.88` not adopted |
| `docs/configuration.md` | rubric 7 | the fork's deprecated `CCFLARE_OVERLOAD_RETRY_*` rows, amended with upstream's note that `_ENABLED` also gates the 5xx in-place retry; upstream's new rows taken |
| `packages/config/src/index.ts` | rubric 2 | union: `request_storage_headers_only` and the retry setters beside `auto_vacuum_enabled` |
| `packages/core/src/constants.ts` | rubric 2 | fork `getOverloadRetryConfig(settings)` and clamp-not-default kept; upstream's `readRetryMaxAttempts` adopted for the deprecated variable, returning `null` (so `retry_attempts` applies) instead of a hardcoded 2 |
| `packages/core/src/index.ts` | rubric 2 | union of exports |
| `packages/dashboard-web/…/AccountsTab.tsx`, `AccountList.tsx`, `AccountListItem.tsx` | rubric 2 | fork card structure kept; `onUsageThresholdsChange` threaded through and rendered as a menu action in `account-menu-items.ts` |
| `packages/database/src/database-operations.ts`, `repositories/request.repository.ts`, `packages/proxy/src/usage-collector.ts` | rubric 2 | positional `saveRequest` chain: upstream's five `gatewayHint*` then the fork's `projectId`, `worktreePath`; 39 placeholders |
| `packages/database/src/migrations-pg.ts` | rubric 2 | both the `api_keys.role` backfill tracker and upstream's per-flag newness trackers |
| `packages/http-api/src/handlers/health.ts` | rubric 2 | `getVacuumStatus?` inserted before the fork's `getCircuitHealth` so upstream's positional callers keep a contiguous prefix |
| `packages/http-api/src/handlers/__tests__/oauth.test.ts` | rubric 8 | both describe blocks |
| `…/token-health-integration.test.ts` | rubric 8 | upstream's narrowed import plus the fork's `Account` type; the two handlers the fork imported are used by nothing in the merged body |
| `packages/providers/src/providers/codex/usage.ts`, `provider.test.ts`, `packages/proxy/src/codex-usage-history.ts` | rubric 2, decided by consumers | **upstream's omission shape**. The fork nulled the key because `usage-throttling.ts` gated on `"five_hour" in data && "seven_day" in data`; upstream relaxed that gate to `\|\|` at `usage-throttling.ts:146-147` in this range, so the reason is gone. The fork's `credits` field survives on the same object |
| `packages/providers/src/usage-fetcher.ts` | rubric 5 | upstream's `pickWinningZaiWindow` refactor, same tie-break |
| `packages/proxy/src/__tests__/bun-leak-273-regression.test.ts` | rubric 8 | upstream's 18-site count; the fork's 16th site was upstream's own transformer retry, so the merged file has upstream's population |
| `packages/proxy/src/circuit-breaker.ts` | rubric 7 | upstream's 5xx paragraph with the fork's wiring-note reference |
| `packages/proxy/src/handlers/proxy-operations.ts` | rubric 5 | upstream's closure refactor taken whole; the fork's `ctx.runtime.retry` replayed onto every `checkZai1305` call and into the new 5xx loop (`getOverloadRetryConfig(ctx.runtime.retry)`, `retryDelayMs`). After resolution: 6 `ctx.runtime.retry`, 3 `getOverloadRetryConfig(`, 3 `retryDelayMs(`, 0 `Math.random() * cap`, 3 `cwdHint`, `forwardWithTransportRetry` intact |

### Breaks-without-conflicting audit

1. **Second release publisher**: upstream's only workflow change in the range is `release.yml`, removed. Live workflows are `ci.yml`, `hextap-release.yml`, `signpath-test.yml`; only `hextap-release.yml` carries the `v*` trigger.
2. **New workspace package**: none. Upstream's manifest diff is two version fields.
3. **Bun version bump**: none. `1.3.14` in `.hextap.json:23`, `ci.yml:47,177`, `package.json:57`.
4. **Build scripts and compile flags**: no upstream change to `build-standalone.ts`, `prepare-workers.ts` or `dashboard-web/build.ts`; the four `--no-compile-autoload-*` flags are present.
5. **`main.ts` informational flags**: upstream added only `--set-usage-pause-thresholds`; `--version`/`-v` still resolve through `getBuildIdentitySync()` at `main.ts:571,952`.
6. **Build-identity exports**: all five present in `core/src/index.ts`; `version.ts`'s only upstream change is `CLAUDE_CLI_VERSION` 2.1.268 → 2.1.276.
7. **Release asset names**: `hextap-targets.ts`, `.hextap.json` and `.hextap/` untouched; both JSON files hash `328f95a7…f9fb`.
8. **Bare invocation**: `main.ts` falls through to `startServer` with `NETWORK.DEFAULT_PORT`; upstream did not touch that path.
9. **Dashboard output path**: `server.ts:151` still imports `@better-ccflare/dashboard-web/dist/embedded`; `build.ts` still writes `dist/embedded.ts`.
10. **Required check names**: `Bun and release tooling`, `Hextap release contract`, unchanged in `ci.yml` and `.hextap/rulesets/main.json`.
11. **App defaults the Formula documents**: no upstream change to port, database path, `.env` loading or `BETTER_CCFLARE_LOG_DIR`.

Also checked: the three tracked inline workers are untouched (no upstream change to any worker
source, `.gitignore` untouched); `packages/proxy/src/inline-worker.ts` stays as it was; every
column upstream added exists in both `migrations.ts` and `migrations-pg.ts` (upstream also
back-ported `peak_hours_pause_enabled` and `stream_terminal_state` into the PG path); the four
`usage_pause_*` columns are in all three read-side SELECT lists; and the second `accounts`
rebuild list lacked them and now has them (`f1de89a5`). Sean's 2026-09-14 ruling on per-slot
combo thresholds lives in `account-selector.ts:111-115` and is untouched by this range; the
relaxed `in` gate is the other throttling feature.

### Typing upstream's tests

Upstream does not typecheck its test files; this fork gates every one. The merge surfaced 100
type errors across 62 files, all fixtures meeting the other side's fields, fixed in `f1de89a5`.
Two idioms the fork already had were applied to upstream's new files: `fetchSlot` for fetch
doubles (Bun's `typeof fetch` carries `preconnect`) and `PublicSurface<T>` for a class
intersected with its own private member names. `codex-usage-refresher.ts`'s `formatPercent`
accepts `null`, the fork's spelling of an unreported window.

### Reviewer round

Independent reviewer on `0e301daa`: "ready pending a fix round", four findings, posted on PR #231.
Fixed at `6500e105` and the commit after it:

- **Finding 1 (HIGH as filed, live reach narrower than filed).** The merged Codex parser omits an
  unreported window and three guards decided "anthropic-style" by
  `"five_hour" in x && "seven_day" in x`: `pool-usage.ts` `isAnthropicStyleShape`,
  `RateLimitProgress.tsx` `hasAnthropicStyleData`, and the accounts list handler. Upstream
  carries all three conjunctions, so the defect is upstream's; recorded here, not reported.
  Live reach measured at rung 4: **nil for Codex through `GET /api/accounts`**, because the
  handler passes every Codex cache entry through `normalizeCodexUsageData`
  (`accounts.ts:145-150`, `:174-176`), which rebuilds both keys before the guard, and that
  handler (`:800`) is the only emitter of `usageData` to the dashboard. **Real for `usageCache`'s
  direct readers**: `usage-throttling.ts` (upstream relaxed it) and `health.ts` (tolerant). The
  three guards are relaxed to `||` anyway, the minimum fix: it is the `SB23-2462` class and the
  next raw-shape path would hit them. They remain key-shaped by choice; the provider-typed form
  `#219` landed is a separate issue.
  Tests: `pool-usage` asserts a weekly-only Codex account moves the weekly average and lands in
  `contributing`; `RateLimitProgress` asserts the weekly row renders with no `five_hour` key,
  **with the fallback props nulled**, because a mutation restoring the conjunction survived while
  `usageUtilization`/`usageWindow` were set (the component had a second route to the same row).
  Both die with the conjunction restored. The handler test seeds a `seven_day`-only cache entry
  and reads `usageUtilization` 87; **a mutation restoring the handler's conjunction survives it by
  construction**, which is the evidence that the guard is unreachable from that path, not a weak
  test. Do not strengthen it.
- **Finding 2 (MEDIUM).** The four `usage_pause_*` columns were absent from SQLite
  `ensureSchema()`, upstream's own omission and place 1 of the ten. Added. With the second rebuild
  list (`f1de89a5`) that is two of the ten places wrong in one sync, from two authors.
- **Finding 3 (LOW).** The `UsageData` contract comment in `usage-fetcher.ts` no longer claims the
  key stays present.
- **Finding 4 (LOW, disclosure).** The second rebuild's `CREATE TABLE ... AS SELECT` carries values
  but not `NOT NULL DEFAULT 0` on the two enabled flags. Pre-existing for every column in that
  list; every reader wraps them in `COALESCE(..., 0)`.
- **Finding 5 (LOW, second addendum).** The default-install 5xx test drove the
  `settings ?? RETRY_DEFAULTS` fallback while its comment claimed the default-install path;
  `Config.getRuntime()` always emits `retry`. Now two cases: runtime with `retry: RETRY_DEFAULTS`,
  and runtime with no retry block.

### Behaviour changes a fork operator will see

- A default install retries a transient 5xx up to 3 times in place, because the budget is
  `retry_attempts`. **Upstream documents 2 for this path and the fork does 3, deliberately**: the
  fork's `retry_attempts` is the single source for all three in-place loops (ZAI 1305, 529, 5xx)
  and for the transport retry, the widening `#113` disclosed. Do not read the divergence from
  upstream's docs as a bug at the next sync. The worst case that arithmetic implied, 17 fetches
  on one account (1305 then 529 then 5xx, each reissue costing up to 3 transport attempts) and
  15 for an account that never sees 1305, was confirmed by measurement in `SB23-2522` and then
  bounded: the three loops now share one budget of `retry_attempts - 1` re-issues per account,
  so the worst case is back to `retry_attempts` squared, 9 fetches and 3 upstream responses at
  the default. A loop running alone is unchanged. See
  `packages/proxy/src/handlers/__tests__/proxy-operations-retry-composition.test.ts`.
- A Codex account reporting only a weekly window now has no `five_hour` key in its usage payload
  where the fork previously wrote `five_hour: null`.
- Runaway-loop alert ids changed shape (length-prefixed segments), so a cooldown in flight across
  the upgrade will not match its pre-upgrade id.

### Not adopted

- Upstream's `release.yml` edits (standing resolution).
- Upstream's deletion of `accounts-integration.test.ts` (see the conflict table).
- Upstream's version fields.


## 2026-09-13 — upstream `4d27cb22..ea0e3320` (106 commits)

**PR:** [#52](https://github.com/SijanC147/better-ccflare/pull/52) · **Strategy:** two-parent merge
**Scale:** 121 files changed · 98 taken verbatim from upstream · 23 genuinely merged · +16,335 / −404
**Resolver:** the **upstream maintainer GitHub App**, not a hand `/sync-upstream` run
**Controller run:** https://github.com/SijanC147/upstream-maintainer/actions/runs/34742022926

First sync resolved by the maintainer App rather than by hand. The `last-sync-sha` marker above
is normally owned by `/sync-upstream`; it was advanced manually for this entry because the App
does not yet write it. A future sync should not read the marker's provenance as a hand sync.

### Verification

| Gate | Result |
|---|---|
| `bun install --frozen-lockfile` | pass |
| `bun run typecheck` | 0 errors |
| `bun test` | 4,217 pass / 56 skip / 2 fail of 4,275 — both failures macOS-only (see below) |

The 23 genuinely-merged files are where the fork's own work meets upstream's. The 98 verbatim
files carry no fork edits at all and equal upstream's blobs byte for byte.

### Upstream features arriving

- **`POST /api/models/preview`** — live model discovery for the account wizard. Routed at
  `packages/http-api/src/router.ts:596`; handler in `handlers/models.ts:222`. Note it is POST,
  and there is no `handlers/models-preview.ts` — only a test file by that name.
- **`POST /api/accounts/:id/request-transformer`** — per-account transformer update, routed in
  the accountId-scoped block at `packages/http-api/src/router.ts:824`.
- **Per-account request transformer** (`packages/proxy/src/handlers/account-request-transformer.ts`)
  — applied before forwarding, with a recovery retry that re-forwards a transformed request.
  That retry is the 16th `cancelDiscardedResponseBody` drain site (see below).
- **Three new `accounts` columns** — `request_transformer` (TEXT), `last_manual_reauth_at`
  (INTEGER / BIGINT) and `rate_limit_reset_at` (INTEGER / BIGINT). **Mirrored into both
  migration paths**, as CLAUDE.md requires: `ensureSchema()` + `runMigrations()` in
  `migrations.ts`, and `ensureSchemaPg()` + the `columnsToAdd` array in `migrations-pg.ts`.
- **`services/auth-service.ts`** — moves the `/api/oauth` block above the `/api/api-keys` block
  and rewords the surrounding comment. The two path prefixes are disjoint, so **the set of
  exempt endpoints is unchanged** by the reorder; it neither widens nor narrows. The fork's
  Codex P1 hardening survives intact: the only `/api/oauth` exemption is still read-only GET
  status polling, and both `/api/oauth/qwen/status/` and `/api/oauth/codex/status/` literals are
  present. The reworded comment drops the "Codex P1" attribution; the guard itself is the same.

  Measured against **upstream's** copy rather than ours, the same file reads as a narrowing:
  `git diff ea0e3320 e0581dc3` on it shows the merge kept the fork's rejection of upstream's
  blanket `/api/oauth` and non-`/api` fallthrough exemptions, and kept `STREAM_TOKEN_PATHS` for
  the SSE endpoints (#379). Both readings are correct under their own baseline — no change to
  the exemption set relative to our `main`, narrower than upstream's.

### Upstream ships tests that fail against upstream's own source

**Read this before the next sync.** Upstream's CI runs only a Docker build and a push-on-main
workflow — there is **no test suite gate** — so upstream's own tree is red on its own tests and
nobody there notices. Arriving tests therefore cannot be trusted to pass, and the fork has to
repair them on arrival. This sync needed 11 such fixes, all to tests, no source changed:

| Test | Cause |
|---|---|
| `bun-leak-273-regression` call-site count | upstream's source has 16 drain sites, its test still demanded 15 |
| `OAuthFlow.completeReauth` claude-oauth UPDATE | `last_manual_reauth_at` became the fifth bind, moving the account id to position 6; the test still read `params[4]` as the id |
| `AccountRepository requires_reauth` (3 cases) | hand-written `CREATE TABLE` fixture lacked the three new columns, so `findById` failed with `no such column: request_transformer` |
| `Zai pool-exhausted snapshot pairing` (4), `rate-limit-status` zai reset, `health-usage-exhausted` zai staleness guard | fixtures omitted `tokens_limit_weekly`, a **required** field of `ZaiUsageData` |

The zai group is worth remembering. `usage-fetcher.ts` narrows those windows with a
`window !== null` type predicate, which is sound against the declared type but lets `undefined`
through when a fixture omits the field; `current.percentage` then throws inside `reduce`,
swallowed into `null` in `getRepresentativeUsageResetMs` and propagated in
`getRepresentativeUsageSnapshotForProvider`. Fixed in the **fixtures**, not the source: the
production fetcher (`zai-usage-fetcher.ts:83`) always populates the field and the usage cache is
in-memory and fed only by that fetcher, so the defect is latent-only — and `usage-fetcher.ts` is
byte-identical to upstream, where a fork edit would conflict on every future sync.

**Why tsc never caught it:** `tsconfig.json` excludes `**/__tests__` and `*.test.ts`. Test
fixtures can therefore violate a declared interface silently, in this repo and upstream's.

### The 2 remaining failures are the known macOS-only pair

`packages/agents/src/__tests__/discovery-workspace-isolation.test.ts` — both
`AgentRegistry — injected workspace persistence` cases. The registry stores `/var/folders/…`
where the assertion expects `fs.realpathSync`'s `/private/var/folders/…`. macOS symlink
resolution, not a defect; passes on Linux CI. Documented in CLAUDE.md. **Do not "fix" these by
loosening the assertion.**

One further failure appeared in one run only: `SQLITE_IOERR_VNODE` from a
`PRAGMA wal_checkpoint` during SQLite close in teardown. Not reproduced on rerun — consistent
with **SB23-314**, not with anything this merge changed.

### Notes

- Local Bun was 1.4.2 against CI's pinned 1.3.14. Tests and typecheck are unaffected; only
  `brew hextap validate --build` requires the exact pin.
- No Hextap file, workflow, or generated worker was touched by this sync.

---

## 2026-08-27 — upstream `412e6326..4d27cb22` (624 commits)

**PR:** [#41](https://github.com/SijanC147/better-ccflare/pull/41) · **Strategy:** `merge --no-ff`
**Scale:** 494 files auto-merged clean · 37 conflicted files / 72 hunks · +84,403 / −3,262
**Tests:** 1,983 → 3,967 (upstream contributed ~2,000)

### Verification

| Gate | Result |
|---|---|
| `bun install --frozen-lockfile` | pass |
| `bun run typecheck` | 0 errors |
| `bunx biome check .` | 26 errors — **down from 29**, rule categories a strict subset of pre-merge |
| `bun test` | 3,900 pass / 11 fail — all 11 inherited (see below) |
| `bun run build:dashboard` | pass |
| `scripts/test-hextap-build.ts` | adapter determinism + identity pass |
| `brew hextap validate --project .` | VALIDATED, toolkit `v0.4.2@613f0d37` |
| Manifest byte-equality | `328f95a7…` both copies |
| Hextap inviolables | untouched (empty diff) |

### The 11 remaining failures are upstream's, not ours

Two distinct causes, both in upstream files byte-identical to `4d27cb22`:

**9 from destroyed global fetch.** `packages/proxy/src/__tests__/cache-keepalive-scheduler.test.ts`
does this in `afterEach`:

```ts
// Restore fetch to the real implementation.
// @ts-expect-error — resetting to undefined lets bun restore native fetch.
globalThis.fetch = undefined;
```

The comment is wrong: assigning `undefined` does not restore Bun's native fetch, it destroys it
for the rest of the process. Every later file calling global fetch dies with
`TypeError: fetch is not a function` — hence the sub-millisecond failures in
`request-handler-client-abort.test.ts` (6) and `bun-leak-273-safety.test.ts` (3). This is not
`mock.module` pollution and `mock.restore()` would not help. Minimal repro:

```sh
bun test packages/proxy/src/__tests__/cache-keepalive-scheduler.test.ts \
         packages/proxy/src/handlers/__tests__/request-handler-client-abort.test.ts
```

**2 from a macOS-only path assertion.** `packages/agents/src/__tests__/discovery-workspace-isolation.test.ts`
fails *standalone*, not from pollution: it expects `/private/var/folders/…` where the registry
stores `/var/folders/…`. `fs.realpathSync` resolves the macOS symlink; the assertion does not.
Would pass on Linux CI. (`discovery.test.ts` is clean — 15/15 everywhere.)

Verified inherited by running upstream's own suite standalone at `4d27cb22`: **182 fail /
2,507 pass**, including every one of these clusters. Upstream's entire `CLI Integration Tests`
and `AutoRefreshScheduler` suites are also red on their own main and green here.

### Defects found that produced NO merge conflict

The conflict list was not where the risk was. Five defects auto-merged cleanly:

1. **`signpath-release.yml` — second `v*` release publisher.** Upstream added a workflow with
   a `v*` tag trigger, `contents: write`, and `gh release upload`, which would write a ninth
   asset into the release Hextap publishes as immutable with an exact eight-file manifest.
   **`scripts/hextap-contract.test.ts` passed on it** — the assertion was a substring match for
   the double-quoted `- "v*"`, and upstream wrote `- 'v*'` with a trailing comment. Disabled via
   the fork's `.yml.disabled` convention. Contract test hardened with an exact active-workflow
   filename allowlist (unevadeable by quoting) plus a quote-agnostic regex; mutation-tested
   both ways. Toolkit-side fix tracked as SB23-680.
2. **`?api_key=` fallback survived upstream's #379 removal.** Upstream replaced the durable key
   in a query string with a short-lived single-use stream token; the fork's `extract-api-key.ts`
   kept the fallback, with a comment acknowledging the key "may appear in server access logs".
   Adopted upstream's version and extended the token flow to the fork's own
   `/api/requests/stream` (see below).
3. **`PathValidator` logged full TLS paths at info**, undoing the fork's own
   `fix(security): redact missing TLS paths`. Resolved path demoted to debug; description stays
   at info so upstream's dev ergonomics survive.
4. **`http-api/handlers/requests.ts` did not compile** — fork and upstream each independently
   added a `project` field, duplicating both the type member and the object key. The two
   assignments had *different* semantics (`request.project` vs `request.project || undefined`);
   kept the null-preserving form, since `RequestResponse.project` is typed `?: string | null`.
5. **`http-api/handlers/combos.ts` did not compile** — a stale `_comboId` reference survived
   where the parameter is `comboId`.

### Cross-cluster integration point

`dbOps.saveRequest()`'s positional parameters were reordered so upstream's form a contiguous
prefix and the fork's `projectId`/`worktreePath` are appended last. Eight call sites pass
upstream's params positionally with `undefined // comboName` style comments; interleaving the
fork's ahead would have shifted every binding **with no type error**, since several share a type.
Verified signature and the single fork call site match.

### Two attribution features now coexist

Upstream independently built project attribution in this window
(`packages/proxy/src/project-attribution.ts`), colliding with the fork's test file of the same
name. They are complementary, not duplicates:

| | Fork | Upstream |
|---|---|---|
| Input | filesystem path | headers / system prompt / workspace path |
| Output | registered project **id** + worktree | sanitised project **name** |

Both suites kept; the fork's renamed to `project-resolver-attribution.test.ts`. **Open design
question:** whether these should stay independent or converge.

### Deliberate changes beyond mechanical resolution

Three, each because leaving it would have shipped something broken or unsafe:

- Removed the `?api_key=` fallback and migrated `/api/requests/stream` to the stream-token flow
  (`useRequestStream.connect()` is now async; the unmount-before-token-resolves race is handled
  so a connection cannot be orphaned). **Authorised explicitly.**
- Demoted `PathValidator`'s resolved-path log to debug.
- Hardened the Hextap contract test with the active-workflow allowlist, on the coordinator's
  recommendation to do it in this PR rather than wait for a toolkit release.

### Follow-ups

- **SB23-680** (High) — Hextap toolkit: YAML-semantic tag-trigger exclusivity, reusable-workflow
  preflight, full-SHA action/runtime audit.
- **SB23-314** (Medium, re-scoped) — `bun test` exit code is non-deterministic: six runs on one
  commit, identical counts, five exit 0 and one exit 1. A required check can fail with zero test
  failures.
- Upstream's 182-failure baseline is inherited test debt; worth deciding whether to carry or fix.
- `signpath-release.yml.disabled` may reappear as an active file on a future sync — the new
  allowlist assertion is what catches that.

---

## 2026-07-03 — upstream/main sync

- **Upstream**: https://github.com/tombii/better-ccflare branch `main`
- **SHA range**: `ab677460330802078167f1ca4b5c0e84f545420b..412e63266475dd5b8ec485a8d8f5778586172bfd`
- **Commits integrated**: 206 across 8 parallel analysis buckets
- **Local-only commits preserved**: 72 (fork-specific work, none dropped)
- **Strategy**: merge --no-ff
- **Verification**: build ✅ · typecheck ✅ (0 errors) · biome ✅ (27 errors — all pre-existing fork-file debt SB23-313; net −1 vs baseline 28, zero new) · tests ✅ (1960 pass, 0 fail; non-zero exit only from pre-existing SB23-314 teardown unhandled rejections)

### Central architectural change

Adopted upstream's **worker → main-thread `UsageCollector`** migration wholesale
(fixes a real Bun memory leak, oven-sh/bun#5709 — structured-clone `postMessage`
buffers never reclaimed, ~0.85 MB RSS growth/request). Public proxy API renamed
`getUsageWorker*`/`sendWorkerConfigUpdate` → `initProxy`/`drainUsageCollector`/
`getUsageCollectorHealth`. Deleted `post-processor.worker.ts` +
`usage-worker-controller.ts`; retired the auto-generated `inline-worker.ts` +
`embedded-tiktoken-wasm.ts` embedding (apps/cli `build-multi-arch.ts` simplified to match).

**Re-injected fork features into the new collector** (`usage-collector.ts`), which
upstream's rewrite dropped:
- dual `x-ccflare-project` / `X-CCFlare-Project` case-insensitive header (upstream's
  `extractProjectFromRequest` only read `x-project`)
- `headersOnly` storage mode — threaded `getHeadersOnly` server → proxy → collector,
  consulted in `_handleEndInternal`; the live per-request getter replaces the old
  worker config-push, so config hot-reload still works
- `project_id` / `worktree_path` attribution persisted via `saveRequest`
  (ResolverManager resolution flows on `StartMessage`)

### Notable features brought in

- **openai-responses-adapter** (new package): Codex CLI `/v1/responses` → Anthropic
  Messages translation; wired into apps/server with WebSocket-upgrade 503 + decompression
- **xAI/Grok** OAuth provider (`packages/providers/xai`, CLI `--mode xai`, types/
  constants); the fork's qwen-only proactive refresh was generalized into upstream's
  `checkAndRefreshOpenAICompatibleOAuthTokens` (`provider IN ('qwen','xai')`)
- **Insights + Alerts** subsystem (dashboard `/insights` tab, http-api handlers +
  services, `alerts` table, SSE stream, nav badge)
- **Analytics** URL-state persistence + shared `buildRequestFilters`; the fork's
  **projects filter** preserved by extending the shared builder + URL-state (de)serialization
- **SessionAffinity** load-balancer strategy + new required `peek()` on the strategy
  interface; **Anthropic 529/overloaded** cooldown + **out_of_credits** per-request
  failover; Codex count_tokens/role-mapping/input-sanitization; Sonnet 5 / Opus 4.8 /
  Fable 5 model support
- **Accounts** `isPrimary` (via `strategy.peek()`) replacing lastUsed semantics;
  `consecutive_rate_limits` + `pause_reason` columns (SQLite + PG parity intact)

### Security — recurring Codex-P1 guard held

Upstream did **not** reintroduce blanket auth exemptions in this range; kept the fork's
`auth-service.ts` hardening (only `/health` + `/api/version/check` statically exempt;
GET oauth status exempt; token-mutating oauth gated to admin keys). Adopted only
upstream's safe `prefixLast8` scrypt short-circuit (runs *after* the exemption check, so
it cannot widen what is unauthenticated). Restored the graceful HTTP-drain shutdown block
(`SHUTDOWN_WATCHDOG_MS`, `isShuttingDown` guard, `serverInstance.stop()`) that upstream
commit `cc7be6ae` **accidentally deleted** as an unrelated side effect; sequenced
HTTP-drain → collector-drain.

### Conflicts (23) — rule applied

| File | Rule | Rationale |
|------|------|-----------|
| `CLAUDE.md` | keep-ours | fork-owned (caveman-compressed) config |
| `package.json`, `apps/cli/package.json` | keep-ours version | fork versions independently (`3.8.0`) |
| `apps/cli/build-multi-arch.ts` | take-upstream | drops retired tiktoken + post-processor embed |
| `apps/cli/src/main.ts` | union | fork qwen/openrouter/ollama-cloud + upstream xai modes |
| `packages/config/src/index.ts` | union | fork PG-config methods + upstream alert-config methods |
| `packages/proxy/src/proxy.ts` | take-upstream + re-inject | UsageCollector API + dual-header + headersOnly plumbing |
| `packages/proxy/src/response-handler.ts` | take-upstream | new teeStream pipeline (256KB cap native upstream); project attribution auto-merged |
| `packages/proxy/src/post-processor.worker.ts` | delete | superseded by `usage-collector.ts` |
| `packages/proxy/src/handlers/account-selector.ts` | merge | upstream `applyExclusions` + fork combo-stamp guard (Codex P2) |
| `packages/proxy/src/auto-refresh-scheduler.ts` | merge | fork guarded `sendDummyMessage` + upstream openai-compat refresh; qwen subsumed |
| `apps/server/src/server.ts` | take-upstream + replay | UsageCollector/responses routing + fork PG-bridge/DiscoveryScheduler/auth-order + restored shutdown drain |
| `packages/http-api/src/router.ts` | union | fork projects/worktree routes + upstream insights/alerts routes |
| `packages/http-api/src/handlers/analytics.ts` | take-upstream | shared `buildRequestFilters` (+projects added into it) |
| `packages/http-api/src/handlers/__tests__/health-runtime.test.ts` | take-upstream | identical fields, reordered |
| `packages/database/src/database-operations.ts` | union imports | ResolverManager + BunSqlAdapter/PG_CLIENT_QUERY_TIMEOUT_MS |
| `packages/dashboard-web/src/api.ts`, `hooks/queries.ts` | union | fork PG/projects methods + upstream alerts methods |
| `.../accounts/AccountList.tsx` | take-upstream + replay | `isPrimary` sort (was `mostRecentAccountId`) + fork toggles |
| `.../accounts/AccountListItem.tsx` | merge | keep `compact` + `isPrimary`, drop `isActive` |
| `.../components/navigation.tsx` | union | fork Projects nav + upstream Insights nav (both imports) |
| `.../components/AnalyticsTab.tsx` | take-upstream + preserve | `useAnalyticsUrlState` + fork projects filter |
| `bun.lock` | regenerate | `bun install` (adds `openai-responses-adapter` workspace) |

Follow-up commit `46bfe56f` fixed 3 analytics-url-state tests (guarded the optional
`projects` filter; updated upstream fixtures for the fork's projects dimension).

### Preserved local-only fork commits (72)

Fork history since the merge-base is retained unchanged — projects/worktree discovery
(#30), UI+backend batch (#29), Codex-P1 auth hardening (#28), the 2026-05-17 and
2026-05-19 upstream syncs (#27, #32), dashboard customizations (color chips, collapsible
sidebar, per-project grouping, 24h toggle), PostgreSQL backend, and the CLAUDE.md/Linear
docs work.

### Follow-ups

- `.github/workflows/**` kept-ours (fork CI intentionally minimal). Optional: cherry-pick
  upstream's `actions/checkout@v5` / `setup-bun@v2` bumps into the fork's active `release.yml`.
- `packages/proxy/src/inline-worker.ts` (auto-generated) is now orphaned in the tree — no
  longer built or imported after the collector migration; harmless. Its CLAUDE.md
  protected-file note is now historical.
- Pre-existing tech debt unchanged: SB23-313 (biome), SB23-314 (test teardown unhandled rejections).

## 2026-05-19 — upstream/main sync

- **Upstream**: https://github.com/tombii/better-ccflare branch `main`
- **SHA range**: `5cdabaa80a8986ce543f7ba9415d2bdceff83a55..ab677460330802078167f1ca4b5c0e84f545420b`
- **Commits integrated**: 125 across 14 workspace buckets (8 parallel analysis subagents)
- **Local-only commits preserved**: 66 (fork-specific work, none dropped)
- **Strategy**: `git merge --no-ff` onto safety branch `sync/upstream-20260519-192835`
- **Verification**: build PASS · typecheck PASS · biome check 28 errors (pre-merge main had **69** — sync net **−41**, zero new; pre-existing fork debt) · `bun test` **1582 pass / 0 fail** / 9 pre-existing teardown errors (identical to pre-merge baseline)

### Conflicts resolved (15 files)

| File | Rule | Rationale |
|------|------|-----------|
| `package.json` | keep-ours version | Fork versions independently; kept `3.8.0`, dropped upstream `3.5.12` |
| `apps/cli/package.json` | keep-ours version | Same — kept `3.8.0` |
| `.gitignore` | union | Kept fork `_archive*`; added upstream's 3 `inline-*-worker.ts` ignores |
| `CLAUDE.md` | docs, fork-wins | Kept fork's curated layout; dropped upstream d4rken-ack churn, GitNexus mega-block, duplicate PR/merge guidance (fork already covers) |
| `__tests__/api-auth.test.ts` | tests union (security-adjusted) | Kept fork Codex-P1 token-mutation test + added upstream `/api/version/check` tests; **dropped upstream "static assets exempt" test** — asserts the blanket non-/api exemption fork removed for Codex P1 (contradicts fork's authoritative test) |
| `packages/http-api/src/services/auth-service.ts` | fork-security-wins | **Rejected upstream's blanket `/api/oauth` + non-/api static exemptions** (reintroduce Codex P1 token-mutation vuln); adopted only read-only `/api/version/check` |
| `packages/http-api/src/handlers/oauth.ts` | keep-ours + upstream comment | Kept fork's `await dbOps.createOAuthSession` (async sweep); took upstream's clearer priority comment |
| `packages/database/src/migrations.ts` | never-delete-fork + take-upstream | Preserved fork project/worktree migrations + indexes; took upstream `VACUUM INTO` backup, `pruneOldBackups`, `willMutate`, `oauth_sessions.priority` |
| `apps/server/src/server.ts` | replay-fork-diff | Took upstream graceful HTTP-drain shutdown + `bootstrapAutoVacuum` + lowered mem thresholds; replayed fork PG-config bridge, DiscoveryScheduler, two-arg `sendWorkerConfigUpdate`, dashboard-before-API auth ordering |
| `packages/proxy/src/post-processor.worker.ts` | take-upstream + replay-fork | Took upstream's preflight `canAcceptPayload` serialization (no double-enqueue); preserved fork `meta.project`, headers-only null-body, body cap, `x-ccflare-project` dual header |
| `packages/dashboard-web/src/components/RequestsTab.tsx` | replay-fork-diff | Took upstream two-zone row + lazy `bodiesOmitted`; re-injected fork color chips, project/worktree chips, cache-hit %, 24h `formatTime`, project filters, grouped render |
| `packages/dashboard-web/src/api.ts` | union | Reconstructed clean union: fork project/worktree methods + upstream `getStorageInfo`/`triggerIntegrityCheck` |
| `packages/dashboard-web/src/hooks/queries.ts` | take-upstream + keep-fork | Dropped `useCompactDb` (compact removed end-to-end); kept fork Postgres-config + adminRestart hooks |
| `packages/dashboard-web/src/components/navigation.tsx` | replay-fork-diff | Kept fork collapsible-sidebar structure; ported upstream `updateError` state + reset + setter + display block |
| `packages/dashboard-web/src/components/accounts/AccountListItem.tsx` | keep-fork + take-upstream-fix | Kept fork `compact` dense-layout; adopted upstream's spurious-`key` removal |

### Post-merge gate fixes (2, caught by `bun test`, 1 remediation loop)

| File | Issue | Fix |
|------|-------|-----|
| `packages/http-api/src/handlers/__tests__/health-runtime.test.ts` | fork test exact-`toEqual` against old `getHealth()` shape; upstream split-queue rework expanded it | widened expected object to upstream's metadata/payload-queue fields |
| `__tests__/api-auth.test.ts` | unioned upstream "static assets exempt" test asserts behavior fork's Codex-P1 model rejects | removed it (documented why); fork's contradicting test is authoritative |

### Notable features brought in (by bucket)

- **database**: periodic background integrity probes (replace startup `integrity_check`); `VACUUM INTO` migration backup + bounded pruning; `auto_vacuum=INCREMENTAL` bootstrap + off-thread incremental-vacuum worker; AsyncDbWriter split metadata/payload queues + retention/byte caps; `oauth_sessions.priority` column; `mmapSize=0` honored
- **http-api**: `POST /api/storage/integrity/check` + integrity status fields on health/storage; recent-errors enrichment (`getRecentErrorGroups`, `?errorsSinceHours`); compact endpoint removed end-to-end; `/api/version/check` auth exemption; OAuth priority threading
- **proxy**: integrity-scheduler (quick 6h / full 24h, env-configurable); payload backpressure preflight; configurable worker startup timeout (60s default); logger noise reduction
- **dashboard-web**: Recent Errors panel + provider-aware suggestions; pool/quota tiles + burn-rate projection; StorageIntegrity card + background-probe polling; lazy payload hydration; AccountListItem reorg
- **apps/server**: graceful HTTP-drain shutdown (dedup guard + 30s watchdog); `bootstrapAutoVacuum`; halved memory thresholds; forced-GC removed
- **logger**: `Error`/`.cause` serialization; `LOG_LEVEL=DEBUG` env honored
- **core**: `CLAUDE_CLI_VERSION` → `2.1.143` (fork build-time injection preserved); SIGINT/SIGTERM defer-exit to server shutdown
- **providers**: `CODEX_VERSION` → `0.131.0`; openai-formats lint fixes
- **cli-commands**: `compactDatabase` writer-lock probe

### Security

- **Rejected** upstream's blanket `if (path.startsWith("/api/oauth")) return true;` static auth exemption and the non-/api fallthrough exemption in `auth-service.ts` — these reintroduce the Codex P1 vulnerability (unauthenticated callers overwriting stored account tokens when dashboard auth is configured) that fork PR #28 fixed.
- **Adopted** only the read-only `/api/version/check` exemption (public npm version data, no secrets, no mutation) — does not weaken token-mutating-endpoint gating.

### Follow-ups

- 28 pre-existing biome errors remain on fork main (e.g. `ProjectsTab.tsx` `children` prop, fork PR #30 code) — unrelated to this sync (sync reduced total 69→28); track separately.
- 9 pre-existing `bun test` teardown "Empty error object" unhandled rejections (OAuth/account test files) — present identically on pre-merge main; track separately.
- No upstream `.github/workflows/**` changes were in scope this cycle; fork CI customizations untouched.

## 2026-05-17 — upstream/main sync

- **Upstream**: https://github.com/tombii/better-ccflare branch `main`
- **SHA range**: `3c08c9944920aed06385c2a1b4b4fdfff45c64a5..5cdabaa80a8986ce543f7ba9415d2bdceff83a55`
- **Commits integrated**: 195 across 19 workspace buckets
- **Local-only commits preserved**: 56 (fork-specific work, none dropped)
- **Strategy**: `git merge --no-ff` onto safety branch `sync/upstream-20260517-040514`
- **Verification**: typecheck PASS · biome check PASS (229 pre-existing warnings, non-blocking) · `bun test` 1291 pass / 0 fail / **7 upstream teardown errors** · build PASS

### Conflicts resolved (4 git-level)

| File | Rule | Rationale |
|------|------|-----------|
| `package.json` | keep-ours version | Fork versions independently; kept `3.6.0`, dropped upstream `3.5.7` |
| `apps/cli/package.json` | keep-ours version | Same — kept `3.6.0` |
| `CLAUDE.md` | merge-docs, fork-structure-wins | Kept fork's slim progressive-disclosure layout; adopted upstream's net-new rules (refspec `refs/heads/main`, PG-migration parity, external-PR protocol, issue-staleness); dropped upstream GitNexus mega-block (fork moved it to `.claude/docs/gitnexus.md`) |
| `packages/proxy/src/post-processor.worker.ts` | replay-fork-diff | Took upstream's SSE/stream-parsing rewrite; replayed fork's `x-ccflare-project` extraction + `planProviders` anthropic removal |

### Post-merge semantic fixes (4, caught by typecheck gate, 2 remediation loops)

| File | Issue | Fix |
|------|-------|-----|
| `packages/proxy/src/worker-messages.ts` | duplicate `project` field (fork + upstream both added to `StartMessage`) | removed fork's commented duplicate, kept upstream-positioned field |
| `packages/proxy/src/response-handler.ts` | triple duplicate `project` (interface + destructure + object literal) | de-duplicated, kept request-details-grouped occurrence |
| `packages/proxy/src/handlers/proxy-operations.ts` | duplicate `project:` in two `forwardToClient` object literals | removed post-`agentUsed` duplicate at both call sites |
| `packages/database/src/inline-vacuum-worker.ts` | missing auto-generated module (upstream vacuum-worker feature) | created placeholder (gitignored, regenerated by `bun run build`) |

### Notable features brought in (by bucket)

- **proxy**: `RequestBodyContext` hot-path abstraction; cooldown/rate-limit overhaul (`extractCooldownUntil`, configurable no-reset cooldown, audit rows); pool-exhaustion 503; usage-throttling handler; stateful-decoder SSE robustness; integrity scheduler
- **providers**: Ollama + Ollama-Cloud providers; major Codex expansion (reasoning effort, count_tokens, SSE fixes); usage-fetcher dedup/rate-limit tracking; Minimax `M2` → `M2.7`
- **http-api**: `/health` 3-state rewrite + 503 + `?detail=1`; `/api/storage`, usage-throttling routes, Ollama account routes, peak-hours-pause; `extract-api-key` refactor
- **database**: combos tables; integrity + `--doctor` support; vacuum moved to worker thread; async `SQLITE_BUSY` retry; rate-limit audit columns; `saveRequestMeta` unified into `saveRequest`
- **dashboard-web**: Ollama provider UI; usage-throttling card; plugin agents; lazy payload hydration; rate-limit progress improvements (fork's chips/sidebar/grouping untouched by upstream — zero conflict)
- **core**: `TtlCache`, `throttle-utils`, `claude-opus-4-7` model, `CLAUDE_CLI_VERSION` → `2.1.138`
- **load-balancer**: `LeastUsedStrategy`, exhaustive SessionStrategy fallback, utilization tiebreaking
- **agents**: feature-gated plugin-agent discovery with path-validation hardening
- **config**: usage-throttling + health-detail config keys

### Follow-ups

1. **`.github/workflows/release.yml`** — upstream added breaking-change detection + thank-commit changelog filter. Fork keeps release workflows file-disabled (`.disabled` rename); release.yml content merged but adopt the breaking-change block + change hard-coded `tombii/better-ccflare` URL to `SijanC147/better-ccflare` only if/when the fork re-enables the dispatch workflows.
2. **7 SQLite teardown errors in `bun test`** — upstream's new `bun-sql-adapter.ts close()` runs `PRAGMA wal_checkpoint(TRUNCATE)`; during parallel test-DB teardown (`factory.ts reset`) this raises `SQLiteError: disk I/O error` *after* assertions (0 functional failures). Upstream-inherent harness-lifecycle fragility, not a merge defect. Investigate test DB lifecycle / consider skipping checkpoint on in-memory/temp DBs.
3. **Minimax behavior change** — upstream removed the forced `MiniMax-M2` model override; minimax accounts now pass the caller's model through and default to `MiniMax-M2.7`. Verify fork minimax accounts still behave as expected.
4. **`LATEST_OPUS_MODEL` → `OPUS_4_7`** — confirm `claude-opus-4-7` is available on the endpoints the fork routes to before relying on the alias in production.
5. **`BETTER_CCFLARE_DISCOVER_PLUGIN_AGENTS`** — new opt-in env flag; evaluate exposing it in the fork's Homebrew/launchd service templates.
