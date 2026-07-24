// src/engine/evaluator.ts  (port of tools/engine/evaluator.js -- behaviour-preserving)
import type {
  Action, Block, Color, Condition, Context, Directive, Item, Op, Outcome, Style, Tri, Visibility,
} from './types';

// Genuinely undecidable from a base name plus the user-settable Context -- no
// mod data, no physical dimensions, no base defence table. Never guess at these:
// they always resolve 'unknown' UNLESS a caller pins a specific instance via the
// item (see HasExplicitMod below).
//
// The boolean item-states TwiceCorrupted, Mirrored, Identified, AnyEnchantment
// and WaystoneTier are NOT in this set. They used to be, and that was measured to
// destroy the tool: with TwiceCorrupted undecidable, a single early rule with no
// Class/BaseType restriction at all ("TwiceCorrupted True" + "Rarity Rare",
// poe2/0.5/POE2_0_0_5.filter:424-426) "might match" every Rare item and poisoned 1117
// of 1170 items (95.5%) to 'uncertain'. These are context, not unknowns.
//
// AlwaysShow, UnidentifiedItemTier, GemLevel, DropLevel, Width, Height,
// IsVaalUnique and HasVaalUniqueMod used to be here too -- the same failure mode
// (`AlwaysShow True` at :1890 sits in a block gated only by Rarity + a 21-class
// equipment allowlist, so as an unknown it poisoned EVERY equipment item). They
// are pinnable item states: Context knobs now.
//
// BaseArmour, BaseEvasion and BaseEnergyShield used to be here too, and that was
// a CRASH, not a conservatism: compare.ts never enumerated them as world facts,
// so evaluate() returned 'uncertain' inside a world the comparator believes is
// fully pinned -> engineBugError -> the UI showed "Internal error" and NO RESULTS
// AT ALL. Context knobs now (defaults 0).
//
// What remains genuinely undecidable:
//   - HasExplicitMod: a real per-item mod fact -- but not blanket-unknown either.
//     A caller that has independently pinned a specific instance's truth value
//     (compare.ts's per-world fact enumeration, keyed by `hasExplicitModKey`)
//     gets that pinned answer; under the default `explicitMods: 'None'` preset
//     an unpinned instance decides FALSE (a plain drop has no crafting mods);
//     only `explicitMods: 'Unknown'` leaves it resolving 'unknown'.
//   - BaseType against a pattern-item (isPattern: true) -- see the BaseType case
//     below. It is a FACT ABOUT THE ITEM, the same fact for both filters, so it
//     belongs in the shared world (`baseTypeKey` / `item.baseTypeFacts`), not
//     stranded inside one filter's evaluation.
const UNDECIDABLE = new Set<string>(['HasExplicitMod']);
export { UNDECIDABLE };

// The game's default font size when a block sets none. Used as the BASELINE in
// freshStyle() rather than `null`, so a block that never says `SetFontSize` and a
// block that says `SetFontSize 32` produce the SAME style object -- they are the
// same item in game, and a style comparison must not fabricate a difference
// between them (it did).
const DEFAULT_FONT_SIZE = 32;

// Colours are RGB-with-implicit-alpha OR RGBA -- both forms are valid and MEAN THE
// SAME THING (the real filter carries 123 RGB-form colour lines against 505 RGBA
// ones). Canonicalising here is what stops `SetTextColor 255 0 0` and
// `SetTextColor 255 0 0 255` from being reported as a style DIFFERENCE against
// another author's filter -- a fabricated difference, at scale.
const normColor = (v: string[]): Color => [
  Number(v[0]),
  Number(v[1]),
  Number(v[2]),
  v.length > 3 ? Number(v[3]) : 255,
];

// Canonical key identifying "the same fact about the item" for a HasExplicitMod
// condition instance -- two occurrences of the identical condition text (same op,
// same values, in either filter) are ONE shared boolean fact, however many blocks
// ask the identical question.
export const hasExplicitModKey = (c: Pick<Directive, 'op' | 'values'>): string =>
  c.op + '|' + c.values.join(',');

// The same idea, for the OTHER genuinely-undecidable condition: a BaseType
// condition asked of a PATTERN-item. `op` is '==' (exact) or null (bare/substring)
// -- String() keeps the two shapes distinct in the key, so `BaseType == "Medium"`
// and `BaseType "Medium"` can never be conflated into one fact.
export const baseTypeKey = (c: Pick<Directive, 'op' | 'values'>): string =>
  String(c.op) + '|' + c.values.join(',');

// The full Context shape and its endgame-preset defaults. Exposed so callers
// (tests, the UI) share one source of truth instead of re-typing the values.
export const DEFAULT_CONTEXT: Context = {
  areaLevel: 80, itemLevel: 80, rarity: 'Rare', quality: 0, sockets: 0, stackSize: 1,
  corrupted: false, twiceCorrupted: false, mirrored: false, identified: true,
  enchanted: false, waystoneTier: 0,
  alwaysShow: false, unidentifiedItemTier: 0, gemLevel: 0, dropLevel: 0,
  width: 1, height: 1, isVaalUnique: false, hasVaalUniqueMod: false,
  baseArmour: 0, baseEvasion: 0, baseEnergyShield: 0,
  explicitMods: 'None',
  // --- PoE1 (same "plain endgame drop" preset: not a map, no special states) ---
  mapTier: 0, linkedSockets: 0, corruptedMods: 0, enchantmentPassiveNum: 0, memoryStrands: 0,
  hasSearingExarchImplicit: 0, hasEaterOfWorldsImplicit: 0,
  baseDefencePercentile: 0, baseWard: 0,
  influence: 'None',
  fracturedItem: false, synthesisedItem: false, replica: false, foulborn: false, vestigial: false,
  zanaMemory: false, hasImplicitMod: false, hasCruciblePassiveTree: false,
  transfiguredGem: false, imbued: false, scourged: false, alternateQuality: false,
  shaperItem: false, elderItem: false,
  blightedMap: false, uberBlightedMap: false, elderMap: false, shapedMap: false,
  gemQualityType: 'Superior',
};

const cmp = (a: number, op: Op, b: number): boolean => {
  switch (op) {
    case '>=': return a >= b;
    case '<=': return a <= b;
    case '>': return a > b;
    case '<': return a < b;
    case '==':
    case '=':
    case null: return a === b;
    default: return false;
  }
};

// Socket-shape forms (Sockets letter form, SocketGroup) under these operators
// can only match by HAVING sockets -- so zero sockets decides them false. The
// excluded "<"/"<=" shapes are vacuously satisfiable at zero and stay unknown.
const isMonotonePositiveOp = (op: Op): boolean =>
  op === null || op === '=' || op === '==' || op === '>' || op === '>=';

// Compares an item-state boolean (from context) against a bare True/False
// condition value. A condition with NO value at all is malformed input --
// 'unknown', never a guessed 'true'. Same for a value that is not literally
// True/False, or an ordering operator on a boolean: an UNHANDLED SHAPE must
// answer 'unknown' (the Rarity rule). It used to coerce -- so garbage like
// `SomeBool >= 6` compared `actual === false` and answered CONFIDENTLY.
const boolMatch = (actual: boolean, c: Condition): Tri => {
  if (c.values.length === 0) return 'unknown';
  if (c.op && c.op !== '=' && c.op !== '==') return 'unknown';
  const v = String(c.values[0]);
  if (v !== 'True' && v !== 'False') return 'unknown';
  return actual === (v === 'True');
};

/** Returns true | false | 'unknown'. */
export function matchCondition(c: Condition, item: Item, ctx: Context): Tri {
  // HasExplicitMod: blanket-unknown UNLESS the caller has independently pinned
  // THIS specific instance's truth value on the item. This is what lets compare.ts's
  // per-world fact enumeration make a HasExplicitMod condition fully decided inside
  // an enumerated world, exactly like Class is decided by `item.classCandidates`
  // and BaseType by `item.isPattern`. An ordinary caller that never sets
  // `item.hasExplicitModFacts` sees no change in behaviour at all.
  const hemFacts = item.hasExplicitModFacts;
  if (c.keyword === 'HasExplicitMod' && hemFacts) {
    const key = hasExplicitModKey(c);
    if (Object.prototype.hasOwnProperty.call(hemFacts, key)) {
      return !!hemFacts[key];
    }
  }
  // The explicitMods knob: a plain drop carries none of the filter-named
  // crafting mods, so every census HEM shape ("has [at least N of] these
  // mods") is decidably FALSE. 'Unknown' restores the blanket-unknown that
  // compare.ts turns into per-world facts. A pinned fact (above) still wins --
  // the pin IS the world's answer.
  if (c.keyword === 'HasExplicitMod' && ctx.explicitMods === 'None') return false;
  if (c.keyword !== null && UNDECIDABLE.has(c.keyword)) return 'unknown';

  switch (c.keyword) {
    case 'BaseType': {
      // A PATTERN-ITEM is not a nameable base: it stands for SOME concrete name N
      // that neither filter ever names exactly, of which the pattern string
      // (item.name, e.g. "Uncut Spirit Gem" or "Colossal") is a SUBSTRING. That
      // single premise -- P is a substring of N -- is enough to PROVE the answer
      // for most BaseType conditions, and the two proofs below are proofs, not
      // heuristics:
      //
      //   `BaseType == v1 v2 ...` (exact): N === v requires v to CONTAIN P. If NO
      //     listed value contains P, no listed value can be N -> decidably FALSE.
      //
      //   bare `BaseType v1 v2 ...` (substring): if any listed value v is itself a
      //     SUBSTRING OF P, then v subset-of P subset-of N, so N contains v ->
      //     decidably TRUE.
      //
      // Whatever survives both proofs is a GENUINE, IRREDUCIBLE FACT ABOUT THE ITEM
      // -- "is v a substring of this item's real name, somewhere we cannot see?" --
      // and, being a fact about the ITEM, it is the SAME fact for both filters. So
      // it is pushed OUT into the shared world and pinned there by compare.ts's
      // per-world enumeration (keyed by baseTypeKey), exactly as HasExplicitMod is.
      if (item.isPattern) {
        const P = item.name;
        if (c.op === '==') {
          if (!c.values.some((v) => v.includes(P))) return false; // PROVEN false
        } else if (c.values.some((v) => P.includes(v))) {
          return true; // PROVEN true
        }
        const btFacts = item.baseTypeFacts;
        if (btFacts) {
          const key = baseTypeKey(c);
          if (Object.prototype.hasOwnProperty.call(btFacts, key)) {
            return !!btFacts[key];
          }
        }
        return 'unknown'; // genuinely undecidable, and unpinned
      }
      return c.op === '=='
        ? c.values.includes(item.name) // exact
        : c.values.some((v) => item.name.includes(v)); // SUBSTRING -- raw, uncorrected
    }
    case 'Class': {
      // Tri-state over the candidate SET. Never collapse to one assumed class.
      // Divine Orb's candidates are {Incubators, Stackable Currency}; the currency
      // block's Class == "Incubators" "Stackable Currency" accepts both -> decides
      // true, no guess.
      const cands = item.classCandidates;
      if (!cands || cands.length === 0) return 'unknown'; // no info at all
      const hit = (cand: string): boolean =>
        c.op === '=='
          ? c.values.includes(cand) // exact
          : c.values.some((v) => cand.includes(v)); // substring, raw
      const matches = cands.filter(hit).length;
      if (matches === cands.length) return true; // every candidate satisfies it
      if (matches === 0) return false; // none do
      return 'unknown'; // genuinely ambiguous
    }
    case 'Rarity': {
      // Always a bare space-separated set in NeverSink (117/117 lines); the operator
      // form is supported too, but ONLY in the shape it actually has a meaning: one
      // operator, one rarity value, both sides namable.
      //
      // Any other shape (an operator with SEVERAL values; an unknown rarity word) is
      // an UNHANDLED SHAPE, and an unhandled shape must answer 'unknown'. It used to
      // silently test values[0] and ignore the rest, returning a CONFIDENT FALSE for
      // input this engine does not actually understand.
      const ORDER = ['Normal', 'Magic', 'Rare', 'Unique'];
      if (!c.op || c.op === '=') return c.values.includes(ctx.rarity);
      if (c.op === '==') return c.values.includes(ctx.rarity);
      if (c.values.length !== 1) return 'unknown';
      const mine = ORDER.indexOf(ctx.rarity);
      const theirs = ORDER.indexOf(c.values[0]);
      if (mine === -1 || theirs === -1) return 'unknown';
      return cmp(mine, c.op, theirs);
    }
    case 'Corrupted':
      return boolMatch(ctx.corrupted, c);
    case 'TwiceCorrupted': {
      // Enforce the logical implication IN THE ENGINE: an item that is not corrupted
      // cannot be twice-corrupted, regardless of what ctx.twiceCorrupted independently
      // says. This is the fix for the L424 poison rule.
      const actual = ctx.corrupted ? !!ctx.twiceCorrupted : false;
      return boolMatch(actual, c);
    }
    case 'Mirrored': return boolMatch(ctx.mirrored, c);
    case 'Identified': return boolMatch(ctx.identified, c);
    case 'AnyEnchantment': return boolMatch(ctx.enchanted, c);
    case 'AlwaysShow': return boolMatch(ctx.alwaysShow, c);
    case 'IsVaalUnique': return boolMatch(ctx.isVaalUnique, c);
    case 'HasVaalUniqueMod': return boolMatch(ctx.hasVaalUniqueMod, c);
    case 'UnidentifiedItemTier': return cmp(ctx.unidentifiedItemTier, c.op, Number(c.values[0]));
    case 'GemLevel': return cmp(ctx.gemLevel, c.op, Number(c.values[0]));
    case 'DropLevel': return cmp(ctx.dropLevel, c.op, Number(c.values[0]));
    case 'Width': return cmp(ctx.width, c.op, Number(c.values[0]));
    case 'Height': return cmp(ctx.height, c.op, Number(c.values[0]));
    case 'BaseArmour': return cmp(ctx.baseArmour, c.op, Number(c.values[0]));
    case 'BaseEvasion': return cmp(ctx.baseEvasion, c.op, Number(c.values[0]));
    case 'BaseEnergyShield': return cmp(ctx.baseEnergyShield, c.op, Number(c.values[0]));
    case 'AreaLevel': return cmp(ctx.areaLevel, c.op, Number(c.values[0]));
    case 'ItemLevel': return cmp(ctx.itemLevel, c.op, Number(c.values[0]));
    case 'Quality': return cmp(ctx.quality, c.op, Number(c.values[0]));
    case 'Sockets': {
      // PoE1 letter forms ("3WWW", "AA") depend on the item's actual rolled
      // sockets -- no color model exists. But zero sockets is zero sockets of
      // EVERY color (the CorruptedMods implication pattern): under a
      // sockets-0 context a monotone-positive letter form ("RGB", ">= AAA")
      // cannot match -- the numeric case below already decides that same
      // world for "Sockets >= 3". A socketed context, or a "<"/"<=" form
      // (vacuously satisfiable at zero), stays honestly 'unknown'. The
      // parser still marks letter-form nodes `unevaluatable: true` (which is
      // what keeps compare.ts's assertPinned from treating residual
      // uncertainty as an engine bug).
      if (c.values.some((v) => /[A-Za-z]/.test(v))) {
        if (ctx.sockets === 0 && isMonotonePositiveOp(c.op)) return false;
        return 'unknown';
      }
      return cmp(ctx.sockets, c.op, Number(c.values[0]));
    }
    case 'StackSize': return cmp(ctx.stackSize, c.op, Number(c.values[0]));
    case 'WaystoneTier':
      // waystoneTier 0 means "not a waystone" -- tier-gated waystone rules correctly
      // fail to match rather than guessing.
      if (c.values.length === 0) return 'unknown';
      return cmp(ctx.waystoneTier, c.op, Number(c.values[0]));

    // ------------------------------------------------------------------ PoE1
    case 'MapTier':
      // mapTier 0 means "not a map" -- the WaystoneTier convention.
      if (c.values.length === 0) return 'unknown';
      return cmp(ctx.mapTier, c.op, Number(c.values[0]));
    case 'CorruptedMods': {
      // Same engine-enforced implication as TwiceCorrupted: an item that is not
      // corrupted has zero corrupted implicits, whatever ctx.corruptedMods says.
      // Stock filters lean on this ("CorruptedMods 0" x28) -- without the
      // implication, a default context could satisfy "CorruptedMods >= 1" gates.
      const actual = ctx.corrupted ? ctx.corruptedMods : 0;
      return cmp(actual, c.op, Number(c.values[0]));
    }
    case 'LinkedSockets': return cmp(ctx.linkedSockets, c.op, Number(c.values[0]));
    case 'EnchantmentPassiveNum': return cmp(ctx.enchantmentPassiveNum, c.op, Number(c.values[0]));
    case 'MemoryStrands': return cmp(ctx.memoryStrands, c.op, Number(c.values[0]));
    // Implicit TIERS, not booleans -- real filters write "HasSearingExarchImplicit >= 1".
    case 'HasSearingExarchImplicit': return cmp(ctx.hasSearingExarchImplicit, c.op, Number(c.values[0]));
    case 'HasEaterOfWorldsImplicit': return cmp(ctx.hasEaterOfWorldsImplicit, c.op, Number(c.values[0]));
    case 'BaseDefencePercentile': return cmp(ctx.baseDefencePercentile, c.op, Number(c.values[0]));
    case 'BaseWard': return cmp(ctx.baseWard, c.op, Number(c.values[0]));
    case 'HasInfluence': {
      // ctx.influence is 'None', one name, or a slash-joined set ('Shaper/Elder').
      // Bare form matches an item with ANY listed influence (census: every stock
      // 8.20.0 line is bare); `==` requires ALL listed. The game's uninfluenced
      // test `HasInfluence None` needs no special case -- membership handles it.
      //
      // This used to be undecidable-by-design, and that umbrella'd ENTIRE tier
      // compares into uncertainty: semi-strict enables `$type->influenced->all`
      // blocks gated ONLY on `HasInfluence ... + Rarity Rare` (no Class), so
      // under the default Rare context every item in every world hit an unknown
      // branch point on the less-strict side -- all 2661 items 'uncertain',
      // zero rows in any difference bucket.
      if (c.values.length === 0) return 'unknown';
      const have = String(ctx.influence).split('/');
      if (!c.op || c.op === '=') return c.values.some((v) => have.includes(v));
      if (c.op === '==') return c.values.every((v) => have.includes(v));
      return 'unknown'; // ordering operator on influence: unhandled shape
    }
    case 'FracturedItem': return boolMatch(ctx.fracturedItem, c);
    case 'SynthesisedItem': return boolMatch(ctx.synthesisedItem, c);
    case 'Replica': return boolMatch(ctx.replica, c);
    case 'Foulborn': return boolMatch(ctx.foulborn, c);
    case 'Vestigial': return boolMatch(ctx.vestigial, c);
    case 'ZanaMemory': return boolMatch(ctx.zanaMemory, c);
    case 'HasImplicitMod': return boolMatch(ctx.hasImplicitMod, c);
    case 'HasCruciblePassiveTree': return boolMatch(ctx.hasCruciblePassiveTree, c);
    case 'TransfiguredGem': return boolMatch(ctx.transfiguredGem, c);
    case 'Imbued': return boolMatch(ctx.imbued, c);
    case 'Scourged': return boolMatch(ctx.scourged, c);
    case 'AlternateQuality': return boolMatch(ctx.alternateQuality, c);
    case 'ShaperItem': return boolMatch(ctx.shaperItem, c);
    case 'ElderItem': return boolMatch(ctx.elderItem, c);
    case 'BlightedMap': return boolMatch(ctx.blightedMap, c);
    case 'UberBlightedMap': return boolMatch(ctx.uberBlightedMap, c);
    case 'ElderMap': return boolMatch(ctx.elderMap, c);
    case 'ShapedMap': return boolMatch(ctx.shapedMap, c);
    case 'GemQualityType':
      // Bare membership like Rarity's bare form. No ordering exists among
      // quality types, so an operator shape is unhandled -> 'unknown'.
      if (c.values.length === 0 || (c.op && c.op !== '=' && c.op !== '==')) return 'unknown';
      return c.values.includes(ctx.gemQualityType);

    case 'SocketGroup':
      // Socket COLORS are per-instance data with no model here -- but the
      // zero-sockets implication above applies identically: no sockets means
      // no socket group of any colors, so under a sockets-0 context a
      // monotone-positive form ("RGB", "A") is decidably false. NeverSink
      // 8.20.0 enabled SocketGroup "RGB" blocks with no Class gate; without
      // this implication every currency/card line in the economy view turned
      // 'uncertain' instead of keeping its decided verdict.
      if (ctx.sockets === 0 && isMonotonePositiveOp(c.op)) return false;
      return 'unknown';

    // EnchantmentPassiveNode, HasEnchantment and
    // ArchnemesisMod are recognized by the parser but depend on per-instance
    // item data this engine has no model of. They land here on purpose; the
    // parser marked those nodes `unevaluatable: true`, which is what routes
    // the resulting uncertainty through compare.ts's honest-and-surfaced
    // exemption instead of its engine-bug backstop.
    default:
      return 'unknown';
  }
}

function applyActions(style: Style, actions: Action[]): void {
  for (const a of actions) {
    const v = a.values;
    switch (a.keyword) {
      case 'SetFontSize': style.fontSize = Number(v[0]); break;
      // Canonical RGBA (see normColor): the RGB and RGBA forms are the same colour
      // in game and must never compare as a difference.
      case 'SetTextColor': style.textColor = normColor(v); break;
      case 'SetBorderColor': style.borderColor = normColor(v); break;
      case 'SetBackgroundColor': style.bgColor = normColor(v); break;
      case 'MinimapIcon': style.minimapIcon = { size: Number(v[0]), color: v[1], shape: v[2] }; break;
      case 'PlayEffect': style.beam = { color: v[0], temp: v[1] === 'Temp' }; break;
      // THE FOUR SOUND DIRECTIVES ARE FOUR DIRECTIVES, NOT TWO. These used to be
      // collapsed pairwise, dropping the distinguishing flag entirely -- so
      // `PlayAlertSound 5 300` and `PlayAlertSoundPositional 5 300` produced the
      // IDENTICAL style object and compared as `bothShowSame`. Two filters that
      // genuinely SOUND different were reported identical.
      case 'CustomAlertSound':
        style.sound = { file: v[0], volume: Number(v[1]), optional: false }; break;
      case 'CustomAlertSoundOptional':
        style.sound = { file: v[0], volume: Number(v[1]), optional: true }; break;
      case 'PlayAlertSound':
        style.builtinSound = { id: v[0], volume: Number(v[1]), positional: false }; break;
      case 'PlayAlertSoundPositional':
        style.builtinSound = { id: v[0], volume: Number(v[1]), positional: true }; break;
      case 'DisableDropSound': style.disableDropSound = true; break;
      // EnableDropSound was parsed but had NO case here, so it could never clear a
      // DisableDropSound set by an earlier Continue block in the chain -- the engine
      // reported a silenced drop sound for an item whose filter had explicitly
      // re-enabled it.
      case 'EnableDropSound': style.disableDropSound = false; break;
      default: break;
    }
  }
}

// KEY ORDER IS LOAD-BEARING: compare.ts's `sameStyle` is a JSON.stringify
// equality, so the property order here defines style identity. Do not reorder.
function freshStyle(): Style {
  return {
    textColor: null, borderColor: null, bgColor: null, fontSize: DEFAULT_FONT_SIZE,
    minimapIcon: null, beam: null, sound: null, builtinSound: null,
    disableDropSound: false,
  };
}

/** What the reachability DP knows about one block, cached and shared by both passes. */
type Classification =
  | { enabled: false }
  | { enabled: true; matched: boolean; hasUnknown: boolean; unknowns: Directive[]; hasContinue: boolean };

/** V(i): the SET of visibilities reachable starting the walk at block i. At most 2 elements. */
interface Reach {
  show: boolean;
  hide: boolean;
}

// ---------------------------------------------------------------------------
// evaluate -- EXACT linear-time dynamic program.
//
// There is no search here, so there is nothing to truncate and no branch cap is
// needed (an earlier version had one, and reported its own resource limit as an
// answer).
//
// THE KEY INSIGHT: visibility does not depend on accumulated style. Style
// accumulates forward (Continue chains), but the final show/hide decision from
// block i onward depends ONLY on i (given a fixed item + context) -- never on how
// execution got to i. So the SET of possible visibilities reachable from block i
// is a pure function of i:
//
//   V(n) = { 'hide' }                                  // nothing ever matched
//   FALSE   -> V(i) = V(i+1)                           (skip)
//   TRUE    -> V(i) = hasContinue ? V(i+1) : { kind }  (matches)
//   UNKNOWN -> V(i) = (hasContinue ? V(i+1) : { kind }) UNION V(i+1)
//
// V(0) with exactly one element -> DECIDED. Two elements -> the worlds genuinely
// disagree -> 'uncertain'. Exact and exhaustive: EVERY block's ambiguity is
// accounted for.
//
// A Continue block (matching or not) always resolves to reach(i+1) -- an ambiguous
// Continue block's two worlds both resume at the exact same next index, so its
// ambiguity can only ever affect STYLE, never which visibility is reachable. This
// is why a chain of dozens of ambiguous Continue blocks costs nothing extra.
//
// STYLE is a separate concern. It is computed by a single forward pass along one
// CONCRETE, CANONICAL world in which every ambiguous block is treated as NOT
// matching -- giving a real, replayable style and a real `decidedBy` block.
// `styleUncertain` is set whenever an ambiguous block was skipped on the way to
// that decision: its actions might or might not really have applied.
// ---------------------------------------------------------------------------
export function evaluate(blocks: Block[], item: Item, ctx: Context): Outcome {
  const n = blocks.length;
  const classifyCache = new Array<Classification | undefined>(n);

  function classify(i: number): Classification {
    const cached = classifyCache[i];
    if (cached) return cached;
    const b = blocks[i];
    if (!b.enabled) {
      const res: Classification = { enabled: false };
      classifyCache[i] = res;
      return res;
    }
    let matched = true;
    let hasUnknown = false;
    const unknowns: Directive[] = [];
    for (const c of b.conditions) {
      const r = matchCondition(c, item, ctx);
      if (r === false) {
        matched = false;
        break;
      }
      if (r === 'unknown') {
        hasUnknown = true;
        unknowns.push(c);
      }
    }
    // UNEVALUATABLE BLOCK (parser.ts: a body line this engine does not understand).
    // It can NEITHER be confidently matched (the unknown line may be a condition that
    // rules the item out) NOR confidently skipped (it may be satisfied) -> it is an
    // UNKNOWN branch point, both worlds explored. It is emphatically NOT an
    // unconditional match: dropping the line and firing the block anyway is how a
    // `Show` with a condition we cannot read became a `Show` for everything.
    //
    // A definitely-FALSE sibling condition still rules the whole block out
    // (`matched === false` short-circuits above): a block matches iff ALL its
    // conditions do, so an extra unreadable condition can only ever make it LESS
    // likely to match, never more.
    if (matched && b.unevaluatable) {
      hasUnknown = true;
      for (const u of b.unrecognized) unknowns.push(u);
    }
    const hasContinue = b.actions.some((a) => a.keyword === 'Continue');
    const res: Classification = { enabled: true, matched, hasUnknown, unknowns, hasContinue };
    classifyCache[i] = res;
    return res;
  }

  // ---- Pass 1: V(i), the exact reachable-visibility set, via lazy memoized
  // recursion. Mathematically identical to a backward array fill -- each index's
  // answer is computed at most once, worst case O(blocks) -- but it recovers the
  // short-circuiting a real single execution path would get for free: reach(0) never
  // even LOOKS at block 7 if block 0 already decides it outright.
  const reachMemo = new Array<Reach | undefined>(n + 1);
  function reach(i: number): Reach {
    const cached = reachMemo[i];
    if (cached) return cached;
    if (i >= n) {
      const res: Reach = { show: false, hide: true }; // V(n) -- nothing ever matched
      reachMemo[i] = res;
      return res;
    }
    const inf = classify(i);
    if (!inf.enabled || !inf.matched || inf.hasContinue) {
      // Disabled, definitely false, or Continue (whose "matches" and "doesn't match"
      // worlds both resume at i+1 regardless of ambiguity) -- all fall straight through.
      const res = reach(i + 1);
      reachMemo[i] = res;
      return res;
    }
    const b = blocks[i];
    const matchOnly: Reach = { show: b.kind === 'Show', hide: b.kind === 'Hide' };
    let res: Reach;
    if (!inf.hasUnknown) {
      res = matchOnly; // definite match, no Continue -- decides outright
    } else {
      const next = reach(i + 1); // ambiguous: union world A (matches) with world B
      res = { show: matchOnly.show || next.show, hide: matchOnly.hide || next.hide };
    }
    reachMemo[i] = res;
    return res;
  }

  const top = reach(0);
  const visibility: Visibility = top.show && top.hide ? 'uncertain' : top.show ? 'show' : 'hide';

  // ---- Pass 2 (forward): the canonical world, for style / decidedBy / accumulated /
  // styleUncertain, and the source material for uncertainBecause. Independent of the
  // visibility verdict above; short-circuits at the first real decision exactly like a
  // single execution.
  const style = freshStyle();
  const accumulated: Block[] = [];
  const uncertainConds: Directive[] = [];
  const seenKeys = new Set<string>();
  let styleUncertain = false;
  let decidedBy: Block | null = null;

  for (let i = 0; i < n; i++) {
    const inf = classify(i);
    if (!inf.enabled || !inf.matched) continue; // disabled, or definitely false -- skip either way

    if (inf.hasUnknown) {
      // Canonical world: an ambiguous block is treated as NOT matching. Its actions
      // might or might not really have applied -- flag it.
      styleUncertain = true;
      for (const c of inf.unknowns) {
        const key = c.keyword + '@' + c.line;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          uncertainConds.push(c);
        }
      }
      continue;
    }

    const b = blocks[i];
    applyActions(style, b.actions);
    if (inf.hasContinue) {
      accumulated.push(b);
      continue;
    }
    decidedBy = b;
    break;
  }

  return {
    visibility,
    style,
    decidedBy,
    accumulated,
    uncertainBecause: visibility === 'uncertain' ? uncertainConds : [],
    styleUncertain,
    // EVERY ambiguous condition the canonical style walk stepped over, whether or not
    // the visibility itself ended up uncertain -- i.e. the REASONS `styleUncertain` is
    // set. compare.ts needs them to tell honest, surfaced uncertainty (an
    // `unevaluatable` block: a line we told the user we could not read) apart from a
    // genuine hole in its own world enumeration.
    styleUncertainBecause: uncertainConds,
  };
}
