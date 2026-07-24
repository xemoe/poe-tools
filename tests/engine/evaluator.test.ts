import { describe, expect, it } from 'vitest';

import {
  baseTypeKey, DEFAULT_CONTEXT, deriveItemSet, evaluate, matchCondition, parseFilter, UNDECIDABLE,
} from '../../src/engine/index';
import { EVAL_CTX, item, realFilterText } from './helpers';

describe('evaluator (unit)', () => {
  it('first match without Continue decides visibility', () => {
    const { blocks } = parseFilter('Hide\n\tBaseType == "X"\nShow\n\tBaseType == "X"\n');
    expect(evaluate(blocks, item('X'), EVAL_CTX).visibility).toBe('hide');
  });

  it('Continue falls through and accumulates style', () => {
    const { blocks } = parseFilter(
      'Show\n\tBaseType == "X"\n\tSetFontSize 45\n\tContinue\nShow\n\tBaseType == "X"\n\tSetFontSize 30\n',
    );
    const o = evaluate(blocks, item('X'), EVAL_CTX);
    expect(o.visibility).toBe('show');
    expect(o.style.fontSize).toBe(30);
    expect(o.accumulated.length).toBe(1);
  });

  it('AreaLevel gates the endgame hide layer', () => {
    const { blocks } = parseFilter('Hide\n\tRarity Rare\n\tAreaLevel >= 65\nShow\n\tBaseType == "X"\n');
    expect(evaluate(blocks, item('X'), { ...EVAL_CTX, areaLevel: 82 }).visibility).toBe('hide');
    expect(evaluate(blocks, item('X'), { ...EVAL_CTX, areaLevel: 30 }).visibility).toBe('show');
  });

  it('an undecidable condition yields uncertain, not a guess', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "X"\n\tHasExplicitMod >=7 "a" "o"\n');
    // explicitMods 'Unknown' is the mode where HasExplicitMod is undecided;
    // the 'None' default decides it false (the plain-drop preset).
    const o = evaluate(blocks, item('X'), { ...EVAL_CTX, explicitMods: 'Unknown' });
    expect(o.visibility).toBe('uncertain');
    expect(o.uncertainBecause[0].keyword).toBe('HasExplicitMod');
    expect(evaluate(blocks, item('X'), EVAL_CTX).visibility).toBe('hide');
  });

  it('bare BaseType is a substring match', () => {
    const { blocks } = parseFilter('Show\n\tBaseType "Omen "\n');
    expect(evaluate(blocks, item('Omen Sceptre'), EVAL_CTX).visibility).toBe('show');
    expect(evaluate(blocks, item('Chaos Orb'), EVAL_CTX).visibility).toBe('hide');
  });

  it('unresolved class makes a Class condition uncertain', () => {
    const { blocks } = parseFilter('Show\n\tClass == "Currency"\n');
    expect(evaluate(blocks, item('X'), EVAL_CTX).visibility).toBe('uncertain');
  });

  // A pattern-item stands for SOME concrete name N containing the pattern string P. Two
  // of the three answers below are PROVABLE from that premise alone -- these are proofs,
  // not guesses, and the "never guess" rule was never a licence to refuse to reason.
  it('a pattern item PROVES the BaseType conditions it can, and stays honestly uncertain on the one it cannot', () => {
    const pattern = item('Omen ', null, true);

    const provenTrue = parseFilter('Show\n\tBaseType "Omen "\nHide\n').blocks;
    expect(evaluate(provenTrue, pattern, EVAL_CTX).visibility).toBe('show');

    const provenFalse = parseFilter('Show\n\tBaseType == "Chaos Orb"\nHide\n').blocks;
    expect(evaluate(provenFalse, pattern, EVAL_CTX).visibility).toBe('hide');

    const undecidable = parseFilter('Show\n\tBaseType "Sceptre"\nHide\n').blocks;
    const o = evaluate(undecidable, pattern, EVAL_CTX);
    expect(o.visibility).toBe('uncertain');
    expect(o.uncertainBecause[0].keyword).toBe('BaseType');
  });

  // The undecidable case above is a FACT ABOUT THE ITEM, identical for both filters -- so
  // it is pinnable, exactly like HasExplicitMod, and pinning it must fully decide the
  // filter. This is the mechanism compare()'s world enumeration depends on.
  it('a pattern item with its BaseType facts PINNED is fully decided -- the shared-world mechanism', () => {
    const { blocks } = parseFilter('Show\n\tBaseType "Sceptre"\nHide\n');
    const key = baseTypeKey(blocks[0].conditions[0]);
    const base = item('Omen ', null, true);

    const yes = evaluate(blocks, { ...base, baseTypeFacts: { [key]: true } }, EVAL_CTX);
    const no = evaluate(blocks, { ...base, baseTypeFacts: { [key]: false } }, EVAL_CTX);
    expect(yes.visibility).toBe('show');
    expect(no.visibility).toBe('hide');
    expect(yes.styleUncertain).toBe(false);
    expect(no.styleUncertain).toBe(false);
  });

  it('the exact and substring shapes of the same BaseType value are two DIFFERENT facts', () => {
    const exact = parseFilter('Show\n\tBaseType == "Medium"\n').blocks[0].conditions[0];
    const bare = parseFilter('Show\n\tBaseType "Medium"\n').blocks[0].conditions[0];
    expect(baseTypeKey(exact)).not.toBe(baseTypeKey(bare));
  });

  it('the Class tri-state over a candidate set: full overlap decides true (Divine Orb shape)', () => {
    const { blocks } = parseFilter('Show\n\tClass == "Incubators" "Stackable Currency"\n');
    const o = evaluate(blocks, item('Divine Orb', ['Incubators', 'Stackable Currency']), EVAL_CTX);
    expect(o.visibility).toBe('show');
  });

  it('the Class tri-state over a candidate set: partial overlap is uncertain, not a guess', () => {
    const { blocks } = parseFilter('Show\n\tClass == "Rings"\n');
    const o = evaluate(blocks, item('Y', ['Rings', 'Belts']), EVAL_CTX);
    expect(o.visibility).toBe('uncertain');
  });

  it('UNDECIDABLE is exposed as the produced interface artifact and contains only the genuinely undecidable keywords', () => {
    expect(UNDECIDABLE instanceof Set).toBe(true);
    expect(UNDECIDABLE.has('HasExplicitMod')).toBe(true);
    expect(UNDECIDABLE.size).toBe(1);
  });

  it('TwiceCorrupted, Mirrored, Identified, AnyEnchantment, WaystoneTier, AlwaysShow, UnidentifiedItemTier, GemLevel, DropLevel, Width, Height, IsVaalUnique, HasVaalUniqueMod, BaseArmour, BaseEvasion and BaseEnergyShield are NOT undecidable -- they are context-driven (the fix)', () => {
    for (const kw of [
      'TwiceCorrupted', 'Mirrored', 'Identified', 'AnyEnchantment', 'WaystoneTier',
      'AlwaysShow', 'UnidentifiedItemTier', 'GemLevel', 'DropLevel', 'Width', 'Height',
      'IsVaalUnique', 'HasVaalUniqueMod', 'BaseArmour', 'BaseEvasion', 'BaseEnergyShield',
    ]) {
      expect(UNDECIDABLE.has(kw), `${kw} must no longer be in UNDECIDABLE`).toBe(false);
    }
  });

  // --- Context-driven boolean item-states ---

  it('the exact poison rule: TwiceCorrupted True + Rarity Rare does NOT match when ctx.corrupted is false -- the block is skipped, not uncertain', () => {
    const { blocks } = parseFilter(
      'Show # $type->exotic->state $tier->twicecorruptedrare\n\tTwiceCorrupted True\n\tRarity Rare\n',
    );
    const o = evaluate(blocks, item('X'), { ...EVAL_CTX, corrupted: false });
    expect(o.visibility).toBe('hide');
    expect(o.decidedBy).toBe(null);
  });

  it('TwiceCorrupted True matches when ctx.corrupted && ctx.twiceCorrupted are both true', () => {
    const { blocks } = parseFilter(
      'Show # $type->exotic->state $tier->twicecorruptedrare\n\tTwiceCorrupted True\n\tRarity Rare\n',
    );
    const o = evaluate(blocks, item('X'), { ...EVAL_CTX, corrupted: true, twiceCorrupted: true });
    expect(o.visibility).toBe('show');
  });

  it('Mirrored True, Identified True, AnyEnchantment True and WaystoneTier >= 10 each evaluate from context, not unknown', () => {
    const x = item('X');

    const mirrored = parseFilter('Show\n\tMirrored True\n').blocks;
    expect(evaluate(mirrored, x, { ...EVAL_CTX, mirrored: true }).visibility).toBe('show');
    expect(evaluate(mirrored, x, { ...EVAL_CTX, mirrored: false }).visibility).toBe('hide');

    const identified = parseFilter('Show\n\tIdentified True\n').blocks;
    expect(evaluate(identified, x, { ...EVAL_CTX, identified: true }).visibility).toBe('show');
    expect(evaluate(identified, x, { ...EVAL_CTX, identified: false }).visibility).toBe('hide');

    const enchant = parseFilter('Show\n\tAnyEnchantment True\n').blocks;
    expect(evaluate(enchant, x, { ...EVAL_CTX, enchanted: true }).visibility).toBe('show');
    expect(evaluate(enchant, x, { ...EVAL_CTX, enchanted: false }).visibility).toBe('hide');

    const waystone = parseFilter('Show\n\tWaystoneTier >= 10\n').blocks;
    expect(evaluate(waystone, x, { ...EVAL_CTX, waystoneTier: 15 }).visibility).toBe('show');
    expect(evaluate(waystone, x, { ...EVAL_CTX, waystoneTier: 0 }).visibility).toBe('hide');
  });

  it('AlwaysShow, IsVaalUnique and HasVaalUniqueMod (booleans) each evaluate from context, not unknown', () => {
    const x = item('X');

    const alwaysShow = parseFilter('Show\n\tAlwaysShow True\n').blocks;
    expect(evaluate(alwaysShow, x, { ...EVAL_CTX, alwaysShow: true }).visibility).toBe('show');
    expect(evaluate(alwaysShow, x, { ...EVAL_CTX, alwaysShow: false }).visibility).toBe('hide');

    const vaalUnique = parseFilter('Show\n\tIsVaalUnique True\n').blocks;
    expect(evaluate(vaalUnique, x, { ...EVAL_CTX, isVaalUnique: true }).visibility).toBe('show');
    expect(evaluate(vaalUnique, x, { ...EVAL_CTX, isVaalUnique: false }).visibility).toBe('hide');

    const vaalMod = parseFilter('Show\n\tHasVaalUniqueMod True\n').blocks;
    expect(evaluate(vaalMod, x, { ...EVAL_CTX, hasVaalUniqueMod: true }).visibility).toBe('show');
    expect(evaluate(vaalMod, x, { ...EVAL_CTX, hasVaalUniqueMod: false }).visibility).toBe('hide');
  });

  it('UnidentifiedItemTier, GemLevel, DropLevel, Width and Height (numeric) each evaluate from context, not unknown', () => {
    const x = item('X');

    const uit = parseFilter('Show\n\tUnidentifiedItemTier >= 4\n').blocks;
    expect(evaluate(uit, x, { ...EVAL_CTX, unidentifiedItemTier: 5 }).visibility).toBe('show');
    expect(evaluate(uit, x, { ...EVAL_CTX, unidentifiedItemTier: 0 }).visibility).toBe('hide');

    const gem = parseFilter('Show\n\tGemLevel >= 20\n').blocks;
    expect(evaluate(gem, x, { ...EVAL_CTX, gemLevel: 20 }).visibility).toBe('show');
    expect(evaluate(gem, x, { ...EVAL_CTX, gemLevel: 0 }).visibility).toBe('hide');

    const drop = parseFilter('Show\n\tDropLevel < 8\n').blocks;
    expect(evaluate(drop, x, { ...EVAL_CTX, dropLevel: 5 }).visibility).toBe('show');
    expect(evaluate(drop, x, { ...EVAL_CTX, dropLevel: 10 }).visibility).toBe('hide');

    const width = parseFilter('Show\n\tWidth <= 2\n').blocks;
    expect(evaluate(width, x, { ...EVAL_CTX, width: 2 }).visibility).toBe('show');
    expect(evaluate(width, x, { ...EVAL_CTX, width: 3 }).visibility).toBe('hide');

    const height = parseFilter('Show\n\tHeight 1\n').blocks;
    expect(evaluate(height, x, { ...EVAL_CTX, height: 1 }).visibility).toBe('show');
    expect(evaluate(height, x, { ...EVAL_CTX, height: 2 }).visibility).toBe('hide');
  });

  it('Corrupted with a missing value is unknown, not true', () => {
    // A malformed condition must never be treated as an automatic match -- the old code's
    // `|| (c.values[0] === undefined)` clause did exactly that.
    const { blocks } = parseFilter('Show\n\tCorrupted\n');
    const o = evaluate(blocks, item('X'), EVAL_CTX);
    expect(o.visibility).toBe('uncertain');
    expect(o.uncertainBecause[0].keyword).toBe('Corrupted');
  });

  it('HasExplicitMod is still uncertain under explicitMods "Unknown" -- and decidably false under the "None" preset', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "X"\n\tHasExplicitMod >=7 "a" "o"\n');
    expect(evaluate(blocks, item('X'), { ...EVAL_CTX, explicitMods: 'Unknown' }).visibility).toBe('uncertain');
    expect(evaluate(blocks, item('X'), EVAL_CTX).visibility).toBe('hide');
  });

  // --- Two-world (possible-worlds) evaluation ---

  it('two-world: a might-match Show block followed by a definite Show decides show, not uncertain', () => {
    const { blocks } = parseFilter('Show\n\tClass == "Currency"\nShow\n\tBaseType == "X"\n');
    const o = evaluate(blocks, item('X'), EVAL_CTX);
    expect(o.visibility).toBe('show');
    expect(o.uncertainBecause).toEqual([]);
  });

  it('two-world: a might-match Hide block followed by a definite Hide decides hide, not uncertain', () => {
    const { blocks } = parseFilter('Hide\n\tClass == "Currency"\nHide\n\tBaseType == "X"\n');
    expect(evaluate(blocks, item('X'), EVAL_CTX).visibility).toBe('hide');
  });

  it('two-world: a might-match Show block followed by a definite Hide DISAGREE -- genuinely uncertain', () => {
    const { blocks } = parseFilter('Show\n\tClass == "Currency"\nHide\n\tBaseType == "X"\n');
    const o = evaluate(blocks, item('X'), EVAL_CTX);
    expect(o.visibility).toBe('uncertain');
    expect(o.uncertainBecause[0].keyword).toBe('Class');
  });

  it('two-world: worlds agree on visibility but the might-match block changes styling -> decided, styleUncertain true', () => {
    const { blocks } = parseFilter(
      'Show\n\tClass == "Currency"\n\tSetFontSize 45\n\tContinue\nShow\n\tBaseType == "X"\n',
    );
    const o = evaluate(blocks, item('X'), EVAL_CTX);
    expect(o.visibility).toBe('show');
    expect(o.uncertainBecause).toEqual([]);
    expect(o.styleUncertain).toBe(true);
  });

  // The old capped two-world SEARCH reported this exact construction as 'uncertain' +
  // branchCapHit -- a resource limit standing in for what was, provably, always a decided
  // answer. The exact linear DP has no search to cap: an ambiguous Continue block's two
  // worlds both resume at the same next index, so V(i) = V(i+1) for all 35 of these.
  it('DP: a long chain of 30+ unknown Continue blocks that all lead to the same visibility is DECIDED, not uncertain', () => {
    let text = '';
    for (let i = 0; i < 35; i++) text += 'Show\n\tBaseType == "X"\n\tHasExplicitMod >=1 "a"\n\tContinue\n';
    const { blocks } = parseFilter(text);
    const o = evaluate(blocks, item('X'), { ...EVAL_CTX, explicitMods: 'Unknown' });
    expect(o.visibility).toBe('hide');
    expect(o.styleUncertain).toBe(true);
  });

  it('two-world: HasExplicitMod ambiguity that leads to a real disagreement is still uncertain, never guessed', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "X"\n\tHasExplicitMod >=1 "a"\nHide\n\tBaseType == "X"\n');
    const o = evaluate(blocks, item('X'), { ...EVAL_CTX, explicitMods: 'Unknown' });
    expect(o.visibility).toBe('uncertain');
    expect(o.uncertainBecause[0].keyword).toBe('HasExplicitMod');
  });
});

describe('evaluator (golden, against the real filter)', () => {
  // THE HEADLINE CASE the two-world fix exists for. Under the OLD single-path evaluator
  // only 5/379 named unique bases decided (the rest trapped the instant L282 -- Class
  // unknown, no BaseType at all -- "might matched").
  it('a real unique base (named in a Show-tier $type->uniques block) is DECIDED, not uncertain, once both worlds are explored', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const ctx = { ...DEFAULT_CONTEXT, rarity: 'Unique' };

    const expected: Record<string, string[] | null> = {
      'Abyss Tablet': null,
      'Grand Spear': null,
      Emerald: ['Jewels'],
    };
    for (const name of Object.keys(expected)) {
      const it2 = items.find((i) => i.name === name);
      expect(it2, `${name} must be in the derived item set`).toBeTruthy();
      expect(it2?.classCandidates).toEqual(expected[name]);
      if (!it2) continue;
      expect(evaluate(blocks, it2, ctx).visibility, `${name}: both worlds agree -- decided`).toBe('show');
    }
  });

  // The complementary half: a real unique base whose own tier HIDES it must still come
  // back uncertain -- this proves the fix distinguishes genuine agreement from genuine
  // disagreement rather than just optimistically assuming 'show'.
  it('a real unique base whose own tier HIDES it stays honestly uncertain (worlds genuinely disagree), not optimistically shown', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const giantMaul = items.find((i) => i.name === 'Giant Maul');
    expect(giantMaul).toBeTruthy();
    if (!giantMaul) return;
    expect(evaluate(blocks, giantMaul, { ...DEFAULT_CONTEXT, rarity: 'Unique' }).visibility).toBe('uncertain');
  });

  it('across all 379 real unique-tagged BaseType names, the two-world fix raises decided answers from a handful to a real fraction (pinned, not just improved)', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const ctx = { ...DEFAULT_CONTEXT, rarity: 'Unique' };

    const uniqueNames = new Set<string>();
    for (const b of blocks) {
      if (!b.enabled || !b.tag || b.tag.type !== 'uniques') continue;
      for (const c of b.conditions) {
        if (c.keyword === 'BaseType' && c.op === '==') for (const v of c.values) uniqueNames.add(v);
      }
    }
    expect(uniqueNames.size).toBe(379);

    let decided = 0;
    let uncertain = 0;
    for (const name of uniqueNames) {
      const it2 = items.find((i) => i.name === name);
      if (!it2) continue;
      const v = evaluate(blocks, it2, ctx).visibility;
      if (v === 'uncertain') uncertain++;
      else decided++;
    }
    expect({ decided, uncertain }).toEqual({ decided: 93, uncertain: 286 });
  });

  it("Divine Orb decides 'show' end-to-end at the default endgame context -- no longer uncertain", () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const divineOrb = items.find((i) => i.name === 'Divine Orb');
    expect(divineOrb).toBeTruthy();
    if (!divineOrb) return;
    expect(divineOrb.classCandidates?.slice().sort()).toEqual(['Incubators', 'Stackable Currency']);

    const o = evaluate(blocks, divineOrb, EVAL_CTX);
    expect(o.visibility).toBe('show');
    expect(o.decidedBy?.tag?.type).toBe('currency');
    expect(o.styleUncertain).toBe(false);
  });

  it('isolated confirmation: Divine Orb decides true against the real currency block (Task 3 design goal)', () => {
    const { blocks: allBlocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([allBlocks]);
    const divineOrb = items.find((i) => i.name === 'Divine Orb');
    expect(divineOrb).toBeTruthy();
    if (!divineOrb) return;
    const blocks = allBlocks.filter((b) => b.line >= 3300); // just above L3322
    const o = evaluate(blocks, divineOrb, EVAL_CTX);
    expect(o.visibility).toBe('show');
    expect(o.decidedBy?.tag?.type).toBe('currency');
  });

  // A generic Rare ring stand-in. Now that AlwaysShow/UnidentifiedItemTier are pinned by
  // Context, the early rules gated on them DEFINITIVELY fail to match instead of forking
  // two live worlds -- so this item is FULLY DECIDED at both area levels.
  it('a generic Rare Iron Ring stand-in end-to-end: now FULLY DECIDED at both area levels (AlwaysShow/UnidentifiedItemTier are pinned by Context, not forked)', () => {
    const { blocks } = parseFilter(realFilterText());
    const ironRing = item('Iron Ring', ['Rings']);

    const maps = evaluate(blocks, ironRing, { ...DEFAULT_CONTEXT, areaLevel: 82 });
    expect(maps.visibility).toBe('hide');
    expect(maps.uncertainBecause).toEqual([]);

    const lvl = evaluate(blocks, ironRing, { ...DEFAULT_CONTEXT, areaLevel: 30 });
    expect(lvl.visibility).toBe('show');
    expect(lvl.uncertainBecause).toEqual([]);
    expect(lvl.styleUncertain).toBe(false);
  });

  // The REAL derived "Iron Ring" (as opposed to the hand-built stand-in above): its
  // classCandidates is null (it co-occurs only in conflicting/disjoint Class sets, the
  // identical shape as 'Unset Ring'/'Tawhoan Tower Shield'), so every Class condition on
  // its path remains genuinely unresolved. Both area levels are honestly uncertain, and
  // the branching reasons are now Class/HasExplicitMod ONLY -- AlwaysShow and
  // UnidentifiedItemTier are pinned by Context and no longer contribute.
  it('the REAL derived "Iron Ring" (not the synthetic stand-in) is genuinely, provably uncertain at both areaLevel 82 and 30, purely from its unresolved Class', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    const ironRing = items.find((i) => i.name === 'Iron Ring');
    expect(ironRing).toBeTruthy();
    if (!ironRing) return;
    expect(ironRing.classCandidates).toBe(null);

    const maps = evaluate(blocks, ironRing, { ...DEFAULT_CONTEXT, areaLevel: 82 });
    expect(maps.visibility).toBe('uncertain');
    expect(maps.uncertainBecause.some((c) => c.keyword === 'Class' && c.line === 5150)).toBe(true);
    expect(maps.uncertainBecause.every((c) => c.keyword === 'Class' || c.keyword === 'HasExplicitMod')).toBe(true);

    const lvl = evaluate(blocks, ironRing, { ...DEFAULT_CONTEXT, areaLevel: 30 });
    expect(lvl.visibility).toBe('uncertain');
    expect(lvl.uncertainBecause.some((c) => c.keyword === 'Class')).toBe(true);
    expect(lvl.uncertainBecause.every((c) => c.keyword === 'Class' || c.keyword === 'HasExplicitMod')).toBe(true);
  });

  it('the real L2251 Class+AreaLevel gate decides Iron Ring exactly as designed, confirmed in isolation from the earlier sections', () => {
    const { blocks: allBlocks } = parseFilter(realFilterText());
    const blocks = allBlocks.filter((b) => b.line >= 2200); // just above L2251
    const ironRing = item('Iron Ring', ['Rings']);
    const base = { ...DEFAULT_CONTEXT, areaLevel: 82 };

    const maps = evaluate(blocks, ironRing, base);
    expect(maps.visibility).toBe('hide');
    expect(maps.decidedBy?.tag?.tier).toBe('raresendgame');

    const lvl = evaluate(blocks, ironRing, { ...base, areaLevel: 30 });
    const decided = lvl.decidedBy;
    expect(!decided || !decided.tag || decided.tag.tier !== 'raresendgame').toBe(true);
  });

  // The headline "is this tool useful or drowning in non-answers" measure. These same
  // three numbers are what the comparator reports as bothShowSame / bothHide /
  // agreeVisibilityUnknown when the real filter is compared against itself -- as they must
  // be: comparing a filter with itself can decide exactly the items the filter alone can.
  it('endgame show/hide/uncertain counts are pinned against the real filter (regression guard)', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    let show = 0;
    let hide = 0;
    let uncertain = 0;
    for (const it2 of items) {
      const o = evaluate(blocks, it2, EVAL_CTX);
      if (o.visibility === 'show') show++;
      else if (o.visibility === 'hide') hide++;
      else uncertain++;
    }
    expect(items.length).toBe(1170);
    expect({ show, hide, uncertain }).toEqual({ show: 388, hide: 220, uncertain: 562 });
  });

  it('every item with resolved classCandidates (singleton or multi) decides cleanly -- zero uncertain among them', () => {
    const { blocks } = parseFilter(realFilterText());
    const { items } = deriveItemSet([blocks]);
    let resolvedShow = 0;
    let resolvedHide = 0;
    let resolvedUncertain = 0;
    for (const it2 of items) {
      if (!it2.classCandidates) continue;
      const v = evaluate(blocks, it2, EVAL_CTX).visibility;
      if (v === 'show') resolvedShow++;
      else if (v === 'hide') resolvedHide++;
      else resolvedUncertain++;
    }
    expect(resolvedUncertain).toBe(0);
    expect(resolvedShow + resolvedHide).toBe(551);
  });
});

describe('evaluator (PoE1 conditions)', () => {
  const cond = (keyword: string, op: '==' | '>=' | '<=' | '=' | '>' | '<' | null, values: string[]) =>
    ({ keyword, op, values, line: 1, raw: '' });

  it('MapTier 0 means "not a map" -- tier-gated map rules fail rather than guess', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "X"\n\tMapTier >= 14\nHide\n\tBaseType == "X"\n');
    expect(evaluate(blocks, item('X'), EVAL_CTX).visibility).toBe('hide');
    expect(evaluate(blocks, item('X'), { ...EVAL_CTX, mapTier: 16 }).visibility).toBe('show');
  });

  it('CorruptedMods enforces the corruption implication: uncorrupted => zero corrupted implicits', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "X"\n\tCorruptedMods >= 1\nHide\n\tBaseType == "X"\n');
    const withMods = { ...EVAL_CTX, corruptedMods: 2 };
    expect(evaluate(blocks, item('X'), withMods).visibility).toBe('hide'); // corrupted is still false
    expect(evaluate(blocks, item('X'), { ...withMods, corrupted: true }).visibility).toBe('show');
  });

  it('PoE1 boolean knobs answer from context; the defaults mean "plain item"', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "X"\n\tReplica True\nHide\n\tBaseType == "X"\n');
    expect(evaluate(blocks, item('X'), EVAL_CTX).visibility).toBe('hide');
    expect(evaluate(blocks, item('X'), { ...EVAL_CTX, replica: true }).visibility).toBe('show');
  });

  it('Exarch/Eater implicit conditions are numeric TIERS, not booleans', () => {
    const { blocks } = parseFilter('Show\n\tBaseType == "X"\n\tHasSearingExarchImplicit >= 1\nHide\n\tBaseType == "X"\n');
    expect(evaluate(blocks, item('X'), EVAL_CTX).visibility).toBe('hide');
    expect(evaluate(blocks, item('X'), { ...EVAL_CTX, hasSearingExarchImplicit: 4 }).visibility).toBe('show');
  });

  it('GemQualityType is bare membership; an ordering operator is an unhandled shape', () => {
    const x = item('X');
    expect(matchCondition(cond('GemQualityType', null, ['Anomalous', 'Divergent']), x, EVAL_CTX)).toBe(false);
    expect(matchCondition(cond('GemQualityType', null, ['Superior']), x, EVAL_CTX)).toBe(true);
    expect(matchCondition(cond('GemQualityType', '>=', ['Anomalous']), x, EVAL_CTX)).toBe('unknown');
  });

  it('a Sockets letter-form is unknown only when sockets exist; zero sockets decides it false', () => {
    const x = item('X');
    // EVAL_CTX has sockets 0: zero sockets of EVERY color, so a monotone-
    // positive letter form is decidably false -- same world the numeric form
    // already decides. With sockets present, colors are unmodeled -> unknown.
    expect(matchCondition(cond('Sockets', '>=', ['3WWW']), x, EVAL_CTX)).toBe(false);
    expect(matchCondition(cond('Sockets', '>=', ['3WWW']), x, { ...EVAL_CTX, sockets: 6 })).toBe('unknown');
    // A "<" form is vacuously satisfiable at zero -- never decided false there.
    expect(matchCondition(cond('Sockets', '<', ['5R']), x, EVAL_CTX)).toBe('unknown');
    expect(matchCondition(cond('Sockets', '>=', ['3']), x, EVAL_CTX)).toBe(false);
    expect(matchCondition(cond('Mirrored', '>=', ['6']), x, EVAL_CTX)).toBe('unknown');
    expect(matchCondition(cond('Mirrored', null, ['Perhaps']), x, EVAL_CTX)).toBe('unknown');
  });

  it('SocketGroup: decidably false at zero sockets, unknown once sockets exist', () => {
    const x = item('X');
    expect(matchCondition(cond('SocketGroup', null, ['RGB']), x, EVAL_CTX)).toBe(false);
    expect(matchCondition(cond('SocketGroup', null, ['RGB']), x, { ...EVAL_CTX, sockets: 3 })).toBe('unknown');
  });
});
