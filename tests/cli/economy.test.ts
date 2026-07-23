// tests/cli/economy.test.ts
//
// The poe.ninja snapshot CLI, driven entirely by FIXTURE JSON shaped like real
// API responses (captured July 2026) and a stubbed fetch. No test here touches
// the network, and none reads the committed tools/economy.*.js files -- those
// are regenerated artifacts; these tests must fail only about the LOGIC.
import { describe, expect, it } from 'vitest';

import {
  cleanModText, dedupeLines, extractCore, extractSnapshot, gemQualityFromVariant, GAME_APIS, main,
  mapTierFromDetailsId, normalizeExchange, normalizeStash, parseArgs, parseLeagues, renderDataFile,
} from '../../src/cli/economy';
import type { FetchLike } from '../../src/cli/economy';
import type { EconomyLine, EconomySnapshot } from '../../src/engine/economy';

// ---------------------------------------------------------------------------
// Fixtures -- field-for-field the shapes the live endpoints returned.
// ---------------------------------------------------------------------------

const POE1_STASH_UNIQUE = {
  lines: [
    {
      id: 7632, name: 'Soulwrest', levelRequired: 60, baseType: 'Ezomyte Staff', links: 6,
      itemClass: 3, sparkLine: { totalChange: -2.5, data: [] }, itemType: 'Staff',
      chaosValue: 185580, exaltedValue: 45044, divineValue: 300, count: 1,
      detailsId: 'soulwrest-ezomyte-staff-6l', listingCount: 62,
      icon: 'https://web.poecdn.com/gen/image/abc/Soulwrest.png',
      explicitModifiers: [
        { text: 'Minions deal (30-40)% increased Damage', optional: false },
        { text: '+(60-80) to maximum [EnergyShield|Energy Shield]', optional: false },
        { text: 42 }, // malformed entry -> skipped, never crashes
      ],
    },
    { id: 1, name: 'No Price', baseType: 'Ezomyte Staff' }, // no chaosValue -> skipped
    { id: 2, chaosValue: 5 }, // no name -> skipped
  ],
};

const POE1_STASH_GEM = {
  lines: [
    {
      id: 142121, name: 'Awakened Enlighten Support', levelRequired: 80, variant: '5c',
      itemClass: 4, sparkLine: { totalChange: 27.5, data: [] }, corrupted: true, gemLevel: 5,
      chaosValue: 1020690, divineValue: 1650, count: 10,
      detailsId: 'awakened-enlighten-support-5c', listingCount: 51,
    },
    {
      id: 142122, name: 'Enlighten Support', variant: '3/20', gemLevel: 3, corrupted: false,
      chaosValue: 900, detailsId: 'enlighten-support-320', listingCount: 12,
    },
  ],
};

const POE1_EXCHANGE_CARDS = {
  core: {
    items: [{ id: 'chaos', name: 'Chaos Orb', category: 'Currency', detailsId: 'chaos-orb' }],
    rates: { divine: 0.001617 },
    primary: 'chaos',
    secondary: 'divine',
  },
  lines: [
    { id: 'arrogance-of-the-vaal', primaryValue: 38.66, sparkline: { totalChange: -37.5, data: [] } },
    { id: 'orphaned-price', primaryValue: 5 }, // no items[] entry -> skipped
  ],
  items: [
    {
      id: 'arrogance-of-the-vaal', name: 'Arrogance of the Vaal', category: 'Cards',
      detailsId: 'arrogance-of-the-vaal', image: '/gen/image/xyz/ArroganceOfTheVaal.png',
    },
  ],
};

const POE2_STASH_UNIQUE = {
  core: { items: [], rates: { exalted: 448.3, chaos: 7.26 }, primary: 'divine', secondary: 'chaos' },
  lines: [
    {
      id: 729, itemId: 'x', detailsId: 'runeseekers-call', name: "Runeseeker's Call",
      baseType: 'Runemastered Runic Fork', levelRequired: 84, category: 'Ezomyte [Wand]',
      primaryValue: 1203, listingCount: 60, corrupted: false, sparkLine: { totalChange: -2.98, data: [] },
    },
  ],
};

const poe1Stash = GAME_APIS.poe1.stash;
const poe1Exchange = GAME_APIS.poe1.exchange;
const bucket = (list: { ninjaType: string }[], t: string) => {
  const b = list.find((x) => x.ninjaType === t);
  if (!b) throw new Error(`no bucket ${t}`);
  return b;
};

describe('normalizeStash (unit)', () => {
  it('poe1: prices in chaosValue, carries links/level/detailsId, skips unpriced and nameless', () => {
    const lines = normalizeStash('poe1', bucket(poe1Stash, 'UniqueWeapon'), POE1_STASH_UNIQUE);
    expect(lines).toHaveLength(1);
    const [l] = lines;
    expect(l.name).toBe('Soulwrest');
    expect(l.baseType).toBe('Ezomyte Staff');
    expect(l.ninjaType).toBe('UniqueWeapon');
    expect(l.value).toBe(185580);
    expect(l.links).toBe(6);
    expect(l.levelRequired).toBe(60);
    expect(l.listingCount).toBe(62);
    expect(l.change).toBe(-2.5);
    expect(l.classHint).toBeUndefined(); // weapon class left to filter evidence
  });

  it('poe1 gems: gemLevel from the field, quality from the variant, Skill/Support hint from the name', () => {
    const lines = normalizeStash('poe1', bucket(poe1Stash, 'SkillGem'), POE1_STASH_GEM);
    expect(lines[0].gemLevel).toBe(5);
    expect(lines[0].gemQuality).toBeUndefined(); // "5c" has no quality part
    expect(lines[0].corrupted).toBe(true);
    expect(lines[0].classHint).toBe('Support Gems');
    expect(lines[1].gemQuality).toBe(20); // "3/20"
    expect(lines[1].corrupted).toBe(false);
  });

  it('poe2: prices in primaryValue', () => {
    const lines = normalizeStash('poe2', { ninjaType: 'UniqueWeapons' }, POE2_STASH_UNIQUE);
    expect(lines).toHaveLength(1);
    expect(lines[0].value).toBe(1203);
    expect(lines[0].baseType).toBe('Runemastered Runic Fork');
  });

  it('tolerates garbage without throwing', () => {
    expect(normalizeStash('poe1', { ninjaType: 'X' }, null)).toEqual([]);
    expect(normalizeStash('poe1', { ninjaType: 'X' }, { lines: 'nope' })).toEqual([]);
    expect(normalizeStash('poe1', { ninjaType: 'X' }, { lines: [42, null] })).toEqual([]);
  });

  it('captures the icon URL and cleaned explicit mods; stash lines are never exchange', () => {
    const [l] = normalizeStash('poe1', bucket(poe1Stash, 'UniqueWeapon'), POE1_STASH_UNIQUE);
    expect(l.icon).toBe('https://web.poecdn.com/gen/image/abc/Soulwrest.png');
    expect(l.explicitMods).toEqual([
      'Minions deal (30-40)% increased Damage',
      '+(60-80) to maximum Energy Shield', // [EnergyShield|Energy Shield] markup stripped
    ]);
    expect(l.exchange).toBeUndefined();
    // A line without the fields simply lacks them (poe.ninja has no contract).
    const [gem] = normalizeStash('poe1', bucket(poe1Stash, 'SkillGem'), POE1_STASH_GEM);
    expect(gem.icon).toBeUndefined();
    expect(gem.explicitMods).toBeUndefined();
  });
});

describe('normalizeExchange (unit)', () => {
  it('joins prices to names via items[], skips orphaned prices, applies the hint', () => {
    const lines = normalizeExchange('poe1', bucket(poe1Exchange, 'DivinationCard'), POE1_EXCHANGE_CARDS);
    expect(lines).toHaveLength(1);
    const [l] = lines;
    expect(l.name).toBe('Arrogance of the Vaal');
    expect(l.baseType).toBe('Arrogance of the Vaal');
    expect(l.value).toBe(38.66);
    expect(l.classHint).toBe('Divination Cards');
    expect(l.change).toBe(-37.5);
  });

  it('marks every exchange line as Currency-Exchange-traded and absolutizes items[] image paths', () => {
    const [l] = normalizeExchange('poe1', bucket(poe1Exchange, 'DivinationCard'), POE1_EXCHANGE_CARDS);
    expect(l.exchange).toBe(true);
    expect(l.icon).toBe('https://web.poecdn.com/gen/image/xyz/ArroganceOfTheVaal.png');
  });

  it('extractCore reads primary + numeric rates, null on absence', () => {
    expect(extractCore(POE1_EXCHANGE_CARDS)).toEqual({ primary: 'chaos', rates: { divine: 0.001617 } });
    expect(extractCore({ lines: [] })).toBeNull();
    expect(extractCore({ core: { primary: 'chaos', rates: { divine: 'x' } } })).toEqual({ primary: 'chaos', rates: {} });
  });
});

describe('detail parsers (unit)', () => {
  it('mapTierFromDetailsId', () => {
    expect(mapTierFromDetailsId('vaal-temple-map-t16-atlas')).toBe(16);
    expect(mapTierFromDetailsId('glacier-map-t8')).toBe(8);
    expect(mapTierFromDetailsId('the-enslaver-vaal-temple-map-t0-atlas')).toBeUndefined(); // t0 = special, not a tier
    expect(mapTierFromDetailsId('no-tier-here')).toBeUndefined();
    expect(mapTierFromDetailsId(undefined)).toBeUndefined();
  });

  it('gemQualityFromVariant', () => {
    expect(gemQualityFromVariant('20/20c')).toBe(20);
    expect(gemQualityFromVariant('1/23')).toBe(23);
    expect(gemQualityFromVariant('5c')).toBeUndefined();
    expect(gemQualityFromVariant('Crusader')).toBeUndefined();
    expect(gemQualityFromVariant(undefined)).toBeUndefined();
  });

  it('cleanModText strips PoE2 [Tag|Display] and [Display] markup, leaves plain text alone', () => {
    expect(cleanModText('+(100-150) to maximum [EnergyShield|Energy Shield]')).toBe('+(100-150) to maximum Energy Shield');
    expect(cleanModText('+(10-20)% to all [ElementalDamage|Elemental] [Resistances]')).toBe('+(10-20)% to all Elemental Resistances');
    expect(cleanModText('Minions deal 30% increased Damage')).toBe('Minions deal 30% increased Damage');
  });
});

describe('dedupeLines (unit)', () => {
  const base: EconomyLine = { name: 'Cyclone', baseType: 'Cyclone', ninjaType: 'ImbuedGem', value: 10, listingCount: 2 };

  it('collapses filter-identical lines to the most valuable, counting variants and summing listings', () => {
    const out = dedupeLines([base, { ...base, value: 99, listingCount: 3 }, { ...base, value: 5 }]);
    expect(out).toHaveLength(1);
    expect(out[0].value).toBe(99);
    expect(out[0].variants).toBe(3);
    expect(out[0].listingCount).toBe(7); // 2 + 3 + 2 (the value-5 spread keeps base's 2)
  });

  it('keeps lines apart when any filter-relevant fact differs', () => {
    const out = dedupeLines([base, { ...base, gemLevel: 21 }, { ...base, corrupted: true }]);
    expect(out).toHaveLength(3);
    expect(out.every((l) => l.variants === undefined)).toBe(true);
  });

  it('collapses lines that differ ONLY by market variant (the headline behaviour)', () => {
    // Two transfigured/support permutations of the same gem the filter cannot
    // tell apart -> one row, tagged with the count. This is the whole reason
    // ImbuedGem drops from ~16k lines to ~490.
    const out = dedupeLines([
      { ...base, variant: 'Added Chaos Damage', value: 8 },
      { ...base, variant: 'Cast On Critical Strike', value: 20 },
      { ...base, variant: 'Arcane Surge', value: 12 },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].value).toBe(20); // most valuable representative kept
    expect(out[0].variants).toBe(3);
  });
});

describe('data file round-trip (unit)', () => {
  const snap: EconomySnapshot = {
    game: 'poe1',
    league: 'Mirage',
    fetchedAt: '2026-07-17T00:00:00.000Z',
    primary: 'chaos',
    rates: { divine: 0.001617 },
    lines: [{ name: 'Divine Orb', baseType: 'Divine Orb', ninjaType: 'Currency', value: 618.6, classHint: 'Stackable Currency' }],
  };

  it('renderDataFile -> extractSnapshot is the identity', () => {
    expect(extractSnapshot(renderDataFile(snap))).toEqual(snap);
  });

  it('the rendered file is a classic script that assigns FC_ECONOMY.<game>', () => {
    const text = renderDataFile(snap);
    expect(text).toContain('scope.FC_ECONOMY = scope.FC_ECONOMY || {};');
    expect(text).toContain('scope.FC_ECONOMY["poe1"] =');
    expect(text).toContain('GENERATED');
    expect(text).not.toContain('import ');
    expect(text).not.toContain('export ');
  });

  it('extractSnapshot returns null on garbage, not an exception', () => {
    expect(extractSnapshot('')).toBeNull();
    expect(extractSnapshot('window.FC_ECONOMY = {};')).toBeNull();
    expect(extractSnapshot(renderDataFile(snap).replace('"lines"', '"nope"'))).toBeNull();
  });

  it('a hostile league name cannot break out of the banner comment or inject code', () => {
    // league comes from poe.ninja (untrusted) or --league. A `*/` must not
    // terminate the banner comment, and no interpolated value may become
    // executable JS. The file must stay a single parseable script whose payload
    // still round-trips. (The JSON payload is separately safe via JSON.stringify.)
    const hostile: EconomySnapshot = {
      ...snap,
      league: 'Evil*/globalThis.PWNED=1;/*\n</script> x',
    };
    const text = renderDataFile(hostile);
    // The FIRST `*/` in the file must be the banner's own terminator (line 4).
    // If the league's `*/` had survived, the first `*/` would land mid-banner
    // and everything up to it would NOT reach the real "file:// safe)." tail.
    const banner = text.slice(0, text.indexOf('*/'));
    expect(banner).toContain('file:// safe).');
    // The sanitizer ran: the hostile `*/` survives only in its neutralized
    // `* /` form, and the newline was collapsed so the banner entry stays one line.
    expect(banner).toContain('* /globalThis');
    expect(banner).not.toMatch(/league=Evil\*\//);
    // The whole file still parses as one script (a broken-out comment corrupts it).
    expect(() => new Function(text)).not.toThrow();
    // The DATA still round-trips: the hostile string is preserved verbatim inside
    // the JSON payload (where it is inert), just neutralized in the banner.
    expect(extractSnapshot(text)?.league).toBe(hostile.league);
  });
});

describe('parseArgs (unit)', () => {
  it('defaults to both games', () => {
    expect(parseArgs([])).toEqual({ games: ['poe1', 'poe2'], league: undefined });
  });
  it('narrows with --game and takes --league only alongside it', () => {
    expect(parseArgs(['--game', 'poe1'])).toEqual({ games: ['poe1'], league: undefined });
    expect(parseArgs(['--game', 'poe2', '--league', 'Standard'])).toEqual({ games: ['poe2'], league: 'Standard' });
    expect(parseArgs(['--league', 'Standard']).error).toMatch(/--game/);
  });
  it('rejects unknown games and arguments', () => {
    expect(parseArgs(['--game', 'poe3']).error).toMatch(/poe1 or poe2/);
    expect(parseArgs(['--frobnicate']).error).toMatch(/unknown argument/);
  });
});

describe('parseLeagues (unit)', () => {
  it('reads ids in order; first is the current challenge league', () => {
    expect(parseLeagues([{ id: 'Mirage', name: 'Mirage' }, { id: 'Standard', name: 'Standard' }]))
      .toEqual([{ id: 'Mirage', name: 'Mirage' }, { id: 'Standard', name: 'Standard' }]);
    expect(parseLeagues({ nope: true })).toEqual([]);
  });
});

describe('main with a stubbed fetch (integration, offline)', () => {
  const stub = (routes: (url: string) => unknown): FetchLike => (url) => {
    const body = routes(url);
    if (body === undefined) return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve(null) });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
  };

  it('picks the first league, writes one data file, reports per-bucket counts', async () => {
    const result = await main({
      argv: ['--game', 'poe1'],
      interRequestDelayMs: 0,
      now: () => new Date('2026-07-17T00:00:00.000Z'),
      fetchImpl: stub((url) => {
        if (url.endsWith('/leagues')) return [{ id: 'Mirage', name: 'Mirage' }];
        if (url.includes('exchange') && url.includes('type=DivinationCard')) return POE1_EXCHANGE_CARDS;
        if (url.includes('stash') && url.includes('type=UniqueWeapon')) return POE1_STASH_UNIQUE;
        return { lines: [] }; // every other bucket: reachable but empty
      }),
    });
    expect(result.exitCode).toBe(0);
    expect(Object.keys(result.files)).toEqual(['economy.poe1.js']);
    const snap = extractSnapshot(result.files['economy.poe1.js']);
    expect(snap).not.toBeNull();
    expect(snap?.league).toBe('Mirage');
    expect(snap?.primary).toBe('chaos');
    expect(snap?.rates).toEqual({ divine: 0.001617 });
    expect(snap?.lines.map((l) => l.name).sort()).toEqual(['Arrogance of the Vaal', 'Soulwrest']);
    expect(result.output).toContain('league "Mirage"');
  });

  it('failed buckets are warnings; an entirely empty snapshot is an error and writes nothing', async () => {
    const someFail = await main({
      argv: ['--game', 'poe1'],
      interRequestDelayMs: 0,
      fetchImpl: stub((url) => {
        if (url.endsWith('/leagues')) return [{ id: 'Mirage', name: 'Mirage' }];
        if (url.includes('type=UniqueWeapon')) return POE1_STASH_UNIQUE;
        return undefined; // every other bucket 404s
      }),
    });
    expect(someFail.exitCode).toBe(0);
    expect(someFail.output).toContain('WARNING');
    expect(Object.keys(someFail.files)).toEqual(['economy.poe1.js']);
    // The only surviving bucket (a stash overview) carries no pricing core, so
    // the per-game fallback must fire: poe1 -> chaos / no rates.
    const someSnap = extractSnapshot(someFail.files['economy.poe1.js']);
    expect(someSnap?.primary).toBe('chaos');
    expect(someSnap?.rates).toEqual({});

    // poe2 fallback is a DIFFERENT primary ('divine'); pin it too.
    const poe2Fallback = await main({
      argv: ['--game', 'poe2'],
      interRequestDelayMs: 0,
      fetchImpl: stub((url) => {
        if (url.endsWith('/leagues')) return [{ id: 'Standard', name: 'Standard' }];
        if (url.includes('type=UniqueWeapons')) return { lines: POE2_STASH_UNIQUE.lines }; // no core
        return { lines: [] };
      }),
    });
    expect(poe2Fallback.exitCode).toBe(0);
    expect(extractSnapshot(poe2Fallback.files['economy.poe2.js'])?.primary).toBe('divine');

    const allFail = await main({
      argv: ['--game', 'poe1'],
      interRequestDelayMs: 0,
      fetchImpl: stub((url) => (url.endsWith('/leagues') ? [{ id: 'Mirage', name: 'Mirage' }] : { lines: [] })),
    });
    expect(allFail.exitCode).toBe(1);
    expect(allFail.files).toEqual({});
    expect(allFail.output).toContain('all buckets returned zero priced lines'); // new precise wording
  });

  it('bad arguments exit 2 with usage', async () => {
    const result = await main({ argv: ['--game', 'poe9'], interRequestDelayMs: 0, fetchImpl: stub(() => undefined) });
    expect(result.exitCode).toBe(2);
    expect(result.output).toContain('usage:');
  });
});
