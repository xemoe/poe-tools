// src/cli/update.ts -- the FilterBlade update report.
//
//   npm run update -- <path-to-new-export.filter>
//
// THE QUESTION THIS ANSWERS: "did the re-download silently drop one of my
// customizations?" A two-way diff (current vs new export) cannot answer it. A
// FilterBlade export is NeverSink's base FUSED WITH your customizations, so a
// two-way diff tells you the bytes changed and nothing about WHY. The third
// file -- the stock, unmodified NeverSink base for the same tier -- is what
// turns "changed" into "yours" or "theirs":
//
//     MY CUSTOMIZATIONS, OLD = current vs stock(current's tier)
//     MY CUSTOMIZATIONS, NEW = export  vs stock(export's tier)
//     AT RISK                = in OLD, not in NEW          <-- the headline
//     NEVERSINK'S CHANGES    = current vs export, minus anything in OLD
//
// IT NEVER WRITES TO A .filter. Report only; deployment stays a human action.
//
// EACH SIDE GETS THE STOCK OF ITS OWN VERSION. Every `<game>/<patch>/neversink/`
// folder holds one NeverSink release (poe2/0.5 = 0.10.3, poe2/1.0 = 1.0.0a). A
// cross-version update (0.10.3 export -> 1.0.0a export) must diff the current
// filter against 0.10.3 stock and the export against 1.0.0a stock -- one shared
// stock would bill every 1.0 rule to the user as a "customization". When no
// stock of the filter's version exists, the tier match from the primary folder
// is used and the report SAYS the versions differ; it never pretends they match.
//
// THE ATTRIBUTION CAVEAT, STATED IN CODE BECAUSE IT MUST NOT BE FORGOTTEN: the
// stock bases are a FIXED NeverSink version (e.g. 0.10.3) while the user's exports
// carry a build stamp (0.10.3.2026.191.1). So "differs from stock" also picks up
// NeverSink's own economy re-tiering between builds. We do not guess which is
// which. We attribute only the facets that re-tiering provably cannot produce
// (Show/Hide kind, enabled state, sounds, colours, style tag) and we refuse to
// attribute CONDITION deltas at all -- those go to an UNATTRIBUTABLE section that
// says, in the report, that we cannot tell. Nothing here rounds an uncertainty to
// a verdict.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { compare } from '../engine/compare';
import { DEFAULT_CONTEXT } from '../engine/evaluator';
import { detectGame, type Game } from '../engine/game';
import { deriveItemSet } from '../engine/itemset';
import { parseFilter } from '../engine/parser';
import type { Block, CompareResult, Directive, Row } from '../engine/types';

// ---------------------------------------------------------------------------
// Per-game repo layout. The game is chosen from the EXPORT being analyzed
// (detectGame on its header), overridable with --game; everything else -- the
// current filter, the stock bases, the sound folder -- follows from it.
// ---------------------------------------------------------------------------
export interface GameConfig {
  game: Game;
  /** Display name, and the game folder the deploy instructions point at. */
  label: string;
  currentRel: string;
  /**
   * The PRIMARY stock folder: the release the current filter was built from.
   * Searched first, and the fallback when no folder holds a stock of a
   * filter's exact version.
   */
  stockDirRel: string;
  /**
   * The game's root folder. Every `<gameRootRel>/<patch>/neversink/` is a stock
   * set too, so an export of a NEWER NeverSink release finds its own stock.
   */
  gameRootRel: string;
  /** Sounds resolve relative to the loaded .filter, so this is the filter's own folder. */
  soundDirRel: string;
}

export const GAME_CONFIGS: Record<Game, GameConfig> = {
  poe2: {
    game: 'poe2',
    label: 'Path of Exile 2',
    // The deliverable stays on 0.5 until the user's own FilterBlade export of
    // NeverSink 1.0.0a replaces it; poe2/1.0/neversink is found via gameRootRel.
    currentRel: join('poe2', '0.5', 'POE2_0_0_5.filter'),
    stockDirRel: join('poe2', '0.5', 'neversink'),
    gameRootRel: 'poe2',
    soundDirRel: join('poe2', '0.5'),
  },
  poe1: {
    game: 'poe1',
    label: 'Path of Exile',
    // Moves with the goldens' POE1_FILTER_PATH (tests/engine/helpers.ts); the
    // repo-layout test fails if the two drift or a configured path disappears.
    currentRel: join('poe1', '3.29', 'POE1_3_29.filter'),
    stockDirRel: join('poe1', '3.29', 'neversink'),
    gameRootRel: 'poe1',
    soundDirRel: join('poe1', '3.29'),
  },
};

// ---------------------------------------------------------------------------
// Facets -- the unit of customization
//
// A "customization" is not a whole rule; it is ONE FACET of one rule that differs
// from stock. Splitting a rule this way is what lets the report say "your custom
// sound on this rule is gone, but your Show->Hide flip on it survived" instead of
// collapsing both into a useless "this rule changed".
// ---------------------------------------------------------------------------
export const FACETS = [
  'presence', // the rule exists at all
  'kind', // Show vs Hide
  'enabled', // enabled vs #-commented-out
  'style', // FilterBlade's !style tag
  'sound', // CustomAlertSound / PlayAlertSound / DisableDropSound / ...
  'visuals', // colours, font size, minimap icon, beam, Continue
  'conditions', // BaseType / Class / ItemLevel / ...
  'unrecognized', // body lines the parser cannot read -- kept, never dropped
] as const;
export type FacetName = (typeof FACETS)[number];

/**
 * Whether a delta on this facet can be laid at the user's door.
 *
 * 'user'            -- NeverSink's build-to-build drift inside 0.10.3 is economy
 *                      re-tiering (which ITEMS sit in which tier). It does not flip a
 *                      rule's Show/Hide, toggle it off, restyle it, or change its
 *                      sound. Those are FilterBlade knobs. This is an assumption, and
 *                      the report prints it as one.
 * 'unattributable'  -- a condition delta. A BaseType list that shifted is USUALLY
 *                      NeverSink re-tiering; it can also be you editing a tier's item
 *                      list on FilterBlade. We cannot tell them apart, so we do not
 *                      try. Reported, never attributed, never counted in the gate.
 */
export type Attribution = 'user' | 'unattributable';

const FACET_ATTRIBUTION: Record<FacetName, Attribution> = {
  presence: 'user',
  kind: 'user',
  enabled: 'user',
  style: 'user',
  sound: 'user',
  visuals: 'user',
  conditions: 'unattributable',
  unrecognized: 'unattributable',
};

const FACET_LABEL: Record<FacetName, string> = {
  presence: 'rule exists',
  kind: 'Show/Hide',
  enabled: 'enabled state',
  style: 'style tag',
  sound: 'sound',
  visuals: 'colours / font / minimap',
  conditions: 'conditions',
  unrecognized: 'unreadable body line',
};

const SOUND_ACTIONS = new Set([
  'CustomAlertSound',
  'CustomAlertSoundOptional',
  'PlayAlertSound',
  'PlayAlertSoundPositional',
  'DisableDropSound',
  'EnableDropSound',
]);

const NONE = '(none)';
const ABSENT = '(rule not present)';

// ---------------------------------------------------------------------------
// Rendering a directive back to something a human can paste into FilterBlade
// ---------------------------------------------------------------------------
function quote(v: string): string {
  return v === '' || /\s/.test(v) ? `"${v}"` : v;
}

function fmtDirective(d: Directive): string {
  const head = d.keyword ?? '?';
  const op = d.op ? ` ${d.op}` : '';
  const vals = d.values.length ? ` ${d.values.map(quote).join(' ')}` : '';
  return `${head}${op}${vals}`;
}

function facetValue(b: Block, facet: FacetName): string {
  switch (facet) {
    case 'presence':
      return 'present';
    case 'kind':
      return b.kind;
    case 'enabled':
      return b.enabled ? 'enabled' : 'disabled';
    case 'style':
      return b.tag && b.tag.style ? `!${b.tag.style}` : NONE;
    case 'sound':
      return join2(b.actions.filter((a) => a.keyword !== null && SOUND_ACTIONS.has(a.keyword)));
    case 'visuals':
      return join2(b.actions.filter((a) => a.keyword === null || !SOUND_ACTIONS.has(a.keyword)));
    case 'conditions':
      return join2(b.conditions);
    case 'unrecognized':
      return b.unrecognized.length ? b.unrecognized.map((n) => n.raw.trim()).join(' | ') : NONE;
    default: {
      const unhandled: never = facet;
      throw new Error(`unhandled facet ${String(unhandled)}`);
    }
  }
}

function join2(ds: Directive[]): string {
  return ds.length ? ds.map(fmtDirective).join(' | ') : NONE;
}

// ---------------------------------------------------------------------------
// Rule identity -- the same alignment rulediff.ts uses: FilterBlade's $type->/$tier->
// tags. Duplicate keys are kept POSITIONALLY (`key#0`, `key#1`) rather than collapsed,
// for the same reason rulediff.ts keeps them: `Map.set(key, block)` silently drops
// every block but the last, and a silently dropped rule is exactly what this tool
// exists to catch.
// ---------------------------------------------------------------------------
const hasTypeTag = (b: Block): boolean => !!(b.tag && b.tag.type != null);

function indexByKey(blocks: Block[]): Map<string, Block> {
  const groups = new Map<string, Block[]>();
  for (const b of blocks) {
    if (!hasTypeTag(b)) continue;
    const k = `${b.tag ? b.tag.type : null}|${b.tag ? b.tag.tier : null}`;
    const g = groups.get(k);
    if (g) g.push(b);
    else groups.set(k, [b]);
  }
  const out = new Map<string, Block>();
  for (const [k, g] of groups) {
    g.forEach((b, i) => out.set(g.length === 1 ? k : `${k}#${i}`, b));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Customizations: filter vs its stock base
// ---------------------------------------------------------------------------
export interface Delta {
  key: string;
  facet: FacetName;
  /** The value in the filter being examined. */
  mine: string;
  /** The value in the stock base. */
  stock: string;
  attribution: Attribution;
  /** Why we do (or do not) attribute it. Printed verbatim for unattributable ones. */
  why: string;
}

const RETIERING = 'BaseType item-list membership only -- usually NeverSink economy re-tiering, but could be your tier edit. Cannot distinguish.';
const COND_LOGIC = 'condition logic differs -- could be your edit or a NeverSink change. Cannot distinguish.';
const UNREADABLE = 'the parser cannot read this line, so it cannot judge who wrote it.';

/** Are the only differing conditions BaseType value lists? Then it smells of re-tiering. */
function conditionsDifferOnlyInBaseTypeLists(mine: Block, stock: Block): boolean {
  const a = new Set(mine.conditions.map(fmtDirective));
  const b = new Set(stock.conditions.map(fmtDirective));
  const differing = [
    ...mine.conditions.filter((c) => !b.has(fmtDirective(c))),
    ...stock.conditions.filter((c) => !a.has(fmtDirective(c))),
  ];
  return differing.length > 0 && differing.every((c) => c.keyword === 'BaseType');
}

function whyFor(facet: FacetName, mine: Block | undefined, stock: Block | undefined): string {
  if (facet === 'unrecognized') return UNREADABLE;
  if (facet !== 'conditions') return '';
  if (mine && stock && conditionsDifferOnlyInBaseTypeLists(mine, stock)) return RETIERING;
  return COND_LOGIC;
}

/**
 * Every facet of every tagged rule where `filter` differs from `stock`.
 *
 * Only rules the two have IN COMMON get facet-level deltas; a rule present in one
 * and not the other is reported through the `presence` facet, which is why
 * `presence` exists.
 */
export function deriveCustomizations(filterBlocks: Block[], stockBlocks: Block[]): Delta[] {
  const mine = indexByKey(filterBlocks);
  const stock = indexByKey(stockBlocks);
  const keys = new Set([...mine.keys(), ...stock.keys()]);
  const out: Delta[] = [];

  for (const key of [...keys].sort()) {
    const m = mine.get(key);
    const s = stock.get(key);

    if (!m || !s) {
      out.push({
        key,
        facet: 'presence',
        mine: m ? 'present' : ABSENT,
        stock: s ? 'present' : ABSENT,
        attribution: 'user',
        why: '',
      });
      continue; // no shared block: the other facets have nothing to compare against
    }

    for (const facet of FACETS) {
      if (facet === 'presence') continue;
      const mv = facetValue(m, facet);
      const sv = facetValue(s, facet);
      if (mv === sv) continue;
      out.push({
        key,
        facet,
        mine: mv,
        stock: sv,
        attribution: FACET_ATTRIBUTION[facet],
        why: whyFor(facet, m, s),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Untagged rules -- the OVERRIDE AREA blind spot
//
// rulediff aligns on $type-> tags. A rule the user hand-wrote (or FilterBlade put in
// the OVERRIDE AREA) may carry no tag at all, so it is INVISIBLE to tag alignment --
// and CLAUDE.md says those are exactly the rules a re-download destroys. So they are
// matched here by SIGNATURE instead, as a multiset: an untagged block in the current
// filter that stock does not also have is yours, and if the export does not have it
// either, it is gone.
// ---------------------------------------------------------------------------
export interface LostUntagged {
  signature: string;
  display: string;
  count: number;
}

function untaggedSig(b: Block): string {
  return JSON.stringify({
    kind: b.kind,
    conditions: b.conditions.map(fmtDirective),
    actions: b.actions.map(fmtDirective),
    unrecognized: b.unrecognized.map((n) => n.raw.trim()),
  });
}

function untaggedCounts(blocks: Block[]): Map<string, { count: number; block: Block }> {
  const m = new Map<string, { count: number; block: Block }>();
  for (const b of blocks) {
    if (hasTypeTag(b)) continue;
    if (!b.enabled) continue; // a disabled block is inert in-game; it cannot be "lost"
    const sig = untaggedSig(b);
    const e = m.get(sig);
    if (e) e.count++;
    else m.set(sig, { count: 1, block: b });
  }
  return m;
}

export function lostUntaggedRules(
  current: Block[],
  exported: Block[],
  stockOld: Block[],
  stockNew: Block[],
): LostUntagged[] {
  const cur = untaggedCounts(current);
  const exp = untaggedCounts(exported);
  const sOld = untaggedCounts(stockOld);
  const sNew = untaggedCounts(stockNew);

  const out: LostUntagged[] = [];
  for (const [sig, { count, block }] of cur) {
    const mineOld = count - (sOld.get(sig)?.count ?? 0); // yours, in the current filter
    if (mineOld <= 0) continue; // stock has as many: it is NeverSink's, not yours
    const mineNew = (exp.get(sig)?.count ?? 0) - (sNew.get(sig)?.count ?? 0);
    const lost = mineOld - Math.max(0, mineNew);
    if (lost > 0) {
      out.push({
        signature: sig,
        display: `${block.kind} ${block.conditions.map(fmtDirective).join(' | ') || NONE}`,
        count: lost,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// AT RISK -- the headline
// ---------------------------------------------------------------------------
export interface AtRisk {
  delta: Delta;
  /** 'dropped' -- the export reverted to stock. 'replaced' -- it now carries a DIFFERENT custom value. */
  status: 'dropped' | 'replaced';
  /** For 'replaced': what the export has instead. */
  nowValue: string | null;
}

const facetKey = (d: { key: string; facet: FacetName }): string => `${d.key} ${d.facet}`;

/**
 * A customization in OLD but not in NEW.
 *
 * 'dropped'  -- NEW has no delta on this facet at all: the export matches stock again.
 *               Your edit is GONE.
 * 'replaced' -- NEW still differs from stock here, but with a different value. Either
 *               you changed it on FilterBlade on purpose, or the update overwrote it.
 *               We report it and say which of the two we cannot tell.
 */
export function atRiskCustomizations(oldC: Delta[], newC: Delta[]): AtRisk[] {
  const now = new Map(newC.map((d) => [facetKey(d), d]));
  const out: AtRisk[] = [];
  for (const o of oldC) {
    const n = now.get(facetKey(o));
    if (!n) out.push({ delta: o, status: 'dropped', nowValue: null });
    else if (n.mine !== o.mine) out.push({ delta: o, status: 'replaced', nowValue: n.mine });
  }
  return out;
}

// ---------------------------------------------------------------------------
// NEVERSINK'S CHANGES = current vs export, MINUS anything explained by a
// customization of mine. "Explained by mine" = the facet is in OLD (current vs
// stock), which means the at-risk pass above already owns it.
// ---------------------------------------------------------------------------
export interface Change {
  key: string;
  facet: FacetName;
  before: string;
  after: string;
  /** Set when we cannot say whose change it is. */
  unattributableReason: string | null;
}

export function neversinkChanges(
  currentBlocks: Block[],
  exportBlocks: Block[],
  stockOldBlocks: Block[],
  oldCustom: Delta[],
): { theirs: Change[]; unattributable: Change[] } {
  const mineOwned = new Set(oldCustom.map(facetKey));
  const cur = indexByKey(currentBlocks);
  const exp = indexByKey(exportBlocks);
  const stock = indexByKey(stockOldBlocks);

  const theirs: Change[] = [];
  const unattributable: Change[] = [];

  for (const key of [...new Set([...cur.keys(), ...exp.keys()])].sort()) {
    const c = cur.get(key);
    const e = exp.get(key);

    for (const facet of FACETS) {
      // A rule on only one side is a `presence` change; its other facets have
      // nothing to compare, so they are skipped rather than invented.
      if ((!c || !e) && facet !== 'presence') continue;

      const cv = c ? facetValue(c, facet) : ABSENT;
      const ev = e ? facetValue(e, facet) : ABSENT;
      if (cv === ev) continue;
      if (mineOwned.has(facetKey({ key, facet }))) continue; // yours -> the at-risk pass owns it

      const change: Change = { key, facet, before: cv, after: ev, unattributableReason: null };

      if (!stock.has(key)) {
        // The stock base has no such rule, so there is no third point of reference:
        // we cannot say whether this is NeverSink's newer build or your new edit.
        change.unattributableReason =
          'stock base has no rule with this tag, so there is nothing to attribute against.';
        unattributable.push(change);
        continue;
      }
      if (FACET_ATTRIBUTION[facet] === 'unattributable') {
        const s = stock.get(key);
        change.unattributableReason = whyFor(facet, e ?? c, s);
        unattributable.push(change);
        continue;
      }
      theirs.push(change);
    }
  }
  return { theirs, unattributable };
}

// ---------------------------------------------------------------------------
// Sound integrity
//
// A CustomAlertSound whose mp3 is absent is SILENT in-game, not an error. PoE2 does
// not warn. That is invisible until you notice a drop made no noise -- which is why
// this check gates the exit code.
//
// CustomAlertSoundOptional is a DIFFERENT directive: it degrades to silence BY
// DESIGN when the file is missing. So a missing optional file is reported, but it is
// not a failure.
// ---------------------------------------------------------------------------
export interface SoundRef {
  file: string;
  optional: boolean;
  refs: number;
  lines: number[];
}

export interface SoundReport {
  referenced: SoundRef[];
  missing: SoundRef[];
  /** The file exists, but under a different case. On Windows it plays; do not rely on it. */
  caseMismatch: { ref: SoundRef; actual: string }[];
  missingOptional: SoundRef[];
  soundDir: string;
}

export function soundIntegrity(blocks: Block[], filesPresent: string[], soundDir: string): SoundReport {
  const byFile = new Map<string, SoundRef>();
  for (const b of blocks) {
    if (!b.enabled) continue; // a disabled block plays nothing
    for (const a of b.actions) {
      if (a.keyword !== 'CustomAlertSound' && a.keyword !== 'CustomAlertSoundOptional') continue;
      const file = a.values[0];
      if (file === undefined) continue;
      const optional = a.keyword === 'CustomAlertSoundOptional';
      const k = `${file} ${optional}`;
      const e = byFile.get(k);
      if (e) {
        e.refs++;
        e.lines.push(a.line);
      } else {
        byFile.set(k, { file, optional, refs: 1, lines: [a.line] });
      }
    }
  }

  const exact = new Set(filesPresent);
  const lower = new Map(filesPresent.map((f) => [f.toLowerCase(), f]));

  const referenced = [...byFile.values()].sort((x, y) => x.file.localeCompare(y.file));
  const missing: SoundRef[] = [];
  const missingOptional: SoundRef[] = [];
  const caseMismatch: { ref: SoundRef; actual: string }[] = [];

  for (const ref of referenced) {
    if (exact.has(ref.file)) continue;
    const actual = lower.get(ref.file.toLowerCase());
    if (actual !== undefined) {
      caseMismatch.push({ ref, actual });
      continue;
    }
    if (ref.optional) missingOptional.push(ref);
    else missing.push(ref);
  }

  return { referenced, missing, caseMismatch, missingOptional, soundDir };
}

// ---------------------------------------------------------------------------
// Tier detection -- NEVER a guess.
//
// The export's `# TYPE:` header names its tier. The stock bases each declare their
// own. We match on the NORMALIZED header (uppercase; runs of whitespace folded to a
// single hyphen -- the user's export says "5-UBER STRICT" where stock says
// "5-UBER-STRICT", and that is the ONLY licence taken). No match => we say so and
// fall back to a two-way diff. We never pick a "close enough" tier.
// ---------------------------------------------------------------------------
export function headerField(text: string, field: string): string | null {
  const re = new RegExp(`^#\\s*${field}:\\s*(.+?)\\s*$`, 'm');
  const m = re.exec(text);
  return m && m[1] !== undefined ? m[1] : null;
}

export function normalizeTier(raw: string | null): string | null {
  if (raw === null) return null;
  const t = raw.trim().toUpperCase().replace(/\s+/g, '-');
  return t === '' ? null : t;
}

export interface StockBase {
  name: string;
  tier: string;
  text: string;
  /** The stock's own `# VERSION:` (e.g. "1.0.0a"); null/absent when unknown. */
  version?: string | null;
  /** Display folder it was loaded from (e.g. "poe2/1.0/neversink"). */
  dir?: string;
}

/**
 * Does a filter of VERSION `filterVersion` descend from a stock of VERSION
 * `stockVersion`? FilterBlade exports append a build stamp to NeverSink's
 * release ("0.10.3.2026.191.1" is built on "0.10.3"), so the stock version must
 * be the whole version or a dot-bounded prefix of it. "1.0.0" does NOT match
 * "1.0.0a" -- a letter suffix is a different release.
 */
export function stockVersionMatches(filterVersion: string | null, stockVersion: string | null | undefined): boolean {
  if (!filterVersion || !stockVersion) return false;
  const f = filterVersion.trim().toLowerCase();
  const s = stockVersion.trim().toLowerCase();
  return f === s || f.startsWith(`${s}.`);
}

/**
 * The stock base for `tier`, preferring the one whose VERSION the filter
 * descends from (longest matching version wins). With no version match -- or
 * no version given -- the FIRST tier match is returned: `bases` lists the
 * primary folder first, so that is the pre-multi-version behaviour. Whether
 * the versions actually line up is reported separately (see
 * stockVersionMatches), never silently assumed. A tier with no stock at all is
 * still null: never a "close enough" tier.
 */
export function findStock(tier: string | null, bases: StockBase[], version: string | null = null): StockBase | null {
  if (tier === null) return null;
  const sameTier = bases.filter((b) => normalizeTier(b.tier) === tier);
  if (sameTier.length === 0) return null;
  const byVersion = sameTier
    .filter((b) => stockVersionMatches(version, b.version))
    .sort((a, b) => (b.version ?? '').length - (a.version ?? '').length);
  return byVersion[0] ?? sameTier[0] ?? null;
}

/** True when both versions are known and the stock is NOT the filter's own release. */
function versionMismatch(filterVersion: string | null, stock: StockBase | null): boolean {
  if (stock === null || !filterVersion || !stock.version) return false;
  return !stockVersionMatches(filterVersion, stock.version);
}

// ---------------------------------------------------------------------------
// The analysis
// ---------------------------------------------------------------------------
export interface AnalyzeInput {
  currentText: string;
  currentLabel: string;
  exportText: string;
  exportLabel: string;
  stockBases: StockBase[];
  /** mp3 filenames present in the sound folder. */
  soundFiles: string[];
  soundDir: string;
  /**
   * Where the report should tell the user to put a missing stock base. Optional
   * because it is pure display text: falls back to `<soundDir>/neversink`, the
   * layout both game configs actually use.
   */
  stockDirLabel?: string;
}

export interface ItemImpact {
  ok: true;
  result: CompareResult;
}
export interface ItemImpactFailed {
  ok: false;
  error: string;
}

export interface Report {
  currentLabel: string;
  exportLabel: string;
  /** Display path of the stock-base folder for THIS game -- used in guidance text. */
  stockDirLabel: string;
  currentTier: string | null;
  exportTier: string | null;
  currentVersion: string | null;
  exportVersion: string | null;
  stockOld: StockBase | null;
  stockNew: StockBase | null;
  /** The current filter's stock is a DIFFERENT NeverSink release than the filter. */
  stockOldVersionMismatch: boolean;
  /** The export's stock is a DIFFERENT NeverSink release than the export. */
  stockNewVersionMismatch: boolean;
  /** True when a stock base was found for BOTH sides; false => two-way fallback. */
  threeWay: boolean;
  atRisk: AtRisk[];
  atRiskUnattributable: AtRisk[];
  lostUntagged: LostUntagged[];
  survived: Delta[];
  oldCustom: Delta[];
  newCustom: Delta[];
  theirChanges: Change[];
  unattributableChanges: Change[];
  /** Two-way fallback only: raw current-vs-export facet changes, unattributed. */
  twoWayChanges: Change[];
  impact: ItemImpact | ItemImpactFailed;
  sounds: SoundReport;
  parseNotes: string[];
}

export function analyze(input: AnalyzeInput): Report {
  const cur = parseFilter(input.currentText);
  const exp = parseFilter(input.exportText);

  const currentTier = normalizeTier(headerField(input.currentText, 'TYPE'));
  const exportTier = normalizeTier(headerField(input.exportText, 'TYPE'));
  const currentVersion = headerField(input.currentText, 'VERSION');
  const exportVersion = headerField(input.exportText, 'VERSION');
  const stockOld = findStock(currentTier, input.stockBases, currentVersion);
  const stockNew = findStock(exportTier, input.stockBases, exportVersion);
  const threeWay = stockOld !== null && stockNew !== null;

  const parseNotes: string[] = [];
  const note = (label: string, unparsed: number, ambiguous: number): void => {
    if (unparsed > 0) parseNotes.push(`${label}: ${unparsed} line(s) outside any block the parser could not read.`);
    if (ambiguous > 0) parseNotes.push(`${label}: ${ambiguous} ambiguous commented-out line(s).`);
  };
  note(input.currentLabel, cur.unparsed.length, cur.ambiguousDisabled.length);
  note(input.exportLabel, exp.unparsed.length, exp.ambiguousDisabled.length);

  const sounds = soundIntegrity(exp.blocks, input.soundFiles, input.soundDir);

  let impact: ItemImpact | ItemImpactFailed;
  try {
    const set = deriveItemSet([cur.blocks, exp.blocks]);
    // A = "mine" = the current filter. B = "theirs" = the new export.
    // So onlyTheirsShows == what the export would newly SHOW me;
    //    onlyMineShows   == what the export would newly HIDE from me.
    impact = { ok: true, result: compare(cur.blocks, exp.blocks, set.items, DEFAULT_CONTEXT) };
  } catch (e) {
    impact = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  const base: Omit<
    Report,
    'atRisk' | 'atRiskUnattributable' | 'lostUntagged' | 'survived' | 'oldCustom' | 'newCustom'
    | 'theirChanges' | 'unattributableChanges' | 'twoWayChanges'
  > = {
    currentLabel: input.currentLabel,
    exportLabel: input.exportLabel,
    stockDirLabel: input.stockDirLabel ?? join(input.soundDir, 'neversink'),
    currentTier,
    exportTier,
    currentVersion,
    exportVersion,
    stockOld,
    stockNew,
    stockOldVersionMismatch: versionMismatch(currentVersion, stockOld),
    stockNewVersionMismatch: versionMismatch(exportVersion, stockNew),
    threeWay,
    impact,
    sounds,
    parseNotes,
  };

  if (!threeWay || stockOld === null || stockNew === null) {
    // TWO-WAY FALLBACK. No stock base => no way to tell your edits from NeverSink's.
    // We report the raw current-vs-export facet changes and say, in the report, that
    // at-risk detection is UNAVAILABLE. We do not guess a tier.
    const { theirs, unattributable } = neversinkChanges(cur.blocks, exp.blocks, [], []);
    return {
      ...base,
      atRisk: [],
      atRiskUnattributable: [],
      lostUntagged: [],
      survived: [],
      oldCustom: [],
      newCustom: [],
      theirChanges: [],
      unattributableChanges: [],
      twoWayChanges: [...theirs, ...unattributable].sort((a, b) => a.key.localeCompare(b.key)),
    };
  }

  const stockOldBlocks = parseFilter(stockOld.text).blocks;
  const stockNewBlocks = parseFilter(stockNew.text).blocks;

  const oldCustom = deriveCustomizations(cur.blocks, stockOldBlocks);
  const newCustom = deriveCustomizations(exp.blocks, stockNewBlocks);
  const allAtRisk = atRiskCustomizations(oldCustom, newCustom);

  const atRisk = allAtRisk.filter((r) => r.delta.attribution === 'user');
  const atRiskUnattributable = allAtRisk.filter((r) => r.delta.attribution === 'unattributable');
  const atRiskSet = new Set(allAtRisk.map((r) => facetKey(r.delta)));
  const survived = oldCustom.filter((d) => !atRiskSet.has(facetKey(d)));

  const { theirs, unattributable } = neversinkChanges(cur.blocks, exp.blocks, stockOldBlocks, oldCustom);

  return {
    ...base,
    atRisk,
    atRiskUnattributable,
    lostUntagged: lostUntaggedRules(cur.blocks, exp.blocks, stockOldBlocks, stockNewBlocks),
    survived,
    oldCustom,
    newCustom,
    theirChanges: theirs,
    unattributableChanges: unattributable,
    twoWayChanges: [],
  };
}

/** The gate. Non-zero iff a customization we can ATTRIBUTE TO YOU is at risk, or a sound would go silent. */
export function exitCodeFor(r: Report): number {
  const lost = r.atRisk.length + r.lostUntagged.length;
  const silent = r.sounds.missing.length + r.sounds.caseMismatch.length;
  if (r.impact.ok === false) return 2;
  return lost > 0 || silent > 0 ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------
const RULE = '='.repeat(78);
const THIN = '-'.repeat(78);

function truncate(s: string, n: number): string {
  return s.length <= n ? s : `${s.slice(0, n - 1)}…`;
}

function groupBy<T>(xs: T[], f: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = f(x);
    const g = m.get(k);
    if (g) g.push(x);
    else m.set(k, [x]);
  }
  return m;
}

function listWithCap<T>(out: string[], xs: T[], cap: number, render: (x: T) => string): void {
  const shown = cap === Infinity ? xs : xs.slice(0, cap);
  for (const x of shown) out.push(render(x));
  if (xs.length > shown.length) {
    out.push(`      ... and ${xs.length - shown.length} more (re-run with --all to list every one)`);
  }
}

function itemNames(rows: Row[]): string[] {
  return rows.map((r) => r.item.name + (r.item.isPattern ? ' (name pattern)' : ''));
}

export function renderReport(r: Report, all: boolean): string {
  const cap = all ? Infinity : 8;
  const o: string[] = [];

  o.push(RULE);
  o.push('FILTERBLADE UPDATE REPORT');
  o.push(RULE);
  o.push(`  current : ${r.currentLabel}`);
  o.push(`            TYPE ${r.currentTier ?? '(no # TYPE: header)'} | VERSION ${r.currentVersion ?? '(none)'}`);
  o.push(`  export  : ${r.exportLabel}`);
  o.push(`            TYPE ${r.exportTier ?? '(no # TYPE: header)'} | VERSION ${r.exportVersion ?? '(none)'}`);
  const stockLine = (s: StockBase): string =>
    `${s.dir ? join(s.dir, s.name) : s.name}${s.version ? ` (VERSION ${s.version})` : ''}`;
  if (r.stockOld) o.push(`  stock (for current) : ${stockLine(r.stockOld)}`);
  if (r.stockNew) o.push(`  stock (for export)  : ${stockLine(r.stockNew)}`);
  o.push('');

  const mismatches: [string, string | null, StockBase | null][] = [];
  if (r.stockOldVersionMismatch) mismatches.push(['current filter', r.currentVersion, r.stockOld]);
  if (r.stockNewVersionMismatch) mismatches.push(['export', r.exportVersion, r.stockNew]);
  if (mismatches.length > 0) {
    o.push('!! STOCK VERSION MISMATCH -- ATTRIBUTION BELOW IS LESS RELIABLE. !!');
    for (const [who, v, s] of mismatches) {
      o.push(`  The ${who} is VERSION ${v ?? '(none)'}, but the only stock for its tier is VERSION ${s?.version ?? '(none)'}.`);
    }
    o.push('  NeverSink\'s own changes between those releases will show up as "yours" on that');
    o.push('  side. Add the matching release\'s stock tiers as <game>/<patch>/neversink/ and re-run.');
    o.push('');
  }

  if (!r.threeWay) {
    o.push('!! NO STOCK BASE -> TWO-WAY DIFF ONLY. AT-RISK DETECTION IS UNAVAILABLE. !!');
    o.push('');
    if (r.currentTier === null) o.push(`  The current filter declares no readable "# TYPE:" header.`);
    else if (!r.stockOld) o.push(`  No stock base in ${r.stockDirLabel} declares TYPE "${r.currentTier}" (the current filter's tier).`);
    if (r.exportTier === null) o.push(`  The new export declares no readable "# TYPE:" header.`);
    else if (!r.stockNew) o.push(`  No stock base in ${r.stockDirLabel} declares TYPE "${r.exportTier}" (the export's tier).`);
    o.push('');
    o.push('  Without the matching stock base there is no third point of reference, so this');
    o.push('  tool CANNOT tell your customizations apart from NeverSink\'s changes, and');
    o.push('  therefore cannot tell you whether an edit of yours was dropped. It will not');
    o.push('  guess a tier. Add the matching stock base to ' + r.stockDirLabel + ' and re-run.');
    o.push('');
    o.push(THIN);
    o.push(`RAW CHANGES, CURRENT vs EXPORT (unattributed): ${r.twoWayChanges.length}`);
    o.push(THIN);
    listWithCap(o, r.twoWayChanges, cap, (c) =>
      `   ${c.key} [${FACET_LABEL[c.facet]}]\n      was: ${truncate(c.before, 120)}\n      now: ${truncate(c.after, 120)}`);
    o.push('');
  } else {
    if (r.currentTier !== r.exportTier) {
      o.push(`!! TIER CHANGED: ${r.currentTier} -> ${r.exportTier}. Each side is compared against ITS OWN`);
      o.push('   stock base, which is correct, but expect a large, legitimate diff.');
      o.push('');
    }

    // -------------------------------------------------------------- THE HEADLINE
    const lostCount = r.atRisk.filter((x) => x.status === 'dropped').length;
    const replacedCount = r.atRisk.filter((x) => x.status === 'replaced').length;
    o.push(RULE);
    o.push(`1. CUSTOMIZATIONS AT RISK -- ${r.atRisk.length + r.lostUntagged.length} (THE HEADLINE)`);
    o.push(RULE);
    o.push('   Present in [current vs stock] but NOT in [export vs stock]: the update would');
    o.push('   take them away. DROPPED = the export matches stock again -- your edit is gone.');
    o.push('   REPLACED = the export still differs from stock, but with a different value.');
    o.push('');

    if (r.atRisk.length === 0 && r.lostUntagged.length === 0) {
      o.push('   NONE. Every customization we can attribute to you survives the update.');
      o.push('');
    } else {
      o.push(`   DROPPED: ${lostCount}   REPLACED: ${replacedCount}   UNTAGGED RULES LOST: ${r.lostUntagged.length}`);
      o.push('');
      for (const [facet, group] of groupBy(r.atRisk, (x) => x.delta.facet)) {
        const f = facet as FacetName;
        o.push(`   ${FACET_LABEL[f].toUpperCase()} -- ${group.length}`);
        listWithCap(o, group, cap, (x) => {
          const head = `      [${x.status.toUpperCase()}] ${x.delta.key}`;
          const yours = `         you had : ${truncate(x.delta.mine, 110)}`;
          const now = x.status === 'dropped'
            ? `         export  : ${truncate(x.delta.stock, 110)}   (== stock)`
            : `         export  : ${truncate(x.nowValue ?? '', 110)}   (stock: ${truncate(x.delta.stock, 60)})`;
          return `${head}\n${yours}\n${now}`;
        });
        o.push('');
      }
      if (r.lostUntagged.length > 0) {
        o.push(`   UNTAGGED RULES (the OVERRIDE-AREA blind spot) -- ${r.lostUntagged.length}`);
        o.push('      Rules with no $type-> tag that exist in your filter, not in stock, and');
        o.push('      not in the export. Tag-based alignment cannot see these at all.');
        listWithCap(o, r.lostUntagged, cap, (x) => `      [LOST x${x.count}] ${truncate(x.display, 110)}`);
        o.push('');
      }
    }

    // ------------------------------------------------------- unattributable at-risk
    o.push(THIN);
    o.push(`   AT RISK, BUT WE CANNOT PROVE THEY ARE YOURS -- ${r.atRiskUnattributable.length}`);
    o.push(THIN);
    const stockVer = r.stockOld ? (headerField(r.stockOld.text, 'VERSION') ?? 'fixed') : 'fixed';
    o.push('   These rule facets differ from stock in your current filter and do NOT differ');
    o.push('   the same way in the export. They are NOT counted in the exit code, because');
    o.push(`   the stock bases are a fixed NeverSink version (${stockVer}) while your exports`);
    o.push('   carry a build stamp -- so a difference from stock here can equally be');
    o.push("   NeverSink's own economy re-tiering. We cannot distinguish. We do not guess.");
    o.push('');
    if (r.atRiskUnattributable.length === 0) {
      o.push('   NONE.');
    } else {
      for (const [why, group] of groupBy(r.atRiskUnattributable, (x) => x.delta.why)) {
        o.push(`   ${group.length} x  ${why}`);
        listWithCap(o, group, all ? Infinity : 4, (x) =>
          `      [${x.status.toUpperCase()}] ${x.delta.key} [${FACET_LABEL[x.delta.facet]}]`);
        o.push('');
      }
    }
    o.push('');

    o.push(THIN);
    o.push(`   SURVIVED: ${r.survived.length} of your ${r.oldCustom.length} customization facets carry over unchanged.`);
    o.push(THIN);
    for (const [facet, group] of groupBy(r.survived, (x) => x.facet)) {
      o.push(`      ${FACET_LABEL[facet as FacetName]}: ${group.length}`);
    }
    o.push('');

    // ------------------------------------------------------------ NEVERSINK
    o.push(RULE);
    o.push(`2. NEVERSINK'S CHANGES -- ${r.theirChanges.length}`);
    o.push(RULE);
    o.push('   Facets that differ between your current filter and the export, MINUS every');
    o.push('   facet you had customized (those are section 1). What is left is what the');
    o.push('   update brings you -- or a new edit you just made on FilterBlade. Attribution');
    o.push(`   assumes NeverSink's build-to-build drift inside ${stockVer} is economy re-tiering,`);
    o.push('   not restyling or Show/Hide flips. That is an assumption, not a proof.');
    o.push('');
    if (r.theirChanges.length === 0) o.push('   NONE.');
    else {
      for (const [facet, group] of groupBy(r.theirChanges, (x) => x.facet)) {
        o.push(`   ${FACET_LABEL[facet as FacetName].toUpperCase()} -- ${group.length}`);
        listWithCap(o, group, cap, (c) =>
          `      ${c.key}\n         was: ${truncate(c.before, 110)}\n         now: ${truncate(c.after, 110)}`);
        o.push('');
      }
    }
    o.push('');
    o.push(`   Plus ${r.unattributableChanges.length} change(s) we decline to attribute (condition/BaseType-list`);
    o.push('   deltas and rules with no stock counterpart).');
    if (all && r.unattributableChanges.length > 0) {
      for (const c of r.unattributableChanges) {
        o.push(`      ${c.key} [${FACET_LABEL[c.facet]}] -- ${c.unattributableReason ?? ''}`);
      }
    }
    o.push('');
  }

  // ---------------------------------------------------------------- ITEM IMPACT
  o.push(RULE);
  o.push('3. ITEM IMPACT -- what changes on the ground');
  o.push(RULE);
  if (!r.impact.ok) {
    o.push('   THE ENGINE REFUSED TO ANSWER. This is an invariant failure, not a "no diff":');
    o.push(`   ${r.impact.error}`);
  } else {
    const b = r.impact.result.buckets;
    const t = r.impact.result.totals;
    o.push(`   ${t.total} item bases derived from both filters.`);
    o.push('');
    o.push(`   NEWLY VISIBLE  (export shows, your current filter hides): ${b.onlyTheirsShows.length}`);
    listWithCap(o, itemNames(b.onlyTheirsShows), cap, (n) => `      + ${n}`);
    o.push('');
    o.push(`   NEWLY HIDDEN   (your current filter shows, export hides): ${b.onlyMineShows.length}`);
    listWithCap(o, itemNames(b.onlyMineShows), cap, (n) => `      - ${n}`);
    o.push('');
    o.push(`   SAME VISIBILITY, DIFFERENT STYLING/SOUND: ${b.bothShowDiffer.length}`);
    listWithCap(o, itemNames(b.bothShowDiffer), cap, (n) => `      ~ ${n}`);
    o.push('');
    o.push(`   BOTH HIDE, BUT THE DROP SOUND DIFFERS: ${b.bothHideSoundDiffer.length}`);
    listWithCap(o, itemNames(b.bothHideSoundDiffer), cap, (n) => `      ~ ${n}`);
    o.push('');
    o.push(`   Unchanged: ${b.bothShowSame.length} both show identically, ${b.bothHide.length} both hide.`);
    o.push(`   UNCERTAIN: ${b.uncertain.length} item(s) the engine cannot decide, and`);
    o.push(`              ${b.agreeVisibilityUnknown.length} where both filters agree but the visibility itself is not knowable.`);
    o.push('              These are NOT "no difference". They are "we do not know", and they are');
    o.push('              reported as such on purpose.');
  }
  o.push('');

  // ------------------------------------------------------------- SOUND INTEGRITY
  o.push(RULE);
  o.push('4. SOUND INTEGRITY (of the new export)');
  o.push(RULE);
  o.push(`   A CustomAlertSound whose mp3 is absent is SILENT in-game, not an error --`);
  o.push(`   PoE2 does not warn. Checked against ${r.sounds.soundDir}/`);
  o.push('');
  const s = r.sounds;
  o.push(`   ${s.referenced.length} distinct sound file(s) referenced by enabled blocks.`);
  if (s.missing.length === 0 && s.caseMismatch.length === 0 && s.missingOptional.length === 0) {
    o.push('   ALL RESOLVE. Nothing would go silent.');
  }
  for (const m of s.missing) {
    o.push(`   MISSING: "${m.file}" -- ${m.refs} reference(s), first at line ${m.lines[0]}. WOULD BE SILENT.`);
  }
  for (const c of s.caseMismatch) {
    o.push(`   CASE MISMATCH: "${c.ref.file}" referenced, but the file on disk is "${c.actual}".`);
  }
  for (const m of s.missingOptional) {
    o.push(`   MISSING (optional): "${m.file}" -- ${m.refs} reference(s). CustomAlertSoundOptional`);
    o.push('      degrades to silence by design, so this is not a failure. It is still silent.');
  }
  o.push('');

  if (r.parseNotes.length > 0) {
    o.push(THIN);
    o.push('PARSE NOTES (lines the engine surfaced rather than dropped)');
    for (const n of r.parseNotes) o.push(`   ${n}`);
    o.push('');
  }

  // -------------------------------------------------------------------- VERDICT
  const code = exitCodeFor(r);
  o.push(RULE);
  if (code === 2) o.push('VERDICT: THE ENGINE HIT AN INVARIANT FAILURE. Nothing above section 3 is invalidated,');
  else if (code === 1) {
    const lost = r.atRisk.length + r.lostUntagged.length;
    const silent = r.sounds.missing.length + r.sounds.caseMismatch.length;
    o.push('VERDICT: DO NOT DEPLOY THIS EXPORT AS-IS.');
    if (lost > 0) o.push(`   ${lost} customization(s) attributable to you would be LOST.`);
    if (silent > 0) o.push(`   ${silent} sound(s) would go SILENT.`);
    o.push('   Re-apply them on FilterBlade and re-download, or accept the loss knowingly.');
  } else if (!r.threeWay) {
    o.push('VERDICT: no missing sounds. AT-RISK DETECTION WAS NOT RUN (no stock base).');
  } else {
    o.push('VERDICT: no attributable customization is at risk; no sound would go silent.');
    if (r.atRiskUnattributable.length > 0) {
      o.push(`   ${r.atRiskUnattributable.length} unattributable delta(s) still changed -- see section 1. They are`);
      o.push('   excluded from this verdict because we cannot prove they are yours.');
    }
  }
  o.push('');
  o.push('NOTHING WAS WRITTEN. This tool never modifies a .filter. Deploying is your move:');
  o.push('copy the export into the game folder yourself, with its mp3s.');
  o.push(RULE);

  return o.join('\n');
}

// ---------------------------------------------------------------------------
// Entry point. Takes the repo root and argv so it stays a pure function of its
// inputs -- `process` never appears in this file, which is what lets the tests
// drive it with synthetic filters held entirely in memory.
// ---------------------------------------------------------------------------
export interface CliOptions {
  root: string;
  argv: string[];
}
export interface CliResult {
  output: string;
  exitCode: number;
}

const USAGE = [
  'usage: npm run update -- <path-to-new-export.filter> [--game poe1|poe2] [--all]',
  '',
  '  Three-way report: your current filter, the new FilterBlade export, and the',
  '  stock NeverSink base for the matching tier. Answers the one question a plain',
  '  diff cannot: did this update silently drop one of your customizations?',
  '',
  '  The game is read off the export\'s own header banner; --game overrides it',
  '  (required only for an export with no banner). It selects which side of the',
  '  repo is "current": poe2/... or poe1/...',
  '',
  '  --all   list every entry instead of the first few.',
  '',
  '  Never writes to a .filter.',
].join('\n');

/** Patch folder names ("0.5", "1.0", "3.29") compared numerically, newest first. */
function byPatchDesc(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (d !== 0 && !Number.isNaN(d)) return d;
  }
  return b.localeCompare(a);
}

function loadStockDir(root: string, dirRel: string): StockBase[] {
  const dir = join(root, dirRel);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.filter'))
    .sort()
    .map((name) => {
      const text = readFileSync(join(dir, name), 'utf8');
      return { name, tier: headerField(text, 'TYPE') ?? '', text, version: headerField(text, 'VERSION'), dir: dirRel };
    })
    .filter((b) => b.tier !== '');
}

/**
 * Every stock base this game has: the PRIMARY folder (cfg.stockDirRel) first,
 * then every other `<gameRootRel>/<patch>/neversink/`, newest patch first.
 * Order matters only for the no-version-match fallback in findStock.
 */
export function loadStockBases(root: string, cfg: GameConfig): StockBase[] {
  const bases = loadStockDir(root, cfg.stockDirRel);
  const gameRoot = join(root, cfg.gameRootRel);
  if (!existsSync(gameRoot)) return bases;
  // Only folders that actually hold a neversink/ stock set; stray files and
  // patch folders without stock are skipped by the existsSync.
  const others = readdirSync(gameRoot)
    .filter((patch) => existsSync(join(gameRoot, patch, 'neversink')))
    .sort(byPatchDesc)
    .map((patch) => join(cfg.gameRootRel, patch, 'neversink'))
    .filter((rel) => rel !== cfg.stockDirRel);
  for (const rel of others) bases.push(...loadStockDir(root, rel));
  return bases;
}

const isGame = (v: string): v is Game => v === 'poe1' || v === 'poe2';

export function main(opts: CliOptions): CliResult {
  // --game takes a VALUE, so it cannot go through the generic "--flags are
  // whatever starts with --" filter: its value token would land in positional.
  const args = opts.argv.filter((a) => a !== '');
  let gameArg: string | null = null;
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--game') {
      gameArg = args[i + 1] ?? '';
      i++;
      continue;
    }
    if (a.startsWith('--game=')) {
      gameArg = a.slice('--game='.length);
      continue;
    }
    rest.push(a);
  }
  const all = rest.includes('--all');
  const positional = rest.filter((a) => !a.startsWith('--'));

  if (positional.length !== 1 || rest.includes('--help') || rest.includes('-h')) {
    return { output: USAGE, exitCode: positional.length === 1 ? 0 : 2 };
  }
  if (gameArg !== null && !isGame(gameArg)) {
    return { output: `error: --game must be poe1 or poe2, got: ${gameArg}\n\n${USAGE}`, exitCode: 2 };
  }

  const exportPath = positional[0] as string;
  if (!existsSync(exportPath)) {
    return { output: `error: no such file: ${exportPath}\n\n${USAGE}`, exitCode: 2 };
  }
  const exportText = readFileSync(exportPath, 'utf8');

  // The export names its own game in its header banner. No banner and no
  // --game is a hard stop, not a default: silently assuming a game would
  // three-way-diff the export against the WRONG side of the repo, and every
  // line of the resulting report would be confident nonsense.
  const detected = detectGame(exportText);
  const game: Game | null = gameArg !== null && isGame(gameArg) ? gameArg : detected;
  if (game === null) {
    return {
      output: `error: cannot tell which game this export targets (no header banner). Pass --game poe1|poe2.\n\n${USAGE}`,
      exitCode: 2,
    };
  }
  const cfg = GAME_CONFIGS[game];
  // An explicit override that CONTRADICTS the export's own banner is almost
  // certainly a mistyped flag -- proceed (the user was explicit), but say so.
  const mismatch =
    gameArg !== null && detected !== null && detected !== game
      ? `warning: --game ${game} overrides the export's own header, which says ${detected}. ` +
        'The report below compares across games and is almost certainly not what you want.\n\n'
      : '';

  const currentPath = join(opts.root, cfg.currentRel);
  if (!existsSync(currentPath)) {
    return { output: `error: the current filter is missing: ${currentPath}`, exitCode: 2 };
  }

  const soundDir = join(opts.root, cfg.soundDirRel);
  const soundFiles = existsSync(soundDir)
    ? readdirSync(soundDir).filter((f) => f.toLowerCase().endsWith('.mp3'))
    : [];

  const report = analyze({
    currentText: readFileSync(currentPath, 'utf8'),
    currentLabel: cfg.currentRel,
    exportText,
    exportLabel: basename(exportPath),
    stockBases: loadStockBases(opts.root, cfg),
    soundFiles,
    soundDir: cfg.soundDirRel,
    // Every <game>/<patch>/neversink/ is searched, so the guidance names them all.
    stockDirLabel: join(cfg.gameRootRel, '<patch>', 'neversink'),
  });

  return { output: mismatch + renderReport(report, all), exitCode: exitCodeFor(report) };
}
