'use strict';
/* Runs a browser check against its own fresh server.js and throwaway database:
 *   node tools/with-server.js verify-blueprint.js [shots dir] */
const { spawn } = require('child_process'), fs = require('fs'), net = require('net'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..'), [tool, ...rest] = process.argv.slice(2);
if (!tool) { console.error('Name a script in tools/.'); process.exit(2); }
(async () => {
  const port = await new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-check-')), base = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, SUPABASE_URL: '', HOST: '127.0.0.1', PORT: String(port), ALLENC_DB: path.join(dir, 'library.db'), SESSION_SECRET: 'check-only' } });
  let code = 1;
  try {
    let up = false;
    for (let i = 0; i < 80 && !up; i++) { up = await fetch(base + '/api/health').then(r => r.ok, () => false); if (!up) await new Promise(r => setTimeout(r, 100)); }
    if (!up) throw new Error('server.js did not start');
    code = await new Promise(r => spawn(process.execPath, [path.join(__dirname, path.basename(tool)), ...rest], { stdio: 'inherit', env: { ...process.env, PREVIEW_BASE: base } }).on('exit', c => r(c ?? 1)));
  } finally { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
  process.exitCode = code;
})().catch(e => { console.error(e); process.exitCode = 1; });
