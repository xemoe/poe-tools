import { describe, expect, it } from 'vitest';

import { detectGame } from '../../src/engine/index';
import { realFilterText } from './helpers';

describe('detectGame', () => {
  // THE substring collision: "for Path of Exile" is a prefix of "for Path of
  // Exile 2". Test PoE2 first in the implementation, and pin it here -- with the
  // order flipped, every PoE2 filter on earth detects as PoE1.
  it('a PoE2 header is PoE2, never PoE1 (substring collision)', () => {
    expect(detectGame("# NeverSink's Indepth Loot Filter 2 - for Path of Exile 2\nShow\n")).toBe('poe2');
  });

  it('a PoE1 header is PoE1', () => {
    expect(detectGame("# NeverSink's Indepth Loot Filter - for Path of Exile\nShow\n")).toBe('poe1');
  });

  it('a filter with no game banner answers null -- never a guess', () => {
    expect(detectGame('Show\n\tBaseType == "Gold"\n')).toBe(null);
  });

  it('the phrase buried deep in a file body does not count -- only the header region', () => {
    const deep = Array(200).fill('# filler').join('\n') + '\n# made for Path of Exile players\n';
    expect(detectGame(deep)).toBe(null);
  });

  it('golden: the real PoE2 filter detects as poe2', () => {
    expect(detectGame(realFilterText())).toBe('poe2');
  });
});
