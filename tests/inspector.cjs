const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  IFC = require('web-ifc');
const base = fs
  .readFileSync('src/examples/geometry_review.ifc', 'utf8')
  .replace(/\r\n/g, '\n');
const extra = `
#40=IFCWALLTYPE('0000000000000000000040',$,'Standard wall',$,$,(#45),$,$,$,.NOTDEFINED.);
#41=IFCRELDEFINESBYTYPE('0000000000000000000041',$,$,$,(#2),#40);
#42=IFCRELASSOCIATESMATERIAL('0000000000000000000042',$,$,$,(#40),#4);
#43=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI60'),$);
#44=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.F.),$);
#45=IFCPROPERTYSET('0000000000000000000045',$,'Pset_WallCommon',$,(#43,#44));
#46=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL(''),$);
#47=IFCPROPERTYSINGLEVALUE('ZeroValue',$,IFCREAL(0.),$);
#48=IFCPROPERTYSET('0000000000000000000048',$,'Pset_WallCommon',$,(#46,#47));
#49=IFCRELDEFINESBYPROPERTIES('0000000000000000000049',$,$,$,(#2),#48);
#50=IFCQUANTITYLENGTH('Height',$,$,3.,$);
#51=IFCELEMENTQUANTITY('0000000000000000000051',$,'BaseQuantities',$,$,(#50));
#52=IFCRELDEFINESBYPROPERTIES('0000000000000000000052',$,$,$,(#2),#51);
#53=IFCCLASSIFICATION($,$,$,'Example system',$,$,$);
#54=IFCCLASSIFICATIONREFERENCE($,'A01','Walls',#53,$,$);
#55=IFCRELASSOCIATESCLASSIFICATION('0000000000000000000055',$,$,$,(#40),#54);
#56=IFCDOOR('0000000000000000000056',$,'Unchecked door',$,$,#20,#30,$,2.,1.,.DOOR.,.NOTDEFINED.,$);
#57=IFCWALL('0000000000000000000057',$,'Data only wall',$,$,$,$,$,.NOTDEFINED.);
#58=IFCRELAGGREGATES('0000000000000000000058',$,$,$,#57,(#56));
`;
let api, reader, model, select, index, validate;
const bytes = new Uint8Array(
  Buffer.from(base.replace('ENDSEC;\nEND-ISO', extra + '\nENDSEC;\nEND-ISO'))
);
test.before(async () => {
  api = new IFC.IfcAPI();
  await api.Init();
  model = api.OpenModel(bytes);
  reader = await (
    await import('../src/ifc-properties.mjs')
  ).createPropertyReader(api, model, IFC);
  select = await import('../src/inspector-selection.mjs');
  validate = (await import('../src/validator.mjs')).validateModel;
});
test.after(() => {
  reader?.clear();
  api.CloseModel(model);
});
test('real IFC retains direct and type properties, including false, zero and empty values', () => {
  const data = reader.get(2);
  assert.equal(data.entity, 'IFCWALL');
  assert.equal(data.globalId, '0000000000000000000002');
  const direct = data.propertySets.find((s) => s.origin === 'Element'),
    type = data.propertySets.find((s) => s.origin.startsWith('Type'));
  assert.equal(
    direct.rows.find((p) => p.name === 'FireRating').value,
    'Not provided'
  );
  assert.equal(direct.rows.find((p) => p.name === 'ZeroValue').value, '0');
  assert.equal(type.rows.find((p) => p.name === 'FireRating').value, 'EI60');
  assert.match(
    type.rows.find((p) => p.name === 'IsExternal').value,
    /false|F/i
  );
});
test('materials and classification system are inherited explicitly; quantities use project units', () => {
  const data = reader.get(2);
  assert(
    data.materials.some(
      (m) => m.name === 'Concrete' && m.origin.startsWith('Type')
    )
  );
  assert(data.classifications.some((c) => c.value === 'A01'));
  assert(data.classifications.some((c) => c.name === 'Example system'));
  assert.match(data.quantities[0].rows[0].value, /3.*METRE.*project/);
  assert.equal(reader.get(56).materials.length, 0);
});

test('JSON export retains real IFC typed values, inheritance, units and validation', async () => {
  const { exportElementJSON } = await import('../src/json-export.mjs');
  const result = validate(api, bytes, IFC, {
    material: true,
    fireRating: true,
  });
  const { blob } = await exportElementJSON({
    records: [{ id: 2 }],
    reader,
    validation: select.createValidationIndex(result),
    metadata: { scope: 'selected' },
  });
  const data = JSON.parse(await blob.text()).elements[0];
  const direct = data.propertySets.find((s) => s.origin === 'Element');
  const inherited = data.propertySets.find((s) => s.origin.startsWith('Type'));
  assert.equal(
    direct.rows.find((p) => p.name === 'ZeroValue').data.NominalValue,
    0
  );
  assert.equal(
    inherited.rows.find((p) => p.name === 'IsExternal').data.NominalValue,
    false
  );
  assert.equal(
    direct.rows.find((p) => p.name === 'FireRating').data.NominalValue,
    ''
  );
  assert.equal(data.quantities[0].rows[0].data.LengthValue, 3);
  assert.match(data.quantities[0].rows[0].unit, /METRE/);
  assert.equal(data.validation.status, 'Failed');
  assert.equal(data.globalId, '0000000000000000000002');
});
test('selection supports passed and unchecked elements but rejects mismatched identity and rule', () => {
  const result = validate(api, bytes, IFC, {
    material: true,
    fireRating: true,
  });
  assert.equal(
    select.resolveSelection(api, model, result, 56).issue,
    undefined
  );
  assert.throws(() =>
    select.resolveSelection(api, model, result, 2, 'classification')
  );
  assert.throws(() =>
    select.resolveSelection(
      api,
      model,
      { ...result, elements: [{ id: 2, globalId: 'wrong' }] },
      2
    )
  );
  assert.throws(() => select.resolveSelection(api, model, result, 4));
  assert.throws(() => select.resolveSelection(api, model, result, NaN));
});
test('validation synchronization never treats an unchecked child as its checked parent', () => {
  const result = validate(api, bytes, IFC, {
    material: true,
    fireRating: true,
  });
  index = select.createValidationIndex(result);
  assert.equal(index(2).status, 'Failed');
  assert.equal(
    index(2).checks.find((c) => c.id === 'material').status,
    'Passed'
  );
  assert.equal(index(2).findings[0].ruleId, 'fireRating');
  assert.equal(index(56).status, 'Unchecked');
  assert.equal(index(56).checks.length, 0);
  assert.deepEqual([...reader.geometryIds(57)], [57, 56]);
  assert.equal(
    select.createValidationIndex(validate(api, bytes, IFC))(3).status,
    'Passed'
  );
  assert.equal(
    select.createValidationIndex({ issues: [] })(3).status,
    'Unchecked'
  );
});
test('pointer selection distinguishes clicks, orbit drags, secondary buttons and pointer IDs', () => {
  const start = { button: 0, pointerId: 1, clientX: 100, clientY: 100 };
  assert(select.isSelectionClick(start, { ...start, clientX: 102 }));
  assert(!select.isSelectionClick(start, { ...start, clientX: 120 }));
  assert(!select.isSelectionClick(start, { ...start, button: 2 }));
  assert(!select.isSelectionClick(start, { ...start, pointerId: 2 }));
  assert(!select.isSelectionClick(null, start));
});
test('repeated property requests reuse cached data', async () => {
  let reads = 0;
  const original = api.GetLine.bind(api);
  api.GetLine = (...args) => {
    reads++;
    return original(...args);
  };
  const cached = reader.get(2);
  const before = reads;
  assert.equal(reader.get(2), cached);
  assert.equal(reads, before);
  api.GetLine = original;
});

test('cache evicts older selections without discarding relationship indexes', async () => {
  const walls = Array.from(
    { length: 25 },
    (_, i) =>
      `#${100 + i}=IFCWALL('0000000000000000000${100 + i}',$,'Wall ${i}',$,$,$,$,$,.NOTDEFINED.);`
  ).join('\n');
  const m = api.OpenModel(
    new Uint8Array(
      Buffer.from(
        base.replace('ENDSEC;\nEND-ISO', walls + '\nENDSEC;\nEND-ISO')
      )
    )
  );
  const r = await (
    await import('../src/ifc-properties.mjs')
  ).createPropertyReader(api, m, IFC);
  try {
    const first = r.get(3);
    for (let id = 100; id < 125; id++) r.get(id);
    assert.notEqual(r.get(3), first);
    assert.equal(r.get(3).materials[0].name, 'Concrete');
  } finally {
    r.clear();
    api.CloseModel(m);
  }
});

test('IFC2x3 reads ItemReference classification and explicit quantity units', async () => {
  const source = base
    .replace("('IFC4')", "('IFC2X3')")
    .replaceAll(', .NOTDEFINED.', '')
    .replaceAll(',$,.NOTDEFINED.);', ',$);')
    .replace("IFCMATERIAL('Concrete',$,$)", "IFCMATERIAL('Concrete')");
  const added = `#60=IFCCLASSIFICATIONREFERENCE($,'A01','Walls',$);
#61=IFCRELASSOCIATESCLASSIFICATION('0000000000000000000061',$,$,$,(#2),#60);
#62=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#63=IFCQUANTITYLENGTH('Height',$,#62,3000.);
#64=IFCELEMENTQUANTITY('0000000000000000000064',$,'BaseQuantities',$,$,(#63));
#65=IFCRELDEFINESBYPROPERTIES('0000000000000000000065',$,$,$,(#2),#64);`;
  const m = api.OpenModel(
    new Uint8Array(
      Buffer.from(
        source.replace('ENDSEC;\nEND-ISO', added + '\nENDSEC;\nEND-ISO')
      )
    )
  );
  const r = await (
    await import('../src/ifc-properties.mjs')
  ).createPropertyReader(api, m, IFC);
  try {
    const data = r.get(2);
    assert.equal(data.classifications[0].value, 'A01');
    assert.match(data.quantities[0].rows[0].value, /3000.*MILLIMETRE/);
  } finally {
    r.clear();
    api.CloseModel(m);
  }
});

test('panel renders untrusted IFC strings as text and finding buttons select their own rule', async () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<main id="panel"></main>');
  global.document = dom.window.document;
  const { renderProperties } = await import('../src/property-panel.mjs');
  const root = document.getElementById('panel');
  let clicked;
  const data = { ...reader.get(2), name: '<img src=x onerror=alert(1)>' };
  renderProperties(root, data, index(2), (issue) => {
    clicked = issue;
  });
  assert.equal(root.querySelector('img'), null);
  assert(root.textContent.includes(data.name));
  root.querySelector('.finding-link').click();
  assert.equal(clicked.ruleId, 'fireRating');
  assert(root.textContent.includes('Required information missing'));
  delete global.document;
  dom.window.close();
});
