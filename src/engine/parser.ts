// src/engine/parser.ts  (port of tools/engine/parser.js -- behaviour-preserving)
import type { Block, Condition, Directive, Op, ParseResult, SourceLine, Tag } from './types';

// ONE merged whitelist for both games. The parser is purely syntactic -- game
// meaning lives in the evaluator -- and a second per-game profile would only
// drift. Cross-game leakage is harmless: a keyword the GAME would reject still
// parses here, and the evaluator answers honestly for it.
const CONDITIONS = new Set([
  // Shared + PoE2 (re-verified against all 7 stock NeverSink 1.0.0a tiers for
  // PoE2 1.0: 0 unparsed lines, no keyword 0.10.3 did not already use)
  'AlwaysShow', 'AnyEnchantment', 'AreaLevel', 'BaseType', 'Class',
  'Corrupted', 'DropLevel', 'GemLevel', 'HasExplicitMod', 'HasVaalUniqueMod', 'Height', 'Identified',
  'IsVaalUnique', 'ItemLevel', 'Mirrored', 'Quality', 'Rarity', 'Sockets', 'StackSize',
  'TwiceCorrupted', 'UnidentifiedItemTier', 'WaystoneTier', 'Width',
  'BaseArmour', 'BaseEvasion', 'BaseEnergyShield',
  // PoE1 (census of all 7 stock NeverSink 8.20.0b tiers, plus the stable
  // documented keywords absent from that export). NeverSink keeps adding
  // league-mechanic keywords -- a straggler is not a crash, it degrades to
  // the unrecognized-keyword path below.
  'AlternateQuality', 'ArchnemesisMod', 'BaseDefencePercentile', 'BaseWard', 'BlightedMap',
  'CorruptedMods', 'ElderItem', 'ElderMap', 'EnchantmentPassiveNode', 'EnchantmentPassiveNum',
  'Foulborn', 'FracturedItem', 'GemQualityType', 'HasCruciblePassiveTree', 'HasEaterOfWorldsImplicit',
  'HasEnchantment', 'HasImplicitMod', 'HasInfluence', 'HasSearingExarchImplicit', 'Imbued',
  'LinkedSockets', 'MapTier', 'MemoryStrands', 'Replica', 'Scourged', 'ShapedMap', 'ShaperItem',
  'SocketGroup', 'SynthesisedItem', 'TransfiguredGem', 'UberBlightedMap', 'Vestigial', 'ZanaMemory',
]);

// Recognized keywords whose truth depends on per-instance item data this engine
// has no model of (socket COLORS, enchant/implicit mod names). They parse as
// ordinary conditions -- no "not understood" banner, the block stays diffable,
// a definitely-false sibling still rules the block out -- but each node is
// marked `unevaluatable: true` so that:
//   - evaluate() treats the block as an unknown branch point via the normal
//     matchCondition 'unknown' path, and
//   - compare.ts's assertPinned recognizes the residual uncertainty as HONEST
//     AND SURFACED (causedOnlyByUnevaluatable) instead of throwing its
//     engine-bug backstop. Leaving the flag off is not a lenient choice, it is
//     the BaseArmour crash: "Internal error", no results at all.
//
// HasInfluence and SocketGroup keep the flag even though the evaluator now
// DECIDES their census shapes (HasInfluence via the ctx.influence knob,
// SocketGroup via the sockets-0 implication): the flag is the honest-unknown
// ROUTE for whatever residual shape the evaluator declines (`HasInfluence >= 2`
// and the like), not a promise that every instance is unknown.
const UNDECIDABLE_CONDITIONS = new Set([
  'HasInfluence', 'SocketGroup', 'EnchantmentPassiveNode', 'HasEnchantment', 'ArchnemesisMod',
]);

// PoE1's `Sockets` accepts socket-color/group forms ("3WWW", "AA") alongside
// plain numbers. A letter form depends on the item's actual rolled sockets --
// same epistemic status as SocketGroup, decided per NODE, not per keyword,
// so PoE2's (and PoE1's own) numeric `Sockets >= 3` stays fully evaluatable.
const socketsLetterForm = (keyword: string, values: string[]): boolean =>
  keyword === 'Sockets' && values.some((v) => /[A-Za-z]/.test(v));
const ACTIONS = new Set([
  'SetFontSize', 'SetTextColor', 'SetBorderColor', 'SetBackgroundColor',
  'PlayEffect', 'MinimapIcon', 'CustomAlertSound', 'CustomAlertSoundOptional', 'PlayAlertSound',
  'PlayAlertSoundPositional', 'DisableDropSound', 'EnableDropSound', 'Continue',
]);

const HEADER = /^(#?)(Show|Hide)\b\s*(?:#(.*))?$/;

function parseTag(comment: string | undefined): Tag | null {
  if (!comment) return null;
  const type = /\$type->(\S+)/.exec(comment);
  const tier = /\$tier->(\S+)/.exec(comment);
  const style = /!(\S+)/.exec(comment);
  if (!type && !tier) return null;
  return {
    type: type ? type[1] : null,
    tier: tier ? tier[1] : null,
    style: style ? style[1] : null,
  };
}

// Splits a body line into keyword, operator, and quoted-or-bare values.
// HasExplicitMod uses an UNSPACED operator+value (>=7) -- the regex must allow it.
const BODY_RE = /^\s*([A-Za-z]+)\s*(==|>=|<=|=|>|<)?\s*(.*)$/;

type ParsedBody =
  | { kind: 'condition'; node: Directive }
  | { kind: 'action'; node: Directive }
  | { kind: 'unrecognized'; node: Directive };

// Splits a body line into { kind, node }.
//
//   kind 'condition' | 'action' -- a recognized keyword.
//   kind 'unrecognized'         -- keyword-SHAPED, but not on either whitelist.
//                                  Returned, never swallowed: the caller decides
//                                  what to do with it (see parseFilter).
//   null                        -- not even shaped like a directive (a banner,
//                                  a punctuation-led note): cannot be a directive
//                                  in any filter.
//
// The 'unrecognized' kind is load-bearing. It used to be `null`, and the
// enabled-block path then DROPPED the line from the block entirely -- so a
// `Show` gated on a keyword this parser does not know silently became an
// UNCONDITIONAL `Show`, over-matching every item the block's other conditions
// allowed. That is the tool confidently stating something false, which is the
// one failure mode this project exists to prevent. Unrecognized lines now stay
// ON the block (`block.unrecognized`) and mark it `unevaluatable: true`.
function parseBody(line: string, lineNo: number): ParsedBody | null {
  const m = BODY_RE.exec(line);
  if (!m) return null;
  const keyword = m[1];
  const op = (m[2] || null) as Op;
  const rest = (m[3] || '').trim();
  const values: string[] = [];
  const re = /"([^"]*)"|(\S+)/g; // preserve inner spaces: "Liquid " keeps its trailing space
  let v: RegExpExecArray | null;
  while ((v = re.exec(rest)) !== null) values.push(v[1] !== undefined ? v[1] : v[2]);
  const node: Directive = { keyword, op, values, line: lineNo, raw: line };
  if (CONDITIONS.has(keyword)) {
    if (UNDECIDABLE_CONDITIONS.has(keyword) || socketsLetterForm(keyword, values)) {
      node.unevaluatable = true;
    }
    return { kind: 'condition', node };
  }
  if (ACTIONS.has(keyword)) return { kind: 'action', node };
  return { kind: 'unrecognized', node };
}

// Records an unrecognized body line on its (enabled) block. `unevaluatable`
// is what evaluator.ts keys off: a block carrying a line the parser could not
// understand can neither be confidently matched NOR confidently skipped, so it
// becomes an UNKNOWN branch point (both worlds explored) rather than silently
// losing a restriction. The node is also marked `unevaluatable: true` so the
// evaluator's `uncertainBecause` list, and compare.ts's engine-bug backstop,
// can tell honest "we do not understand this line" uncertainty apart from a
// genuine hole in the comparator's world enumeration.
function recordUnrecognized(block: Block, node: Directive): void {
  node.unevaluatable = true;
  block.unrecognized.push(node);
  block.unevaluatable = true;
}

export function parseFilter(text: string): ParseResult {
  const lines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  const unparsed: SourceLine[] = [];
  const ambiguousDisabled: SourceLine[] = [];
  let cur: Block | null = null;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const line = lines[i];
    if (!line.trim()) continue;

    const h = HEADER.exec(line.trim());
    if (h) {
      cur = {
        kind: h[2] as 'Show' | 'Hide',
        enabled: h[1] !== '#',
        tag: parseTag(h[3]),
        conditions: [],
        actions: [],
        unrecognized: [],
        unevaluatable: false,
        line: lineNo,
        raw: line,
      };
      blocks.push(cur);
      continue;
    }

    const trimmed = line.trim();
    if (trimmed.startsWith('#')) {
      // A '#' line is EITHER a disabled body line (belongs to the disabled block
      // above) OR an ordinary comment/section-banner that happens to sit between
      // blocks. Both look identical after a naive strip (leading '#') -- but they
      // are NOT identical in what follows the '#' in the raw line, and that is
      // what we discriminate on (structure, not whitelist membership):
      //
      //   - Section banners ("#===...", "# [[0400]] ...", "# !! Waypoint...")
      //     and free-text notes never even look like `Keyword value...` once the
      //     '#' is stripped (no leading keyword-shaped word at all) -- they CANNOT
      //     be a directive in any filter, so they're safely ignored as comments.
      //   - A real disabled directive is produced by this file's own tooling by
      //     prefixing the original line with a bare '#' -- no space inserted -- so
      //     it is either tab-indented ("#\tMirrored False") or glued at column 0
      //     ("#CustomAlertSound ..."). A literal '#<space>Word...' is the filter's
      //     own hand-authored comment convention and -- verified against the real
      //     filter, zero exceptions -- never a genuine disabled directive, even
      //     when the leading word happens to collide with a real keyword (e.g.
      //     "# Class notes for the following section" must not be fabricated into
      //     a Class condition).
      //   - Anything left -- keyword-shaped but either not on the CONDITIONS/
      //     ACTIONS whitelist, or shaped like the hand-authored '# word' comment
      //     convention above -- is structurally indistinguishable from a
      //     real-but-unknown directive. Per "never guess, never silently drop", it
      //     is surfaced in `ambiguousDisabled`, not fabricated and not discarded.
      if (cur && !cur.enabled) {
        const candidate = trimmed.replace(/^#\s?/, '');
        const parsed = parseBody(candidate, lineNo);
        const spacedComment = /^#[ ]/.test(trimmed);
        if (parsed && parsed.kind !== 'unrecognized' && !spacedComment) {
          if (parsed.kind === 'condition') cur.conditions.push(parsed.node);
          else cur.actions.push(parsed.node);
        } else if (parsed) {
          // Keyword-SHAPED but either unrecognized, or shaped like the hand-
          // authored '# word' comment convention: structurally indistinguishable
          // from a real-but-unknown disabled directive. Surfaced, never
          // fabricated into a condition and never discarded. (A DISABLED block
          // is inert in the game, so this does not make it unevaluatable -- there
          // is nothing to evaluate.)
          ambiguousDisabled.push({ line: lineNo, text: line });
        }
        // else: doesn't even look like a directive -- an ordinary comment.
      }
      continue; // banner/comment/handled above
    }

    if (!cur) continue; // body line before any block
    const parsed = parseBody(line, lineNo);
    if (!parsed) {
      // Not even directive-shaped, yet it sits inside a block body. We cannot
      // rule out that it restricts the block, so the block is unevaluatable --
      // the honest answer, and the same one an unrecognized keyword gets.
      unparsed.push({ line: lineNo, text: line });
      recordUnrecognized(cur, { keyword: null, op: null, values: [], line: lineNo, raw: line });
      continue;
    }
    if (parsed.kind === 'condition') cur.conditions.push(parsed.node as Condition);
    else if (parsed.kind === 'action') cur.actions.push(parsed.node);
    else {
      // An unrecognized keyword in an ENABLED block. It stays ON the block
      // (so the block over-matches nothing and rulediff's sig() can still see
      // it) AND is reported in `unparsed` for the "N lines not understood"
      // banner. Both, not either.
      unparsed.push({ line: lineNo, text: line });
      recordUnrecognized(cur, parsed.node);
    }
  }
  return { blocks, unparsed, ambiguousDisabled };
}
