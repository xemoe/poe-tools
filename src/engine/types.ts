// src/engine/types.ts
//
// The shapes the whole engine agrees on. Every bug this project ever shipped was
// a SHAPE bug (the UI reading `item.class` after it became `classCandidates`;
// `args` vs `values`; `coverage.withClass` renamed under a caller), so these
// types are not decoration -- they are the thing the port exists to buy.

// ---------------------------------------------------------------------------
// THE TRI-STATE. The single most valuable type in the codebase.
//
// A condition is TRUE, FALSE, or genuinely UNKNOWN, and 'unknown' is a real
// third answer -- not a `null` to be coerced, not a `boolean` with a side
// channel. The engine's two worst bugs ("unknown is contagious" and "both
// uncertain means they agree") were both failures to handle this third case.
// Modelling it as a real union means the compiler will not let a caller forget
// it exists.
// ---------------------------------------------------------------------------
export type Tri = true | false | 'unknown';

/** What a filter does with an item. 'uncertain' means the possible worlds genuinely disagree. */
export type Visibility = 'show' | 'hide' | 'uncertain';

/** The comparison operator a directive may carry. `null` is the bare form (`BaseType "Omen "`). */
export type Op = '==' | '>=' | '<=' | '=' | '>' | '<' | null;

// A parsed body line. `keyword` is null ONLY for a line that is not even
// directive-shaped yet sits inside a block body (parser.js's `unparsed` path),
// which is recorded on the block as an unrecognized node.
//
// `unevaluatable` is OPTIONAL and only ever set to `true` -- never written as
// `false`. That mirrors the legacy engine's own object shape exactly, and the
// differential gate compares shapes.
export interface Directive {
  keyword: string | null;
  op: Op;
  values: string[];
  line: number;
  raw: string;
  unevaluatable?: boolean;
}

export type Condition = Directive;
export type Action = Directive;

/** FilterBlade's identity tag: `$type->x $tier->y !style`. */
export interface Tag {
  type: string | null;
  tier: string | null;
  style: string | null;
}

export interface Block {
  kind: 'Show' | 'Hide';
  enabled: boolean;
  tag: Tag | null;
  conditions: Condition[];
  actions: Action[];
  /** Body lines the parser could not read. Kept ON the block -- never dropped. */
  unrecognized: Directive[];
  /** True iff `unrecognized` is non-empty on an ENABLED block: an UNKNOWN branch point. */
  unevaluatable: boolean;
  line: number;
  raw: string;
}

export interface SourceLine {
  line: number;
  text: string;
}

export interface ParseResult {
  blocks: Block[];
  unparsed: SourceLine[];
  ambiguousDisabled: SourceLine[];
}

// ---------------------------------------------------------------------------
// ITEM
//
// `classCandidates` is `string[] | null` -- NEVER optional, NEVER undefined.
// `null` is the honest, load-bearing case ("the filters' own evidence about this
// item's class CONFLICTS, so we decline to assert one"), and making it
// unforgettable is the whole point: the union rule that preceded it confidently
// asserted a class the item may not have.
// ---------------------------------------------------------------------------
export interface Item {
  name: string;
  classCandidates: string[] | null;
  isPattern: boolean;
  /** Per-world pinned facts, keyed by `hasExplicitModKey`. Absent for an ordinary caller. */
  hasExplicitModFacts?: Record<string, boolean>;
  /** Per-world pinned facts, keyed by `baseTypeKey`. Absent for an ordinary caller. */
  baseTypeFacts?: Record<string, boolean>;
}

export type Rarity = 'Normal' | 'Magic' | 'Rare' | 'Unique';

/**
 * Everything a filter can ask about an item that is not derivable from its base
 * name. One shape for BOTH games: a PoE1 knob simply never fires against a PoE2
 * filter (the keyword does not occur) and vice versa, so the merged shape costs
 * nothing and spares every consumer a per-game union type.
 */
export interface Context {
  areaLevel: number;
  itemLevel: number;
  rarity: string;
  quality: number;
  sockets: number;
  stackSize: number;
  corrupted: boolean;
  twiceCorrupted: boolean;
  mirrored: boolean;
  identified: boolean;
  enchanted: boolean;
  waystoneTier: number;
  alwaysShow: boolean;
  unidentifiedItemTier: number;
  gemLevel: number;
  dropLevel: number;
  width: number;
  height: number;
  isVaalUnique: boolean;
  hasVaalUniqueMod: boolean;
  baseArmour: number;
  baseEvasion: number;
  baseEnergyShield: number;
  /**
   * What HasExplicitMod may assume about the drop's mods. 'None' (the plain-drop
   * preset: it carries none of the filter-named crafting mods) decides every
   * HasExplicitMod condition false; 'Unknown' leaves them undecided, so the
   * comparator enumerates them as per-world facts. NeverSink's crafting-mod
   * blocks (`Rarity Rare` + HasExplicitMod, NO Class gate) are reachable for
   * every item -- left 'Unknown' they multiply every item's worlds by 2^facts
   * and scatter its verdicts, which is how a tier-vs-tier compare once reported
   * 2660 of 2661 items 'uncertain' and zero decided differences.
   */
  explicitMods: string;
  // --- PoE1 ---
  /** 0 means "not a map" -- the same convention as waystoneTier. */
  mapTier: number;
  linkedSockets: number;
  /** Count of corrupted implicits. Implication enforced in the engine: uncorrupted => 0. */
  corruptedMods: number;
  enchantmentPassiveNum: number;
  memoryStrands: number;
  /** Implicit TIER (>= 1 in real filters), not a boolean. 0 means "has none". */
  hasSearingExarchImplicit: number;
  hasEaterOfWorldsImplicit: number;
  baseDefencePercentile: number;
  baseWard: number;
  /**
   * The drop's influence state: 'None', one name ('Shaper'), or a slash-joined
   * set ('Shaper/Elder') -- the shape poe.ninja variant tags already use. Same
   * epistemic class as corrupted/fracturedItem: a preset about the drop, so a
   * knob, not an undecidable.
   */
  influence: string;
  fracturedItem: boolean;
  synthesisedItem: boolean;
  replica: boolean;
  foulborn: boolean;
  vestigial: boolean;
  zanaMemory: boolean;
  hasImplicitMod: boolean;
  hasCruciblePassiveTree: boolean;
  transfiguredGem: boolean;
  imbued: boolean;
  scourged: boolean;
  alternateQuality: boolean;
  shaperItem: boolean;
  elderItem: boolean;
  blightedMap: boolean;
  uberBlightedMap: boolean;
  elderMap: boolean;
  shapedMap: boolean;
  /** Membership test like Rarity's bare form: Superior / Anomalous / Divergent / Phantasmal. */
  gemQualityType: string;
}

/** RGBA, always canonicalised: `SetTextColor 255 0 0` and `... 255 0 0 255` are ONE colour. */
export type Color = number[];

export interface MinimapIcon {
  size: number;
  color: string;
  shape: string;
}

export interface Beam {
  color: string;
  temp: boolean;
}

export interface CustomSound {
  file: string;
  volume: number;
  /** `CustomAlertSoundOptional` degrades to silence when the file is missing. A different directive. */
  optional: boolean;
}

export interface BuiltinSound {
  id: string;
  volume: number;
  /** Positional audio follows the drop's location in the world. A different sound. */
  positional: boolean;
}

export interface Style {
  textColor: Color | null;
  borderColor: Color | null;
  bgColor: Color | null;
  fontSize: number;
  minimapIcon: MinimapIcon | null;
  beam: Beam | null;
  sound: CustomSound | null;
  builtinSound: BuiltinSound | null;
  /** AUDIBLE, and it survives hiding: the player hears (or does not hear) a hidden item land. */
  disableDropSound: boolean;
}

export interface Outcome {
  visibility: Visibility;
  style: Style;
  decidedBy: Block | null;
  accumulated: Block[];
  /** The ambiguous conditions -- reported only when the VISIBILITY itself is uncertain. */
  uncertainBecause: Directive[];
  /** The canonical style walk stepped over an ambiguous block: the style is not pinned. */
  styleUncertain: boolean;
  /** Every ambiguous condition the canonical walk stepped over, whether or not visibility is uncertain. */
  styleUncertainBecause: Directive[];
}

export interface Coverage {
  total: number;
  singleCandidate: number;
  multiCandidate: number;
  noCandidate: number;
  patterns: number;
  patternsUnexpanded: number;
}

export interface ItemSet {
  items: Item[];
  coverage: Coverage;
}

// ---------------------------------------------------------------------------
// BUCKETS -- an EXHAUSTIVE record, not a bag of optional keys.
//
// `bothHideSoundDiffer` was added late, and the failure mode types exist to
// prevent is exactly a consumer silently ignoring a new bucket. Deriving
// `Buckets` as `Record<Bucket, Row[]>` from the literal union means adding a
// bucket breaks every consumer that does not handle it, at compile time.
//
// The DECLARATION ORDER of BUCKET_NAMES is also the key order of the buckets
// object, which the UI and the tests iterate with Object.keys(). Keep it.
// ---------------------------------------------------------------------------
export const BUCKET_NAMES = [
  'onlyTheirsShows',
  'onlyMineShows',
  'bothShowDiffer',
  'bothHideSoundDiffer',
  'bothShowSame',
  'bothHide',
  'agreeVisibilityUnknown',
  'uncertain',
] as const;

export type Bucket = (typeof BUCKET_NAMES)[number];

/**
 * What classifying ONE world can conclude. `agreeVisibilityUnknown` is NOT here
 * on purpose: it is a statement about the whole ROW (the worlds agree, but on an
 * outcome that varies between them), so no single world can ever produce it.
 */
export type WorldVerdict = Exclude<Bucket, 'agreeVisibilityUnknown'>;

/** The buckets that mean "these two filters DO something different to this item". */
export type DiffBucket = 'onlyTheirsShows' | 'onlyMineShows' | 'bothShowDiffer' | 'bothHideSoundDiffer';

export interface Row {
  item: Item;
  a: Outcome | null;
  b: Outcome | null;
  bucket: Bucket;
  /** 'show' | 'hide' only when DECIDED -- the same answer in every enumerated world. Else null. */
  mineVisibility: Visibility | null;
  theirsVisibility: Visibility | null;
  visibilityDecided: boolean;
}

export type Buckets = { [K in Bucket]: Row[] };

export interface Totals {
  mineShown: number;
  theirsShown: number;
  visibilityUnknowable: number;
  uncertain: number;
  total: number;
}

export interface CompareResult {
  rows: Row[];
  buckets: Buckets;
  totals: Totals;
  worldClassCount: number;
  worldsEvaluated: number;
  hasExplicitModFactCount: number;
  baseTypeFactCandidates: number;
  boundExceededItems: number;
}

export interface RuleDiffAdded {
  key: string;
  block: Block;
}
export interface RuleDiffRemoved {
  key: string;
  block: Block;
}
export interface RuleDiffChanged {
  key: string;
  mine: Block;
  theirs: Block;
}
export interface DuplicateKey {
  key: string;
  mineCount: number;
  theirsCount: number;
}

export interface RuleDiffResult {
  available: boolean;
  reason?: string;
  added: RuleDiffAdded[];
  removed: RuleDiffRemoved[];
  changed: RuleDiffChanged[];
  duplicateKeys?: DuplicateKey[];
}
