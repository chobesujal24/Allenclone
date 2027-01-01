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
win.eval(fs.readFileSync(path.join(APP, 'public/js/catalog.js'), 'utf8'));
win.eval(fs.readFileSync(path.join(APP, 'public/js/seed-data.js'), 'utf8'));
win.eval(fs.readFileSync(path.join(APP, 'public/js/allie-core.js'), 'utf8'));
win.eval(fs.readFileSync(path.join(APP, 'public/js/native.js'), 'utf8'));

const api = win.__nativeRequest;
const call = async (p, method = 'GET', body) =>
  api(p, { method, body: body === undefined ? undefined : JSON.stringify(body) });

(async () => {
  console.log('\nOn-device backend (SQLite via bridge)');

  check('seeds 4 subjects on first run', Number(db.prepare('SELECT COUNT(*) AS n FROM subjects').get().n) === 4);
  check('seeds chapters with titles', String(db.prepare('SELECT title FROM chapters ORDER BY ord LIMIT 1').get().title) === 'Units And Dimensions, Basic Mathematics And Vectors');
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

  // A new WebView has no browser storage from port 4545. Both the session
  // and the exact seek point must survive using only the same SQLite bridge.
  const entry = {lectureId:'lec_phy_1',percent:54,seconds:23};
  await call('/api/progress','POST',{entries:[entry]});
  win.__nativeKV.set('allenc.theme','light');
  win.__nativeKV.set('allenc.progress.Aarav',JSON.stringify({__last:entry.lectureId}));
  win.localStorage.clear();
  const nextView = new JSDOM('<body/>',{url:'http://127.0.0.1:48126/',runScripts:'outside-only'}).window;
  nextView.AllenNative=bridge;
  Object.defineProperty(nextView,'localStorage',{get(){throw new Error('Web Storage blocked');}});
  for (const script of ['catalog','seed-data','native']) nextView.eval(fs.readFileSync(path.join(APP,`public/js/${script}.js`),'utf8'));
  const second = (path,method='GET',body) => nextView.__nativeRequest(path,{method,body});
  const cold=await second('/api/session');
  check('new origin restores the SQLite session even without localStorage', cold.unlocked && cold.student.name==='Aarav');
  check('new origin restores theme and last lecture from SQLite', nextView.__nativeKV.get('allenc.theme')==='light' && JSON.parse(nextView.__nativeKV.get('allenc.progress.Aarav')).__last===entry.lectureId);
  const position=(await second('/api/progress')).progress[0];
  check('new origin restores watch percentage and seek position', position.percent===54 && position.seconds===23);
  await second('/api/session','DELETE');
  check('logout propagates to both origins', !(await call('/api/session')).unlocked);
  await second('/api/session','POST',{name:'Mina',code:'ALNC-2026'});
  check('watch history is scoped to a student', !(await second('/api/progress')).progress.length);
  await second('/api/progress','PUT',{entries:[{...entry,percent:20,seconds:8}]});
  await call('/api/session','POST',{name:'Aarav',code:'ALNC-2026'});
  check('a second student cannot overwrite the original progress', (await call('/api/progress')).progress[0].percent===54);
  nextView.close();

  const content = await call('/api/content');
  check('content: 4 subjects', content.subjects.length === 4);
  check('content: full chapter lists', content.chapters.length === 60, content.chapters.length);
  check('content: 9 published library lessons', content.lectures.filter(l => !l.title.startsWith('OFFLINE ')).length === 9);
  check('content: 3 classes on each of 3 days', content.lectures.filter(l => l.title.startsWith('OFFLINE ') && l.scheduledAt).length === 9);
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
  check('admin payload counts lectures', adminData.lectures.length === 19, adminData.lectures.length);
  check('admin payload exposes sqlite storage', adminData.meta.storage === 'sqlite');
  check('admin payload has no password hash', !('passwordHash' in adminData.settings));

  const createdSubject = await call('/api/admin/subjects', 'POST', { name: 'Zoology', icon: 'biology', color: '#123456' });
  check('subject created', createdSubject.subject.name === 'Zoology');
  const sid = createdSubject.subject.id;
  const renamed = await call('/api/admin/subjects/' + sid, 'PUT', { name: 'Zoology (Hons)' });
  check('subject renamed', renamed.subject.name === 'Zoology (Hons)');

  for (const icon of ['/uploads/custom-art.png','https://images.example.com/tile.png?size=128']) {
    await call('/api/admin/subjects/'+sid,'PUT',{icon});
    const toggle=await call('/api/admin/subjects/'+sid,'PUT',{visible:false});
    check('partial visibility update preserves artwork: '+icon,toggle.subject.icon===icon && toggle.subject.name==='Zoology (Hons)');
    await call('/api/admin/subjects/'+sid,'PUT',{visible:true});
    check('artwork reaches the student catalog', (await call('/api/content')).subjects.some(s=>s.id===sid&&s.icon===icon));
  }
  const custom=win.AllenCatalog.read(adminData.settings.workspace);
  custom.courses[0].grade='12th';custom.tools[2].visible=false;custom.goal=45;
  await call('/api/admin/settings','POST',{workspace:custom});
  const appView=JSON.parse((await call('/api/content')).settings.workspace);
  check('course, action visibility and weekly target persist in settings',appView.courses[0].grade==='12th' && appView.tools[2].visible===false && appView.goal===45);
  const backedUp=await call('/api/admin/backup','POST');
  check('native export calls the backup bridge',backedUp.ok && backedUp.path.endsWith('allen-backup.json'));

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
  {
    // Edit lock: an ALLEN import never overwrites a lecture the owner created or edited.
    const own = await call('/api/admin/lectures', 'POST', { title: 'Owner class', subjectId: createdLecture.lecture.subjectId });
    const blocked = await call('/api/admin/lectures/' + own.lecture.id, 'PUT', { title: 'ALLEN overwrite', importSource: 'allen' });
    check('native: an ALLEN import cannot overwrite a lecture the owner made or edited', blocked.lecture && blocked.lecture.title === 'Owner class', blocked);
    const again = await call('/api/admin/lectures/' + own.lecture.id, 'PUT', { title: 'Owner class, edited' });
    check('native: the owner can still edit that protected lecture again', again.lecture && again.lecture.title === 'Owner class, edited', again);
    try { await call('/api/admin/lectures/' + own.lecture.id, 'DELETE'); } catch (e) { /* cleanup only */ }
  }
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

  /* Allie settings, ratings and requests saved on the phone must be read back. */
  await call('/api/admin/allie', 'POST', { provider: 'custom', baseUrl: 'https://api.groq.com/openai/v1', model: 'qwen/qwen3.8-27b', apiKey: 'sk-native-4321', teacher: 'Neeraj', followUps: 3, reasoningEffort: 'high', enableTools: true });
  const nativeCfg = (await call('/api/admin/allie')).config;
  check('native: Allie provider, key, teacher, reasoningEffort and enableTools survive a reload', nativeCfg.provider === 'custom' && nativeCfg.hasKey && nativeCfg.teacher === 'Neeraj' && nativeCfg.followUps === 3 && nativeCfg.reasoningEffort === 'high' && nativeCfg.enableTools === true, nativeCfg);
  {
    const prevFetch = win.fetch;
    const seenBodies = [];
    win.fetch = async (url, opts) => {
      if (String(url).includes('api.groq.com')) {
        const b = JSON.parse(opts.body);
        seenBodies.push(b);
        return { ok: true, status: 200, text: async () => JSON.stringify({ model: 'qwen/qwen3.8-27b', choices: [{ message: { content: 'Native vision + tools reply.' } }] }) };
      }
      return prevFetch(url, opts);
    };
    const imgB64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0eQAAAAASUVORK5CYII=';
    const askedImg = await call('/api/doubts', 'POST', { text: '', image: imgB64, mode: 'detailed' });
    win.fetch = prevFetch;
    const userMsg = seenBodies[0]?.messages?.find((m) => m.role === 'user');
    const followBodies = [];
    win.fetch = async (url, opts) => {
      if (String(url).includes('api.groq.com')) { followBodies.push(JSON.parse(opts.body)); return { ok: true, status: 200, text: async () => JSON.stringify({ model: 'qwen/qwen3.8-27b', choices: [{ message: { content: 'Photo follow-up answered.' } }] }) }; }
      return prevFetch(url, opts);
    };
    const followImg = askedImg.doubt ? await call('/api/doubts/' + askedImg.doubt.id + '/messages', 'POST', { text: '', image: imgB64 }) : {};
    win.fetch = prevFetch;
    const followUser = followBodies[0]?.messages?.filter((m) => m.role === 'user').pop();
    check('native: a photo-only follow-up is accepted and sent to the model as image_url',
      followImg.doubt?.status === 'answered' && followImg.doubt.messages.filter((m) => m.role === 'student').length === 2
      && Array.isArray(followUser?.content) && followUser.content.some((p) => p.type === 'image_url'),
      { status: followImg.doubt?.status, error: followImg.error });
    check('native: Android APK forwards attached photo as image_url with Groq reasoning & tools',
      askedImg.doubt?.status === 'answered'
      && Array.isArray(userMsg?.content) && userMsg.content.some((p) => p.type === 'image_url' && p.image_url.url === imgB64)
      && seenBodies[0]?.reasoning_format === 'parsed'
      && seenBodies[0]?.reasoning_effort === 'high'
      && Array.isArray(seenBodies[0]?.tools) && seenBodies[0].tools.length === 4,
      { status: askedImg.doubt?.status, bodyKeys: seenBodies[0] ? Object.keys(seenBodies[0]) : [] });
  }
  {
    const real = win.fetch, seen = []; win.AllieCore.resetRouter();
    await call('/api/admin/allie', 'POST', { addKeys: 'gsk-second-8765', fallbacks: [{ id: 'or', baseUrl: 'https://openrouter.ai/api/v1', model: 'google/gemma-4-31b-it:free', addKeys: 'sk-or-third-9999' }] });
    win.fetch = async (url, opts) => { if (!/groq|openrouter/.test(url)) return real(url, opts); seen.push(opts.headers.Authorization.slice(7)); const ok = /openrouter/.test(url); return { ok, status: ok ? 200 : 429, headers: { get: (n) => (n === 'retry-after' ? '25' : null) }, text: async () => JSON.stringify(ok ? { model: 'gemma', choices: [{ message: { content: 'Answered by the fallback.' } }] } : { error: { message: 'limit' } }) }; };
    const asked = await call('/api/doubts', 'POST', { text: 'What is inertia?' }), tested = await call('/api/admin/allie/test', 'POST', {}), state = await call('/api/admin/allie'), checked = await call('/api/admin/allie/test', 'POST', { check: 'routes' });
    win.fetch = real;
    check('native: both keys are tried, then another provider answers the student', asked.doubt?.status === 'answered' && seen.slice(0, 3).sort().join() === 'gsk-second-8765,sk-native-4321,sk-or-third-9999', seen);
    check('native: Admin sees the answering route, the resting keys and a per-key check', tested.route.label === 'Fallback 1' && state.routes[0].keys.every((k) => k.state === 'resting') && state.routes[1].keys[0].state === 'ready' && checked.routes[0].keys.length === 2 && checked.routes[1].keys[0].ok, [tested, state.routes]);
    const shown = JSON.stringify([asked, tested, state, checked, await call('/api/content'), await call('/api/doubts'), await call('/api/admin/data')]) + JSON.stringify({ ...win.sessionStorage });
    check('native: no key of any route is returned or kept in page storage', !/sk-native-4321|gsk-second-8765|sk-or-third-9999/.test(shown));
    const java = fs.readFileSync(path.join(APP, 'android/app/src/main/java/com/allenc/study/Db.java'), 'utf8');
    check('native: the Android backup writer strips AI keys and the password hash', /"allie"\.equals\(key\) \? withoutKeys/.test(java) && /startsWith\("allie\."\)/.test(java) && /"admin"\.equals\(table\)\) continue/.test(java));
  }
  check('native: students see the saved Allie limits', (await call('/api/content')).allie.followUps === 3);
  const adminJson = JSON.stringify([await call('/api/admin/data'), await call('/api/admin/settings', 'POST', { tagline: 'Again' })]);
  check('native: API key is never returned', !adminJson.includes('sk-native-4321'));
  await call('/api/feedback', 'POST', { rating: 5 }); await call('/api/feedback', 'POST', { rating: 3 });
  await call('/api/requests', 'POST', { kind: 'counsellor', slot: 'Evening', note: 'Stress' });
  await call('/api/requests', 'POST', { kind: 'friend', who: 'Batch B', note: 'Please check in' });
  const nativeInbox = await call('/api/admin/doubts');
  check('native: ratings accumulate instead of overwriting', nativeInbox.feedback.length === 2, nativeInbox.feedback.length);
  check('native: requests arrive, friend notes stay anonymous', nativeInbox.requests.length === 2 && nativeInbox.requests[0].name === 'Anonymous' && nativeInbox.requests[1].name === 'Aarav');
  await call('/api/admin/requests/' + nativeInbox.requests[0].id, 'DELETE');
  check('native: a handled request is removed', (await call('/api/admin/doubts')).requests.length === 1);

  await require('./partial-put')(check);
  {
    // Allie's tools read this student's Improvement Book and nobody else's.
    const code = fs.readFileSync(path.join(APP, 'public/js/native.js'), 'utf8');
    const body = code.slice(code.indexOf('function nativeMistakes()'), code.indexOf('function nativeToolContext('));
    const read = (who, acc) => new Function('account', 'readStudent', 'kvGet', body + '; return nativeMistakes();')(() => acc, () => who, k => ({ 'allenc.mistakes.Asha': '["a1"]', 'allenc.mistakes.u-1': '["b1","b2"]', 'allenc.mistakes': '["old"]' })[k] || null);
    check('native: Allie counts only the current student\'s mistakes', read({ name: 'Asha' }, null).join() === 'a1' && read({ name: 'Asha' }, { id: 'u-1' }).length === 2 && read({ name: 'Asha' }, { id: 'u-2' }).length === 0);
  }
  await require('./owner-tools')(check);
  await require('./cloud-sync')(check);

  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { console.log('failed: ' + fails.join(', ')); process.exit(1); }
  process.exit(0);
})().catch((err) => { console.error('suite crashed:', err); process.exit(1); });
