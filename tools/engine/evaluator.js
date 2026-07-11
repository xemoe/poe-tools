// tools/engine/evaluator.js
window.FC = window.FC || {};
(function (FC) {
  // Genuinely undecidable from a base name plus the user-settable Context — no
  // mod data, no physical dimensions, no base defence table. Never guess at
  // these: they always resolve 'unknown' UNLESS a caller pins a specific
  // instance via the item (see HasExplicitMod below).
  //
  // IMPORTANT (design doc "3. Context", commit 4b5baf9): the boolean item-states
  // TwiceCorrupted, Mirrored, Identified, AnyEnchantment and WaystoneTier are
  // NOT in this set. They used to be, and that was measured to destroy the
  // tool: with TwiceCorrupted undecidable, a single early rule with no
  // Class/BaseType restriction at all ("TwiceCorrupted True" + "Rarity Rare",
  // 0.5/POE2_0_0_5.filter:424-426) "might match" every Rare item and poisoned
  // 1117 of 1170 items (95.5%) to 'uncertain'. These five are context, not
  // unknowns — evaluated below from ctx.twiceCorrupted / ctx.mirrored /
  // ctx.identified / ctx.enchanted / ctx.waystoneTier.
  //
  // AMENDED (design doc "5. Comparator", this task — the fix for the CRITICAL
  // false-negative "Class 'Map Fragments' 'Tablet'  (L4113) is dead code for
  // every item, always" bug): AlwaysShow, UnidentifiedItemTier, GemLevel,
  // DropLevel, Width, Height, IsVaalUnique and HasVaalUniqueMod used to be
  // here too. Leaving them undecidable was exactly the TwiceCorrupted failure
  // mode again: `AlwaysShow True` (0.5/POE2_0_0_5.filter:1890) sits in a block
  // gated only by Rarity + a 21-class equipment allowlist — as an unknown it
  // poisoned EVERY equipment item. They are pinnable item states the user (or
  // the comparator's world enumeration) can set, exactly like TwiceCorrupted —
  // moved to Context below and given default values.
  //
  // After this amendment, the ONLY genuinely undecidable conditions left are:
  //   - HasExplicitMod: a real per-item mod fact (no mod data exists to settle
  //     it from a base name) — but NOT blanket-unknown any more either. A
  //     caller that has independently pinned a specific instance's truth value
  //     (compare.js's per-world HasExplicitMod fact enumeration, keyed by
  //     `FC.hasExplicitModKey`) gets that pinned answer; only an UNPINNED
  //     instance still resolves 'unknown'. This mirrors exactly how Class and
  //     BaseType already consult `item.classCandidates` / `item.isPattern`
  //     instead of being blanket-unknown.
  //   - BaseType against a pattern-item (isPattern: true) — see the BaseType
  //     case below. This used to be a BLANKET 'unknown', and that was the
  //     design's own principle applied to Class and HasExplicitMod but NOT
  //     here: "does this pattern-item match this BaseType condition?" is a
  //     FACT ABOUT THE ITEM, the same fact for both filters, so it belongs in
  //     the shared world, not stranded inside one filter's evaluation. Left
  //     intra-filter, two IDENTICAL filters could not prove they agreed on a
  //     pattern-item, and the real filter's 6 pattern-items came back
  //     `uncertain` against a separately-parsed copy of ITSELF — a permanent
  //     noise floor under every real comparison, and the reason the headline
  //     acceptance test only ever passed through the `blocksA === blocksB`
  //     reference-identity shortcut. It is a pinnable shared fact now, exactly
  //     like HasExplicitMod (`FC.baseTypeKey` / `item.baseTypeFacts`).
  //
  // AMENDED AGAIN (final review, this task): BaseArmour, BaseEvasion and
  // BaseEnergyShield used to be here too, and that was a CRASH, not a
  // conservatism: compare.js never enumerated them as world facts, so
  // FC.evaluate returned 'uncertain' inside a world the comparator believes is
  // fully pinned -> engineBugError -> the UI showed "Internal error" and NO
  // RESULTS AT ALL. They are documented-valid PoE2 keywords (docs/filter-dsl.md)
  // and appear 72x in the real filter's disabled blocks — one FilterBlade toggle
  // away from being live. They are pinnable numeric item states exactly like
  // Width/Height/DropLevel, so they are Context knobs now (defaults 0).
  const UNDECIDABLE = new Set(['HasExplicitMod']);
  FC.UNDECIDABLE = UNDECIDABLE;

  // The game's default font size when a block sets none. Used as the BASELINE in
  // freshStyle() rather than `null`, so a block that never says `SetFontSize` and
  // a block that says `SetFontSize 32` produce the SAME style object — they are
  // the same item in game, and a style comparison must not fabricate a difference
  // between them (it did: it produced a `bothShowDiffer` row whose "Differs in"
  // cell was empty, because the UI already treated null and 32 as equal).
  const DEFAULT_FONT_SIZE = 32;

  // Colours are RGB-with-implicit-alpha OR RGBA — both forms are valid and MEAN
  // THE SAME THING (docs/filter-dsl.md: "a missing 4th component is not a bug";
  // the real filter carries 123 RGB-form colour lines against 505 RGBA ones).
  // Canonicalising at parse-into-style time is what stops `SetTextColor 255 0 0`
  // and `SetTextColor 255 0 0 255` from being reported as a style DIFFERENCE
  // against another author's filter — a fabricated difference, at scale.
  const normColor = (v) => [Number(v[0]), Number(v[1]), Number(v[2]),
                            v[3] === undefined ? 255 : Number(v[3])];

  // Canonical key identifying "the same fact about the item" for a
  // HasExplicitMod condition instance — two occurrences of the identical
  // condition text (same op, same values, in either filter) are ONE shared
  // boolean fact, however many blocks ask the identical question. Exposed so
  // compare.js (which builds the per-world fact assignments) and evaluator.js
  // (which consults them) can never diverge on what "the same instance" means.
  FC.hasExplicitModKey = (c) => c.op + '|' + c.values.join(',');

  // The same idea, for the OTHER genuinely-undecidable condition: a BaseType
  // condition asked of a PATTERN-item. Two occurrences of the identical
  // condition text (same op, same values, in either filter) ask the identical
  // question about the item's real name, so they are ONE shared boolean fact.
  // `op` is '==' (exact) or null (bare/substring) — String() keeps the two
  // shapes distinct in the key, so `BaseType == "Medium"` and
  // `BaseType "Medium"` can never be conflated into one fact.
  FC.baseTypeKey = (c) => String(c.op) + '|' + c.values.join(',');

  // The full Context shape (design doc "3. Context" + "5. Comparator") and its
  // endgame-preset defaults. Exposed so callers (tests, and later the UI)
  // share one source of truth instead of re-typing the default values.
  FC.DEFAULT_CONTEXT = {
    areaLevel: 80, itemLevel: 80, rarity: 'Rare', quality: 0, sockets: 0, stackSize: 1,
    corrupted: false, twiceCorrupted: false, mirrored: false, identified: true,
    enchanted: false, waystoneTier: 0,
    // Moved out of UNDECIDABLE, this task (design doc "5. Comparator", step 1):
    alwaysShow: false, unidentifiedItemTier: 0, gemLevel: 0, dropLevel: 0,
    width: 1, height: 1, isVaalUnique: false, hasVaalUniqueMod: false,
    // Moved out of UNDECIDABLE, final review (see the UNDECIDABLE comment):
    baseArmour: 0, baseEvasion: 0, baseEnergyShield: 0,
  };

  const cmp = (a, op, b) => {
    switch (op) {
      case '>=': return a >= b;  case '<=': return a <= b;
      case '>':  return a >  b;  case '<':  return a <  b;
      case '==': case '=': case null: return a === b;
      default: return false;
    }
  };

  // Compares an item-state boolean (from context) against a bare True/False
  // condition value. A condition with NO value at all is malformed input —
  // 'unknown', never a guessed 'true'. (This replaces the old Corrupted
  // handling's `|| (c.values[0] === undefined)` clause, which treated a
  // missing value as an automatic match — a guess, not a decision.)
  const boolMatch = (actual, c) => {
    if (c.values[0] === undefined) return 'unknown';
    return actual === (String(c.values[0]) === 'True');
  };

  // Returns true | false | 'unknown'
  function matchCondition(c, item, ctx) {
    // HasExplicitMod: blanket-unknown UNLESS the caller has independently
    // pinned THIS specific instance's truth value on the item (see
    // FC.hasExplicitModKey above). This is what lets compare.js's per-world
    // fact enumeration (design doc "5. Comparator") make a HasExplicitMod
    // condition fully decided inside an enumerated world, exactly like Class
    // is decided by `item.classCandidates` and BaseType by `item.isPattern` —
    // an ordinary caller that never sets `item.hasExplicitModFacts` sees no
    // change in behaviour at all (still unconditionally 'unknown').
    if (c.keyword === 'HasExplicitMod' && item.hasExplicitModFacts) {
      const key = FC.hasExplicitModKey(c);
      if (Object.prototype.hasOwnProperty.call(item.hasExplicitModFacts, key)) {
        return !!item.hasExplicitModFacts[key];
      }
    }
    if (UNDECIDABLE.has(c.keyword)) return 'unknown';

    switch (c.keyword) {
      case 'BaseType': {
        // A PATTERN-ITEM is not a nameable base: it stands for SOME concrete
        // name N that neither filter ever names exactly, of which the pattern
        // string (item.name, e.g. "Uncut Spirit Gem" or "Colossal") is a
        // SUBSTRING. That single premise -- P is a substring of N -- is enough
        // to PROVE the answer for most BaseType conditions, and the two proofs
        // below are proofs, not heuristics:
        //
        //   `BaseType == v1 v2 ...` (exact): N === v requires v to CONTAIN P
        //     (N contains P, so anything equal to N contains P). If NO listed
        //     value contains P, no listed value can be N -> decidably FALSE.
        //     On the real filter this alone settles all 131 exact BaseType
        //     conditions for every one of the 6 pattern-items.
        //
        //   bare `BaseType v1 v2 ...` (substring): if any listed value v is
        //     itself a SUBSTRING OF P, then v ⊆ P ⊆ N, so N contains v
        //     -> decidably TRUE. (Pattern "Uncut Spirit Gem" vs the rule
        //     `BaseType "Uncut"`: every item that pattern stands for is an
        //     Uncut gem. There is nothing to guess.)
        //
        // Whatever survives both proofs is a GENUINE, IRREDUCIBLE FACT ABOUT
        // THE ITEM -- "is v a substring of this item's real name, somewhere we
        // cannot see?" -- and, being a fact about the ITEM, it is the SAME
        // fact for both filters. So it is pushed OUT into the shared world and
        // pinned there by compare.js's per-world enumeration (keyed by
        // FC.baseTypeKey), exactly as HasExplicitMod is. Only an UNPINNED
        // instance still resolves 'unknown' -- so a caller using FC.evaluate
        // on its own (no `baseTypeFacts`) sees only the two new PROOFS, never
        // a guess.
        if (item.isPattern) {
          const P = item.name;
          if (c.op === '==') {
            if (!c.values.some(v => v.includes(P))) return false;   // PROVEN false
          } else if (c.values.some(v => P.includes(v))) {
            return true;                                            // PROVEN true
          }
          if (item.baseTypeFacts) {
            const key = FC.baseTypeKey(c);
            if (Object.prototype.hasOwnProperty.call(item.baseTypeFacts, key)) {
              return !!item.baseTypeFacts[key];
            }
          }
          return 'unknown';                          // genuinely undecidable, and unpinned
        }
        return c.op === '=='
          ? c.values.includes(item.name)             // exact
          : c.values.some(v => item.name.includes(v)); // SUBSTRING — raw, uncorrected
      }
      case 'Class': {
        // Tri-state over the candidate SET. Never collapse to one assumed class.
        // Divine Orb's candidates are {Incubators, Stackable Currency}; the currency block's
        // Class == "Incubators" "Stackable Currency" accepts both -> decides true, no guess.
        const cands = item.classCandidates;
        if (!cands || cands.length === 0) return 'unknown';   // no info at all
        const hit = cand => c.op === '=='
          ? c.values.includes(cand)                  // exact
          : c.values.some(v => cand.includes(v));    // substring, raw
        const matches = cands.filter(hit).length;
        if (matches === cands.length) return true;   // every candidate satisfies it
        if (matches === 0)            return false;  // none do
        return 'unknown';                            // genuinely ambiguous
      }
      case 'Rarity': {
        // Always a bare space-separated set in NeverSink (117/117 lines); the
        // operator form is supported too, but ONLY in the shape it actually has
        // a meaning: one operator, one rarity value, both sides namable.
        //
        // Any other shape (an operator with SEVERAL values; an unknown rarity
        // word) is an UNHANDLED SHAPE, and an unhandled shape must answer
        // 'unknown'. It used to silently test values[0] and ignore the rest,
        // returning a CONFIDENT FALSE for input this engine does not actually
        // understand — the exact "confident wrong answer" this project rejects.
        const ORDER = ['Normal','Magic','Rare','Unique'];
        if (!c.op || c.op === '=') return c.values.includes(ctx.rarity);
        if (c.op === '==') return c.values.includes(ctx.rarity);
        if (c.values.length !== 1) return 'unknown';
        const mine = ORDER.indexOf(ctx.rarity), theirs = ORDER.indexOf(c.values[0]);
        if (mine === -1 || theirs === -1) return 'unknown';
        return cmp(mine, c.op, theirs);
      }
      case 'Corrupted':
        return boolMatch(ctx.corrupted, c);
      case 'TwiceCorrupted': {
        // Enforce the logical implication IN THE ENGINE: an item that is not
        // corrupted cannot be twice-corrupted, regardless of what
        // ctx.twiceCorrupted independently says. This is the fix for the
        // L424 poison rule (see the UNDECIDABLE comment above).
        const actual = ctx.corrupted ? !!ctx.twiceCorrupted : false;
        return boolMatch(actual, c);
      }
      case 'Mirrored':       return boolMatch(ctx.mirrored,   c);
      case 'Identified':     return boolMatch(ctx.identified, c);
      case 'AnyEnchantment': return boolMatch(ctx.enchanted,  c);
      // Moved out of UNDECIDABLE this task (design doc "5. Comparator", step
      // 1) — pinnable item states, exactly like Mirrored/Identified above.
      case 'AlwaysShow':       return boolMatch(ctx.alwaysShow,      c);
      case 'IsVaalUnique':     return boolMatch(ctx.isVaalUnique,    c);
      case 'HasVaalUniqueMod': return boolMatch(ctx.hasVaalUniqueMod,c);
      case 'UnidentifiedItemTier': return cmp(ctx.unidentifiedItemTier, c.op, Number(c.values[0]));
      case 'GemLevel':   return cmp(ctx.gemLevel,  c.op, Number(c.values[0]));
      case 'DropLevel':  return cmp(ctx.dropLevel, c.op, Number(c.values[0]));
      case 'Width':      return cmp(ctx.width,     c.op, Number(c.values[0]));
      case 'Height':     return cmp(ctx.height,    c.op, Number(c.values[0]));
      // Moved out of UNDECIDABLE, final review: pinnable numeric item states,
      // exactly like Width/Height/DropLevel above. Leaving them undecidable made
      // FC.compare THROW (the comparator never enumerated them as world facts),
      // which showed the user "Internal error" and no results at all.
      case 'BaseArmour':       return cmp(ctx.baseArmour,       c.op, Number(c.values[0]));
      case 'BaseEvasion':      return cmp(ctx.baseEvasion,      c.op, Number(c.values[0]));
      case 'BaseEnergyShield': return cmp(ctx.baseEnergyShield, c.op, Number(c.values[0]));
      case 'AreaLevel':  return cmp(ctx.areaLevel, c.op, Number(c.values[0]));
      case 'ItemLevel':  return cmp(ctx.itemLevel, c.op, Number(c.values[0]));
      case 'Quality':    return cmp(ctx.quality,   c.op, Number(c.values[0]));
      case 'Sockets':    return cmp(ctx.sockets,   c.op, Number(c.values[0]));
      case 'StackSize':  return cmp(ctx.stackSize, c.op, Number(c.values[0]));
      case 'WaystoneTier':
        // waystoneTier 0 means "not a waystone" -- tier-gated waystone rules
        // correctly fail to match rather than guessing.
        if (c.values[0] === undefined) return 'unknown';
        return cmp(ctx.waystoneTier, c.op, Number(c.values[0]));
      default: return 'unknown';
    }
  }

  // Exposed for compare.js's per-world HasExplicitMod-reachability check
  // (design doc "5. Comparator", this task): determining whether a block
  // COULD still fire for a candidate world re-uses this exact function, so
  // reachability can never diverge from what FC.evaluate itself would decide.
  FC.matchCondition = matchCondition;

  function applyActions(style, actions) {
    for (const a of actions) {
      const v = a.values;
      switch (a.keyword) {
        case 'SetFontSize':        style.fontSize   = Number(v[0]); break;
        // Canonical RGBA (see normColor): the RGB and RGBA forms are the same
        // colour in game and must never compare as a difference.
        case 'SetTextColor':       style.textColor  = normColor(v); break;
        case 'SetBorderColor':     style.borderColor= normColor(v); break;
        case 'SetBackgroundColor': style.bgColor    = normColor(v); break;
        case 'MinimapIcon':        style.minimapIcon= { size: Number(v[0]), color: v[1], shape: v[2] }; break;
        case 'PlayEffect':         style.beam       = { color: v[0], temp: v[1] === 'Temp' }; break;
        // THE FOUR SOUND DIRECTIVES ARE FOUR DIRECTIVES, NOT TWO. These used to be
        // collapsed pairwise (`CustomAlertSound` folded into
        // `CustomAlertSoundOptional`, `PlayAlertSound` into
        // `PlayAlertSoundPositional`), dropping the distinguishing flag entirely --
        // so `PlayAlertSound 5 300` and `PlayAlertSoundPositional 5 300` produced
        // the IDENTICAL style object and compared as `bothShowSame`. Two filters
        // that genuinely SOUND different (positional audio follows the drop's
        // location in the world; the plain form does not) were reported identical:
        // a confident "no difference" where a real one exists, which is the one
        // failure this tool exists to prevent. The real filter carries only the 4
        // plain `PlayAlertSound` lines today, so nothing here changes for it -- but
        // this tool's entire purpose is comparing against OTHER authors' filters,
        // and they do use the other forms.
        case 'CustomAlertSound':
          style.sound = { file: v[0], volume: Number(v[1]), optional: false }; break;
        case 'CustomAlertSoundOptional':
          style.sound = { file: v[0], volume: Number(v[1]), optional: true }; break;
        case 'PlayAlertSound':
          style.builtinSound = { id: v[0], volume: Number(v[1]), positional: false }; break;
        case 'PlayAlertSoundPositional':
          style.builtinSound = { id: v[0], volume: Number(v[1]), positional: true }; break;
        case 'DisableDropSound':   style.disableDropSound = true; break;
        // EnableDropSound was parsed but had NO case here, so it could never
        // clear a DisableDropSound set by an earlier Continue block in the
        // chain -- the engine reported a silenced drop sound for an item whose
        // filter had explicitly re-enabled it.
        case 'EnableDropSound':    style.disableDropSound = false; break;
      }
    }
  }

  function freshStyle() {
    return { textColor: null, borderColor: null, bgColor: null, fontSize: DEFAULT_FONT_SIZE,
             minimapIcon: null, beam: null, sound: null, builtinSound: null,
             disableDropSound: false };
  }

  // ---------------------------------------------------------------------
  // FC.evaluate — EXACT linear-time dynamic program (design doc, this task).
  //
  // Replaces the earlier exponential two-world SEARCH (tree-recursion over
  // "matches" / "doesn't match" at every ambiguous block, memoized by block
  // index, but still bounded by an arbitrary 16-branch cap because a naive
  // reading of "search" invites truncation). There is no search here at all,
  // so there is nothing to truncate and no cap is needed.
  //
  // THE KEY INSIGHT: visibility does not depend on accumulated style. Style
  // accumulates forward (Continue chains), but the final show/hide decision
  // from block i onward depends ONLY on i (given a fixed item + context) —
  // never on how execution got to i, and never on what styling happened to
  // be applied along the way. So the SET of possible visibilities reachable
  // from block i is a pure function of i:
  //
  //   V(i) = the set of visibilities reachable starting the walk at block i,
  //          a subset of {'show','hide'}.
  //
  //   V(n) = { 'hide' }   // no block ever decided -- every real filter ends
  //                       // in a catch-all, but if none exists this is what
  //                       // "no match" has always meant here.
  //   For block b = blocks[i] (disabled blocks, and blocks carrying
  //   Continue, always fall through: V(i) = V(i+1) -- see below for why
  //   Continue collapses this way regardless of ambiguity):
  //     classify b's conditions -> definite FALSE | definite TRUE | UNKNOWN
  //       FALSE   -> V(i) = V(i+1)                              (skip)
  //       TRUE    -> V(i) = hasContinue(b) ? V(i+1) : { b.kind } (matches)
  //       UNKNOWN -> V(i) = ( hasContinue(b) ? V(i+1) : { b.kind } )
  //                            UNION V(i+1)
  //                          // world A: b matches.  world B: it does not.
  //
  // V(0) has exactly one element -> DECIDED, that visibility. Two elements
  // (i.e. both 'show' and 'hide' are reachable) -> the worlds genuinely
  // disagree -> 'uncertain'. This is exact and exhaustive: EVERY block's
  // ambiguity is accounted for, not just the first BRANCH_CAP of them.
  //
  // IMPLEMENTATION NOTE on how V(i) is memoized: rather than force-filling an
  // array for every index from n down to 0 unconditionally (which would cost
  // O(blocks) on EVERY call even for an item a single early, unambiguous
  // block decides outright), V(i) is computed by a small top-down recursion
  // (`reach`), memoized in a plain array (`reachMemo`) indexed by i. This is
  // mathematically identical to a backward array fill — each index's answer
  // is still computed at most once, worst case O(blocks) — but it recovers
  // the short-circuiting a real single execution path would get for free:
  // reach(0) never even LOOKS at block 7 if block 0 already decides it
  // outright. Continue blocks (matching or not) always resolve to reach(i+1)
  // -- an ambiguous Continue block's two "worlds" both resume at the exact
  // same next index, so its ambiguity can only ever affect STYLE, never
  // which visibility is reachable; this is why a chain of dozens of
  // ambiguous Continue blocks costs nothing extra (see the "long chain"
  // unit test in tests.js) and never needed a cap in the first place.
  //
  // Since V(i) ⊆ {'show','hide'} has at most 2 elements, it is represented
  // as a tiny { show, hide } boolean pair rather than a Set.
  //
  // STYLE is a separate concern (do not conflate the two). It is computed by
  // a single forward pass along one CONCRETE, CANONICAL world in which every
  // ambiguous ('unknown') block is treated as NOT matching (skipped, exactly
  // like a definite-false block) -- this gives a real, replayable style and
  // a real `decidedBy` block, independent of whatever V(0) says about
  // overall visibility. `styleUncertain` is set whenever an ambiguous block
  // was skipped on the way to that canonical decision (or to the end, if
  // nothing decides): its actions might or might not really have applied,
  // so the styling is not fully pinned even when visibility itself is
  // decided. `uncertainBecause` collects the same ambiguous conditions, but
  // is only reported (non-empty) when the overall visibility is genuinely
  // 'uncertain' -- otherwise there is nothing to explain, even if the
  // canonical walk happened to pass over an unknown on its way to a
  // decision every possible world agrees with anyway.
  //
  // Per-block condition classification is cached (`classifyCache`) and
  // shared by both passes, so a block visited by both the reachability
  // recursion and the canonical style walk is only ever matched against its
  // conditions once.
  FC.evaluate = function (blocks, item, ctx) {
    const n = blocks.length;
    const classifyCache = new Array(n);

    function classify(i) {
      const cached = classifyCache[i];
      if (cached) return cached;
      const b = blocks[i];
      if (!b.enabled) {
        const res = { enabled: false };
        classifyCache[i] = res;
        return res;
      }
      let matched = true, hasUnknown = false;
      const unknowns = [];
      for (const c of b.conditions) {
        const r = matchCondition(c, item, ctx);
        if (r === false) { matched = false; break; }
        if (r === 'unknown') { hasUnknown = true; unknowns.push(c); }
      }
      // UNEVALUATABLE BLOCK (parser.js: a body line this engine does not
      // understand). It can NEITHER be confidently matched (the unknown line may
      // be a condition that rules the item out) NOR confidently skipped (it may
      // be satisfied) -> it is an UNKNOWN branch point, both worlds explored,
      // exactly like an undecidable condition. It is emphatically NOT an
      // unconditional match: dropping the line and firing the block anyway is
      // how a `Show` with a condition we cannot read became a `Show` for
      // everything.
      //
      // A definitely-FALSE sibling condition still rules the whole block out
      // (`matched === false` short-circuits above): a block matches iff ALL its
      // conditions do, so an extra unreadable condition can only ever make it
      // LESS likely to match, never more.
      // `u`, not `n`: the enclosing FC.evaluate already binds `const n =
      // blocks.length`, and reusing the name here SHADOWED it inside the hottest
      // function in the engine. Harmless as written (nothing in this loop body
      // wants the block count) but exactly the kind of accident that turns a
      // later one-line edit into a silent bug.
      if (matched && b.unevaluatable) {
        hasUnknown = true;
        for (const u of b.unrecognized) unknowns.push(u);
      }
      const hasContinue = b.actions.some(a => a.keyword === 'Continue');
      const res = { enabled: true, matched, hasUnknown, unknowns, hasContinue };
      classifyCache[i] = res;
      return res;
    }

    // ---- Pass 1: V(i), the exact reachable-visibility set, via lazy
    // memoized recursion (see the module comment above for why this beats a
    // forced full backward fill without giving up exactness or the O(blocks)
    // worst-case bound).
    const reachMemo = new Array(n + 1);
    function reach(i) {
      const cached = reachMemo[i];
      if (cached) return cached;
      if (i >= n) {
        const res = { show: false, hide: true };   // V(n) -- nothing ever matched
        reachMemo[i] = res;
        return res;
      }
      const inf = classify(i);
      if (!inf.enabled || !inf.matched || inf.hasContinue) {
        // Disabled, definitely false, or Continue (whose "matches" and
        // "doesn't match" worlds both resume at i+1 regardless of
        // ambiguity) -- all fall straight through.
        const res = reach(i + 1);
        reachMemo[i] = res;
        return res;
      }
      const b = blocks[i];
      const matchOnly = { show: b.kind === 'Show', hide: b.kind === 'Hide' };
      let res;
      if (!inf.hasUnknown) {
        res = matchOnly;                 // definite match, no Continue -- decides outright
      } else {
        const next = reach(i + 1);       // ambiguous: union world A (matches) with world B
        res = { show: matchOnly.show || next.show, hide: matchOnly.hide || next.hide };
      }
      reachMemo[i] = res;
      return res;
    }

    const top = reach(0);
    const visibility = (top.show && top.hide) ? 'uncertain' : (top.show ? 'show' : 'hide');

    // ---- Pass 2 (forward): the canonical world, for style / decidedBy /
    // accumulated / styleUncertain, and the source material for
    // uncertainBecause. Independent of the visibility verdict above; short-
    // circuits at the first real decision exactly like a single execution.
    const style = freshStyle();
    const accumulated = [];
    const uncertainConds = [];
    const seenKeys = new Set();
    let styleUncertain = false;
    let decidedBy = null;

    for (let i = 0; i < n; i++) {
      const inf = classify(i);
      if (!inf.enabled || !inf.matched) continue;   // disabled, or definitely false -- skip either way

      if (inf.hasUnknown) {
        // Canonical world: an ambiguous block is treated as NOT matching.
        // Its actions might or might not really have applied -- flag it.
        styleUncertain = true;
        for (const c of inf.unknowns) {
          const key = c.keyword + '@' + c.line;
          if (!seenKeys.has(key)) { seenKeys.add(key); uncertainConds.push(c); }
        }
        continue;
      }

      const b = blocks[i];
      applyActions(style, b.actions);
      if (inf.hasContinue) { accumulated.push(b); continue; }
      decidedBy = b;
      break;
    }

    return {
      visibility, style, decidedBy, accumulated,
      uncertainBecause: visibility === 'uncertain' ? uncertainConds : [],
      styleUncertain,
      // EVERY ambiguous condition the canonical style walk stepped over, whether
      // or not the visibility itself ended up uncertain -- i.e. the REASONS
      // `styleUncertain` is set. compare.js needs them to tell honest, surfaced
      // uncertainty (an `unevaluatable` block: a line we told the user we could
      // not read) apart from a genuine hole in its own world enumeration (which
      // must be reported loudly, not papered over).
      styleUncertainBecause: uncertainConds,
    };
  };
})(window.FC);
