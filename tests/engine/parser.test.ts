import { describe, expect, it } from 'vitest';

import { evaluate, parseFilter } from '../../src/engine/index';
import { EVAL_CTX, item, realFilterText } from './helpers';

describe('parser (unit)', () => {
  it('parses a Show block with a tag', () => {
    const r = parseFilter('Show # %D7 $type->gold $tier->stack3 !gold_pilehuge\n\tBaseType == "Gold"\n');
    expect(r.blocks.length).toBe(1);
    expect(r.blocks[0].kind).toBe('Show');
    expect(r.blocks[0].enabled).toBe(true);
    expect(r.blocks[0].tag).toEqual({ type: 'gold', tier: 'stack3', style: 'gold_pilehuge' });
  });

  it('column-0 action attaches to the block above, is not a boundary', () => {
    const r = parseFilter('Show # $type->x $tier->y\n\tBaseType == "A"\nCustomAlertSound "s.mp3" 300\n');
    expect(r.blocks.length).toBe(1);
    expect(r.blocks[0].actions.length).toBe(1);
    expect(r.blocks[0].actions[0].keyword).toBe('CustomAlertSound');
  });

  it('disabled block is parsed but marked enabled:false', () => {
    const r = parseFilter('#Show # $type->x $tier->y\n#\tBaseType == "A"\n');
    expect(r.blocks.length).toBe(1);
    expect(r.blocks[0].enabled).toBe(false);
  });

  it('untagged block parses with tag null', () => {
    const r = parseFilter('Hide\n\tClass == "Currency"\n');
    expect(r.blocks[0].tag).toBe(null);
  });

  it('actions may precede conditions', () => {
    const r = parseFilter('Hide\nSetFontSize 18\nDisableDropSound True\n\tClass == "Currency"\n');
    expect(r.blocks[0].actions.length).toBe(2);
    expect(r.blocks[0].conditions.length).toBe(1);
  });

  // --- Regressions for the disabled-block '#'-line discrimination fix ---

  it('banner line inside/after a disabled block does not land in unparsed', () => {
    const r = parseFilter('#Show\n#\tBaseType == "A"\n#===============================\n# [[0100]] SOME SECTION\n');
    expect(r.unparsed).toEqual([]);
  });

  it('unrecognized keyword in a disabled block is surfaced, not dropped, not fabricated', () => {
    const r = parseFilter('#Show # %D1 $type->future $tier->x\n#\tFutureCondition == "Z"\n#\tBaseType == "Real Item"\n');
    expect(r.blocks.length).toBe(1);
    expect(r.blocks[0].conditions.length).toBe(1);
    expect(r.blocks[0].conditions[0].keyword).toBe('BaseType');
    expect(r.unparsed).toEqual([]);
    expect(r.ambiguousDisabled.length).toBe(1);
    expect(r.ambiguousDisabled[0].text).toBe('#\tFutureCondition == "Z"');
    // A DISABLED block is inert in the game -- there is nothing to evaluate, so an
    // unreadable line in one does not make it unevaluatable.
    expect(r.blocks[0].unevaluatable).toBe(false);
  });

  // CRITICAL 1 REGRESSION. An unrecognized keyword inside an ENABLED block used to be
  // DELETED from the block: the line went to `unparsed` only. The block then silently
  // LOST a restriction, so a `Show` gated on a keyword this parser does not know became
  // an UNCONDITIONAL `Show`. The line now stays ON the block AND is still reported in
  // `unparsed` for the banner. Both.
  it('unrecognized keyword in an enabled block lands in unparsed AND stays on the block, marking it unevaluatable', () => {
    const r = parseFilter('Show\n\tBaseType == "Gold"\n\tFutureCondition == "Z"\n');
    expect(r.unparsed.length).toBe(1);
    expect(r.unparsed[0].line).toBe(3);
    expect(r.ambiguousDisabled).toEqual([]);
    expect(r.blocks[0].unevaluatable).toBe(true);
    expect(r.blocks[0].unrecognized.length).toBe(1);
    expect(r.blocks[0].unrecognized[0].keyword).toBe('FutureCondition');
    expect(r.blocks[0].unrecognized[0].unevaluatable).toBe(true);
    expect(r.blocks[0].conditions.length).toBe(1);
  });

  it('CRITICAL 1: an unevaluatable block is an UNKNOWN branch point -- never an unconditional match', () => {
    // Without the fix the `HasImplicitMod` line vanished and this Show fired for every
    // item: `Gold` would have been confidently reported SHOWN.
    const { blocks } = parseFilter('Show\n\tHasImplicitMod >= 6\n\tSetFontSize 40\nHide\n\tBaseType == "Gold"\n');
    const o = evaluate(blocks, item('Gold'), EVAL_CTX);
    expect(o.visibility).toBe('uncertain');
    expect(o.uncertainBecause.some((c) => c.unevaluatable)).toBe(true);
  });

  it('CRITICAL 1: a definitely-false sibling condition still rules an unevaluatable block out', () => {
    // An unreadable line can only ever ADD a restriction, so it can never rescue a block
    // another condition already ruled out.
    const { blocks } = parseFilter('Show\n\tBaseType == "Silver"\n\tHasImplicitMod >= 6\nHide\n\tBaseType == "Gold"\n');
    const o = evaluate(blocks, item('Gold'), EVAL_CTX);
    expect(o.visibility).toBe('hide');
    expect(o.styleUncertain).toBe(false);
  });

  it('a keyword-shaped prose comment inside a disabled block does not become a condition', () => {
    const r = parseFilter('#Show\n#\tBaseType == "A"\n# Class notes for the following section\n');
    expect(r.blocks[0].conditions.length).toBe(1);
    expect(r.blocks[0].conditions.some((c) => c.keyword === 'Class')).toBe(false);
    expect(r.ambiguousDisabled.some((a) => a.text.indexOf('Class notes') !== -1)).toBe(true);
  });
});

describe('parser (golden, against the real filter)', () => {
  it('block counts match the verified filter', () => {
    const { blocks } = parseFilter(realFilterText());
    const active = blocks.filter((b) => b.enabled);
    expect(active.length).toBe(293);
    expect(active.filter((b) => b.kind === 'Show').length).toBe(218);
    expect(active.filter((b) => b.kind === 'Hide').length).toBe(75);
    expect(blocks.filter((b) => !b.enabled).length).toBe(219);
  });

  it('39 Continue statements, all in enabled blocks', () => {
    const { blocks } = parseFilter(realFilterText());
    const n = blocks
      .filter((b) => b.enabled)
      .reduce((acc, b) => acc + b.actions.filter((a) => a.keyword === 'Continue').length, 0);
    expect(n).toBe(39);
  });

  it('135 active CustomAlertSound lines, each attached to a block', () => {
    const { blocks } = parseFilter(realFilterText());
    const n = blocks
      .filter((b) => b.enabled)
      .reduce((acc, b) => acc + b.actions.filter((a) => a.keyword === 'CustomAlertSound').length, 0);
    expect(n).toBe(135);
  });

  it('no Minimal blocks exist', () => {
    expect(/^\s*Minimal\b/m.test(realFilterText())).toBe(false);
  });

  it('every line is understood (no unparsed body lines)', () => {
    const { unparsed } = parseFilter(realFilterText());
    expect(unparsed.map((u) => u.line)).toEqual([]);
  });

  it('ambiguousDisabled surfaces exactly the 14-line residual in the real filter', () => {
    const { ambiguousDisabled } = parseFilter(realFilterText());
    expect(ambiguousDisabled.length).toBe(14);
  });
});
