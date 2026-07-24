// src/engine/compare.ts  (port of tools/engine/compare.js -- behaviour-preserving)
//
// compare(blocksA, blocksB, items, ctx) -> { rows, buckets, totals, ... }
//
// THE CENTRAL DESIGN CORRECTION: naively comparing each filter's own evaluate()
// VERDICT throws the answer away, and -- worse -- comparing each filter's UNKNOWNS
// independently is UNSOUND: two filters that behave in exactly opposite ways can
// both land on 'uncertain' for unrelated reasons and be mistaken for agreement. A
// false "no difference" is the worst failure this tool can produce.
//
// THE UNIFIED FIX: every unknown (what class is this item? does it have this exact
// mod? does this pattern-item's real name contain this substring?) is a fact about
// the ITEM, identical for both filters -- so it is pushed OUT of each filter's own
// evaluation and INTO the shared WORLD. Both filters are evaluated under the SAME
// assumed world, and inside a world both sides are FULLY DECIDED (verified, not
// assumed -- see assertPinned), so the comparison is a direct equality of decided
// outcomes. Only when the enumerated worlds genuinely disagree about the comparison
// itself is the row 'uncertain'.
//
// There is NO "both uncertain therefore they agree" rule anywhere in this file --
// not for visibility, and not for style. It does not exist, on purpose.
//
// AND A HIDDEN ITEM IS NOT A SILENT ITEM. The fix that (correctly) stopped comparing
// a hidden item's VISUAL style went one field too far: it discarded the WHOLE style
// object, and `disableDropSound` is AUDIBLE -- the player hears (or does not hear) a
// hidden item land whether or not its label is drawn. All 9 of the real filter's
// active `DisableDropSound True` lines sit on enabled Hide blocks, so the ONLY place
// that directive can matter is exactly the place the comparator had gone deaf. See
// classifyWorld and the `bothHideSoundDiffer` bucket.
//
// `blocksA === blocksB` remains ONLY as a PURE PERFORMANCE optimisation (elide the
// second, provably identical evaluate() call). It is no longer allowed to influence
// a single bucket.
import { baseTypeKey, evaluate, hasExplicitModKey, matchCondition } from './evaluator';
import type {
  Block, Buckets, CompareResult, Condition, Context, Directive, Item, Outcome, Row, Style,
  Totals, WorldVerdict,
} from './types';
import { BUCKET_NAMES } from './types';

// A class value guaranteed not to collide with any real class name in either
// filter -- represents "some class neither filter ever mentions". Omitting this
// sentinel world would silently assume an item's real class must be one of the
// ones the filters happen to talk about.
const SENTINEL_CLASS = ' __FC_SENTINEL_CLASS__ ';

const sameStyle = (x: Style, y: Style): boolean => JSON.stringify(x) === JSON.stringify(y);

// Collects every class-name STRING named in ANY Class condition -- exact `==` OR
// bare/substring -- across every ENABLED block, into the shared `into` Set. This is
// the CANDIDATE POOL: the set of class strings the world enumeration will actually
// try assuming an item might be.
//
// PROVEN on the real filter: `Class "Map Fragments" "Tablet"` (:4113) is the ONLY
// Class condition of either shape anywhere in the file that names "Map Fragments" or
// "Tablet". Harvesting only exact `Class ==` values (as an earlier version did) made
// neither string a candidate class in any world -- so `cand.includes(v)` was false
// for every candidate, for every item, always, and the rule was DEAD CODE. Flipping
// it Show -> Hide measured ZERO detected difference.
function collectClassPool(blocks: Block[], into: Set<string>): void {
  for (const b of blocks) {
    if (!b.enabled) continue;
    for (const c of b.conditions) {
      if (c.keyword === 'Class') for (const v of c.values) into.add(v);
    }
  }
}

// Collects every Class condition of EITHER shape from every enabled block -- needed
// to compute each candidate class string's behavioural SIGNATURE
// (representativeClasses) and, per world, whether a Class-gated block could still
// fire for a pinned candidate (isBlockReachable).
function collectAllClassConditions(blocks: Block[], into: Condition[]): void {
  for (const b of blocks) {
    if (!b.enabled) continue;
    for (const c of b.conditions) {
      if (c.keyword === 'Class') into.push(c);
    }
  }
}

// PERFORMANCE (measured on the real filter: raw harvested class strings up to ~40,
// most of them behaviourally interchangeable). The only way a candidate class STRING
// affects evaluate()'s computation at all is through Class conditions' own
// true/false/unknown checks. So two candidate strings that produce the IDENTICAL
// answer against EVERY Class condition present in either filter are, provably,
// indistinguishable to the evaluator for ANY item -- evaluating both is pure
// duplicated work.
function representativeClasses(allClasses: Set<string>, classConditions: Condition[]): string[] {
  const seenSignatures = new Set<string>();
  const reps: string[] = [];
  const candidates = [...allClasses, SENTINEL_CLASS];
  for (const cls of candidates) {
    let sig = '';
    for (const c of classConditions) {
      const hit = c.op === '==' ? c.values.includes(cls) : c.values.some((v) => cls.includes(v));
      sig += hit ? '1' : '0';
    }
    if (!seenSignatures.has(sig)) {
      seenSignatures.add(sig);
      reps.push(cls);
    }
  }
  return reps;
}

// THE TWO SHARED-FACT DIMENSIONS. A condition of one of these keywords is the only
// kind evaluate() can still answer 'unknown' for once the world's class is pinned:
//
//   HasExplicitMod -- "does this item carry these mods?" No mod data exists.
//   BaseType       -- ONLY when asked of a PATTERN-item ("does this item's real,
//                     unseen name contain this substring?"). Most instances are
//                     PROVEN true or false by evaluator.ts's two substring proofs;
//                     whatever survives is a genuine fact.
//
// Both are FACTS ABOUT THE ITEM -- the same fact for both filters.
const FACT_KEYWORDS = new Set(['HasExplicitMod', 'BaseType']);

type FactSlot = 'hasExplicitModFacts' | 'baseTypeFacts';

// The canonical key identifying "the same fact" for a condition instance, and the
// item field the evaluator reads that fact back out of. Keeping the two maps
// separate (rather than one merged bag) means a HasExplicitMod key and a BaseType key
// can never collide.
const factKey = (c: Condition): string =>
  c.keyword === 'BaseType' ? baseTypeKey(c) : hasExplicitModKey(c);
const factSlot = (c: Condition): FactSlot =>
  c.keyword === 'BaseType' ? 'baseTypeFacts' : 'hasExplicitModFacts';

interface FactOccurrence {
  cond: Condition;
  block: Block;
}
interface Fact {
  key: string;
  slot: FactSlot;
}

// Every candidate-fact condition instance in either filter's enabled blocks,
// alongside the block that carries it (needed to test the OTHER conditions in that
// block for reachability -- see isBlockReachable).
function collectFactOccurrences(blocks: Block[], into: FactOccurrence[]): void {
  for (const b of blocks) {
    if (!b.enabled) continue;
    for (const c of b.conditions) {
      if (c.keyword !== null && FACT_KEYWORDS.has(c.keyword)) into.push({ cond: c, block: b });
    }
  }
}

// Is `block` still capable of matching `worldItem` under `ctx`, ignoring ONE specific
// condition (`excludeCond`)? Re-uses matchCondition itself -- the exact function
// evaluate() calls -- so this can never diverge from the evaluator's own semantics.
// Treating an 'unknown' sibling as "not ruled out" is the conservative, SAFE
// direction: it can only ever cost extra (harmless) worlds, never silently drop a
// genuinely live one.
function isBlockReachable(block: Block, excludeCond: Condition, worldItem: Item, ctx: Context): boolean {
  for (const c of block.conditions) {
    if (c === excludeCond) continue;
    if (matchCondition(c, worldItem, ctx) === false) return false;
  }
  return true;
}

// The LIVE FACTS for one already-class-pinned world: the condition instances that are
// (a) still genuinely UNDECIDABLE for this item and (b) REACHABLE.
//
// (a) is asked of matchCondition itself, against a probe item carrying NO facts at
//     all -- so the answer is exactly "would evaluate() have to say 'unknown' here?".
//     A BaseType condition a normal item decides by name, or that the two substring
//     proofs settle outright for this pattern-item, is NOT a fact and is never
//     enumerated.
//
// (b) a fact sitting only in blocks that CANNOT fire in this world changes nothing.
//
// THE DEDUPE KEY IS `slot + '|' + key`, NOT the bare key. Both key shapes are
// `op + '|' + values`, so they genuinely can collide: a `HasExplicitMod "Liquid "` and
// a bare `BaseType "Liquid "` both key to `null|Liquid `, and whichever came second
// was skipped as "already seen" and NEVER ENUMERATED -- an unpinned fact left inside a
// world the comparator believes is fully pinned.
function reachableFacts(occurrences: FactOccurrence[], worldItem: Item, ctx: Context): Fact[] {
  const facts: Fact[] = [];
  const seen = new Set<string>();
  for (const { cond, block } of occurrences) {
    if (matchCondition(cond, worldItem, ctx) !== 'unknown') continue; // provably decided: not a fact
    const key = factKey(cond);
    const slot = factSlot(cond);
    const seenKey = slot + '|' + key;
    if (seen.has(seenKey)) continue;
    if (isBlockReachable(block, cond, worldItem, ctx)) {
      seen.add(seenKey);
      facts.push({ key, slot });
    }
  }
  return facts;
}

// Bound on classes x 2^facts PER ITEM ("if an item exceeds the bound, report it
// uncertain and say so -- never silently sample"). Generously above anything the real
// filter produces (the worst pattern-item, "Legacy of", enumerates 1600 worlds across
// 29 representative class-worlds, at most 9 live facts in any one of them) while still
// catching a genuinely pathological filter rather than hanging or truncating silently.
const WORLD_BOUND = 4096;

// `1 << n` is a 32-BIT SIGNED shift: at n = 31 it goes NEGATIVE, so a naive
// `worlds.length + combos > WORLD_BOUND` would read as FALSE and the mask loop would
// then run ZERO times -- silently producing an EMPTY world set and an item "compared"
// against nothing at all. At n = 32 the shift count wraps modulo 32 and `1 << 32` is
// 1, sampling ONE arbitrary world and reporting it as decided. Refuse long before that.
const MAX_FACT_BITS = 20;

// Every fully-specified world to evaluate ONE item under: the Cartesian product of the
// class dimension and, per class-world, the live-fact dimension. `onBoundExceeded` is
// called (and enumeration stops, never silently truncating mid-way through a partial,
// unrepresentative set) if the bound would be exceeded.
function worldsFor(
  item: Item,
  reps: string[],
  factOccurrences: FactOccurrence[],
  ctx: Context,
  onBoundExceeded: () => void,
): Item[] | null {
  // A MULTI-candidate item's real class is SOME ONE of its candidates -- the same
  // shape of unknown as every other enumerated fact, so each candidate is its own
  // world. Passing the whole set as one world (as this used to) relies on every
  // reachable Class condition answering uniformly across the candidates; the
  // moment one condition SPLITS the set (PoE1's `Class == "Abyss Jewels"` against
  // {Abyss Jewels, Jewels} -- the real PoE2 filter just happens to contain no
  // splitter), evaluate() answers 'unknown' inside a "fully pinned" world and the
  // engine-bug backstop kills the whole comparison. When nothing splits, the
  // per-candidate worlds provably produce identical answers to the single set-
  // world, so this changes nothing for a filter pair without splitting conditions.
  const classDims: string[][] = item.classCandidates
    ? item.classCandidates.length > 1
      ? item.classCandidates.map((cls) => [cls])
      : [item.classCandidates]
    : reps.map((cls) => [cls]);
  const worlds: Item[] = [];
  for (const classCands of classDims) {
    const base: Item = { name: item.name, isPattern: item.isPattern, classCandidates: classCands };
    const facts = reachableFacts(factOccurrences, base, ctx);
    if (facts.length > MAX_FACT_BITS) {
      onBoundExceeded();
      return null;
    }
    const combos = 1 << facts.length;
    if (worlds.length + combos > WORLD_BOUND) {
      onBoundExceeded();
      return null;
    }
    for (let mask = 0; mask < combos; mask++) {
      const hasExplicitModFacts: Record<string, boolean> = {};
      const baseTypeFacts: Record<string, boolean> = {};
      for (let i = 0; i < facts.length; i++) {
        const f = facts[i];
        const target = f.slot === 'baseTypeFacts' ? baseTypeFacts : hasExplicitModFacts;
        target[f.key] = !!(mask & (1 << i));
      }
      worlds.push({
        name: base.name,
        isPattern: base.isPattern,
        classCandidates: base.classCandidates,
        hasExplicitModFacts,
        baseTypeFacts,
      });
    }
  }
  return worlds;
}

// Classifies a SINGLE world's pairing (a = mine, b = theirs). BOTH sides are already
// proven fully pinned by the caller (assertPinned) -- pattern-items included. The ONE
// thing that may still legitimately arrive here un-pinned is a block the parser had to
// mark `unevaluatable` (a body line this engine cannot read, which we told the user
// about in a banner). That is reported honestly as `uncertain`.
function classifyWorld(a: Outcome, b: Outcome): WorldVerdict {
  if (a.visibility === 'uncertain' || b.visibility === 'uncertain') return 'uncertain';

  if (a.visibility !== b.visibility) {
    return a.visibility === 'show' ? 'onlyMineShows' : 'onlyTheirsShows';
  }

  // THE STYLE-PINNEDNESS GUARD, AND IT GUARDS *BOTH* SAME-VISIBILITY BRANCHES.
  //
  // If either side's canonical style walk SKIPPED an ambiguous block on the way to its
  // decision, its style is not pinned -- and the two sides' canonical styles may then
  // be equal PRECISELY BECAUSE both skipped the same ambiguous block. Equality proves
  // nothing in that case. (Structurally the same unsound "both uncertain therefore they
  // agree" rule already deleted for visibility -- it survived one more round in the
  // style dimension: two filters identical except red-vs-blue behind an undecidable
  // condition compared as `bothShowSame`.)
  //
  // IT USED TO SIT BELOW THE hide/hide RETURN, WHICH JUMPED STRAIGHT OVER IT. That was
  // harmless only while a hidden item's style was discarded WHOLESALE, and it stops
  // being harmless the moment ONE field of that style is compared (below): an UNPINNED
  // `disableDropSound` must not be asserted equal either.
  if (a.styleUncertain || b.styleUncertain) return 'uncertain';

  // BOTH HIDE. A hidden item's VISUAL styling is INVISIBLE IN GAME. Comparing it fell
  // through to `bothShowDiffer`, which reported items BOTH FILTERS HIDE under the
  // headline "Both show it, styled differently".
  //
  // BUT ONE FIELD OF THAT STYLE IS NOT VISUAL. IT IS AUDIBLE, AND IT SURVIVES HIDING:
  // `DisableDropSound` silences the *thud* a dropped item makes as it lands, which the
  // player HEARS whether or not its label is ever drawn. So exactly the one AUDIBLE
  // field is compared here, and nothing else. A real drop-sound difference gets its own
  // honest bucket -- `bothHideSoundDiffer` -- which IS a difference (see DIFF_BUCKETS).
  // It is emphatically NOT "both show it, styled differently": neither filter shows it.
  if (a.visibility === 'hide') {
    return !!a.style.disableDropSound === !!b.style.disableDropSound
      ? 'bothHide'
      : 'bothHideSoundDiffer';
  }

  // BOTH SHOW. Every field counts, and `sameStyle` already covers the audible ones
  // (sound, builtinSound, disableDropSound) alongside the visual ones.
  return sameStyle(a.style, b.style) ? 'bothShowSame' : 'bothShowDiffer';
}

// An `unevaluatable` block is a line the parser told the user, in a banner, that it
// could not read. The uncertainty it causes is HONEST and SURFACED -- it is not a hole
// in this comparator's world enumeration, so it must not trip the engine-bug backstop
// below. Any OTHER residual unknown inside a fully-pinned world IS such a hole.
const causedOnlyByUnevaluatable = (conds: Directive[]): boolean =>
  conds.length > 0 && conds.every((c) => c && c.unevaluatable);

function engineBugError(side: string, item: Item, world: Item, outcome: Outcome, what: string): Error {
  return new Error(
    'FC.compare internal invariant violated: FC.evaluate returned ' + what + ' for the ' +
    side + ' filter on item "' + item.name + '"' + (world.isPattern ? ' (a pattern-item)' : '') +
    ' inside a world this comparator believes is fully pinned -- classCandidates ' +
    JSON.stringify(world.classCandidates) + ', hasExplicitModFacts ' +
    JSON.stringify(world.hasExplicitModFacts) + ', baseTypeFacts ' +
    JSON.stringify(world.baseTypeFacts) + '. because: ' +
    JSON.stringify((outcome.styleUncertainBecause || []).map((c) => c.keyword + '@' + c.line)) + '. ' +
    'Design doc "5. Comparator" requires zero uncertainty inside an enumerated world -- the ' +
    'world enumeration is missing an undecidable condition. This is a bug to fix, not a case to ' +
    'paper over with an agreement heuristic.',
  );
}

// THE STRICT INVARIANT. An enumerated world has every unknown pinned, so evaluate()
// must decide -- BOTH what the filter does with the item AND how it styles it. If it
// cannot, the world enumeration is missing a fact, and that must be reported loudly
// rather than silently folded into an agreement bucket.
//
// There is no exemption left for a whole CLASS of item (pattern-items used to have
// one, and that exemption is exactly what let the modelling gap hide) -- only for
// uncertainty this engine has already SURFACED to the user.
function assertPinned(side: string, item: Item, world: Item, outcome: Outcome): void {
  if (causedOnlyByUnevaluatable(outcome.styleUncertainBecause || [])) return;
  if (outcome.visibility === 'uncertain') throw engineBugError(side, item, world, outcome, "'uncertain'");
  if (outcome.styleUncertain) throw engineBugError(side, item, world, outcome, 'an UNPINNED STYLE');
}

// Merges per-item-slice compare() results back into one CompareResult, so a caller
// (the UI) can slice the item set, run compare() per slice with breathing room in
// between, and still end up with EXACTLY the monolithic result -- a golden test pins
// merged == monolithic on both games' real filters.
//
// Sound because every per-call ingredient that is NOT per-item (class pool, fact
// occurrences, representative classes) is a property of the FILTER PAIR alone:
// compare() recomputes the identical values for every slice, and each row depends
// only on its own item plus those pair-level values. The pair-level summary fields
// are therefore identical in every part (asserted below, never assumed) and the
// per-item fields simply concatenate/sum.
export function mergeCompareResults(parts: CompareResult[]): CompareResult {
  if (parts.length === 0) {
    throw new Error(
      'FC.mergeCompareResults: needs at least one part -- merging zero compares would ' +
      'fabricate an empty result for a comparison that never ran.',
    );
  }
  const first = parts[0];
  for (const p of parts) {
    if (
      p.worldClassCount !== first.worldClassCount ||
      p.worldsEvaluated !== first.worldsEvaluated ||
      p.hasExplicitModFactCount !== first.hasExplicitModFactCount ||
      p.baseTypeFactCandidates !== first.baseTypeFactCandidates
    ) {
      throw new Error(
        'FC.mergeCompareResults: parts disagree on pair-level fields -- these results ' +
        'did not come from the same filter pair, refusing to merge them into one answer.',
      );
    }
  }

  const buckets = {} as Buckets;
  for (const name of BUCKET_NAMES) buckets[name] = parts.flatMap((p) => p.buckets[name]);

  const totals: Totals = {
    mineShown: 0, theirsShown: 0, visibilityUnknowable: 0, uncertain: 0, total: 0,
  };
  for (const p of parts) {
    totals.mineShown += p.totals.mineShown;
    totals.theirsShown += p.totals.theirsShown;
    totals.visibilityUnknowable += p.totals.visibilityUnknowable;
    totals.uncertain += p.totals.uncertain;
    totals.total += p.totals.total;
  }

  return {
    rows: parts.flatMap((p) => p.rows),
    buckets,
    totals,
    worldClassCount: first.worldClassCount,
    worldsEvaluated: first.worldsEvaluated,
    hasExplicitModFactCount: first.hasExplicitModFactCount,
    baseTypeFactCandidates: first.baseTypeFactCandidates,
    boundExceededItems: parts.reduce((sum, p) => sum + p.boundExceededItems, 0),
  };
}

export function compare(blocksA: Block[], blocksB: Block[], items: Item[], ctx: Context): CompareResult {
  // The world-class pool and the fact-occurrence list are properties of the FILTER
  // PAIR, not of any one item -- computed once per call, reused by every item.
  const allClasses = new Set<string>();
  collectClassPool(blocksA, allClasses);
  collectClassPool(blocksB, allClasses);
  const classConditions: Condition[] = [];
  collectAllClassConditions(blocksA, classConditions);
  collectAllClassConditions(blocksB, classConditions);
  const reps = representativeClasses(allClasses, classConditions);

  const factOccurrences: FactOccurrence[] = [];
  collectFactOccurrences(blocksA, factOccurrences);
  collectFactOccurrences(blocksB, factOccurrences);
  const hemSignatures = new Set(
    factOccurrences
      .filter((o) => o.cond.keyword === 'HasExplicitMod')
      .map((o) => hasExplicitModKey(o.cond)),
  );

  // PURE PERFORMANCE, AND NOTHING ELSE. If blocksA and blocksB are the identical array,
  // then evaluate(blocksA, w, ctx) and evaluate(blocksB, w, ctx) are the same pure
  // function applied to the same inputs, so reusing the first result for the second is
  // not an approximation of the general path -- it IS the general path, with one
  // redundant call elided. It changes no bucket, no total, and no row.
  //
  // IT MUST NOT DO ANYTHING ELSE. It used to ALSO carry a correctness special-case
  // ("if this is a self-compare and the world came back uncertain, skip the world"),
  // and that quietly made the two paths DISAGREE.
  const selfCompare = blocksA === blocksB;

  const buckets: Buckets = {
    onlyTheirsShows: [], onlyMineShows: [], bothShowDiffer: [],
    bothHideSoundDiffer: [], bothShowSame: [], bothHide: [],
    agreeVisibilityUnknown: [], uncertain: [],
  };

  let boundExceededItems = 0;

  const rows: Row[] = items.map((item) => {
    let boundExceeded = false;
    const worlds = worldsFor(item, reps, factOccurrences, ctx, () => {
      boundExceeded = true;
    });
    if (boundExceeded) boundExceededItems++;

    let sawUncertain = boundExceeded; // exceeding the bound IS reported uncertain, never sampled
    const diffTypesSeen = new Set<WorldVerdict>();
    let sawShowSame = false;
    let sawHide = false;
    let repA: Outcome | null = null;
    let repB: Outcome | null = null;
    let foundDecided = false;

    // VISIBILITY DECIDEDNESS -- tracked per side, SEPARATELY from the bucket. The two
    // are genuinely different questions and conflating them is what made the tool state
    // something false: a row can AGREE in every world (a sound "no difference") while
    // the visibility ITSELF varies between those worlds. The bucket loop below treated
    // `bothShowSame` and `bothHide` worlds as compatible and silently PREFERRED 'show'
    // -- so 556 of the real filter's 944 "Both show, same styling" rows were items
    // NEITHER filter is known to show, while the Uncertain tile read 0.
    //
    // `null` = no evidence yet; `false` = the worlds disagree (or one of them could not
    // decide at all) -> the visibility is NOT knowable.
    const seenVis: { mine: 'show' | 'hide' | null; theirs: 'show' | 'hide' | null } = {
      mine: null,
      theirs: null,
    };
    const visDecided = { mine: !boundExceeded, theirs: !boundExceeded };
    const noteVis = (side: 'mine' | 'theirs', vis: Outcome['visibility']): void => {
      if (vis === 'uncertain') {
        visDecided[side] = false;
        return;
      }
      if (seenVis[side] === null) seenVis[side] = vis;
      else if (seenVis[side] !== vis) visDecided[side] = false;
    };

    // NOTE: every world is visited -- there is no early break. The old loop bailed out
    // as soon as the BUCKET was forced to 'uncertain', which is sound for the bucket but
    // leaves the visibility question half-answered, and the visibility answer is now
    // reported.
    for (const w of worlds || []) {
      // null == the bound was exceeded: nothing was enumerated
      const a = evaluate(blocksA, w, ctx);
      const b = selfCompare ? a : evaluate(blocksB, w, ctx);

      assertPinned('mine', item, w, a);
      assertPinned('theirs', item, w, b);

      noteVis('mine', a.visibility);
      noteVis('theirs', b.visibility);

      if (!foundDecided) {
        repA = a;
        repB = b;
      }

      const wb = classifyWorld(a, b);
      if (!foundDecided && wb !== 'uncertain') {
        repA = a;
        repB = b;
        foundDecided = true;
      }

      // EXHAUSTIVE over WorldVerdict on purpose: adding a bucket must not compile until
      // this loop says what it means for the row.
      switch (wb) {
        case 'uncertain':
          sawUncertain = true;
          break;
        case 'onlyTheirsShows':
        case 'onlyMineShows':
        case 'bothShowDiffer':
        case 'bothHideSoundDiffer':
          diffTypesSeen.add(wb);
          break;
        case 'bothShowSame':
          sawShowSame = true;
          break;
        case 'bothHide':
          sawHide = true;
          break;
        default: {
          const unhandled: never = wb;
          throw new Error('FC.compare: unhandled world verdict ' + String(unhandled));
        }
      }
    }

    // Two different worlds putting the row in two different buckets means the BUCKET
    // itself is not knowable -- and a difference bucket alongside ANY agreement bucket
    // is exactly that.
    if (diffTypesSeen.size > 1) sawUncertain = true;
    if (diffTypesSeen.size >= 1 && (sawShowSame || sawHide)) sawUncertain = true;

    const mineVisibility = visDecided.mine ? seenVis.mine : null;
    const theirsVisibility = visDecided.theirs ? seenVis.theirs : null;
    const visibilityDecided = mineVisibility !== null && theirsVisibility !== null;

    let bucket: Row['bucket'];
    if (sawUncertain) bucket = 'uncertain';
    else if (diffTypesSeen.size === 1) bucket = [...diffTypesSeen][0];
    else if (!sawShowSame && !sawHide) {
      // ZERO EVIDENCE. No world produced ANY verdict about this row. Unreachable today
      // (`worldsFor` always yields at least one world, and exceeding the bound already
      // forces `sawUncertain`), but the SAFE DEFAULT for "no evidence at all" is
      // `uncertain`, never agreement. The else-branch below used to swallow this case
      // and file the row as `agreeVisibilityUnknown` -- "they agree, we just cannot say
      // on what" -- asserted on the strength of nothing whatsoever.
      bucket = 'uncertain';
    } else if (visibilityDecided) {
      bucket = mineVisibility === 'show' ? 'bothShowSame' : 'bothHide';
    } else {
      // The filters AGREE in every world -- that part is sound and is preserved (this is
      // NOT a difference, and NOT `uncertain`) -- but they agree on an outcome that
      // itself varies between worlds, so we cannot say WHAT they agree on. Calling this
      // "both show it" (as the old fallthrough did, by preferring 'show') is a claim the
      // tool cannot back up.
      bucket = 'agreeVisibilityUnknown';
    }

    const row: Row = {
      item, a: repA, b: repB, bucket,
      mineVisibility, theirsVisibility, visibilityDecided,
    };
    buckets[bucket].push(row);
    return row;
  });

  // Per-filter totals for the strictness view. A filter is credited with SHOWING an
  // item only when its visibility is genuinely DECIDED -- the same answer in every
  // enumerated world -- and that answer is 'show'. Deriving these from the agreement
  // buckets instead (the old rule) counted every row where the two filters merely
  // AGREED, including the 556 whose visibility is unknowable, and reported "Yours shows
  // 944" when only 388 were decidably shown.
  let mineShown = 0;
  let theirsShown = 0;
  let visibilityUnknowable = 0;
  for (const r of rows) {
    if (r.mineVisibility === 'show') mineShown++;
    if (r.theirsVisibility === 'show') theirsShown++;
    if (!r.visibilityDecided) visibilityUnknowable++;
  }
  const totals: Totals = {
    mineShown,
    theirsShown,
    visibilityUnknowable,
    uncertain: buckets.uncertain.length,
    total: rows.length,
  };
  return {
    rows,
    buckets,
    totals,
    worldClassCount: allClasses.size, // raw distinct class-pool strings (both shapes, both filters)
    worldsEvaluated: reps.length, // after equivalence-class reduction
    hasExplicitModFactCount: hemSignatures.size,
    // Distinct BaseType condition instances that COULD become a shared world fact for a
    // pattern-item. How many actually do is per-item and per-class-world (evaluator.ts's
    // two substring proofs settle most of them outright).
    baseTypeFactCandidates: new Set(
      factOccurrences
        .filter((o) => o.cond.keyword === 'BaseType')
        .map((o) => baseTypeKey(o.cond)),
    ).size,
    boundExceededItems,
  };
}
