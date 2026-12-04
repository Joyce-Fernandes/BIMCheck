const test = require('node:test'),
  assert = require('node:assert/strict');
const filters = {
  query: 'wall',
  entity: 'IFCWALL',
  status: 'Failed',
  rule: '',
  change: '',
  baseline: '',
  branchRoot: null,
  only: true,
};
const state = {
  filters,
  camera: {
    position: [5, 4, 3],
    target: [0, 0, 0],
    up: [0, 1, 0],
    near: 0.01,
    far: 1000,
    fov: 45,
    zoom: 1,
  },
  selection: { id: 2, globalId: 'g2', rule: 'material' },
  isolated: true,
  transparent: true,
  propertiesOpen: false,
};
function storage() {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) || null,
    setItem: (k, v) => map.set(k, v),
  };
}
let views;
test.before(async () => {
  views = await import('../src/saved-views.mjs');
});
test('views retain camera, selection and colours; filters-only entries persist independently', () => {
  const s = storage();
  const item = views.saveView('model-a', 'Review west wall', 'view', state, s);
  views.saveView('model-a', 'Missing materials', 'filters', { filters }, s);
  assert.deepEqual(views.listViews('model-a', s)[0].state, state);
  assert.equal(views.listViews('model-b', s).length, 0);
  views.deleteView('model-b', item.id, s);
  assert.equal(views.listViews('model-a', s).length, 2);
  views.deleteView('model-a', item.id, s);
  assert.equal(views.listViews('model-a', s)[0].kind, 'filters');
});
test('scope survives new analysis IDs but changes with IFC content or rules', async () => {
  const b = new TextEncoder().encode('IFC'),
    r = { analysisId: 'a', rules: { material: true } };
  const first = await views.viewScope(b, r);
  assert.equal(first, await views.viewScope(b, { ...r, analysisId: 'b' }));
  assert.notEqual(
    first,
    await views.viewScope(new TextEncoder().encode('another IFC'), r)
  );
  assert.notEqual(
    first,
    await views.viewScope(b, { rules: { fireRating: true } })
  );
});
test('invalid camera/selection, corrupt storage, quota and limits fail explicitly', () => {
  for (const camera of [
    { ...state.camera, position: [NaN, 0, 0] },
    { ...state.camera, near: -1 },
    { ...state.camera, far: 0 },
    { ...state.camera, target: state.camera.position },
  ])
    assert.throws(
      () => views.validateViewState({ ...state, camera }, 'view'),
      /camera/
    );
  assert.throws(
    () => views.validateViewState({ ...state, selection: null }, 'view'),
    /selection/
  );
  assert.throws(
    () => views.saveView('s', ' ', 'filters', { filters }, storage()),
    /name/
  );
  const s = storage();
  for (let i = 0; i < 20; i++)
    views.saveView('s', 'Filter ' + i, 'filters', { filters }, s);
  assert.throws(
    () => views.saveView('s', 'extra', 'filters', { filters }, s),
    /limit/
  );
  assert.throws(
    () =>
      views.saveView(
        's',
        'valid',
        'filters',
        { filters },
        {
          getItem: () => null,
          setItem() {
            throw Error('quota');
          },
        }
      ),
    /quota/
  );
  assert.throws(() => views.listViews('s', { getItem: () => '{invalid' }));
});
test('explorer restores exact filters and branch; rejects missing comparison before changing state', async () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
  global.document = dom.window.document;
  global.Option = dom.window.Option;
  global.localStorage = dom.window.localStorage;
  try {
    const { mountExplorer } = await import('../src/model-explorer.mjs');
    let matches;
    const catalog = {
      records: new Map([
        [2, { id: 2, name: 'wall', entity: 'IFCWALL', globalId: 'g2' }],
        [3, { id: 3, name: 'wall', entity: 'IFCWALL', globalId: 'g3' }],
        [
          10,
          {
            id: 10,
            name: 'Ground',
            entity: 'IFCBUILDINGSTOREY',
            spatial: true,
          },
        ],
      ]),
      children: new Map(),
      parents: new Map(),
      descendants: (id) => new Set([id, 2]),
    };
    const explorer = mountExplorer(
      document.getElementById('root'),
      catalog,
      { analysisId: 'a', ruleSummary: [] },
      (id) => ({ status: id === 2 ? 'Failed' : 'Passed', findings: [] }),
      {
        select() {},
        show() {},
        focus() {},
        onMatches: (list) => {
          matches = list;
        },
      }
    );
    explorer.restore({ ...filters, branchRoot: 10 });
    assert.deepEqual(
      matches.map((r) => r.id),
      [2]
    );
    assert.equal(explorer.capture().branchRoot, 10);
    const before = explorer.capture();
    assert.throws(
      () => explorer.restore({ ...filters, baseline: 'removed-analysis' }),
      /available/
    );
    assert.deepEqual(explorer.capture(), before);
    explorer.reset();
    assert.equal(explorer.capture().branchRoot, null);
    assert.equal(explorer.capture().query, '');
    explorer.dispose();
  } finally {
    dom.window.close();
    delete global.document;
    delete global.Option;
    delete global.localStorage;
  }
});
