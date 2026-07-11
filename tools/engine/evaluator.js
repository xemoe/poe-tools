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

  // Replays one leaf's Continue-accumulated block chain (plus its deciding
  // block, if any) into a style object from scratch. Two leaves that agree on
  // visibility can still disagree on style -- see styleUncertain below.
  function styleFromLeaf(leaf) {
    const style = freshStyle();
    for (const b of leaf.through) applyActions(style, b.actions);
    if (leaf.decidedBy) applyActions(style, leaf.decidedBy.actions);
    return style;
  }

  // Plain values only (numbers/strings/arrays/null) -- safe and sufficient,
  // no Dates/RegExps/cycles ever appear in a style object.
  const sameStyle = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // Caps the number of DISTINCT unknown branch points explored per item. See
  // the design doc "4. Evaluator" ("Branching is bounded"). Kept small and
  // meaningful only because the search below is memoized by block index (see
  // decide() below) -- without that, the same later ambiguous block reached
  // via two different earlier branch choices would be re-explored (and
  // re-forked) independently every time, and the cap would trigger on almost
  // every item with any class-unknown ambiguity, defeating the whole fix.
  const BRANCH_CAP = 16;
  FC.BRANCH_CAP = BRANCH_CAP;

  // Two-world (possible-worlds) search over blockIndex.
  //
  // `unknown` must not be contagious (design doc "4. Evaluator", "unknown must
  // not be contagious -- explore both worlds", commit 9bf2607). A block whose
  // match hinges on an unknown condition -- no condition is definitely false,
  // but at least one is unknown -- has exactly two possible worlds:
  //
  //   World A -- the block MATCHES: apply its actions; if it has Continue,
  //              keep walking from the next block; otherwise it decides.
  //   World B -- the block does NOT match: continue from the next block,
  //              style unchanged.
  //
  // Both are explored exhaustively (not heuristically). Blocks with a
  // definitely-false condition are skipped as before, with no branching.
  // Disabled blocks are skipped entirely. On a definite match (no unknown),
  // behaviour is exactly the old single-path walk: apply actions, keep going
  // on Continue, otherwise decide.
  //
  // THE KEY INSIGHT that keeps this cheap: which block ultimately decides
  // visibility from index i onward depends ONLY on i (and the fixed item/ctx)
  // -- never on the style accumulated getting there. So "what can happen from
  // block i onward" is memoized by i alone: decide(i) is computed once and
  // shared by every branch that reaches i, however it got there. Combining a
  // fork's two worlds is then a UNION of leaf lists, not a cartesian product
  // -- the search is O(blocks) internally, not O(2^forks). Style still
  // depends on the path (which blocks were assumed to match on the way), so
  // each leaf separately records its own suffix chain (`through`) and style
  // is replayed per leaf, only at the end.
  //
  // The search produces a set of LEAVES, each a fully-decided (visibility,
  // decidedBy, through-chain) reached along one combination of branch
  // choices. They are then combined:
  //   - all leaves agree on visibility -> DECIDED, no guess was made. If their
  //     replayed styles differ, visibility is still decided but the style is
  //     flagged not fully determined (styleUncertain).
  //   - leaves disagree on visibility -> 'uncertain', genuinely undecidable;
  //     the branching conditions are recorded in uncertainBecause.
  //
  // Bounded by BRANCH_CAP DISTINCT fork points across the whole search (each
  // counted once, thanks to memoization); exceeding it aborts the entire
  // search and reports 'uncertain' with branchCapHit: true rather than
  // silently truncating and guessing.
  FC.evaluate = function (blocks, item, ctx) {
    const memo = new Map();             // blockIndex -> { leaves: [...] }
    const branchConditions = [];        // every condition that ever caused a fork (deduped)
    const seenBranchKeys = new Set();
    let forkCount = 0;
    let capped = false;

    function recordBranchConditions(conds) {
      for (const c of conds) {
        const key = c.keyword + '@' + c.line;
        if (!seenBranchKeys.has(key)) { seenBranchKeys.add(key); branchConditions.push(c); }
      }
    }

    // decide(index): every outcome reachable starting the walk at `index`,
    // as a flat list of leaves. Memoized -- see the module comment above.
    function decide(index) {
      if (capped) return { leaves: [] };
      const cached = memo.get(index);
      if (cached) return cached;

      if (index >= blocks.length) {
        // No block decided it on this path. Every real filter ends in a
        // catch-all; reaching here means this path's walk never matched.
        const res = { leaves: [{ visibility: 'hide', decidedBy: null, through: [] }] };
        memo.set(index, res);
        return res;
      }

      const b = blocks[index];
      if (!b.enabled) { const res = decide(index + 1); memo.set(index, res); return res; }

      // Scoped to THIS block only -- an earlier block that turned out not to
      // match must never leak its conditions into a later block's reported reason.
      let matched = true, hasUnknown = false;
      const blockUnknowns = [];
      for (const c of b.conditions) {
        const r = matchCondition(c, item, ctx);
        if (r === false) { matched = false; break; }
        if (r === 'unknown') { hasUnknown = true; blockUnknowns.push(c); }
      }
      if (!matched) { const res = decide(index + 1); memo.set(index, res); return res; }

      const hasContinue = b.actions.some(a => a.keyword === 'Continue');

      // Leaves produced by ASSUMING this block matches (World A). If it also
      // has Continue, those are whatever decide(index+1) yields, with `b`
      // prepended to each leaf's own through-chain (a fresh array per leaf --
      // never mutates the memoized suffix result).
      const matchLeaves = () => {
        if (hasContinue) {
          const next = decide(index + 1);
          return next.leaves.map(l => (
            { visibility: l.visibility, decidedBy: l.decidedBy, through: [b].concat(l.through) }
          ));
        }
        return [{ visibility: b.kind === 'Show' ? 'show' : 'hide', decidedBy: b, through: [] }];
      };

      if (!hasUnknown) {
        // Definite match -- exactly the old single-path behaviour.
        const res = { leaves: matchLeaves() };
        memo.set(index, res);
        return res;
      }

      // Ambiguous: no condition is false, but at least one is unknown.
      // A genuinely new branch point -- counted exactly once, here, thanks to
      // memoization (a repeat visit to this same index returns the cache above
      // without ever reaching this line again).
      forkCount++;
      recordBranchConditions(blockUnknowns);
      if (forkCount > BRANCH_CAP) { capped = true; return { leaves: [] }; }

      const leavesA = matchLeaves();               // World A
      if (capped) return { leaves: [] };
      const worldB = decide(index + 1);             // World B -- shared/memoized
      if (capped) return { leaves: [] };

      const res = { leaves: leavesA.concat(worldB.leaves) };
      memo.set(index, res);
      return res;
    }

    const top = decide(0);

    if (capped) {
      return { visibility: 'uncertain', style: freshStyle(), decidedBy: null, accumulated: [],
               uncertainBecause: branchConditions, branchCapHit: true, styleUncertain: false };
    }

    const leaves = top.leaves;
    const visibilities = new Set(leaves.map(l => l.visibility));

    if (visibilities.size === 1) {
      // Every possible world agrees on show/hide -- decided, no guess made.
      const styles = leaves.map(styleFromLeaf);
      const styleUncertain = styles.some(s => !sameStyle(s, styles[0]));
      const rep = leaves[0];
      return { visibility: rep.visibility, style: styles[0], decidedBy: rep.decidedBy,
               accumulated: rep.through, uncertainBecause: [], branchCapHit: false,
               styleUncertain };
    }

    // The possible worlds genuinely disagree -- not knowable. Never guess past it.
    return { visibility: 'uncertain', style: freshStyle(), decidedBy: null, accumulated: [],
             uncertainBecause: branchConditions, branchCapHit: false, styleUncertain: false };
  };
})(window.FC);
