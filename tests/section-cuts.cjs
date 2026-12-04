const test = require('node:test'),
  assert = require('node:assert/strict');
let cuts;
const bounds = { min: [-10, 0, 20], max: [10, 8, 30] };
test.before(async () => {
  cuts = await import('../src/section-cuts.mjs');
});
test('cut positions use full world bounds; inversion reverses the retained side', () => {
  const state = cuts.defaultCuts();
  state.x.enabled = true;
  let planes = cuts.cutPlanes(state, bounds);
  assert.deepEqual(planes, [{ normal: [1, 0, 0], constant: -0 }]);
  assert(cuts.pointSurvivesCuts([1, 2, 25], planes));
  assert(!cuts.pointSurvivesCuts([-1, 2, 25], planes));
  state.x.inverted = true;
  planes = cuts.cutPlanes(state, bounds);
  assert(cuts.pointSurvivesCuts([-1, 2, 25], planes));
  assert(!cuts.pointSurvivesCuts([1, 2, 25], planes));
  state.x.position = 25;
  assert.equal(cuts.cutPlanes(state, bounds)[0].constant, -5);
});
test('multiple planes intersect, with selectable boundaries and no selection in discarded volume', () => {
  const state = cuts.defaultCuts();
  state.x.enabled = state.y.enabled = state.z.enabled = true;
  const planes = cuts.cutPlanes(state, bounds);
  assert(cuts.pointSurvivesCuts([2, 5, 28], planes));
  assert(cuts.pointSurvivesCuts([0, 4, 25], planes));
  assert(!cuts.pointSurvivesCuts([2, 3, 28], planes));
  assert(!cuts.pointSurvivesCuts([2, 5, 24], planes));
  assert.deepEqual(cuts.cutPlanes(cuts.defaultCuts(), bounds), []);
});
test('invalid saved cuts reject; empty and zero-thickness geometry are safe', () => {
  for (const position of [-1, 101, NaN]) {
    const state = cuts.defaultCuts();
    state.x.position = position;
    assert.throws(() => cuts.validateCuts(state), /Invalid/);
  }
  assert.throws(() => cuts.validateCuts({}), /Invalid/);
  const state = cuts.defaultCuts();
  state.y.enabled = true;
  assert.deepEqual(cuts.cutPlanes(state, null), []);
  assert.deepEqual(
    cuts.cutPlanes(state, { min: [0, 0, 0], max: [5, 0, 5] }),
    []
  );
});
test('controls restore cuts, disable inactive sliders and clear all planes', () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<details id="cuts"></details>');
  global.document = dom.window.document;
  try {
    let planes;
    const panel = cuts.mountSectionCuts(
      document.getElementById('cuts'),
      bounds,
      (value) => (planes = value)
    );
    const enabled = document.getElementById('cut-x');
    enabled.click();
    assert.equal(planes.length, 1);
    const slider = document.getElementById('cut-position-x');
    assert.equal(slider.disabled, false);
    slider.value = '25';
    slider.dispatchEvent(new dom.window.Event('input'));
    assert.equal(panel.capture().x.position, 25);
    const saved = panel.capture();
    panel.reset();
    assert.equal(planes.length, 0);
    assert(slider.disabled);
    panel.restore(saved);
    assert.equal(planes[0].constant, 5);
  } finally {
    delete global.document;
    dom.window.close();
  }
});
