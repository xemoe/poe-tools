// tools/engine/compare.js
//
// FC.compare(blocksA, blocksB, items, ctx) -> { rows, buckets, totals, ... }
//
// THE CENTRAL DESIGN CORRECTION (design doc "5. Comparator — compare in the
// same world, not verdict-vs-verdict"): naively comparing each filter's own
// FC.evaluate() VERDICT throws the answer away, and — worse — comparing each
// filter's UNKNOWNS independently is UNSOUND: two filters that behave in
// exactly opposite ways can both land on 'uncertain' for unrelated reasons and
// be mistaken for agreement. A false "no difference" is the worst failure
// this tool can produce (PROVEN, this task): a filter that shows-if-X-else-
// hides and a filter that hides-if-X-else-shows are total opposites, yet the
// PRE-THIS-TASK comparator bucketed them as `bothHide` (an "both sides are
// uncertain with matching style, so they must agree" rule) because it left
// the X-unknown INSIDE each filter's own evaluation instead of treating it as
// a shared fact about the item.
//
// THE UNIFIED FIX: every unknown (what class is this item? does it have this
// exact mod?) is a fact about the ITEM, identical for both filters — so it is
// pushed OUT of each filter's own evaluation and INTO the shared WORLD. Both
// filters are evaluated under the SAME assumed world, and inside a world both
// sides are FULLY DECIDED (verified, not assumed — see the throw in the main
// loop below), so the comparison is a direct equality of decided outcomes.
// Only when the enumerated worlds genuinely disagree about the comparison
// itself is the row 'uncertain'.
//
// Two dimensions are enumerated per item (design doc "5. Comparator", step 2):
//   - CLASS: item.classCandidates if already resolved (non-null); otherwise
//     one world per representative class string, drawn from EVERY class name
//     mentioned by ANY Class condition in EITHER filter — including the
//     values of bare/substring Class conditions (see collectClassPool below;
//     this is the fix for the second proven bug, "Class 'Map Fragments'
//     'Tablet'  is dead code for every item, always") — plus one sentinel
//     class named nowhere.
//   - HasExplicitMod: each distinct (op, values) condition instance that is
//     REACHABLE for this item under the world's class assignment is an
//     independent boolean fact (see reachableFactKeys below).
//
// There is NO "both uncertain therefore they agree" rule anywhere in this
// file. It does not exist, on purpose (design doc, step 3): within a
// fully-enumerated world nothing is uncertain for a non-pattern item — if
// FC.evaluate ever disagrees, that is a bug in the enumeration (an undecidable
// condition this design failed to account for), and it is reported loudly
// (thrown — see assertPinned), never silently folded into an agreement bucket.
//
// THE FINAL REVIEW FOUND THAT RULE STILL ALIVE IN THE STYLE DIMENSION, and it
// is now dead there too: "both sides' style is unpinned, but their canonical
// styles happen to match, so they agree" is unsound for exactly the same reason
// — the styles match BECAUSE both walks skipped the same ambiguous block. Two
// filters identical except red-vs-blue behind an undecidable condition compared
// as `bothShowSame`. See classifyWorld.
//
// Exactly two things may legitimately leave a side un-pinned:
//   - a PATTERN item's own BaseType-vs-pattern ambiguity (design doc:
//     "genuinely undecidable in principle"), and
//   - a block the parser had to mark `unevaluatable` (a body line this engine
//     cannot read, surfaced to the user in a banner).
// Both are reported honestly as `uncertain`. Everything else throws.
//
// The one narrow OPTIMIZATION is a literal self-comparison (`blocksA ===
// blocksB`): comparing a value to itself is provably never a difference,
// however its own residual ambiguity would eventually resolve, with no heuristic
// involved at all.
window.FC = window.FC || {};
(function (FC) {
  // A class value guaranteed not to collide with any real class name in
  // either filter — represents "some class neither filter ever mentions".
  // Omitting this sentinel world would silently assume an item's real class
  // must be one of the ones the filters happen to talk about.
  const SENTINEL_CLASS = ' __FC_SENTINEL_CLASS__ ';

  const sameStyle = (x, y) => JSON.stringify(x) === JSON.stringify(y);

  // BUG 2 FIX. Collects every class-name STRING named in ANY Class condition
  // — exact `==` OR bare/substring — across every ENABLED block in `blocks`,
  // into the shared `into` Set. This is the CANDIDATE POOL: the set of class
  // strings the world enumeration will actually try assuming an item might
  // be. The pre-fix version harvested only exact `Class ==` values (mirroring
  // itemset.js's classCandidates-resolution convention, which is correct
  // THERE because it is establishing a claimed candidate SET for a specific
  // item from co-occurring BaseType==+Class== evidence — a different
  // question). Reusing that same restriction HERE, for "which class strings
  // should the comparator even try", silently makes any class name that is
  // ONLY EVER mentioned by a bare/substring Class condition permanently
  // unreachable in every world this tool explores.
  //
  // PROVEN on the real filter: 0.5/POE2_0_0_5.filter:4113,
  // `Class "Map Fragments" "Tablet"`, is the ONLY Class condition of either
  // shape anywhere in the file that ever mentions "Map Fragments" or
  // "Tablet" — no exact `Class ==` anywhere else in the file names either
  // string. Under the old harvest, neither string was ever a candidate class,
  // so `cand.includes(v)` (the substring Class check) was false for every
  // enumerated candidate, for every item, always — the rule was dead code.
  // Flipping it Show -> Hide in a copy of the real filter and comparing
  // against the original measured ZERO detected difference. Harvesting the
  // bare condition's own VALUES as literal candidate strings fixes this:
  // "Tablet" becomes a real candidate world, `Class "Map Fragments" "Tablet"`
  // matches it (substring: "Tablet".includes("Tablet")), and the rule is
  // live again — see the regression test in tests.js that pins this exact
  // fix (flip -> non-zero detected difference).
  function collectClassPool(blocks, into) {
    for (const b of blocks) {
      if (!b.enabled) continue;
      for (const c of b.conditions) {
        if (c.keyword === 'Class') for (const v of c.values) into.add(v);
      }
    }
  }

  // Collects every Class condition of EITHER shape (exact or bare/substring)
  // from every enabled block — needed to compute each candidate class
  // string's behavioural SIGNATURE (representativeClasses, below) and, per
  // world, whether a Class-gated block could still fire for a pinned
  // candidate (isBlockReachable, below). This already covered both shapes
  // before this task — Bug 2 was solely in the SOURCE POOL above, never here.
  function collectAllClassConditions(blocks, into) {
    for (const b of blocks) {
      if (!b.enabled) continue;
      for (const c of b.conditions) {
        if (c.keyword === 'Class') into.push(c);
      }
    }
  }

  // PERFORMANCE (measured on the real filter: raw harvested class strings up
  // to ~40, most of them behaviourally interchangeable). The only way a
  // candidate class STRING affects FC.evaluate's computation at all is
  // through Class conditions' own true/false/unknown checks (evaluator.js's
  // `case 'Class'`). So two candidate strings that produce the IDENTICAL
  // true/false/unknown answer against EVERY Class condition present in
  // either filter are, provably, indistinguishable to the evaluator for ANY
  // item — evaluating both is pure duplicated work. Computed once per
  // FC.compare call and shared by every classCandidates:null item.
  function representativeClasses(allClasses, classConditions) {
    const seenSignatures = new Set();
    const reps = [];
    const candidates = [...allClasses, SENTINEL_CLASS];
    for (const cls of candidates) {
      let sig = '';
      for (const c of classConditions) {
        const hit = c.op === '==' ? c.values.includes(cls) : c.values.some(v => cls.includes(v));
        sig += hit ? '1' : '0';
      }
      if (!seenSignatures.has(sig)) { seenSignatures.add(sig); reps.push(cls); }
    }
    return reps;
  }

  // Every HasExplicitMod condition instance in either filter's enabled
  // blocks, alongside the block that carries it (needed to test the OTHER
  // conditions in that block for reachability — see isBlockReachable).
  function collectHasExplicitModOccurrences(blocks, into) {
    for (const b of blocks) {
      if (!b.enabled) continue;
      for (const c of b.conditions) {
        if (c.keyword === 'HasExplicitMod') into.push({ cond: c, block: b });
      }
    }
  }

  // Is `block` still capable of matching `worldItem` under `ctx`, ignoring
  // ONE specific condition (`excludeCond`, its HasExplicitMod condition)?
  // Re-uses FC.matchCondition itself — the exact function FC.evaluate calls
  // — so this can never diverge from the evaluator's own semantics. A
  // sibling condition that is definitely FALSE (Class doesn't match this
  // world's pinned class, Rarity/Corrupted/etc. don't match ctx, ...) rules
  // the whole block out regardless of the HasExplicitMod fact, so there is
  // nothing to enumerate. Treating an 'unknown' sibling as "not ruled out"
  // (i.e. still reachable) is the conservative, SAFE direction: it can only
  // ever cost extra (harmless) worlds, never silently drop a genuinely live
  // one.
  function isBlockReachable(block, excludeCond, worldItem, ctx) {
    for (const c of block.conditions) {
      if (c === excludeCond) continue;
      if (FC.matchCondition(c, worldItem, ctx) === false) return false;
    }
    return true;
  }

  // The reachable HasExplicitMod fact SIGNATURES (see FC.hasExplicitModKey)
  // for one already-class-pinned world. Two occurrences of the identical
  // condition text are ONE fact even if only one of their host blocks is
  // reachable in this particular world (the other occurrence's block simply
  // contributes no new information).
  function reachableFactKeys(occurrences, worldItem, ctx) {
    const keys = [];
    const seen = new Set();
    for (const { cond, block } of occurrences) {
      const key = FC.hasExplicitModKey(cond);
      if (seen.has(key)) continue;
      if (isBlockReachable(block, cond, worldItem, ctx)) { seen.add(key); keys.push(key); }
    }
    return keys;
  }

  // Bound on classes x 2^facts PER ITEM (design doc: "bound the enumeration
  // ... if an item exceeds the bound, report it uncertain and say so — never
  // silently sample"). Generously above anything the real filter produces
  // (measured: at most 1-2 reachable facts per class-world, ~40 class-worlds
  // -> well under three figures) while still catching a genuinely
  // pathological filter rather than hanging or truncating silently.
  const WORLD_BOUND = 4096;

  // Every fully-specified world to evaluate ONE item under: the Cartesian
  // product of the class dimension and, per class-world, the reachable
  // HasExplicitMod fact dimension. `onBoundExceeded` is called (and
  // enumeration stops, never silently truncating mid-way through a partial,
  // unrepresentative set) if the bound would be exceeded.
  function worldsFor(item, reps, hemOccurrences, ctx, onBoundExceeded) {
    const classDims = item.classCandidates ? [item.classCandidates] : reps.map(cls => [cls]);
    const worlds = [];
    for (const classCands of classDims) {
      const base = { name: item.name, isPattern: item.isPattern, classCandidates: classCands };
      const keys = reachableFactKeys(hemOccurrences, base, ctx);
      const combos = 1 << keys.length;
      if (worlds.length + combos > WORLD_BOUND) { onBoundExceeded(); return null; }
      for (let mask = 0; mask < combos; mask++) {
        const facts = {};
        for (let i = 0; i < keys.length; i++) facts[keys[i]] = !!(mask & (1 << i));
        worlds.push({ name: base.name, isPattern: base.isPattern,
                      classCandidates: base.classCandidates, hasExplicitModFacts: facts });
      }
    }
    return worlds;
  }

  // Classifies a SINGLE world's pairing (a = mine, b = theirs). For a
  // non-pattern item both sides are already proven fully pinned by the caller
  // (assertPinned, below) — the only sides that legitimately arrive here
  // un-pinned are a pattern item's BaseType-vs-pattern ambiguity, and a block
  // the parser had to mark `unevaluatable`. Both are reported honestly.
  function classifyWorld(a, b) {
    if (a.visibility === 'uncertain' || b.visibility === 'uncertain') return 'uncertain';

    if (a.visibility !== b.visibility) {
      return a.visibility === 'show' ? 'onlyMineShows' : 'onlyTheirsShows';
    }

    // BOTH HIDE. A hidden item's styling is INVISIBLE IN GAME -- a Hide block's
    // SetFontSize / SetTextColor / MinimapIcon change nothing the player can
    // see, and real Hide blocks carry them extensively. This must be checked
    // BEFORE any style comparison: falling through to `bothShowDiffer` on a
    // hide/hide pair reported items that BOTH FILTERS HIDE under the headline
    // "Both show it, styled differently", and inflated both filters' "shown"
    // totals with them. (PROVEN: changing SetFontSize 40 -> 45 inside one real
    // enabled essence Hide tier put 48 items in `bothShowDiffer`, every one of
    // them hidden by both filters.)
    if (a.visibility === 'hide') return 'bothHide';

    // BOTH SHOW. If either side's canonical style walk SKIPPED an ambiguous
    // block on the way to its decision, its style is not pinned -- and the two
    // sides' canonical styles may then be equal PRECISELY BECAUSE both skipped
    // the same ambiguous block. `sameStyle` proves nothing in that case, so
    // agreement must never be concluded from it. (This is structurally the same
    // unsound "both uncertain therefore they agree" rule already deleted for
    // visibility -- it survived one more round here, in the style dimension:
    // two filters identical except red-vs-blue behind an undecidable condition
    // compared as `bothShowSame`.)
    if (a.styleUncertain || b.styleUncertain) return 'uncertain';

    return sameStyle(a.style, b.style) ? 'bothShowSame' : 'bothShowDiffer';
  }

  // An `unevaluatable` block is a line the parser told the user, in a banner,
  // that it could not read. The uncertainty it causes is HONEST and SURFACED --
  // it is not a hole in this comparator's world enumeration, so it must not
  // trip the engine-bug backstop below. Any OTHER residual unknown inside a
  // fully-pinned world IS such a hole.
  const causedOnlyByUnevaluatable = (conds) =>
    conds.length > 0 && conds.every(c => c && c.unevaluatable);

  function engineBugError(side, item, world, outcome, what) {
    return new Error(
      'FC.compare internal invariant violated: FC.evaluate returned ' + what + ' for the ' +
      side + ' filter on a NON-PATTERN item ("' + item.name + '") inside a world this ' +
      'comparator believes is fully pinned -- classCandidates ' +
      JSON.stringify(world.classCandidates) + ', hasExplicitModFacts ' +
      JSON.stringify(world.hasExplicitModFacts) + '. because: ' +
      JSON.stringify((outcome.styleUncertainBecause || []).map(c => c.keyword + '@' + c.line)) + '. ' +
      'Design doc "5. Comparator" requires zero uncertainty inside an enumerated world for a ' +
      'non-pattern item -- the world enumeration is missing an undecidable condition. This is a ' +
      'bug to fix, not a case to paper over with an agreement heuristic.'
    );
  }

  // THE STRICT INVARIANT (design doc "5. Comparator", step 2), extended by the
  // final review to cover STYLE as well as visibility. A non-pattern item's
  // world has every unknown pinned, so FC.evaluate must decide -- BOTH what the
  // filter does with the item AND how it styles it. If it cannot, the world
  // enumeration is missing a fact, and that must be reported loudly rather than
  // silently folded into an agreement bucket.
  //
  // MEASURED across all 23,232 non-pattern worlds of the real filter's
  // self-comparison: `styleUncertain` is true ZERO times. `!isPattern =>
  // !styleUncertain` is therefore a sound invariant on real input, and asserting
  // it costs nothing -- while catching the next BaseArmour-shaped hole (a valid
  // keyword the enumeration forgot) at the source instead of one layer down,
  // where it can only manifest as a fabricated "they agree".
  function assertPinned(side, item, world, outcome) {
    if (world.isPattern) return;
    if (causedOnlyByUnevaluatable(outcome.styleUncertainBecause || [])) return;
    if (outcome.visibility === 'uncertain') throw engineBugError(side, item, world, outcome, "'uncertain'");
    if (outcome.styleUncertain) throw engineBugError(side, item, world, outcome, 'an UNPINNED STYLE');
  }

  const DIFF_BUCKETS = new Set(['onlyTheirsShows', 'onlyMineShows', 'bothShowDiffer']);

  FC.compare = function (blocksA, blocksB, items, ctx) {
    // The world-class pool and the HasExplicitMod occurrence list are
    // properties of the FILTER PAIR, not of any one item — computed once per
    // call, reused by every item.
    const allClasses = new Set();
    collectClassPool(blocksA, allClasses);
    collectClassPool(blocksB, allClasses);
    const classConditions = [];
    collectAllClassConditions(blocksA, classConditions);
    collectAllClassConditions(blocksB, classConditions);
    const reps = representativeClasses(allClasses, classConditions);

    const hemOccurrences = [];
    collectHasExplicitModOccurrences(blocksA, hemOccurrences);
    collectHasExplicitModOccurrences(blocksB, hemOccurrences);
    const hemSignatures = new Set(hemOccurrences.map(o => FC.hasExplicitModKey(o.cond)));

    // Loading the SAME filter into both slots (the acceptance test) lets us
    // prove agreement WITHOUT even calling FC.evaluate twice: if blocksA and
    // blocksB are the identical array, evaluate(blocksA, w, ctx) and
    // evaluate(blocksB, w, ctx) are, by construction, the same computation on
    // the same input.
    const selfCompare = (blocksA === blocksB);

    const buckets = { onlyTheirsShows: [], onlyMineShows: [], bothShowDiffer: [],
                      bothShowSame: [], bothHide: [], agreeVisibilityUnknown: [], uncertain: [] };

    let boundExceededItems = 0;

    const rows = items.map(item => {
      let boundExceeded = false;
      const worlds = worldsFor(item, reps, hemOccurrences, ctx, () => { boundExceeded = true; });
      if (boundExceeded) boundExceededItems++;

      let sawUncertain = boundExceeded;   // exceeding the bound IS reported uncertain, never sampled
      const diffTypesSeen = new Set();
      let sawShowSame = false, sawHide = false;
      let repA = null, repB = null, foundDecided = false;

      // VISIBILITY DECIDEDNESS -- tracked per side, SEPARATELY from the bucket.
      // The two are genuinely different questions and conflating them is what
      // made the tool state something false: a row can AGREE in every world (a
      // sound "no difference") while the visibility ITSELF varies between those
      // worlds. The bucket loop below treated `bothShowSame` and `bothHide`
      // worlds as compatible and silently PREFERRED 'show' -- so 556 of the real
      // filter's 944 "Both show, same styling" rows were items NEITHER filter is
      // known to show, while the Uncertain tile read 0. The comparison was
      // sound; the LABEL and the TOTALS were not.
      //
      // `null` = no evidence yet; `false` = the worlds disagree (or one of them
      // could not decide at all) -> the visibility is NOT knowable.
      const seenVis = { mine: null, theirs: null };
      const visDecided = { mine: !boundExceeded, theirs: !boundExceeded };
      const noteVis = (side, vis) => {
        if (vis === 'uncertain') { visDecided[side] = false; return; }
        if (seenVis[side] === null) seenVis[side] = vis;
        else if (seenVis[side] !== vis) visDecided[side] = false;
      };

      // NOTE: every world is visited -- there is no early break. The old loop
      // bailed out as soon as the BUCKET was forced to 'uncertain', which is
      // sound for the bucket but leaves the visibility question half-answered,
      // and the visibility answer is now reported. On the real filter this costs
      // nothing measurable: the acceptance run has zero uncertain rows, so zero
      // rows ever took the old early exit.
      for (const w of (worlds || [])) {   // null == the bound was exceeded: nothing was enumerated
        const a = FC.evaluate(blocksA, w, ctx);
        const b = selfCompare ? a : FC.evaluate(blocksB, w, ctx);

        assertPinned('mine', item, w, a);
        assertPinned('theirs', item, w, b);

        noteVis('mine', a.visibility);
        noteVis('theirs', b.visibility);

        if (!foundDecided) { repA = a; repB = b; }

        if (selfCompare && a.visibility === 'uncertain') {
          // Only reachable for a PATTERN item, or one whose block the parser
          // marked unevaluatable: a === b LITERALLY (the same evaluate() call
          // was reused for both sides), so this world is PROVABLY no difference,
          // however its own residual ambiguity would eventually resolve -- not a
          // heuristic, just recognising that a value equals itself. It supplies
          // no visibility evidence (noteVis already recorded that above), and no
          // bucket evidence either.
          continue;
        }

        const wb = classifyWorld(a, b);
        if (!foundDecided && wb !== 'uncertain') { repA = a; repB = b; foundDecided = true; }

        if (wb === 'uncertain') sawUncertain = true;
        else if (DIFF_BUCKETS.has(wb)) diffTypesSeen.add(wb);
        else if (wb === 'bothShowSame') sawShowSame = true;
        else sawHide = true;   // bothHide
      }

      // Two different worlds putting the row in two different buckets means the
      // BUCKET itself is not knowable -- and a difference bucket alongside ANY
      // agreement bucket is exactly that.
      if (diffTypesSeen.size > 1) sawUncertain = true;
      if (diffTypesSeen.size >= 1 && (sawShowSame || sawHide)) sawUncertain = true;

      const mineVisibility   = visDecided.mine   ? seenVis.mine   : null;
      const theirsVisibility = visDecided.theirs ? seenVis.theirs : null;
      const visibilityDecided = mineVisibility !== null && theirsVisibility !== null;

      let bucket;
      if (sawUncertain) bucket = 'uncertain';
      else if (diffTypesSeen.size === 1) bucket = [...diffTypesSeen][0];
      else if (visibilityDecided && (sawShowSame || sawHide)) {
        bucket = mineVisibility === 'show' ? 'bothShowSame' : 'bothHide';
      } else {
        // The filters AGREE in every world -- that part is sound and is
        // preserved (this is NOT a difference, and NOT `uncertain`) -- but they
        // agree on an outcome that itself varies between worlds, so we cannot
        // say WHAT they agree on. Calling this "both show it" (as the old
        // fallthrough did, by preferring 'show', or by defaulting to 'bothHide'
        // when no world supplied evidence at all) is a claim the tool cannot
        // back up.
        bucket = 'agreeVisibilityUnknown';
      }

      const row = { item, a: repA, b: repB, bucket,
                    mineVisibility, theirsVisibility, visibilityDecided };
      buckets[bucket].push(row);
      return row;
    });

    // Per-filter totals for the strictness view. A filter is credited with
    // SHOWING an item only when its visibility is genuinely DECIDED -- the same
    // answer in every enumerated world -- and that answer is 'show'. Deriving
    // these from the agreement buckets instead (the old rule) counted every row
    // where the two filters merely AGREED, including the 556 whose visibility is
    // unknowable, and reported "Yours shows 944" when only 388 were decidably
    // shown.
    let mineShown = 0, theirsShown = 0, visibilityUnknowable = 0;
    for (const r of rows) {
      if (r.mineVisibility === 'show') mineShown++;
      if (r.theirsVisibility === 'show') theirsShown++;
      if (!r.visibilityDecided) visibilityUnknowable++;
    }
    const totals = {
      mineShown, theirsShown, visibilityUnknowable,
      uncertain: buckets.uncertain.length,
      total:     rows.length,
    };
    return {
      rows, buckets, totals,
      worldClassCount: allClasses.size,        // raw distinct class-pool strings (both shapes, both filters)
      worldsEvaluated: reps.length,             // after equivalence-class reduction
      hasExplicitModFactCount: hemSignatures.size,
      boundExceededItems,
    };
  };
})(window.FC);
