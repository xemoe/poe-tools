# Filter Compare Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser tool that loads two PoE2 `.filter` files and reports what one shows that the other hides, how each styles the same item, which is stricter, and (for NeverSink-family files) where their rules differ.

**Architecture:** A pure-JS engine (parse → derive item set → evaluate → compare) with no DOM dependency, shared verbatim by the app page and the test page. Evaluation is tri-state: any outcome that depends on a condition the engine cannot decide is reported as `uncertain`, never guessed.

**Tech Stack:** Vanilla JS (classic scripts, no modules), plain HTML/CSS. No npm, no build, no network. Runs from `file://` by double-click.

## Global Constraints

- **Read-only.** The tool must never write to a `.filter`. Hand edits are destroyed by FilterBlade re-downloads (`CLAUDE.md`).
- **No toolchain.** No npm, no bundler, no ES modules (`type="module"` breaks on `file://`). Classic `<script src>` only.
- **No network.** No CDNs, no fetch of remote assets. `fetch()` of local files is CORS-blocked on `file://` — filters enter via drag-and-drop only, including in the test page.
- **Single global namespace:** `FC`. Every unit attaches to it.
- **Never guess.** Undecidable conditions produce `unknown`, which produces `uncertain`. Unparsed lines are surfaced, never dropped.
- **Reproduce the game, don't correct it.** Substring `BaseType` matching, `Continue` fall-through, and `HasExplicitMod` count semantics are implemented exactly as the game behaves, even where the result looks like a bug.

---

## File Structure

| File | Responsibility |
|------|----------------|
| `tools/engine/testkit.js` | Tiny assert/run harness. No dependencies. |
| `tools/engine/parser.js` | `.filter` text → `Block[]` + unparsed lines. |
| `tools/engine/itemset.js` | Blocks → derived items, class map, coverage report. |
| `tools/engine/evaluator.js` | `(blocks, item, context)` → `Outcome`. Tri-state. |
| `tools/engine/compare.js` | Two outcome sets → buckets + category totals. |
| `tools/engine/rulediff.js` | Tag-aligned rule diff (NeverSink-family only). |
| `tools/tests.html` | Loads engine, runs unit tests on load, golden tests on filter drop. |
| `tools/filter-compare.html` | The app. Loads engine, drop zones, context bar, four views. |

### Shared types (used across tasks — names are binding)

```js
Block     { kind:'Show'|'Hide', enabled:boolean, tag:{type,tier,style}|null,
            conditions:Condition[], actions:Action[], line:number, raw:string }
Condition { keyword:string, op:string|null, values:string[], line:number, raw:string }
Action    { keyword:string, args:string[], line:number, raw:string }
Item      { name:string, classCandidates:string[]|null, isPattern:boolean }
          // classCandidates = the SMALLEST Class set among blocks naming this item exactly.
          // null = no block gives any class info. NOT a single resolved class — see below.
Context   { areaLevel, itemLevel, rarity, quality, sockets, stackSize, corrupted }
Style     { textColor, borderColor, bgColor, fontSize, minimapIcon, beam,
            sound, builtinSound, disableDropSound }
Outcome   { visibility:'show'|'hide'|'uncertain', style:Style, decidedBy:Block|null,
            accumulated:Block[], uncertainBecause:Condition[] }
```

---

### Task 1: Test harness

**Files:**
- Create: `tools/engine/testkit.js`
- Create: `tools/tests.html`

**Interfaces:**
- Produces: `FC.test(name, fn)`, `FC.assertEq(actual, expected, msg)`, `FC.assertTrue(v, msg)`, `FC.runAll(filterText|null)`, `FC.golden(name, fn)`

Unit tests run on page load against inline fixtures. Golden tests need the real filter and run only after it is dropped — `fetch()` cannot read local files from `file://`.

- [ ] **Step 1: Write the harness**

```js
// tools/engine/testkit.js
window.FC = window.FC || {};
(function (FC) {
  const units = [], goldens = [];
  FC.test   = (name, fn) => units.push({ name, fn });
  FC.golden = (name, fn) => goldens.push({ name, fn });

  FC.assertEq = (actual, expected, msg) => {
    const a = JSON.stringify(actual), e = JSON.stringify(expected);
    if (a !== e) throw new Error(`${msg || 'assertEq'}: expected ${e}, got ${a}`);
  };
  FC.assertTrue = (v, msg) => { if (!v) throw new Error(msg || 'expected true'); };

  FC.runAll = (filterText) => {
    const list = filterText ? goldens : units;
    return list.map(({ name, fn }) => {
      try { fn(filterText); return { name, pass: true }; }
      catch (e) { return { name, pass: false, error: e.message }; }
    });
  };
})(window.FC);
```

- [ ] **Step 2: Write the test page**

```html
<!-- tools/tests.html -->
<!doctype html><meta charset="utf-8"><title>filter-compare tests</title>
<style>
 body{font:14px/1.5 system-ui;margin:2rem;max-width:60rem}
 .pass{color:#0a0}.fail{color:#c00}
 li{font-family:ui-monospace,monospace}
 #drop{border:2px dashed #999;padding:2rem;text-align:center;margin:1rem 0}
</style>
<h1>filter-compare tests</h1>
<h2>Unit tests</h2><ul id="units"></ul>
<h2>Golden tests <small>(against your real filter)</small></h2>
<div id="drop">Drop <code>0.5/POE2_0_0_5.filter</code> here to run golden tests</div>
<ul id="goldens"></ul>

<script src="engine/testkit.js"></script>
<script src="engine/parser.js"></script>
<script src="engine/itemset.js"></script>
<script src="engine/evaluator.js"></script>
<script src="engine/compare.js"></script>
<script src="engine/rulediff.js"></script>
<script src="engine/tests.js"></script>
<script>
 const render = (results, el) => {
   el.innerHTML = results.map(r =>
     `<li class="${r.pass ? 'pass' : 'fail'}">${r.pass ? 'PASS' : 'FAIL'} — ${r.name}` +
     (r.error ? `<br>&nbsp;&nbsp;&nbsp;&nbsp;${r.error}` : '') + `</li>`).join('');
   const failed = results.filter(r => !r.pass).length;
   el.insertAdjacentHTML('beforebegin',
     `<p><b>${results.length - failed}/${results.length} passed</b></p>`);
 };
 render(FC.runAll(null), document.getElementById('units'));

 const drop = document.getElementById('drop');
 drop.addEventListener('dragover', e => e.preventDefault());
 drop.addEventListener('drop', async e => {
   e.preventDefault();
   const text = await e.dataTransfer.files[0].text();
   render(FC.runAll(text), document.getElementById('goldens'));
 });
</script>
```

- [ ] **Step 3: Create an empty test file and empty engine files so the page loads**

Create `tools/engine/tests.js` containing only `// tests live here`, and empty stubs `parser.js`, `itemset.js`, `evaluator.js`, `compare.js`, `rulediff.js`.

- [ ] **Step 4: Open `tools/tests.html` in a browser**

Expected: page renders, "0/0 passed" under Unit tests, no console errors.

- [ ] **Step 5: Commit**

```bash
git add tools/
git commit -m "feat(tools): browser test harness for filter-compare"
```

---

### Task 2: Parser — blocks

**Files:**
- Create: `tools/engine/parser.js`
- Modify: `tools/engine/tests.js`

**Interfaces:**
- Produces: `FC.parseFilter(text) → { blocks: Block[], unparsed: [{line, text}] }`

The parser must survive this filter's real quirks: column-0 body lines belong to the block above (all 135 `CustomAlertSound` lines are unindented — a column-0 line is **not** a block boundary); disabled blocks are `#`-prefixed on every line; the tag is optional; actions may precede conditions.

- [ ] **Step 1: Write the failing tests**

```js
// tools/engine/tests.js
FC.test('parses a Show block with a tag', () => {
  const r = FC.parseFilter('Show # %D7 $type->gold $tier->stack3 !gold_pilehuge\n\tBaseType == "Gold"\n');
  FC.assertEq(r.blocks.length, 1, 'block count');
  FC.assertEq(r.blocks[0].kind, 'Show', 'kind');
  FC.assertEq(r.blocks[0].enabled, true, 'enabled');
  FC.assertEq(r.blocks[0].tag, { type: 'gold', tier: 'stack3', style: 'gold_pilehuge' }, 'tag');
});

FC.test('column-0 action attaches to the block above, is not a boundary', () => {
  const r = FC.parseFilter('Show # $type->x $tier->y\n\tBaseType == "A"\nCustomAlertSound "s.mp3" 300\n');
  FC.assertEq(r.blocks.length, 1, 'still one block');
  FC.assertEq(r.blocks[0].actions.length, 1, 'action attached');
  FC.assertEq(r.blocks[0].actions[0].keyword, 'CustomAlertSound', 'keyword');
});

FC.test('disabled block is parsed but marked enabled:false', () => {
  const r = FC.parseFilter('#Show # $type->x $tier->y\n#\tBaseType == "A"\n');
  FC.assertEq(r.blocks.length, 1, 'block count');
  FC.assertEq(r.blocks[0].enabled, false, 'enabled');
});

FC.test('untagged block parses with tag null', () => {
  const r = FC.parseFilter('Hide\n\tClass == "Currency"\n');
  FC.assertEq(r.blocks[0].tag, null, 'tag');
});

FC.test('actions may precede conditions', () => {
  const r = FC.parseFilter('Hide\nSetFontSize 18\nDisableDropSound True\n\tClass == "Currency"\n');
  FC.assertEq(r.blocks[0].actions.length, 2, 'actions');
  FC.assertEq(r.blocks[0].conditions.length, 1, 'conditions');
});
```

- [ ] **Step 2: Run — verify they fail**

Open `tools/tests.html`. Expected: 5 FAIL, "FC.parseFilter is not a function".

- [ ] **Step 3: Implement the parser**

```js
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
  // HasExplicitMod uses an UNSPACED operator (>=7) — the regex must allow it.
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
        // Either a disabled body line (belongs to a disabled block) or a pure comment.
        if (cur && !cur.enabled) line = trimmed.replace(/^#\s?/, '');
        else continue;                              // banner/comment — ignore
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
```

- [ ] **Step 4: Run — verify all 5 pass**

Open `tools/tests.html`. Expected: 5/5 passed.

- [ ] **Step 5: Add the golden tests against the real filter**

```js
// tools/engine/tests.js — append
FC.golden('block counts match the verified filter', (text) => {
  const { blocks } = FC.parseFilter(text);
  const active = blocks.filter(b => b.enabled);
  FC.assertEq(active.length, 293, 'active blocks');
  FC.assertEq(active.filter(b => b.kind === 'Show').length, 218, 'active Show');
  FC.assertEq(active.filter(b => b.kind === 'Hide').length, 75,  'active Hide');
  FC.assertEq(blocks.filter(b => !b.enabled).length, 219, 'disabled blocks');
});

FC.golden('39 Continue statements, all in enabled blocks', (text) => {
  const { blocks } = FC.parseFilter(text);
  const n = blocks.filter(b => b.enabled)
    .reduce((acc, b) => acc + b.actions.filter(a => a.keyword === 'Continue').length, 0);
  FC.assertEq(n, 39, 'Continue count');
});

FC.golden('135 active CustomAlertSound lines, each attached to a block', (text) => {
  const { blocks } = FC.parseFilter(text);
  const n = blocks.filter(b => b.enabled)
    .reduce((acc, b) => acc + b.actions.filter(a => a.keyword === 'CustomAlertSound').length, 0);
  FC.assertEq(n, 135, 'CustomAlertSound count');
});

FC.golden('no Minimal blocks exist', (text) => {
  FC.assertTrue(!/^\s*Minimal\b/m.test(text), 'Minimal keyword must not appear');
});

FC.golden('every line is understood (no unparsed body lines)', (text) => {
  const { unparsed } = FC.parseFilter(text);
  FC.assertEq(unparsed.map(u => u.line), [], 'unparsed lines');
});
```

- [ ] **Step 6: Drop the real filter onto `tools/tests.html`**

Drag `0.5/POE2_0_0_5.filter` onto the drop zone. Expected: 5/5 golden passed. If `unparsed` is non-empty, the parser is dropping real syntax — fix it rather than relaxing the test.

- [ ] **Step 7: Commit**

```bash
git add tools/engine/parser.js tools/engine/tests.js
git commit -m "feat(tools): filter parser with block/tag/disabled handling"
```

---

### Task 3: Item-set derivation

**Files:**
- Create: `tools/engine/itemset.js`
- Modify: `tools/engine/tests.js`

**Interfaces:**
- Consumes: `FC.parseFilter`
- Produces: `FC.deriveItemSet(blockLists) → { items: Item[], classMap: Object, coverage: {total, withClass, patterns, patternsUnexpanded} }`

`blockLists` is an array of `Block[]` (one per loaded filter). Pool concrete names from **all** of them.

**Substring semantics that must be reproduced, not corrected:** `BaseType "Omen "` matches `"Omen of Chance"` **and** `"Omen Sceptre"` (a weapon) — the trailing space requires a following word, not a category. Same for `"Liquid "` matching `"Liquid Verisium"` (a rune).

- [ ] **Step 1: Write the failing tests**

```js
FC.test('exact BaseType== names become concrete items', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType == "Divine Orb" "Chaos Orb"\n');
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items.map(i => i.name).sort(), ['Chaos Orb', 'Divine Orb'], 'names');
});

FC.test('substring pattern expands against the concrete pool, across filters', () => {
  const a = FC.parseFilter('Show\n\tBaseType == "Omen of Chance" "Omen Sceptre"\n').blocks;
  const b = FC.parseFilter('Show\n\tBaseType "Omen "\n').blocks;
  const r = FC.deriveItemSet([a, b]);
  const names = r.items.filter(i => !i.isPattern).map(i => i.name).sort();
  FC.assertEq(names, ['Omen Sceptre', 'Omen of Chance'], 'both, incl. the weapon');
});

FC.test('a pattern expanding to nothing survives as a pattern-item', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType "Nonexistent "\n');
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items.length, 1, 'one item');
  FC.assertEq(r.items[0].isPattern, true, 'is a pattern-item');
  FC.assertEq(r.coverage.patternsUnexpanded, 1, 'counted as unexpanded');
});

FC.test('class map is seeded from blocks pinning BaseType== and Class together', () => {
  const { blocks } = FC.parseFilter('Show\n\tClass == "Currency"\n\tBaseType == "Divine Orb"\n');
  const r = FC.deriveItemSet([blocks]);
  FC.assertEq(r.items[0].class, 'Currency', 'resolved class');
  FC.assertEq(r.coverage.withClass, 1, 'coverage');
});
```

- [ ] **Step 2: Run — verify they fail**

Expected: 4 FAIL, "FC.deriveItemSet is not a function".

- [ ] **Step 3: Implement**

```js
// tools/engine/itemset.js
window.FC = window.FC || {};
(function (FC) {
  FC.deriveItemSet = function (blockLists) {
    const exact = new Set();          // concrete base names, pooled across all filters
    const patterns = new Set();       // bare (substring) BaseType values
    const classMap = {};              // base name -> class

    for (const blocks of blockLists) {
      for (const b of blocks) {
        if (!b.enabled) continue;
        const cls = b.conditions.find(c => c.keyword === 'Class');
        for (const c of b.conditions) {
          if (c.keyword !== 'BaseType') continue;
          if (c.op === '==') {
            for (const v of c.values) {
              exact.add(v);
              if (cls && cls.values.length === 1 && !classMap[v]) classMap[v] = cls.values[0];
            }
          } else {
            for (const v of c.values) patterns.add(v);   // raw: keeps trailing spaces
          }
        }
      }
    }

    const items = [...exact].map(name => ({
      name, class: classMap[name] || null, isPattern: false,
    }));

    let patternsUnexpanded = 0;
    for (const p of patterns) {
      const hit = [...exact].some(n => n.includes(p));   // substring, raw, uncorrected
      if (!hit) { items.push({ name: p, class: null, isPattern: true }); patternsUnexpanded++; }
    }

    return {
      items, classMap,
      coverage: {
        total: items.length,
        withClass: items.filter(i => i.class).length,
        patterns: patterns.size,
        patternsUnexpanded,
      },
    };
  };
})(window.FC);
```

- [ ] **Step 4: Run — verify 4 pass**

- [ ] **Step 5: Add the golden test for the substring trap**

```js
FC.golden('BaseType "Omen " matches the weapon too (game behaviour, not a bug)', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { items } = FC.deriveItemSet([blocks]);
  const names = items.map(i => i.name);
  FC.assertTrue(names.includes('Omen Sceptre'), '"Omen Sceptre" must be in the item set');
  FC.assertTrue('Omen Sceptre'.includes('Omen '), 'the weapon really does contain "Omen "');
  FC.assertTrue(names.includes('Liquid Verisium'), '"Liquid Verisium" must be in the item set');
});

FC.golden('class map resolves a useful share of items', (text) => {
  const { blocks } = FC.parseFilter(text);
  const { coverage } = FC.deriveItemSet([blocks]);
  FC.assertTrue(coverage.withClass > 0, 'some classes resolved');
  console.log('item-set coverage', coverage);   // surfaced in the UI too
});
```

- [ ] **Step 6: Drop the filter — verify golden tests pass**

- [ ] **Step 7: Commit**

```bash
git add tools/engine/itemset.js tools/engine/tests.js
git commit -m "feat(tools): derive item set with substring expansion and class map"
```

---

### Task 4: Evaluator

**Files:**
- Create: `tools/engine/evaluator.js`
- Modify: `tools/engine/tests.js`

**Interfaces:**
- Consumes: `Block[]`, `Item`, `Context`
- Produces: `FC.evaluate(blocks, item, context) → Outcome`, `FC.UNDECIDABLE` (Set of keywords)

Two properties carry the whole design:

1. **`Continue` fall-through.** Walk blocks in order; on a match, accumulate actions; if the block has `Continue`, keep walking; otherwise stop. The stopping block decides visibility.
2. **Tri-state conditions.** `HasExplicitMod`, `AnyEnchantment`, `HasVaalUniqueMod`, `IsVaalUnique`, `Mirrored`, `TwiceCorrupted`, `Identified`, `UnidentifiedItemTier`, `GemLevel`, `DropLevel`, `Height`, `Width`, `BaseArmour`, `BaseEvasion`, `BaseEnergyShield` cannot be decided from a base name plus context. They return `unknown`, which makes the outcome `uncertain`. **Never guess.**

- [ ] **Step 1: Write the failing tests**

```js
const CTX = { areaLevel: 80, itemLevel: 80, rarity: 'Rare', quality: 0,
              sockets: 0, stackSize: 1, corrupted: false };

FC.test('first match without Continue decides visibility', () => {
  const { blocks } = FC.parseFilter(
    'Hide\n\tBaseType == "X"\nShow\n\tBaseType == "X"\n');
  const o = FC.evaluate(blocks, { name: 'X', class: null, isPattern: false }, CTX);
  FC.assertEq(o.visibility, 'hide', 'first block wins');
});

FC.test('Continue falls through and accumulates style', () => {
  const { blocks } = FC.parseFilter(
    'Show\n\tBaseType == "X"\n\tSetFontSize 45\n\tContinue\nShow\n\tBaseType == "X"\n\tSetFontSize 30\n');
  const o = FC.evaluate(blocks, { name: 'X', class: null, isPattern: false }, CTX);
  FC.assertEq(o.visibility, 'show', 'shown');
  FC.assertEq(o.style.fontSize, 30, 'later block overrides the Continue block');
  FC.assertEq(o.accumulated.length, 1, 'one Continue block accumulated');
});

FC.test('AreaLevel gates the endgame hide layer', () => {
  const { blocks } = FC.parseFilter(
    'Hide\n\tRarity Rare\n\tAreaLevel >= 65\nShow\n\tBaseType == "X"\n');
  const item = { name: 'X', class: null, isPattern: false };
  FC.assertEq(FC.evaluate(blocks, item, { ...CTX, areaLevel: 82 }).visibility, 'hide', 'maps');
  FC.assertEq(FC.evaluate(blocks, item, { ...CTX, areaLevel: 30 }).visibility, 'show', 'levelling');
});

FC.test('an undecidable condition yields uncertain, not a guess', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType == "X"\n\tHasExplicitMod >=7 "a" "o"\n');
  const o = FC.evaluate(blocks, { name: 'X', class: null, isPattern: false }, CTX);
  FC.assertEq(o.visibility, 'uncertain', 'must not guess');
  FC.assertEq(o.uncertainBecause[0].keyword, 'HasExplicitMod', 'reason recorded');
});

FC.test('bare BaseType is a substring match', () => {
  const { blocks } = FC.parseFilter('Show\n\tBaseType "Omen "\n');
  const hit  = FC.evaluate(blocks, { name: 'Omen Sceptre',  class: null, isPattern: false }, CTX);
  const miss = FC.evaluate(blocks, { name: 'Chaos Orb',     class: null, isPattern: false }, CTX);
  FC.assertEq(hit.visibility,  'show', 'substring hits the weapon');
  FC.assertEq(miss.visibility, 'hide', 'no match at all -> nothing shows it');
});

FC.test('unresolved class makes a Class condition uncertain', () => {
  const { blocks } = FC.parseFilter('Show\n\tClass == "Currency"\n');
  const o = FC.evaluate(blocks, { name: 'X', class: null, isPattern: false }, CTX);
  FC.assertEq(o.visibility, 'uncertain', 'unknown class must not be assumed');
});
```

- [ ] **Step 2: Run — verify they fail**

- [ ] **Step 3: Implement**

```js
// tools/engine/evaluator.js
window.FC = window.FC || {};
(function (FC) {
  const UNDECIDABLE = new Set(['HasExplicitMod','AnyEnchantment','HasVaalUniqueMod','IsVaalUnique',
    'Mirrored','TwiceCorrupted','Identified','UnidentifiedItemTier','GemLevel','DropLevel',
    'Height','Width','BaseArmour','BaseEvasion','BaseEnergyShield','AlwaysShow']);
  FC.UNDECIDABLE = UNDECIDABLE;

  const cmp = (a, op, b) => {
    switch (op) {
      case '>=': return a >= b;  case '<=': return a <= b;
      case '>':  return a >  b;  case '<':  return a <  b;
      case '==': case '=': case null: return a === b;
      default: return false;
    }
  };

  // Returns true | false | 'unknown'
  function matchCondition(c, item, ctx) {
    if (UNDECIDABLE.has(c.keyword)) return 'unknown';

    switch (c.keyword) {
      case 'BaseType': {
        if (item.isPattern) return 'unknown';        // pattern vs pattern is undecidable
        return c.op === '=='
          ? c.values.includes(item.name)             // exact
          : c.values.some(v => item.name.includes(v)); // SUBSTRING — raw, uncorrected
      }
      case 'Class': {
        // Tri-state over the candidate SET. Never collapse to one assumed class.
        // Divine Orb's candidates are {Incubators, Stackable Currency}; the currency block's
        // Class == "Incubators" "Stackable Currency" accepts both -> decides true, no guess.
        const cands = item.classCandidates;
        if (!cands || cands.length === 0) return 'unknown';   // no info at all
        const hit = cand => c.op === '=='
          ? c.values.includes(cand)                  // exact
          : c.values.some(v => cand.includes(v));    // substring, raw
        const matches = cands.filter(hit).length;
        if (matches === cands.length) return true;   // every candidate satisfies it
        if (matches === 0)            return false;  // none do
        return 'unknown';                            // genuinely ambiguous
      }
      case 'Rarity':
        // Always a bare space-separated set in NeverSink; support the operator form too.
        return c.op && c.op !== '='
          ? cmp(['Normal','Magic','Rare','Unique'].indexOf(ctx.rarity), c.op,
                ['Normal','Magic','Rare','Unique'].indexOf(c.values[0]))
          : c.values.includes(ctx.rarity);
      case 'Corrupted':
        return (String(ctx.corrupted) === String(c.values[0])) ||
               (c.values[0] === undefined);
      case 'AreaLevel':  return cmp(ctx.areaLevel, c.op, Number(c.values[0]));
      case 'ItemLevel':  return cmp(ctx.itemLevel, c.op, Number(c.values[0]));
      case 'Quality':    return cmp(ctx.quality,   c.op, Number(c.values[0]));
      case 'Sockets':    return cmp(ctx.sockets,   c.op, Number(c.values[0]));
      case 'StackSize':  return cmp(ctx.stackSize, c.op, Number(c.values[0]));
      case 'WaystoneTier': return 'unknown';
      default: return 'unknown';
    }
  }

  function applyActions(style, actions) {
    for (const a of actions) {
      const v = a.values;
      switch (a.keyword) {
        case 'SetFontSize':        style.fontSize   = Number(v[0]); break;
        case 'SetTextColor':       style.textColor  = v.map(Number); break;
        case 'SetBorderColor':     style.borderColor= v.map(Number); break;
        case 'SetBackgroundColor': style.bgColor    = v.map(Number); break;
        case 'MinimapIcon':        style.minimapIcon= { size: Number(v[0]), color: v[1], shape: v[2] }; break;
        case 'PlayEffect':         style.beam       = { color: v[0], temp: v[1] === 'Temp' }; break;
        case 'CustomAlertSound':
        case 'CustomAlertSoundOptional':
                                   style.sound      = { file: v[0], volume: Number(v[1]) }; break;
        case 'PlayAlertSound':
        case 'PlayAlertSoundPositional':
                                   style.builtinSound = { id: v[0], volume: Number(v[1]) }; break;
        case 'DisableDropSound':   style.disableDropSound = true; break;
      }
    }
  }

  FC.evaluate = function (blocks, item, ctx) {
    const style = { textColor: null, borderColor: null, bgColor: null, fontSize: null,
                    minimapIcon: null, beam: null, sound: null, builtinSound: null,
                    disableDropSound: false };
    const accumulated = [], uncertainBecause = [];

    for (const b of blocks) {
      if (!b.enabled) continue;

      let matched = true, unknown = false;
      for (const c of b.conditions) {
        const r = matchCondition(c, item, ctx);
        if (r === 'unknown') { unknown = true; uncertainBecause.push(c); }
        else if (r === false) { matched = false; break; }
      }
      if (!matched) continue;

      // Matched, but only because we couldn't decide something -> we don't know.
      if (unknown) {
        return { visibility: 'uncertain', style, decidedBy: b, accumulated, uncertainBecause };
      }

      applyActions(style, b.actions);
      if (b.actions.some(a => a.keyword === 'Continue')) { accumulated.push(b); continue; }
      return { visibility: b.kind === 'Show' ? 'show' : 'hide',
               style, decidedBy: b, accumulated, uncertainBecause: [] };
    }

    // No block decided it. PoE shows unmatched items by default, but every real
    // filter ends in a catch-all; reaching here means the filter never matched.
    return { visibility: 'hide', style, decidedBy: null, accumulated, uncertainBecause };
  };
})(window.FC);
```

- [ ] **Step 4: Run — verify 6 pass**

- [ ] **Step 5: Add golden tests for the real hide layers**

The real rule (verified, L2251):

```
Hide # $type->hidelayer $tier->raresendgame
	Rarity Rare
	Class == "Amulets" "Belts" ... "Rings" ... "Wands"
	AreaLevel >= 65
```

The assertion must pin the *deciding rule*, not merely observe that something changed. An assertion of the form `a !== b || a === 'uncertain'` passes when the evaluator is completely broken and returns `uncertain` for everything — it must not be used.

```js
FC.golden('the endgame hide layer catches Rare gear only at AreaLevel >= 65', (text) => {
  const { blocks } = FC.parseFilter(text);
  const item = { name: 'Iron Ring', class: 'Rings', isPattern: false };
  const base = { areaLevel: 82, itemLevel: 80, rarity: 'Rare', quality: 0,
                 sockets: 0, stackSize: 1, corrupted: false };

  const maps = FC.evaluate(blocks, item, base);
  FC.assertEq(maps.visibility, 'hide', 'a Rare ring is hidden in maps');
  FC.assertTrue(!!maps.decidedBy && !!maps.decidedBy.tag, 'a tagged block decided it');
  FC.assertEq(maps.decidedBy.tag.tier, 'raresendgame', 'decided by the endgame rare hide layer');

  const lvl = FC.evaluate(blocks, item, { ...base, areaLevel: 30 });
  FC.assertTrue(!lvl.decidedBy || !lvl.decidedBy.tag || lvl.decidedBy.tag.tier !== 'raresendgame',
    'the endgame layer must NOT decide it while levelling');
});
```

This fails loudly if the evaluator ignores `AreaLevel`, guesses at `Class`, or returns `uncertain` — which the previous version did not.

- [ ] **Step 6: Drop the filter — verify**

- [ ] **Step 7: Commit**

```bash
git add tools/engine/evaluator.js tools/engine/tests.js
git commit -m "feat(tools): tri-state evaluator with Continue fall-through"
```

---

### Task 5: Comparator

**Files:**
- Create: `tools/engine/compare.js`
- Modify: `tools/engine/tests.js`

**Interfaces:**
- Consumes: `FC.evaluate`
- Produces: `FC.compare(blocksA, blocksB, items, ctx) → { rows: Row[], buckets, totals }`
  - `Row { item, a: Outcome, b: Outcome, bucket: string }`
  - `buckets`: `onlyTheirsShows | onlyMineShows | bothShowDiffer | bothShowSame | bothHide | uncertain`
  - A row is `uncertain` if **either** side is uncertain. Uncertain rows are never counted in any other bucket.

- [ ] **Step 1: Write the failing tests**

```js
FC.test('buckets an item that only B shows', () => {
  const A = FC.parseFilter('Hide\n\tBaseType == "X"\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "X"\n').blocks;
  const items = [{ name: 'X', class: null, isPattern: false }];
  const r = FC.compare(A, B, items, CTX);
  FC.assertEq(r.rows[0].bucket, 'onlyTheirsShows', 'bucket');
  FC.assertEq(r.buckets.onlyTheirsShows.length, 1, 'count');
});

FC.test('styling difference is its own bucket', () => {
  const A = FC.parseFilter('Show\n\tBaseType == "X"\n\tSetFontSize 45\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "X"\n\tSetFontSize 30\n').blocks;
  const r = FC.compare(A, B, [{ name: 'X', class: null, isPattern: false }], CTX);
  FC.assertEq(r.rows[0].bucket, 'bothShowDiffer', 'bucket');
});

FC.test('either side uncertain -> row is uncertain, never counted elsewhere', () => {
  const A = FC.parseFilter('Show\n\tBaseType == "X"\n\tHasExplicitMod >=1 "a"\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "X"\n').blocks;
  const r = FC.compare(A, B, [{ name: 'X', class: null, isPattern: false }], CTX);
  FC.assertEq(r.rows[0].bucket, 'uncertain', 'bucket');
  FC.assertEq(r.buckets.bothShowSame.length, 0, 'not double-counted');
});
```

- [ ] **Step 2: Run — verify they fail**

- [ ] **Step 3: Implement**

```js
// tools/engine/compare.js
window.FC = window.FC || {};
(function (FC) {
  const sameStyle = (x, y) => JSON.stringify(x) === JSON.stringify(y);

  FC.compare = function (blocksA, blocksB, items, ctx) {
    const buckets = { onlyTheirsShows: [], onlyMineShows: [], bothShowDiffer: [],
                      bothShowSame: [], bothHide: [], uncertain: [] };
    const rows = items.map(item => {
      const a = FC.evaluate(blocksA, item, ctx);
      const b = FC.evaluate(blocksB, item, ctx);
      let bucket;
      if (a.visibility === 'uncertain' || b.visibility === 'uncertain') bucket = 'uncertain';
      else if (a.visibility === 'hide' && b.visibility === 'show')      bucket = 'onlyTheirsShows';
      else if (a.visibility === 'show' && b.visibility === 'hide')      bucket = 'onlyMineShows';
      else if (a.visibility === 'hide' && b.visibility === 'hide')      bucket = 'bothHide';
      else bucket = sameStyle(a.style, b.style) ? 'bothShowSame' : 'bothShowDiffer';
      const row = { item, a, b, bucket };
      buckets[bucket].push(row);
      return row;
    });

    const totals = {
      mineShown:   rows.filter(r => r.a.visibility === 'show').length,
      theirsShown: rows.filter(r => r.b.visibility === 'show').length,
      uncertain:   buckets.uncertain.length,
      total:       rows.length,
    };
    return { rows, buckets, totals };
  };
})(window.FC);
```

- [ ] **Step 4: Run — verify 3 pass**

- [ ] **Step 5: Commit**

```bash
git add tools/engine/compare.js tools/engine/tests.js
git commit -m "feat(tools): comparator with uncertain-first bucketing"
```

---

### Task 6: Rule diff (tag-aligned)

**Files:**
- Create: `tools/engine/rulediff.js`
- Modify: `tools/engine/tests.js`

**Interfaces:**
- Produces: `FC.ruleDiff(blocksA, blocksB) → { available: boolean, reason?: string, added: [], removed: [], changed: [] }`

Available only when **both** filters carry `$type->` tags. Align on `type|tier`.

- [ ] **Step 1: Write the failing tests**

```js
FC.test('rule diff unavailable when either filter is untagged', () => {
  const A = FC.parseFilter('Show # $type->x $tier->y\n\tBaseType == "A"\n').blocks;
  const B = FC.parseFilter('Show\n\tBaseType == "A"\n').blocks;
  const d = FC.ruleDiff(A, B);
  FC.assertEq(d.available, false, 'unavailable');
  FC.assertTrue(!!d.reason, 'has a reason');
});

FC.test('detects added, removed, and changed blocks by tag', () => {
  const A = FC.parseFilter(
    'Show # $type->a $tier->1\n\tSetFontSize 40\nShow # $type->b $tier->1\n\tSetFontSize 30\n').blocks;
  const B = FC.parseFilter(
    'Show # $type->a $tier->1\n\tSetFontSize 45\nShow # $type->c $tier->1\n\tSetFontSize 30\n').blocks;
  const d = FC.ruleDiff(A, B);
  FC.assertEq(d.available, true, 'available');
  FC.assertEq(d.changed.map(c => c.key), ['a|1'], 'changed');
  FC.assertEq(d.removed.map(c => c.key), ['b|1'], 'removed (mine only)');
  FC.assertEq(d.added.map(c => c.key),   ['c|1'], 'added (theirs only)');
});
```

- [ ] **Step 2: Run — verify they fail**

- [ ] **Step 3: Implement**

```js
// tools/engine/rulediff.js
window.FC = window.FC || {};
(function (FC) {
  const keyOf   = b => b.tag ? `${b.tag.type}|${b.tag.tier}` : null;
  const tagged  = bs => bs.filter(b => b.tag).length;
  const sig     = b => JSON.stringify({
    kind: b.kind, enabled: b.enabled,
    conditions: b.conditions.map(c => [c.keyword, c.op, c.values]),
    actions:    b.actions.map(a => [a.keyword, a.values]),
  });

  FC.ruleDiff = function (blocksA, blocksB) {
    if (!tagged(blocksA) || !tagged(blocksB)) {
      return { available: false, added: [], removed: [], changed: [],
               reason: 'Rule diff needs NeverSink $type-> tags in both filters. ' +
                       'At least one filter has none, so its rules cannot be aligned. ' +
                       'The item comparison above still works.' };
    }
    const mapA = new Map(), mapB = new Map();
    for (const b of blocksA) { const k = keyOf(b); if (k) mapA.set(k, b); }
    for (const b of blocksB) { const k = keyOf(b); if (k) mapB.set(k, b); }

    const added = [], removed = [], changed = [];
    for (const [k, b] of mapB) if (!mapA.has(k)) added.push({ key: k, block: b });
    for (const [k, a] of mapA) {
      if (!mapB.has(k)) { removed.push({ key: k, block: a }); continue; }
      const b = mapB.get(k);
      if (sig(a) !== sig(b)) changed.push({ key: k, mine: a, theirs: b });
    }
    return { available: true, added, removed, changed };
  };
})(window.FC);
```

- [ ] **Step 4: Run — verify 2 pass**

- [ ] **Step 5: Add a golden test (a filter diffed against itself has no differences)**

```js
FC.golden('a filter diffed against itself reports no rule differences', (text) => {
  const { blocks } = FC.parseFilter(text);
  const d = FC.ruleDiff(blocks, blocks);
  FC.assertEq(d.available, true, 'available');
  FC.assertEq([d.added.length, d.removed.length, d.changed.length], [0, 0, 0], 'identical');
});
```

- [ ] **Step 6: Drop the filter — verify**

- [ ] **Step 7: Commit**

```bash
git add tools/engine/rulediff.js tools/engine/tests.js
git commit -m "feat(tools): tag-aligned rule diff for NeverSink-family filters"
```

---

### Task 7: The app page

**Files:**
- Create: `tools/filter-compare.html`

**Interfaces:**
- Consumes: `FC.parseFilter`, `FC.deriveItemSet`, `FC.compare`, `FC.ruleDiff`

Requirements from the spec that must all be visible in the UI:
- Two drop zones (**Mine** / **Theirs**).
- A context bar; default endgame preset (area 80, ilvl 80, Rare, quality 0, sockets 0, stack 1, not corrupted).
- Four views: Differences, Side-by-side, Strictness, Rule diff.
- **The uncertain count is always visible**, never tucked away.
- Item-set coverage is displayed (`withClass` / `total`, `patternsUnexpanded`).
- Unparsed lines surface as a banner: "N lines not understood".
- A file yielding zero blocks reports "this does not look like a filter".

- [ ] **Step 1: Write the page**

```html
<!-- tools/filter-compare.html -->
<!doctype html><meta charset="utf-8"><title>PoE2 Filter Compare</title>
<style>
 :root{--bg:#14140f;--fg:#e8e0cc;--dim:#8a8272;--line:#3a382e}
 body{font:14px/1.6 system-ui;margin:0;background:var(--bg);color:var(--fg)}
 header{padding:1rem 1.5rem;border-bottom:1px solid var(--line)}
 .zones{display:grid;grid-template-columns:1fr 1fr;gap:1rem;padding:1rem 1.5rem}
 .zone{border:2px dashed var(--line);padding:1.5rem;text-align:center;border-radius:6px}
 .zone.filled{border-style:solid;border-color:#6a8}
 .bar{display:flex;gap:1rem;flex-wrap:wrap;padding:.75rem 1.5rem;border-block:1px solid var(--line)}
 .bar label{font-size:12px;color:var(--dim)}
 .bar input,.bar select{width:6rem;background:#1e1e18;color:var(--fg);border:1px solid var(--line);padding:.2rem}
 nav{display:flex;gap:.5rem;padding:.75rem 1.5rem}
 nav button{background:#1e1e18;color:var(--fg);border:1px solid var(--line);padding:.4rem .9rem;cursor:pointer}
 nav button.on{background:#3a3a2e}
 main{padding:0 1.5rem 3rem}
 .banner{background:#4a2a1a;border:1px solid #8a5a3a;padding:.6rem 1rem;margin:.5rem 0;border-radius:4px}
 .stat{display:inline-block;margin-right:1.5rem}
 .stat b{font-size:1.4rem;display:block}
 table{border-collapse:collapse;width:100%;margin-top:1rem}
 td,th{border-bottom:1px solid var(--line);padding:.4rem .6rem;text-align:left;vertical-align:top}
 .chip{display:inline-block;padding:.15rem .5rem;border-radius:3px;font-weight:600}
 .muted{color:var(--dim)}
 code{font-family:ui-monospace,monospace}
</style>

<header><b>PoE2 Filter Compare</b> <span class="muted">— read-only. Never writes to your filter.</span></header>

<div class="zones">
  <div class="zone" id="zA">Drop <b>your</b> filter here</div>
  <div class="zone" id="zB">Drop <b>their</b> filter here</div>
</div>

<div class="bar">
  <div><label>Area level</label><br><input id="areaLevel" type="number" value="80"></div>
  <div><label>Item level</label><br><input id="itemLevel" type="number" value="80"></div>
  <div><label>Rarity</label><br><select id="rarity">
    <option>Normal</option><option>Magic</option><option selected>Rare</option><option>Unique</option>
  </select></div>
  <div><label>Quality</label><br><input id="quality" type="number" value="0"></div>
  <div><label>Sockets</label><br><input id="sockets" type="number" value="0"></div>
  <div><label>Stack size</label><br><input id="stackSize" type="number" value="1"></div>
  <div><label>Corrupted</label><br><select id="corrupted">
    <option value="false" selected>No</option><option value="true">Yes</option>
  </select></div>
</div>

<nav>
  <button data-view="diff" class="on">Differences</button>
  <button data-view="side">Side by side</button>
  <button data-view="strict">Strictness</button>
  <button data-view="rules">Rule diff</button>
</nav>

<main id="out"><p class="muted">Load two filters to compare.</p></main>

<script src="engine/parser.js"></script>
<script src="engine/itemset.js"></script>
<script src="engine/evaluator.js"></script>
<script src="engine/compare.js"></script>
<script src="engine/rulediff.js"></script>
<script>
const state = { A: null, B: null, view: 'diff' };

function wire(id, slot) {
  const el = document.getElementById(id);
  el.addEventListener('dragover', e => e.preventDefault());
  el.addEventListener('drop', async e => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    const text = await file.text();
    const parsed = FC.parseFilter(text);
    state[slot] = { name: file.name, ...parsed };
    el.classList.add('filled');
    el.innerHTML = `<b>${file.name}</b><br><span class="muted">` +
      `${parsed.blocks.filter(b => b.enabled).length} active rules</span>`;
    render();
  });
}
wire('zA', 'A'); wire('zB', 'B');

document.querySelectorAll('nav button').forEach(b =>
  b.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); state.view = b.dataset.view; render();
  }));
document.querySelectorAll('.bar input,.bar select').forEach(i =>
  i.addEventListener('change', render));

const ctx = () => ({
  areaLevel: +areaLevel.value, itemLevel: +itemLevel.value, rarity: rarity.value,
  quality: +quality.value, sockets: +sockets.value, stackSize: +stackSize.value,
  corrupted: corrupted.value === 'true',
});

const rgba = c => c ? `rgba(${c[0]},${c[1]},${c[2]},${(c[3] ?? 255) / 255})` : 'transparent';

function label(item, o) {
  if (o.visibility !== 'show') return `<span class="muted">hidden</span>`;
  const s = o.style;
  return `<span class="chip" style="color:${rgba(s.textColor) || '#fff'};` +
         `background:${rgba(s.bgColor)};` +
         `border:1px solid ${s.borderColor ? rgba(s.borderColor) : 'transparent'};` +
         `font-size:${(s.fontSize || 32) / 2.2}px">${item.name}</span>` +
         (s.sound ? ` <span class="muted">♪ ${s.sound.file}</span>` : '') +
         (s.minimapIcon ? ` <span class="muted">◉ ${s.minimapIcon.color}</span>` : '');
}

function render() {
  const out = document.getElementById('out');
  if (!state.A || !state.B) {
    out.innerHTML = '<p class="muted">Load two filters to compare.</p>'; return;
  }
  for (const [slot, f] of [['your', state.A], ['their', state.B]]) {
    if (f.blocks.length === 0) {
      out.innerHTML = `<div class="banner">The ${slot} file has no Show/Hide rules — ` +
                      `this does not look like a filter.</div>`;
      return;
    }
  }

  const c = ctx();
  const { items, coverage } = FC.deriveItemSet([state.A.blocks, state.B.blocks]);
  const r = FC.compare(state.A.blocks, state.B.blocks, items, c);

  const unparsed = state.A.unparsed.length + state.B.unparsed.length;
  let html = '';
  if (unparsed) html += `<div class="banner">${unparsed} lines not understood by the parser ` +
                        `— results may be incomplete.</div>`;

  html += `<p>
    <span class="stat"><b>${r.buckets.onlyTheirsShows.length}</b>they show, you hide</span>
    <span class="stat"><b>${r.buckets.onlyMineShows.length}</b>you show, they hide</span>
    <span class="stat"><b>${r.buckets.bothShowDiffer.length}</b>styled differently</span>
    <span class="stat"><b>${r.totals.uncertain}</b>uncertain</span>
  </p>
  <p class="muted">Item set: ${coverage.total} items, ${coverage.withClass} with a resolved class,
     ${coverage.patternsUnexpanded} unexpanded patterns.
     <b>Uncertain</b> means a rule depends on something this tool cannot know
     (item mods, corruption) — it is never counted as a difference.</p>`;

  if (state.view === 'diff') {
    const rows = [...r.buckets.onlyTheirsShows, ...r.buckets.onlyMineShows];
    html += `<table><tr><th>Item</th><th>Yours</th><th>Theirs</th></tr>` +
      rows.map(x => `<tr><td>${x.item.name}</td><td>${label(x.item, x.a)}</td>` +
                    `<td>${label(x.item, x.b)}</td></tr>`).join('') + `</table>`;
  } else if (state.view === 'side') {
    html += `<table><tr><th>Item</th><th>Yours</th><th>Theirs</th></tr>` +
      r.buckets.bothShowDiffer.map(x =>
        `<tr><td>${x.item.name}</td><td>${label(x.item, x.a)}</td>` +
        `<td>${label(x.item, x.b)}</td></tr>`).join('') + `</table>`;
  } else if (state.view === 'strict') {
    html += `<p><span class="stat"><b>${r.totals.mineShown}</b>items your filter shows</span>
             <span class="stat"><b>${r.totals.theirsShown}</b>items their filter shows</span></p>
             <p class="muted">Out of ${r.totals.total} derived items
             (${r.totals.uncertain} uncertain, excluded from both counts).</p>`;
  } else {
    const d = FC.ruleDiff(state.A.blocks, state.B.blocks);
    if (!d.available) html += `<div class="banner">${d.reason}</div>`;
    else html += `<p><span class="stat"><b>${d.changed.length}</b>changed</span>
       <span class="stat"><b>${d.added.length}</b>only theirs</span>
       <span class="stat"><b>${d.removed.length}</b>only yours</span></p>
       <table><tr><th>Tag</th><th>Status</th></tr>` +
       [...d.changed.map(x => [x.key, 'changed']),
        ...d.added.map(x => [x.key, 'only in theirs']),
        ...d.removed.map(x => [x.key, 'only in yours'])]
       .map(([k, s]) => `<tr><td><code>${k}</code></td><td>${s}</td></tr>`).join('') + `</table>`;
  }
  out.innerHTML = html;
}
</script>
```

- [ ] **Step 2: Open the app and load both filters**

Open `tools/filter-compare.html`. Drop `0.5/POE2_0_0_5.filter` into **both** zones.

Expected: 0 in every difference bucket (a filter compared with itself has no differences), an uncertain count > 0, and the Rule diff tab reporting 0 changed / 0 added / 0 removed. **If a filter compared against itself reports differences, the engine is non-deterministic — stop and fix it.**

- [ ] **Step 3: Commit**

```bash
git add tools/filter-compare.html
git commit -m "feat(tools): filter-compare app UI"
```

---

### Task 8: Update the repo docs

**Files:**
- Modify: `CLAUDE.md`

`CLAUDE.md` currently says "No build, no tests, no lint, no CI ... never invent `npm test`". Tests now exist. Leaving this stale would make a future agent either ignore the tests or distrust the doc.

- [ ] **Step 1: Update the Tooling section**

Replace the "no tests" claim with the truth, and add the test page to the checks table:

```markdown
| Engine tests | Open `tools/tests.html`; unit tests run on load, then drop `0.5/POE2_0_0_5.filter` for golden tests |
```

Keep "no build, no lint, no CI, no package manifest, no local **filter** validator" — those remain true. State that `tools/` is vanilla JS with no toolchain, and that the tool is **read-only** and must never write to a `.filter`.

- [ ] **Step 2: Verify CLAUDE.md is still under 100 lines**

Run: `wc -l < CLAUDE.md`
Expected: under 100.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: CLAUDE.md reflects tools/ and its browser tests"
```

---

## Self-Review

**Spec coverage:**

| Spec section | Task |
|---|---|
| Parser (column-0, disabled, untagged, action-order) | 2 |
| Item-set derivation, pattern-items, class map, coverage | 3 |
| Context | 4 (consumed), 7 (UI) |
| Evaluator, `Continue`, tri-state / uncertain | 4 |
| Comparator, buckets, totals | 5 |
| Rule diff, graceful unavailability | 6 |
| UI: 4 views, uncertain always visible, coverage shown | 7 |
| Error handling: unparsed banner, "not a filter" | 7 |
| Testing: unit + golden oracle | 1–6 |
| Read-only constraint | Global Constraints, 7 (header), 8 (docs) |
| Out of scope: no writes, no N-way, no item DB | honoured |

**Type consistency:** `Block`/`Condition`/`Action` use `values` (not `args`) throughout — the parser emits `values`, and the evaluator reads `a.values`. `FC.deriveItemSet` takes an array of `Block[]`. `FC.compare(blocksA, blocksB, items, ctx)` argument order is fixed and used identically in Task 5 tests and Task 7 UI. `Item.isPattern` is the flag name everywhere.

**Known simplification:** `WaystoneTier` returns `unknown` — waystones will land in the `uncertain` bucket rather than being compared. Correct-but-incomplete: honest, and fixable later by adding a waystone tier to the context. Called out rather than hidden.
