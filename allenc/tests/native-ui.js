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

  window.ALLEN_SUPABASE = { url: '', publishableKey: '' }; // this suite is about the phone's own library, without accounts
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
  check('profile offers Settings', profileText.includes('Settings'));
  check('profile has full-width setting rows', doc.querySelectorAll('.rows .row').length >= 10);

  const before = doc.documentElement.getAttribute('data-theme');
  doc.querySelector('[data-action="theme"]').dispatchEvent(new window.Event('click', { bubbles: true }));
  check('App Theme toggle switches the theme', doc.documentElement.getAttribute('data-theme') !== before);
  check('theme choice is persisted to SQLite', Boolean(db.prepare("SELECT value FROM settings WHERE key = 'client.allenc.theme'").get()));
  doc.querySelector('[data-action="theme"]').dispatchEvent(new window.Event('click', { bubbles: true }));

  /* 1:1 blueprint screens across categories 01-07 */
  check('profile displays App Version 6.27.2', profileText.includes('App Version 6.27.2'));

  window.location.hash = '#/personal-details'; await sleep(200);
  check('personal details shows Student, Parent and Batch cards', doc.body.textContent.includes('Student Details') && doc.body.textContent.includes('Parent Details') && doc.body.textContent.includes('Mentorship'));

  window.location.hash = '#/noticeboard'; await sleep(200);
  check('noticeboard renders IMPORTANT pills and PDF chips', Boolean(doc.querySelector('.notices .m em')) && Boolean(doc.querySelector('.files i')));

  window.location.hash = '#/settings'; await sleep(200);
  check('settings renders 4 app permission toggles', doc.querySelectorAll('.set-row[role="switch"]').length === 4);
  check('settings holds the admin panel and backup links', Boolean(doc.querySelector('[data-action="admin"]')) && Boolean(doc.querySelector('[data-action="export"]')));
  window.Notification = { requestPermission: async () => 'denied' };
  doc.querySelector('[data-perm="notification"]').click(); await sleep(60);
  check('a denied permission stays off', doc.querySelector('[data-perm="notification"]').getAttribute('aria-checked') === 'false');
  window.Notification = { requestPermission: async () => 'granted' };
  doc.querySelector('[data-perm="notification"]').click(); await sleep(60);
  check('a granted permission is saved in SQLite', JSON.parse(window.__nativeKV.get('allenc.permissions.Aarav')).notification === true);

  window.location.hash = '#/study'; await sleep(200);
  check('study tab renders Ongoing Topics, Browse tiles and Continue learning', doc.body.textContent.includes('Ongoing') && doc.querySelectorAll('.book').length === 3 && doc.body.textContent.includes('Continue learning'));

  window.location.hash = '#/subject/sub_chemistry'; await sleep(200);
  check('subject chapters renders All Chapters accordion and checkmarks', doc.body.textContent.includes('All Chapters') && doc.querySelectorAll('.tick').length === 3);

  window.location.hash = '#/doubts'; await sleep(200);
  check('allie landing starts with the My Doubts pill open',Boolean(doc.querySelector('.allie-hist.open')));
  check('allie landing renders the mascot, composer and Module Solutions CTA', Boolean(doc.querySelector('.allie-live .al-phones')) && Boolean(doc.querySelector('.allie-hist.open')) && Boolean(doc.querySelector('#allie-quick-text')) && doc.body.textContent.includes('Search Module Solutions'));

  window.location.hash = '#/tests'; await sleep(200);
  check('tests tab renders Performance Report, Mock Test zone and PYQ Solutions', doc.body.textContent.includes('Test Performance Report') && doc.body.textContent.includes('JEE MAINS') && doc.querySelectorAll('.pyqs button').length === 7);

  window.location.hash = '#/test-result/test_minor_nov30'; await sleep(200);
  check('test result analytics renders score ring, rank carousel and Marks Summary', Boolean(doc.querySelector('.ring')) && doc.querySelectorAll('.ranks > div').length === 5 && doc.body.textContent.includes('Where can you improve?'));
  doc.querySelector('[data-action="res-tab"][data-tab="subjects"]').click(); await sleep(100);
  check('test result Subjects tab renders color-coded subject report card', doc.querySelectorAll('.report-card').length === 3 && doc.body.textContent.includes('Low scoring topics'));

  window.location.hash = '#/test-missed/test_minor_dec27'; await sleep(200);
  check('missed test uses its own picture', doc.querySelector('.missed-page img')?.getAttribute('src') === '/assets/art/missed.webp');
  window.location.hash = '#/practice'; await sleep(200);
  check('custom practice opens the progress screen', doc.querySelector('.prog-top')?.textContent.includes('7') && doc.querySelector('.prog-top .pct')?.textContent === '57%' && doc.querySelectorAll('.prog-subs>div').length === 3);
  check('weekly target and leaderboard render', doc.querySelector('.prog-goal').textContent.includes('50 Qs.') && doc.querySelectorAll('.prog-weeks button').length === 6 && doc.querySelector('.prog-row.you').textContent.includes('PIONEER HEIGHTS CAMPUS'));
  doc.querySelector('.prog-foot [data-go]').click(); await sleep(200);
  check('practice more opens the question builder', Boolean(doc.querySelector('[data-action="start-round"]')) && Boolean(doc.querySelector('[data-back="#/practice"]')));
  window.location.hash = '#/home'; await sleep(200);
  doc.querySelector('[data-action="htu-open"]').click(); await sleep(60);
  check('a story ring opens the full-screen viewer', doc.querySelectorAll('.story .s-bars i').length === 3 && doc.querySelector('.story h2').textContent === 'Get Homework Daily');
  doc.querySelector('.story [data-story="next"]').click();
  check('the next slide is Module Questions', doc.querySelector('.story h2').textContent === 'Module Questions');
  doc.querySelector('.story [data-story="close"]').click(); await sleep(260);
  check('closing the story returns to Home', !doc.querySelector('.story') && Boolean(doc.querySelector('.qa-grid')));
  window.location.hash = '#/test-missed/test_minor_dec27'; await sleep(200);
  check('missed test screen renders 20% improvement copy and Answer key', doc.body.textContent.includes('Looks like you missed this test') && doc.body.textContent.includes('Answer key'));

  window.location.hash = '#/break'; await sleep(200);
  check('break tab renders Personal Mentor and Recharge and reset cards', doc.body.textContent.includes('Guidance and Support') && doc.body.textContent.includes('Mental health survey') && doc.body.textContent.includes('Professional help'));

  window.location.hash = '#/home';
  await sleep(200);
  check('home still renders after navigating back', doc.querySelectorAll('.qa-grid .qa').length >= 7);
  doc.querySelector('[data-action="wn-toggle"]').click();
  check('WHAT\'S NEW pill expands the New ALLIE drawer', doc.querySelector('#wn-drawer')?.classList.contains('open') === true);
  check('home renders Your tests, How to use and Referral/Tablet banners', doc.body.textContent.includes('How to use ALLEN app') && Boolean(doc.querySelector('.refer')) && Boolean(doc.querySelector('.tablet')));

  /* ---- sample recordings must be H.264: Chrome and the Android WebView cannot decode MPEG-4 Part 2 ---- */
  for (const name of ['units', 'functions', 'backbonding']) check(`${name}.mp4 is H.264`, fs.readFileSync(path.join(APP, 'assets', 'lessons', name + '.mp4')).includes('avc1'));

  /* ---- PYQ zone opens papers as files, not a quiz of sample questions ---- */
  const opened = [];
  window.AllenNative.openExternal = (url) => opened.push(url);
  const catalog = window.AllenCatalog;
  check('sample questions carry no exam label', catalog.defaults.questions.every((q) => !q.exam));
  const relabelled = catalog.read({ questions: [{ id: 'q1', subjectId: 'sub_physics', prompt: catalog.defaults.questions[0].prompt, options: ['Acceleration', 'Distance'], exam: 'JEE Mains 2025' }, { id: 'own', subjectId: 'sub_physics', prompt: 'Owner question', options: ['a', 'b'], exam: 'JEE Mains 2025' }] }).questions;
  check('a saved copy of a sample question loses the old label, an owner question keeps its own', relabelled[0].exam === '' && relabelled[1].exam === 'JEE Mains 2025', relabelled);
  window.location.hash = '#/pyq'; await sleep(200);
  const pyqRows = [...doc.querySelectorAll('.pyq-zone .pyq-row')];
  check('PYQ zone lists the seven papers', pyqRows.length === 7, pyqRows.length);
  check('PYQ zone is not a quiz launcher', !doc.querySelector('[data-action="start-round"]') && !doc.querySelector('.pyq-practice'));
  const adv26 = pyqRows.find((r) => r.textContent.includes('JEE Advance 2026'));
  check('a paper with files says how many', Boolean(adv26) && adv26.textContent.includes('4 PDFs'), adv26 && adv26.textContent);
  check('a paper without a file is marked', pyqRows.find((r) => r.textContent.includes('JEE Mains 2024'))?.textContent.includes('Not added yet') === true);
  adv26.click(); await sleep(200);
  const pyqLinks = [...doc.querySelectorAll('[data-action="pyq-open"]')];
  check('the paper page lists its four PDFs', doc.querySelector('.page-head')?.textContent.includes('JEE Advance 2026') && pyqLinks.length === 4 && pyqLinks[0].textContent.includes('Paper 1 · English') && pyqLinks[0].textContent.includes('jeeadv.ac.in'), pyqLinks.map((f) => f.textContent));
  pyqLinks[0].click(); await sleep(60);
  check('tapping a paper opens the official PDF', opened.length === 1 && opened[0] === 'https://jeeadv.ac.in/past_qps/2026_1_English.pdf', opened);
  check('no typed questions are passed off as the paper', doc.body.textContent.includes('No questions from this paper have been typed in for practice.'));
  window.location.hash = '#/pyq-paper/1'; await sleep(200);
  check('a paper with nothing attached says so', doc.querySelector('.pyq-none')?.textContent.includes('hasn’t been added yet') === true);
  window.location.hash = '#/tests'; await sleep(200);
  check('Tests tab tiles open the paper page', doc.querySelector('.pyqs button')?.dataset.go === '#/pyq-paper/0');

  /* ---- the bottom bar hides while the soft keyboard is open ---- */
  window.location.hash = '#/doubts'; await sleep(250);
  const root = doc.documentElement, box = doc.querySelector('#allie-quick-text');
  check('Allie landing has the bar and the doubt box', Boolean(doc.querySelector('.nav')) && Boolean(box));
  const tall = window.innerHeight;
  const viewport = (h) => { window.innerHeight = h; window.dispatchEvent(new window.Event('resize')); };
  check('the bar shows before typing', !root.hasAttribute('data-keyboard'));
  box.focus();
  check('focusing the doubt box hides the bar at once', root.hasAttribute('data-keyboard'));
  viewport(tall - 320); await sleep(1050);
  check('the bar stays hidden while the keyboard covers the screen', root.hasAttribute('data-keyboard'));
  viewport(tall);
  check('closing the keyboard with Back shows the bar although the box keeps focus', !root.hasAttribute('data-keyboard') && doc.activeElement === box);
  viewport(tall - 320);
  check('tapping the focused box again hides the bar again', root.hasAttribute('data-keyboard'));
  box.blur(); viewport(tall); await sleep(100);
  check('leaving the box shows the bar', !root.hasAttribute('data-keyboard'));
  box.focus(); await sleep(1050);
  check('no soft keyboard appeared: the bar comes back by itself', !root.hasAttribute('data-keyboard'));
  box.blur();

  console.log('\nruntime errors: ' + (errors.length ? errors.join(' | ') : 'none'));
  check('no runtime errors', errors.length === 0);
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { console.log('failed: ' + fails.join(', ')); process.exit(1); }
})().catch((err) => { console.error('suite crashed:', err); process.exit(1); });
