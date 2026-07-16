// src/ui/fc.ts -- the ONE place the UI touches the engine.
//
// The page loads tools/engine.bundle.js (a classic script that sets globalThis.FC)
// BEFORE tools/app.bundle.js, so the engine is a runtime global here -- the UI
// bundle must NOT bundle its own copy, or tools/tests.html would no longer be
// testing the engine artifact filter-compare.html actually runs. The import below
// is type-only on purpose: esbuild erases it.
import type { EngineApi } from "../engine/index"

export type { EngineApi }

/** Null when engine.bundle.js did not load (stale checkout, script tag removed). */
export function getEngine(): EngineApi | null {
  const scope = globalThis as { FC?: EngineApi }
  return scope.FC ?? null
}

/** The engine, asserted present. Call only after main.tsx's load-time guard ran. */
export function engine(): EngineApi {
  const fc = getEngine()
  if (!fc) {
    throw new Error(
      "engine.bundle.js did not expose a global FC -- stale or missing bundle? Run `npm run build`.",
    )
  }
  return fc
}
