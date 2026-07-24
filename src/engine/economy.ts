// src/engine/economy.ts
//
// Bridges poe.ninja economy snapshots to the evaluator: turns each priced line
// into an (Item, Context) pair that `evaluate()` can answer honestly.
//
// The snapshot itself is produced OFFLINE by `npm run economy` (src/cli/economy.ts)
// because poe.ninja sends no CORS headers -- a browser page can never fetch it
// directly, from file:// or anywhere else. The CLI normalizes the API's several
// response shapes into ONE flat `EconomySnapshot`, and the browser loads it as a
// committed classic-script data file (tools/economy.<game>.js). This module is
// the shared consumer: the same code runs in vitest and in the browser bundle.
//
// Mapping philosophy -- same rule as the rest of the engine: NEVER guess.
// A poe.ninja line gives us a handful of hard facts (base name, corrupted,
// links, gem level, map tier, item level). Everything it does NOT give us stays
// at the caller's base Context, and class membership falls back through:
//
//   1. `classHint` -- a curated, per-ninja-bucket game class (e.g. everything in
//      the Currency exchange IS "Stackable Currency"). External knowledge,
//      immune to the co-occurrence fallacy deriveItemSet guards against.
//   2. Filter-derived evidence -- deriveItemSet()'s candidate resolution over
//      the loaded filter's own `BaseType ==` + `Class ==` blocks.
//   3. null -- the evaluator then answers 'unknown' where class actually
//      matters, instead of a confident wrong Show/Hide.
import type { Block, Context, Item } from './types';
import { hasExplicitModKey } from './evaluator';
import type { Game } from './game';
import { deriveItemSet } from './itemset';

/** One priced line, normalized by the CLI from any poe.ninja endpoint shape. */
export interface EconomyLine {
  /** Display name: unique name, currency name, or base name. */
  name: string;
  /** What the filter's BaseType condition tests. Equals `name` for currency-likes. */
  baseType: string;
  /** Source bucket on poe.ninja, e.g. "UniqueWeapon", "Currency", "BaseType". */
  ninjaType: string;
  /** Price in `snapshot.primary` units. */
  value: number;
  /** Curated game Class string for this line, when certain. */
  classHint?: string;
  listingCount?: number;
  /** 7-day change, percent. */
  change?: number;
  detailsId?: string;
  links?: number;
  gemLevel?: number;
  gemQuality?: number;
  mapTier?: number;
  levelRequired?: number;
  corrupted?: boolean;
  /** poe.ninja variant tag ("Crusader", "5c", "Atlas"). Influence variants
   * ("Crusader", "Shaper/Elder") are pinned onto ctx.influence by lineContext;
   * every other variant shape is display-only. */
  variant?: string;
  /** How many poe.ninja lines with IDENTICAL filter-relevant facts were
   * collapsed into this one (the CLI keeps the most valuable representative).
   * Absent means the line stood alone. */
  variants?: number;
  /** Absolute web.poecdn.com item-art URL, verbatim from poe.ninja (exchange
   * lines carry a relative path the CLI absolutizes). Display-only. */
  icon?: string;
  /** Explicit mod texts from poe.ninja (uniques only), with the PoE2
   * `[Tag|Display]` markup already stripped by the CLI. Display-only. */
  explicitMods?: string[];
  /** True when the line came from poe.ninja's exchange endpoints -- the
   * in-game Currency Exchange market. Drives "no trade-site link" display. */
  exchange?: boolean;
}

export interface EconomySnapshot {
  game: Game;
  league: string;
  /** ISO timestamp stamped by the CLI at fetch time. */
  fetchedAt: string;
  /** Pricing unit of `line.value`, e.g. "chaos" (poe1) or "divine" (poe2). */
  primary: string;
  /** Conversion table verbatim from poe.ninja: rates[k] = amount of currency k
   * equivalent to 1 `primary` (poe1: { divine: 0.0016 }; poe2: { exalted: 448 }). */
  rates: Record<string, number>;
  lines: EconomyLine[];
}

/** One evaluable entry: the line plus the (Item, Context) pair to feed evaluate(). */
export interface EconomyEntry {
  line: EconomyLine;
  item: Item;
  ctx: Context;
}

// ---------------------------------------------------------------------------
// Snapshot validation -- the data file is EXTERNAL input (a generated artifact
// a human may re-run, truncate, or hand a stale copy of). The page and the
// tests both refuse quietly-wrong shapes instead of exploding mid-evaluation.
// ---------------------------------------------------------------------------

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);

const isOptional = (v: unknown, t: 'string' | 'number' | 'boolean'): boolean =>
  v === undefined || typeof v === t;

function isEconomyLine(x: unknown): x is EconomyLine {
  if (!isRecord(x)) return false;
  return (
    typeof x.name === 'string' &&
    typeof x.baseType === 'string' &&
    typeof x.ninjaType === 'string' &&
    typeof x.value === 'number' &&
    Number.isFinite(x.value) &&
    isOptional(x.classHint, 'string') &&
    isOptional(x.listingCount, 'number') &&
    isOptional(x.change, 'number') &&
    isOptional(x.detailsId, 'string') &&
    isOptional(x.links, 'number') &&
    isOptional(x.gemLevel, 'number') &&
    isOptional(x.gemQuality, 'number') &&
    isOptional(x.mapTier, 'number') &&
    isOptional(x.levelRequired, 'number') &&
    isOptional(x.corrupted, 'boolean') &&
    isOptional(x.variant, 'string') &&
    isOptional(x.variants, 'number') &&
    isOptional(x.icon, 'string') &&
    (x.explicitMods === undefined ||
      (Array.isArray(x.explicitMods) && x.explicitMods.every((m) => typeof m === 'string'))) &&
    isOptional(x.exchange, 'boolean')
  );
}

export function isEconomySnapshot(x: unknown): x is EconomySnapshot {
  if (!isRecord(x)) return false;
  if (x.game !== 'poe1' && x.game !== 'poe2') return false;
  if (typeof x.league !== 'string' || x.league.length === 0) return false;
  if (typeof x.fetchedAt !== 'string') return false;
  if (typeof x.primary !== 'string' || x.primary.length === 0) return false;
  if (!isRecord(x.rates)) return false;
  if (!Object.values(x.rates).every((v) => typeof v === 'number' && Number.isFinite(v))) return false;
  if (!Array.isArray(x.lines)) return false;
  return x.lines.every(isEconomyLine);
}

// ---------------------------------------------------------------------------
// Snapshot extraction -- one parser for BOTH shapes a snapshot travels in:
// the committed classic-script data file (tools/economy.<game>.js, marked with
// ECONOMY_DATA_MARKER by the CLI's renderDataFile) and the bare JSON payload.
// Shared engine code because the CLI reads its own files back AND the economy
// page accepts either shape as an uploaded file.
// ---------------------------------------------------------------------------

/** Pins where the JSON payload starts inside a rendered data file. */
export const ECONOMY_DATA_MARKER = '/*__FC_ECONOMY_JSON__*/';

/**
 * Reads a snapshot out of either a rendered data file or raw JSON text.
 * Returns null -- never throws -- on anything that is not a valid snapshot;
 * the caller decides how to report "not a snapshot".
 */
export function extractEconomySnapshot(text: string): EconomySnapshot | null {
  const at = text.indexOf(ECONOMY_DATA_MARKER);
  let jsonText = text;
  if (at !== -1) {
    // Data file: the payload runs from the marker to the IIFE's `})();` tail,
    // with the statement's own `;` trimmed off.
    const start = at + ECONOMY_DATA_MARKER.length;
    const end = text.lastIndexOf('})();');
    if (end <= start) return null;
    jsonText = text.slice(start, end).trimEnd();
    if (jsonText.endsWith(';')) jsonText = jsonText.slice(0, -1);
  }
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return isEconomySnapshot(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Context construction
// ---------------------------------------------------------------------------

/** ninjaType buckets whose lines are Unique-rarity drops. */
const isUniqueBucket = (ninjaType: string): boolean => ninjaType.startsWith('Unique');

/** The six PoE1 influences -- the only variant parts that mean "influenced". */
const INFLUENCE_NAMES = new Set(['Shaper', 'Elder', 'Crusader', 'Hunter', 'Redeemer', 'Warlord']);

/**
 * The per-line Context: the caller's base Context (their "world knobs" --
 * areaLevel etc.), overridden ONLY by facts this specific line actually
 * asserts. A field the line does not carry keeps the caller's value; the
 * mapping never invents item state.
 */
function lineContext(line: EconomyLine, base: Context): Context {
  const ctx: Context = { ...base };

  // Rarity is the one field every bucket implies. Uniques are Unique; every
  // non-equipment economy line (currency, cards, fragments, gems, crafting
  // bases) drops at Normal rarity as far as filter Rarity conditions go.
  ctx.rarity = isUniqueBucket(line.ninjaType) ? 'Unique' : 'Normal';

  if (line.corrupted !== undefined) ctx.corrupted = line.corrupted;
  if (line.gemLevel !== undefined) ctx.gemLevel = line.gemLevel;
  if (line.gemQuality !== undefined) ctx.quality = line.gemQuality;
  if (line.links !== undefined && line.links > 0) {
    // A 6-linked listing pins BOTH facts a filter can test: LinkedSockets and
    // (at least that many) Sockets. Lines without a links field stay at the
    // caller's base -- "the unlinked listing", not "unknown".
    ctx.linkedSockets = line.links;
    ctx.sockets = Math.max(ctx.sockets, line.links);
  }
  if (line.mapTier !== undefined && line.mapTier > 0) {
    ctx.mapTier = line.mapTier;
  }
  if (line.ninjaType === 'BlightedMap') ctx.blightedMap = true;
  if (line.ninjaType === 'BlightRavagedMap') ctx.uberBlightedMap = true;
  // Deliberately NOT pinning any gem-mechanic flag for the ImbuedGem bucket.
  // Despite its poe.ninja name it is NOT the filter's `Imbued` item flag (that
  // is an artefact/Voidstone concept); the bucket is a MIX of transfigured gems
  // ("Spark of Unpredictability") and ordinary corrupted/high-quality gems
  // ("Arc"). We cannot tell those apart per line -- " of " is not reliable
  // ("Herald of Ash" is an ordinary gem) -- so pinning either `imbued` or
  // `transfiguredGem` would be a confident wrong answer. Left at defaults, these
  // evaluate honestly by Class + name + gemLevel/quality/corrupted, the facts we
  // actually have. (Pinning ctx.imbued=true here made all 490 match the filter's
  // ungated `Imbued True` artefact rule with the wrong style -- the exact
  // confident-wrong failure the engine forbids.)
  // On BaseType lines poe.ninja's levelRequired IS the item-level bucket the
  // base is traded at (detailsId spells it out: "two-toned-boots-83-crusader").
  // On other buckets levelRequired is a requirement, not the item's level.
  if (line.ninjaType === 'BaseType' || line.ninjaType === 'ClusterJewel') {
    if (line.levelRequired !== undefined && line.levelRequired > 0) {
      ctx.itemLevel = line.levelRequired;
    }
  }
  // PoE1 Replica uniques are literally named "Replica <base unique>".
  if (line.name.startsWith('Replica ') && isUniqueBucket(line.ninjaType)) {
    ctx.replica = true;
  }
  // An influence variant ("Crusader", "Shaper/Elder") IS the line's influence
  // state -- pin it, in the same slash-joined shape ctx.influence speaks. Any
  // variant with a non-influence part ("5c", "Foil Svalinn") is a different
  // kind of tag and is left alone.
  if (line.variant) {
    const parts = line.variant.split('/');
    if (parts.every((p) => INFLUENCE_NAMES.has(p))) ctx.influence = line.variant;
  }
  return ctx;
}

// ---------------------------------------------------------------------------
// Entry construction
// ---------------------------------------------------------------------------

/**
 * Builds one evaluable entry per snapshot line.
 *
 * `blockLists` is the loaded filter's parsed blocks (same shape compare()
 * takes) -- used ONLY to harvest class evidence via deriveItemSet(); nothing
 * here mutates or re-parses the filter.
 */
export function buildEconomyEntries(
  snapshot: EconomySnapshot,
  blockLists: Block[][],
  baseCtx: Context,
): EconomyEntry[] {
  // Filter-derived class evidence, name -> candidates (null = no sound claim).
  const evidence = new Map<string, string[] | null>();
  for (const derived of deriveItemSet(blockLists).items) {
    if (!derived.isPattern) evidence.set(derived.name, derived.classCandidates);
  }

  // A NORMAL-rarity item has NO explicit mods -- that is a game rule, not a
  // heuristic. So for every entry mapped to rarity Normal (currency, cards,
  // gems, crafting bases...) every HasExplicitMod condition in the filter is
  // decidably FALSE, and we pin it through the same per-fact mechanism
  // compare.ts uses (item.hasExplicitModFacts). Without this, one ungated
  // `HasExplicitMod` Show block poisons every plain line to 'uncertain'.
  // Magic/Rare/Unique entries CAN carry mods; what they answer is governed by
  // the caller's explicitMods knob (default 'None' decides HasExplicitMod
  // false -- the plain-drop preset; 'Unknown' surfaces uncertain instead).
  // The economy page passes DEFAULT_CONTEXT and has no knob UI, so its
  // moddable-rarity lines DECIDE under the preset; this Normal-rarity pin is
  // the stronger, mode-independent GAME RULE and holds either way.
  const hemFalse: Record<string, boolean> = {};
  for (const blocks of blockLists) {
    for (const b of blocks) {
      if (!b.enabled) continue;
      for (const c of b.conditions) {
        if (c.keyword === 'HasExplicitMod') hemFalse[hasExplicitModKey(c)] = false;
      }
    }
  }
  const hasHemConditions = Object.keys(hemFalse).length > 0;

  return snapshot.lines.map((line) => {
    const fromEvidence = evidence.get(line.baseType);
    const classCandidates: string[] | null = line.classHint
      ? [line.classHint]
      : fromEvidence
        ? fromEvidence.slice()
        : null;
    const ctx = lineContext(line, baseCtx);
    const item: Item = {
      name: line.baseType,
      classCandidates,
      isPattern: false,
    };
    if (hasHemConditions && ctx.rarity === 'Normal') {
      item.hasExplicitModFacts = hemFalse; // shared frozen-by-convention map; evaluator only reads
    }
    return { line, item, ctx };
  });
}

/**
 * Converts a value in `snapshot.primary` units into another currency named in
 * `snapshot.rates`. Returns null rather than guessing when the rate is absent
 * or zero -- display code decides what to do with "no conversion available".
 */
export function convertValue(snapshot: EconomySnapshot, value: number, to: string): number | null {
  if (to === snapshot.primary) return value;
  const rate = snapshot.rates[to];
  if (rate === undefined || rate === 0 || !Number.isFinite(rate)) return null;
  return value * rate;
}
