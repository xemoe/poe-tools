// tests/ui/links.test.ts -- the detail panel's external URL builders. Pure
// string functions; assertions decode the trade `q` payload back to JSON so
// the tests pin the QUERY, not an encoding artifact.
import { describe, expect, it } from 'vitest';

import { poedbUrl, tradeUrl } from '../../src/ui/economy/links';

const decodeQuery = (url: string): unknown => {
  const q = new URL(url).searchParams.get('q');
  if (q === null) throw new Error(`no q param in ${url}`);
  return JSON.parse(q);
};

describe('tradeUrl', () => {
  it('poe1 unique: searches name + base type on the poe1 trade site', () => {
    const url = tradeUrl('poe1', 'Mirage', {
      name: 'Soulwrest', baseType: 'Ezomyte Staff', ninjaType: 'UniqueWeapon',
    });
    expect(url).not.toBeNull();
    expect(url).toMatch(/^https:\/\/www\.pathofexile\.com\/trade\/search\/Mirage\?q=/);
    expect(decodeQuery(url as string)).toEqual({ query: { name: 'Soulwrest', type: 'Ezomyte Staff' } });
  });

  it('non-unique lines search the base type only', () => {
    const url = tradeUrl('poe1', 'Mirage', {
      name: 'Two-Toned Boots', baseType: 'Two-Toned Boots', ninjaType: 'BaseType',
    });
    expect(decodeQuery(url as string)).toEqual({ query: { type: 'Two-Toned Boots' } });
  });

  it('poe2 uses the trade2 URL and encodes the league name', () => {
    const url = tradeUrl('poe2', 'Runes of Aldur', {
      name: 'Temporalis', baseType: 'Silk Robe', ninjaType: 'UniqueArmours',
    });
    expect(url).toMatch(/^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Runes%20of%20Aldur\?q=/);
    expect(decodeQuery(url as string)).toEqual({ query: { name: 'Temporalis', type: 'Silk Robe' } });
  });

  it('Currency-Exchange lines get NO trade link', () => {
    expect(tradeUrl('poe1', 'Mirage', {
      name: 'Divine Orb', baseType: 'Divine Orb', ninjaType: 'Currency', exchange: true,
    })).toBeNull();
  });

  it('a unique whose display name equals its base falls back to a type search', () => {
    const url = tradeUrl('poe1', 'Mirage', {
      name: 'Watcher’s Eye', baseType: 'Watcher’s Eye', ninjaType: 'UniqueJewel',
    });
    expect(decodeQuery(url as string)).toEqual({ query: { type: 'Watcher’s Eye' } });
  });
});

describe('poedbUrl', () => {
  it('poe1 -> poedb.tw with underscores for spaces', () => {
    expect(poedbUrl('poe1', { name: 'Divine Orb' })).toBe('https://poedb.tw/us/Divine_Orb');
  });

  it('poe2 -> poe2db.tw; apostrophes survive encodeURIComponent', () => {
    expect(poedbUrl('poe2', { name: "Maven's Writ" })).toBe("https://poe2db.tw/us/Maven's_Writ");
  });
});
