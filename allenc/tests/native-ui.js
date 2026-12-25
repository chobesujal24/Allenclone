/* Runs the shipped web app the way the APK does: scripts from public/, plus the
 * AllenNative bridge backed by a real SQLite database. Catches native-path
 * runtime errors and checks the settings → admin panel flow. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { JSDOM, VirtualConsole } = require('jsdom');
const { DatabaseSync } = require('node:sqlite');

const APP = require('path').join(__dirname, '..', 'public');
const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-up2-'));
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'allen-db2-')), 'allenc.db');
const db = new DatabaseSync(dbFile);
db.exec(fs.readFileSync(path.join(__dirname, '..', 'lib', 'schema.sql'), 'utf8'));

let pass = 0;
const fails = [];
const errors = [];
function check(name, condition, extra) {
  if (condition) { pass += 1; console.log('  PASS  ' + name); }
  else { fails.push(name); console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}

function bind(args) {
  return (args || []).map((v) => (v === null || v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
}
const hash = (p, s) => crypto.createHash('sha256').update(s + '::' + p).digest('hex');

function makeBridge() {
  return {
    isNative: () => '1',
    appInfo: () => JSON.stringify({ versionName: '1.1.0', versionCode: 2, android: '14', device: 'test' }),
    dbInfo: () => JSON.stringify({ file: dbFile, sizeBytes: fs.statSync(dbFile).size }),
    exportBackup: () => JSON.stringify({ ok: true, path: '/tmp/backup.json' }),
    sqlQuery: (sql, argsJson) => {
      try { return JSON.stringify({ rows: db.prepare(sql).all(...bind(JSON.parse(argsJson || '[]'))) }); }
      catch (err) { return JSON.stringify({ error: err.message }); }
    },
    sqlExec: (sql, argsJson) => {
      try { db.prepare(sql).run(...bind(JSON.parse(argsJson || '[]'))); return JSON.stringify({ ok: true }); }
      catch (err) { return JSON.stringify({ error: err.message }); }
    },
    sqlBatch: (json) => {
      try {
        db.exec('BEGIN');
        for (const pair of JSON.parse(json)) db.prepare(pair[0]).run(...bind(pair[1]));
        db.exec('COMMIT');
        return JSON.stringify({ ok: true });
      } catch (err) { try { db.exec('ROLLBACK'); } catch (e) {} return JSON.stringify({ error: err.message }); }
    },
    hasAdminPassword: () => (db.prepare('SELECT COUNT(*) AS n FROM admin').get().n > 0 ? '1' : '0'),
    checkAdminPassword: (pwd) => {
      const row = db.prepare('SELECT salt, hash FROM admin WHERE id = 1').get();
      return row && hash(pwd, row.salt) === row.hash ? '1' : '0';
    },
    setAdminPassword: (pwd) => {
      const salt = crypto.randomBytes(8).toString('hex');
      db.prepare('INSERT OR REPLACE INTO admin (id, salt, hash, iterations, must_change, updated_at) VALUES (1, ?, ?, ?, 1, ?)')
        .run(salt, hash(pwd, salt), 1000, new Date().toISOString());
      return JSON.stringify({ ok: true });
    },
    saveUpload: () => JSON.stringify({ ok: true, url: '/uploads/x.png', size: 8 }),
    pickFile: () => '1',
    openExternal: () => {},
    toast: () => {},
    serverUrl: () => 'http://127.0.0.1:4010/',
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errors.push('jsdomError: ' + e.message); });
vc.on('error', (m) => { if (!/Not implemented/.test(String(m))) errors.push('console.error: ' + m); });

function scriptTags(html) {
  return [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
}

(async () => {
  console.log('\nApp UI in native (bundled, on-device) mode');

  const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
  const sources = scriptTags(html).map((src) => fs.readFileSync(path.join(APP, src.replace(/^\//, '')), 'utf8'));

  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), {
    url: 'http://127.0.0.1:4010/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: vc,
  });
  const { window } = dom;
  const doc = window.document;
  window.scrollTo = () => {};
  window.confirm = () => true;
  window.AllenNative = makeBridge();
  window.addEventListener('error', (e) => errors.push('window error: ' + (e.error && e.error.stack ? e.error.stack : e.message)));

  for (const source of sources) window.eval(source);
  await sleep(700);

  check('bridge detected by the web app', window.ALLEN_NATIVE === true);
  check('database seeded from the bundled seed', db.prepare('SELECT COUNT(*) AS n FROM subjects').get().n === 4);
  check('splash removed', !doc.getElementById('splash'));

  const gate = doc.querySelector('.gate');
  check('access-code gate shown on first run', Boolean(gate), doc.body.textContent.slice(0, 120));

  const codeInput = doc.querySelector('input[name="code"]');
  if (codeInput) {
    codeInput.value = 'ALNC-2026';
    codeInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    const nameInput = doc.querySelector('input[name="name"]');
    if (nameInput) { nameInput.value = 'Aarav'; nameInput.dispatchEvent(new window.Event('input', { bubbles: true })); }
    doc.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await sleep(900);
  }

  check('home renders after unlocking', doc.querySelectorAll('.qa-grid .qa').length >= 7, doc.querySelectorAll('.qa').length);
  check('quick action NEW badges render', doc.querySelectorAll('.qa-new-tag').length >= 1);
  check('whats new pill renders', Boolean(doc.querySelector('.whatsnew')));
  check('custom practice hero renders', Boolean(doc.querySelector('.hero')));
  check('schedule lecture cards render', doc.querySelectorAll('.sched-card').length > 0);
  check('split-pill bottom nav with centered diamond', Boolean(doc.querySelector('.nav .nav-center')) && doc.querySelectorAll('.nav .nav-pill').length === 2);
  check('student session persisted in SQLite settings', Boolean(db.prepare("SELECT value FROM settings WHERE key = 'client.allenc.student'").get()));

  /* study planner */
  window.location.hash = '#/planner';
  await sleep(250);
  check('planner has month header', doc.getElementById('view').textContent.includes('Study Planner'));
  check('planner has a 7-day week strip', doc.querySelectorAll('.week-day').length === 7);
  check('planner shows active-day indicator', Boolean(doc.querySelector('.week-day.active')));
  check('planner shows time-slotted cards', doc.querySelectorAll('.slot-card').length > 0);

  /* class detail */
  const lec = db.prepare("SELECT id FROM lectures WHERE title = 'OFFLINE PHYSICS CLASS'").get();
  window.location.hash = '#/class/' + lec.id;
  await sleep(250);
  check('class detail shows subject kicker + title', Boolean(doc.querySelector('.class-kicker')) && Boolean(doc.querySelector('.class-title')));
  check('class detail shows metadata rows', doc.querySelectorAll('.meta-row').length >= 3);
  check('class detail shows the date badge', Boolean(doc.querySelector('.date-badge')));
  check('no phantom player for a classroom-only lesson', !doc.querySelector('.player,.note-row'));
  check('offline reference class has correct faculty and range', doc.querySelector('.class-meta').textContent.includes('Neeraj Kumar') && doc.querySelector('.class-meta').textContent.includes('11:30 AM - 1:00 PM'));
  await window.__nativeRequest('/api/admin/login', {method:'POST',body:{password:'allen2026'}});
  await window.__nativeRequest('/api/admin/lectures/'+lec.id, {method:'PUT',body:{sourceType:'mp4',sourceUrl:'/uploads/test.mp4',notesUrl:'/uploads/test.pdf'}});
  await window.StudyApp.boot();
  check('attached lecture and PDF render real controls', doc.querySelector('video.player[controls]')?.getAttribute('src') === '/uploads/test.mp4' && doc.querySelector('.note-row a')?.getAttribute('href') === '/uploads/test.pdf');
  doc.querySelector('[data-action=mark]').click();
  const saved=db.prepare('SELECT percent,student FROM progress WHERE lecture_id=?').get(lec.id);
  check('mark complete reaches the enrolled student in SQLite', saved && saved.percent===100 && saved.student==='Aarav');
  check('no simulated phone status bar in the app', !doc.querySelector('.device'));

  /* profile */
  window.location.hash = '#/profile';
  await sleep(250);
  const profileText = doc.querySelector('#view').textContent;
  check('profile shows enrolled student', profileText.includes('ENROLLED STUDENT'));
  check('profile offers App Theme', profileText.includes('App Theme'));
  check('profile offers the admin panel', profileText.includes('Admin Panel'));
  check('profile offers JSON backup export', Boolean(doc.querySelector('[data-action="export"]')));
  check('profile offers Settings', profileText.includes('Settings'));
  check('profile has full-width setting rows', doc.querySelectorAll('.rows .row').length >= 10);

  const before = doc.documentElement.getAttribute('data-theme');
  doc.querySelector('[data-action="theme"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  check('App Theme toggle switches the theme', doc.documentElement.getAttribute('data-theme') !== before);
  check('theme choice is persisted to SQLite', Boolean(db.prepare("SELECT value FROM settings WHERE key = 'client.allenc.theme'").get()));
  doc.querySelector('[data-action="theme"]').dispatchEvent(new window.Event('click', { bubbles: true }));

  window.location.hash = '#/home';
  await sleep(200);
  check('home still renders after navigating back', doc.querySelectorAll('.qa-grid .qa').length >= 7);

  console.log('\nruntime errors: ' + (errors.length ? errors.join(' | ') : 'none'));
  check('no runtime errors', errors.length === 0);
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { console.log('failed: ' + fails.join(', ')); process.exit(1); }
})().catch((err) => { console.error('suite crashed:', err); process.exit(1); });
