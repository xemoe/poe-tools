import { describe, expect, it } from 'vitest';

import { parseFilter, ruleDiff } from '../../src/engine/index';
import type { Block } from '../../src/engine/types';
import { realFilterText } from './helpers';

describe('rule diff (unit)', () => {
  it('rule diff unavailable when either filter is untagged', () => {
    const A = parseFilter('Show # $type->x $tier->y\n\tBaseType == "A"\n').blocks;
    const B = parseFilter('Show\n\tBaseType == "A"\n').blocks;
    const d = ruleDiff(A, B);
    expect(d.available).toBe(false);
    expect(!!d.reason).toBe(true);
  });

  it('detects added, removed, and changed blocks by tag', () => {
    const A = parseFilter('Show # $type->a $tier->1\n\tSetFontSize 40\nShow # $type->b $tier->1\n\tSetFontSize 30\n').blocks;
    const B = parseFilter('Show # $type->a $tier->1\n\tSetFontSize 45\nShow # $type->c $tier->1\n\tSetFontSize 30\n').blocks;
    const d = ruleDiff(A, B);
    expect(d.available).toBe(true);
    expect(d.changed.map((c) => c.key)).toEqual(['a|1']);
    expect(d.removed.map((c) => c.key)).toEqual(['b|1']);
    expect(d.added.map((c) => c.key)).toEqual(['c|1']);
  });

  // THE STRICTNESS-DIFFERENCE CASE. Same tag, same conditions/actions, but one side is
  // disabled and the other is enabled -- exactly how a FilterBlade strictness preset differs
  // from another (blocks get disabled, not deleted or rewritten). It must be CHANGED, never
  // silently treated as "the same rule" just because the tag and body text match.
  it('SAME tag but different enabled state is CHANGED -- the strictness-difference case, the most valuable output of this component', () => {
    const A = parseFilter('Show # $type->a $tier->1\n\tBaseType == "X"\n').blocks;
    const B = parseFilter('#Show # $type->a $tier->1\n#\tBaseType == "X"\n').blocks;
    const d = ruleDiff(A, B);
    expect(d.available).toBe(true);
    expect(d.added.length).toBe(0);
    expect(d.removed.length).toBe(0);
    expect(d.changed.map((c) => c.key)).toEqual(['a|1']);
    expect(d.changed[0].mine.enabled).toBe(true);
    expect(d.changed[0].theirs.enabled).toBe(false);
  });

  // DUPLICATE KEYS must not be silently dropped. A naive `Map.set(key, block)` keeps only the
  // LAST block sharing a key, silently losing the earlier one from the diff entirely.
  it('duplicate type|tier keys are not silently dropped', () => {
    const A = parseFilter('Show # $type->a $tier->1\n\tSetFontSize 10\nShow # $type->a $tier->1\n\tSetFontSize 20\n').blocks;
    const B = parseFilter('Show # $type->a $tier->1\n\tSetFontSize 10\n').blocks;
    const d = ruleDiff(A, B);
    expect(d.available).toBe(true);
    expect(d.changed.length).toBe(0);
    expect(d.removed.map((c) => c.key)).toEqual(['a|1']);
    expect(d.duplicateKeys?.some((x) => x.key === 'a|1' && x.mineCount === 2 && x.theirsCount === 1)).toBe(true);
  });

  // A block whose tag comment matched only $tier-> (never $type->) is not "$type->-tagged" at
  // all, even though `b.tag` is still truthy in that case.
  it('a block tagged with $tier-> but no $type-> does not count as $type->-tagged', () => {
    const A = parseFilter('Show # $tier->y\n\tBaseType == "A"\n').blocks;
    const B = parseFilter('Show # $type->x $tier->y\n\tBaseType == "A"\n').blocks;
    expect(A[0].tag).toEqual({ type: null, tier: 'y', style: null });
    expect(ruleDiff(A, B).available).toBe(false);
  });

  // Two blocks sharing a $type->/$tier-> key, identical kind/enabled/conditions/actions,
  // differing ONLY in the `!stylename` token, used to hash to the SAME signature and so came
  // back as a totally silent diff: added:0, removed:0, changed:0.
  it('two blocks identical except for the !style token => changed (the sig() defect this task fixes)', () => {
    const A = parseFilter('Show # $type->gold $tier->stack3 !gold_pilehuge\n\tBaseType == "Gold"\n').blocks;
    const B = parseFilter('Show # $type->gold $tier->stack3 !gold_pilesmall\n\tBaseType == "Gold"\n').blocks;
    const d = ruleDiff(A, B);
    expect(d.available).toBe(true);
    expect(d.added.length).toBe(0);
    expect(d.removed.length).toBe(0);
    expect(d.changed.map((c) => c.key)).toEqual(['gold|stack3']);
    expect(d.changed[0].mine.tag?.style).toBe('gold_pilehuge');
    expect(d.changed[0].theirs.tag?.style).toBe('gold_pilesmall');
  });

  // Condition tuples in sig() have always captured [keyword, op, values]; action tuples
  // captured only [keyword, values], silently dropping op. No action in the real filter
  // currently carries a non-null op, hence 'synthetic'.
  it("two blocks identical except an action's op => changed (synthetic; no real action has a non-null op today)", () => {
    const A = parseFilter('Show # $type->x $tier->y\n\tSetFontSize 40\n').blocks;
    const B = parseFilter('Show # $type->x $tier->y\n\tSetFontSize 40\n').blocks;
    B[0].actions[0].op = '=='; // synthetic: parseBody never assigns actions a non-null op today
    const d = ruleDiff(A, B);
    expect(d.available).toBe(true);
    expect(d.added.length).toBe(0);
    expect(d.removed.length).toBe(0);
    expect(d.changed.map((c) => c.key)).toEqual(['x|y']);
  });
});

describe('rule diff (golden, against the real filter)', () => {
  it('ACCEPTANCE: the real filter diffed against itself reports zero rule differences', () => {
    const { blocks } = parseFilter(realFilterText());
    const d = ruleDiff(blocks, blocks);
    expect(d.available).toBe(true);
    expect([d.added.length, d.removed.length, d.changed.length]).toEqual([0, 0, 0]);
  });

  // THE WHOLE POINT of the sig() fix. Relabels ONLY the `!style` token on the real filter's
  // L127 -- $type->, $tier->, `enabled`, and every condition/action byte are left untouched.
  // Before the fix, ruleDiff reported added:0, removed:0, changed:0 for this exact edit: total
  // silence. Never writes to 0.5/POE2_0_0_5.filter -- the edit is entirely in memory.
  it('THE WHOLE POINT: relabeling ONLY the real !gold_pilehuge style token (L127) to !gold_pilesmall is reported as exactly one changed entry, key gold|stack3 -- was zero before this fix', () => {
    const text = realFilterText();
    const lines = text.split(/\r?\n/);
    expect(lines[126]).toBe('Show # %D7 $type->gold $tier->stack3 !gold_pilehuge');

    const modifiedLines = lines.slice();
    modifiedLines[126] = modifiedLines[126].replace('!gold_pilehuge', '!gold_pilesmall');
    const modifiedText = modifiedLines.join('\r\n');
    expect(modifiedText).not.toBe(text);

    const { blocks: origBlocks } = parseFilter(text);
    const { blocks: modBlocks } = parseFilter(modifiedText);
    const d = ruleDiff(origBlocks, modBlocks);

    expect(d.available).toBe(true);
    expect(d.added.length).toBe(0);
    expect(d.removed.length).toBe(0);
    expect(d.changed.length).toBe(1);
    expect(d.changed[0].key).toBe('gold|stack3');
    expect(d.changed[0].mine.tag?.style).toBe('gold_pilehuge');
    expect(d.changed[0].theirs.tag?.style).toBe('gold_pilesmall');
  });

  // Disables exactly ONE real block in an in-memory copy of the text (prefixes its header and
  // every body line with '#', following the same disabled-directive convention the real file
  // itself uses -- '#' glued directly to the line, no inserted space).
  it('disabling exactly one real block in memory yields exactly one changed rule-diff entry, keyed by its own tag', () => {
    const text = realFilterText();
    const { blocks } = parseFilter(text);
    const target = blocks.find((b) => b.enabled && b.tag && b.tag.type != null);
    expect(target).toBeTruthy();
    if (!target) return;
    const targetIdx = blocks.indexOf(target);
    const nextBlock: Block | undefined = blocks[targetIdx + 1];

    const lines = text.split(/\r?\n/);
    const endLine = nextBlock ? nextBlock.line - 1 : lines.length; // inclusive end of target's own lines
    const modifiedLines = lines.slice();
    for (let ln = target.line; ln <= endLine; ln++) {
      const idx = ln - 1;
      const raw = modifiedLines[idx];
      if (raw.trim() === '') continue; // blank line -- leave alone
      if (raw.trimStart().startsWith('#')) continue; // already a comment/banner -- leave alone
      modifiedLines[idx] = '#' + raw; // glued '#', matches the real disabled-line convention
    }
    const modifiedText = modifiedLines.join('\r\n');
    expect(modifiedText).not.toBe(text);

    const { blocks: modifiedBlocks } = parseFilter(modifiedText);
    const d = ruleDiff(blocks, modifiedBlocks);

    expect(d.available).toBe(true);
    expect(d.added.length).toBe(0);
    expect(d.removed.length).toBe(0);
    expect(d.changed.length).toBe(1);
    expect(d.changed[0].key).toBe(`${target.tag?.type}|${target.tag?.tier}`);
    expect(d.changed[0].mine.enabled).toBe(true);
    expect(d.changed[0].theirs.enabled).toBe(false);
  });

  // MEASURED, not assumed: 511 blocks carry a genuine $type-> tag (of the filter's 512 total
  // blocks -- exactly one block's comment matches $tier-> without a $type-> at all). ZERO of
  // those 511 share a type|tier key -- NeverSink's real tagging scheme is collision-free today.
  // The duplicate-key handling in rulediff.ts is defensive, not load-bearing; this pins the
  // finding so a future collision is noticed rather than silently absorbed.
  it('measures duplicate type|tier keys across every $type->-tagged block in the real filter (enabled + disabled)', () => {
    const { blocks } = parseFilter(realFilterText());
    const tagged = blocks.filter((b) => b.tag && b.tag.type != null);
    const groups = new Map<string, Block[]>();
    for (const b of tagged) {
      const k = `${b.tag?.type}|${b.tag?.tier}`;
      const g = groups.get(k);
      if (!g) groups.set(k, [b]);
      else g.push(b);
    }
    const dupGroups = [...groups.entries()].filter(([, g]) => g.length > 1);
    const duplicateKeyCount = dupGroups.length;
    const duplicateBlockCount = dupGroups.reduce((acc, [, g]) => acc + g.length, 0);

    expect(tagged.length).toBe(511);
    expect(duplicateKeyCount).toBe(0);
    expect(duplicateBlockCount).toBe(0);

    // Confirm ruleDiff itself agrees (never silently drops or invents a different count).
    const d = ruleDiff(blocks, blocks);
    expect(d.duplicateKeys?.length).toBe(duplicateKeyCount);
  });
});
