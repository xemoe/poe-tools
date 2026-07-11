// tools/engine/rulediff.js
//
// FC.ruleDiff(blocksA, blocksB) -> { available, reason?, added, removed, changed }
//
// Aligns two NeverSink-family filters on their $type-> / $tier-> tags and
// reports which tagged rules were added, removed, or changed between them.
//
// CRITICAL SEMANTICS (see task brief / progress.md): disabled blocks are IN
// SCOPE. A block being disabled in one filter and enabled in the other is
// arguably the single most valuable difference this component can report --
// this is exactly how FilterBlade's strictness presets work (they disable
// blocks, they don't delete them). So `enabled` is part of the comparison
// SIGNATURE below, and nothing here filters blocks on `b.enabled` before
// aligning them. Do not "fix" that -- it is intentional.
window.FC = window.FC || {};
(function (FC) {
  // Only a block that actually carries a $type-> tag can be aligned by key
  // ("Align on the key `${tag.type}|${tag.tier}`" requires tag.type to be
  // real). parseTag (parser.js) can return a tag object with `type: null`
  // when the block's comment matched $tier-> but not $type-> at all -- such
  // a block is NOT "$type->-tagged" even though `b.tag` itself is truthy, so
  // checking `b.tag` alone (as the brief's own illustrative stub does) is not
  // quite right; this checks the field the spec actually asks for.
  const hasTypeTag = b => !!(b.tag && b.tag.type != null);
  const keyOf = b => `${b.tag.type}|${b.tag.tier}`;
  const countTypeTagged = bs => bs.filter(hasTypeTag).length;

  // The comparison signature: same tag, different kind/enabled/style/
  // conditions/actions => CHANGED. `enabled` is included ON PURPOSE (see
  // module comment) -- this is what makes a strictness-only difference
  // (block disabled in one filter, enabled in the other) show up as a real,
  // reported change instead of being silently treated as "the same rule".
  //
  // `style` (the `!stylename` token parser.js's parseTag captures onto
  // `b.tag.style`) is ALSO included ON PURPOSE, for the same reason as
  // `enabled`: FilterBlade uses `!style` to mark which visual-style bucket a
  // rule belongs to (this is part of the tag's own identity, alongside
  // $type->/$tier->, per docs/filter-dsl.md's block anatomy) -- a style
  // relabel with every condition/action byte-identical is still a real,
  // user-visible difference between two filter revisions (verified against
  // the real filter, L127: `!gold_pilehuge` -> `!gold_pilesmall` with nothing
  // else touched). Guarded with `b.tag &&` even though every call site here
  // only ever passes a $type->-tagged block (hasTypeTag already filtered
  // groupByKey's input) -- defensive, not required by any known real path.
  //
  // Condition and action tuples are kept SYMMETRIC on purpose: both capture
  // [keyword, op, values]. Actions used to omit `op` ([keyword, values] only)
  // -- inert today (no action in the real filter carries a non-null op), but
  // an inconsistency that could silently hide a future difference if an
  // action ever does.
  //
  // UNRECOGNIZED LINES ARE PART OF THE SIGNATURE (parser.js: body lines this
  // engine cannot read, kept ON the block instead of dropped). Omitting them
  // made this diff go SILENT on a real change: two filters differing ONLY in
  // `HasImplicitMod >= 6` vs `>= 1` -- a keyword the parser does not know --
  // reported zero changed rules, while the item-level comparison, whose blocks
  // had had the line deleted out from under them, reported no difference either.
  // Both channels silent on a real difference is the worst outcome this tool
  // can produce. They are hashed by RAW TEXT (trimmed): we do not understand
  // their structure, so we must not pretend to normalise it.
  const sig = b => JSON.stringify({
    kind: b.kind,
    enabled: b.enabled,
    style: b.tag ? b.tag.style : null,
    conditions: b.conditions.map(c => [c.keyword, c.op, c.values]),
    actions: b.actions.map(a => [a.keyword, a.op, a.values]),
    unrecognized: (b.unrecognized || []).map(n => String(n.raw).trim()),
  });

  // Groups every $type->-tagged block by its "type|tier" key, preserving
  // encounter order, and keeping EVERY block that shares a key -- never just
  // the last one. A naive `Map.set(key, block)` (as in the brief's own
  // illustrative stub) silently drops all-but-the-last block sharing a key.
  //
  // MEASURED against the real filter (see tests.js's dedicated golden): all 511
  // $type->-tagged blocks have DISTINCT type|tier keys today -- zero duplicates.
  // The grouping is kept anyway, deliberately: nothing in the filter FORMAT
  // guarantees uniqueness, it is a convention of one generator, and the failure
  // mode if it ever breaks (silently losing real rules from the diff) is exactly
  // the kind this tool exists to prevent. Defensive, not load-bearing.
  function groupByKey(blocks) {
    const groups = new Map();   // key -> Block[]
    for (const b of blocks) {
      if (!hasTypeTag(b)) continue;
      const k = keyOf(b);
      let g = groups.get(k);
      if (!g) { g = []; groups.set(k, g); }
      g.push(b);
    }
    return groups;
  }

  FC.ruleDiff = function (blocksA, blocksB) {
    if (countTypeTagged(blocksA) === 0 || countTypeTagged(blocksB) === 0) {
      return {
        available: false,
        reason: 'Rule-level diff needs NeverSink $type-> tags in both filters so their rules can '
              + 'be aligned by tag (type|tier); at least one of the two filters loaded here has no '
              + '$type->-tagged blocks at all, so its rules have nothing to align on. The item-level '
              + 'comparison above this still works regardless -- it does not depend on tags.',
        added: [], removed: [], changed: [],
      };
    }

    const groupsA = groupByKey(blocksA);
    const groupsB = groupByKey(blocksB);

    const allKeys = new Set([...groupsA.keys(), ...groupsB.keys()]);
    const added = [], removed = [], changed = [];

    // Surfaced diagnostic, not part of the brief's literal interface but
    // explicitly requested ("Report what you found"): every key shared by
    // more than one block on either side, with counts on both sides.
    const duplicateKeys = [];

    for (const k of allKeys) {
      const gA = groupsA.get(k) || [];
      const gB = groupsB.get(k) || [];
      if (gA.length > 1 || gB.length > 1) {
        duplicateKeys.push({ key: k, mineCount: gA.length, theirsCount: gB.length });
      }

      // DUPLICATE-KEY HANDLING: compare POSITIONALLY within the key group
      // (encounter order) rather than collapsing to a single winner. Any
      // position present on only one side is reported as added/removed
      // (never silently discarded) instead of being masked by a same-key
      // counterpart that isn't really the same rule.
      const n = Math.max(gA.length, gB.length);
      for (let i = 0; i < n; i++) {
        const a = gA[i], b = gB[i];
        if (a === undefined) { added.push({ key: k, block: b }); continue; }
        if (b === undefined) { removed.push({ key: k, block: a }); continue; }
        if (sig(a) !== sig(b)) changed.push({ key: k, mine: a, theirs: b });
      }
    }

    return { available: true, added, removed, changed, duplicateKeys };
  };
})(window.FC);
