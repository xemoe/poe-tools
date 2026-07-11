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
// Three dimensions are enumerated per item (design doc "5. Comparator", step 2):
//   - CLASS: item.classCandidates if already resolved (non-null); otherwise
//     one world per representative class string, drawn from EVERY class name
//     mentioned by ANY Class condition in EITHER filter — including the
//     values of bare/substring Class conditions (see collectClassPool below;
//     this is the fix for the second proven bug, "Class 'Map Fragments'
//     'Tablet'  is dead code for every item, always") — plus one sentinel
//     class named nowhere.
//   - HasExplicitMod: each distinct (op, values) condition instance that is
//     REACHABLE for this item under the world's class assignment is an
//     independent boolean fact (see reachableFacts below).
//   - BaseType-vs-PATTERN-ITEM: likewise. THIS THIRD DIMENSION IS THE FIX FOR
//     THE MODELLING GAP THIS FILE'S OWN PRINCIPLE ALREADY IMPLIED. "Does this
//     pattern-item match this BaseType condition?" is a FACT ABOUT THE ITEM —
//     the same fact for both filters, exactly like class and HasExplicitMod —
//     but it was left as an intra-filter unknown. The consequence: two
//     IDENTICAL filters could not prove they agreed on a pattern-item, and the
//     real filter's 6 pattern-items ('Legacy of', the three Uncut gems,
//     'Medium', 'Colossal') sat permanently in `uncertain` — a noise floor
//     under EVERY real comparison, so a comment-only edit "differed" in 6 rows.
//     Most instances are settled outright by evaluator.js's two substring
//     PROOFS; only what survives them is enumerated.
//
// There is NO "both uncertain therefore they agree" rule anywhere in this
// file. It does not exist, on purpose (design doc, step 3): within a
// fully-enumerated world nothing is uncertain FOR ANY ITEM — pattern-items
// included, as of this task — and if FC.evaluate ever disagrees, that is a bug
// in the enumeration (an undecidable condition this design failed to account
// for), and it is reported loudly (thrown — see assertPinned), never silently
// folded into an agreement bucket.
//
// THE FINAL REVIEW FOUND THAT RULE STILL ALIVE IN THE STYLE DIMENSION, and it
// is now dead there too: "both sides' style is unpinned, but their canonical
// styles happen to match, so they agree" is unsound for exactly the same reason
// — the styles match BECAUSE both walks skipped the same ambiguous block. Two
// filters identical except red-vs-blue behind an undecidable condition compared
// as `bothShowSame`. See classifyWorld.
//
// Exactly ONE thing may still legitimately leave a side un-pinned: a block the
// parser had to mark `unevaluatable` (a body line this engine cannot read,
// surfaced to the user in a banner). That is reported honestly as `uncertain`.
// Everything else throws. The old second exemption — "a PATTERN item's own
// BaseType-vs-pattern ambiguity" — is gone, because that ambiguity is a shared
// world fact now, not an intra-filter unknown.
//
// AND A HIDDEN ITEM IS NOT SILENT. The fix that (correctly) stopped comparing a
// hidden item's VISUAL style went one field too far: it discarded the WHOLE style
// object, and `disableDropSound` is AUDIBLE — the player hears (or does not hear)
// a hidden item land whether or not its label is drawn. All 9 of the real filter's
// active `DisableDropSound True` lines sit on enabled Hide blocks, so the ONLY
// place that directive can matter is exactly the place the comparator had gone
// deaf. See classifyWorld and the `bothHideSoundDiffer` bucket.
//
// `blocksA === blocksB` remains ONLY as a PURE PERFORMANCE optimisation (elide
// the second, provably identical FC.evaluate call). It is no longer allowed to
// influence a single bucket: a golden test pins the shortcut path and the
// general path to IDENTICAL results on the real filter.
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

  // THE TWO SHARED-FACT DIMENSIONS. A condition of one of these keywords is
  // the only kind FC.evaluate can still answer 'unknown' for once the world's
  // class is pinned — i.e. the only kind that needs enumerating:
  //
  //   HasExplicitMod — "does this item carry these mods?" No mod data exists.
  //   BaseType       — ONLY when asked of a PATTERN-item ("does this item's
  //                    real, unseen name contain this substring?"). For a
  //                    normal item BaseType is decided by the name, and for a
  //                    pattern-item most instances are PROVEN true or false by
  //                    evaluator.js's two substring proofs; whatever survives
  //                    is a genuine fact. THIS DIMENSION IS THE FIX: it was
  //                    left as an intra-filter unknown, so two IDENTICAL
  //                    filters could not prove they agreed on a pattern-item
  //                    and the real filter's 6 pattern-items sat permanently
  //                    in `uncertain` — a noise floor under every comparison,
  //                    which the headline acceptance test only ever dodged via
  //                    the `blocksA === blocksB` reference-identity shortcut.
  //
  // Both are FACTS ABOUT THE ITEM — the same fact for both filters — which is
  // precisely the design's rule for what belongs in the shared world rather
  // than inside one filter's own evaluation.
  const FACT_KEYWORDS = new Set(['HasExplicitMod', 'BaseType']);

  // The canonical key identifying "the same fact" for a condition instance,
  // and the item field the evaluator reads that fact back out of. Keeping the
  // two maps separate (rather than one merged bag) means a HasExplicitMod key
  // and a BaseType key can never collide, and the pre-existing
  // `hasExplicitModFacts` contract is untouched.
  const factKey  = (c) => c.keyword === 'BaseType' ? FC.baseTypeKey(c) : FC.hasExplicitModKey(c);
  const factSlot = (c) => c.keyword === 'BaseType' ? 'baseTypeFacts'   : 'hasExplicitModFacts';

  // Every candidate-fact condition instance in either filter's enabled blocks,
  // alongside the block that carries it (needed to test the OTHER conditions
  // in that block for reachability — see isBlockReachable).
  function collectFactOccurrences(blocks, into) {
    for (const b of blocks) {
      if (!b.enabled) continue;
      for (const c of b.conditions) {
        if (FACT_KEYWORDS.has(c.keyword)) into.push({ cond: c, block: b });
      }
    }
  }

  // Is `block` still capable of matching `worldItem` under `ctx`, ignoring
  // ONE specific condition (`excludeCond`, its candidate-fact condition)?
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

  // The LIVE FACTS for one already-class-pinned world: the condition instances
  // that are (a) still genuinely UNDECIDABLE for this item and (b) REACHABLE.
  //
  // (a) is asked of FC.matchCondition itself, against a probe item carrying NO
  //     facts at all — so the answer is exactly "would FC.evaluate have to say
  //     'unknown' here?". This is what keeps the fact set MINIMAL and keeps
  //     this function honest: a BaseType condition a normal item decides by
  //     name, or that evaluator.js's two substring proofs settle outright for
  //     this pattern-item, is NOT a fact and is never enumerated. (On the real
  //     filter that is what collapses ~118 distinct BaseType instances down to
  //     the ≤9 genuinely-open ones per pattern-item, per class-world.)
  //
  // (b) a fact sitting only in blocks that CANNOT fire in this world (a
  //     definitely-false sibling condition rules them out) changes nothing, so
  //     enumerating it would only double the work for identical answers. This
  //     is sound in both directions: pinning a fact can only ever turn an
  //     'unknown' into true/false, never turn a definite FALSE sibling true,
  //     so a block ruled out in the probe stays ruled out in every world it
  //     spawns — and a block ruled out never contributes its unknowns to
  //     FC.evaluate at all (a block matches iff ALL its conditions do, and the
  //     false sibling short-circuits first).
  //
  // Two occurrences of the identical condition text are ONE fact; the key is
  // live if ANY of its host blocks is reachable.
  //
  // THE DEDUPE KEY IS `slot + '|' + key`, NOT the bare key. The two fact
  // dimensions live in SEPARATE item slots (`hasExplicitModFacts` /
  // `baseTypeFacts`) precisely so a HasExplicitMod key and a BaseType key can
  // never be conflated -- but `seen` was keyed on the bare key alone, silently
  // re-merging the two namespaces here. Both key shapes are `op + '|' + values`
  // (FC.hasExplicitModKey / FC.baseTypeKey), so they genuinely can collide: a
  // `HasExplicitMod "Liquid "` and a bare `BaseType "Liquid "` both key to
  // `null|Liquid `, and whichever came second was skipped as "already seen" and
  // NEVER ENUMERATED -- an unpinned fact left inside a world the comparator
  // believes is fully pinned. It fails LOUDLY today (assertPinned throws) rather
  // than fabricating an agreement, but a fact this file's own design says is
  // shared must not go missing at all.
  function reachableFacts(occurrences, worldItem, ctx) {
    const facts = [];
    const seen = new Set();
    for (const { cond, block } of occurrences) {
      if (FC.matchCondition(cond, worldItem, ctx) !== 'unknown') continue;   // provably decided: not a fact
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

  // Bound on classes x 2^facts PER ITEM (design doc: "bound the enumeration
  // ... if an item exceeds the bound, report it uncertain and say so — never
  // silently sample"). Generously above anything the real filter produces
  // (measured, WITH the pattern-item BaseType dimension now included: the
  // worst pattern-item, "Legacy of", enumerates 1600 worlds across 29
  // representative class-worlds, at most 9 live facts in any one of them)
  // while still catching a genuinely pathological filter rather than hanging
  // or truncating silently.
  const WORLD_BOUND = 4096;

  // `1 << n` is a 32-BIT signed shift: at n = 31 it goes NEGATIVE, so a naive
  // `worlds.length + combos > WORLD_BOUND` would read as FALSE and the mask
  // loop would then run ZERO times — silently producing an EMPTY world set and
  // an item "compared" against nothing at all. Refuse long before that.
  const MAX_FACT_BITS = 20;

  // Every fully-specified world to evaluate ONE item under: the Cartesian
  // product of the class dimension and, per class-world, the live-fact
  // dimension. `onBoundExceeded` is called (and enumeration stops, never
  // silently truncating mid-way through a partial, unrepresentative set) if
  // the bound would be exceeded.
  function worldsFor(item, reps, factOccurrences, ctx, onBoundExceeded) {
    const classDims = item.classCandidates ? [item.classCandidates] : reps.map(cls => [cls]);
    const worlds = [];
    for (const classCands of classDims) {
      const base = { name: item.name, isPattern: item.isPattern, classCandidates: classCands };
      const facts = reachableFacts(factOccurrences, base, ctx);
      if (facts.length > MAX_FACT_BITS) { onBoundExceeded(); return null; }
      const combos = 1 << facts.length;
      if (worlds.length + combos > WORLD_BOUND) { onBoundExceeded(); return null; }
      for (let mask = 0; mask < combos; mask++) {
        const world = { name: base.name, isPattern: base.isPattern,
                        classCandidates: base.classCandidates,
                        hasExplicitModFacts: {}, baseTypeFacts: {} };
        for (let i = 0; i < facts.length; i++) {
          world[facts[i].slot][facts[i].key] = !!(mask & (1 << i));
        }
        worlds.push(world);
      }
    }
    return worlds;
  }

  // Classifies a SINGLE world's pairing (a = mine, b = theirs). BOTH sides are
  // already proven fully pinned by the caller (assertPinned, below) — pattern
  // items included, now that their BaseType facts are enumerated in the shared
  // world. The ONE thing that may still legitimately arrive here un-pinned is a
  // block the parser had to mark `unevaluatable` (a body line this engine
  // cannot read, which we told the user about in a banner). That is reported
  // honestly as `uncertain`.
  function classifyWorld(a, b) {
    if (a.visibility === 'uncertain' || b.visibility === 'uncertain') return 'uncertain';

    if (a.visibility !== b.visibility) {
      return a.visibility === 'show' ? 'onlyMineShows' : 'onlyTheirsShows';
    }

    // THE STYLE-PINNEDNESS GUARD, AND IT GUARDS *BOTH* SAME-VISIBILITY BRANCHES.
    //
    // If either side's canonical style walk SKIPPED an ambiguous block on the way
    // to its decision, its style is not pinned -- and the two sides' canonical
    // styles may then be equal PRECISELY BECAUSE both skipped the same ambiguous
    // block. Equality proves nothing in that case, so agreement must never be
    // concluded from it. (Structurally the same unsound "both uncertain therefore
    // they agree" rule already deleted for visibility -- it survived one more
    // round in the style dimension: two filters identical except red-vs-blue
    // behind an undecidable condition compared as `bothShowSame`.)
    //
    // IT USED TO SIT BELOW THE hide/hide RETURN, WHICH JUMPED STRAIGHT OVER IT.
    // That was harmless only while a hidden item's style was discarded WHOLESALE,
    // and it stops being harmless the moment ONE field of that style is compared
    // (below): an UNPINNED `disableDropSound` must not be asserted equal either.
    // So the guard moves ABOVE the split and now covers every same-visibility
    // pairing, hide/hide included.
    if (a.styleUncertain || b.styleUncertain) return 'uncertain';

    // BOTH HIDE. A hidden item's VISUAL styling is INVISIBLE IN GAME -- a Hide
    // block's SetFontSize / SetTextColor / MinimapIcon / PlayEffect change nothing
    // the player can SEE, and real Hide blocks carry them extensively. Comparing
    // them fell through to `bothShowDiffer`, which reported items BOTH FILTERS
    // HIDE under the headline "Both show it, styled differently" and inflated both
    // filters' "shown" totals with them. (PROVEN: SetFontSize 40 -> 45 inside one
    // real enabled essence Hide tier put 48 items in `bothShowDiffer`, every one
    // of them hidden by both filters.)
    //
    // BUT ONE FIELD OF THAT STYLE IS NOT VISUAL. IT IS AUDIBLE, AND IT SURVIVES
    // HIDING: `DisableDropSound` silences the *thud* a dropped item makes as it
    // lands, which the player HEARS whether or not its label is ever drawn.
    // Silencing the drop sound of hidden trash is the directive's entire purpose,
    // and the real filter proves it -- ALL NINE of its active `DisableDropSound
    // True` lines sit on enabled HIDE blocks (L1919, 2258, 3318, 4347, 4357, 4367,
    // 4377, 4387, 5154) and nowhere else.
    //
    // Returning 'bothHide' unconditionally therefore DISCARDED a genuine, audible
    // difference. PROVEN: deleting all 9 of those lines from an in-memory copy of
    // the real filter and comparing it against the original produced buckets
    // BIT-IDENTICAL to the unmodified control -- ZERO behavioural differences
    // reported -- while 8 hidden items (7 Charms + Arcanist's Etcher) genuinely
    // changed their audible drop sound. The engine COMPUTED that difference (it is
    // right there in row.a.style.disableDropSound vs row.b.style.disableDropSound)
    // and then threw it away. The RULE diff spoke (changed: 8); the BEHAVIOURAL
    // diff -- and with it the design doc's headline question 2, "how does each
    // filter style AND SOUND the same item" -- said nothing at all.
    //
    // So exactly the one AUDIBLE field is compared here, and nothing else. A
    // hide/hide pair differing only in VISUAL styling still collapses to
    // `bothHide`, as it must. A real drop-sound difference gets its own honest
    // bucket -- `bothHideSoundDiffer`, "both hide it, but only one silences the
    // drop sound" -- which is a DIFFERENCE (see DIFF_BUCKETS) and is rendered as
    // one. It is emphatically NOT "both show it, styled differently": neither
    // filter shows it.
    if (a.visibility === 'hide') {
      return !!a.style.disableDropSound === !!b.style.disableDropSound
        ? 'bothHide'
        : 'bothHideSoundDiffer';
    }

    // BOTH SHOW. Every field counts, and `sameStyle` already covers the audible
    // ones (sound, builtinSound, disableDropSound) alongside the visual ones.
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
      side + ' filter on item "' + item.name + '"' + (world.isPattern ? ' (a pattern-item)' : '') +
      ' inside a world this comparator believes is fully pinned -- classCandidates ' +
      JSON.stringify(world.classCandidates) + ', hasExplicitModFacts ' +
      JSON.stringify(world.hasExplicitModFacts) + ', baseTypeFacts ' +
      JSON.stringify(world.baseTypeFacts) + '. because: ' +
      JSON.stringify((outcome.styleUncertainBecause || []).map(c => c.keyword + '@' + c.line)) + '. ' +
      'Design doc "5. Comparator" requires zero uncertainty inside an enumerated world -- the ' +
      'world enumeration is missing an undecidable condition. This is a bug to fix, not a case to ' +
      'paper over with an agreement heuristic.'
    );
  }

  // THE STRICT INVARIANT (design doc "5. Comparator", step 2), extended by the
  // final review to cover STYLE as well as visibility. An enumerated world has
  // every unknown pinned, so FC.evaluate must decide -- BOTH what the filter
  // does with the item AND how it styles it. If it cannot, the world
  // enumeration is missing a fact, and that must be reported loudly rather than
  // silently folded into an agreement bucket.
  //
  // EXTENDED AGAIN (this task) TO COVER PATTERN-ITEMS. It used to bail out on
  // `world.isPattern` -- the exemption that let the modelling gap hide: a
  // pattern-item's BaseType ambiguity was never enumerated, so its worlds came
  // back 'uncertain' and the assert simply looked away. Now that pattern-item
  // BaseType matching IS a shared world fact, a pattern-item is as fully pinned
  // as any other item and gets held to the same standard. There is no exemption
  // left for a whole CLASS of item -- only for uncertainty this engine has
  // already SURFACED to the user (below).
  //
  // MEASURED after the fix, across every world of the real filter's
  // self-comparison (pattern-items included): `styleUncertain` is true ZERO
  // times, and `visibility === 'uncertain'` ZERO times. The invariant is sound
  // on real input and costs nothing -- while catching the next BaseArmour-shaped
  // hole (a valid keyword the enumeration forgot) at the source instead of one
  // layer down, where it can only manifest as a fabricated "they agree".
  function assertPinned(side, item, world, outcome) {
    // An `unevaluatable` block is a line the parser TOLD THE USER, in a banner,
    // that it could not read. That uncertainty is honest and surfaced -- it is
    // not a hole in this comparator's world enumeration. Any OTHER residual
    // unknown inside a fully-pinned world IS such a hole.
    if (causedOnlyByUnevaluatable(outcome.styleUncertainBecause || [])) return;
    if (outcome.visibility === 'uncertain') throw engineBugError(side, item, world, outcome, "'uncertain'");
    if (outcome.styleUncertain) throw engineBugError(side, item, world, outcome, 'an UNPINNED STYLE');
  }

  // The buckets that mean "these two filters DO something different to this item".
  // `bothHideSoundDiffer` belongs here: both filters hide the item, so nothing is
  // drawn -- but one of them silences the drop *thud* and the other does not, and
  // the player hears that. Membership here is what makes a drop-sound difference
  // behave like every other difference: it can never be quietly averaged together
  // with an agreement world (a difference in one world plus agreement in another
  // forces the row `uncertain`, below), and it is surfaced in the UI's Differences
  // view rather than filed away under "no difference".
  const DIFF_BUCKETS = new Set(['onlyTheirsShows', 'onlyMineShows', 'bothShowDiffer',
                                'bothHideSoundDiffer']);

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

    const factOccurrences = [];
    collectFactOccurrences(blocksA, factOccurrences);
    collectFactOccurrences(blocksB, factOccurrences);
    const hemSignatures = new Set(
      factOccurrences.filter(o => o.cond.keyword === 'HasExplicitMod')
                     .map(o => FC.hasExplicitModKey(o.cond)));

    // PURE PERFORMANCE, AND NOTHING ELSE. If blocksA and blocksB are the
    // identical array, then FC.evaluate(blocksA, w, ctx) and
    // FC.evaluate(blocksB, w, ctx) are the same pure function applied to the
    // same inputs, so reusing the first result for the second is not an
    // approximation of the general path -- it IS the general path, with one
    // redundant call elided. It changes no bucket, no total, and no row.
    //
    // IT MUST NOT DO ANYTHING ELSE. It used to ALSO carry a correctness
    // special-case ("if this is a self-compare and the world came back
    // uncertain, skip the world"), and that quietly made the two paths
    // DISAGREE: the real filter self-compared via the shortcut reported 0
    // uncertain, while the SAME filter compared against a SEPARATE PARSE of
    // the same bytes reported 6 -- the pattern-items. The headline acceptance
    // test was passing only because it happened to pass the same array twice;
    // it proved nothing about the path a real user takes (two files, always
    // two separate parses), and would have passed even if the comparator were
    // completely broken for distinct inputs. The special-case is DELETED, the
    // modelling gap it was hiding is FIXED (pattern-item BaseType facts are
    // enumerated in the shared world), and a golden test now pins the two
    // paths to identical buckets on the real filter.
    const selfCompare = (blocksA === blocksB);

    const buckets = { onlyTheirsShows: [], onlyMineShows: [], bothShowDiffer: [],
                      bothHideSoundDiffer: [], bothShowSame: [], bothHide: [],
                      agreeVisibilityUnknown: [], uncertain: [] };

    let boundExceededItems = 0;

    const rows = items.map(item => {
      let boundExceeded = false;
      const worlds = worldsFor(item, reps, factOccurrences, ctx, () => { boundExceeded = true; });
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
      else if (!sawShowSame && !sawHide) {
        // ZERO EVIDENCE. No world produced ANY verdict about this row -- not one
        // agreement, not one difference, not even an 'uncertain'. Unreachable
        // today (`worldsFor` always yields at least one world, and exceeding the
        // bound already forces `sawUncertain`), but the SAFE DEFAULT for "no
        // evidence at all" is `uncertain`, never agreement. The else-branch below
        // used to swallow this case and file the row as `agreeVisibilityUnknown`
        // -- "they agree, we just cannot say on what" -- asserted on the strength
        // of nothing whatsoever. That is the same shape as the `1 << 32` wrap:
        // an empty world set fabricating a confident "no difference".
        bucket = 'uncertain';
      }
      else if (visibilityDecided) {
        bucket = mineVisibility === 'show' ? 'bothShowSame' : 'bothHide';
      } else {
        // The filters AGREE in every world -- that part is sound and is
        // preserved (this is NOT a difference, and NOT `uncertain`) -- but they
        // agree on an outcome that itself varies between worlds, so we cannot
        // say WHAT they agree on. Calling this "both show it" (as the old
        // fallthrough did, by preferring 'show') is a claim the tool cannot back
        // up. Reaching this branch now requires REAL evidence of agreement from
        // at least one world (see the zero-evidence guard above).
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
      // Distinct BaseType condition instances that COULD become a shared world
      // fact for a pattern-item. How many actually do is per-item and per-class-
      // world (evaluator.js's two substring proofs settle most of them outright).
      baseTypeFactCandidates: new Set(
        factOccurrences.filter(o => o.cond.keyword === 'BaseType')
                       .map(o => FC.baseTypeKey(o.cond))).size,
      boundExceededItems,
    };
  };
})(window.FC);
