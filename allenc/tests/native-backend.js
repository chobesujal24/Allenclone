/* Exercises public/js/native.js exactly as the Android app will: a fake
 * AllenNative bridge backed by a real SQLite database (node:sqlite). */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { JSDOM } = require('jsdom');
const { DatabaseSync } = require('node:sqlite');

const APP = require('path').join(__dirname, '..');
const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-up-'));
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'allen-db-')), 'allenc.db');
const db = new DatabaseSync(dbFile);
db.exec(fs.readFileSync(path.join(__dirname, '..', 'lib/schema.sql'), 'utf8'));

let pass = 0;
const fails = [];
function check(name, condition, extra) {
  if (condition) { pass += 1; console.log('  PASS  ' + name); }
  else { fails.push(name); console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}

/* ---- fake bridge, same contract as Bridge.java ---- */
function bind(args) {
  return (args || []).map((v) => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v;
  });
}
const hash = (password, salt) => crypto.createHash('sha256').update(salt + '::' + password).digest('hex');

const bridge = {
  isNative: () => '1',
  appInfo: () => JSON.stringify({ versionName: '1.1.0', versionCode: 2, android: '14', device: 'test' }),
  dbInfo: () => JSON.stringify({ file: dbFile, sizeBytes: fs.statSync(dbFile).size }),
  exportBackup: () => JSON.stringify({ ok: true, path: '/tmp/allen-backup.json' }),
  sqlQuery: (sql, argsJson) => {
    try {
      const rows = db.prepare(sql).all(...bind(JSON.parse(argsJson || '[]')));
      return JSON.stringify({ rows });
    } catch (err) { return JSON.stringify({ error: err.message }); }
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
    if (!row) return '0';
    return hash(pwd, row.salt) === row.hash ? '1' : '0';
  },
  setAdminPassword: (pwd) => {
    const salt = crypto.randomBytes(8).toString('hex');
    db.prepare('INSERT OR REPLACE INTO admin (id, salt, hash, iterations, must_change, updated_at) VALUES (1, ?, ?, ?, 1, ?)')
      .run(salt, hash(pwd, salt), 1000, new Date().toISOString());
    return JSON.stringify({ ok: true });
  },
  saveUpload: (name, dataUrl) => {
    const m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
    const ext = { 'image/png': '.png', 'application/pdf': '.pdf' }[m[1]] || '.bin';
    const file = Date.now() + '-' + Math.random().toString(16).slice(2, 6) + ext;
    const buf = Buffer.from(m[2], 'base64');
    fs.writeFileSync(path.join(uploadsDir, file), buf);
    return JSON.stringify({ ok: true, url: '/uploads/' + file, size: buf.length });
  },
  pickFile: () => '1',
  openExternal: () => {},
  toast: () => {},
  serverUrl: () => 'http://127.0.0.1:9/',
};

const dom = new JSDOM('<!doctype html><html><head><meta name="allen-icons" content="physics,chemistry,maths"></head><body></body></html>',
  { url: 'http://127.0.0.1:4545/', runScripts: 'outside-only' });
const win = dom.window;
win.AllenNative = bridge;
win.eval(fs.readFileSync(path.join(APP, 'public/js/seed-data.js'), 'utf8'));
win.eval(fs.readFileSync(path.join(APP, 'public/js/native.js'), 'utf8'));

const api = win.__nativeRequest;
const call = async (p, method = 'GET', body) =>
  api(p, { method, body: body === undefined ? undefined : JSON.stringify(body) });

(async () => {
  console.log('\nOn-device backend (SQLite via bridge)');

  check('seeds 4 subjects on first run', Number(db.prepare('SELECT COUNT(*) AS n FROM subjects').get().n) === 4);
  check('seeds chapters with titles', String(db.prepare('SELECT title FROM chapters ORDER BY ord LIMIT 1').get().title) === 'Units & Measurements');
  check('seeds an admin password (allen2026)', bridge.checkAdminPassword('allen2026') === '1');
  check('ALLEN_NATIVE flag set', win.ALLEN_NATIVE === true);

  let session = await call('/api/session');
  check('session locked before access code', session.unlocked === false && session.requireCode === true);
  check('session reports the app name', session.appName === 'ALLEN');

  let locked = false;
  try { await call('/api/session', 'POST', { name: 'Aarav', code: 'WRONG' }); } catch (e) { locked = e.status === 401; }
  check('wrong access code is rejected', locked);

  await call('/api/session', 'POST', { name: 'Aarav', code: 'alnc-2026' });
  session = await call('/api/session');
  check('correct code unlocks the app (case-insensitive)', session.unlocked === true && session.student.name === 'Aarav');

  const content = await call('/api/content');
  check('content: 4 subjects', content.subjects.length === 4);
  check('content: 12 chapters', content.chapters.length === 12, content.chapters.length);
  check('content: 7 published lectures', content.lectures.length === 7, content.lectures.length);
  check('content: announcement visible', content.announcements.length === 1);
  check('content: lecture keeps durationMin', content.lectures.some((l) => l.durationMin === 42));
  check('content: no admin secrets leak', content.subjects.every((s) => !('passwordHash' in s)));

  let denied = false;
  try { await call('/api/admin/data'); } catch (e) { denied = e.status === 401; }
  check('admin data needs a login', denied);

  let badLogin = false;
  try { await call('/api/admin/login', 'POST', { password: 'nope' }); } catch (e) { badLogin = e.status === 401; }
  check('wrong admin password rejected', badLogin);

  const login = await call('/api/admin/login', 'POST', { password: 'allen2026' });
  check('admin login works', login.ok === true && login.mustChange === true);

  const adminData = await call('/api/admin/data');
  check('admin payload counts lectures', adminData.lectures.length === 8, adminData.lectures.length);
  check('admin payload exposes sqlite storage', adminData.meta.storage === 'sqlite');
  check('admin payload has no password hash', !('passwordHash' in adminData.settings));

  const createdSubject = await call('/api/admin/subjects', 'POST', { name: 'Zoology', icon: 'biology', color: '#123456' });
  check('subject created', createdSubject.subject.name === 'Zoology');
  const sid = createdSubject.subject.id;
  const renamed = await call('/api/admin/subjects/' + sid, 'PUT', { name: 'Zoology (Hons)' });
  check('subject renamed', renamed.subject.name === 'Zoology (Hons)');

  const createdChapter = await call('/api/admin/chapters', 'POST', { title: 'Animal Kingdom', subjectId: sid });
  check('chapter created with title', createdChapter.chapter.title === 'Animal Kingdom');
  let badChapter = false;
  try { await call('/api/admin/chapters', 'POST', { title: 'Orphan', subjectId: 'nope' }); } catch (e) { badChapter = e.status === 400; }
  check('chapter must belong to a real subject', badChapter);

  const createdLecture = await call('/api/admin/lectures', 'POST', {
    title: 'Chordates in one shot', subjectId: sid, chapterId: createdChapter.chapter.id,
    sourceType: 'youtube', sourceUrl: 'https://youtu.be/abc123', durationMin: 61, faculty: 'Dr. Nair',
  });
  const lid = createdLecture.lecture.id;
  check('lecture created', createdLecture.lecture.title === 'Chordates in one shot');
  const afterAdd = await call('/api/content');
  check('new lecture appears for students', afterAdd.lectures.some((l) => l.id === lid));

  await call('/api/admin/lectures/' + lid, 'PUT', { published: false });
  const afterHide = await call('/api/content');
  check('unpublished lecture hidden from students', !afterHide.lectures.some((l) => l.id === lid));
  const adminAfterHide = await call('/api/admin/data');
  check('unpublished lecture still in admin', adminAfterHide.lectures.some((l) => l.id === lid));

  const ann = await call('/api/admin/announcements', 'POST', { title: 'Test week', body: 'Paper on Sunday' });
  check('announcement created', ann.announcement.title === 'Test week');
  await call('/api/admin/announcements/' + ann.announcement.id, 'PUT', { active: false });
  const afterAnn = await call('/api/content');
  check('inactive announcement hidden', !afterAnn.announcements.some((a) => a.title === 'Test week'));

  const settings = await call('/api/admin/settings', 'POST', { tagline: 'Owned by me', accessCode: 'BATCH-42' });
  check('settings saved', settings.settings.tagline === 'Owned by me');
  let staleCode = false;
  try { await call('/api/session', 'POST', { name: 'X', code: 'ALNC-2026' }); } catch (e) { staleCode = e.status === 401; }
  check('changing the access code forces students to re-enter', staleCode);
  let lockedAgain = false;
  try { await call('/api/content'); } catch (e) { lockedAgain = e.status === 401; }
  check('content locks again until the new code is entered', lockedAgain);
  await call('/api/session', 'POST', { name: 'Aarav', code: 'BATCH-42' });
  const contentAfterSettings = await call('/api/content');
  check('tagline reaches the app after re-entering', contentAfterSettings.settings.tagline === 'Owned by me');

  const upload = await call('/api/admin/upload', 'POST', {
    filename: 'x.png',
    dataUrl: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a', 'hex').toString('base64'),
  });
  check('image upload saved to the device', upload.ok === true && upload.url.startsWith('/uploads/'), upload);
  check('uploaded bytes really exist', fs.existsSync(path.join(uploadsDir, path.basename(upload.url))));
  let badUpload = false;
  try { await call('/api/admin/upload', 'POST', { filename: 'x.exe', dataUrl: 'data:application/x-msdownload;base64,AAAA' }); } catch (e) { badUpload = e.status === 415; }
  check('exe upload refused', badUpload);

  let wrongCurrent = false;
  try { await call('/api/admin/password', 'POST', { currentPassword: 'nope', newPassword: 'longenough1' }); } catch (e) { wrongCurrent = e.status === 400; }
  check('password change needs the current password', wrongCurrent);
  const changed = await call('/api/admin/password', 'POST', { currentPassword: 'allen2026', newPassword: 'my-own-password' });
  check('password changed', changed.ok === true);
  check('old password no longer works', bridge.checkAdminPassword('allen2026') !== '1');
  check('new password works', bridge.checkAdminPassword('my-own-password') === '1');

  await call('/api/admin/subjects/' + sid, 'DELETE');
  const afterDelete = await call('/api/admin/data');
  check('deleting a subject removes its chapters', !afterDelete.chapters.some((c) => c.subjectId === sid));
  check('deleting a subject removes its lectures', !afterDelete.lectures.some((l) => l.subjectId === sid));

  const icons = await call('/api/icons');
  check('icon list served from the page meta', icons.icons.includes('physics'));
  let notFound = false;
  try { await call('/api/nope'); } catch (e) { notFound = e.status === 404; }
  check('unknown route -> 404', notFound);

  const progressed = await call('/api/progress');
  check('progress endpoint responds', Array.isArray(progressed.progress));

  const onDisk = new DatabaseSync(dbFile);
  check('content lives in a real SQLite file',
    onDisk.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'").get().n >= 8);
  onDisk.close();

  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { console.log('failed: ' + fails.join(', ')); process.exit(1); }
})().catch((err) => { console.error('suite crashed:', err); process.exit(1); });
