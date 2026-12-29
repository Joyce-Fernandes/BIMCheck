const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runMatrix } = require('../scripts/model-matrix.cjs');

test('matrix distinguishes verified results, mismatches, missing evidence and missing files', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'bimcheck-matrix-'));
  try {
    const file = path.resolve(__dirname, '../src/examples/valid_example.ifc');
    const manifest = path.join(folder, 'manifest.json');
    const output = path.join(folder, 'report.json');
    fs.writeFileSync(manifest, JSON.stringify({ models: [
      { id: 'verified', file, expected: { issues: 0 } },
      { id: 'incorrect', file, expected: { issues: 99 } },
      { id: 'no-independent-baseline', file },
      { id: 'missing', file: 'missing.ifc', expected: { issues: 0 } },
    ] }));
    assert.equal(runMatrix(manifest, output), false);
    const report = JSON.parse(fs.readFileSync(output));
    assert.deepEqual(report.rows.map(row => row.outcome), ['passed', 'failed', 'unverified', 'failed']);
    assert.deepEqual(report.rows[1].mismatch, ['issues']);
    assert(report.rows[3].observed.error);
    assert.equal(report.rows[0].observed.issues, 0);
    assert(report.rows[0].observed.peakProcessRssKiB > 0);
    fs.writeFileSync(manifest, JSON.stringify({ models: [{ id: 'verified', file, expected: { issues: 0 } }] }));
    assert.equal(runMatrix(manifest, output), true);
    fs.writeFileSync(manifest, '{"models":[]}');
    assert.throws(() => runMatrix(manifest, output), /non-empty/);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
