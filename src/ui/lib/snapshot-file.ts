// src/ui/lib/snapshot-file.ts -- what "an uploaded price snapshot" is to the
// economy page, and how a dropped File becomes one. The page normally reads
// the committed tools/economy.<game>.js script tags; this is the second way
// in, for visitors of the hosted page who cannot regenerate those files but
// CAN bring their own snapshot. Pure data in, pure data out; nothing here
// ever writes anywhere or touches the network.
import type { EconomySnapshot } from "../../engine/economy"
import { engine } from "../fc"

export interface LoadedSnapshot {
  name: string
  /** The validated snapshot, or null when the file was not one. */
  snapshot: EconomySnapshot | null
  /** Human-readable reason when snapshot is null. */
  error: string | null
}

/** Turns snapshot-file text into a LoadedSnapshot. Split from the File read so
 * tests can feed text directly. Accepts BOTH shapes `npm run economy` users
 * have on hand: the tools/economy.<game>.js data file and its bare JSON. */
export function readSnapshotText(name: string, text: string): LoadedSnapshot {
  const snapshot = engine().extractEconomySnapshot(text)
  if (!snapshot) {
    return {
      name,
      snapshot: null,
      error:
        "Not a price snapshot. Expected an economy data file written by `npm run economy` " +
        "(tools/economy.poe1.js / economy.poe2.js) or its raw JSON payload.",
    }
  }
  return { name, snapshot, error: null }
}

export async function loadSnapshotFile(file: File): Promise<LoadedSnapshot> {
  try {
    return readSnapshotText(file.name, await file.text())
  } catch (err: unknown) {
    return {
      name: file.name,
      snapshot: null,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
