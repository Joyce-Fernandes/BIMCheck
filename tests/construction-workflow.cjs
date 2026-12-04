const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  IFC = require('web-ifc');
const base = fs
  .readFileSync('src/examples/geometry_review.ifc', 'utf8')
  .replace(/\r\n/g, '\n');
const added = `
#60=IFCBUILDING('0000000000000000000060',$,'Building A',$,$,$,$,$,.ELEMENT.,$,$,$);
#61=IFCBUILDINGSTOREY('0000000000000000000061',$,'Ground floor',$,$,$,$,$,.ELEMENT.,0.);
#62=IFCRELAGGREGATES('0000000000000000000062',$,$,$,#1,(#60));
#63=IFCRELAGGREGATES('0000000000000000000063',$,$,$,#60,(#61));
#64=IFCRELCONTAINEDINSPATIALSTRUCTURE('0000000000000000000064',$,$,$,(#2,#3,#70),#61);
#70=IFCDOOR('0000000000000000000070',$,'Door A',$,$,#20,#30,$,2.,1.,.DOOR.,.NOTDEFINED.,$);
#71=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI30'),$);
#72=IFCPROPERTYSET('0000000000000000000072',$,'Pset_DoorCommon',$,(#71));
#73=IFCRELDEFINESBYPROPERTIES('0000000000000000000073',$,$,$,(#70),#72);
#80=IFCWALLTYPE('0000000000000000000080',$,'Wall type',$,$,(#82),$,$,$,.NOTDEFINED.);
#81=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI60'),$);
#82=IFCPROPERTYSET('0000000000000000000082',$,'Pset_WallCommon',$,(#81));
#83=IFCRELDEFINESBYTYPE('0000000000000000000083',$,$,$,(#2),#80);
`;
const bytes = (extra) =>
  new Uint8Array(
    Buffer.from(
      base.replace('ENDSEC;\nEND-ISO', added + extra + '\nENDSEC;\nEND-ISO')
    )
  );
const wall = {
  id: 'wall-fire',
  entity: 'IFCWALL',
  pset: 'Pset_WallCommon',
  property: 'FireRating',
  required: true,
  allowed: ['EI60'],
};
const door = {
  id: 'door-fire',
  entity: 'IFCDOOR',
  pset: 'Pset_DoorCommon',
  property: 'FireRating',
  required: true,
  allowed: ['EI60'],
};
let api, validate, rules, explorer, selection, report;
test.before(async () => {
  api = new IFC.IfcAPI();
  await api.Init();
  validate = (await import('../src/validator.mjs')).validateModel;
  rules = await import('../src/project-rules.mjs');
  explorer = await import('../src/model-explorer.mjs');
  selection = await import('../src/inspector-selection.mjs');
  report = await import('../src/review-report.mjs');
});
test('project-only checks target categories, retain inherited values and record applicable rules', () => {
  const r = validate(api, bytes(''), IFC, { customRules: [wall, door] });
  assert.equal(r.checkedElements, 3);
  assert.equal(r.checkedWalls, 2);
  assert.deepEqual(
    r.issues.map((i) => i.id).sort((a, b) => a - b),
    [3, 70]
  );
  const state = selection.createValidationIndex(r);
  assert.equal(state(2).status, 'Passed');
  assert.equal(state(70).checks.length, 1);
  assert.equal(state(70).checks[0].id, 'project:door-fire');
  assert.equal(
    state(70).findings[0].description.includes('allowed list'),
    true
  );
});
test('empty direct property takes precedence over a valid inherited property', () => {
  const extra = `#90=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL(''),$);
#91=IFCPROPERTYSET('0000000000000000000091',$,'Pset_WallCommon',$,(#90));
#92=IFCRELDEFINESBYPROPERTIES('0000000000000000000092',$,$,$,(#2),#91);`;
  const r = validate(api, bytes(extra), IFC, { customRules: [wall] });
  assert(r.issues.some((i) => i.id === 2));
});
test('optional absent values, zero and false do not become false missing-property failures', () => {
  assert.equal(
    rules.checkProperty({ found: false }, { ...wall, required: false }),
    null
  );
  assert.equal(
    rules.checkProperty({ found: true, value: 0 }, { ...wall, allowed: ['0'] }),
    null
  );
  assert.equal(
    rules.checkProperty(
      { found: true, value: false },
      { ...wall, allowed: ['false'] }
    ),
    null
  );
  assert(
    rules.checkProperty(
      { found: true, unsupported: true },
      { ...wall, required: false }
    )
  );
  assert(rules.checkProperty({ found: true, value: 'ei60' }, wall));
});
test('invalid configurations fail, and comparison fingerprints include required values', () => {
  assert.throws(() =>
    rules.normalizeRequirements([{ ...wall, entity: 'IFCUNKNOWN' }])
  );
  assert.throws(() => rules.normalizeRequirements([wall, wall]));
  assert.throws(() =>
    rules.normalizeRequirements([{ ...wall, required: false, allowed: [] }])
  );
  const a = validate(api, bytes(''), IFC, { customRules: [wall, door] }),
    b = validate(api, bytes(''), IFC, { customRules: [door, wall] });
  assert.equal(a.rulesFingerprint, b.rulesFingerprint);
  const c = validate(api, bytes(''), IFC, {
    customRules: [{ ...wall, allowed: ['EI30'] }, door],
  });
  assert.throws(() => explorer.visualComparison(a, c));
});
test('category without elements is not applicable rather than a passing check', () => {
  const r = validate(api, bytes(''), IFC, {
    customRules: [{ ...wall, entity: 'IFCWINDOW' }],
  });
  assert.equal(r.status, 'not-applicable');
  assert.equal(r.ruleSummary[0].checked, 0);
});
test('catalog reconstructs project/building/storey containment and search intersects filters', async () => {
  const model = api.OpenModel(bytes(''));
  try {
    const catalog = await explorer.buildModelCatalog(api, model, IFC);
    assert(catalog.children.get(1).has(60));
    assert(catalog.children.get(60).has(61));
    assert(catalog.children.get(61).has(70));
    assert(catalog.descendants(60).has(2));
    assert.equal(catalog.records.get(70).entity, 'IFCDOOR');
    const validation = selection.createValidationIndex(
      validate(api, bytes(''), IFC, { material: true, customRules: [door] })
    );
    assert.deepEqual(
      explorer
        .filterElements(catalog.records, validation, {
          query: 'door a',
          status: 'Failed',
          entity: 'IFCDOOR',
        })
        .map((e) => e.id),
      [70]
    );
    assert.equal(
      explorer.filterElements(catalog.records, validation, { query: 'missing' })
        .length,
      0
    );
    assert.deepEqual(
      explorer
        .filterElements(catalog.records, validation, {
          query: '0000000000000000000003',
          status: 'Passed',
        })
        .map((e) => e.id),
      [3]
    );
    assert.equal(
      explorer.filterElements(catalog.records, validation, {
        scope: new Set([2]),
        rule: 'project:door-fire',
      }).length,
      0
    );
  } finally {
    api.CloseModel(model);
  }
});
test('cyclic spatial references terminate without losing element discovery', async () => {
  const model = api.OpenModel(
    bytes("#99=IFCRELAGGREGATES('0000000000000000000099',$,$,$,#61,(#60));")
  );
  try {
    const c = await explorer.buildModelCatalog(api, model, IFC);
    assert.equal(c.descendants(60).size, 5);
  } finally {
    api.CloseModel(model);
  }
});
test('visual comparison remaps resolved GlobalIds to current Express IDs', () => {
  const old = {
    rulesFingerprint: 'same',
    elements: [
      { id: 2, globalId: 'a' },
      { id: 3, globalId: 'b' },
    ],
    issues: [
      { id: 2, globalId: 'a', ruleId: 'material' },
      { id: 3, globalId: 'b', ruleId: 'material' },
    ],
  };
  const current = {
    rulesFingerprint: 'same',
    elements: [
      { id: 99, globalId: 'a' },
      { id: 100, globalId: 'b' },
      { id: 101, globalId: 'c' },
    ],
    issues: [
      { id: 100, globalId: 'b', ruleId: 'material' },
      { id: 101, globalId: 'c', ruleId: 'material' },
    ],
  };
  const view = explorer.visualComparison(old, current);
  assert(view.byId.get(99).has('resolved'));
  assert(view.byId.get(100).has('persisting'));
  assert(view.byId.get(101).has('new'));
  assert(!view.byId.has(2));
  const ambiguous = explorer.visualComparison(old, {
    ...current,
    elements: [...current.elements, { id: 102, globalId: 'a' }],
  });
  assert(!ambiguous.byId.has(99));
  assert(ambiguous.diff.unmatched.length);
});
test('report includes actual rule counts, requirements, comments and safe text', async () => {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<main></main>');
  global.document = dom.window.document;
  const result = {
    ...validate(api, bytes(''), IFC, { customRules: [door] }),
    analysisId: 'report-test',
    fileName: '<script>bad</script>',
    projectName: 'Project A',
  };
  const storage = {
    getItem: () =>
      JSON.stringify({
        status: 'In review',
        text: 'Please review\nnext delivery',
        assignee: 'Architect',
      }),
  };
  const data = report.reportData(result, storage);
  assert.equal(data.checked, 1);
  assert.equal(data.findings[0].note.assignee, 'Architect');
  const root = document.querySelector('main');
  const cleanup = await report.renderReport(
    root,
    result,
    storage,
    async () => null
  );
  assert.equal(root.querySelector('script'), null);
  assert(root.textContent.includes(result.fileName));
  assert(root.textContent.includes('EI60'));
  assert(root.textContent.includes('Please review'));
  assert(root.textContent.includes('No snapshot saved'));
  cleanup();
  dom.window.close();
  delete global.document;
});

test('a rule no longer applicable is not reported as resolved', () => {
  const before = {
    rulesFingerprint: 'same',
    elements: [{ id: 2, globalId: 'a', checkedRules: ['project:wall'] }],
    issues: [{ id: 2, globalId: 'a', ruleId: 'project:wall' }],
  };
  const after = {
    rulesFingerprint: 'same',
    elements: [{ id: 99, globalId: 'a', checkedRules: ['project:door'] }],
    issues: [],
  };
  const result = explorer.visualComparison(before, after);
  assert.equal(result.diff.resolved.length, 0);
  assert.equal(result.diff.unmatched.length, 1);
  assert.equal(result.byId.size, 0);
});

test('review metadata persists without changing executable comparison rules', async () => {
  const original = validate(api, bytes(''), IFC, { customRules: [door] });
  const described = validate(api, bytes(''), IFC, {
    deliveryPurpose: 'Architecture delivery for coordination',
    customRules: [
      {
        ...door,
        source: 'Project brief section 2',
        rationale: 'Required for coordination',
        priority: 'High',
      },
    ],
  });
  assert.equal(original.rulesFingerprint, described.rulesFingerprint);
  assert.equal(described.customRules[0].source, 'Project brief section 2');
  assert.equal(described.ruleSummary[0].priority, 'High');
  assert.equal(
    described.deliveryPurpose,
    'Architecture delivery for coordination'
  );
  const finding = described.issues.find((i) => i.id === 70);
  assert.equal(finding.evidence.actual, 'EI30');
  assert.equal(finding.evidence.origin, 'Element');
  assert.match(finding.evidence.expected, /EI60/);
});
test('evidence distinguishes inherited values, missing data and empty direct overrides', () => {
  const inherited = validate(api, bytes(''), IFC, {
    customRules: [{ ...wall, allowed: ['EI90'] }],
  });
  assert.equal(
    inherited.issues.find((i) => i.id === 2).evidence.origin,
    'Type'
  );
  assert.equal(
    inherited.issues.find((i) => i.id === 2).evidence.actual,
    'EI60'
  );
  assert.equal(
    inherited.issues.find((i) => i.id === 3).evidence.origin,
    'Not found'
  );
  const extra = `#90=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL(''),$);
#91=IFCPROPERTYSET('0000000000000000000091',$,'Pset_WallCommon',$,(#90));
#92=IFCRELDEFINESBYPROPERTIES('0000000000000000000092',$,$,$,(#2),#91);`;
  const direct = validate(api, bytes(extra), IFC, {
    customRules: [wall],
  }).issues.find((i) => i.id === 2);
  assert.equal(direct.evidence.origin, 'Element');
  assert.equal(direct.evidence.actual, 'Not provided');
});
test('delivery groups order user priorities and distinguish not-applicable from passed', async () => {
  const { deliveryGroups, renderDeliveryReview } = await import(
    '../src/delivery-review.mjs'
  );
  const result = {
    issues: [{ id: 2, element: 'Wall', ruleId: 'a', description: 'Missing' }],
    ruleSummary: [
      { id: 'a', label: 'Normal', checked: 1, failed: 1, priority: 'Normal' },
      { id: 'b', label: 'High', checked: 0, failed: 0, priority: 'High' },
    ],
    customRules: [],
  };
  const groups = deliveryGroups(result);
  assert.equal(groups[0].id, 'b');
  assert.equal(groups[0].state, 'Not applicable');
  assert.equal(groups[1].findings.length, 1);
  const { JSDOM } = require('jsdom');
  global.document = new JSDOM('').window.document;
  const root = document.createElement('section');
  renderDeliveryReview(root, result);
  assert.match(
    root.textContent,
    /Other categories and properties remain unchecked/
  );
  assert.match(root.textContent, /No applicable elements were checked/);
  delete global.document;
});

test('validation retains compact IFC category and spatial identity for grouping',()=>{
 const result=validate(api,bytes(''),IFC,{customRules:[door]});
 const issue=result.issues.find(i=>i.id===70);
 assert.equal(issue.entity,'IFCDOOR');
 assert.deepEqual(issue.storeys,[{id:61,name:'Ground floor'}]);
});
