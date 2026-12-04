const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');

test('report summary counts distinct elements and human review states separately', async () => {
  const { reportData, reportSummary } = await import('../src/review-report.mjs');
  const result = { analysisId: 'report', issues: [{ id: 2 }, { id: 2, ruleId: 'fireRating' }, { id: 3 }] };
  let call = 0;
  const storage = { getItem() {
    call++;
    if (call === 3) throw new Error('Unavailable storage');
    return JSON.stringify({ status: call === 1 ? 'Resolved' : 'In review', assignee: call === 1 ? 'Architect' : '', text: '' });
  } };
  const data = reportData(result, storage);
  assert.deepEqual(reportSummary(data), { affected: 2, unassigned: 2, statuses: { Open: 0, 'In review': 1, Resolved: 1, Unavailable: 1 } });
  assert.equal(result.issues.length, 3);
});

test('report safely renders cover details and distinguishes unchecked from passed', async () => {
  const { renderReport } = await import('../src/review-report.mjs');
  const dom = new JSDOM('');
  global.document = dom.window.document;
  try {
    const root = document.createElement('main');
    const result = { analysisId: 'report', fileName: 'model.ifc', totalElements: 10, checkedElements: 0, issues: [], ruleSummary: [] };
    await renderReport(root, result, { getItem: () => null }, async () => null, { preparedBy: '<img src=x onerror=alert(1)>', reference: 'QA-001' });
    assert.equal(root.querySelector('img'), null);
    assert.match(root.textContent, /<img src=x onerror=alert\(1\)>/);
    assert.match(root.textContent, /QA-001/);
    assert.match(root.textContent, /cannot be interpreted as a passing assessment/);
    assert.equal(root.querySelectorAll('.report-section').length, 3);
    result.checkedElements = 10;
    await renderReport(root, result, { getItem: () => null }, async () => null);
    assert.match(root.textContent, /No findings in selected checks/);
    assert.doesNotMatch(root.textContent, /cannot be interpreted as a passing/);
  } finally { delete global.document; dom.window.close(); }
});

test('report preserves full comments and explicitly reports omitted snapshots', async () => {
  const { renderReport } = await import('../src/review-report.mjs');
  const dom = new JSDOM('');
  global.document = dom.window.document;
  try {
    const root = document.createElement('main');
    const comment = 'Review this information.\n'.repeat(200);
    const result = { analysisId: 'report', totalElements: 1, checkedElements: 1, issues: [{ id: 2, element: 'Wall', description: 'Missing material' }] };
    await renderReport(root, result, { getItem: () => JSON.stringify({ status: 'Open', text: comment }) }, async () => ({ size: 33 * 1024 * 1024 }));
    assert.equal(root.querySelector('.comment').textContent, comment);
    assert.match(root.textContent, /Snapshot omitted/);
    assert.match(root.textContent, /1 omitted due to image budget/);
    assert.match(root.textContent, /ResponsibleUnassigned/);
  } finally { delete global.document; dom.window.close(); }
});
