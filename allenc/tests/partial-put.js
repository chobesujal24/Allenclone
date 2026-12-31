'use strict';
/* Regression test: partial PUT/PATCH toggles from the admin panel must not 400.
 * Spawns the real server.js with an isolated SQLite database and exercises the
 * HTTP admin endpoints (subjectFields / lectureFields fallbacks). */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');

const APP = path.join(__dirname, '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function runPartialPutTests(check) {
  console.log('\nserver.js partial PUT toggles (real HTTP + SQLite)');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-put-'));
  const dbFile = path.join(tmp, 'allenc.db');
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: APP,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      ALLENC_DB: dbFile,
      SESSION_SECRET: require('node:crypto').randomBytes(32).toString('hex'),
      SUPABASE_URL: '', // this suite is about the local library, without accounts
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });

  const base = 'http://127.0.0.1:' + port;
  let cookie = '';
  async function call(pathname, method = 'GET', body) {
    const res = await fetch(base + pathname, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    let data = {};
    try { data = await res.json(); } catch { /* empty */ }
    return { status: res.status, data };
  }

  try {
    let ready = false;
    for (let i = 0; i < 40; i += 1) {
      try { ready = (await call('/api/health')).data.ok === true; } catch { /* booting */ }
      if (ready) break;
      await sleep(100);
    }
    check('partial PUT: server boots with isolated SQLite DB', ready, serverLog.slice(-300));

    const login = await call('/api/admin/login', 'POST', { password: 'allen2026' });
    check('partial PUT: admin login succeeds', login.status === 200, login);

    const data = (await call('/api/admin/data')).data;
    const subjectId = data.subjects[0] && data.subjects[0].id;
    const lectureId = data.lectures[0] && data.lectures[0].id;
    check('partial PUT: seeded subject + lecture exist', Boolean(subjectId && lectureId));

    const beforeSubject = data.subjects.find((s) => s.id === subjectId);
    const hide = await call('/api/admin/subjects/' + subjectId, 'PUT', { visible: false });
    check('PUT { visible } returns 200 (not 400)', hide.status === 200, hide);
    check('PUT { visible } keeps existing.name', hide.data.subject && hide.data.subject.name === beforeSubject.name, hide.data.subject);
    check('PUT { visible } keeps existing.description', hide.data.subject && hide.data.subject.description === beforeSubject.description);
    check('PUT { visible } applies the toggle', hide.data.subject && hide.data.subject.visible === false);

    const show = await call('/api/admin/subjects/' + subjectId, 'PATCH', { visible: true });
    check('PATCH { visible } returns 200', show.status === 200, show);
    check('PATCH { visible } keeps the name', show.data.subject && show.data.subject.name === beforeSubject.name);

    const beforeLecture = data.lectures.find((l) => l.id === lectureId);
    const unpublish = await call('/api/admin/lectures/' + lectureId, 'PUT', { published: false });
    check('PUT { published } returns 200 (not 400)', unpublish.status === 200, unpublish);
    check('PUT { published } keeps existing.title', unpublish.data.lecture && unpublish.data.lecture.title === beforeLecture.title, unpublish.data.lecture);
    check('PUT { published } applies the toggle', unpublish.data.lecture && unpublish.data.lecture.published === false);
    check('PUT { published } keeps faculty/description', unpublish.data.lecture
      && unpublish.data.lecture.faculty === beforeLecture.faculty
      && unpublish.data.lecture.description === beforeLecture.description);

    const sqlite = new (require('node:sqlite').DatabaseSync)(dbFile, { readOnly: true });
    const saved = sqlite.prepare('SELECT title,published FROM lectures WHERE id=?').get(lectureId);
    check('partial PUT is committed to disk before the HTTP response', saved.title === beforeLecture.title && saved.published === 0);
    sqlite.close();
    const republish = await call('/api/admin/lectures/' + lectureId, 'PATCH', { published: true });
    check('PATCH { published } returns 200', republish.status === 200, republish);
    check('PATCH { published } keeps the title', republish.data.lecture && republish.data.lecture.title === beforeLecture.title);

    const noTitle = await call('/api/admin/lectures/' + lectureId, 'PUT', { title: ' ' });
    check('explicit blank lecture title is rejected', noTitle.status === 400, noTitle);
    const noName = await call('/api/admin/subjects/' + subjectId, 'PUT', { name: '   ' });
    check('explicit blank name is still rejected', noName.status === 400, noName);

    /* ---- chapter description, reorder, bulk, workspace, allie, import, reset ---- */
    const chapCreated = await call('/api/admin/chapters', 'POST', { subjectId, title: 'Vectors', description: 'Dot & cross products' });
    check('chapter description saved on POST', chapCreated.status === 201 && chapCreated.data.chapter.description === 'Dot & cross products');
    const pubWithChap = (await call('/api/content')).data;
    check('chapter description reaches /api/content', pubWithChap.chapters.some((c) => c.id === chapCreated.data.chapter.id && c.description === 'Dot & cross products'));

    const reversedIds = data.subjects.map((s) => s.id).reverse();
    const reordered = await call('/api/admin/reorder', 'POST', { kind: 'subjects', ids: reversedIds });
    check('POST /api/admin/reorder succeeds', reordered.status === 200);
    const afterReorder = (await call('/api/content')).data.subjects.map((s) => s.id);
    check('reordered subject order reaches students', afterReorder[0] === reversedIds[0]);

    const bulkUnpub = await call('/api/admin/lectures/bulk', 'POST', { ids: [lectureId], action: 'unpublish' });
    check('bulk unpublish updates lecture', bulkUnpub.status === 200 && bulkUnpub.data.affected === 1);
    const bulkPub = await call('/api/admin/lectures/bulk', 'POST', { ids: [lectureId], action: 'publish' });
    check('bulk publish restores lecture', bulkPub.status === 200 && bulkPub.data.affected === 1);

    await call('/api/admin/allie', 'POST', {
      provider: 'custom',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.1-8b-instant',
      apiKey: 'gsk_keep_this_secret_9999',
      heroTitle: 'Ask Mentor AI',
      allowAnonymous: false,
      quickReplies: ['Step by step', 'Give shortcut'],
    });
    const pubAllie = (await call('/api/content')).data.allie;
    check('custom Allie hero, quick replies and anon toggle reach students', pubAllie.heroTitle === 'Ask Mentor AI' && pubAllie.allowAnonymous === false && pubAllie.quickReplies.length === 2);

    const backupSnap = (await call('/api/admin/data')).data;
    check('admin data includes activity metrics and masks Allie key', Boolean(backupSnap.activity) && !JSON.stringify(backupSnap).includes('gsk_keep_this_secret_9999'));

    const imported = await call('/api/admin/import', 'POST', {
      mode: 'replace',
      backup: {
        settings: { appName: 'ALLEN Pro', tagline: 'Restored', workspace: { enrolledBadge: 'SCHOLAR BATCH', navLabels: { home: 'Dashboard' }, faqs: [{ q: 'Test Q?', a: 'Test A.' }] } },
        subjects: [{ id: 'sub_imp', name: 'Imported Physics', icon: 'physics', color: '#112233', visible: true, order: 1 }],
        chapters: [{ id: 'chap_imp', subjectId: 'sub_imp', title: 'Imported Kinematics', description: '1D & 2D', order: 1 }],
        lectures: [{ id: 'lec_imp', subjectId: 'sub_imp', chapterId: 'chap_imp', title: 'Imported Lesson', sourceType: 'none', classType: 'offline', published: true, order: 1 }],
        announcements: [{ id: 'ann_imp', title: 'Imported Notice', body: 'Welcome back', active: true }],
      },
    });
    check('backup import replaces catalog cleanly', imported.status === 200 && imported.data.counts.subjects === 1 && imported.data.counts.lectures === 1);
    const allieAfterImport = (await call('/api/admin/allie')).data.config;
    check('backup import preserves saved Allie API key', allieAfterImport.hasKey === true && allieAfterImport.keyHint === '••••9999');
    const pubImported = (await call('/api/content')).data;
    const wsImported = JSON.parse(pubImported.settings.workspace);
    check('imported workspace settings persist', pubImported.settings.appName === 'ALLEN Pro' && wsImported.enrolledBadge === 'SCHOLAR BATCH' && wsImported.navLabels.home === 'Dashboard' && wsImported.faqs.length === 1);

    const resetDemo = await call('/api/admin/reset', 'POST', { target: 'demo' });
    check('demo reset restores starter subjects while keeping admin session', resetDemo.status === 200 && (await call('/api/admin/data')).data.subjects.length === 4);
  } finally {
    child.kill('SIGTERM');
    await sleep(150);
    if (!child.killed) child.kill('SIGKILL');
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
};

/* Standalone: `node tests/partial-put.js` runs this suite on its own with a pass/fail summary. */
if (require.main === module) {
  let passed = 0; const failures = [];
  const check = (name, ok, info) => { if (ok) { passed++; console.log('  PASS  ' + name); } else { failures.push(name); console.error('  FAIL  ' + name, info ?? ''); } };
  module.exports(check).then(() => {
    console.log(`\n${passed} passed, ${failures.length} failed`);
    if (!passed) { console.error('no checks ran'); process.exitCode = 1; }
    if (failures.length) { console.log('failed: ' + failures.join(', ')); process.exitCode = 1; }
  }, (error) => { console.error('suite crashed:', error); process.exit(1); });
}
