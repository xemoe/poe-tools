// FINAL-REVIEW REGRESSIONS
//
// The ways this tool stated something FALSE. Every one was proven with a concrete repro
// before it was fixed, and every repro is pinned here. The project's central promise --
// "a confident wrong answer is worse than an honest 'I don't know'" -- is exactly what
// each of these violated.
import { describe, expect, it } from 'vitest';

import {
  baseTypeKey, compare, DEFAULT_CONTEXT, deriveItemSet, evaluate, hasExplicitModKey,
  matchCondition, parseFilter, ruleDiff,
} from '../../src/engine/index';
import type { Block, Bucket, CompareResult, Condition } from '../../src/engine/types';
import { EVAL_CTX, item, realFilterText } from './helpers';

const counts = (r: CompareResult): Record<string, number> => {
  const o: Record<string, number> = {};
  for (const k of Object.keys(r.buckets)) o[k] = r.buckets[k as Bucket].length;
  return o;
};

const cond = (keyword: string, op: Condition['op'], values: string[]): Condition => ({
  keyword, op, values, line: 1, raw: '',
});

describe('final-review regressions (unit)', () => {
  // CRITICAL 1. An unrecognized keyword inside an ENABLED block was DROPPED from the block,
  // so the block silently lost a restriction and OVER-MATCHED, and rulediff's sig() never saw
  // it either. BOTH channels went silent on a real difference.
  it('REGRESSION 1: two filters differing ONLY in an unrecognized keyword are NOT reported identical', () => {
    const mk = (n: number): string =>
      'Show # $type->x $tier->a\n\tBaseType == "Gold"\n\tFutureCondition >= ' + n +
      '\n\tSetFontSize 40\nHide # $type->y $tier->b\n\tBaseType == "Gold"\n';
    const A = parseFilter(mk(6)).blocks;
    const B = parseFilter(mk(1)).blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);

    // Before the fix: bothShowSame, AND ruleDiff.changed === 0. Silent twice.
    expect(r.buckets.bothShowSame.length).toBe(0);
    expect(r.rows[0].bucket).toBe('uncertain');
    expect(ruleDiff(A, B).changed.length).toBe(1);
  });

  // CRITICAL 2. "Both sides styleUncertain + the same canonical style => they agree" --
  // structurally the same unsound rule already deleted for visibility. The two canonical
  // styles are equal PRECISELY BECAUSE both walks skipped the same ambiguous block.
  it('REGRESSION 2: identical filters except red-vs-blue behind an undecidable condition are NOT reported bothShowSame', () => {
    const mk = (c: string): string =>
      'Show\n\tBaseType == "Gold"\n\tFutureCondition >= 6\n\tSetTextColor ' + c +
      '\n\tContinue\nShow\n\tBaseType == "Gold"\n';
    const A = parseFilter(mk('255 0 0 255')).blocks;
    const B = parseFilter(mk('0 0 255 255')).blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);
    const row = r.rows[0];
    expect(row.a?.styleUncertain).toBe(true);
    expect(row.b?.styleUncertain).toBe(true);
    expect(JSON.stringify(row.a?.style)).toBe(JSON.stringify(row.b?.style));
    expect(row.bucket).toBe('uncertain');
    expect(r.buckets.bothShowSame.length).toBe(0);
  });

  // CRITICAL 2, the backstop. A non-pattern item may never carry an unpinned STYLE (not merely
  // an unpinned visibility) inside a world the comparator believes is fully pinned. This
  // simulates exactly the BaseArmour bug: a keyword evaluate() answers 'unknown' for that
  // compare() never enumerated as a fact.
  it('REGRESSION 2: the engine-bug backstop fires on an UNPINNED STYLE, not just an unpinned visibility', () => {
    const hole = (): Block[] => [
      {
        kind: 'Show', enabled: true, tag: null, line: 1, raw: 'Show',
        conditions: [cond('FutureUndecidableKeyword', '>=', ['1'])],
        // Continue keeps VISIBILITY decided (both worlds resume at the same next block), so
        // ONLY the style is unpinned -- the case the old throw missed.
        actions: [
          { keyword: 'SetFontSize', op: null, values: ['45'], line: 3, raw: '' },
          { keyword: 'Continue', op: null, values: [], line: 4, raw: '' },
        ],
        unrecognized: [], unevaluatable: false,
      },
      {
        kind: 'Show', enabled: true, tag: null, line: 9, raw: 'Show',
        conditions: [], actions: [], unrecognized: [], unevaluatable: false,
      },
    ];
    expect(() => compare(hole(), hole(), [item('Gold')], EVAL_CTX)).toThrow(/UNPINNED STYLE/);
  });

  // IMPORTANT 3. BaseArmour / BaseEvasion / BaseEnergyShield were marked UNDECIDABLE but never
  // enumerated as world facts, so compare() threw engineBugError and the UI showed "Internal
  // error" with NO RESULTS AT ALL.
  it('REGRESSION 3: a BaseArmour/BaseEvasion/BaseEnergyShield-bearing filter does not crash the comparator', () => {
    const text =
      'Show\n\tBaseType == "Gold"\n\tBaseArmour >= 100\n\tBaseEvasion >= 5\n\tBaseEnergyShield >= 5\n' +
      '\tSetTextColor 255 0 0 255\nHide\n\tBaseType == "Gold"\n';
    const A = parseFilter(text).blocks;
    const B = parseFilter(text).blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX); // used to THROW
    expect(r.rows[0].bucket).toBe('bothHide');
    expect(r.rows[0].visibilityDecided).toBe(true);
    expect(DEFAULT_CONTEXT.baseArmour).toBe(0);
    expect(DEFAULT_CONTEXT.baseEvasion).toBe(0);
    expect(DEFAULT_CONTEXT.baseEnergyShield).toBe(0);
  });

  it('REGRESSION 3: with the BaseArmour knob set, a difference behind it is DETECTED (not merely "not crashed")', () => {
    const mk = (c: string): string =>
      'Show\n\tBaseType == "Gold"\n\tBaseArmour >= 100\n\tSetTextColor ' + c +
      '\nShow\n\tBaseType == "Gold"\n\tSetTextColor 1 1 1 255\n';
    const A = parseFilter(mk('255 0 0 255')).blocks;
    const B = parseFilter(mk('0 0 255 255')).blocks;

    // baseArmour 0: the gate is FALSE, the block cannot fire in EITHER filter, and both fall
    // through to the identical second Show. A DECIDED, correct answer.
    expect(compare(A, B, [item('Gold')], EVAL_CTX).rows[0].bucket).toBe('bothShowSame');

    // baseArmour 150: the gate is TRUE, the block fires, and red-vs-blue is a real
    // user-visible difference -- which the tool now REPORTS.
    expect(compare(A, B, [item('Gold')], { ...EVAL_CTX, baseArmour: 150 }).rows[0].bucket).toBe('bothShowDiffer');
  });

  // IMPORTANT 4. Items BOTH FILTERS HIDE were reported as "Both show it, styled differently".
  // Real Hide blocks carry SetFontSize / SetTextColor extensively, and a hidden item's styling
  // is invisible in game.
  it('REGRESSION 4: a style difference on a block BOTH filters HIDE is bothHide, never bothShowDiffer', () => {
    const mk = (size: number): string => 'Hide\n\tBaseType == "Gold"\n\tSetFontSize ' + size + '\n\tSetTextColor 0 0 0 255\n';
    const A = parseFilter(mk(40)).blocks;
    const B = parseFilter(mk(45)).blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothHide');
    expect(r.buckets.bothShowDiffer.length).toBe(0);
    expect(r.totals.mineShown).toBe(0);
    expect(r.totals.theirsShown).toBe(0);
  });

  // IMPORTANT 5. The strictness totals counted items whose visibility is unknowable. The bucket
  // loop treated a bothShowSame world and a bothHide world as compatible evidence and silently
  // PREFERRED 'show'. The COMPARISON was sound ("they agree in every world") -- the LABEL and
  // the TOTALS were not.
  it('REGRESSION 5: agreement on an outcome that varies between worlds is NOT "both show", and is not counted as shown', () => {
    const text = 'Show\n\tClass == "Quest Items"\nHide\n\tBaseType == "Ghost Maul"\n';
    const A = parseFilter(text).blocks;
    const B = parseFilter(text).blocks;
    const r = compare(A, B, [item('Ghost Maul')], EVAL_CTX);
    const row = r.rows[0];

    expect(row.bucket).toBe('agreeVisibilityUnknown');
    expect(r.buckets.bothShowSame.length).toBe(0);
    expect(r.buckets.uncertain.length).toBe(0);
    expect(row.visibilityDecided).toBe(false);
    expect(row.mineVisibility).toBe(null);
    expect(row.theirsVisibility).toBe(null);
    expect(r.totals).toEqual({ mineShown: 0, theirsShown: 0, visibilityUnknowable: 1, uncertain: 0, total: 1 });
  });

  it('REGRESSION 5: a DECIDED visibility still counts, and visibilityDecided is not just "the bucket agreed"', () => {
    const text = 'Show\n\tClass == "Quest Items"\nHide\n\tBaseType == "Ghost Maul"\n';
    const A = parseFilter(text).blocks;
    const B = parseFilter(text).blocks;
    const r = compare(A, B, [item('Ghost Maul', ['Quest Items'])], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothShowSame');
    expect(r.rows[0].visibilityDecided).toBe(true);
    expect(r.rows[0].mineVisibility).toBe('show');
    expect(r.totals).toEqual({ mineShown: 1, theirsShown: 1, visibilityUnknowable: 0, uncertain: 0, total: 1 });
  });

  // IMPORTANT 6. `SetTextColor 255 0 0` and `SetTextColor 255 0 0 255` are the SAME COLOUR in
  // game. Comparing the raw arrays fabricated style differences at scale against another
  // author's filter -- which is the tool's whole purpose.
  it('REGRESSION 6: RGB and RGBA forms of the same colour are NOT a style difference', () => {
    const A = parseFilter('Show\n\tBaseType == "Gold"\n\tSetTextColor 255 0 0\n\tSetBorderColor 1 2 3\n\tSetBackgroundColor 4 5 6\n').blocks;
    const B = parseFilter('Show\n\tBaseType == "Gold"\n\tSetTextColor 255 0 0 255\n\tSetBorderColor 1 2 3 255\n\tSetBackgroundColor 4 5 6 255\n').blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothShowSame');
    expect(r.buckets.bothShowDiffer.length).toBe(0);
    expect(r.rows[0].a?.style.textColor).toEqual([255, 0, 0, 255]);
  });

  it('REGRESSION 6: a real alpha difference is still a difference (the normalisation must not flatten alpha)', () => {
    const A = parseFilter('Show\n\tBaseType == "Gold"\n\tSetBackgroundColor 20 20 0 0\n').blocks;
    const B = parseFilter('Show\n\tBaseType == "Gold"\n\tSetBackgroundColor 20 20 0\n').blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);
    // alpha 0 (invisible) vs implicit alpha 255 (opaque) genuinely differ -- the real filter
    // uses `20 20 0 0` on 30 Hide blocks ON PURPOSE.
    expect(r.rows[0].bucket).toBe('bothShowDiffer');
  });

  it('REGRESSION 6: a missing SetFontSize and an explicit default SetFontSize are the same style', () => {
    const A = parseFilter('Show\n\tBaseType == "Gold"\n\tSetTextColor 1 2 3 255\n').blocks;
    const B = parseFilter('Show\n\tBaseType == "Gold"\n\tSetFontSize 32\n\tSetTextColor 1 2 3 255\n').blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothShowSame');
    expect(r.rows[0].a?.style.fontSize).toBe(32);
  });

  // MINOR. An unhandled condition SHAPE must be 'unknown', never a confident false. `Rarity`
  // with an operator AND several values tested only values[0] and returned a confident answer
  // for input it does not actually understand.
  it('REGRESSION (minor): Rarity with an operator AND multiple values is unknown, never a confident false', () => {
    const x = item('X');
    expect(matchCondition(cond('Rarity', '>=', ['Magic', 'Rare']), x, EVAL_CTX)).toBe('unknown');
    expect(matchCondition(cond('Rarity', '>=', ['Nonsense']), x, EVAL_CTX)).toBe('unknown');
    // The shapes it DOES understand still decide, exactly as before.
    expect(matchCondition(cond('Rarity', null, ['Normal', 'Rare']), x, EVAL_CTX)).toBe(true);
    expect(matchCondition(cond('Rarity', '>=', ['Magic']), x, EVAL_CTX)).toBe(true);
  });

  // MINOR. EnableDropSound was parsed but had no case in applyActions, so it could never clear
  // a DisableDropSound set earlier in a Continue chain.
  it('REGRESSION (minor): EnableDropSound clears a DisableDropSound set by an earlier Continue block', () => {
    const { blocks } = parseFilter(
      'Show\n\tBaseType == "Gold"\n\tDisableDropSound True\n\tContinue\nShow\n\tBaseType == "Gold"\n\tEnableDropSound True\n',
    );
    const o = evaluate(blocks, item('Gold'), EVAL_CTX);
    expect(o.style.disableDropSound).toBe(false);
  });

  // DEAD CODE. Each of these was confirmed read by nothing before removal; pinning their
  // absence stops them growing back.
  it('dead code stays dead: branchCapHit, FC.CONDITIONS/FC.ACTIONS, classCandidatesByName, row.boundExceeded, ambiguousDisabled[].blockLine', () => {
    const { blocks, ambiguousDisabled } = parseFilter('#Show\n#\tFutureCondition == "Z"\n');
    const o = evaluate(blocks, item('X'), EVAL_CTX);
    expect('branchCapHit' in o).toBe(false);
    const globalFC = (globalThis as unknown as { FC?: Record<string, unknown> }).FC;
    expect(globalFC?.CONDITIONS).toBe(undefined);
    expect(globalFC?.ACTIONS).toBe(undefined);
    expect('blockLine' in ambiguousDisabled[0]).toBe(false);
    const derived = deriveItemSet([parseFilter('Show\n\tBaseType == "Gold"\n\tClass == "Currency"\n').blocks]);
    expect('classCandidatesByName' in derived).toBe(false);
    const r = compare(
      parseFilter('Show\n\tBaseType == "Gold"\n').blocks,
      parseFilter('Show\n\tBaseType == "Gold"\n').blocks,
      [item('Gold')],
      EVAL_CTX,
    );
    expect('boundExceeded' in r.rows[0]).toBe(false);
    expect(r.boundExceededItems).toBe(0);
  });

  // --- "A HIDDEN ITEM IS NOT A SILENT ITEM" ---
  //
  // The fix that (correctly) stopped comparing a hidden item's VISUAL style went ONE FIELD too
  // far: it discarded the WHOLE style object on a hide/hide pair, and `disableDropSound` is
  // AUDIBLE. All 9 of the real filter's active `DisableDropSound True` lines sit on ENABLED
  // HIDE BLOCKS -- so the only place the directive can matter at all was exactly the place the
  // comparator had gone deaf.
  it('THE BLOCKER, in miniature: both filters HIDE it, but only one silences the drop sound -> a reported DIFFERENCE, never bothHide', () => {
    const A = parseFilter('Hide\n\tBaseType == "Gold"\n\tSetFontSize 18\n\tDisableDropSound True\n').blocks;
    const B = parseFilter('Hide\n\tBaseType == "Gold"\n\tSetFontSize 18\n').blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);

    expect(r.rows[0].bucket).toBe('bothHideSoundDiffer');
    expect(r.buckets.bothHide.length).toBe(0);
    expect(r.buckets.bothShowDiffer.length).toBe(0);
    expect(r.totals.mineShown).toBe(0);
    expect(r.totals.theirsShown).toBe(0);
    expect(r.rows[0].mineVisibility).toBe('hide');
    expect(r.rows[0].a?.style.disableDropSound).toBe(true);
    expect(r.rows[0].b?.style.disableDropSound).toBe(false);
  });

  // THE OTHER HALF OF THE SAME CLAIM: a hidden item's VISUAL styling is still invisible in
  // game. The fix compares exactly ONE field, the audible one.
  it('and the hide/hide collapse is intact: a VISUAL-only style difference on a hidden item is still bothHide', () => {
    const mk = (size: number): string =>
      'Hide\n\tBaseType == "Gold"\n\tSetFontSize ' + size +
      '\n\tSetTextColor 0 0 0 255\n\tMinimapIcon 1 Red Circle\n\tPlayEffect Red Temp\n\tDisableDropSound True\n';
    const A = parseFilter(mk(40)).blocks;
    const B = parseFilter(mk(45)).blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothHide');
    expect(r.buckets.bothHideSoundDiffer.length).toBe(0);
    expect(r.buckets.bothShowDiffer.length).toBe(0);
  });

  // The drop-sound comparison MUST respect `styleUncertain`, exactly like the visual style
  // comparison does. An UNPINNED disableDropSound must not be asserted EQUAL any more than an
  // unpinned colour may be.
  it('an UNPINNED drop sound on a hide/hide pair is uncertain -- never asserted equal, never asserted different', () => {
    const mk = (n: number): string =>
      'Hide\n\tBaseType == "Gold"\n\tFutureCondition >= ' + n + '\n\tDisableDropSound True\n\tContinue\n' +
      'Hide\n\tBaseType == "Gold"\n';
    const A = parseFilter(mk(6)).blocks;
    const B = parseFilter(mk(1)).blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);
    const row = r.rows[0];

    expect(row.a?.styleUncertain).toBe(true);
    expect(row.b?.styleUncertain).toBe(true);
    expect(row.a?.style.disableDropSound).toBe(row.b?.style.disableDropSound);
    expect(row.bucket).toBe('uncertain');
    expect(r.buckets.bothHide.length).toBe(0);
    expect(r.buckets.bothHideSoundDiffer.length).toBe(0);
  });

  // A drop-sound difference in ONE world and agreement in another is not a difference and not
  // an agreement: it is `uncertain`. The new bucket is a member of DIFF_BUCKETS, so it obeys
  // exactly the same rule as every other difference.
  it('a drop-sound difference in only SOME worlds is uncertain -- the new bucket is a real difference, not a special case', () => {
    const A = parseFilter('Hide\n\tClass == "Currency"\n\tDisableDropSound True\nHide\n\tBaseType == "Widget"\n').blocks;
    const B = parseFilter('Hide\n\tClass == "Currency"\nHide\n\tBaseType == "Widget"\n').blocks;
    const r = compare(A, B, [item('Widget')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('uncertain');
    expect(r.buckets.bothHide.length).toBe(0);
    expect(r.buckets.bothHideSoundDiffer.length).toBe(0);
  });

  // MINOR 1. The four sound directives were COLLAPSED pairwise, dropping the distinguishing
  // flag: `PlayAlertSound 5 300` and `PlayAlertSoundPositional 5 300` produced the IDENTICAL
  // style object and compared as `bothShowSame`. Two filters that genuinely SOUND different,
  // reported identical.
  it('MINOR 1: PlayAlertSound vs PlayAlertSoundPositional is a DIFFERENCE, not bothShowSame', () => {
    const A = parseFilter('Show\n\tBaseType == "Gold"\n\tPlayAlertSound 5 300\n').blocks;
    const B = parseFilter('Show\n\tBaseType == "Gold"\n\tPlayAlertSoundPositional 5 300\n').blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothShowDiffer');
    expect(r.buckets.bothShowSame.length).toBe(0);
    expect(r.rows[0].a?.style.builtinSound?.positional).toBe(false);
    expect(r.rows[0].b?.style.builtinSound?.positional).toBe(true);
  });

  it('MINOR 1: CustomAlertSound vs CustomAlertSoundOptional is a DIFFERENCE, not bothShowSame', () => {
    const A = parseFilter('Show\n\tBaseType == "Gold"\n\tCustomAlertSound "s.mp3" 300\n').blocks;
    const B = parseFilter('Show\n\tBaseType == "Gold"\n\tCustomAlertSoundOptional "s.mp3" 300\n').blocks;
    const r = compare(A, B, [item('Gold')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothShowDiffer');
    expect(r.buckets.bothShowSame.length).toBe(0);
    expect(r.rows[0].a?.style.sound?.optional).toBe(false);
    expect(r.rows[0].b?.style.sound?.optional).toBe(true);
  });

  it('MINOR 1: the SAME sound directive, written the same way, is still no difference (the fix must not fabricate one)', () => {
    const mk = (): string => 'Show\n\tBaseType == "Gold"\n\tPlayAlertSoundPositional 5 300\n\tCustomAlertSoundOptional "s.mp3" 200\n';
    const r = compare(parseFilter(mk()).blocks, parseFilter(mk()).blocks, [item('Gold')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothShowSame');
  });

  // MINOR 3. `reachableFacts`' `seen` Set was keyed on the BARE fact key, so the two fact
  // dimensions -- which live in deliberately SEPARATE item slots -- shared one namespace here.
  // A `HasExplicitMod "Liquid "` and a bare `BaseType "Liquid "` both key to `null|Liquid `:
  // whichever came second was skipped as "already seen" and NEVER ENUMERATED.
  it('MINOR 3: a HasExplicitMod key and a BaseType key that collide are still TWO facts, both enumerated', () => {
    expect(hasExplicitModKey({ op: null, values: ['Liquid '] })).toBe(baseTypeKey({ op: null, values: ['Liquid '] }));

    // A pattern-item, so the bare BaseType really is undecidable (and so a fact); the
    // HasExplicitMod condition is always a fact. Both must be pinned, or compare() throws.
    const text = 'Show\n\tHasExplicitMod "Liquid "\nShow\n\tBaseType "Liquid "\nHide\n';
    const A = parseFilter(text).blocks;
    const B = parseFilter(text).blocks;
    const r = compare(A, B, [item('Sceptre', null, true)], EVAL_CTX); // used to THROW
    expect(r.rows[0].bucket).toBe('agreeVisibilityUnknown');
    expect(r.buckets.uncertain.length).toBe(0);
  });

  // MINOR 5. `for (const n of b.unrecognized)` shadowed `const n = blocks.length` in the
  // enclosing evaluate(). Harmless as written, renamed to `u`. Pinned by the behaviour that
  // would break first if the shadow ever bit: an unevaluatable block must still see the FULL
  // block list.
  it('MINOR 5: an unevaluatable block does not truncate the block walk (the shadowed loop variable)', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "Gold"\n\tFutureCondition == "Z"\nHide\n\tBaseType == "Gold"\n');
    const o = evaluate(blocks, item('Gold'), EVAL_CTX);
    expect(o.visibility).toBe('uncertain');
    expect(blocks.length).toBe(2);
  });
});

describe('final-review regressions (golden, against the real filter)', () => {
  // IMPORTANT 4, on the real filter: SetFontSize 40 -> 45 at L3611, inside an ENABLED essence
  // Hide tier. It used to put 48 rows in bothShowDiffer -- ALL 48 of them items BOTH filters
  // HIDE -- and push mineShown from 944 to 992.
  it('REGRESSION 4 (real filter): changing SetFontSize inside an enabled HIDE tier (L3611) changes NOTHING in the item comparison', () => {
    const text = realFilterText();
    const lines = text.split(/\r?\n/);
    expect(lines[3610]).toBe('SetFontSize 40');
    const modified = lines.slice();
    modified[3610] = 'SetFontSize 45';

    const A = parseFilter(text).blocks;
    const control = parseFilter(text).blocks; // identical, parsed separately
    const B = parseFilter(modified.join('\r\n')).blocks; // in-memory copy -- the file is never touched
    const { items } = deriveItemSet([A, B]);

    const rc = compare(A, control, items, DEFAULT_CONTEXT);
    const rm = compare(A, B, items, DEFAULT_CONTEXT);

    expect(rm.buckets.bothShowDiffer.length).toBe(0);
    expect(rm.totals.mineShown).toBe(388);
    expect(rm.totals.theirsShown).toBe(388);
    expect(counts(rm)).toEqual(counts(rc));
    expect(rm.totals).toEqual(rc.totals);

    // It is still a real edit to the file, and the RULE-level diff still says so. "No visible
    // difference" is not the same claim as "no change".
    expect(ruleDiff(A, B).changed.length).toBe(1);
  });

  // IMPORTANT 3, on the real filter. The three defence keywords appear 72x, all inside disabled
  // blocks today. Enabling one is a single FilterBlade toggle -- and used to mean "Internal
  // error, no results at all".
  it('REGRESSION 3 (real filter): a BaseArmour block promoted from disabled to ENABLED does not crash the comparator', () => {
    const text = realFilterText();
    expect(/^#\tBaseArmour > 0$/m.test(text)).toBe(true);

    const A = parseFilter(text).blocks;
    // In memory only: bolt a live BaseArmour-gated Show onto a copy of the filter.
    const B = parseFilter(
      'Show # $type->armourtest $tier->x\n\tBaseType == "Gold"\n\tBaseArmour > 0\n\tSetTextColor 255 0 0 255\n' + text,
    ).blocks;
    const { items } = deriveItemSet([A, B]);
    const r = compare(A, B, items, DEFAULT_CONTEXT); // used to THROW engineBugError
    expect(r.totals.total).toBe(items.length);
    expect(r.boundExceededItems).toBe(0);

    // baseArmour defaults to 0, so `BaseArmour > 0` is decidedly false and the bolted-on block
    // cannot fire: the two filters are behaviourally identical.
    expect(
      r.buckets.onlyMineShows.length + r.buckets.onlyTheirsShows.length + r.buckets.bothShowDiffer.length,
    ).toBe(0);

    // Set the knob and the added block goes live -- and the tool DETECTS it.
    const r2 = compare(A, B, items, { ...DEFAULT_CONTEXT, baseArmour: 500 });
    expect(r2.buckets.onlyTheirsShows.length + r2.buckets.bothShowDiffer.length).toBeGreaterThan(0);
  });

  // IMPORTANT 5, on the real filter. 944 of 1170 items were labelled "Both show, same styling"
  // -- but 556 of those 944 are items NEITHER filter is known to show, while the Uncertain tile
  // read 0.
  it('REGRESSION 5 (real filter): the strictness totals credit a filter ONLY with items it is KNOWN to show', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks, blocks]);
    const r = compare(blocks, blocks, items, DEFAULT_CONTEXT);

    expect(r.totals.mineShown).toBe(388);
    expect(r.totals.visibilityUnknowable).toBe(562);
    expect(r.totals.mineShown + r.buckets.bothHide.length + r.totals.visibilityUnknowable).toBe(1170);

    // The load-bearing cross-check: these are EXACTLY the numbers evaluate() reports for the
    // same items on its own. Comparing a filter against itself can decide precisely what the
    // filter alone can decide.
    let show = 0;
    let hide = 0;
    let unknown = 0;
    for (const it2 of items) {
      const o = evaluate(blocks, it2, DEFAULT_CONTEXT);
      if (o.visibility === 'show') show++;
      else if (o.visibility === 'hide') hide++;
      else unknown++;
    }
    expect({ show, hide, unknown }).toEqual({
      show: r.totals.mineShown,
      hide: r.buckets.bothHide.length,
      unknown: r.totals.visibilityUnknowable,
    });
  });

  // IMPORTANT 6, on the real filter: 123 colour lines are written in the RGB form. Against
  // another author's filter (the tool's whole purpose) comparing them raw fabricates style
  // differences at scale.
  it('REGRESSION 6 (real filter): rewriting all 123 RGB colour lines to explicit RGBA is not a difference', () => {
    const text = realFilterText();
    const RGB = /^(\s*)(SetTextColor|SetBorderColor|SetBackgroundColor)(\s+\d+\s+\d+\s+\d+)\s*$/;
    let rewritten = 0;
    const modified = text
      .split(/\r?\n/)
      .map((l) => {
        const m = RGB.exec(l);
        if (!m) return l;
        rewritten++;
        return m[1] + m[2] + m[3] + ' 255';
      })
      .join('\r\n');
    expect(rewritten).toBe(123);

    const A = parseFilter(text).blocks;
    const B = parseFilter(modified).blocks; // in-memory copy only
    const { items } = deriveItemSet([A, B]);
    const r = compare(A, B, items, DEFAULT_CONTEXT);
    expect(r.buckets.bothShowDiffer.length).toBe(0);
    expect(r.buckets.onlyMineShows.length + r.buckets.onlyTheirsShows.length).toBe(0);
  });

  // THE BLOCKER'S REGRESSION GOLDEN. Deletes ALL NINE active `DisableDropSound True` lines from
  // an in-memory copy of the real filter and compares it against the original.
  //
  // BEFORE THIS FIX: the bucket split came back BIT-IDENTICAL to the unmodified control -- ZERO
  // behavioural differences reported, of any kind -- while 8 hidden items (7 Charms + Arcanist's
  // Etcher) genuinely changed their audible drop sound. The engine COMPUTED the difference and
  // then threw it away. The RULE diff spoke (changed: 8); the BEHAVIOURAL diff said nothing.
  it('THE BLOCKER (real filter): deleting all 9 `DisableDropSound True` lines is now a DETECTED difference on 8 hidden items -- it used to be ZERO', () => {
    const text = realFilterText();
    const DDS = /^\s*DisableDropSound\s+True\s*$/; // ACTIVE only: a '#'-prefixed line is disabled
    const lines = text.split(/\r?\n/);
    const hit: number[] = [];
    lines.forEach((l, i) => {
      if (DDS.test(l)) hit.push(i + 1);
    });
    expect(hit).toEqual([1919, 2258, 3318, 4347, 4357, 4367, 4377, 4387, 5154]);

    const modifiedText = lines.filter((l) => !DDS.test(l)).join('\r\n');
    expect(modifiedText).not.toBe(text);

    const A = parseFilter(text).blocks;
    const control = parseFilter(text).blocks; // identical bytes, parsed SEPARATELY
    const B = parseFilter(modifiedText).blocks; // in-memory copy -- the file is never touched
    const { items } = deriveItemSet([A, B]);

    const rc = compare(A, control, items, DEFAULT_CONTEXT);
    const rm = compare(A, B, items, DEFAULT_CONTEXT);

    expect(JSON.stringify(counts(rm))).not.toBe(JSON.stringify(counts(rc)));

    expect(rm.buckets.bothHideSoundDiffer.length).toBe(8);
    expect(rm.buckets.bothHideSoundDiffer.map((row) => row.item.name).slice().sort()).toEqual(
      [
        'Amethyst Charm', 'Antidote Charm', "Arcanist's Etcher", 'Dousing Charm',
        'Golden Charm', 'Grounding Charm', 'Stone Charm', 'Thawing Charm',
      ].sort(),
    );

    // Every one of them: hidden by BOTH filters, silenced by mine, audible in theirs.
    for (const row of rm.buckets.bothHideSoundDiffer) {
      expect(row.mineVisibility, row.item.name).toBe('hide');
      expect(row.theirsVisibility, row.item.name).toBe('hide');
      expect(row.a?.style.disableDropSound, row.item.name).toBe(true);
      expect(row.b?.style.disableDropSound, row.item.name).toBe(false);
    }

    expect(rm.buckets.onlyMineShows.length + rm.buckets.onlyTheirsShows.length).toBe(0);
    expect(rm.buckets.bothShowDiffer.length).toBe(0);
    expect(rm.totals.mineShown).toBe(388);
    expect(rm.totals.theirsShown).toBe(388);

    // AND THE HONEST REMAINDER. One of the 9 deleted lines (L5154) lives in the filter's FINAL
    // HIDE LAYER, gated by a large Class allowlist the 562 classCandidates:null items cannot be
    // resolved against. For each of those items the worlds GENUINELY DISAGREE about whether this
    // edit changes anything at all. "It depends on the item's true class, which the filters alone
    // cannot tell me" is the honest answer.
    expect(rm.buckets.uncertain.length).toBe(562);
    expect(rm.buckets.agreeVisibilityUnknown.length).toBe(0);
    expect(rm.buckets.bothHide.length).toBe(212);
    expect(rm.buckets.bothShowSame.length).toBe(388);

    // The rule diff always DID see this edit. That was the tell: two channels disagreeing about
    // whether anything changed at all.
    expect(ruleDiff(A, B).changed.length).toBe(8);
  });

  // MINOR 1, on the REAL filter. All 4 plain PlayAlertSound lines sit in
  // `$type->waystones $tier->corrupted8high`, gated `Corrupted True` + `WaystoneTier >= 14`, so
  // the block is decidedly dead at the endgame preset. Turn those two context knobs and the rule
  // is LIVE -- at which point rewriting it as PlayAlertSoundPositional must be DETECTED.
  it('MINOR 1 (real filter): PlayAlertSound -> PlayAlertSoundPositional is DETECTED once the rule can fire -- it was bit-identical to the control before the fix', () => {
    const text = realFilterText();
    const lines = text.split(/\r?\n/);
    const i = lines.findIndex((l) => /^\s*PlayAlertSound\s+\d/.test(l));
    expect(i + 1).toBe(3067);
    expect(lines[i].trim()).toBe('PlayAlertSound 5 300');

    const modified = lines.slice();
    modified[i] = modified[i].replace('PlayAlertSound', 'PlayAlertSoundPositional');

    // The knobs that make the block's own gate (Corrupted + WaystoneTier >= 14) true --
    // and explicitMods 'Unknown', because the detection this test pins flows through the
    // block's HasExplicitMod gate becoming a shared world fact (see the WHY below).
    const CTX = { ...DEFAULT_CONTEXT, corrupted: true, waystoneTier: 14, explicitMods: 'Unknown' };

    const A = parseFilter(text).blocks;
    const control = parseFilter(text).blocks; // identical bytes, separate parse
    const B = parseFilter(modified.join('\r\n')).blocks;
    const { items } = deriveItemSet([A, B]);

    const rc = compare(A, control, items, CTX);
    const rm = compare(A, B, items, CTX);

    expect(rc.buckets.uncertain.length).toBe(0);
    expect(JSON.stringify(counts(rm))).not.toBe(JSON.stringify(counts(rc)));

    // WHY the detection is `uncertain` rather than a decided `bothShowDiffer`: the same block is
    // ALSO gated by `HasExplicitMod >=7 "a" "o" "e" "u" "i" "y"`, a shared world fact no data can
    // settle. In the world where the item carries those mods, the block fires and the two filters
    // SOUND DIFFERENT; in the world where it does not, they are identical.
    expect(rm.buckets.uncertain.length).toBe(463);
    expect(ruleDiff(A, B).changed.length).toBe(1);

    // At the DEFAULT context the block is decidedly dead, so the SAME edit must be invisible -- a
    // right answer, not a miss, and the proof that the detection above is the positional flag
    // rather than an artifact of the comparison.
    const dflt = compare(A, B, items, DEFAULT_CONTEXT);
    expect(JSON.stringify(counts(dflt))).toBe(JSON.stringify(counts(compare(A, control, items, DEFAULT_CONTEXT))));
  });
});
