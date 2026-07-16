// src/engine/index.ts
//
// Assembles the global `FC` surface the two HTML pages load. esbuild bundles this
// file to tools/engine.bundle.js as a CLASSIC-SCRIPT IIFE -- not an ES module --
// because `type="module"` fails on `file://`, and tools/filter-compare.html must
// keep opening by double-click with nothing installed. That property is the whole
// reason the bundle is a committed artifact.
import { compare } from './compare';
import {
  baseTypeKey, DEFAULT_CONTEXT, evaluate, hasExplicitModKey, matchCondition, UNDECIDABLE,
} from './evaluator';
import { detectGame } from './game';
import { deriveItemSet } from './itemset';
import { parseFilter } from './parser';
import { ruleDiff } from './rulediff';

export const FC = {
  parseFilter,
  deriveItemSet,
  evaluate,
  compare,
  ruleDiff,
  matchCondition,
  hasExplicitModKey,
  baseTypeKey,
  DEFAULT_CONTEXT,
  UNDECIDABLE,
  detectGame,
};

export type EngineApi = typeof FC;

// The parser's keyword whitelists stay PRIVATE (a test pins their absence).
const globalScope = globalThis as unknown as { FC?: EngineApi };
globalScope.FC = FC;

export {
  baseTypeKey, compare, DEFAULT_CONTEXT, deriveItemSet, detectGame, evaluate, hasExplicitModKey,
  matchCondition, parseFilter, ruleDiff, UNDECIDABLE,
};
export type { Game } from './game';
export type * from './types';
