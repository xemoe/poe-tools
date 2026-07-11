// tools/engine/testkit.js
window.FC = window.FC || {};
(function (FC) {
  const units = [], goldens = [];
  FC.test   = (name, fn) => units.push({ name, fn });
  FC.golden = (name, fn) => goldens.push({ name, fn });

  // Recursive deep-equal: key-order-insensitive, distinguishes a present-but-undefined
  // key from a missing key, and uses Object.is semantics (NaN equals NaN, NaN !== Infinity).
  const deepEqual = (a, b) => {
    if (Object.is(a, b)) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        if (!deepEqual(a[i], b[i])) return false;
      }
      return true;
    }
    const aKeys = Object.keys(a), bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    for (const k of aKeys) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!deepEqual(a[k], b[k])) return false;
    }
    return true;
  };

  // Best-effort human-readable rendering for failure messages; never throws.
  const describe = (v) => {
    try { return JSON.stringify(v); }
    catch (e) { return String(v); }
  };

  FC.assertEq = (actual, expected, msg) => {
    if (!deepEqual(actual, expected)) {
      throw new Error(`${msg || 'assertEq'}: expected ${describe(expected)}, got ${describe(actual)}`);
    }
  };
  FC.assertTrue = (v, msg) => { if (!v) throw new Error(msg || 'expected true'); };

  FC.runAll = async (filterText) => {
    const list = filterText ? goldens : units;
    const results = [];
    for (const { name, fn } of list) {
      try {
        await fn(filterText);
        results.push({ name, pass: true });
      } catch (e) {
        results.push({ name, pass: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
    return results;
  };
})(window.FC);
