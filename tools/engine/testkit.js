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
