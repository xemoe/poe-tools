// tools/engine/parser.js
window.FC = window.FC || {};
(function (FC) {
  const CONDITIONS = new Set(['AlwaysShow','AnyEnchantment','AreaLevel','BaseType','Class',
    'Corrupted','DropLevel','GemLevel','HasExplicitMod','HasVaalUniqueMod','Height','Identified',
    'IsVaalUnique','ItemLevel','Mirrored','Quality','Rarity','Sockets','StackSize',
    'TwiceCorrupted','UnidentifiedItemTier','WaystoneTier','Width',
    'BaseArmour','BaseEvasion','BaseEnergyShield']);
  const ACTIONS = new Set(['SetFontSize','SetTextColor','SetBorderColor','SetBackgroundColor',
    'PlayEffect','MinimapIcon','CustomAlertSound','CustomAlertSoundOptional','PlayAlertSound',
    'PlayAlertSoundPositional','DisableDropSound','EnableDropSound','Continue']);
  FC.CONDITIONS = CONDITIONS;
  FC.ACTIONS = ACTIONS;

  const HEADER = /^(#?)(Show|Hide)\b\s*(?:#(.*))?$/;

  function parseTag(comment) {
    if (!comment) return null;
    const type  = /\$type->(\S+)/.exec(comment);
    const tier  = /\$tier->(\S+)/.exec(comment);
    const style = /!(\S+)/.exec(comment);
    if (!type && !tier) return null;
    return { type: type ? type[1] : null, tier: tier ? tier[1] : null,
             style: style ? style[1] : null };
  }

  // Splits a body line into keyword, operator, and quoted-or-bare values.
  // HasExplicitMod uses an UNSPACED operator+value (>=7) — the regex must allow it.
  const BODY_RE = /^\s*([A-Za-z]+)\s*(==|>=|<=|=|>|<)?\s*(.*)$/;

  // True iff `line` is even SHAPED like a directive (leading keyword-like word),
  // regardless of whether that word is on the CONDITIONS/ACTIONS whitelist. Used
  // to tell "cannot possibly be a directive" (banners, punctuation-led notes)
  // apart from "keyword-shaped but not a recognized keyword" — the two need
  // different handling inside disabled blocks (see parseFilter below).
  function looksLikeDirective(line) {
    return BODY_RE.test(line);
  }

  function parseBody(line, lineNo) {
    const m = BODY_RE.exec(line);
    if (!m) return null;
    const keyword = m[1];
    const op = m[2] || null;
    const rest = (m[3] || '').trim();
    const values = [];
    const re = /"([^"]*)"|(\S+)/g;   // preserve inner spaces: "Liquid " keeps its trailing space
    let v;
    while ((v = re.exec(rest)) !== null) values.push(v[1] !== undefined ? v[1] : v[2]);
    const node = { keyword, op, values, line: lineNo, raw: line };
    if (CONDITIONS.has(keyword)) return { kind: 'condition', node };
    if (ACTIONS.has(keyword))    return { kind: 'action',    node };
    return null;
  }

  FC.parseFilter = function (text) {
    const lines = text.split(/\r?\n/);
    const blocks = [], unparsed = [], ambiguousDisabled = [];
    let cur = null;

    for (let i = 0; i < lines.length; i++) {
      const lineNo = i + 1;
      let line = lines[i];
      if (!line.trim()) continue;

      const h = HEADER.exec(line.trim());
      if (h) {
        cur = { kind: h[2], enabled: h[1] !== '#', tag: parseTag(h[3]),
                conditions: [], actions: [], line: lineNo, raw: line };
        blocks.push(cur);
        continue;
      }

      const trimmed = line.trim();
      if (trimmed.startsWith('#')) {
        // A '#' line is EITHER a disabled body line (belongs to the disabled block
        // above) OR an ordinary comment/section-banner that happens to sit between
        // blocks. Both look identical after a naive strip (leading '#') — but they
        // are NOT identical in what follows the '#' in the raw line, and that is
        // what we discriminate on (structure, not whitelist membership):
        //
        //   - Section banners ("#===...", "# [[0400]] ...", "# !! Waypoint...")
        //     and free-text notes never even look like `Keyword value...` once the
        //     '#' is stripped (no leading keyword-shaped word at all) — they CANNOT
        //     be a directive in any filter, so they're safely ignored as comments.
        //   - A real disabled directive is produced by this file's own tooling by
        //     prefixing the original line with a bare '#' — no space inserted — so
        //     it is either tab-indented ("#\tMirrored False") or glued at column 0
        //     ("#CustomAlertSound ..."). A literal '#<space>Word...' is this file's
        //     own hand-authored comment convention (see the header block at the top
        //     of the file) and — verified against the real filter, zero exceptions
        //     — never a genuine disabled directive, even when the leading word
        //     happens to collide with a real keyword (e.g. "# Class notes for the
        //     following section" must not be fabricated into a Class condition).
        //   - Anything left — keyword-shaped but either not on the CONDITIONS/
        //     ACTIONS whitelist, or whitelisted but shaped like the hand-authored
        //     '# word' comment convention above — is structurally indistinguishable
        //     from a real-but-unknown directive. Per "never guess, never silently
        //     drop", it is surfaced in `ambiguousDisabled`, not fabricated and not
        //     discarded.
        if (cur && !cur.enabled) {
          const candidate = trimmed.replace(/^#\s?/, '');
          const parsed = parseBody(candidate, lineNo);
          const spacedComment = /^#[ ]/.test(trimmed);
          if (parsed && !spacedComment) {
            if (parsed.kind === 'condition') cur.conditions.push(parsed.node);
            else                             cur.actions.push(parsed.node);
          } else if (looksLikeDirective(candidate)) {
            ambiguousDisabled.push({ line: lineNo, text: line, blockLine: cur.line });
          }
          // else: doesn't even look like a directive — an ordinary comment.
        }
        continue;                                   // banner/comment/handled above
      }

      if (!cur) continue;                           // body line before any block
      const parsed = parseBody(line, lineNo);
      if (!parsed) { unparsed.push({ line: lineNo, text: line }); continue; }
      if (parsed.kind === 'condition') cur.conditions.push(parsed.node);
      else                             cur.actions.push(parsed.node);
    }
    return { blocks, unparsed, ambiguousDisabled };
  };
})(window.FC);
