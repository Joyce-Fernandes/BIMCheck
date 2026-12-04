const test = require('node:test'),
  assert = require('node:assert/strict');
const validation = (id) => ({
  status: id % 2 ? 'Failed' : 'Unchecked',
  findings: id % 2 ? [{ ruleId: 'material' }] : [],
});
const reader = {
  get: (id) => ({
    id,
    identity: { name: null, globalId: 'guid' + id },
    warnings: [],
    propertySets: [],
    quantities: [],
  }),
};

test('filtered export covers every match, retains null and reports partial reads', async () => {
  const { exportElementJSON } = await import('../src/json-export.mjs');
  const result = await exportElementJSON({
    records: [{ id: 1 }, { id: 3 }],
    reader: {
      get(id) {
        if (id === 3) throw Error('Read failed');
        return reader.get(id);
      },
    },
    validation,
    metadata: { filters: { status: 'Failed' } },
  });
  const json = JSON.parse(await result.blob.text());
  assert.deepEqual(
    json.elements.map((e) => e.id),
    [1, 3]
  );
  assert.equal(json.elements[0].name, null);
  assert.equal(json.elements[0].validation.status, 'Failed');
  assert.equal(json.elements[1].error, 'Read failed');
  assert.equal(json.incompleteElements, 1);
});
test('export cancellation stops reading; size limit stops oversized output', async () => {
  const { exportElementJSON } = await import('../src/json-export.mjs');
  const controller = new AbortController();
  let count = 0;
  await assert.rejects(
    exportElementJSON({
      records: Array.from({ length: 100 }, (_, id) => ({ id })),
      reader,
      validation,
      signal: controller.signal,
      onProgress() {
        count++;
      },
      yieldWork: async () => controller.abort(),
    }),
    { name: 'AbortError' }
  );
  assert.equal(count, 10);
  await assert.rejects(
    exportElementJSON({
      records: [{ id: 1 }],
      reader,
      validation,
      maxBytes: 10,
    }),
    /exceeds/
  );
});
test('table paginates, selects, follows external selection, filters, and clears selection', async () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<details id="table"></details>');
  global.document = dom.window.document;
  try {
    const { mountModelTable } = await import('../src/model-table.mjs');
    const records = Array.from({ length: 60 }, (_, i) => ({
      id: i + 1,
      name: i === 0 ? '<img src=x>' : 'Wall ' + i,
      entity: 'IFCWALL',
      globalId: 'g' + i,
    }));
    const root = document.getElementById('table');
    let selected;
    const table = mountModelTable(root, {
      reader,
      validation,
      result: {},
      catalog: { records: new Map(records.map((r) => [r.id, r])) },
      select: (id) => {
        selected = id;
        table.select(id);
      },
    });
    table.update(records, {});
    assert.equal(root.querySelectorAll('tbody tr').length, 25);
    assert.equal(root.querySelector('img'), null);
    root.querySelector('[data-table-element-id="1"]').click();
    assert.equal(selected, 1);
    table.select(59);
    assert(
      root.querySelector('[data-table-element-id="59"][aria-pressed="true"]')
    );
    table.update(records.slice(0, 3), { query: 'wall' });
    assert.match(
      root.querySelector('[data-role="selection"]').textContent,
      /outside/
    );
    assert.equal(root.querySelectorAll('tbody tr').length, 3);
    assert.match(
      root.querySelector('[data-action="filtered"]').textContent,
      /\(3\)/
    );
    table.select(undefined);
    assert(root.querySelector('[data-action="selected"]').disabled);
    table.update([], {});
    assert(root.querySelector('[data-action="filtered"]').disabled);
    table.dispose();
  } finally {
    delete global.document;
    dom.window.close();
  }
});
