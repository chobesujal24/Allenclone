'use strict';
/* Owner tools: the test catalogue model, partial saves, rank privacy, bulk classes,
 * uploaded files and AI settings. Runs the real server over HTTP with its own database. */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const assert = require('assert');
const catalog = require('../public/js/catalog.js');
const allie = require('../public/js/allie-core.js');

const APP = path.join(__dirname, '..');
const same = (a, b) => { try { assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b))); return true; } catch { return false; } };
const freePort = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

module.exports = async function runOwnerTools(check) {
  console.log('\nOwner tools (catalogue, ranks, timetable, files, AI settings)');

  /* ---- the test model */
  const doc = catalog.read('');
  const nov = doc.testsCatalog.find((t) => t.id === 'test_minor_nov30');
  check('reference tests keep their marks, ranks and topics', doc.testsCatalog.length === 5 && nov.score === 2 && nov.maxScore === 300 && nov.classAvg === 40 && nov.ranks.length === 5 && nov.subjects.map((s) => s.score).join() === '1,-8,9' && nov.subjects[2].lowTopics[0].name === 'Geometrical Optics');
  check('a date is read from the printed labels', doc.testsCatalog.map((t) => t.date).join() === '2026-12-27,2026-12-06,2026-11-30,2026-11-01,2026-10-11');
  check('printed dates match the app', catalog.dates.label('2026-11-01') === '1 Nov' && catalog.dates.full('2026-11-30') === '30th Nov,2026' && catalog.dates.full('2026-10-22') === '22nd Oct,2026' && catalog.dates.full('2026-10-12') === '12th Oct,2026');
  check('percentile formula reproduces every reference rank', [...nov.ranks, ...nov.subjects].every((r) => catalog.percentile(r.rank, r.total) === r.percentile));
  check('reading a saved document changes nothing', same(catalog.read(JSON.stringify(doc)), doc));
  const v14 = { ...doc, testsCatalog: doc.testsCatalog.map(({ date, time, visible, stripText, rankStatus, rankMessage, answerKeyUrl, ...old }) => old), howToUse: [{ id: 'homework', title: 'Homework', color: '#EC4899', glyph: 'HW', summary: 'Old text', target: '#/planner' }] };
  const up = catalog.read(JSON.stringify(v14));
  check('a 1.4 library upgrades without losing test data', same(up.testsCatalog, doc.testsCatalog) && up.howToUse[0].slides.length === 3);
  const odd = catalog.read({ testsCatalog: [{ id: 'a', score: 'x', maxScore: 0, durationMin: 9999, solutionUrl: 'javascript:alert(1)', rankStatus: 'nope', subjects: [{ name: 'Bio', lowTopics: [{ name: '' }] }] }, { id: 'a' }] }).testsCatalog;
  check('bad values are cleaned and ids stay unique', odd[0].score === 0 && odd[0].maxScore === 1 && odd[0].durationMin === 600 && odd[0].solutionUrl === '' && odd[0].rankStatus === 'published' && odd[0].subjects[0].lowTopics.length === 0 && odd[0].id !== odd[1].id);

  /* ---- what a student receives */
  const set = (extra) => JSON.parse(catalog.publish({ testsCatalog: doc.testsCatalog.map((t) => (t.id === nov.id ? { ...t, ...extra } : t)) })).testsCatalog.find((t) => t.id === nov.id);
  const waiting = set({ rankStatus: 'calculating' });
  check('"being calculated" keeps marks but removes every rank', waiting.score === 2 && waiting.ranks.every((r) => r.rank === 0) && waiting.subjects.every((s) => s.rank === 0 && !s.percentile) && waiting.leaderboard.length === 0);
  const held = set({ resultsOut: false });
  check('an unreleased result carries no marks', held.score === 0 && !held.subjects.length && !held.ranks.length);
  check('a hidden test is not sent at all', set({ visible: false }) === undefined);

  /* ---- AI settings */
  const cfg = allie.merge('', { maxTokens: 99999, timeout: 1, basePrompt: 'You are a strict examiner.', placeholder: '', morph: false });
  check('AI limits are clamped and text falls back', cfg.maxTokens === 8000 && cfg.timeout === 5 && cfg.placeholder === 'Type, scan or speak your doubt' && cfg.morph === false);
  check('custom system prompt replaces the introduction', allie.systemPrompt(cfg, {}).startsWith('You are a strict examiner.'));
  let asked = null;
  const fake = (body, okay = true) => async (url, options) => { asked = { url, headers: options.headers }; return { ok: okay, status: okay ? 200 : 401, json: async () => body, text: async () => JSON.stringify(body) }; };
  const own = allie.merge('', { provider: 'custom', baseUrl: 'https://api.example.com/v1/', apiKey: 'sk-test', model: 'm' });
  const models = await allie.listModels(own, { fetch: fake({ data: [{ id: 'b' }, { id: 'a' }] }) });
  check('model list is read from the owner\u2019s API', models.join() === 'a,b' && asked.url === 'https://api.example.com/v1/models' && asked.headers.Authorization === 'Bearer sk-test');
  const denied = await allie.listModels(own, { fetch: fake({ error: { message: 'bad key' } }, false) }).catch((e) => e.message);
  check('a rejected key is explained', /401.*bad key/.test(denied), denied);

  /* ---- real server */
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-owner-'));
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: APP, stdio: 'ignore', env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ALLENC_DB: path.join(dir, 'a.db'), SESSION_SECRET: 'owner-tools', SUPABASE_URL: '' } });
  const base = `http://127.0.0.1:${port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, cookie: res.headers.get('set-cookie'), data: await res.json().catch(() => ({})) };
  };
  try {
    for (let i = 0; i < 50; i += 1) { if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
    check('owner endpoints reject visitors', (await call('GET', '/api/admin/uploads')).status === 401 && (await call('POST', '/api/admin/lectures/bulk', { action: 'create', lectures: [{}] })).status === 401 && (await call('POST', '/api/admin/allie/models', {})).status === 401);
    cookie = (await call('POST', '/api/admin/login', { password: 'allen2026' })).cookie.split(';')[0];
    const read = async () => catalog.read((await call('GET', '/api/admin/data')).data.settings.workspace);

    await call('POST', '/api/admin/settings', { workspace: { goal: 77, navLabels: { home: 'Hub' } } });
    await call('POST', '/api/admin/settings', { workspace: { labels: { 'missed.title': 'You were away' } } });
    const saved = await read();
    check('saving one section leaves the others alone', saved.goal === 77 && saved.navLabels.home === 'Hub' && saved.labels['missed.title'] === 'You were away' && same(saved.testsCatalog, doc.testsCatalog));

    await call('POST', '/api/admin/settings', { workspace: { testsCatalog: saved.testsCatalog.map((t) => (t.id === nov.id ? { ...t, rankStatus: 'calculating', rankMessage: 'Rank after recheck' } : t)) }, requireCode: false });
    const content = (await call('GET', '/api/content')).data;
    const shown = JSON.parse(content.settings.workspace).testsCatalog.find((t) => t.id === nov.id);
    check('student API never exposes a rank that is being calculated', shown.rankMessage === 'Rank after recheck' && !JSON.stringify(shown).includes('212'));
    check('the owner still sees the real rank', (await read()).testsCatalog.find((t) => t.id === nov.id).ranks[0].rank === 212);

    const row = (time) => ({ title: 'OFFLINE PHYSICS CLASS', subjectId: 'sub_physics', faculty: 'Neeraj Kumar', durationMin: 90, scheduledAt: time, classType: 'offline', sourceType: 'none' });
    const made = await call('POST', '/api/admin/lectures/bulk', { action: 'create', lectures: [row('2027-01-04T02:30:00.000Z'), row('2027-01-05T02:30:00.000Z')] });
    check('a timetable is added in one request', made.status === 201 && made.data.ids.length === 2);
    const count = (await call('GET', '/api/admin/data')).data.lectures.length;
    const broken = await call('POST', '/api/admin/lectures/bulk', { action: 'create', lectures: [row('2027-01-06T02:30:00.000Z'), { title: 'No subject' }] });
    check('one bad class stops the whole batch', broken.status === 400 && (await call('GET', '/api/admin/data')).data.lectures.length === count);

    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const a = (await call('POST', '/api/admin/upload', { dataUrl: png })).data.url, b = (await call('POST', '/api/admin/upload', { dataUrl: png })).data.url;
    await call('POST', '/api/admin/settings', { workspace: { images: { mentor: a } } });
    const listed = (await call('GET', '/api/admin/uploads')).data.files, find = (url) => listed.find((f) => f.url === url);
    check('uploads show where they are used', find(a).used.length === 1 && find(b).used.length === 0);
    check('unsafe file names are refused', (await call('DELETE', '/api/admin/uploads', { names: ['../server.js', '.gitkeep'] })).status === 400);
    await call('DELETE', '/api/admin/uploads', { names: [a, b].map((u) => u.split('/').pop()) });
    check('deleted uploads are gone', (await fetch(base + a)).status === 404 && fs.existsSync(path.join(APP, 'server.js')));
  } finally {
    child.kill();
  }
};

/* Standalone: `node tests/owner-tools.js` runs this suite on its own with a pass/fail summary. */
if (require.main === module) {
  let passed = 0; const failures = [];
  const check = (name, ok, info) => { if (ok) { passed++; console.log('  PASS  ' + name); } else { failures.push(name); console.error('  FAIL  ' + name, info ?? ''); } };
  module.exports(check).then(() => {
    console.log(`\n${passed} passed, ${failures.length} failed`);
    if (!passed) { console.error('no checks ran'); process.exitCode = 1; }
    if (failures.length) { console.log('failed: ' + failures.join(', ')); process.exitCode = 1; }
  }, (error) => { console.error('suite crashed:', error); process.exit(1); });
}
