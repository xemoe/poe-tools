// tests/ui/snapshot-file.test.ts
//
// The economy page's SECOND file target: a user-provided price snapshot
// (hosted copies cannot run `npm run economy`; the file comes to the page).
// readSnapshotText goes through engine(), the FC global the real pages get
// from engine.bundle.js -- importing the engine index gives the test the same
// surface. Vitest isolates test files, so the global does not leak.
import { describe, expect, it } from 'vitest';

import '../../src/engine/index';
import { renderDataFile } from '../../src/cli/economy';
import type { EconomySnapshot } from '../../src/engine/economy';
import { loadSnapshotFile, readSnapshotText } from '../../src/ui/lib/snapshot-file';

const snap: EconomySnapshot = {
  game: 'poe2',
  league: 'TestLeague',
  fetchedAt: '2026-07-17T00:00:00.000Z',
  primary: 'divine',
  rates: { exalted: 426.4, chaos: 7.15 },
  lines: [{ name: 'Divine Orb', baseType: 'Divine Orb', ninjaType: 'Currency', value: 1 }],
};

describe('readSnapshotText', () => {
  it('accepts a data file exactly as `npm run economy` renders it', () => {
    const loaded = readSnapshotText('economy.poe2.js', renderDataFile(snap));
    expect(loaded.error).toBeNull();
    expect(loaded.snapshot).toEqual(snap);
  });

  it('accepts the bare JSON payload', () => {
    const loaded = readSnapshotText('snapshot.json', JSON.stringify(snap));
    expect(loaded.snapshot).toEqual(snap);
  });

  it('rejects non-snapshots with a reason, keeping the file name for the card note', () => {
    const loaded = readSnapshotText('somefilter.filter', 'Show\n\tBaseType == "Gold"\n');
    expect(loaded.snapshot).toBeNull();
    expect(loaded.name).toBe('somefilter.filter');
    expect(loaded.error).toMatch(/Not a price snapshot/);
  });
});

describe('loadSnapshotFile', () => {
  it('reads a File through the same path', async () => {
    const file = new File([renderDataFile(snap)], 'economy.poe2.js', { type: 'text/javascript' });
    const loaded = await loadSnapshotFile(file);
    expect(loaded.name).toBe('economy.poe2.js');
    expect(loaded.error).toBeNull();
    expect(loaded.snapshot).toEqual(snap);
  });
});
