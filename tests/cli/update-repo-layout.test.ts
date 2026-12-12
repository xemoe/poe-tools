// tests/cli/update-repo-layout.test.ts
//
// GAME_CONFIGS against the REAL repo layout. update.test.ts deliberately never
// touches disk -- it tests the three-way derivation with synthetic filters -- so it
// cannot see the one failure this file exists for: a patch folder renamed out from
// under the config. b8c5e07 renamed poe1/3.25 -> poe1/3.29 and moved the goldens
// (tests/engine/helpers.ts) with it, but not GAME_CONFIGS.poe1, so
// `npm run update -- <export> --game poe1` died with "the current filter is missing"
// while every test passed.
//
// Paths and the CLI's own wiring are asserted here, not customizations, so a
// FilterBlade re-download does not break these -- with ONE deliberate exception: the
// end-to-end case also needs every CustomAlertSound to resolve (a self-compare can put
// nothing at risk, so exit 1 there means a missing mp3). That is the self-contained
// bundle rule in CLAUDE.md -- fix it by adding the file, never by deleting the
// reference. READ-ONLY: filters are only read.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { GAME_CONFIGS, loadStockBases, main } from '../../src/cli/update';
import type { GameConfig } from '../../src/cli/update';
import { POE1_FILTER_PATH, REAL_FILTER_PATH, ROOT } from '../engine/helpers';

/** The filter each game's goldens read. GAME_CONFIGS must name the same file. */
const GOLDEN_FILTER: Record<GameConfig['game'], string> = {
  poe2: REAL_FILTER_PATH,
  poe1: POE1_FILTER_PATH,
};

/** Every NeverSink release ships seven strictness tiers. */
const STOCK_TIERS = 7;

describe.each(Object.values(GAME_CONFIGS))('GAME_CONFIGS.$game against the repo on disk', (cfg) => {
  it('every configured path exists', () => {
    for (const rel of [cfg.currentRel, cfg.stockDirRel, cfg.soundDirRel, cfg.gameRootRel]) {
      expect(existsSync(join(ROOT, rel)), rel).toBe(true);
    }
  });

  it('names the same current filter the goldens read -- they move together', () => {
    expect(join(ROOT, cfg.currentRel)).toBe(GOLDEN_FILTER[cfg.game]);
  });

  it('loads all seven stock tiers from its primary folder, ahead of any other release', () => {
    const bases = loadStockBases(ROOT, cfg);
    expect(bases.filter((b) => b.dir === cfg.stockDirRel)).toHaveLength(STOCK_TIERS);
    expect(bases[0]?.dir).toBe(cfg.stockDirRel);
  });

  it('npm run update runs end to end: the current filter against itself exits clean', () => {
    const r = main({ root: ROOT, argv: [join(ROOT, cfg.currentRel), '--game', cfg.game] });
    expect(r.output).not.toMatch(/^(error|warning):/m);
    expect(r.exitCode).toBe(0);
  });
});
