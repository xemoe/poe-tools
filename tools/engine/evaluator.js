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

  // Walk blocks in order. On a match, accumulate the block's actions into the
  // style; if the block also carries Continue, keep walking — otherwise this
  // block decides visibility. A block whose match hinges on an 'unknown'
  // condition makes the whole outcome 'uncertain': never guess past it.
  FC.evaluate = function (blocks, item, ctx) {
    const style = { textColor: null, borderColor: null, bgColor: null, fontSize: null,
                    minimapIcon: null, beam: null, sound: null, builtinSound: null,
                    disableDropSound: false };
    const accumulated = [];

    for (const b of blocks) {
      if (!b.enabled) continue;

      // Scoped to THIS block only. An earlier block that turned out not to
      // match (a later condition of ITS OWN evaluated false) must never leak
      // its conditions into the reason reported for a later block's
      // uncertainty -- that would misreport *why* the outcome is uncertain,
      // which is exactly the honesty this field exists to preserve.
      let matched = true, unknown = false;
      const blockUncertainBecause = [];
      for (const c of b.conditions) {
        const r = matchCondition(c, item, ctx);
        if (r === 'unknown') { unknown = true; blockUncertainBecause.push(c); }
        else if (r === false) { matched = false; break; }
      }
      if (!matched) continue;

      // Matched, but only because we couldn't decide something -> we don't know.
      if (unknown) {
        return { visibility: 'uncertain', style, decidedBy: b, accumulated,
                 uncertainBecause: blockUncertainBecause };
      }

      applyActions(style, b.actions);
      if (b.actions.some(a => a.keyword === 'Continue')) { accumulated.push(b); continue; }
      return { visibility: b.kind === 'Show' ? 'show' : 'hide',
               style, decidedBy: b, accumulated, uncertainBecause: [] };
    }

    // No block decided it. PoE shows unmatched items by default, but every real
    // filter ends in a catch-all; reaching here means the filter never matched.
    return { visibility: 'hide', style, decidedBy: null, accumulated, uncertainBecause: [] };
  };
})(window.FC);
