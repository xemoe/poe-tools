// src/engine/game.ts
//
// Which game a .filter targets. Shared by the update CLI (per-game repo paths)
// and the browser tool (per-slot badge + cross-game warning), so both agree on
// one implementation.
export type Game = 'poe1' | 'poe2';

// NeverSink/FilterBlade exports carry a header banner naming the game:
//   PoE1: "NeverSink's Indepth Loot Filter - for Path of Exile"
//   PoE2: "NeverSink's Indepth Loot Filter 2 - for Path of Exile 2"
// "for Path of Exile" is a SUBSTRING of "for Path of Exile 2" -- the PoE2 test
// MUST run first or every PoE2 filter detects as PoE1.
//
// Only the head of the file is searched: the phrase also appears in prose deep
// inside install notes, and a hand-rolled filter with no banner at all should
// answer null ("unknown"), never a guess.
const HEAD_LINES = 40;

export function detectGame(text: string): Game | null {
  const head = text.split(/\r?\n/, HEAD_LINES).join('\n');
  if (/for Path of Exile 2\b/.test(head)) return 'poe2';
  if (/for Path of Exile\b/.test(head)) return 'poe1';
  return null;
}
