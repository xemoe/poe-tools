// tests/cli/update.test.ts
//
// The three-way derivation, driven entirely by SYNTHETIC filters built IN MEMORY.
// Nothing here reads the patch folders (poe2/0.5/, poe1/3.29/) -- these tests must
// keep passing when the user re-downloads a filter, and they must fail for a reason
// that is about the LOGIC, not about whatever happens to be on disk today.
import { describe, expect, it } from 'vitest';

import {
  analyze, deriveCustomizations, exitCodeFor, findStock, GAME_CONFIGS, main, normalizeTier,
  renderReport, soundIntegrity,
} from '../../src/cli/update';
import type { AnalyzeInput, StockBase } from '../../src/cli/update';
import { parseFilter } from '../../src/engine/parser';

// ---------------------------------------------------------------------------
// Synthetic filter construction. A NeverSink-shaped filter is a `# TYPE:` header
// plus tagged Show/Hide blocks; that is all the three-way derivation needs.
// ---------------------------------------------------------------------------
interface Rule {
  kind: 'Show' | 'Hide';
  type: string;
  tier: string;
  style?: string;
  conditions?: string[];
  actions?: string[];
  enabled?: boolean;
  untagged?: boolean;
}

function rule(r: Rule): string {
  const on = r.enabled !== false;
  const tag = r.untagged
    ? ''
    : ` # $type->${r.type} $tier->${r.tier}${r.style ? ` !${r.style}` : ''}`;
  const body = [...(r.conditions ?? []), ...(r.actions ?? [])];
  const lines = [`${r.kind}${tag}`, ...body.map((l) => `\t${l}`)];
  return lines.map((l) => (on ? l : `#${l}`)).join('\n');
}

function filter(type: string, rules: Rule[], version = '0.10.3'): string {
  return [
    '#===============================',
    "# NeverSink's Indepth Loot Filter - for Path of Exile 2",
    '#===============================',
    `# VERSION:  ${version}`,
    `# TYPE:     ${type}`,
    '# STYLE:    DEFAULT',
    '',
    ...rules.map(rule),
    '',
  ].join('\n');
}

/** The stock base every test below customizes away from. */
const STOCK_RULES: Rule[] = [
  { kind: 'Show', type: 'currency', tier: 't1', conditions: ['BaseType == "Divine Orb"'], actions: ['SetFontSize 45'] },
  { kind: 'Show', type: 'currency', tier: 't2', conditions: ['BaseType == "Chaos Orb"'], actions: ['SetFontSize 40'] },
  { kind: 'Show', type: 'uniques', tier: 't1', conditions: ['Rarity == Unique'], actions: ['SetFontSize 45'] },
  { kind: 'Show', type: 'gear', tier: 'junk', conditions: ['Rarity == Normal'], actions: ['SetFontSize 30'] },
];

const STOCK_TEXT = filter('5-UBER-STRICT', STOCK_RULES);

const STOCK_BASES: StockBase[] = [
  { name: 'stock-5.filter', tier: '5-UBER-STRICT', text: STOCK_TEXT },
  { name: 'stock-3.filter', tier: '3-STRICT', text: filter('3-STRICT', STOCK_RULES) },
];

/** Everything analyze() needs, with the boring parts defaulted. */
function input(currentText: string, exportText: string, over: Partial<AnalyzeInput> = {}): AnalyzeInput {
  return {
    currentText,
    currentLabel: 'current.filter',
    exportText,
    exportLabel: 'export.filter',
    stockBases: STOCK_BASES,
    soundFiles: ['3uniques.mp3', '2currency.mp3'],
    soundDir: '0.5',
    ...over,
  };
}

const blocksOf = (text: string) => parseFilter(text).blocks;
const keysOf = (xs: { delta: { key: string; facet: string } }[]) => xs.map((x) => `${x.delta.key} ${x.delta.facet}`);

describe('tier detection', () => {
  it('folds the header\'s whitespace to a hyphen -- "5-UBER STRICT" IS "5-UBER-STRICT"', () => {
    // The user's real export says "5-UBER STRICT"; stock says "5-UBER-STRICT". That
    // single space is the only licence this tool takes.
    expect(normalizeTier('5-UBER STRICT')).toBe('5-UBER-STRICT');
    expect(normalizeTier('  5-uber-strict ')).toBe('5-UBER-STRICT');
    expect(normalizeTier(null)).toBeNull();
  });

  it('never guesses: a tier with no stock base resolves to null, not to a near neighbour', () => {
    expect(findStock('5-UBER-STRICT', STOCK_BASES)?.name).toBe('stock-5.filter');
    expect(findStock('4-VERY-STRICT', STOCK_BASES)).toBeNull();
    expect(findStock(null, STOCK_BASES)).toBeNull();
  });
});

describe('deriveCustomizations -- filter vs its stock base', () => {
  it('splits a rule into facets, so one lost sound does not hide a surviving Show->Hide flip', () => {
    const mine = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, actions: ['SetFontSize 45', 'CustomAlertSound "3uniques.mp3" 300'] },
      STOCK_RULES[1]!,
      STOCK_RULES[2]!,
      { ...STOCK_RULES[3]!, kind: 'Hide' },
    ]);
    const deltas = deriveCustomizations(blocksOf(mine), blocksOf(STOCK_TEXT));
    expect(deltas.map((d) => `${d.key} ${d.facet}`)).toEqual([
      'currency|t1 sound',
      'gear|junk kind',
    ]);
    expect(deltas[0]!.mine).toContain('3uniques.mp3');
    expect(deltas[0]!.stock).toBe('(none)');
    expect(deltas[1]!.mine).toBe('Hide');
    expect(deltas[1]!.stock).toBe('Show');
  });

  it('reports a rule the stock base does not have at all through the `presence` facet', () => {
    const mine = filter('5-UBER-STRICT', [
      ...STOCK_RULES,
      { kind: 'Show', type: 'mine', tier: 'custom', conditions: ['BaseType == "Mirror of Kalandra"'] },
    ]);
    const deltas = deriveCustomizations(blocksOf(mine), blocksOf(STOCK_TEXT));
    expect(deltas).toHaveLength(1);
    expect(deltas[0]!.facet).toBe('presence');
    expect(deltas[0]!.key).toBe('mine|custom');
    expect(deltas[0]!.attribution).toBe('user');
  });

  it('refuses to attribute a BaseType-list shift -- that is usually NeverSink re-tiering', () => {
    const mine = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, conditions: ['BaseType == "Divine Orb" "Mirror of Kalandra"'] },
      ...STOCK_RULES.slice(1),
    ]);
    const deltas = deriveCustomizations(blocksOf(mine), blocksOf(STOCK_TEXT));
    expect(deltas).toHaveLength(1);
    expect(deltas[0]!.facet).toBe('conditions');
    expect(deltas[0]!.attribution).toBe('unattributable');
    expect(deltas[0]!.why).toMatch(/re-tiering/);
    expect(deltas[0]!.why).toMatch(/Cannot distinguish/);
  });
});

describe('AT RISK -- the headline', () => {
  it('a customization in current-vs-stock and ABSENT in export-vs-stock is AT RISK', () => {
    // The user muted a rule with a custom sound and hid the junk rule. The export --
    // a fresh FilterBlade download -- carries neither.
    const current = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, actions: ['SetFontSize 45', 'CustomAlertSound "3uniques.mp3" 300'] },
      STOCK_RULES[1]!,
      STOCK_RULES[2]!,
      { ...STOCK_RULES[3]!, kind: 'Hide' },
    ], '0.10.3.2026.191.1');
    const exported = filter('5-UBER-STRICT', STOCK_RULES, '0.10.3.2026.200.1');

    const r = analyze(input(current, exported));

    expect(r.threeWay).toBe(true);
    expect(keysOf(r.atRisk).sort()).toEqual(['currency|t1 sound', 'gear|junk kind']);
    expect(r.atRisk.every((x) => x.status === 'dropped')).toBe(true);
    expect(r.survived).toHaveLength(0);
    expect(exitCodeFor(r)).toBe(1); // it is a GATE

    const text = renderReport(r, true);
    expect(text).toMatch(/CUSTOMIZATIONS AT RISK -- 2/);
    expect(text).toMatch(/DO NOT DEPLOY THIS EXPORT AS-IS/);
  });

  it('a customization that SURVIVED is not reported at risk', () => {
    const custom: Rule[] = [
      { ...STOCK_RULES[0]!, actions: ['SetFontSize 45', 'CustomAlertSound "3uniques.mp3" 300'] },
      STOCK_RULES[1]!,
      STOCK_RULES[2]!,
      { ...STOCK_RULES[3]!, kind: 'Hide' },
    ];
    // The export is a re-download that KEPT both edits.
    const r = analyze(input(filter('5-UBER-STRICT', custom), filter('5-UBER-STRICT', custom)));

    expect(r.atRisk).toEqual([]);
    expect(keysOf(r.survived.map((delta) => ({ delta }))).sort())
      .toEqual(['currency|t1 sound', 'gear|junk kind']);
    expect(exitCodeFor(r)).toBe(0);
    expect(renderReport(r, false)).toMatch(/NONE\. Every customization we can attribute to you survives/);
  });

  it('distinguishes DROPPED (back to stock) from REPLACED (a different custom value)', () => {
    const current = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, actions: ['SetFontSize 45', 'CustomAlertSound "3uniques.mp3" 300'] },
      ...STOCK_RULES.slice(1),
    ]);
    const exported = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, actions: ['SetFontSize 45', 'CustomAlertSound "2currency.mp3" 300'] },
      ...STOCK_RULES.slice(1),
    ]);
    const r = analyze(input(current, exported));

    expect(r.atRisk).toHaveLength(1);
    expect(r.atRisk[0]!.status).toBe('replaced');
    expect(r.atRisk[0]!.nowValue).toContain('2currency.mp3');
    expect(exitCodeFor(r)).toBe(1);
  });

  it('an at-risk delta we cannot attribute is reported, but NOT counted in the gate', () => {
    // Only the BaseType item list moved. That is NeverSink economy re-tiering as often
    // as it is a user edit, and the tool says so instead of picking one.
    const current = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, conditions: ['BaseType == "Divine Orb" "Mirror of Kalandra"'] },
      ...STOCK_RULES.slice(1),
    ]);
    const r = analyze(input(current, filter('5-UBER-STRICT', STOCK_RULES)));

    expect(r.atRisk).toEqual([]);
    expect(keysOf(r.atRiskUnattributable)).toEqual(['currency|t1 conditions']);
    expect(exitCodeFor(r)).toBe(0); // reported, not gated -- we cannot prove it is theirs

    const text = renderReport(r, true);
    expect(text).toMatch(/AT RISK, BUT WE CANNOT PROVE THEY ARE YOURS -- 1/);
    expect(text).toMatch(/We cannot distinguish\. We do not guess\./);
  });

  it('an UNTAGGED custom rule that vanishes is at risk -- tag alignment cannot see it', () => {
    // The OVERRIDE-AREA blind spot: no $type-> tag, so ruleDiff is blind to it, and
    // CLAUDE.md says these are exactly the rules a re-download destroys.
    const current = filter('5-UBER-STRICT', [
      { kind: 'Show', type: '', tier: '', untagged: true, conditions: ['BaseType == "Mirror of Kalandra"'], actions: ['SetFontSize 45'] },
      ...STOCK_RULES,
    ]);
    const r = analyze(input(current, filter('5-UBER-STRICT', STOCK_RULES)));

    expect(r.lostUntagged).toHaveLength(1);
    expect(r.lostUntagged[0]!.display).toContain('Mirror of Kalandra');
    expect(exitCodeFor(r)).toBe(1);
    expect(renderReport(r, true)).toMatch(/OVERRIDE-AREA blind spot/);
  });

  it('an untagged rule the STOCK base also has is not "yours", so losing it is not your loss', () => {
    const untagged: Rule = {
      kind: 'Show', type: '', tier: '', untagged: true,
      conditions: ['BaseType == "Scroll of Wisdom"'],
    };
    const stock = filter('5-UBER-STRICT', [untagged, ...STOCK_RULES]);
    const bases: StockBase[] = [{ name: 'stock-5.filter', tier: '5-UBER-STRICT', text: stock }];
    const r = analyze(input(stock, filter('5-UBER-STRICT', STOCK_RULES), { stockBases: bases }));

    expect(r.lostUntagged).toEqual([]); // NeverSink removed its own rule; nothing of yours died
  });
});

describe("NEVERSINK'S CHANGES -- attribution", () => {
  it('a change to a rule you never touched is NeverSink\'s, not yours', () => {
    const current = filter('5-UBER-STRICT', STOCK_RULES);
    const exported = filter('5-UBER-STRICT', [
      STOCK_RULES[0]!,
      STOCK_RULES[1]!,
      STOCK_RULES[2]!,
      { ...STOCK_RULES[3]!, kind: 'Hide' }, // NeverSink tightened the junk rule
    ]);
    const r = analyze(input(current, exported));

    expect(r.atRisk).toEqual([]); // nothing of yours to lose -- you had customized nothing
    expect(r.theirChanges).toHaveLength(1);
    expect(r.theirChanges[0]!.key).toBe('gear|junk');
    expect(r.theirChanges[0]!.facet).toBe('kind');
    expect(r.theirChanges[0]!.before).toBe('Show');
    expect(r.theirChanges[0]!.after).toBe('Hide');
    expect(exitCodeFor(r)).toBe(0);
  });

  it('does not double-count: a facet YOU customized is never also billed to NeverSink', () => {
    const current = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, actions: ['SetFontSize 45', 'CustomAlertSound "3uniques.mp3" 300'] },
      ...STOCK_RULES.slice(1),
    ]);
    const r = analyze(input(current, filter('5-UBER-STRICT', STOCK_RULES)));

    expect(keysOf(r.atRisk)).toEqual(['currency|t1 sound']);
    expect(r.theirChanges.filter((c) => c.key === 'currency|t1' && c.facet === 'sound')).toEqual([]);
  });
});

describe('sound integrity', () => {
  it('reports a CustomAlertSound whose mp3 is missing -- it is SILENT in-game, not an error', () => {
    const exported = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, actions: ['CustomAlertSound "ghost.mp3" 300'] },
      ...STOCK_RULES.slice(1),
    ]);
    const r = analyze(input(filter('5-UBER-STRICT', STOCK_RULES), exported));

    expect(r.sounds.missing.map((m) => m.file)).toEqual(['ghost.mp3']);
    expect(exitCodeFor(r)).toBe(1); // a silent sound is a GATE failure
    const text = renderReport(r, true);
    expect(text).toMatch(/MISSING: "ghost\.mp3"/);
    expect(text).toMatch(/WOULD BE SILENT/);
  });

  it('a sound that resolves is not reported', () => {
    const exported = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, actions: ['CustomAlertSound "3uniques.mp3" 300'] },
      ...STOCK_RULES.slice(1),
    ]);
    const r = analyze(input(filter('5-UBER-STRICT', STOCK_RULES), exported));
    expect(r.sounds.missing).toEqual([]);
    expect(renderReport(r, false)).toMatch(/ALL RESOLVE\. Nothing would go silent\./);
  });

  it('a sound inside a DISABLED block plays nothing, so it cannot go silent', () => {
    const blocks = blocksOf(filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, enabled: false, actions: ['CustomAlertSound "ghost.mp3" 300'] },
    ]));
    expect(soundIntegrity(blocks, [], '0.5').missing).toEqual([]);
  });

  it('CustomAlertSoundOptional degrades to silence BY DESIGN -- reported, but not a failure', () => {
    const blocks = blocksOf(filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, actions: ['CustomAlertSoundOptional "ghost.mp3" 300'] },
    ]));
    const s = soundIntegrity(blocks, [], '0.5');
    expect(s.missing).toEqual([]);
    expect(s.missingOptional.map((m) => m.file)).toEqual(['ghost.mp3']);
  });
});

describe('unknown tier -> two-way fallback', () => {
  it('says so, does not guess a tier, and does not claim an at-risk verdict', () => {
    const exported = filter('9-IMPOSSIBLE-STRICT', [
      STOCK_RULES[0]!,
      STOCK_RULES[1]!,
      STOCK_RULES[2]!,
      { ...STOCK_RULES[3]!, kind: 'Hide' },
    ]);
    const r = analyze(input(filter('5-UBER-STRICT', STOCK_RULES), exported));

    expect(r.threeWay).toBe(false);
    expect(r.exportTier).toBe('9-IMPOSSIBLE-STRICT');
    expect(r.stockNew).toBeNull();
    expect(r.atRisk).toEqual([]); // NOT "no customizations at risk" -- "we did not look"
    expect(r.twoWayChanges.length).toBeGreaterThan(0);
    expect(exitCodeFor(r)).toBe(0);

    const text = renderReport(r, true);
    expect(text).toMatch(/NO STOCK BASE -> TWO-WAY DIFF ONLY\. AT-RISK DETECTION IS UNAVAILABLE\./);
    expect(text).toMatch(/No stock base in .* declares TYPE "9-IMPOSSIBLE-STRICT"/);
    expect(text).toMatch(/It will not\n {2}guess a tier/);
    expect(text).toMatch(/AT-RISK DETECTION WAS NOT RUN/);
  });

  it('falls back when the export has no # TYPE: header at all', () => {
    const r = analyze(input(filter('5-UBER-STRICT', STOCK_RULES), 'Show\n\tBaseType == "Divine Orb"\n'));
    expect(r.threeWay).toBe(false);
    expect(r.exportTier).toBeNull();
    expect(renderReport(r, false)).toMatch(/The new export declares no readable "# TYPE:" header/);
  });
});

describe('a filter compared against itself', () => {
  it('reports nothing at risk, nothing changed, and exits clean', () => {
    const text = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, actions: ['SetFontSize 45', 'CustomAlertSound "3uniques.mp3" 300'] },
      ...STOCK_RULES.slice(1),
    ]);
    // Two separate parses of the same text -- never the same array reference.
    const r = analyze(input(text, text));
    expect(r.atRisk).toEqual([]);
    expect(r.atRiskUnattributable).toEqual([]);
    expect(r.theirChanges).toEqual([]);
    expect(r.lostUntagged).toEqual([]);
    expect(r.survived).toHaveLength(1); // the sound is still a customization -- it just survived
    expect(exitCodeFor(r)).toBe(0);

    if (!r.impact.ok) throw new Error(`the engine refused a self-compare: ${r.impact.error}`);
    const b = r.impact.result.buckets;
    expect(b.onlyMineShows).toEqual([]);
    expect(b.onlyTheirsShows).toEqual([]);
    expect(b.bothShowDiffer).toEqual([]);
    expect(b.bothHideSoundDiffer).toEqual([]);
    expect(b.uncertain).toEqual([]);
  });
});

describe('item impact', () => {
  it('an item the export newly hides lands in NEWLY HIDDEN, not in "no difference"', () => {
    const current = filter('5-UBER-STRICT', STOCK_RULES);
    const exported = filter('5-UBER-STRICT', [
      { ...STOCK_RULES[0]!, kind: 'Hide' }, // Divine Orb goes dark
      ...STOCK_RULES.slice(1),
    ]);
    const r = analyze(input(current, exported));

    if (!r.impact.ok) throw new Error(r.impact.error);
    const b = r.impact.result.buckets;
    expect(b.onlyMineShows.map((row) => row.item.name)).toContain('Divine Orb');
    expect(b.onlyTheirsShows.map((row) => row.item.name)).not.toContain('Divine Orb');
    expect(renderReport(r, true)).toMatch(/NEWLY HIDDEN {3}\(your current filter shows, export hides\): 1/);
  });
});

// ---------------------------------------------------------------------------
// main()'s argument handling. Only the paths that need NO filesystem beyond
// "this file does not exist" -- the per-game happy path is exercised by the
// PoE1 golden suite against the real checked-in files.
// ---------------------------------------------------------------------------
describe('main: --game flag handling', () => {
  it('rejects an unknown --game value before touching the filesystem', () => {
    const r = main({ root: '.', argv: ['whatever.filter', '--game', 'banana'] });
    expect(r.exitCode).toBe(2);
    expect(r.output).toContain('--game must be poe1 or poe2');
  });

  it('consumes the --game VALUE token -- it must not leak into positionals', () => {
    // With the value leaking, positional.length would be 2 and this would print
    // plain usage instead of the no-such-file error.
    const r = main({ root: '.', argv: ['--game', 'poe1', 'no-such-file-anywhere.filter'] });
    expect(r.exitCode).toBe(2);
    expect(r.output).toContain('no such file');
  });

  it('supports the --game=poe2 form', () => {
    const r = main({ root: '.', argv: ['--game=poe2', 'no-such-file-anywhere.filter'] });
    expect(r.exitCode).toBe(2);
    expect(r.output).toContain('no such file');
  });

  it('usage names the flag', () => {
    const r = main({ root: '.', argv: [] });
    expect(r.exitCode).toBe(2);
    expect(r.output).toContain('--game poe1|poe2');
  });
});

describe('game configs', () => {
  it('each game resolves its own side of the repo, and only that side', () => {
    expect(GAME_CONFIGS.poe2.currentRel).toContain('poe2');
    expect(GAME_CONFIGS.poe1.currentRel).toContain('poe1');
    expect(GAME_CONFIGS.poe2.stockDirRel).toContain('neversink');
    expect(GAME_CONFIGS.poe1.stockDirRel).toContain('neversink');
    // Sounds resolve relative to the loaded .filter -- each soundDir is the
    // folder its game's current filter sits in.
    expect(GAME_CONFIGS.poe2.currentRel.startsWith(GAME_CONFIGS.poe2.soundDirRel)).toBe(true);
    expect(GAME_CONFIGS.poe1.currentRel.startsWith(GAME_CONFIGS.poe1.soundDirRel)).toBe(true);
  });
});
