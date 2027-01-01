/* Admin panel running inside the app (native mode): login, add a lecture with
 * the phone picker available, and confirm it lands in SQLite. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { JSDOM, VirtualConsole } = require('jsdom');
const { DatabaseSync } = require('node:sqlite');

const APP = require('path').join(__dirname, '..', 'public');
const dbFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'allen-db3-')), 'allenc.db');
const db = new DatabaseSync(dbFile);
db.exec(fs.readFileSync(path.join(__dirname, '..', 'lib', 'schema.sql'), 'utf8'));

let pass = 0;
const fails = [];
const errors = [];
function check(name, condition, extra) {
  if (condition) { pass += 1; console.log('  PASS  ' + name); }
  else { fails.push(name); console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}
const bind = (args) => (args || []).map((v) => (v === null || v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
const hash = (p, s) => crypto.createHash('sha256').update(s + '::' + p).digest('hex');

const bridge = {
  isNative: () => '1',
  appInfo: () => JSON.stringify({ versionName: '1.1.0', versionCode: 2 }),
  dbInfo: () => JSON.stringify({ file: dbFile, sizeBytes: fs.statSync(dbFile).size }),
  exportBackup: () => {bridge.didExport=true;return JSON.stringify({ ok: true, path: '/tmp/b.json' });},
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
  saveUpload: () => JSON.stringify({ ok: true, url: '/uploads/pic.png', size: 4 }),
  files: [{ name: 'pic.png', size: 2048, createdAt: '2026-12-27T00:00:00.000Z' }, { name: 'custom.png', size: 900, createdAt: '2026-12-26T00:00:00.000Z' }],
  listUploads: () => JSON.stringify({ files: bridge.files }),
  deleteUploads: (names) => { bridge.files = bridge.files.filter((f) => !JSON.parse(names).includes(f.name)); return JSON.stringify({ ok: true }); },
  pickFile: (kind) => {
    bridge.picked = kind;
    // Android answers later through window.__onNativeFile — emulate the cancel path
    setTimeout(() => bridge.onCancel(), 20);
    return '1';
  },
  picked: null,
  onCancel: () => {},
  openExternal: () => {},
  toast: () => {},
  serverUrl: () => 'http://127.0.0.1:4010/',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errors.push('jsdomError: ' + e.message); });
vc.on('error', (m) => { if (!/Not implemented/.test(String(m))) errors.push('console.error: ' + m); });

(async () => {
  console.log('\nAdmin panel inside the app');

  const html = fs.readFileSync(path.join(APP, 'admin.html'), 'utf8');
  const sources = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)]
    .map((m) => fs.readFileSync(path.join(APP, m[1].replace(/^\//, '')), 'utf8'));

  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g, ''), {
    url: 'http://127.0.0.1:4010/admin.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: vc,
  });
  const { window } = dom;
  const doc = window.document;
  window.scrollTo = () => {};
  window.confirm = () => true;
  bridge.onCancel = () => window.__onNativeFile(JSON.stringify({ error: 'No file selected.' }));
  window.AllenNative = bridge;
  window.addEventListener('error', (e) => errors.push('window error: ' + (e.error && e.error.stack ? e.error.stack : e.message)));
  window.ALLEN_SUPABASE = { url: '', publishableKey: '' }; // this suite is about the phone's own library, without accounts
  for (const source of sources) window.eval(source);
  await sleep(500);

  check('login screen first', Boolean(doc.getElementById('login-form')));
  check('native flag set on the admin page', window.ALLEN_NATIVE === true);

  const loginForm = doc.getElementById('login-form');
  loginForm.querySelector('#password').value = 'allen2026';
  loginForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(600);

  check('signed in against the on-device password', Boolean(doc.querySelector('.sidebar')), doc.body.textContent.slice(0, 120));

  doc.querySelector('.side-btn[data-tab="lectures"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await sleep(400);
  check('lectures tab lists the seeded lectures', doc.body.textContent.includes('Units, Dimensions & Error Analysis'));

  const newBtn = [...doc.querySelectorAll('[data-act="add"][data-kind="lecture"]')][0];
  check('new-lecture button present', Boolean(newBtn));
  newBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await sleep(400);

  check('lecture sheet opens', Boolean(doc.getElementById('f-title')), doc.body.textContent.slice(0, 80));
  check('page has no CSP-blocked inline handlers', errors.filter((e) => /inline/i.test(e)).length === 0);

  const pick = doc.querySelector('[data-native-pick="video"]');
  check('phone picker offered inside the lecture form', Boolean(pick));
  if (pick) {
    pick.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await sleep(200);
    check('tapping it asks Android for a video', bridge.picked === 'video', bridge.picked);
    check('button recovers after the picker', pick.disabled === false);
  }

  /* fill and save the lecture through the form */
  const setValue = (id, value) => {
    const el = doc.getElementById(id);
    if (!el) return false;
    el.value = value;
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
    el.dispatchEvent(new window.Event('change', { bubbles: true }));
    return true;
  };
  check('lecture form has a subject dropdown', Boolean(doc.getElementById('f-subject')));
  setValue('f-title', 'Optics crash course');
  setValue('f-faculty', 'Dr. Mehta');
  setValue('f-duration', '48');
  setValue('f-source-type', 'youtube');
  setValue('f-source-url', 'https://youtu.be/xyz789');

  doc.getElementById('sheet-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(700);

  const saved = db.prepare('SELECT * FROM lectures WHERE title = ?').get('Optics crash course');
  check('lecture saved to the on-device database', Boolean(saved), saved);
  check('saved with its subject', saved && saved.subject_id === 'sub_physics', saved && saved.subject_id);
  check('saved with its video link', saved && saved.source_url === 'https://youtu.be/xyz789');
  check('saved with duration', saved && Number(saved.duration_min) === 48, saved && saved.duration_min);
  check('saved as published', saved && Number(saved.published) === 1);

  check('admin panel shows the new lecture', doc.body.textContent.includes('Optics crash course'));

  check('admin.html back button targets the current origin', doc.querySelector('#native-back-to-app')?.getAttribute('href')==='/');
  dom.reconfigure({ url:'http://127.0.0.1:4010/admin' });
  check('/admin has the same app link',doc.querySelector('#native-back-to-app')?.href==='http://127.0.0.1:4010/');
  doc.querySelector('.side-btn[data-tab=workspace]').click();
  const editor=doc.querySelector('#student-settings');
  check('profile, tools and courses can be edited',!!editor && editor.querySelectorAll('[data-tool]').length===7);
  editor.querySelector('input[name=goal]').value='35';
  editor.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(120);
  const savedWorkspace=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value);
  check('editor saves the weekly goal into SQLite',savedWorkspace.goal===35);
  doc.querySelector('.side-btn[data-tab=subjects]').click();
  doc.querySelector('[data-act=edit][data-kind=subject]').click();
  const image=doc.querySelector('[data-native-pick=image]');
  check('native subject artwork picker is wired to the custom image', image && image.dataset.target==='f-art-url');
  setValue('f-art-url','/uploads/custom.png');
  doc.getElementById('sheet-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(130);
  check('custom artwork saved by subject editor', db.prepare("SELECT COUNT(*) AS n FROM subjects WHERE icon='/uploads/custom.png'").get().n===1);
  doc.querySelector('.side-btn[data-tab=settings]').click();
  check('no dead API links',!doc.querySelector('a[href="/api/admin/data"]'));
  doc.querySelector('[data-act=view-json]').click();await sleep(90);
  check('View JSON opens an in-app preview',doc.querySelector('.backup-view')?.textContent.includes('Optics crash course'));
  doc.querySelector('#sheet-submit').click();await sleep(90);
  check('Export JSON uses on-device storage',bridge.didExport===true);

  /* exercise extended Student App panes, reorder, duplicate & import in native mode */
  doc.querySelector('.side-btn[data-tab=workspace]').click();await sleep(90);
  const wsForm=doc.querySelector('#student-settings');
  wsForm.querySelector('[data-pane="home"]').click();
  wsForm.querySelector('input[name="nav_home"]').value='Hub';
  wsForm.querySelector('#editor-tools [data-tool]:nth-child(2) [data-editor="up"]').click();
  wsForm.querySelector('[data-pane="profile"]').click();
  wsForm.querySelector('input[name="focus_1"]').value='30';
  wsForm.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(140);
  const wsSaved2=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value);
  check('reordered Quick Actions, nav label and timer presets save in SQLite',wsSaved2.tools[0].id==='practice' && wsSaved2.navLabels.home==='Hub' && wsSaved2.focusPresets[0]===30);

  doc.querySelector('.side-btn[data-tab=allie]').click();await sleep(180);
  check('Allie AI tab renders in native admin',Boolean(doc.querySelector('#allie-form')));
  doc.querySelector('#allie-hero-title').value='Ask Physics Mentor';
  doc.querySelector('#allie-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(140);
  const allieSaved=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='allie'").get().value);
  check('Allie AI customization persists in SQLite',allieSaved.heroTitle==='Ask Physics Mentor');
  {
    // The tab must open with a saved fallback route, not only add one to an open tab.
    await window.__nativeRequest('/api/admin/allie',{method:'POST',body:{provider:'custom',baseUrl:'https://api.groq.com/openai/v1',model:'qwen/qwen3.8-27b',apiKey:'gsk-admin-one-1',fallbacks:[{id:'f1',baseUrl:'https://openrouter.ai/api/v1',model:'g',addKeys:'sk-admin-two-2\nsk-admin-three-3'}]}});
    doc.querySelector('.side-btn[data-tab=overview],.side-btn:not([data-tab=allie])').click();await sleep(60);doc.querySelector('.side-btn[data-tab=allie]').click();await sleep(180);
    const card=doc.querySelector('.route-card');
    check('Allie tab opens with saved fallback routes and shows keys only as hints',Boolean(card)&&card.querySelectorAll('.key-chip').length===2&&!/admin-(one|two|three)/.test(doc.body.innerHTML));
    card.querySelector('.key-chip').click();await sleep(20);
    doc.querySelector('#allie-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(140);
    const kept=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='allie'").get().value);
    check('removing one chip removes one key and a plain save keeps the rest',kept.fallbacks[0].apiKey==='sk-admin-three-3'&&kept.apiKey==='gsk-admin-one-1',kept);
  }

  doc.querySelector('.side-btn[data-tab=settings]').click();await sleep(90);
  doc.querySelector('[data-act="import-json"]').click();await sleep(80);
  setValue('imp-mode','merge');
  setValue('imp-raw',JSON.stringify({announcements:[{id:'ann_merged',title:'Merged Notice',body:'From JSON',active:true}]}));
  doc.getElementById('sheet-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(160);
  check('native backup merge imports announcement into SQLite',db.prepare("SELECT COUNT(*) AS n FROM announcements WHERE id='ann_merged'").get().n===1);

  /* Tests, Schedule, Practice and Text & images, all saved to the phone's own database */
  const workspace=()=>JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value);
  const go=async(tab)=>{doc.querySelector(`.side-btn[data-tab=${tab}]`).click();await sleep(120);};
  const type=(sel,value)=>{const el=doc.querySelector(sel);if(el.type==='checkbox')el.checked=value;else el.value=value;el.dispatchEvent(new window.Event('input',{bubbles:true}));el.dispatchEvent(new window.Event('change',{bubbles:true}));};
  const press=async(sel,wait=60)=>{doc.querySelector(sel).click();await sleep(wait);};
  await go('tests');
  check('Tests tab lists every existing test',doc.querySelectorAll('.test-row').length===5);
  doc.querySelectorAll('.test-row')[2].querySelector('[data-do=open]').click();await sleep(60);
  await press('[data-do=pane][data-id=ranks]');
  const radio=doc.querySelector('input[name=rank-status][value=calculating]');radio.checked=true;radio.dispatchEvent(new window.Event('change',{bubbles:true}));await sleep(60);
  check('preview switches to "Rank is being calculated"',doc.querySelector('#preview .pv-wait')?.textContent==='Rank is being calculated');
  await press('[data-do=pane][data-id=marks]');type('[data-p$=".classAvg"]','44');
  await press('.save-bar [data-do=save]',160);
  const edited=workspace().testsCatalog[2];
  check('rank status and marks save on the phone',edited.rankStatus==='calculating'&&edited.classAvg===44&&edited.ranks[0].rank===212,edited);
  check('saving tests keeps earlier app settings',workspace().navLabels.home==='Hub');
  const rowsBefore=db.prepare('SELECT COUNT(*) AS n FROM lectures').get().n;
  await go('schedule');await press('[data-do=fill]');
  doc.getElementById('from').value='2027-01-04';doc.getElementById('to').value='2027-01-05';
  doc.getElementById('sheet-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(200);
  check('timetable fills two days in SQLite',db.prepare('SELECT COUNT(*) AS n FROM lectures').get().n===rowsBefore+6 && doc.querySelectorAll('.slot-item').length===3);
  check('timetable uses the blueprint faculty',db.prepare("SELECT COUNT(*) AS n FROM lectures WHERE faculty='Shitesh Srivastava' AND duration_min=90 AND substr(scheduled_at,1,10) IN ('2027-01-04','2027-01-05')").get().n===2);
  await go('practice');type('[data-p="practiceBoard.liveCount"]','999');await press('.save-bar [data-do=save]',160);
  check('practice counter saves',workspace().practiceBoard.liveCount===999);
  await go('design');type('[data-p="labels.missed__button"]','See answers');await press('.save-bar [data-do=save]',160);
  check('text override saves',workspace().labels['missed.button']==='See answers');
  await press('[data-do=pane][data-id=files]',120);
  check('files list marks the unused picture',doc.querySelector('[data-do=clear-files]')?.textContent.includes('1 unused'),doc.querySelector('.mod')?.textContent.slice(0,200));
  await press('[data-do=clear-files]',160);
  check('unused files are deleted through Android',bridge.files.length===1&&bridge.files[0].name==='custom.png',bridge.files);

  /* ---- lecture image: one tap from the list, the phone's own picker, nothing else changes ---- */
  await go('lectures');
  const before = db.prepare('SELECT * FROM lectures WHERE title = ?').get('Optics crash course');
  const thumb = doc.querySelector(`[data-act="image"][data-id="${before.id}"]`);
  check('each lecture row has a change-image button', Boolean(thumb));
  thumb.click(); await sleep(150);
  check('lecture image sheet offers the phone picker', doc.querySelector('.sheet h2')?.textContent === 'Lecture image' && Boolean(doc.querySelector('#sheet-form [data-native-pick="image"][data-target="f-thumb-url"]')));
  check('no web file input inside the Android app', !doc.querySelector('#sheet-form input[type=file]'));
  setValue('f-thumb-url', '/uploads/optics.png');
  check('the preview follows the address', doc.querySelector('#thumb-preview img')?.getAttribute('src') === '/uploads/optics.png');
  doc.getElementById('sheet-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await sleep(400);
  const after = db.prepare('SELECT * FROM lectures WHERE id = ?').get(before.id);
  check('lecture image saved on the phone', after.thumbnail === '/uploads/optics.png', after.thumbnail);
  check('changing the image leaves the rest of the lecture alone', ['title', 'subject_id', 'chapter_id', 'faculty', 'source_type', 'source_url', 'notes_url', 'class_type', 'scheduled_at', 'description'].every((k) => after[k] === before[k]) && Number(after.duration_min) === Number(before.duration_min) && Number(after.published) === Number(before.published), after);
  check('the list shows the new picture', doc.querySelector(`[data-act="image"][data-id="${before.id}"] img`)?.getAttribute('src') === '/uploads/optics.png');
  doc.querySelector(`[data-act="edit"][data-kind="lecture"][data-id="${before.id}"]`).click(); await sleep(150);
  check('the full lecture form uses the phone picker for image and notes', Boolean(doc.querySelector('#sheet-form [data-native-pick="image"][data-target="f-thumb-url"]')) && Boolean(doc.querySelector('#sheet-form [data-native-pick="pdf"][data-target="f-notes-url"]')));
  doc.querySelector('[data-close-sheet]').click(); await sleep(60);

  /* ---- PYQ files: the owner attaches the PDF of a paper ---- */
  await go('tests');
  if (doc.querySelector('[data-do=back]')) await press('[data-do=back]', 120);
  const fileRows = () => doc.querySelectorAll('[data-do="pyq-del"]').length;
  check('Tests tab lists the PYQ files', fileRows() === 17, fileRows());
  await press('[data-do="pyq-add"]', 120);
  check('Add PYQ file adds a row with the phone picker for PDFs', fileRows() === 18 && Boolean(doc.querySelector('[data-native-pick="pdf"][data-target="p-page-pyqFiles-17-url"]')));
  type('[data-p="page.pyqFiles.17.title"]', 'Shift 1 · 24 Jan');
  type('[data-p="page.pyqFiles.17.url"]', '/uploads/jee-main.pdf');
  await press('.save-bar [data-do=save]', 200);
  const savedFile = workspace().pyqFiles.at(-1);
  check('PYQ file saved on the phone', savedFile.paper === 'JEE Mains 2025' && savedFile.title === 'Shift 1 · 24 Jan' && savedFile.url === '/uploads/jee-main.pdf' && savedFile.kind === 'paper', savedFile);
  check('saving PYQ files keeps the lecture image', db.prepare('SELECT thumbnail FROM lectures WHERE id = ?').get(before.id).thumbnail === '/uploads/optics.png');
  await press('[data-do="pyq-del"][data-n="17"]', 120); await press('.save-bar [data-do=save]', 200);
  check('a PYQ file can be removed', workspace().pyqFiles.length === 17, workspace().pyqFiles.length);

  /* Repeated edits of an ALLEN-sourced test use the real Admin UI and native SQLite. */
  const sourceDoc = workspace();
  const target = sourceDoc.testsCatalog[0];
  Object.assign(target, {
    sourceId: 'EDIT-FOREVER', localEdited: false, score: 20, maxScore: 100,
    status: 'attempted', resultsOut: true, rankingMode: 'official',
    rankEvidence: [{ label: 'Test Rank', testId: 'EDIT-FOREVER', total: 5, complete: true, includesSelf: true, originalScore: 20, source: 'allen', buckets: [100, 80, 60, 40, 20].map(score => ({ score, count: 1 })) }],
  });
  await window.__nativeRequest('/api/admin/settings', { method: 'POST', body: { workspace: { testsCatalog: sourceDoc.testsCatalog } } });
  await go('settings');
  doc.getElementById('settings-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await sleep(200);
  await go('tests');
  if (doc.querySelector('[data-do=back]')) await press('[data-do=back]');
  type('[data-p="tests.0.score"]', '90');
  await press('.save-bar [data-do=save]', 180);
  let protectedTest = workspace().testsCatalog[0];
  check('editing score in actual Admin protects the SQLite row and calculates cohort rank', protectedTest.score === 90 && protectedTest.localEdited === true && protectedTest.ranks[0].rank === 2, protectedTest.ranks);
  type('[data-p="tests.0.score"]', '50');
  await press('.save-bar [data-do=save]', 180);
  protectedTest = workspace().testsCatalog[0];
  check('the same protected test can be edited again with a new accurate cohort position', protectedTest.score === 50 && protectedTest.localEdited === true && protectedTest.ranks[0].rank === 4, protectedTest);
  const incomingTests = workspace().testsCatalog;
  incomingTests[0] = { ...incomingTests[0], score: 15, localEdited: false };
  await window.__nativeRequest('/api/admin/settings', { method: 'POST', body: { importSource: 'allen', workspace: { testsCatalog: incomingTests } } });
  check('native ALLEN import cannot overwrite that edited score', workspace().testsCatalog[0].score === 50);
  const nativeLibrary = await window.__nativeRequest('/api/admin/data');
  const manualLecture = await window.__nativeRequest('/api/admin/lectures', { method: 'POST', body: { title: 'Protected manual lecture', subjectId: nativeLibrary.subjects[0].id } });
  await window.__nativeRequest('/api/admin/lectures/' + manualLecture.lecture.id, { method: 'PUT', body: { title: 'Unwanted API title', importSource: 'allen' } });
  const protectedLecture = (await window.__nativeRequest('/api/admin/data')).lectures.find(l => l.id === manualLecture.lecture.id);
  check('native SQLite atomically marks and protects manual lecture writes', protectedLecture.title === 'Protected manual lecture' && workspace().allenMarks.lectures[manualLecture.lecture.id].localEdited === true);

  console.log('\nruntime errors: ' + (errors.length ? errors.join(' | ') : 'none'));
  check('no runtime errors', errors.length === 0);
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { console.log('failed: ' + fails.join(', ')); process.exit(1); }
})().catch((err) => { console.error('suite crashed:', err); process.exit(1); });
