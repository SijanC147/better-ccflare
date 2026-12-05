/**
 * `bun test` preload: make Radix decide `useLayoutEffect` at call time, not at
 * module load. Loaded for every root `bun test` run by `bunfig.toml`.
 *
 * WHY. `@radix-ui/react-use-layout-effect` 1.1.5 is, in full:
 *
 *     var useLayoutEffect2 = globalThis?.document ? React.useLayoutEffect : () => {};
 *
 * so it picks a no-op once, when first evaluated, and Bun caches that module
 * for the whole process. Dashboard tests that render with
 * `renderToStaticMarkup` load Radix with no DOM; tests that mount through
 * `src/test/dom.ts` register happy-dom first. Whichever file Bun runs first
 * decides for every later file. When an SSR file runs first, Radix's Portal and
 * Presence never set their mounted state, so a mounted Dialog or AlertDialog
 * renders nothing into `document.body`.
 *
 * Measured 2026-12-05 on the v3.51.0-rc.1 release run (Linux, plain
 * `bun test`): 10 failures in `OpenAIGatewaysCard.test.tsx` and
 * `ClaudeCodeEndpointsCard.test.tsx` ("expected #oag-name to be present"),
 * while the same commit passed CI on the PR head and on main. Running the 53
 * dashboard files in the release's file order reproduces exactly those 10 on
 * darwin, and any one of 15 SSR-first files placed before
 * `OpenAIGatewaysCard.test.tsx` is enough on its own. This shim takes the
 * order out of it: 0 failures in that same ordered run.
 *
 * The choice is still made from `globalThis.document`, as Radix does, only per
 * call. happy-dom is registered once per process and never removed
 * (`src/test/dom.ts`), so every component sees the same answer on every render
 * of its life and the hook call order stays stable.
 *
 * Not covered: other packages that make the same load-time choice, such as
 * `@floating-ui/react-dom` (`typeof document !== 'undefined' ? useLayoutEffect
 * : noop`), used by Radix Popper for Popover, Select and Tooltip. No mounted
 * test uses those today; one that does can hit the same order dependence.
 */
import { mock } from "bun:test";
import * as React from "react";

const skipOnServer = (
	_effect: React.EffectCallback,
	_deps?: React.DependencyList,
): void => {};

function useLayoutEffect(
	effect: React.EffectCallback,
	deps?: React.DependencyList,
): void {
	const run = globalThis.document ? React.useLayoutEffect : skipOnServer;
	run(effect, deps);
}

mock.module("@radix-ui/react-use-layout-effect", () => ({ useLayoutEffect }));
