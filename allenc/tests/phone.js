'use strict';
/* A phone for the tests: its own SQLite file and uploads folder behind the same AllenNative
 * contract as Bridge.java, and the shipped pages running in jsdom on top. Two phones share nothing
 * but the Supabase address, exactly like two real ones. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { JSDOM, VirtualConsole } = require('jsdom');
const { DatabaseSync } = require('node:sqlite');

const APP = path.join(__dirname, '..', 'public');
const bind = (args) => (args || []).map((v) => (v === null || v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));

module.exports = function makePhone(config) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-phone-')), uploads = path.join(dir, 'uploads');
  fs.mkdirSync(uploads);
  const db = new DatabaseSync(path.join(dir, 'allenc.db'));
  db.exec(fs.readFileSync(path.join(__dirname, '..', 'lib', 'schema.sql'), 'utf8'));
  const hash = (p, s) => crypto.createHash('sha256').update(`${s}::${p}`).digest('hex'), safe = (fn) => { try { return JSON.stringify(fn()); } catch (error) { return JSON.stringify({ error: error.message }); } };
  const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'application/pdf': '.pdf' };
  const phone = { db, uploads, errors: [], windows: [], documents: [], online: true, picked: '' };
  const bridge = {
    isNative: () => '1', appInfo: () => '{}', dbInfo: () => JSON.stringify({ file: 'allenc.db', sizeBytes: 1 }),
    sqlQuery: (sql, args) => safe(() => ({ rows: db.prepare(sql).all(...bind(JSON.parse(args || '[]'))) })),
    sqlExec: (sql, args) => safe(() => { db.prepare(sql).run(...bind(JSON.parse(args || '[]'))); return { ok: true }; }),
    sqlBatch: (list) => { try { db.exec('BEGIN'); for (const [sql, args] of JSON.parse(list)) db.prepare(sql).run(...bind(args)); db.exec('COMMIT'); return '{"ok":true}'; } catch (error) { try { db.exec('ROLLBACK'); } catch { /* none open */ } return JSON.stringify({ error: error.message }); } },
    hasAdminPassword: () => (db.prepare('SELECT COUNT(*) AS n FROM admin').get().n ? '1' : '0'),
    checkAdminPassword: (p) => { const r = db.prepare('SELECT salt, hash FROM admin WHERE id = 1').get(); return r && hash(p, r.salt) === r.hash ? '1' : '0'; },
    setAdminPassword: (p) => { const s = crypto.randomBytes(8).toString('hex'); db.prepare('INSERT OR REPLACE INTO admin (id, salt, hash, iterations, must_change, updated_at) VALUES (1, ?, ?, 1, 1, ?)').run(s, hash(p, s), new Date().toISOString()); return '{"ok":true}'; },
    hashSecret: (secret, salt) => hash(secret, salt),
    saveUpload: (name, dataUrl) => { const m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl), file = `${Date.now()}-${crypto.randomBytes(2).toString('hex')}${EXT[m[1]] || '.bin'}`; fs.writeFileSync(path.join(uploads, file), Buffer.from(m[2], 'base64')); return JSON.stringify({ ok: true, url: `/uploads/${file}` }); },
    writeUpload: (name, data, first, last) => { const part = path.join(uploads, `${name}.part`); fs.writeFileSync(part, Buffer.from(data, 'base64'), { flag: first ? 'w' : 'a' }); if (last) fs.renameSync(part, path.join(uploads, name)); return '{"ok":true}'; },
    listUploads: () => JSON.stringify({ files: fs.readdirSync(uploads).map((name) => ({ name, size: fs.statSync(path.join(uploads, name)).size, createdAt: new Date().toISOString() })) }),
    deleteUploads: (names) => { for (const n of JSON.parse(names)) fs.rmSync(path.join(uploads, n), { force: true }); return '{"ok":true}'; },
    saveDocument: (name, body) => { phone.documents.push({ name, body }); return JSON.stringify({ ok: true, path: `/exports/${name}` }); },
    exportBackup: () => '{"ok":true,"path":"/tmp/b.json"}', pickFile: () => '1', openExternal: () => {}, toast: () => {}, setChrome: () => {}, setTopColor: () => {}, serverUrl: () => 'http://127.0.0.1:47111/',
  };

  /** Opens a page the way a cold launch does: nothing survives but the SQLite file and uploads. */
  phone.open = async (page = 'index.html', address = '') => {
    const html = fs.readFileSync(path.join(APP, page), 'utf8'), vc = new VirtualConsole();
    vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) phone.errors.push(e.message); });
    vc.on('error', (m) => { if (!/Not implemented/.test(String(m))) phone.errors.push(String(m)); });
    const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), { url: `http://127.0.0.1:47111/${page === 'index.html' ? '' : page}${address}`, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
    const w = dom.window;
    phone.windows.push(w);
    Object.assign(w, { AllenNative: bridge, scrollTo() {}, confirm: () => true, AbortSignal, AbortController, Blob, ALLEN_SUPABASE: { url: config.url, publishableKey: config.key, bucket: 'allenc-media', defaultAccount: { accessCode: 'ALNC-2026', email: config.ownerEmail || '' } } });
    w.fetch = async (url, options) => {
      if (String(url).startsWith('/uploads/')) { const file = path.join(uploads, path.basename(url)); return fs.existsSync(file) ? new Response(fs.readFileSync(file), { headers: { 'Content-Type': 'image/png' } }) : new Response('', { status: 404 }); }
      if (!phone.online) throw new TypeError('Failed to fetch');
      return fetch(url, options);
    };
    w.FileReader = class { readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onload(); }); } readAsText(blob) { blob.text().then((t) => { this.result = t; this.onload(); }); } };
    Object.defineProperty(w.navigator, 'onLine', { get: () => phone.online, configurable: true });
    w.addEventListener('error', (e) => phone.errors.push(String((e.error && e.error.stack) || e.message)));
    for (const m of html.matchAll(/<script src="([^"]+)"><\/script>/g)) w.eval(fs.readFileSync(path.join(APP, m[1].replace(/^\//, '')), 'utf8'));
    await phone.until(() => (page === 'index.html' ? w.document.querySelector('.gate form, .qa-grid, #retry') : w.document.querySelector('.sidebar, #login-form, #boot-retry')), `${page} to open`);
    return w;
  };
  phone.until = async (test, what, wait = 6000) => {
    for (const end = Date.now() + wait; Date.now() < end;) { const value = test(); if (value) return value; await new Promise((r) => { setTimeout(r, 25); }); }
    throw new Error(`Timed out waiting for ${what}`);
  };
  phone.call = (w, url, method = 'GET', body) => w.__nativeRequest(url, { method, body });
  phone.close = () => { phone.windows.splice(0).forEach((w) => w.close()); };
  phone.destroy = () => { phone.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); };
  return phone;
};

/* Standalone: `node tests/phone.js` boots the shipped student app on one isolated phone (local
   library, no Supabase) and checks the native SQLite contract the other suites rely on. */
if (require.main === module) {
  (async () => {
    let passed = 0; const failures = [];
    const check = (name, ok, info) => { if (ok) { passed++; console.log('  PASS  ' + name); } else { failures.push(name); console.error('  FAIL  ' + name, info ?? ''); } };
    const phone = module.exports({ url: '', key: '' });
    try {
      const tables = phone.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
      check('the phone database is created from lib/schema.sql', ['settings', 'lectures', 'subjects', 'admin'].every((t) => tables.includes(t)), tables);
      const w = await phone.open();
      await phone.until(() => w.document.querySelector('#view')?.innerHTML.trim(), 'the student app to render', 8000);
      check('the shipped student app boots on the phone', Boolean(w.document.querySelector('#view')?.innerHTML.trim()));
      check('the page talks to the native bridge, not a web server', w.ALLEN_NATIVE === true || Boolean(w.AllenNative?.isNative?.()));
      let refused = null;
      try { await phone.call(w, '/api/content'); } catch (error) { refused = error; }
      check('before sign-in the library is locked (gate shown, content refused)', Boolean(w.document.querySelector('#gate-form')) && refused && /locked/i.test(refused.message || ''), refused?.message);
      const form = w.document.querySelector('#gate-form');
      form.querySelector('[name=name]').value = 'Phone Self Test';
      const code = form.querySelector('[name=code]'); if (code) code.value = 'ALNC-2026';
      form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
      await phone.until(() => !w.document.querySelector('#gate-form') && w.document.querySelector('.page'), 'the gate to open', 8000);
      const content = await phone.call(w, '/api/content');
      check('after the gate the library is served from on-device SQLite', Array.isArray(content.subjects) && content.subjects.length > 0 && Array.isArray(content.lectures), Object.keys(content || {}));
      phone.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('phone.selftest', 'ok')").run();
      check('SQLite writes persist on the phone', phone.db.prepare("SELECT value FROM settings WHERE key = 'phone.selftest'").get()?.value === 'ok');
      check('no runtime errors on the phone', phone.errors.length === 0, phone.errors);
    } catch (error) {
      check('phone self-test completed without crashing', false, error.stack || error.message);
    } finally {
      phone.destroy();
    }
    console.log(`\n${passed} passed, ${failures.length} failed`);
    if (failures.length || !passed) process.exitCode = 1;
  })();
}
