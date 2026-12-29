const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Run each parser in a fresh process so one model cannot contaminate the next.
async function checkFile(file, rules) {
  const IFC = require('web-ifc');
  const { validateModel } = await import('../src/validator.mjs');
  const { validateUpload } = await import('../src/limits.mjs');
  validateUpload({ name: file, size: fs.statSync(file).size });
  const api = new IFC.IfcAPI();
  await api.Init();
  const started = performance.now();
  const result = validateModel(api, new Uint8Array(fs.readFileSync(file)), IFC, rules);
  return {
    totalElements: result.totalElements, checkedWalls: result.checkedWalls,
    issues: result.issues.length, status: result.status,
    elapsedMs: Math.round(performance.now() - started),
    peakProcessRssKiB: process.resourceUsage().maxRSS,
  };
}

function runMatrix(manifestPath, outputPath) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(manifest.models) || !manifest.models.length) throw new Error('Provide a non-empty models array.');
  const rows = manifest.models.map(entry => {
    if (!entry.id || !entry.file) throw new Error('Each model needs an id and file.');
    const file = path.resolve(path.dirname(manifestPath), entry.file);
    const child = spawnSync(process.execPath, [__filename, '--worker', file, JSON.stringify(entry.rules || { material: true })], {
      encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024,
    });
    const line = (child.stdout || '').split('\n').findLast(value => value.startsWith('MATRIX_RESULT:'));
    let observed;
    try { observed = line ? JSON.parse(line.slice(14)) : { error: 'Worker returned no result.' }; }
    catch { observed = { error: 'Worker returned an unreadable result.' }; }
    if (child.error || child.status !== 0) {
      observed.error ||= child.error?.code || `Worker exited ${child.status}, signal ${child.signal}`;
    }
    const expected = entry.expected || {};
    const mismatch = Object.entries(expected).filter(([key, value]) => observed[key] !== value).map(([key]) => key);
    const hasExpectation = Object.keys(expected).length > 0;
    const passed = !observed.error && hasExpectation && mismatch.length === 0;
    return { id: entry.id, source: entry.source || 'Unspecified', kind: entry.kind || 'Unclassified',
      bytes: fs.existsSync(file) ? fs.statSync(file).size : null,
      rules: entry.rules || { material: true }, expected, observed,
      outcome: observed.error || mismatch.length ? 'failed' : passed ? 'passed' : 'unverified', mismatch };
  });
  const report = { generatedAt: new Date().toISOString(), node: process.version,
    platform: process.platform, scope: 'Node IFC information validation only; not browser, geometry or cross-tool certification.', rows };
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
  for (const row of rows) console.log(`${row.outcome.toUpperCase()} ${row.id}`);
  return rows.every(row => row.outcome === 'passed');
}

if (require.main === module) {
  if (process.argv[2] === '--worker') {
    checkFile(process.argv[3], JSON.parse(process.argv[4])).then(
      result => console.log('MATRIX_RESULT:' + JSON.stringify(result)),
      error => { console.log('MATRIX_RESULT:' + JSON.stringify({ error: error.message })); process.exitCode = 1; }
    );
  } else {
    try {
      const root = path.resolve(__dirname, '..');
      const manifest = path.resolve(process.argv[2] || path.join(root, 'tests/model-matrix.json'));
      const output = path.resolve(process.argv[3] || path.join(root, 'output/quality/model-matrix.json'));
      if (!runMatrix(manifest, output)) process.exitCode = 1;
    } catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
module.exports = { runMatrix };
