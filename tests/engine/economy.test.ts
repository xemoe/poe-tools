// tests/engine/economy.test.ts
//
// The poe.ninja -> (Item, Context) mapping layer. Unit tests drive synthetic
// snapshots against synthetic filters built in memory; the golden section
// evaluates hand-built lines against BOTH real filters on disk and pins the
// outcomes that follow from the mapping rules (never guessed, always measured).
import { describe, expect, it } from 'vitest';

import {
  buildEconomyEntries, convertValue, isEconomySnapshot,
} from '../../src/engine/economy';
import type { EconomyLine, EconomySnapshot } from '../../src/engine/economy';
import { DEFAULT_CONTEXT, evaluate } from '../../src/engine/evaluator';
import { parseFilter } from '../../src/engine/parser';
import { poe1FilterText, realFilterText } from './helpers';

const line = (over: Partial<EconomyLine> & Pick<EconomyLine, 'name' | 'ninjaType'>): EconomyLine => ({
  baseType: over.name,
  value: 1,
  ...over,
});

const snapshot = (game: 'poe1' | 'poe2', lines: EconomyLine[]): EconomySnapshot => ({
  game,
  league: 'TestLeague',
  fetchedAt: '2026-07-17T00:00:00.000Z',
  primary: game === 'poe1' ? 'chaos' : 'divine',
  rates: { divine: 0.0016 },
  lines,
});

describe('isEconomySnapshot (unit)', () => {
  it('accepts a well-formed snapshot', () => {
    expect(isEconomySnapshot(snapshot('poe1', [line({ name: 'Divine Orb', ninjaType: 'Currency' })]))).toBe(true);
  });

  it('rejects non-objects, wrong game, missing league, bad rates, bad lines', () => {
    expect(isEconomySnapshot(null)).toBe(false);
    expect(isEconomySnapshot([])).toBe(false);
    expect(isEconomySnapshot({ ...snapshot('poe1', []), game: 'poe3' })).toBe(false);
    expect(isEconomySnapshot({ ...snapshot('poe1', []), league: '' })).toBe(false);
    expect(isEconomySnapshot({ ...snapshot('poe1', []), rates: { divine: 'x' } })).toBe(false);
    expect(isEconomySnapshot({ ...snapshot('poe1', []), lines: [{ name: 'X' }] })).toBe(false);
    expect(isEconomySnapshot({
      ...snapshot('poe1', [{ ...line({ name: 'X', ninjaType: 'Currency' }), value: Number.NaN }]),
    })).toBe(false);
  });
});

describe('convertValue (unit)', () => {
  const snap = snapshot('poe1', []);

  it('returns the value unchanged for the primary currency', () => {
    expect(convertValue(snap, 100, 'chaos')).toBe(100);
  });

  it('multiplies by the rate for a listed currency', () => {
    expect(convertValue(snap, 1000, 'divine')).toBeCloseTo(1.6);
  });

  it('returns null rather than guessing for unknown or zero rates', () => {
    expect(convertValue(snap, 100, 'exalted')).toBeNull();
    expect(convertValue({ ...snap, rates: { divine: 0 } }, 100, 'divine')).toBeNull();
  });
});

describe('buildEconomyEntries (unit)', () => {
  // A filter that pins class evidence for one base name, exactly the way
  // deriveItemSet harvests it (exact BaseType== alongside exact Class==).
  const evidenceFilter = parseFilter([
    'Show',
    '\tClass == "Warstaves"',
    '\tBaseType == "Ezomyte Staff"',
    '\tSetFontSize 45',
    '',
  ].join('\n'));

  it('classHint wins, filter evidence is the fallback, otherwise null', () => {
    const snap = snapshot('poe1', [
      line({ name: 'Divine Orb', ninjaType: 'Currency', classHint: 'Stackable Currency' }),
      line({ name: 'Soulwrest', baseType: 'Ezomyte Staff', ninjaType: 'UniqueWeapon' }),
      line({ name: 'Totally Unknown Thing', ninjaType: 'UniqueWeapon' }),
    ]);
    const entries = buildEconomyEntries(snap, [evidenceFilter.blocks], DEFAULT_CONTEXT);
    expect(entries[0].item.classCandidates).toEqual(['Stackable Currency']);
    expect(entries[1].item.classCandidates).toEqual(['Warstaves']);
    expect(entries[2].item.classCandidates).toBeNull();
  });

  it('the Item is the BASE TYPE, never the unique display name, and never a pattern', () => {
    const snap = snapshot('poe1', [line({ name: 'Soulwrest', baseType: 'Ezomyte Staff', ninjaType: 'UniqueWeapon' })]);
    const [entry] = buildEconomyEntries(snap, [evidenceFilter.blocks], DEFAULT_CONTEXT);
    expect(entry.item.name).toBe('Ezomyte Staff');
    expect(entry.item.isPattern).toBe(false);
  });

  it('Unique* buckets pin Rarity Unique; everything else pins Normal', () => {
    const snap = snapshot('poe1', [
      line({ name: 'Soulwrest', ninjaType: 'UniqueWeapon' }),
      line({ name: 'Divine Orb', ninjaType: 'Currency' }),
      line({ name: 'Two-Toned Boots', ninjaType: 'BaseType' }),
    ]);
    const [unique, currency, base] = buildEconomyEntries(snap, [], DEFAULT_CONTEXT);
    expect(unique.ctx.rarity).toBe('Unique');
    expect(currency.ctx.rarity).toBe('Normal');
    expect(base.ctx.rarity).toBe('Normal');
  });

  it('line facts override the base context; absent facts keep it', () => {
    const snap = snapshot('poe1', [
      line({ name: 'Soulwrest', ninjaType: 'UniqueWeapon', links: 6, corrupted: true }),
      line({ name: 'Farrul, First of the Plains', ninjaType: 'UniqueWeapon' }),
    ]);
    const [linked, plain] = buildEconomyEntries(snap, [], DEFAULT_CONTEXT);
    expect(linked.ctx.linkedSockets).toBe(6);
    expect(linked.ctx.sockets).toBe(6);
    expect(linked.ctx.corrupted).toBe(true);
    expect(plain.ctx.linkedSockets).toBe(DEFAULT_CONTEXT.linkedSockets);
    expect(plain.ctx.corrupted).toBe(DEFAULT_CONTEXT.corrupted);
  });

  it('maps, blighted maps, gems, and crafting bases pin their facts', () => {
    const snap = snapshot('poe1', [
      line({ name: 'Vaal Temple Map', ninjaType: 'Map', mapTier: 16 }),
      line({ name: 'Blighted Glacier Map', ninjaType: 'BlightedMap', mapTier: 14 }),
      line({ name: 'Blight-ravaged Glacier Map', ninjaType: 'BlightRavagedMap', mapTier: 14 }),
      line({ name: 'Awakened Enlighten Support', ninjaType: 'SkillGem', gemLevel: 5, gemQuality: 20, corrupted: true }),
      line({ name: 'Two-Toned Boots', ninjaType: 'BaseType', levelRequired: 86 }),
    ]);
    const [map, blighted, ravaged, gem, base] = buildEconomyEntries(snap, [], DEFAULT_CONTEXT);
    expect(map.ctx.mapTier).toBe(16);
    expect(blighted.ctx.blightedMap).toBe(true);
    expect(ravaged.ctx.uberBlightedMap).toBe(true);
    expect(gem.ctx.gemLevel).toBe(5);
    expect(gem.ctx.quality).toBe(20);
    expect(gem.ctx.corrupted).toBe(true);
    expect(base.ctx.itemLevel).toBe(86);
  });

  it('the ImbuedGem bucket pins NEITHER imbued NOR transfiguredGem (it is a mix we cannot split)', () => {
    // poe.ninja's "ImbuedGem" bucket mixes transfigured gems and ordinary
    // gems, and is NOT the filter's `Imbued` artefact flag. Pinning either flag
    // would be a confident wrong answer, so both stay at their defaults and the
    // gem evaluates by class/name/level/quality only.
    const snap = snapshot('poe1', [
      line({ name: 'Cyclone', ninjaType: 'ImbuedGem', gemLevel: 20, classHint: 'Skill Gems' }),
      line({ name: 'Spark of Unpredictability', ninjaType: 'ImbuedGem', gemLevel: 20, classHint: 'Skill Gems' }),
    ]);
    const [plain, transfigured] = buildEconomyEntries(snap, [], DEFAULT_CONTEXT);
    expect(plain.ctx.imbued).toBe(false);
    expect(plain.ctx.transfiguredGem).toBe(false);
    expect(transfigured.ctx.imbued).toBe(false);
    expect(transfigured.ctx.transfiguredGem).toBe(false);
  });

  it('levelRequired is item level ONLY on crafting-base buckets, never on uniques', () => {
    const snap = snapshot('poe1', [line({ name: 'Soulwrest', ninjaType: 'UniqueWeapon', levelRequired: 60 })]);
    const [entry] = buildEconomyEntries(snap, [], DEFAULT_CONTEXT);
    expect(entry.ctx.itemLevel).toBe(DEFAULT_CONTEXT.itemLevel);
  });

  it('Replica uniques pin ctx.replica; non-uniques named Replica do not', () => {
    const snap = snapshot('poe1', [
      line({ name: 'Replica Headhunter', baseType: 'Leather Belt', ninjaType: 'UniqueAccessory' }),
      line({ name: 'Replica Prototype', ninjaType: 'Currency' }),
    ]);
    const [unique, currency] = buildEconomyEntries(snap, [], DEFAULT_CONTEXT);
    expect(unique.ctx.replica).toBe(true);
    expect(currency.ctx.replica).toBe(false);
  });

  it('Normal-rarity entries pin every HasExplicitMod condition false; moddable rarities stay unknown', () => {
    const hemFilter = parseFilter([
      'Show',
      '\tHasExplicitMod "of the Underground" "Subterranean"',
      '\tSetFontSize 45',
      'Hide',
      '\tBaseType == "Scroll of Wisdom" "Ezomyte Staff"',
      '',
    ].join('\n'));
    const snap = snapshot('poe1', [
      line({ name: 'Scroll of Wisdom', ninjaType: 'Currency' }), // Normal -> mods impossible
      line({ name: 'Soulwrest', baseType: 'Ezomyte Staff', ninjaType: 'UniqueWeapon' }), // Unique -> could have them
    ]);
    const [scroll, unique] = buildEconomyEntries(snap, [hemFilter.blocks], DEFAULT_CONTEXT);
    expect(evaluate(hemFilter.blocks, scroll.item, scroll.ctx).visibility).toBe('hide');
    expect(evaluate(hemFilter.blocks, unique.item, unique.ctx).visibility).toBe('uncertain');
  });

  it('never mutates the caller base context', () => {
    const base = { ...DEFAULT_CONTEXT };
    const snap = snapshot('poe1', [line({ name: 'Soulwrest', ninjaType: 'UniqueWeapon', links: 6, corrupted: true })]);
    buildEconomyEntries(snap, [], base);
    expect(base).toEqual(DEFAULT_CONTEXT);
  });
});

describe('economy entries vs the REAL filters (golden)', () => {
  it('poe1: Divine Orb (currency exchange line) is shown by the real filter', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const snap = snapshot('poe1', [
      line({ name: 'Divine Orb', ninjaType: 'Currency', classHint: 'Stackable Currency', value: 618 }),
    ]);
    const [entry] = buildEconomyEntries(snap, [blocks], DEFAULT_CONTEXT);
    const outcome = evaluate(blocks, entry.item, entry.ctx);
    expect(outcome.visibility).toBe('show');
    expect(outcome.decidedBy).not.toBeNull();
  });

  it('poe2: Divine Orb is shown by the real filter', () => {
    const { blocks } = parseFilter(realFilterText());
    const snap = snapshot('poe2', [
      line({ name: 'Divine Orb', ninjaType: 'Currency', classHint: 'Stackable Currency', value: 1 }),
    ]);
    const [entry] = buildEconomyEntries(snap, [blocks], DEFAULT_CONTEXT);
    const outcome = evaluate(blocks, entry.item, entry.ctx);
    expect(outcome.visibility).toBe('show');
  });

  it('poe1: a plain Scroll of Wisdom is hidden by the real 5-UBER-STRICT filter', () => {
    const { blocks } = parseFilter(poe1FilterText());
    const snap = snapshot('poe1', [
      line({ name: 'Scroll of Wisdom', ninjaType: 'Currency', classHint: 'Stackable Currency', value: 0.001 }),
    ]);
    const [entry] = buildEconomyEntries(snap, [blocks], DEFAULT_CONTEXT);
    const outcome = evaluate(blocks, entry.item, entry.ctx);
    expect(outcome.visibility).toBe('hide');
  });

  it('poe1: an ImbuedGem entry is judged as a GEM, not by the artefact `Imbued True` rule', () => {
    // Regression guard for the ImbuedGem->ctx.imbued mapping bug: pinning
    // ctx.imbued=true routed every transfigured gem to the filter's ungated
    // `Imbued True` artefact/anyimbued Show rule (a confident wrong verdict).
    // With no gem-mechanic flag pinned, it must be decided by a gem-tiering
    // block (tagged `gems->...`) reached via its Skill Gems class.
    const { blocks } = parseFilter(poe1FilterText());
    const snap = snapshot('poe1', [
      line({ name: 'Spark of Unpredictability', ninjaType: 'ImbuedGem', classHint: 'Skill Gems', gemLevel: 20, value: 100 }),
    ]);
    const [entry] = buildEconomyEntries(snap, [blocks], DEFAULT_CONTEXT);
    const outcome = evaluate(blocks, entry.item, entry.ctx);
    expect(outcome.decidedBy?.tag?.type).toMatch(/^gems/);
    expect(outcome.decidedBy?.tag?.type).not.toContain('artefact');
  });
});
