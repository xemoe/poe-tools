// tools/engine/evaluator.js
window.FC = window.FC || {};
(function (FC) {
  // Genuinely undecidable from a base name plus the user-settable Context — no
  // mod data, no identify-tier/gem/drop-level table, no physical dimensions, no
  // base defence table. Never guess at these: they always resolve 'unknown'.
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
  // AlwaysShow stays here. It is a FilterBlade-authored directive ("this block
  // should always win"), not a queryable item property, and this engine has no
  // verified model of what the live game client does with an unrecognized
  // condition keyword. Per this project's own precedent (three prior class-
  // resolution corrections, see docs/superpowers/specs/2026-07-11-filter-
  // compare-design.md), a confident wrong answer is worse than an honest
  // unknown, so it is left undecidable rather than guessed at. Consequence:
  // the "$type->special->alwaysshow $tier->any" block (L1889) reports
  // 'uncertain' for any item it would otherwise match, rather than 'show' —
  // see task-4-report.md for the measured size of that effect.
  const UNDECIDABLE = new Set(['HasExplicitMod','HasVaalUniqueMod','IsVaalUnique',
    'UnidentifiedItemTier','GemLevel','DropLevel',
    'Height','Width','BaseArmour','BaseEvasion','BaseEnergyShield','AlwaysShow']);
  FC.UNDECIDABLE = UNDECIDABLE;

  // The full Context shape (design doc "3. Context") and its endgame-preset
  // defaults. Exposed so callers (tests, and later the UI) share one source
  // of truth instead of re-typing the default values.
  FC.DEFAULT_CONTEXT = {
    areaLevel: 80, itemLevel: 80, rarity: 'Rare', quality: 0, sockets: 0, stackSize: 1,
    corrupted: false, twiceCorrupted: false, mirrored: false, identified: true,
    enchanted: false, waystoneTier: 0,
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
    if (UNDECIDABLE.has(c.keyword)) return 'unknown';

    switch (c.keyword) {
      case 'BaseType': {
        if (item.isPattern) return 'unknown';        // pattern vs pattern is undecidable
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
      case 'Rarity':
        // Always a bare space-separated set in NeverSink; support the operator form too.
        return c.op && c.op !== '='
          ? cmp(['Normal','Magic','Rare','Unique'].indexOf(ctx.rarity), c.op,
                ['Normal','Magic','Rare','Unique'].indexOf(c.values[0]))
          : c.values.includes(ctx.rarity);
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

  function applyActions(style, actions) {
    for (const a of actions) {
      const v = a.values;
      switch (a.keyword) {
        case 'SetFontSize':        style.fontSize   = Number(v[0]); break;
        case 'SetTextColor':       style.textColor  = v.map(Number); break;
        case 'SetBorderColor':     style.borderColor= v.map(Number); break;
        case 'SetBackgroundColor': style.bgColor    = v.map(Number); break;
        case 'MinimapIcon':        style.minimapIcon= { size: Number(v[0]), color: v[1], shape: v[2] }; break;
        case 'PlayEffect':         style.beam       = { color: v[0], temp: v[1] === 'Temp' }; break;
        case 'CustomAlertSound':
        case 'CustomAlertSoundOptional':
                                   style.sound      = { file: v[0], volume: Number(v[1]) }; break;
        case 'PlayAlertSound':
        case 'PlayAlertSoundPositional':
                                   style.builtinSound = { id: v[0], volume: Number(v[1]) }; break;
        case 'DisableDropSound':   style.disableDropSound = true; break;
      }
    }
  }

  function freshStyle() {
    return { textColor: null, borderColor: null, bgColor: null, fontSize: null,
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
      // Kept only for compatibility with earlier callers/tests that check
      // this field -- there is no search left to truncate, so it is always
      // false. (Per this task's instruction: "if you keep a flag for
      // compatibility, it must always be false.") FC.BRANCH_CAP is gone
      // entirely -- there is no cap constant to expose any more.
      branchCapHit: false,
      styleUncertain,
    };
  };
})(window.FC);
