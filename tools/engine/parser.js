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
  function parseBody(line, lineNo) {
    const m = /^\s*([A-Za-z]+)\s*(==|>=|<=|=|>|<)?\s*(.*)$/.exec(line);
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
    const blocks = [], unparsed = [];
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
        // blocks. Both look identical (leading '#') — the only reliable signal is
        // content: real disabled directives always start with a recognized
        // keyword. Section banners ("#===...", "# [[0400]] ...", "# !! Waypoint..."
        // ) and free-text notes ("# Sanctum keys") do not, and the real filter has
        // both sitting directly after a disabled block's last real line, before
        // the next header — so only attach the line if it actually parses.
        if (cur && !cur.enabled) {
          const candidate = trimmed.replace(/^#\s?/, '');
          const parsed = parseBody(candidate, lineNo);
          if (parsed) {
            if (parsed.kind === 'condition') cur.conditions.push(parsed.node);
            else                             cur.actions.push(parsed.node);
          }
          // else: not a recognized keyword — it's a comment, not a body line.
          // Silently ignored, same as any other comment (not reported as unparsed).
        }
        continue;                                   // banner/comment/handled above
      }

      if (!cur) continue;                           // body line before any block
      const parsed = parseBody(line, lineNo);
      if (!parsed) { unparsed.push({ line: lineNo, text: line }); continue; }
      if (parsed.kind === 'condition') cur.conditions.push(parsed.node);
      else                             cur.actions.push(parsed.node);
    }
    return { blocks, unparsed };
  };
})(window.FC);
