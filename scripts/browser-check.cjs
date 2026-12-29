const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const env = { ...process.env };
const localCache = path.join(root, '.local/cypress');
if (!env.CYPRESS_CACHE_FOLDER && fs.existsSync(localCache)) env.CYPRESS_CACHE_FOLDER = localCache;
let server;
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`Browser check failed (${signal || code}).`)));
  });
}
function serverState() {
  return new Promise(resolve => {
    const req = http.get('http://localhost:3000/index.html', res => {
      let html = '';
      res.on('data', chunk => { html += chunk; });
      res.on('end', () => resolve(res.statusCode === 200 && html.includes('template=beta-feedback.yml') ? 'ready' : 'different'));
      res.on('error', () => resolve('unavailable'));
    });
    req.setTimeout(1500, () => req.destroy());
    req.on('error', () => resolve('unavailable'));
  });
}
async function main() {
  // Never skip Cypress verification or suppress browser exceptions.
  await run(['node_modules/cypress/bin/cypress', 'verify']);
  const initial = await serverState();
  if (initial === 'different') throw new Error('Port 3000 serves another or older application. Stop that server and retry.');
  if (initial !== 'ready') {
    server = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'inherit', windowsHide: true });
    let serverError;
    server.once('error', error => { serverError = error; });
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      if (serverError) throw serverError;
      if (server.exitCode !== null) throw new Error('Local server exited before becoming ready.');
      if (await serverState() === 'ready') { ready = true; break; }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    if (!ready) throw new Error('Local server did not become ready.');
  }
  await run(['node_modules/cypress/bin/cypress', 'run', '--config-file', 'cypress/inspector.config.cjs']);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => { if (server) server.kill(); });
