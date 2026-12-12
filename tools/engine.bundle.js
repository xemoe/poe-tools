// tools/engine.bundle.js -- GENERATED. DO NOT EDIT.
//
// Built from src/engine/*.ts by `npm run build` (esbuild). Committed on purpose:
// it is the only way tools/filter-compare.html stays double-clickable with nothing
// installed -- TypeScript compiles to ES modules, and type="module" DIES on file://.
// `npm run verify:bundle` fails if this file has drifted from the source.
"use strict";
(() => {
  // src/engine/evaluator.ts
  var UNDECIDABLE = /* @__PURE__ */ new Set(["HasExplicitMod"]);
  var DEFAULT_FONT_SIZE = 32;
  var normColor = (v) => [
    Number(v[0]),
    Number(v[1]),
    Number(v[2]),
    v.length > 3 ? Number(v[3]) : 255
  ];
  var hasExplicitModKey = (c) => c.op + "|" + c.values.join(",");
  var baseTypeKey = (c) => String(c.op) + "|" + c.values.join(",");
  var DEFAULT_CONTEXT = {
    areaLevel: 80,
    itemLevel: 80,
    rarity: "Rare",
    quality: 0,
    sockets: 0,
    stackSize: 1,
    corrupted: false,
    twiceCorrupted: false,
    mirrored: false,
    identified: true,
    enchanted: false,
    waystoneTier: 0,
    alwaysShow: false,
    unidentifiedItemTier: 0,
    gemLevel: 0,
    dropLevel: 0,
    width: 1,
    height: 1,
    isVaalUnique: false,
    hasVaalUniqueMod: false,
    baseArmour: 0,
    baseEvasion: 0,
    baseEnergyShield: 0,
    explicitMods: "None",
    // --- PoE1 (same "plain endgame drop" preset: not a map, no special states) ---
    mapTier: 0,
    linkedSockets: 0,
    corruptedMods: 0,
    enchantmentPassiveNum: 0,
    memoryStrands: 0,
    hasSearingExarchImplicit: 0,
    hasEaterOfWorldsImplicit: 0,
    baseDefencePercentile: 0,
    baseWard: 0,
    influence: "None",
    fracturedItem: false,
    synthesisedItem: false,
    replica: false,
    foulborn: false,
    vestigial: false,
    zanaMemory: false,
    hasImplicitMod: false,
    hasCruciblePassiveTree: false,
    transfiguredGem: false,
    imbued: false,
    scourged: false,
    alternateQuality: false,
    shaperItem: false,
    elderItem: false,
    blightedMap: false,
    uberBlightedMap: false,
    elderMap: false,
    shapedMap: false,
    gemQualityType: "Superior"
  };
  var cmp = (a, op, b) => {
    switch (op) {
      case ">=":
        return a >= b;
      case "<=":
        return a <= b;
      case ">":
        return a > b;
      case "<":
        return a < b;
      case "==":
      case "=":
      case null:
        return a === b;
      default:
        return false;
    }
  };
  var isMonotonePositiveOp = (op) => op === null || op === "=" || op === "==" || op === ">" || op === ">=";
  var boolMatch = (actual, c) => {
    if (c.values.length === 0) return "unknown";
    if (c.op && c.op !== "=" && c.op !== "==") return "unknown";
    const v = String(c.values[0]);
    if (v !== "True" && v !== "False") return "unknown";
    return actual === (v === "True");
  };
  function matchCondition(c, item, ctx) {
    const hemFacts = item.hasExplicitModFacts;
    if (c.keyword === "HasExplicitMod" && hemFacts) {
      const key = hasExplicitModKey(c);
      if (Object.prototype.hasOwnProperty.call(hemFacts, key)) {
        return !!hemFacts[key];
      }
    }
    if (c.keyword === "HasExplicitMod" && ctx.explicitMods === "None") return false;
    if (c.keyword !== null && UNDECIDABLE.has(c.keyword)) return "unknown";
    switch (c.keyword) {
      case "BaseType": {
        if (item.isPattern) {
          const P = item.name;
          if (c.op === "==") {
            if (!c.values.some((v) => v.includes(P))) return false;
          } else if (c.values.some((v) => P.includes(v))) {
            return true;
          }
          const btFacts = item.baseTypeFacts;
          if (btFacts) {
            const key = baseTypeKey(c);
            if (Object.prototype.hasOwnProperty.call(btFacts, key)) {
              return !!btFacts[key];
            }
          }
          return "unknown";
        }
        return c.op === "==" ? c.values.includes(item.name) : c.values.some((v) => item.name.includes(v));
      }
      case "Class": {
        const cands = item.classCandidates;
        if (!cands || cands.length === 0) return "unknown";
        const hit = (cand) => c.op === "==" ? c.values.includes(cand) : c.values.some((v) => cand.includes(v));
        const matches = cands.filter(hit).length;
        if (matches === cands.length) return true;
        if (matches === 0) return false;
        return "unknown";
      }
      case "Rarity": {
        const ORDER = ["Normal", "Magic", "Rare", "Unique"];
        if (!c.op || c.op === "=") return c.values.includes(ctx.rarity);
        if (c.op === "==") return c.values.includes(ctx.rarity);
        if (c.values.length !== 1) return "unknown";
        const mine = ORDER.indexOf(ctx.rarity);
        const theirs = ORDER.indexOf(c.values[0]);
        if (mine === -1 || theirs === -1) return "unknown";
        return cmp(mine, c.op, theirs);
      }
      case "Corrupted":
        return boolMatch(ctx.corrupted, c);
      case "TwiceCorrupted": {
        const actual = ctx.corrupted ? !!ctx.twiceCorrupted : false;
        return boolMatch(actual, c);
      }
      case "Mirrored":
        return boolMatch(ctx.mirrored, c);
      case "Identified":
        return boolMatch(ctx.identified, c);
      case "AnyEnchantment":
        return boolMatch(ctx.enchanted, c);
      case "AlwaysShow":
        return boolMatch(ctx.alwaysShow, c);
      case "IsVaalUnique":
        return boolMatch(ctx.isVaalUnique, c);
      case "HasVaalUniqueMod":
        return boolMatch(ctx.hasVaalUniqueMod, c);
      case "UnidentifiedItemTier":
        return cmp(ctx.unidentifiedItemTier, c.op, Number(c.values[0]));
      case "GemLevel":
        return cmp(ctx.gemLevel, c.op, Number(c.values[0]));
      case "DropLevel":
        return cmp(ctx.dropLevel, c.op, Number(c.values[0]));
      case "Width":
        return cmp(ctx.width, c.op, Number(c.values[0]));
      case "Height":
        return cmp(ctx.height, c.op, Number(c.values[0]));
      case "BaseArmour":
        return cmp(ctx.baseArmour, c.op, Number(c.values[0]));
      case "BaseEvasion":
        return cmp(ctx.baseEvasion, c.op, Number(c.values[0]));
      case "BaseEnergyShield":
        return cmp(ctx.baseEnergyShield, c.op, Number(c.values[0]));
      case "AreaLevel":
        return cmp(ctx.areaLevel, c.op, Number(c.values[0]));
      case "ItemLevel":
        return cmp(ctx.itemLevel, c.op, Number(c.values[0]));
      case "Quality":
        return cmp(ctx.quality, c.op, Number(c.values[0]));
      case "Sockets": {
        if (c.values.some((v) => /[A-Za-z]/.test(v))) {
          if (ctx.sockets === 0 && isMonotonePositiveOp(c.op)) return false;
          return "unknown";
        }
        return cmp(ctx.sockets, c.op, Number(c.values[0]));
      }
      case "StackSize":
        return cmp(ctx.stackSize, c.op, Number(c.values[0]));
      case "WaystoneTier":
        if (c.values.length === 0) return "unknown";
        return cmp(ctx.waystoneTier, c.op, Number(c.values[0]));
      // ------------------------------------------------------------------ PoE1
      case "MapTier":
        if (c.values.length === 0) return "unknown";
        return cmp(ctx.mapTier, c.op, Number(c.values[0]));
      case "CorruptedMods": {
        const actual = ctx.corrupted ? ctx.corruptedMods : 0;
        return cmp(actual, c.op, Number(c.values[0]));
      }
      case "LinkedSockets":
        return cmp(ctx.linkedSockets, c.op, Number(c.values[0]));
      case "EnchantmentPassiveNum":
        return cmp(ctx.enchantmentPassiveNum, c.op, Number(c.values[0]));
      case "MemoryStrands":
        return cmp(ctx.memoryStrands, c.op, Number(c.values[0]));
      // Implicit TIERS, not booleans -- real filters write "HasSearingExarchImplicit >= 1".
      case "HasSearingExarchImplicit":
        return cmp(ctx.hasSearingExarchImplicit, c.op, Number(c.values[0]));
      case "HasEaterOfWorldsImplicit":
        return cmp(ctx.hasEaterOfWorldsImplicit, c.op, Number(c.values[0]));
      case "BaseDefencePercentile":
        return cmp(ctx.baseDefencePercentile, c.op, Number(c.values[0]));
      case "BaseWard":
        return cmp(ctx.baseWard, c.op, Number(c.values[0]));
      case "HasInfluence": {
        if (c.values.length === 0) return "unknown";
        const have = String(ctx.influence).split("/");
        if (!c.op || c.op === "=") return c.values.some((v) => have.includes(v));
        if (c.op === "==") return c.values.every((v) => have.includes(v));
        return "unknown";
      }
      case "FracturedItem":
        return boolMatch(ctx.fracturedItem, c);
      case "SynthesisedItem":
        return boolMatch(ctx.synthesisedItem, c);
      case "Replica":
        return boolMatch(ctx.replica, c);
      case "Foulborn":
        return boolMatch(ctx.foulborn, c);
      case "Vestigial":
        return boolMatch(ctx.vestigial, c);
      case "ZanaMemory":
        return boolMatch(ctx.zanaMemory, c);
      case "HasImplicitMod":
        return boolMatch(ctx.hasImplicitMod, c);
      case "HasCruciblePassiveTree":
        return boolMatch(ctx.hasCruciblePassiveTree, c);
      case "TransfiguredGem":
        return boolMatch(ctx.transfiguredGem, c);
      case "Imbued":
        return boolMatch(ctx.imbued, c);
      case "Scourged":
        return boolMatch(ctx.scourged, c);
      case "AlternateQuality":
        return boolMatch(ctx.alternateQuality, c);
      case "ShaperItem":
        return boolMatch(ctx.shaperItem, c);
      case "ElderItem":
        return boolMatch(ctx.elderItem, c);
      case "BlightedMap":
        return boolMatch(ctx.blightedMap, c);
      case "UberBlightedMap":
        return boolMatch(ctx.uberBlightedMap, c);
      case "ElderMap":
        return boolMatch(ctx.elderMap, c);
      case "ShapedMap":
        return boolMatch(ctx.shapedMap, c);
      case "GemQualityType":
        if (c.values.length === 0 || c.op && c.op !== "=" && c.op !== "==") return "unknown";
        return c.values.includes(ctx.gemQualityType);
      case "SocketGroup":
        if (ctx.sockets === 0 && isMonotonePositiveOp(c.op)) return false;
        return "unknown";
      // EnchantmentPassiveNode, HasEnchantment and
      // ArchnemesisMod are recognized by the parser but depend on per-instance
      // item data this engine has no model of. They land here on purpose; the
      // parser marked those nodes `unevaluatable: true`, which is what routes
      // the resulting uncertainty through compare.ts's honest-and-surfaced
      // exemption instead of its engine-bug backstop.
      default:
        return "unknown";
    }
  }
  function applyActions(style, actions) {
    for (const a of actions) {
      const v = a.values;
      switch (a.keyword) {
        case "SetFontSize":
          style.fontSize = Number(v[0]);
          break;
        // Canonical RGBA (see normColor): the RGB and RGBA forms are the same colour
        // in game and must never compare as a difference.
        case "SetTextColor":
          style.textColor = normColor(v);
          break;
        case "SetBorderColor":
          style.borderColor = normColor(v);
          break;
        case "SetBackgroundColor":
          style.bgColor = normColor(v);
          break;
        case "MinimapIcon":
          style.minimapIcon = { size: Number(v[0]), color: v[1], shape: v[2] };
          break;
        case "PlayEffect":
          style.beam = { color: v[0], temp: v[1] === "Temp" };
          break;
        // THE FOUR SOUND DIRECTIVES ARE FOUR DIRECTIVES, NOT TWO. These used to be
        // collapsed pairwise, dropping the distinguishing flag entirely -- so
        // `PlayAlertSound 5 300` and `PlayAlertSoundPositional 5 300` produced the
        // IDENTICAL style object and compared as `bothShowSame`. Two filters that
        // genuinely SOUND different were reported identical.
        case "CustomAlertSound":
          style.sound = { file: v[0], volume: Number(v[1]), optional: false };
          break;
        case "CustomAlertSoundOptional":
          style.sound = { file: v[0], volume: Number(v[1]), optional: true };
          break;
        case "PlayAlertSound":
          style.builtinSound = { id: v[0], volume: Number(v[1]), positional: false };
          break;
        case "PlayAlertSoundPositional":
          style.builtinSound = { id: v[0], volume: Number(v[1]), positional: true };
          break;
        case "DisableDropSound":
          style.disableDropSound = true;
          break;
        // EnableDropSound was parsed but had NO case here, so it could never clear a
        // DisableDropSound set by an earlier Continue block in the chain -- the engine
        // reported a silenced drop sound for an item whose filter had explicitly
        // re-enabled it.
        case "EnableDropSound":
          style.disableDropSound = false;
          break;
        default:
          break;
      }
    }
  }
  function freshStyle() {
    return {
      textColor: null,
      borderColor: null,
      bgColor: null,
      fontSize: DEFAULT_FONT_SIZE,
      minimapIcon: null,
      beam: null,
      sound: null,
      builtinSound: null,
      disableDropSound: false
    };
  }
  function evaluate(blocks, item, ctx) {
    const n = blocks.length;
    const classifyCache = new Array(n);
    function classify(i) {
      const cached = classifyCache[i];
      if (cached) return cached;
      const b = blocks[i];
      if (!b.enabled) {
        const res2 = { enabled: false };
        classifyCache[i] = res2;
        return res2;
      }
      let matched = true;
      let hasUnknown = false;
      const unknowns = [];
      for (const c of b.conditions) {
        const r = matchCondition(c, item, ctx);
        if (r === false) {
          matched = false;
          break;
        }
        if (r === "unknown") {
          hasUnknown = true;
          unknowns.push(c);
        }
      }
      if (matched && b.unevaluatable) {
        hasUnknown = true;
        for (const u of b.unrecognized) unknowns.push(u);
      }
      const hasContinue = b.actions.some((a) => a.keyword === "Continue");
      const res = { enabled: true, matched, hasUnknown, unknowns, hasContinue };
      classifyCache[i] = res;
      return res;
    }
    const reachMemo = new Array(n + 1);
    function reach(i) {
      const cached = reachMemo[i];
      if (cached) return cached;
      if (i >= n) {
        const res2 = { show: false, hide: true };
        reachMemo[i] = res2;
        return res2;
      }
      const inf = classify(i);
      if (!inf.enabled || !inf.matched || inf.hasContinue) {
        const res2 = reach(i + 1);
        reachMemo[i] = res2;
        return res2;
      }
      const b = blocks[i];
      const matchOnly = { show: b.kind === "Show", hide: b.kind === "Hide" };
      let res;
      if (!inf.hasUnknown) {
        res = matchOnly;
      } else {
        const next = reach(i + 1);
        res = { show: matchOnly.show || next.show, hide: matchOnly.hide || next.hide };
      }
      reachMemo[i] = res;
      return res;
    }
    const top = reach(0);
    const visibility = top.show && top.hide ? "uncertain" : top.show ? "show" : "hide";
    const style = freshStyle();
    const accumulated = [];
    const uncertainConds = [];
    const seenKeys = /* @__PURE__ */ new Set();
    let styleUncertain = false;
    let decidedBy = null;
    for (let i = 0; i < n; i++) {
      const inf = classify(i);
      if (!inf.enabled || !inf.matched) continue;
      if (inf.hasUnknown) {
        styleUncertain = true;
        for (const c of inf.unknowns) {
          const key = c.keyword + "@" + c.line;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            uncertainConds.push(c);
          }
        }
        continue;
      }
      const b = blocks[i];
      applyActions(style, b.actions);
      if (inf.hasContinue) {
        accumulated.push(b);
        continue;
      }
      decidedBy = b;
      break;
    }
    return {
      visibility,
      style,
      decidedBy,
      accumulated,
      uncertainBecause: visibility === "uncertain" ? uncertainConds : [],
      styleUncertain,
      // EVERY ambiguous condition the canonical style walk stepped over, whether or not
      // the visibility itself ended up uncertain -- i.e. the REASONS `styleUncertain` is
      // set. compare.ts needs them to tell honest, surfaced uncertainty (an
      // `unevaluatable` block: a line we told the user we could not read) apart from a
      // genuine hole in its own world enumeration.
      styleUncertainBecause: uncertainConds
    };
  }

  // src/engine/types.ts
  var BUCKET_NAMES = [
    "onlyTheirsShows",
    "onlyMineShows",
    "bothShowDiffer",
    "bothHideSoundDiffer",
    "bothShowSame",
    "bothHide",
    "agreeVisibilityUnknown",
    "uncertain"
  ];

  // src/engine/compare.ts
  var SENTINEL_CLASS = " __FC_SENTINEL_CLASS__ ";
  var sameStyle = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  function collectClassPool(blocks, into) {
    for (const b of blocks) {
      if (!b.enabled) continue;
      for (const c of b.conditions) {
        if (c.keyword === "Class") for (const v of c.values) into.add(v);
      }
    }
  }
  function collectAllClassConditions(blocks, into) {
    for (const b of blocks) {
      if (!b.enabled) continue;
      for (const c of b.conditions) {
        if (c.keyword === "Class") into.push(c);
      }
    }
  }
  function representativeClasses(allClasses, classConditions) {
    const seenSignatures = /* @__PURE__ */ new Set();
    const reps = [];
    const candidates = [...allClasses, SENTINEL_CLASS];
    for (const cls of candidates) {
      let sig2 = "";
      for (const c of classConditions) {
        const hit = c.op === "==" ? c.values.includes(cls) : c.values.some((v) => cls.includes(v));
        sig2 += hit ? "1" : "0";
      }
      if (!seenSignatures.has(sig2)) {
        seenSignatures.add(sig2);
        reps.push(cls);
      }
    }
    return reps;
  }
  var FACT_KEYWORDS = /* @__PURE__ */ new Set(["HasExplicitMod", "BaseType"]);
  var factKey = (c) => c.keyword === "BaseType" ? baseTypeKey(c) : hasExplicitModKey(c);
  var factSlot = (c) => c.keyword === "BaseType" ? "baseTypeFacts" : "hasExplicitModFacts";
  function collectFactOccurrences(blocks, into) {
    for (const b of blocks) {
      if (!b.enabled) continue;
      for (const c of b.conditions) {
        if (c.keyword !== null && FACT_KEYWORDS.has(c.keyword)) into.push({ cond: c, block: b });
      }
    }
  }
  function isBlockReachable(block, excludeCond, worldItem, ctx) {
    for (const c of block.conditions) {
      if (c === excludeCond) continue;
      if (matchCondition(c, worldItem, ctx) === false) return false;
    }
    return true;
  }
  function reachableFacts(occurrences, worldItem, ctx) {
    const facts = [];
    const seen = /* @__PURE__ */ new Set();
    for (const { cond, block } of occurrences) {
      if (matchCondition(cond, worldItem, ctx) !== "unknown") continue;
      const key = factKey(cond);
      const slot = factSlot(cond);
      const seenKey = slot + "|" + key;
      if (seen.has(seenKey)) continue;
      if (isBlockReachable(block, cond, worldItem, ctx)) {
        seen.add(seenKey);
        facts.push({ key, slot });
      }
    }
    return facts;
  }
  var WORLD_BOUND = 4096;
  var MAX_FACT_BITS = 20;
  function worldsFor(item, reps, factOccurrences, ctx, onBoundExceeded) {
    const classDims = item.classCandidates ? item.classCandidates.length > 1 ? item.classCandidates.map((cls) => [cls]) : [item.classCandidates] : reps.map((cls) => [cls]);
    const worlds = [];
    for (const classCands of classDims) {
      const base = { name: item.name, isPattern: item.isPattern, classCandidates: classCands };
      const facts = reachableFacts(factOccurrences, base, ctx);
      if (facts.length > MAX_FACT_BITS) {
        onBoundExceeded();
        return null;
      }
      const combos = 1 << facts.length;
      if (worlds.length + combos > WORLD_BOUND) {
        onBoundExceeded();
        return null;
      }
      for (let mask = 0; mask < combos; mask++) {
        const hasExplicitModFacts = {};
        const baseTypeFacts = {};
        for (let i = 0; i < facts.length; i++) {
          const f = facts[i];
          const target = f.slot === "baseTypeFacts" ? baseTypeFacts : hasExplicitModFacts;
          target[f.key] = !!(mask & 1 << i);
        }
        worlds.push({
          name: base.name,
          isPattern: base.isPattern,
          classCandidates: base.classCandidates,
          hasExplicitModFacts,
          baseTypeFacts
        });
      }
    }
    return worlds;
  }
  function classifyWorld(a, b) {
    if (a.visibility === "uncertain" || b.visibility === "uncertain") return "uncertain";
    if (a.visibility !== b.visibility) {
      return a.visibility === "show" ? "onlyMineShows" : "onlyTheirsShows";
    }
    if (a.styleUncertain || b.styleUncertain) return "uncertain";
    if (a.visibility === "hide") {
      return !!a.style.disableDropSound === !!b.style.disableDropSound ? "bothHide" : "bothHideSoundDiffer";
    }
    return sameStyle(a.style, b.style) ? "bothShowSame" : "bothShowDiffer";
  }
  var causedOnlyByUnevaluatable = (conds) => conds.length > 0 && conds.every((c) => c && c.unevaluatable);
  function engineBugError(side, item, world, outcome, what) {
    return new Error(
      "FC.compare internal invariant violated: FC.evaluate returned " + what + " for the " + side + ' filter on item "' + item.name + '"' + (world.isPattern ? " (a pattern-item)" : "") + " inside a world this comparator believes is fully pinned -- classCandidates " + JSON.stringify(world.classCandidates) + ", hasExplicitModFacts " + JSON.stringify(world.hasExplicitModFacts) + ", baseTypeFacts " + JSON.stringify(world.baseTypeFacts) + ". because: " + JSON.stringify((outcome.styleUncertainBecause || []).map((c) => c.keyword + "@" + c.line)) + '. Design doc "5. Comparator" requires zero uncertainty inside an enumerated world -- the world enumeration is missing an undecidable condition. This is a bug to fix, not a case to paper over with an agreement heuristic.'
    );
  }
  function assertPinned(side, item, world, outcome) {
    if (causedOnlyByUnevaluatable(outcome.styleUncertainBecause || [])) return;
    if (outcome.visibility === "uncertain") throw engineBugError(side, item, world, outcome, "'uncertain'");
    if (outcome.styleUncertain) throw engineBugError(side, item, world, outcome, "an UNPINNED STYLE");
  }
  function mergeCompareResults(parts) {
    if (parts.length === 0) {
      throw new Error(
        "FC.mergeCompareResults: needs at least one part -- merging zero compares would fabricate an empty result for a comparison that never ran."
      );
    }
    const first = parts[0];
    for (const p of parts) {
      if (p.worldClassCount !== first.worldClassCount || p.worldsEvaluated !== first.worldsEvaluated || p.hasExplicitModFactCount !== first.hasExplicitModFactCount || p.baseTypeFactCandidates !== first.baseTypeFactCandidates) {
        throw new Error(
          "FC.mergeCompareResults: parts disagree on pair-level fields -- these results did not come from the same filter pair, refusing to merge them into one answer."
        );
      }
    }
    const buckets = {};
    for (const name of BUCKET_NAMES) buckets[name] = parts.flatMap((p) => p.buckets[name]);
    const totals = {
      mineShown: 0,
      theirsShown: 0,
      visibilityUnknowable: 0,
      uncertain: 0,
      total: 0
    };
    for (const p of parts) {
      totals.mineShown += p.totals.mineShown;
      totals.theirsShown += p.totals.theirsShown;
      totals.visibilityUnknowable += p.totals.visibilityUnknowable;
      totals.uncertain += p.totals.uncertain;
      totals.total += p.totals.total;
    }
    return {
      rows: parts.flatMap((p) => p.rows),
      buckets,
      totals,
      worldClassCount: first.worldClassCount,
      worldsEvaluated: first.worldsEvaluated,
      hasExplicitModFactCount: first.hasExplicitModFactCount,
      baseTypeFactCandidates: first.baseTypeFactCandidates,
      boundExceededItems: parts.reduce((sum, p) => sum + p.boundExceededItems, 0)
    };
  }
  function compare(blocksA, blocksB, items, ctx) {
    const allClasses = /* @__PURE__ */ new Set();
    collectClassPool(blocksA, allClasses);
    collectClassPool(blocksB, allClasses);
    const classConditions = [];
    collectAllClassConditions(blocksA, classConditions);
    collectAllClassConditions(blocksB, classConditions);
    const reps = representativeClasses(allClasses, classConditions);
    const factOccurrences = [];
    collectFactOccurrences(blocksA, factOccurrences);
    collectFactOccurrences(blocksB, factOccurrences);
    const hemSignatures = new Set(
      factOccurrences.filter((o) => o.cond.keyword === "HasExplicitMod").map((o) => hasExplicitModKey(o.cond))
    );
    const selfCompare = blocksA === blocksB;
    const buckets = {
      onlyTheirsShows: [],
      onlyMineShows: [],
      bothShowDiffer: [],
      bothHideSoundDiffer: [],
      bothShowSame: [],
      bothHide: [],
      agreeVisibilityUnknown: [],
      uncertain: []
    };
    let boundExceededItems = 0;
    const rows = items.map((item) => {
      let boundExceeded = false;
      const worlds = worldsFor(item, reps, factOccurrences, ctx, () => {
        boundExceeded = true;
      });
      if (boundExceeded) boundExceededItems++;
      let sawUncertain = boundExceeded;
      const diffTypesSeen = /* @__PURE__ */ new Set();
      let sawShowSame = false;
      let sawHide = false;
      let repA = null;
      let repB = null;
      let foundDecided = false;
      const seenVis = {
        mine: null,
        theirs: null
      };
      const visDecided = { mine: !boundExceeded, theirs: !boundExceeded };
      const noteVis = (side, vis) => {
        if (vis === "uncertain") {
          visDecided[side] = false;
          return;
        }
        if (seenVis[side] === null) seenVis[side] = vis;
        else if (seenVis[side] !== vis) visDecided[side] = false;
      };
      for (const w of worlds || []) {
        const a = evaluate(blocksA, w, ctx);
        const b = selfCompare ? a : evaluate(blocksB, w, ctx);
        assertPinned("mine", item, w, a);
        assertPinned("theirs", item, w, b);
        noteVis("mine", a.visibility);
        noteVis("theirs", b.visibility);
        if (!foundDecided) {
          repA = a;
          repB = b;
        }
        const wb = classifyWorld(a, b);
        if (!foundDecided && wb !== "uncertain") {
          repA = a;
          repB = b;
          foundDecided = true;
        }
        switch (wb) {
          case "uncertain":
            sawUncertain = true;
            break;
          case "onlyTheirsShows":
          case "onlyMineShows":
          case "bothShowDiffer":
          case "bothHideSoundDiffer":
            diffTypesSeen.add(wb);
            break;
          case "bothShowSame":
            sawShowSame = true;
            break;
          case "bothHide":
            sawHide = true;
            break;
          default: {
            const unhandled = wb;
            throw new Error("FC.compare: unhandled world verdict " + String(unhandled));
          }
        }
      }
      if (diffTypesSeen.size > 1) sawUncertain = true;
      if (diffTypesSeen.size >= 1 && (sawShowSame || sawHide)) sawUncertain = true;
      const mineVisibility = visDecided.mine ? seenVis.mine : null;
      const theirsVisibility = visDecided.theirs ? seenVis.theirs : null;
      const visibilityDecided = mineVisibility !== null && theirsVisibility !== null;
      let bucket;
      if (sawUncertain) bucket = "uncertain";
      else if (diffTypesSeen.size === 1) bucket = [...diffTypesSeen][0];
      else if (!sawShowSame && !sawHide) {
        bucket = "uncertain";
      } else if (visibilityDecided) {
        bucket = mineVisibility === "show" ? "bothShowSame" : "bothHide";
      } else {
        bucket = "agreeVisibilityUnknown";
      }
      const row = {
        item,
        a: repA,
        b: repB,
        bucket,
        mineVisibility,
        theirsVisibility,
        visibilityDecided
      };
      buckets[bucket].push(row);
      return row;
    });
    let mineShown = 0;
    let theirsShown = 0;
    let visibilityUnknowable = 0;
    for (const r of rows) {
      if (r.mineVisibility === "show") mineShown++;
      if (r.theirsVisibility === "show") theirsShown++;
      if (!r.visibilityDecided) visibilityUnknowable++;
    }
    const totals = {
      mineShown,
      theirsShown,
      visibilityUnknowable,
      uncertain: buckets.uncertain.length,
      total: rows.length
    };
    return {
      rows,
      buckets,
      totals,
      worldClassCount: allClasses.size,
      // raw distinct class-pool strings (both shapes, both filters)
      worldsEvaluated: reps.length,
      // after equivalence-class reduction
      hasExplicitModFactCount: hemSignatures.size,
      // Distinct BaseType condition instances that COULD become a shared world fact for a
      // pattern-item. How many actually do is per-item and per-class-world (evaluator.ts's
      // two substring proofs settle most of them outright).
      baseTypeFactCandidates: new Set(
        factOccurrences.filter((o) => o.cond.keyword === "BaseType").map((o) => baseTypeKey(o.cond))
      ).size,
      boundExceededItems
    };
  }

  // src/engine/itemset.ts
  function deriveItemSet(blockLists) {
    const exact = /* @__PURE__ */ new Set();
    const patterns = /* @__PURE__ */ new Set();
    const classSetsByName = {};
    const recordClassSet = (name, values) => {
      let sets = classSetsByName[name];
      if (!sets) {
        sets = [];
        classSetsByName[name] = sets;
      }
      const key = JSON.stringify(values.slice().sort());
      if (!sets.some((s) => s.key === key)) sets.push({ key, values: values.slice() });
    };
    for (const blocks of blockLists) {
      for (const b of blocks) {
        if (!b.enabled) continue;
        const clsConditions = b.conditions.filter((c) => c.keyword === "Class" && c.op === "==");
        for (const c of b.conditions) {
          if (c.keyword !== "BaseType") continue;
          if (c.op === "==") {
            for (const v of c.values) {
              exact.add(v);
              for (const cls of clsConditions) recordClassSet(v, cls.values);
            }
          } else {
            for (const v of c.values) patterns.add(v);
          }
        }
      }
    }
    const isSubsetOf = (a, b) => {
      const bSet = new Set(b);
      return a.every((v) => bSet.has(v));
    };
    const resolveCandidates = (sets) => {
      if (!sets || sets.length === 0) return null;
      const singletons = sets.filter((s) => s.values.length === 1);
      if (singletons.length === 1) return singletons[0].values.slice();
      if (singletons.length === 0) {
        const nested = sets.find((s) => sets.every((o) => o === s || isSubsetOf(s.values, o.values)));
        if (nested) return nested.values.slice();
      }
      return null;
    };
    const classCandidatesByName = {};
    for (const name of Object.keys(classSetsByName)) {
      classCandidatesByName[name] = resolveCandidates(classSetsByName[name]);
    }
    const items = [...exact].map((name) => {
      const cands = classCandidatesByName[name];
      return {
        name,
        classCandidates: cands ? cands.slice() : null,
        isPattern: false
      };
    });
    let patternsUnexpanded = 0;
    for (const p of patterns) {
      const hit = [...exact].some((n) => n.includes(p));
      if (!hit) {
        items.push({ name: p, classCandidates: null, isPattern: true });
        patternsUnexpanded++;
      }
    }
    const singleCandidate = items.filter((i) => i.classCandidates && i.classCandidates.length === 1).length;
    const multiCandidate = items.filter((i) => i.classCandidates && i.classCandidates.length > 1).length;
    const noCandidate = items.filter((i) => !i.classCandidates).length;
    return {
      items,
      coverage: {
        total: items.length,
        singleCandidate,
        multiCandidate,
        noCandidate,
        patterns: patterns.size,
        patternsUnexpanded
      }
    };
  }

  // src/engine/economy.ts
  var isRecord = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
  var isOptional = (v, t) => v === void 0 || typeof v === t;
  function isEconomyLine(x) {
    if (!isRecord(x)) return false;
    return typeof x.name === "string" && typeof x.baseType === "string" && typeof x.ninjaType === "string" && typeof x.value === "number" && Number.isFinite(x.value) && isOptional(x.classHint, "string") && isOptional(x.listingCount, "number") && isOptional(x.change, "number") && isOptional(x.detailsId, "string") && isOptional(x.links, "number") && isOptional(x.gemLevel, "number") && isOptional(x.gemQuality, "number") && isOptional(x.mapTier, "number") && isOptional(x.levelRequired, "number") && isOptional(x.corrupted, "boolean") && isOptional(x.variant, "string") && isOptional(x.variants, "number") && isOptional(x.icon, "string") && (x.explicitMods === void 0 || Array.isArray(x.explicitMods) && x.explicitMods.every((m) => typeof m === "string")) && isOptional(x.exchange, "boolean");
  }
  function isEconomySnapshot(x) {
    if (!isRecord(x)) return false;
    if (x.game !== "poe1" && x.game !== "poe2") return false;
    if (typeof x.league !== "string" || x.league.length === 0) return false;
    if (typeof x.fetchedAt !== "string") return false;
    if (typeof x.primary !== "string" || x.primary.length === 0) return false;
    if (!isRecord(x.rates)) return false;
    if (!Object.values(x.rates).every((v) => typeof v === "number" && Number.isFinite(v))) return false;
    if (!Array.isArray(x.lines)) return false;
    return x.lines.every(isEconomyLine);
  }
  var ECONOMY_DATA_MARKER = "/*__FC_ECONOMY_JSON__*/";
  function extractEconomySnapshot(text) {
    const at = text.indexOf(ECONOMY_DATA_MARKER);
    let jsonText = text;
    if (at !== -1) {
      const start = at + ECONOMY_DATA_MARKER.length;
      const end = text.lastIndexOf("})();");
      if (end <= start) return null;
      jsonText = text.slice(start, end).trimEnd();
      if (jsonText.endsWith(";")) jsonText = jsonText.slice(0, -1);
    }
    try {
      const parsed = JSON.parse(jsonText);
      return isEconomySnapshot(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  var isUniqueBucket = (ninjaType) => ninjaType.startsWith("Unique");
  var INFLUENCE_NAMES = /* @__PURE__ */ new Set(["Shaper", "Elder", "Crusader", "Hunter", "Redeemer", "Warlord"]);
  function lineContext(line, base) {
    const ctx = { ...base };
    ctx.rarity = isUniqueBucket(line.ninjaType) ? "Unique" : "Normal";
    if (line.corrupted !== void 0) ctx.corrupted = line.corrupted;
    if (line.gemLevel !== void 0) ctx.gemLevel = line.gemLevel;
    if (line.gemQuality !== void 0) ctx.quality = line.gemQuality;
    if (line.links !== void 0 && line.links > 0) {
      ctx.linkedSockets = line.links;
      ctx.sockets = Math.max(ctx.sockets, line.links);
    }
    if (line.mapTier !== void 0 && line.mapTier > 0) {
      ctx.mapTier = line.mapTier;
    }
    if (line.ninjaType === "BlightedMap") ctx.blightedMap = true;
    if (line.ninjaType === "BlightRavagedMap") ctx.uberBlightedMap = true;
    if (line.ninjaType === "BaseType" || line.ninjaType === "ClusterJewel") {
      if (line.levelRequired !== void 0 && line.levelRequired > 0) {
        ctx.itemLevel = line.levelRequired;
      }
    }
    if (line.name.startsWith("Replica ") && isUniqueBucket(line.ninjaType)) {
      ctx.replica = true;
    }
    if (line.variant) {
      const parts = line.variant.split("/");
      if (parts.every((p) => INFLUENCE_NAMES.has(p))) ctx.influence = line.variant;
    }
    return ctx;
  }
  function buildEconomyEntries(snapshot, blockLists, baseCtx) {
    const evidence = /* @__PURE__ */ new Map();
    for (const derived of deriveItemSet(blockLists).items) {
      if (!derived.isPattern) evidence.set(derived.name, derived.classCandidates);
    }
    const hemFalse = {};
    for (const blocks of blockLists) {
      for (const b of blocks) {
        if (!b.enabled) continue;
        for (const c of b.conditions) {
          if (c.keyword === "HasExplicitMod") hemFalse[hasExplicitModKey(c)] = false;
        }
      }
    }
    const hasHemConditions = Object.keys(hemFalse).length > 0;
    return snapshot.lines.map((line) => {
      const fromEvidence = evidence.get(line.baseType);
      const classCandidates = line.classHint ? [line.classHint] : fromEvidence ? fromEvidence.slice() : null;
      const ctx = lineContext(line, baseCtx);
      const item = {
        name: line.baseType,
        classCandidates,
        isPattern: false
      };
      if (hasHemConditions && ctx.rarity === "Normal") {
        item.hasExplicitModFacts = hemFalse;
      }
      return { line, item, ctx };
    });
  }
  function convertValue(snapshot, value, to) {
    if (to === snapshot.primary) return value;
    const rate = snapshot.rates[to];
    if (rate === void 0 || rate === 0 || !Number.isFinite(rate)) return null;
    return value * rate;
  }

  // src/engine/game.ts
  var HEAD_LINES = 40;
  function detectGame(text) {
    const head = text.split(/\r?\n/, HEAD_LINES).join("\n");
    if (/for Path of Exile 2\b/.test(head)) return "poe2";
    if (/for Path of Exile\b/.test(head)) return "poe1";
    return null;
  }

  // src/engine/parser.ts
  var CONDITIONS = /* @__PURE__ */ new Set([
    // Shared + PoE2 (re-verified against all 7 stock NeverSink 1.0.0a tiers for
    // PoE2 1.0: 0 unparsed lines, no keyword 0.10.3 did not already use)
    "AlwaysShow",
    "AnyEnchantment",
    "AreaLevel",
    "BaseType",
    "Class",
    "Corrupted",
    "DropLevel",
    "GemLevel",
    "HasExplicitMod",
    "HasVaalUniqueMod",
    "Height",
    "Identified",
    "IsVaalUnique",
    "ItemLevel",
    "Mirrored",
    "Quality",
    "Rarity",
    "Sockets",
    "StackSize",
    "TwiceCorrupted",
    "UnidentifiedItemTier",
    "WaystoneTier",
    "Width",
    "BaseArmour",
    "BaseEvasion",
    "BaseEnergyShield",
    // PoE1 (census of all 7 stock NeverSink 8.20.0b tiers, plus the stable
    // documented keywords absent from that export). NeverSink keeps adding
    // league-mechanic keywords -- a straggler is not a crash, it degrades to
    // the unrecognized-keyword path below.
    "AlternateQuality",
    "ArchnemesisMod",
    "BaseDefencePercentile",
    "BaseWard",
    "BlightedMap",
    "CorruptedMods",
    "ElderItem",
    "ElderMap",
    "EnchantmentPassiveNode",
    "EnchantmentPassiveNum",
    "Foulborn",
    "FracturedItem",
    "GemQualityType",
    "HasCruciblePassiveTree",
    "HasEaterOfWorldsImplicit",
    "HasEnchantment",
    "HasImplicitMod",
    "HasInfluence",
    "HasSearingExarchImplicit",
    "Imbued",
    "LinkedSockets",
    "MapTier",
    "MemoryStrands",
    "Replica",
    "Scourged",
    "ShapedMap",
    "ShaperItem",
    "SocketGroup",
    "SynthesisedItem",
    "TransfiguredGem",
    "UberBlightedMap",
    "Vestigial",
    "ZanaMemory"
  ]);
  var UNDECIDABLE_CONDITIONS = /* @__PURE__ */ new Set([
    "HasInfluence",
    "SocketGroup",
    "EnchantmentPassiveNode",
    "HasEnchantment",
    "ArchnemesisMod"
  ]);
  var socketsLetterForm = (keyword, values) => keyword === "Sockets" && values.some((v) => /[A-Za-z]/.test(v));
  var ACTIONS = /* @__PURE__ */ new Set([
    "SetFontSize",
    "SetTextColor",
    "SetBorderColor",
    "SetBackgroundColor",
    "PlayEffect",
    "MinimapIcon",
    "CustomAlertSound",
    "CustomAlertSoundOptional",
    "PlayAlertSound",
    "PlayAlertSoundPositional",
    "DisableDropSound",
    "EnableDropSound",
    "Continue"
  ]);
  var HEADER = /^(#?)(Show|Hide)\b\s*(?:#(.*))?$/;
  function parseTag(comment) {
    if (!comment) return null;
    const type = /\$type->(\S+)/.exec(comment);
    const tier = /\$tier->(\S+)/.exec(comment);
    const style = /!(\S+)/.exec(comment);
    if (!type && !tier) return null;
    return {
      type: type ? type[1] : null,
      tier: tier ? tier[1] : null,
      style: style ? style[1] : null
    };
  }
  var BODY_RE = /^\s*([A-Za-z]+)\s*(==|>=|<=|=|>|<)?\s*(.*)$/;
  function parseBody(line, lineNo) {
    const m = BODY_RE.exec(line);
    if (!m) return null;
    const keyword = m[1];
    const op = m[2] || null;
    const rest = (m[3] || "").trim();
    const values = [];
    const re = /"([^"]*)"|(\S+)/g;
    let v;
    while ((v = re.exec(rest)) !== null) values.push(v[1] !== void 0 ? v[1] : v[2]);
    const node = { keyword, op, values, line: lineNo, raw: line };
    if (CONDITIONS.has(keyword)) {
      if (UNDECIDABLE_CONDITIONS.has(keyword) || socketsLetterForm(keyword, values)) {
        node.unevaluatable = true;
      }
      return { kind: "condition", node };
    }
    if (ACTIONS.has(keyword)) return { kind: "action", node };
    return { kind: "unrecognized", node };
  }
  function recordUnrecognized(block, node) {
    node.unevaluatable = true;
    block.unrecognized.push(node);
    block.unevaluatable = true;
  }
  function parseFilter(text) {
    const lines = text.split(/\r?\n/);
    const blocks = [];
    const unparsed = [];
    const ambiguousDisabled = [];
    let cur = null;
    for (let i = 0; i < lines.length; i++) {
      const lineNo = i + 1;
      const line = lines[i];
      if (!line.trim()) continue;
      const h = HEADER.exec(line.trim());
      if (h) {
        cur = {
          kind: h[2],
          enabled: h[1] !== "#",
          tag: parseTag(h[3]),
          conditions: [],
          actions: [],
          unrecognized: [],
          unevaluatable: false,
          line: lineNo,
          raw: line
        };
        blocks.push(cur);
        continue;
      }
      const trimmed = line.trim();
      if (trimmed.startsWith("#")) {
        if (cur && !cur.enabled) {
          const candidate = trimmed.replace(/^#\s?/, "");
          const parsed2 = parseBody(candidate, lineNo);
          const spacedComment = /^#[ ]/.test(trimmed);
          if (parsed2 && parsed2.kind !== "unrecognized" && !spacedComment) {
            if (parsed2.kind === "condition") cur.conditions.push(parsed2.node);
            else cur.actions.push(parsed2.node);
          } else if (parsed2) {
            ambiguousDisabled.push({ line: lineNo, text: line });
          }
        }
        continue;
      }
      if (!cur) continue;
      const parsed = parseBody(line, lineNo);
      if (!parsed) {
        unparsed.push({ line: lineNo, text: line });
        recordUnrecognized(cur, { keyword: null, op: null, values: [], line: lineNo, raw: line });
        continue;
      }
      if (parsed.kind === "condition") cur.conditions.push(parsed.node);
      else if (parsed.kind === "action") cur.actions.push(parsed.node);
      else {
        unparsed.push({ line: lineNo, text: line });
        recordUnrecognized(cur, parsed.node);
      }
    }
    return { blocks, unparsed, ambiguousDisabled };
  }

  // src/engine/rulediff.ts
  var hasTypeTag = (b) => !!(b.tag && b.tag.type != null);
  var keyOf = (b) => `${b.tag ? b.tag.type : null}|${b.tag ? b.tag.tier : null}`;
  var countTypeTagged = (bs) => bs.filter(hasTypeTag).length;
  var sig = (b) => JSON.stringify({
    kind: b.kind,
    enabled: b.enabled,
    style: b.tag ? b.tag.style : null,
    conditions: b.conditions.map((c) => [c.keyword, c.op, c.values]),
    actions: b.actions.map((a) => [a.keyword, a.op, a.values]),
    unrecognized: (b.unrecognized || []).map((n) => String(n.raw).trim())
  });
  function groupByKey(blocks) {
    const groups = /* @__PURE__ */ new Map();
    for (const b of blocks) {
      if (!hasTypeTag(b)) continue;
      const k = keyOf(b);
      let g = groups.get(k);
      if (!g) {
        g = [];
        groups.set(k, g);
      }
      g.push(b);
    }
    return groups;
  }
  function ruleDiff(blocksA, blocksB) {
    if (countTypeTagged(blocksA) === 0 || countTypeTagged(blocksB) === 0) {
      return {
        available: false,
        reason: "Rule-level diff needs NeverSink $type-> tags in both filters so their rules can be aligned by tag (type|tier); at least one of the two filters loaded here has no $type->-tagged blocks at all, so its rules have nothing to align on. The item-level comparison above this still works regardless -- it does not depend on tags.",
        added: [],
        removed: [],
        changed: []
      };
    }
    const groupsA = groupByKey(blocksA);
    const groupsB = groupByKey(blocksB);
    const allKeys = /* @__PURE__ */ new Set([...groupsA.keys(), ...groupsB.keys()]);
    const added = [];
    const removed = [];
    const changed = [];
    const duplicateKeys = [];
    for (const k of allKeys) {
      const gA = groupsA.get(k) || [];
      const gB = groupsB.get(k) || [];
      if (gA.length > 1 || gB.length > 1) {
        duplicateKeys.push({ key: k, mineCount: gA.length, theirsCount: gB.length });
      }
      const n = Math.max(gA.length, gB.length);
      for (let i = 0; i < n; i++) {
        const a = gA[i];
        const b = gB[i];
        if (a === void 0) {
          added.push({ key: k, block: b });
          continue;
        }
        if (b === void 0) {
          removed.push({ key: k, block: a });
          continue;
        }
        if (sig(a) !== sig(b)) changed.push({ key: k, mine: a, theirs: b });
      }
    }
    return { available: true, added, removed, changed, duplicateKeys };
  }

  // src/engine/index.ts
  var FC = {
    parseFilter,
    deriveItemSet,
    evaluate,
    compare,
    mergeCompareResults,
    ruleDiff,
    matchCondition,
    hasExplicitModKey,
    baseTypeKey,
    DEFAULT_CONTEXT,
    UNDECIDABLE,
    detectGame,
    buildEconomyEntries,
    convertValue,
    extractEconomySnapshot,
    isEconomySnapshot
  };
  var globalScope = globalThis;
  globalScope.FC = FC;
})();
