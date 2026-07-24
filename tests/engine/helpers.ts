// Shared fixtures for the ported suite.
//
// THE ONE THING THE PORT MAKES STRICTLY BETTER: the golden tests used to require a
// human to drag 0.5/POE2_0_0_5.filter onto a browser page, because fetch() of a local
// file is CORS-blocked on file://. Under vitest they read it straight from disk, so
// they run on every `npm test` instead of only when someone remembers.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_CONTEXT } from '../../src/engine/index';
import type { Context, Item } from '../../src/engine/types';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const REAL_FILTER_PATH = join(ROOT, 'poe2', '0.5', 'POE2_0_0_5.filter');

/** READ-ONLY. The user's live game config -- never written, only parsed. */
export function realFilterText(): string {
  return readFileSync(REAL_FILTER_PATH, 'utf8');
}

export const POE1_FILTER_PATH = join(ROOT, 'poe1', '3.29', 'POE1_3_29.filter');

/** READ-ONLY. The PoE1 side's current filter (stock 5-UBER-STRICT until FilterBlade'd). */
export function poe1FilterText(): string {
  return readFileSync(POE1_FILTER_PATH, 'utf8');
}

/** Full Context shape + endgame-preset defaults. One shared source of truth. */
export const EVAL_CTX: Context = DEFAULT_CONTEXT;

/** An item, with `classCandidates` spelled out every time -- it is never optional. */
export function item(
  name: string,
  classCandidates: string[] | null = null,
  isPattern = false,
): Item {
  return { name, classCandidates, isPattern };
}
