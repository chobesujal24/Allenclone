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

  /* Every number of a test result is editable and round-trips exactly. */
  doc.querySelector('.side-btn[data-tab=workspace]').click();await sleep(120);
  doc.querySelector('[data-pane=blueprint]').click();await sleep(80);
  const testItem=doc.querySelector('[data-test="test_minor_nov30"]');testItem.open=true;
  const allWorkspace=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value);
  const allOthers=allWorkspace.testsCatalog.filter(t=>t.id!=='test_minor_nov30');
  const before=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value).testsCatalog.find(t=>t.id==='test_minor_nov30');
  check('test editor opens with the current test data',testItem.querySelector('[name="t_score"]').value==='2' && testItem.querySelector('[name="s_name"]').value==='MATHS' && testItem.querySelectorAll('[data-rank]').length===5 && testItem.querySelectorAll('[data-topic]').length===10);
  const setField=(root,name,value)=>{const el=root.querySelector(`[name="${name}"]`);el.value=String(value);return el;};
  setField(testItem,'t_score','57'); setField(testItem,'t_avg','61');
  const phys=testItem.querySelectorAll('[data-subject]')[2]; phys.querySelector('[name="s_score"]').value='44';
  const click=el=>el.dispatchEvent(new window.MouseEvent('click',{bubbles:true,cancelable:true}));
  click(phys.querySelector('[data-add="low"]')); const added=[...phys.querySelector('[data-list="low"]').children];
  const last=added[added.length-1]; last.querySelector('[name="lt_name"]').value='Wave Optics'; last.querySelector('[name="lt_max"]').value='16'; last.querySelector('[name="lt_correct"]').value='2'; last.querySelector('[name="lt_incorrect"]').value='2';
  click(testItem.querySelector('[data-add="rank"]')); const ranks=[...testItem.querySelector('[data-list="rank"]').children]; ranks[ranks.length-1].querySelector('[name="r_label"]').value='City Rank'; ranks[ranks.length-1].querySelector('[name="r_rank"]').value='12'; ranks[ranks.length-1].querySelector('[name="r_total"]').value='80';
  click(testItem.querySelector('[data-add="leader"]')); const leaders=[...testItem.querySelector('[data-list="leader"]').children]; leaders[leaders.length-1].querySelector('[name="l_name"]').value='Ira Mehta'; leaders[leaders.length-1].querySelector('[name="l_score"]').value='77';
  const summary=testItem.querySelector('[name="m_incorrect"]'); summary.value='25';
  doc.querySelector('#student-settings').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(250);
  const savedTest=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value).testsCatalog.find(t=>t.id==='test_minor_nov30');
  check('score, class average and marks summary save exactly',savedTest.score===57 && savedTest.classAvg===61 && savedTest.summary.incorrect===25 && savedTest.summary.incorrectMarks===before.summary.incorrectMarks);
  check('subject score saves and untouched subject fields are kept',savedTest.subjects[2].score===44 && savedTest.subjects[2].name==='PHYSICS' && savedTest.subjects[2].lowTopics[0].name==='Geometrical Optics');
  check('new low scoring topic saves with unattempted derived from marks',savedTest.subjects[2].lowTopics.at(-1).name==='Wave Optics' && savedTest.subjects[2].lowTopics.at(-1).max===16 && savedTest.subjects[2].lowTopics.at(-1).unattempted===0);
  check('new rank card and leaderboard student save',savedTest.ranks.length===6 && savedTest.ranks[5].label==='City Rank' && savedTest.ranks[5].rank===12 && savedTest.leaderboard.at(-1).name==='Ira Mehta' && savedTest.leaderboard.at(-1).score===77);
  { const now=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value).testsCatalog; check('all other tests are unchanged',now.length===allWorkspace.testsCatalog.length && now.filter(t=>t.id!=='test_minor_nov30').every((t,i)=>JSON.stringify(t)===JSON.stringify(allOthers[i]))); }
  check('summary line shows the saved title and date',testItem.querySelector('.t-sum').textContent.includes('MINOR TEST'));
  db.prepare("UPDATE settings SET value=? WHERE key='workspace'").run(JSON.stringify({...JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value),testsCatalog:JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value).testsCatalog.map(t=>t.id==='test_minor_nov30'?before:t)}));
  /* Dedicated Tests sidebar tab, test duplication, multi-PDF notices & How-to-use stories */
  doc.querySelector('.side-btn[data-tab=tests]').click();await sleep(120);
  check('dedicated Tests sidebar tab opens Tests & Mentor editor directly',!doc.querySelector('[data-panel="blueprint"]').hidden && doc.querySelectorAll('[data-test]').length===5);
  click(doc.querySelector('[data-test="test_minor_nov30"] [data-editor="dup-test"]'));
  check('duplicating a test clones its 3 subject reports',doc.querySelectorAll('[data-test]').length===6 && doc.querySelectorAll('[data-test]')[3].querySelectorAll('[data-subject]').length===3);
  click(doc.querySelectorAll('[data-test]')[3].querySelector('[data-editor="remove"]'));
  const firstNotice=doc.querySelector('[data-notice="nt_1"]');
  check('multi-PDF notice opens with both attachments intact',firstNotice.querySelectorAll('[data-nfile]').length===2);
  click(doc.querySelector('[data-pane="home"]'));
  doc.querySelector('[data-htu="homework"] [name="htu_title"]').value='Daily Work';
  doc.querySelector('#student-settings').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(180);
  const wsAfterHtu=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='workspace'").get().value);
  check('How-to-use stories and multi-PDF notice attachments persist in SQLite',wsAfterHtu.howToUse[0].title==='Daily Work' && wsAfterHtu.notices[0].attachments.length===2);

  doc.querySelector('.side-btn[data-tab=allie]').click();await sleep(180);
  check('Allie AI tab renders in native admin',Boolean(doc.querySelector('#allie-form')));
  click(doc.querySelector('#allie-key-toggle'));
  check('Allie API key Show/Hide toggle switches input type',doc.querySelector('#allie-key').type==='text');
  doc.querySelector('#allie-hero-title').value='Ask Physics Mentor';
  doc.querySelector('#allie-free-url').value='https://text.pollinations.ai/openai';
  doc.querySelector('#allie-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(140);
  const allieSaved=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='allie'").get().value);
  check('Allie AI customization persists in SQLite',allieSaved.heroTitle==='Ask Physics Mentor' && allieSaved.baseUrl==='https://text.pollinations.ai/openai');

  doc.querySelector('.side-btn[data-tab=settings]').click();await sleep(90);
  doc.querySelector('[data-act="import-json"]').click();await sleep(80);
  setValue('imp-mode','merge');
  setValue('imp-raw',JSON.stringify({announcements:[{id:'ann_merged',title:'Merged Notice',body:'From JSON',active:true}]}));
  doc.getElementById('sheet-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));await sleep(160);
  check('native backup merge imports announcement into SQLite',db.prepare("SELECT COUNT(*) AS n FROM announcements WHERE id='ann_merged'").get().n===1);

  console.log('\nruntime errors: ' + (errors.length ? errors.join(' | ') : 'none'));
  check('no runtime errors', errors.length === 0);
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { console.log('failed: ' + fails.join(', ')); process.exit(1); }
})().catch((err) => { console.error('suite crashed:', err); process.exit(1); });
