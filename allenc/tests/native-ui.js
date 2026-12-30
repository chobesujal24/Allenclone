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

const haptics = [];
function makeBridge() {
  return {
    isNative: () => '1',
    haptic: (kind) => { haptics.push(String(kind)); },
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

  /* ---- Home header: WHAT'S NEW folds on the way down and blooms back on any scroll up ---- */
  window.location.hash = '#/home'; await sleep(250);
  // An earlier check leaves the drawer open, and an open drawer rests the header: start closed.
  if (doc.querySelector('#wn-drawer.open')) { doc.querySelector('.wn-close').click(); await sleep(60); }
  check('(the drawer is closed to begin with)', !doc.querySelector('#wn-drawer.open'));
  let pageY = 0, pageTall = 4000;
  const jumps = [];
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => pageY });
  Object.defineProperty(root, 'scrollHeight', { configurable: true, get: () => pageTall });
  window.scrollTo = (...where) => { jumps.push(where); };
  const scrollPage = async (y) => { pageY = y; window.dispatchEvent(new window.Event('scroll')); await sleep(50); };
  const folded = () => doc.querySelector('.home-head').classList.contains('compact');
  check('WHAT\'S NEW sits in a collapsible .news-wrap > .news-row', Boolean(doc.querySelector('.home-head > .news-wrap > .news-row > .whatsnew')));
  check('Home starts with the header open', !folded());
  await scrollPage(10); await scrollPage(20);
  check('a short scroll near the top leaves it open', !folded());
  await scrollPage(40);
  check('scrolling down folds the header (.home-head.compact)', folded());
  await scrollPage(300); await scrollPage(600);
  check('it stays folded on the way down', folded());
  await scrollPage(599);
  check('a 1 px wobble is ignored', folded());
  await scrollPage(593);
  check('less than 12 px up is not enough', folded());
  await scrollPage(586);
  check('scrolling up 12 px opens it again, mid-page (scrollY 586)', !folded() && pageY === 586);
  await scrollPage(596); await scrollPage(606);
  check('scrolling down again folds it again', folded());
  window.StudyApp.render(); await sleep(60);
  check('a re-render keeps the folded state', folded());
  await scrollPage(pageTall - window.innerHeight);
  check('still folded at the end of the page', folded());
  pageTall -= 60; await scrollPage(pageTall - window.innerHeight);
  check('the end of a page that got shorter does not count as a scroll up', folded());
  pageTall += 60;
  await scrollPage(3);
  check('at the top it is always open', !folded());

  /* ---- the drawer opens where the page is, and the header rests meanwhile ---- */
  await scrollPage(40); await scrollPage(300); await scrollPage(600); await scrollPage(580);
  check('(open again at scrollY 580)', !folded());
  jumps.length = 0;
  doc.querySelector('.whatsnew').click(); await sleep(60);
  check('tapping WHAT\'S NEW mid-page opens the drawer without scrolling to the top', doc.querySelector('#wn-drawer').classList.contains('open') && jumps.length === 0 && pageY === 580, jumps);
  await scrollPage(640); await scrollPage(700);
  check('the header rests while the drawer is open', !folded());
  doc.querySelector('.wn-close').click(); await sleep(60);
  check('× closes it, again without moving the page', !doc.querySelector('#wn-drawer').classList.contains('open') && jumps.length === 0, jumps);
  await scrollPage(720); await scrollPage(740);
  check('the header follows the scroll again afterwards', folded());
  pageY = 0;

  /* ---- haptics go through the bridge ---- */
  haptics.length = 0;
  doc.querySelector('.nav-btn[data-go="#/study-home"]').click(); await sleep(250);
  check('a tab change calls AllenNative.haptic("tick")', haptics.join() === 'tick', haptics);
  doc.querySelector('.nav-btn[data-go="#/study-home"]').click(); await sleep(100);
  check('tapping the tab that is already open does not', haptics.join() === 'tick', haptics);
  window.StudyApp.haptic('threshold'); window.StudyApp.haptic('confirm');
  check('threshold and confirm reach the bridge too', haptics.join() === 'tick,threshold,confirm', haptics);

  /* ---- no stretch, no native scrollbar: the shipped sources ---- */
  const source = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
  const shellCss = source('public', 'css', 'shell.css'), accountCss = source('public', 'css', 'account.css'), screensCss = source('public', 'css', 'screens.css'), accountJs = source('public', 'js', 'account.js');
  check('shell.css: html, body have overscroll-behavior: none', /html, body \{[^}]*overscroll-behavior:none;overscroll-behavior-y:none/.test(shellCss));
  check('account.css: html, body have overscroll-behavior: none', /html,body[^{]*\{overscroll-behavior:none;overscroll-behavior-y:none\}/.test(accountCss) && !accountCss.includes('overscroll-behavior-y:contain'));
  check('screens.css: the header is pinned at top:0 and folds as a grid row', /\.home-head \{position:sticky;top:0;z-index:7;background:var\(--canvas\)/.test(screensCss) && /\.news-wrap \{display:grid;grid-template-rows:1fr;[^}]*transition:grid-template-rows 340ms cubic-bezier\(\.22,1,\.36,1\)/.test(screensCss) && /\.home-head\.compact \.news-wrap \{grid-template-rows:0fr/.test(screensCss) && !screensCss.includes('top:-7.5rem'));
  check('the pill shrinks to .48 from its top centre and fades', /\.home-head\.compact \.whatsnew \{transform:translateY\(-\.8rem\) scale\(\.48\);opacity:0;pointer-events:none\}/.test(screensCss) && /\.news-row \{[^}]*overflow:hidden;min-height:0\}/.test(shellCss) && /\.whatsnew \{[^}]*transform-origin:center top;[^}]*transition:transform 340ms cubic-bezier\(\.22,1,\.36,1\),opacity 240ms ease/.test(shellCss));
  check('account.css: the pull disc is a solid #1D74E8 42 px circle with a shadow', /\.pull \{[^}]*width:42px;height:42px;[^}]*border-radius:50%;[^}]*background:#1D74E8;[^}]*box-shadow:/.test(accountCss));
  check('account.js: touchmove is not passive and cancels only a downward pull', /if \(dy > 0 && event\.cancelable\) event\.preventDefault\(\);/.test(accountJs) && /\}, \{ passive: false \}\);/.test(accountJs) && accountJs.includes("haptic?.('threshold')") && accountJs.includes("haptic?.('confirm')"));
  const javaDir = ['android', 'app', 'src', 'main', 'java', 'com', 'allenc', 'study'], activityJava = source(...javaDir, 'MainActivity.java'), bridgeJava = source(...javaDir, 'Bridge.java');
  check('MainActivity.java: the WebView never over-scrolls (OVER_SCROLL_NEVER)', activityJava.includes('webView.setOverScrollMode(View.OVER_SCROLL_NEVER);'));
  check('MainActivity.java: both native scrollbars are off', activityJava.includes('webView.setVerticalScrollBarEnabled(false);') && activityJava.includes('webView.setHorizontalScrollBarEnabled(false);'));
  check('Bridge.java: haptic(kind) is a JavascriptInterface that plays on the UI thread', /@JavascriptInterface\s+public void haptic\(String kind\)/.test(bridgeJava) && /runOnUiThread\([\s\S]{0,220}performHapticFeedback\(effect, HapticFeedbackConstants\.FLAG_IGNORE_VIEW_SETTING\)/.test(bridgeJava));
  check('Bridge.java: each effect has its fallback for older Android', ['GESTURE_THRESHOLD_ACTIVATE', 'CLOCK_TICK', 'HapticFeedbackConstants.CONFIRM', 'VIRTUAL_KEY', 'VERSION_CODES.UPSIDE_DOWN_CAKE', 'VERSION_CODES.R'].every((word) => bridgeJava.includes(word)));

  console.log('\nruntime errors: ' + (errors.length ? errors.join(' | ') : 'none'));
  check('no runtime errors', errors.length === 0);
  console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { console.log('failed: ' + fails.join(', ')); process.exit(1); }
})().catch((err) => { console.error('suite crashed:', err); process.exit(1); });
