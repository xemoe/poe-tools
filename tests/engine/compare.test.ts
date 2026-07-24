import { describe, expect, it } from 'vitest';

import {
  compare, DEFAULT_CONTEXT, deriveItemSet, evaluate, hasExplicitModKey, parseFilter,
} from '../../src/engine/index';
import type { Bucket, CompareResult } from '../../src/engine/types';
import { EVAL_CTX, item, realFilterText } from './helpers';

const counts = (r: CompareResult): Record<string, number> => {
  const o: Record<string, number> = {};
  for (const k of Object.keys(r.buckets)) o[k] = r.buckets[k as Bucket].length;
  return o;
};

describe('comparator (unit)', () => {
  it('A hides X, B shows X -> onlyTheirsShows', () => {
    const A = parseFilter('Hide\n\tBaseType == "X"\n').blocks;
    const B = parseFilter('Show\n\tBaseType == "X"\n').blocks;
    const r = compare(A, B, [item('X')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('onlyTheirsShows');
    expect(r.buckets.onlyTheirsShows.length).toBe(1);
  });

  it('both show X with different SetFontSize -> bothShowDiffer', () => {
    const A = parseFilter('Show\n\tBaseType == "X"\n\tSetFontSize 45\n').blocks;
    const B = parseFilter('Show\n\tBaseType == "X"\n\tSetFontSize 30\n').blocks;
    const r = compare(A, B, [item('X')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothShowDiffer');
  });

  // THE KEY ONE. Both filters carry the IDENTICAL text: a quest-items-style exemption
  // (Show, Class == two names, no BaseType) plus the item's own Hide tier. The item's class
  // is wholly unresolvable. Verdict-vs-verdict would call this 'uncertain' for EACH filter
  // separately. Comparing IN THE SAME WORLD: they agree in every world.
  //
  // But they agree on an outcome that is 'show' in one world and 'hide' in another --
  // nobody knows whether this item is shown. `agreeVisibilityUnknown` says exactly, and
  // only, what is true: no difference, visibility not knowable. It is emphatically NOT
  // `uncertain` -- the comparison itself is decided.
  it('THE KEY ONE: unresolvable-class item, identical quest-exemption + identical Hide tier in both filters -> agreement, never uncertain', () => {
    const text = 'Show\n\tClass == "Instance Local Items" "Quest Items"\nHide\n\tBaseType == "Ghost Maul"\n';
    const A = parseFilter(text).blocks;
    const B = parseFilter(text).blocks; // parsed separately -- NOT the same array reference
    const r = compare(A, B, [item('Ghost Maul')], EVAL_CTX);
    expect(r.buckets.uncertain.length).toBe(0);
    expect(
      r.buckets.onlyMineShows.length + r.buckets.onlyTheirsShows.length + r.buckets.bothShowDiffer.length,
    ).toBe(0);
    expect(r.rows[0].bucket).toBe('agreeVisibilityUnknown');
    expect(r.rows[0].visibilityDecided).toBe(false);
    expect(r.rows[0].mineVisibility).toBe(null);
    expect(r.totals.mineShown).toBe(0);
    expect(r.totals.theirsShown).toBe(0);
    expect(r.totals.visibilityUnknowable).toBe(1);
  });

  it('worlds genuinely disagree on the BUCKET (filters differ only inside one world) -> uncertain', () => {
    const A = parseFilter('Show\n\tClass == "Foo"\nHide\n\tBaseType == "Widget"\n').blocks;
    const B = parseFilter('Hide\n\tClass == "Foo"\nShow\n\tBaseType == "Widget"\n').blocks;
    const r = compare(A, B, [item('Widget')], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('uncertain');
    expect(r.buckets.bothShowSame.length).toBe(0);
    expect(r.buckets.onlyMineShows.length).toBe(0);
  });

  it('a genuinely undecidable condition on only one side -> uncertain, never counted elsewhere', () => {
    const A = parseFilter('Show\n\tBaseType == "X"\n\tHasExplicitMod >=1 "a"\n').blocks;
    const B = parseFilter('Show\n\tBaseType == "X"\n').blocks;
    // Mod-worlds are enumerated only under explicitMods 'Unknown'; the row is
    // honestly uncertain there (fact-true world agrees, fact-false world differs).
    const r = compare(A, B, [item('X')], { ...EVAL_CTX, explicitMods: 'Unknown' });
    expect(r.rows[0].bucket).toBe('uncertain');
    expect(r.buckets.bothShowSame.length).toBe(0);
    // Under the plain-drop preset the gate decides false: a decided difference.
    expect(compare(A, B, [item('X')], EVAL_CTX).rows[0].bucket).toBe('onlyTheirsShows');
  });

  it('a resolved classCandidates item (Divine-Orb shape) compares in a single world, no forking needed', () => {
    const text = 'Show\n\tClass == "Incubators" "Stackable Currency"\n\tBaseType == "Divine Orb"\n';
    const A = parseFilter(text).blocks;
    const B = parseFilter('Hide\n\tBaseType == "Divine Orb"\n').blocks;
    const r = compare(A, B, [item('Divine Orb', ['Incubators', 'Stackable Currency'])], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('onlyMineShows');
  });

  // --- PATTERN-ITEM BaseType AS A SHARED WORLD FACT ---
  //
  // `BaseType "Sceptre"` asked of the pattern-item "Omen " is genuinely undecidable IN
  // ISOLATION. But it is a fact about the ITEM -- the SAME fact for both filters -- so two
  // IDENTICAL filters must still prove they agree. Left as an intra-filter unknown (the old
  // model), each side independently returned 'uncertain' and the row was `uncertain`: the
  // real filter's 6 pattern-items were a permanent noise floor under every comparison.
  it('THE FIX, in miniature: a pattern-item with an undecidable BaseType, in two IDENTICAL filters -> agreement, never uncertain', () => {
    const text = 'Show\n\tBaseType "Sceptre"\nHide\n\tBaseType "Omen "\n';
    const A = parseFilter(text).blocks;
    const B = parseFilter(text).blocks; // separate parse -- NOT the same array reference
    expect(A).not.toBe(B);
    const r = compare(A, B, [item('Omen ', null, true)], EVAL_CTX);
    expect(r.buckets.uncertain.length).toBe(0);
    expect(r.rows[0].bucket).toBe('agreeVisibilityUnknown');
    expect(r.rows[0].visibilityDecided).toBe(false);
  });

  it('and it stays honest: mirror-image filters differing behind the SAME pattern fact -> uncertain, never a false agreement', () => {
    const A = parseFilter('Show\n\tBaseType "Sceptre"\nHide\n').blocks;
    const B = parseFilter('Hide\n\tBaseType "Sceptre"\nShow\n').blocks;
    const r = compare(A, B, [item('Omen ', null, true)], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('uncertain');
    expect(r.buckets.bothShowSame.length).toBe(0);
    expect(r.buckets.bothHide.length).toBe(0);
    expect(r.buckets.agreeVisibilityUnknown.length).toBe(0);
  });

  // THE ENUMERATION BOUND MUST FAIL LOUD, NOT SILENTLY. `1 << n` is a 32-BIT SIGNED shift:
  // at n = 32 JavaScript wraps the shift count modulo 32, so `1 << 32` is 1 -- a filter with
  // 32 distinct reachable facts would have computed `combos = 1`, sailed under WORLD_BOUND,
  // and "compared" the item in ONE ARBITRARY WORLD, then reported the result as DECIDED.
  it('an item exceeding the enumeration bound is reported UNCERTAIN and flagged -- never sampled, never silently un-enumerated', () => {
    let text = '';
    for (let i = 0; i < 32; i++) text += 'Show\n\tBaseType == "X"\n\tHasExplicitMod >=1 "mod' + i + '"\n';
    text += 'Hide\n';
    const A = parseFilter(text).blocks;
    const B = parseFilter(text).blocks;
    const r = compare(A, B, [item('X')], { ...EVAL_CTX, explicitMods: 'Unknown' });

    expect(r.boundExceededItems).toBe(1);
    expect(r.rows[0].bucket).toBe('uncertain');
    expect(r.buckets.agreeVisibilityUnknown.length).toBe(0);
    expect(r.rows[0].visibilityDecided).toBe(false);
  });

  it('a pattern-item difference that holds in every world is DETECTED, not blurred into uncertain', () => {
    const A = parseFilter('Show\n\tBaseType "Omen "\n').blocks; // PROVEN to match the pattern
    const B = parseFilter('Hide\n\tBaseType "Omen "\n').blocks;
    const r = compare(A, B, [item('Omen ', null, true)], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('onlyMineShows');
  });

  // BUG 1 REGRESSION: "both uncertain with matching style => they agree" -- DELETED.
  //
  // A: Show if HasExplicitMod, else an unconditional catch-all Hide. B: the MIRROR IMAGE.
  // A shows the item EXACTLY when B hides it: total disagreement. Yet both filters used to
  // evaluate to 'uncertain' with IDENTICAL (all-null) styles, and the deleted rule bucketed
  // them as `bothHide` -- reporting two mirror-image filters as having NO difference.
  it('BUG 1 REGRESSION: mirror-image Show-if-HasExplicitMod-else-Hide vs Hide-if-HasExplicitMod-else-Show must NOT bucket as agreement', () => {
    const A = parseFilter('Show\n\tHasExplicitMod >=1 "SomeMod"\nHide\n').blocks;
    const B = parseFilter('Hide\n\tHasExplicitMod >=1 "SomeMod"\nShow\n').blocks;
    const r = compare(A, B, [item('X')], { ...EVAL_CTX, explicitMods: 'Unknown' });
    expect(r.rows[0].bucket).not.toBe('bothHide');
    expect(r.rows[0].bucket).not.toBe('bothShowSame');
    expect(r.rows[0].bucket).toBe('uncertain');
    expect(r.buckets.bothHide.length).toBe(0);
    expect(r.buckets.bothShowSame.length).toBe(0);
    // The plain-drop preset decides both gates false -- a decided disagreement,
    // still never an agreement bucket.
    expect(compare(A, B, [item('X')], EVAL_CTX).rows[0].bucket).toBe('onlyTheirsShows');
  });

  // The "no uncertainty inside a fully-pinned world" invariant, exercised through evaluate()
  // directly -- the mechanism the comparator's throw-on-violation safety net depends on.
  it('a world with a pinned singleton class AND pinned HasExplicitMod facts is impossible to leave a non-pattern item uncertain', () => {
    const { blocks } = parseFilter('Show\n\tClass == "Rings" "Amulets"\n\tHasExplicitMod >=1 "Foo"\nHide\n');
    const hemCond = blocks[0].conditions.find((c) => c.keyword === 'HasExplicitMod');
    expect(hemCond).toBeTruthy();
    if (!hemCond) return;
    const key = hasExplicitModKey(hemCond);
    const oTrue = evaluate(blocks, { ...item('X', ['Rings']), hasExplicitModFacts: { [key]: true } }, EVAL_CTX);
    const oFalse = evaluate(blocks, { ...item('X', ['Rings']), hasExplicitModFacts: { [key]: false } }, EVAL_CTX);
    expect(oTrue.visibility).not.toBe('uncertain');
    expect(oFalse.visibility).not.toBe('uncertain');
    expect(oTrue.visibility).toBe('show');
    expect(oFalse.visibility).toBe('hide');
  });
});

describe('comparator (golden, against the real filter)', () => {
  // THE ACCEPTANCE TEST. The most important test in the project: compare the REAL filter
  // against ITSELF. Every difference bucket MUST be empty and `uncertain` MUST be zero.
  //
  // IT MUST COMPARE TWO SEPARATE PARSES. It used to pass the SAME `blocks` ARRAY to both
  // sides -- and compare() has a `blocksA === blocksB` shortcut, so THE TEST NEVER EXERCISED
  // THE COMPARISON LOGIC AT ALL. It took a reference-identity fast path no real user can ever
  // take: a user drops two FILES, which are always two separate parses, even when the bytes
  // are identical. Fed two separate parses of the SAME BYTES, the old engine reported 6
  // `uncertain` rows (the pattern-items).
  it('ACCEPTANCE TEST: the real filter vs a SEPARATE PARSE of itself yields zero differences and zero uncertainty', () => {
    const text = realFilterText();
    const parseA = parseFilter(text).blocks; // parse #1
    const parseA2 = parseFilter(text).blocks; // parse #2 -- same bytes, DIFFERENT objects
    expect(parseA).not.toBe(parseA2);

    const { items } = deriveItemSet([parseA, parseA2]);
    expect(items.length).toBe(1170);
    expect(items.filter((i) => i.isPattern).length).toBe(6);

    const r = compare(parseA, parseA2, items, DEFAULT_CONTEXT);

    expect(r.buckets.onlyTheirsShows.length).toBe(0);
    expect(r.buckets.onlyMineShows.length).toBe(0);
    expect(r.buckets.bothShowDiffer.length).toBe(0);
    expect(r.buckets.bothHideSoundDiffer.length).toBe(0);
    expect(r.buckets.uncertain.length).toBe(0);
    expect(
      r.buckets.bothShowSame.length + r.buckets.bothHide.length + r.buckets.agreeVisibilityUnknown.length,
    ).toBe(1170);
    expect(r.boundExceededItems).toBe(0);
  });

  // THE SHORTCUT IS A PERFORMANCE OPTIMISATION AND NOTHING ELSE. It used to also carry a
  // correctness special-case that skipped 'uncertain' worlds, so the shortcut path reported
  // 0 uncertain where the general path reported 6.
  it('the blocksA === blocksB shortcut and the general path produce IDENTICAL buckets on the real filter', () => {
    const text = realFilterText();
    const A = parseFilter(text).blocks;
    const A2 = parseFilter(text).blocks;
    const { items } = deriveItemSet([A, A2]);

    const viaShortcut = compare(A, A, items, DEFAULT_CONTEXT); // blocksA === blocksB
    const viaGeneral = compare(A, A2, items, DEFAULT_CONTEXT); // the real user's path

    expect(counts(viaShortcut)).toEqual(counts(viaGeneral));
    expect(viaShortcut.totals).toEqual(viaGeneral.totals);
    expect(viaGeneral.buckets.uncertain.length).toBe(0);

    // Row for row, not just in aggregate.
    const rowKey = (r: CompareResult): string =>
      r.rows.map((row) => row.item.name + '|' + row.bucket + '|' + row.mineVisibility + '|' + row.theirsVisibility).join('\n');
    expect(rowKey(viaShortcut)).toBe(rowKey(viaGeneral));
  });

  // 388 / 220 / 562 are not new numbers: they are EXACTLY the show / hide / uncertain split
  // evaluate() alone reports for the same 1170 items at the same context. That identity is the
  // point -- comparing a filter against itself can decide precisely the items the filter alone
  // can decide, and not one more.
  it('same-world self-comparison bucket counts are pinned against the real filter (regression guard)', () => {
    const text = realFilterText();
    const blocks = parseFilter(text).blocks;
    const blocks2 = parseFilter(text).blocks; // SEPARATE parse -- the real code path
    const { items } = deriveItemSet([blocks, blocks2]);
    const r = compare(blocks, blocks2, items, DEFAULT_CONTEXT);
    expect(counts(r)).toEqual({
      onlyTheirsShows: 0,
      onlyMineShows: 0,
      bothShowDiffer: 0,
      bothHideSoundDiffer: 0,
      bothShowSame: 388,
      bothHide: 220,
      agreeVisibilityUnknown: 562,
      uncertain: 0,
    });
    expect(r.totals).toEqual({
      mineShown: 388, theirsShown: 388, visibilityUnknowable: 562, uncertain: 0, total: 1170,
    });
  });

  it('the comparator detects a real, deliberately-introduced difference against a modified copy of the real filter', () => {
    const text = realFilterText();
    const { blocks } = parseFilter(text);
    const modifiedText = text.replace(
      'Show # $type->currency $tier->s !apex_stier',
      'Hide # $type->currency $tier->s !apex_stier',
    );
    expect(modifiedText).not.toBe(text);
    const { blocks: modifiedBlocks } = parseFilter(modifiedText);
    const { items } = deriveItemSet([blocks, modifiedBlocks]);
    const r = compare(blocks, modifiedBlocks, items, DEFAULT_CONTEXT);
    expect(r.buckets.onlyMineShows.length).toBeGreaterThan(0);
    expect(r.buckets.onlyTheirsShows.length).toBe(0);
  });

  // BUG 2 REGRESSION: class worlds harvested only from `Class ==` made a bare/substring Class
  // condition dead code for every item, always. 0.5/POE2_0_0_5.filter:4113,
  // `Class "Map Fragments" "Tablet"`, is the ONLY Class condition of either shape in the entire
  // real filter that ever names "Map Fragments" or "Tablet".
  it('BUG 2 REGRESSION: flipping the real L4113 Class "Map Fragments" "Tablet" rule Show->Hide in memory is now a DETECTED, non-zero difference (was zero)', () => {
    const text = realFilterText();
    const { blocks } = parseFilter(text);
    const modifiedText = text.replace(
      'Show # $type->fragments->generic $tier->restex !utility_unknownitem',
      'Hide # $type->fragments->generic $tier->restex !utility_unknownitem',
    );
    expect(modifiedText).not.toBe(text);
    const { blocks: modifiedBlocks } = parseFilter(modifiedText);

    // Direct, unambiguous proof the rule is live: a synthetic item pinned to a SINGLE concrete
    // "Tablet" class shows the flip firing exactly as expected.
    const direct = compare(blocks, modifiedBlocks, [item('Some Tablet Stand-in', ['Tablet'])], DEFAULT_CONTEXT);
    expect(direct.rows[0].bucket).toBe('onlyMineShows');

    // PROVEN against the REAL derived item set: before the fix, comparing this exact flip
    // against the original produced bucket counts BYTE-IDENTICAL to the self-comparison
    // baseline -- literally ZERO detected difference, of any kind, anywhere.
    const { items } = deriveItemSet([blocks, modifiedBlocks]);
    const r = compare(blocks, modifiedBlocks, items, DEFAULT_CONTEXT);

    const selfItems = deriveItemSet([blocks, blocks]).items;
    const selfBase = compare(blocks, blocks, selfItems, DEFAULT_CONTEXT);

    expect(JSON.stringify(counts(r))).not.toBe(JSON.stringify(counts(selfBase)));
    expect(r.buckets.uncertain.length).toBeGreaterThan(0);
  });

  // Deletes the entire real currency $tier->s block (an exact 24-name BaseType list, no
  // Continue) from a copy of the filter -- a stronger perturbation than a flip.
  it("the comparator detects exactly one deleted Show block's effect on the real filter, and nothing spurious", () => {
    const text = realFilterText();
    const { blocks } = parseFilter(text);
    const target = blocks.find((b) => b.enabled && b.tag && b.tag.type === 'currency' && b.tag.tier === 's');
    expect(target).toBeTruthy();
    if (!target) return;
    const targetIdx = blocks.indexOf(target);
    const nextBlock = blocks[targetIdx + 1];
    const baseTypeCond = target.conditions.find((c) => c.keyword === 'BaseType');
    expect(baseTypeCond).toBeTruthy();
    if (!baseTypeCond) return;
    const targetBaseTypes = baseTypeCond.values;
    expect(targetBaseTypes.length).toBe(24);

    // Delete the block's lines from the RAW TEXT, in memory only -- never touching
    // 0.5/POE2_0_0_5.filter itself.
    const lines = text.split(/\r?\n/);
    const modifiedLines = lines.slice(0, target.line - 1).concat(lines.slice(nextBlock.line - 1));
    const modifiedText = modifiedLines.join('\r\n');
    const { blocks: modifiedBlocks } = parseFilter(modifiedText);
    expect(modifiedBlocks.length).toBe(blocks.length - 1);

    const { items } = deriveItemSet([blocks, modifiedBlocks]);
    const r = compare(blocks, modifiedBlocks, items, DEFAULT_CONTEXT);

    // Removing the block means those 24 items now fall through to a LATER, less-specific
    // currency tier with different styling -- still shown by both, so the detected difference
    // is styling, not visibility.
    expect(r.buckets.onlyMineShows.length).toBe(0);
    expect(r.buckets.onlyTheirsShows.length).toBe(0);
    expect(r.buckets.bothShowDiffer.length).toBe(24);
    const diffNames = r.buckets.bothShowDiffer.map((row) => row.item.name).slice().sort();
    expect(diffNames).toEqual(targetBaseTypes.slice().sort());

    // THE PATTERN-ITEM NOISE FLOOR IS GONE. This used to be `uncertain.length === 6` -- the 6
    // real pattern-items came back uncertain in EVERY comparison of two separately-parsed
    // filters, however trivial the edit.
    expect(r.buckets.uncertain.length).toBe(0);
  });
});

describe('compare (PoE1 undecidable conditions)', () => {
  // The BaseArmour crash shape, PoE1 edition: a keyword evaluate() answers 'unknown'
  // for that compare() never enumerates as a world fact. The parser marks
  // SocketGroup (and residual weird-shape HasInfluence) nodes `unevaluatable: true`,
  // so the residual uncertainty is honest-and-surfaced (causedOnlyByUnevaluatable)
  // -- rows land in `uncertain`, the engine-bug backstop stays silent, and the UI
  // keeps its results.
  it('an influence-gated rule decides by the influence knob -- hidden for a plain drop, a real diff for an influenced one', () => {
    const A = parseFilter(
      'Show\n\tBaseType == "Ring"\n\tHasInfluence Shaper\n\tSetFontSize 45\nHide\n\tBaseType == "Ring"\n',
    ).blocks;
    const B = parseFilter('Hide\n\tBaseType == "Ring"\n').blocks;
    // Default context is a plain, uninfluenced drop: the Shaper gate decides
    // FALSE, so both filters hide -- not uncertain. Undecidable-by-design here
    // used to umbrella whole NeverSink tier compares into 100% uncertainty
    // (semi-strict enables `$type->influenced->all` blocks with no Class gate).
    const plain = compare(A, B, [item('Ring')], EVAL_CTX);
    expect(plain.rows[0].bucket).toBe('bothHide');
    // Flip the knob: the drop IS Shaper-influenced -- a real visibility diff.
    const shaper = compare(A, B, [item('Ring')], { ...EVAL_CTX, influence: 'Shaper' });
    expect(shaper.rows[0].bucket).toBe('onlyMineShows');
  });

  it('a SocketGroup-gated style difference is uncertain -- not asserted equal, not a crash', () => {
    const mk = (color: string): string =>
      'Show\n\tBaseType == "Body"\n\tSocketGroup "RGB"\n\tSetTextColor ' + color +
      '\n\tContinue\nShow\n\tBaseType == "Body"\n';
    const A = parseFilter(mk('255 0 0')).blocks;
    const B = parseFilter(mk('0 0 255')).blocks;
    // Sockets must EXIST for the colors to be an open question -- at the
    // default sockets 0 the group is decidably absent and both sides agree.
    const socketed = { ...EVAL_CTX, sockets: 6 };
    const r = compare(A, B, [item('Body')], socketed);
    expect(r.rows[0].bucket).toBe('uncertain');
    const rZero = compare(A, B, [item('Body')], EVAL_CTX);
    expect(rZero.rows[0].bucket).toBe('bothShowSame');
  });
});

describe('compare (multi-candidate class worlds)', () => {
  // Found by the first run against the REAL PoE1 filter ("Murderous Eye Jewel",
  // candidates {Abyss Jewels, Jewels}): a Class condition matching only SOME of a
  // multi-candidate item's candidates answered 'unknown' inside a world the
  // comparator believed fully pinned -> engineBugError, no results at all. Each
  // candidate is now its own world.
  it('a Class condition that SPLITS a multi-candidate set is enumerated, not a crash', () => {
    const blocks = parseFilter('Show\n\tClass == "Abyss Jewels"\nHide\n').blocks;
    const jewel = { name: 'Murderous Eye Jewel', classCandidates: ['Abyss Jewels', 'Jewels'], isPattern: false };
    const r = compare(blocks, blocks, [jewel], EVAL_CTX); // must not throw
    // The filters (trivially) agree in every world, but on an outcome that varies
    // with the unknown class -- the honest bucket for that is agreeVisibilityUnknown.
    expect(r.rows[0].bucket).toBe('agreeVisibilityUnknown');
    expect(r.rows[0].visibilityDecided).toBe(false);
  });

  it('a NON-splitting condition still decides a multi-candidate item outright', () => {
    const blocks = parseFilter('Show\n\tClass == "Abyss Jewels" "Jewels"\nHide\n').blocks;
    const jewel = { name: 'Murderous Eye Jewel', classCandidates: ['Abyss Jewels', 'Jewels'], isPattern: false };
    const r = compare(blocks, blocks, [jewel], EVAL_CTX);
    expect(r.rows[0].bucket).toBe('bothShowSame');
    expect(r.rows[0].mineVisibility).toBe('show');
  });
});
