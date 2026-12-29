const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const tests = [
  'real-validation', 'geometry-review', 'reviews', 'project-workflow',
  'large-analysis', 'bcf', 'inspector', 'construction-workflow',
  'model-data', 'review-backup', 'saved-views', 'section-cuts',
  'measurements', 'report', 'finding-groups', 'model-matrix-runner',
].map(name => `tests/${name}.cjs`);

// Run both checks even when one fails. Reports remain on the execution host.
let failed = false;
for (const args of [
  ['scripts/model-matrix.cjs'],
  ['--test', '--test-concurrency=1', ...tests],
]) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.error || result.status !== 0) failed = true;
}
process.exitCode = failed ? 1 : 0;
