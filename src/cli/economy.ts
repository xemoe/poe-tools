// src/cli/economy.ts -- the poe.ninja economy snapshot fetcher.
//
//   npm run economy                    # both games, current challenge league each
//   npm run economy -- --game poe1     # one game
//   npm run economy -- --game poe1 --league "Mirage"
//
// WHY A CLI AND NOT THE BROWSER PAGE: poe.ninja's API sends no CORS headers
// (verified empirically -- no Access-Control-Allow-Origin on any economy
// endpoint), so no browser page, file:// or hosted, can ever fetch it. Node
// has no CORS. The CLI therefore fetches, normalizes, and writes the data as
// committed classic-script files (tools/economy.<game>.js) that the economy
// page loads with a plain <script> tag -- which also keeps the browser pages'
// zero-network invariant intact: the BROWSER still never makes a request.
//
// Endpoint census (https://poe.ninja/docs/api, July 2026): the legacy
// /api/data/* endpoints are GONE (404). The current surface, per game:
//   GET /<game>/api/economy/leagues                             -> league ids
//   GET /<game>/api/economy/stash/current/item/overview?league&type
//   GET /<game>/api/economy/exchange/current/overview?league&type
// No auth; "be reasonable with concurrency"; a User-Agent identifying the
// client is required. There is NO versioning -- shapes can change without
// notice, which is why normalizeStash/normalizeExchange tolerate absent
// fields instead of assuming them, and why isEconomySnapshot() re-validates
// the finished snapshot before anything is written.
//
// Class hints: `classHint` is only ever set where the bucket's game class is
// CERTAIN in the vocabulary the repo's filters actually use (measured census
// of `Class` strings in both real filters -- e.g. "Stackable Currency",
// "Divination Cards", "Delve Stackable Socketable Currency"). Everything else
// is left to filter-derived evidence or an honest null at evaluation time.
// A wrong hint would be a confident wrong answer, the one thing this engine
// never produces on purpose.
import {
  ECONOMY_DATA_MARKER, extractEconomySnapshot, isEconomySnapshot,
  type EconomyLine, type EconomySnapshot,
} from '../engine/economy';
import type { Game } from '../engine/game';

// ---------------------------------------------------------------------------
// Per-game API configuration
// ---------------------------------------------------------------------------

type HintFn = (name: string) => string | undefined;

interface BucketConfig {
  /** poe.ninja `type` query value. */
  ninjaType: string;
  /** Curated game Class, when certain. A function when it depends on the name. */
  hint?: string | HintFn;
}

interface GameApiConfig {
  game: Game;
  /** URL path segment: poe.ninja/<seg>/api/... */
  seg: string;
  stash: BucketConfig[];
  exchange: BucketConfig[];
}

// PoE1 gems: Skill vs Support is encoded in the name itself.
const poe1GemHint: HintFn = (name) => (name.endsWith(' Support') ? 'Support Gems' : 'Skill Gems');

// Beast and IncursionTemple exist on poe.ninja but are NOT ground drops (both
// are itemised via orbs/devices), so a loot filter never sees them -- excluded.
export const GAME_APIS: Record<Game, GameApiConfig> = {
  poe1: {
    game: 'poe1',
    seg: 'poe1',
    stash: [
      { ninjaType: 'UniqueWeapon' },
      { ninjaType: 'UniqueArmour' },
      { ninjaType: 'UniqueAccessory' },
      { ninjaType: 'UniqueFlask' },
      { ninjaType: 'UniqueJewel' },
      { ninjaType: 'ForbiddenJewel', hint: 'Jewels' },
      { ninjaType: 'UniqueRelic', hint: 'Relics' },
      { ninjaType: 'UniqueTincture', hint: 'Tinctures' },
      { ninjaType: 'ShrineBelt', hint: 'Belts' },
      { ninjaType: 'Wombgift', hint: 'Wombgifts' },
      { ninjaType: 'SkillGem', hint: poe1GemHint },
      { ninjaType: 'ImbuedGem', hint: poe1GemHint },
      { ninjaType: 'ClusterJewel', hint: 'Jewels' },
      { ninjaType: 'Map', hint: 'Maps' },
      { ninjaType: 'BlightedMap', hint: 'Maps' },
      { ninjaType: 'BlightRavagedMap', hint: 'Maps' },
      { ninjaType: 'UniqueMap', hint: 'Maps' },
      { ninjaType: 'ValdoMap', hint: 'Misc Map Items' },
      { ninjaType: 'Invitation', hint: 'Misc Map Items' },
      { ninjaType: 'Memory' },
      { ninjaType: 'BaseType' },
      { ninjaType: 'Incubator', hint: 'Incubators' },
      { ninjaType: 'Vial', hint: 'Stackable Currency' },
    ],
    exchange: [
      { ninjaType: 'Currency', hint: 'Stackable Currency' },
      { ninjaType: 'Fragment', hint: 'Map Fragments' },
      { ninjaType: 'DivinationCard', hint: 'Divination Cards' },
      { ninjaType: 'Essence', hint: 'Stackable Currency' },
      { ninjaType: 'Oil', hint: 'Stackable Currency' },
      { ninjaType: 'Scarab' },
      { ninjaType: 'Fossil', hint: 'Stackable Currency' },
      { ninjaType: 'Resonator', hint: 'Delve Stackable Socketable Currency' },
      { ninjaType: 'DeliriumOrb', hint: 'Stackable Currency' },
      { ninjaType: 'Tattoo' },
      { ninjaType: 'Omen' },
      { ninjaType: 'Artifact' },
      { ninjaType: 'Runegraft' },
      { ninjaType: 'AllflameEmber' },
    ],
  },
  poe2: {
    game: 'poe2',
    seg: 'poe2',
    stash: [
      { ninjaType: 'UniqueWeapons' },
      { ninjaType: 'UniqueArmours' },
      { ninjaType: 'UniqueAccessories' },
      { ninjaType: 'UniqueFlasks' },
      { ninjaType: 'UniqueCharms', hint: 'Charms' },
      { ninjaType: 'UniqueJewels', hint: 'Jewels' },
      { ninjaType: 'UniqueSanctumRelics' },
      { ninjaType: 'UniqueTablets', hint: 'Tablet' },
      { ninjaType: 'PrecursorTablets', hint: 'Tablet' },
    ],
    exchange: [
      { ninjaType: 'Currency', hint: 'Stackable Currency' },
      { ninjaType: 'Fragments' },
      { ninjaType: 'Abyss' },
      { ninjaType: 'UncutGems' },
      { ninjaType: 'LineageSupportGems' },
      { ninjaType: 'Essences', hint: 'Stackable Currency' },
      { ninjaType: 'SoulCores' },
      { ninjaType: 'Idols' },
      { ninjaType: 'Runes' },
      { ninjaType: 'Ritual' },
      { ninjaType: 'Expedition' },
      { ninjaType: 'Delirium' },
      { ninjaType: 'Breach' },
      { ninjaType: 'Verisium' },
    ],
  },
};

// ---------------------------------------------------------------------------
// Normalization -- pure functions over the raw API JSON, fully unit-testable.
// Every field access tolerates absence: poe.ninja has NO versioning contract.
// ---------------------------------------------------------------------------

const asRecord = (x: unknown): Record<string, unknown> | null =>
  typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null;

const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length > 0 ? v : undefined;

const resolveHint = (hint: string | HintFn | undefined, name: string): string | undefined =>
  typeof hint === 'function' ? hint(name) : hint;

/** Map tier lives only in detailsId slugs like "vaal-temple-map-t16-atlas". */
export function mapTierFromDetailsId(detailsId: string | undefined): number | undefined {
  if (!detailsId) return undefined;
  const m = /-t(\d+)(?:-|$)/.exec(detailsId);
  if (!m) return undefined;
  const tier = Number(m[1]);
  return tier >= 1 ? tier : undefined;
}

/** Gem quality lives only in variant tags like "1/20", "20/20c", "5c". */
export function gemQualityFromVariant(variant: string | undefined): number | undefined {
  if (!variant) return undefined;
  const m = /^\d+\/(\d+)c?$/.exec(variant);
  return m ? Number(m[1]) : undefined;
}

/** PoE2 mod texts embed lookup markup -- "[EnergyShield|Energy Shield]" or
 * "[Resistances]" -- meant for poe.ninja's own tooltips. Strip to the display
 * text so the committed data reads like the in-game mod line. */
export function cleanModText(text: string): string {
  return text.replace(/\[([^\]|]*\|)?([^\]]*)\]/g, '$2');
}

/** explicitModifiers -> cleaned texts; undefined when absent or empty. */
function modTexts(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: string[] = [];
  for (const m of raw) {
    const text = str(asRecord(m)?.text);
    if (text) out.push(cleanModText(text));
  }
  return out.length > 0 ? out : undefined;
}

// Exchange items[] carry `image` as a path relative to the PoE CDN.
const POECDN = 'https://web.poecdn.com';
const absoluteIcon = (image: string | undefined): string | undefined =>
  image === undefined ? undefined : image.startsWith('/') ? `${POECDN}${image}` : image;

const MAP_BUCKETS = new Set(['Map', 'BlightedMap', 'BlightRavagedMap', 'UniqueMap']);
const GEM_BUCKETS = new Set(['SkillGem', 'ImbuedGem']);

/**
 * Stash item overview -> lines. PoE1 lines price in chaosValue; PoE2 lines in
 * primaryValue (the response's core.primary currency). A line without a name
 * or a price is skipped -- there is nothing to evaluate or to rank.
 */
export function normalizeStash(game: Game, bucket: BucketConfig, json: unknown): EconomyLine[] {
  const root = asRecord(json);
  const rawLines = Array.isArray(root?.lines) ? root.lines : [];
  const out: EconomyLine[] = [];
  for (const raw of rawLines) {
    const r = asRecord(raw);
    if (!r) continue;
    const name = str(r.name);
    const value = game === 'poe1' ? num(r.chaosValue) : num(r.primaryValue);
    if (!name || value === undefined) continue;
    const baseType = str(r.baseType) ?? name;
    const detailsId = str(r.detailsId);
    const variant = str(r.variant);
    const sparkLine = asRecord(r.sparkLine);
    const line: EconomyLine = { name, baseType, ninjaType: bucket.ninjaType, value };
    const hint = resolveHint(bucket.hint, name);
    if (hint) line.classHint = hint;
    if (num(r.listingCount) !== undefined) line.listingCount = num(r.listingCount);
    if (sparkLine && num(sparkLine.totalChange) !== undefined) line.change = num(sparkLine.totalChange);
    if (detailsId) line.detailsId = detailsId;
    if (num(r.links) !== undefined) line.links = num(r.links);
    if (num(r.levelRequired) !== undefined) line.levelRequired = num(r.levelRequired);
    if (typeof r.corrupted === 'boolean') line.corrupted = r.corrupted;
    if (variant) line.variant = variant;
    if (str(r.icon)) line.icon = str(r.icon);
    const mods = modTexts(r.explicitModifiers);
    if (mods) line.explicitMods = mods;
    if (GEM_BUCKETS.has(bucket.ninjaType)) {
      if (num(r.gemLevel) !== undefined) line.gemLevel = num(r.gemLevel);
      const q = gemQualityFromVariant(variant);
      if (q !== undefined) line.gemQuality = q;
    }
    if (MAP_BUCKETS.has(bucket.ninjaType)) {
      const tier = mapTierFromDetailsId(detailsId);
      if (tier !== undefined) line.mapTier = tier;
    }
    out.push(line);
  }
  return out;
}

export interface ExchangeCore {
  primary: string;
  rates: Record<string, number>;
}

/** The exchange (and PoE2 stash) responses carry the pricing core: primary
 * currency id + conversion rates. Absent or malformed -> null, caller decides. */
export function extractCore(json: unknown): ExchangeCore | null {
  const core = asRecord(asRecord(json)?.core);
  const primary = str(core?.primary);
  const rawRates = asRecord(core?.rates);
  if (!primary || !rawRates) return null;
  const rates: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawRates)) {
    const n = num(v);
    if (n !== undefined) rates[k] = n;
  }
  return { primary, rates };
}

/**
 * Exchange overview -> lines. Prices live in `lines[]` (keyed by id), display
 * names in the parallel `items[]` array; a line whose id has no items[] entry
 * is skipped -- a nameless price cannot be evaluated against a filter.
 */
export function normalizeExchange(_game: Game, bucket: BucketConfig, json: unknown): EconomyLine[] {
  const root = asRecord(json);
  const rawLines = Array.isArray(root?.lines) ? root.lines : [];
  const rawItems = Array.isArray(root?.items) ? root.items : [];
  const itemById = new Map<string, { name: string; icon?: string }>();
  for (const raw of rawItems) {
    const r = asRecord(raw);
    const id = str(r?.id);
    const name = str(r?.name);
    if (id && name) itemById.set(id, { name, icon: absoluteIcon(str(r?.image)) });
  }
  const out: EconomyLine[] = [];
  for (const raw of rawLines) {
    const r = asRecord(raw);
    if (!r) continue;
    const id = str(r.id);
    const value = num(r.primaryValue);
    const item = id ? itemById.get(id) : undefined;
    if (!id || !item || value === undefined) continue;
    // exchange: these lines ARE the in-game Currency Exchange market -- the
    // display layer uses the flag to say "swap at the NPC" instead of linking
    // the trade site.
    const line: EconomyLine = { name: item.name, baseType: item.name, ninjaType: bucket.ninjaType, value, exchange: true };
    const hint = resolveHint(bucket.hint, item.name);
    if (hint) line.classHint = hint;
    const sparkline = asRecord(r.sparkline);
    if (sparkline && num(sparkline.totalChange) !== undefined) line.change = num(sparkline.totalChange);
    line.detailsId = id;
    if (item.icon) line.icon = item.icon;
    out.push(line);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Dedupe -- poe.ninja lists one line PER MARKET VARIANT (each influence, each
// imbue combination), but a loot filter can only act on the facts the engine
// models. Lines whose filter-relevant facts are IDENTICAL are indistinguishable
// at evaluation time, so evaluating them separately is pure waste (ImbuedGem
// alone is ~16k lines that collapse to ~500). We keep the MOST VALUABLE
// representative -- the conservative answer to "is my filter hiding something
// valuable?" -- and record how many lines were collapsed so the UI can say
// "xN variants" instead of silently narrowing the market.
// `variant` is deliberately NOT in the key: it encodes exactly the distinctions
// (influence, imbues) the filter cannot test.
// ---------------------------------------------------------------------------

const filterIdentity = (l: EconomyLine): string =>
  JSON.stringify([
    l.name, l.baseType, l.ninjaType, l.gemLevel, l.gemQuality,
    l.corrupted, l.links, l.mapTier, l.levelRequired,
  ]);

export function dedupeLines(lines: EconomyLine[]): EconomyLine[] {
  const byKey = new Map<string, { best: EconomyLine; collapsed: number; listings: number }>();
  for (const line of lines) {
    const key = filterIdentity(line);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { best: line, collapsed: 1, listings: line.listingCount ?? 0 });
    } else {
      byKey.set(key, {
        best: line.value > prev.best.value ? line : prev.best,
        collapsed: prev.collapsed + 1,
        listings: prev.listings + (line.listingCount ?? 0),
      });
    }
  }
  return [...byKey.values()].map(({ best, collapsed, listings }) => {
    if (collapsed === 1) return best;
    const merged: EconomyLine = { ...best, variants: collapsed };
    if (listings > 0) merged.listingCount = listings;
    return merged;
  });
}

// ---------------------------------------------------------------------------
// Data-file emission + re-extraction (the round-trip the tests pin)
// ---------------------------------------------------------------------------

// The league name comes from poe.ninja (unversioned, per the module header
// treated as untrusted) or straight from `--league`. The JSON PAYLOAD is safe
// -- JSON.stringify escapes it -- but the human-readable BANNER interpolates it
// into a `/* ... */` comment, where a `*/` (or a newline) would break out of the
// comment and corrupt, or in the worst case inject executable code into, the
// committed classic-script file. So anything placed in the banner is stripped to
// a comment-safe subset first. Belt and suspenders: fetchedAt is always an ISO
// string and game is a checked union, but both go through the same gate.
const bannerSafe = (s: string): string =>
  s.replace(/\*\//g, '* /').replace(/\s+/g, ' ').replace(/[^ -~]/g, '').trim().slice(0, 120);

/** Renders the committed classic-script data file for one game. */
export function renderDataFile(snapshot: EconomySnapshot): string {
  const json = JSON.stringify(snapshot);
  return [
    `/* GENERATED by \`npm run economy\`. DO NOT EDIT.`,
    ` * poe.ninja economy snapshot: game=${bannerSafe(snapshot.game)} league=${bannerSafe(snapshot.league)}`,
    ` * fetched=${bannerSafe(snapshot.fetchedAt)} lines=${snapshot.lines.length}`,
    ` * Loaded by tools/economy-review.html as a classic script (file:// safe). */`,
    `(function () {`,
    `  var scope = typeof globalThis !== 'undefined' ? globalThis : window;`,
    `  scope.FC_ECONOMY = scope.FC_ECONOMY || {};`,
    `  scope.FC_ECONOMY[${JSON.stringify(snapshot.game)}] = ${ECONOMY_DATA_MARKER}${json};`,
    `})();`,
    ``,
  ].join('\n');
}

/** Reads the snapshot back out of a rendered data file (tests + tooling).
 * The extraction itself lives in the engine (extractEconomySnapshot) because
 * the economy page reuses it for uploaded snapshot files -- but THIS wrapper
 * only accepts real data files: bare JSON has no business in the repo's
 * generated tools/economy.<game>.js round-trip. */
export function extractSnapshot(dataFileText: string): EconomySnapshot | null {
  if (!dataFileText.includes(ECONOMY_DATA_MARKER)) return null;
  return extractEconomySnapshot(dataFileText);
}

// ---------------------------------------------------------------------------
// Fetch orchestration
// ---------------------------------------------------------------------------

// poe.ninja asks that clients identify themselves via User-Agent.
const USER_AGENT = 'poe2-filters-xemoe/1.0 (local loot-filter economy tool)';
const REQUEST_TIMEOUT_MS = 30_000;
const INTER_REQUEST_DELAY_MS = 250;
const RETRIES = 2;
const RETRY_DELAY_MS = 1_000;

export type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function fetchJson(fetchImpl: FetchLike, url: string): Promise<unknown> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetchImpl(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: ac.signal,
      });
      if (res.ok) return await res.json();
      lastError = new Error(`HTTP ${res.status} for ${url}`);
      // A 4xx is permanent (bad type/league/endpoint) -- retrying cannot help.
      if (res.status >= 400 && res.status < 500) break;
    } catch (error: unknown) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
    if (attempt < RETRIES) await sleep(RETRY_DELAY_MS * (attempt + 1));
  }
  throw lastError instanceof Error ? lastError : new Error(`fetch failed for ${url}`);
}

export interface LeagueInfo {
  id: string;
  name: string;
}

export function parseLeagues(json: unknown): LeagueInfo[] {
  if (!Array.isArray(json)) return [];
  const out: LeagueInfo[] = [];
  for (const raw of json) {
    const r = asRecord(raw);
    const id = str(r?.id);
    if (id) out.push({ id, name: str(r?.name) ?? id });
  }
  return out;
}

interface FetchGameResult {
  snapshot: EconomySnapshot;
  failures: string[];
  report: string[];
}

async function fetchGameSnapshot(
  cfg: GameApiConfig,
  fetchImpl: FetchLike,
  leagueOverride: string | undefined,
  now: () => Date,
  interRequestDelayMs: number,
): Promise<FetchGameResult> {
  const base = `https://poe.ninja/${cfg.seg}/api/economy`;
  const report: string[] = [];
  const failures: string[] = [];

  let league = leagueOverride;
  if (!league) {
    const leagues = parseLeagues(await fetchJson(fetchImpl, `${base}/leagues`));
    if (leagues.length === 0) throw new Error(`${cfg.game}: league list is empty`);
    // First entry is the current challenge league (documented API behaviour).
    league = leagues[0].id;
  }
  report.push(`${cfg.game}: league "${league}"`);

  const lines: EconomyLine[] = [];
  let primary = cfg.game === 'poe1' ? 'chaos' : 'divine'; // fallback if no core seen
  let rates: Record<string, number> = {};
  let coreSeen = false;

  const leagueParam = encodeURIComponent(league);
  for (const bucket of cfg.exchange) {
    const url = `${base}/exchange/current/overview?league=${leagueParam}&type=${encodeURIComponent(bucket.ninjaType)}`;
    try {
      const json = await fetchJson(fetchImpl, url);
      const core = extractCore(json);
      if (core && !coreSeen) {
        primary = core.primary;
        rates = core.rates;
        coreSeen = true;
      }
      const got = normalizeExchange(cfg.game, bucket, json);
      lines.push(...got);
      report.push(`  exchange/${bucket.ninjaType}: ${got.length} lines`);
    } catch (error: unknown) {
      failures.push(`exchange/${bucket.ninjaType}: ${error instanceof Error ? error.message : String(error)}`);
    }
    await sleep(interRequestDelayMs);
  }
  for (const bucket of cfg.stash) {
    const url = `${base}/stash/current/item/overview?league=${leagueParam}&type=${encodeURIComponent(bucket.ninjaType)}`;
    try {
      const json = await fetchJson(fetchImpl, url);
      const core = extractCore(json);
      if (core && !coreSeen) {
        primary = core.primary;
        rates = core.rates;
        coreSeen = true;
      }
      const got = normalizeStash(cfg.game, bucket, json);
      lines.push(...got);
      report.push(`  stash/${bucket.ninjaType}: ${got.length} lines`);
    } catch (error: unknown) {
      failures.push(`stash/${bucket.ninjaType}: ${error instanceof Error ? error.message : String(error)}`);
    }
    await sleep(interRequestDelayMs);
  }

  const deduped = dedupeLines(lines);
  if (deduped.length < lines.length) {
    report.push(`  deduped ${lines.length} -> ${deduped.length} lines (filter-identical market variants collapsed)`);
  }
  // Stable ordering: most valuable first, then name -- keeps regenerated files
  // diffable and puts the interesting rows first even before the UI sorts.
  deduped.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));

  const snapshot: EconomySnapshot = {
    game: cfg.game,
    league,
    fetchedAt: now().toISOString(),
    primary,
    rates,
    lines: deduped,
  };
  if (!isEconomySnapshot(snapshot)) {
    // Should be unreachable -- normalization only emits valid lines -- but a
    // malformed data file must never be written silently.
    throw new Error(`${cfg.game}: normalized snapshot failed validation; refusing to write`);
  }
  return { snapshot, failures, report };
}

// ---------------------------------------------------------------------------
// main -- argv in, {files, output, exitCode} out. The scripts/ wrapper owns
// process and the filesystem write; keeping IO results in the return value is
// what lets tests drive the whole CLI with a stubbed fetch.
// ---------------------------------------------------------------------------

export interface EconomyCliDeps {
  argv: string[];
  fetchImpl: FetchLike;
  now?: () => Date;
  /** Pacing between requests; tests inject 0 so a stubbed run is instant. */
  interRequestDelayMs?: number;
}

export interface EconomyCliResult {
  /** Relative file name -> file text, for the wrapper to write under tools/. */
  files: Record<string, string>;
  output: string;
  exitCode: number;
}

export function parseArgs(argv: string[]): { games: Game[]; league?: string; error?: string } {
  let games: Game[] = ['poe1', 'poe2'];
  let league: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--game') {
      const v = argv[++i];
      if (v !== 'poe1' && v !== 'poe2') return { games, error: `--game must be poe1 or poe2, got "${v ?? ''}"` };
      games = [v];
    } else if (a === '--league') {
      const v = argv[++i];
      if (!v) return { games, error: '--league needs a value' };
      league = v;
    } else {
      return { games, error: `unknown argument "${a}"` };
    }
  }
  if (league && games.length !== 1) {
    return { games, error: '--league only makes sense with --game (league names are per-game)' };
  }
  return { games, league };
}

export async function main(deps: EconomyCliDeps): Promise<EconomyCliResult> {
  const { games, league, error } = parseArgs(deps.argv);
  if (error) {
    return {
      files: {},
      output: `error: ${error}\nusage: npm run economy [-- --game poe1|poe2 [--league "<name>"]]`,
      exitCode: 2,
    };
  }
  const now = deps.now ?? (() => new Date());
  const files: Record<string, string> = {};
  const out: string[] = [];
  let exitCode = 0;

  for (const game of games) {
    try {
      const { snapshot, failures, report } = await fetchGameSnapshot(
        GAME_APIS[game], deps.fetchImpl, league, now, deps.interRequestDelayMs ?? INTER_REQUEST_DELAY_MS,
      );
      out.push(...report);
      if (failures.length > 0) {
        out.push(`  WARNING ${failures.length} bucket(s) failed (snapshot written without them):`);
        for (const f of failures) out.push(`    - ${f}`);
      }
      if (snapshot.lines.length === 0) {
        // Zero lines can mean every bucket threw OR every bucket returned an
        // empty list (e.g. a brand-new league poe.ninja has no data for yet).
        // Name the actual cause instead of always blaming failures.
        const cause = failures.length > 0 ? 'every bucket failed' : 'all buckets returned zero priced lines';
        out.push(`  ERROR ${game}: ${cause}; NOT writing an empty data file`);
        exitCode = 1;
        continue;
      }
      const fileName = `economy.${game}.js`;
      files[fileName] = renderDataFile(snapshot);
      out.push(`  -> tools/${fileName} (${snapshot.lines.length} lines, ${(files[fileName].length / 1024 / 1024).toFixed(1)} MB)`);
    } catch (err: unknown) {
      out.push(`ERROR ${game}: ${err instanceof Error ? err.message : String(err)}`);
      exitCode = 1;
    }
  }
  return { files, output: out.join('\n'), exitCode };
}
