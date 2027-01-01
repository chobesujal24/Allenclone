'use strict';
/* Accounts and sync. Phones run the shipped pages on their own SQLite files (phone.js) and the web
 * runs the real server.js; all of them talk to one in-memory Supabase (mock-supabase.js) over HTTP. */
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const startSupabase = require('./mock-supabase');
const makePhone = require('./phone');
const A = require('../public/js/account-core.js');
const C = require('../public/js/catalog.js');

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const SUJAL = /Sujal|Chobe|student\.11@|3224|CSJN|1000000001|Neeraj|Shitesh|Daya Shankar|PIONEER|test_minor|NURTURE|Backbonding/i;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const fill = (w, values) => { for (const [name, value] of Object.entries(values)) { const el = w.document.querySelector(`[name="${name}"]`); el.value = value; el.dispatchEvent(new w.Event('input', { bubbles: true })); } };
const submit = (w, id) => w.document.getElementById(id).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
// What admin.js does for every call: write locally, then tell the sync client.
const adminApi = async (w, url, options) => { const answer = await w.__nativeRequest(url, options); w.AllenCloud.wrote(url, options, answer); return answer; };
const text = (w) => w.document.body.textContent;
const workspace = (row) => row.payload.settings.workspace;

module.exports = async function runCloudSync(check) {
  /* ------------------------------------------------------------- rules */
  console.log('\nAccount rules');
  const blank = A.blankPayload({ name: 'Riya Sen', email: 'riya@mail.test', grade: '12th', exam: 'NEET' });
  check('a clean account holds only what the person typed', workspace({ payload: blank }).name === 'Riya Sen' && blank.lectures.length + blank.chapters.length + blank.announcements.length === 0 && !SUJAL.test(JSON.stringify(blank)));
  check('the exam decides the subjects', blank.subjects.map((s) => s.name).join() === 'Physics,Chemistry,Biology' && A.blankPayload({ exam: 'MHT-CET' }).subjects[2].name === 'Maths');
  const holes = C.merge(JSON.stringify(blank.settings.workspace), { personalDetails: { gender: '' }, wellbeing: {}, testsCatalog: null, notices: 'x', timetable: undefined });
  check('missing or broken fields never fall back to the default account', !SUJAL.test(JSON.stringify(holes)) && holes.testsCatalog.length === 0, holes.personalDetails);
  check('a file cannot turn a clean account into the default one', !SUJAL.test(JSON.stringify(C.adopt(JSON.stringify(blank.settings.workspace), { blank: false, name: 'X' }))));
  const doc = A.toPayload(require('../lib/seed').seedData('s', 'h'));
  check('a library survives the trip to one document and back', A.same(A.toPayload(A.fromPayload(JSON.parse(JSON.stringify(doc)), true)), doc));
  const base = A.toPayload(A.fromPayload(blank, false)), here = JSON.parse(JSON.stringify(base)), there = JSON.parse(JSON.stringify(base));
  here.settings.workspace.phone = '111'; here.subjects[0].icon = 'general'; here.chapters.push({ id: 'c1', title: 'Mine' }); there.settings.workspace.goal = 80; there.subjects[0].name = 'Bio'; there.subjects.splice(1, 1); there.chapters.push({ id: 'c2', title: 'Theirs' });
  const both = A.merge3(base, here, there);
  check('two devices\u2019 edits are combined, down to one field of one row', both.settings.workspace.phone === '111' && both.settings.workspace.goal === 80 && both.subjects[0].icon === 'general' && both.subjects[0].name === 'Bio' && both.subjects.length === 2 && both.chapters.length === 2, both.subjects);
  check('practice answers from two devices are joined, not replaced', A.mergeAttempts([{ id: 'a', ok: true, day: '2026-01-01', at: 1 }], [{ id: 'a', ok: true, day: '2026-01-01', at: 1 }, { id: 'b', ok: false, day: '2026-01-02', at: 2 }]).length === 2);
  check('secret keys are recognised', A.isSecretKey('sb_secret_abc') && A.isSecretKey(`x.${Buffer.from('{"role":"service_role"}').toString('base64url')}.y`) && !A.isSecretKey('sb_publishable_abc') && !A.isSecretKey(`x.${Buffer.from('{"role":"anon"}').toString('base64url')}.y`));
  const shipped = ['public', 'lib', 'server.js', 'supabase'].flatMap(function walk(p) { const full = path.join(__dirname, '..', p); return fs.statSync(full).isDirectory() ? fs.readdirSync(full).flatMap((n) => walk(path.join(p, n))) : /\.(js|html|sql)$/.test(p) ? [full] : []; });
  check('no secret key is shipped in any source file', !shipped.some((f) => /sb_secret_[A-Za-z0-9]{8,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/.test(fs.readFileSync(f, 'utf8'))));

  /* ------------------------------------------------------------ import */
  console.log('\nImport');
  const sample = A.readImport(JSON.stringify(A.sampleTemplate()), base);
  check('the sample template imports without a single note', sample.ok && !sample.warnings.length && sample.found.length >= 10, sample.warnings);
  const loose = A.readImport('Here you go:\n```json\n' + JSON.stringify({ profile: { name: 'Riya', class: '12th', exam: 'NEET' }, mentor: { name: 'Asha' }, batches: [{ name: 'N-1' }], tests: [{ title: 'Unit test', date: '12 Jan 2027' }], timetable: [{ subject: 'biology', start: '8:00', end: '9:30' }, { subject: 'Biology', start: '10:00', end: '9:00' }], questions: [{ subject: 'Physics', question: 'Unit of force?', options: ['Joule', 'Newton'], answer: 'Newton' }] }) + '\n```', base);
  check('short names and a pasted AI answer are understood', loose.ok && loose.doc.workspace.testsCatalog[0].date === '2027-01-12' && loose.doc.workspace.timetable[0].start === '08:00' && loose.doc.workspace.questions[0].options[0] === 'Newton' && loose.doc.workspace.wellbeing.mentorName === 'Asha', loose.doc && loose.doc.workspace);
  const neet = A.readImport(JSON.stringify(A.sampleTemplate({ exam: 'NEET', grade: '12th' })), blank);
  check('the sample follows the student\u2019s exam', neet.ok && !neet.warnings.length && neet.doc.subjects.map((s) => s.name).join() === 'Physics,Chemistry,Biology' && !/maths/i.test(JSON.stringify(neet.doc)), neet.warnings);
  check('rows that cannot be used are explained', loose.warnings.some((m) => /later end/.test(m)), loose.warnings);
  // Export JSON on a phone running 1.5 writes its raw tables: settings as a list, columns in snake_case.
  const raw = require('../lib/seed').seedData('s', 'h'), rawWs = { ...C.read(raw.settings.workspace), goal: 71 };
  const phoneExport = { exportedAt: 'x', meta: [], admin: [{ id: 1, salt: 's', hash: 'h' }], settings: [{ key: 'appName', value: 'ALLEN' }, { key: 'accessCode', value: 'ALNC-2026' }, { key: 'workspace', value: JSON.stringify(rawWs) }, { key: 'client.allenc.theme', value: 'dark' }],
    subjects: raw.subjects.map(({ order, visible, ...x }) => ({ ...x, ord: order, visible: 1 })), chapters: raw.chapters.map(({ order, subjectId, ...x }) => ({ ...x, subject_id: subjectId, ord: order })),
    lectures: raw.lectures.map((x) => ({ id: x.id, subject_id: x.subjectId, chapter_id: x.chapterId, title: x.title, description: x.description, faculty: x.faculty, duration_min: x.durationMin, thumbnail: x.thumbnail, notes_url: x.notesUrl, class_type: x.classType, source_type: x.sourceType, source_url: x.sourceUrl, free: x.free ? 1 : 0, published: x.published ? 1 : 0, scheduled_at: x.scheduledAt, ord: x.order || 0 })), announcements: raw.announcements, progress: [], doubts: [] };
  const old15 = A.readImport(JSON.stringify(phoneExport), doc), moved = old15.ok && A.planImport({ ...doc, settings: { workspace: doc.settings.workspace } }, old15, 'replace');
  check('an export from a 1.5 phone imports completely', old15.ok && !old15.warnings.length && moved.lectures.length === 19 && moved.lectures.filter((l) => l.published).length === 18 && moved.lectures.some((l) => l.durationMin === 42 && l.notesUrl && l.sourceType === 'mp4') && moved.chapters.length === 60 && moved.settings.workspace.goal === 71 && moved.settings.workspace.testsCatalog.length === 5, old15.warnings.length ? old15.warnings : moved && [moved.lectures.length, moved.chapters.length]);
  check('broken files are refused with a reason', !A.readImport('{"a":1,}').ok && !A.readImport('[]').ok && !A.readImport('{"x":1}').ok && !A.readImport('').ok);
  const kept = A.planImport({ ...base, settings: { workspace: base.settings.workspace } }, A.readImport({ tests: [{ title: 'T', date: '2027-02-01' }] }, base), 'replace');
  check('sections that are not in the file are kept', kept.subjects.length === 3 && kept.settings.workspace.name === 'Riya Sen' && kept.settings.workspace.testsCatalog.length === 1);

  /* ------------------------------------------------------------ phones */
  console.log('\nThe default ALNC-2026 account on two phones');
  const cloud = await startSupabase();
  const phones = [], phone = () => { const p = makePhone(cloud); phones.push(p); return p; };
  cloud.sql.addUser('sujal@mail.test', 'sujal-pass-1'); cloud.sql.claim('sujal@mail.test');
  const rowOf = (email) => cloud.state.workspaces.find((r) => r.owner_id === (cloud.state.users.find((u) => u.email === email) || {}).id);
  const one = phone(), two = phone();
  let w = await one.open();
  check('the login screen offers Sign In and Create Account', [...w.document.querySelectorAll('[role=tab]')].map((b) => b.textContent).join() === 'Sign In,Create Account');
  const refused = async (p, url, method, body) => { try { await p.call(w, url, method, body); return 0; } catch (e) { return e.status; } };
  check('nothing opens without an account: not the library, not Admin, not the old shared password', await refused(one, '/api/content') === 401 && await refused(one, '/api/admin/login', 'POST', { password: 'allen2026' }) === 401 && await refused(one, '/api/admin/data') === 401 && await refused(one, '/api/session', 'POST', { name: 'X', code: 'ALNC-2026' }) === 400);
  check('no Sujal data shows before signing in', !/Sujal|3224/.test(text(w)));
  w.document.querySelector('[data-acct=code]').click();
  fill(w, { email: 'sujal@mail.test', password: 'wrong-pass' }); submit(w, 'account-form');
  await one.until(() => w.document.querySelector('.error').textContent, 'an error');
  check('ALNC-2026 needs Sujal\u2019s own password', /incorrect/i.test(w.document.querySelector('.error').textContent) && !w.document.querySelector('.qa-grid'));
  fill(w, { password: 'sujal-pass-1' }); submit(w, 'account-form');
  await one.until(() => w.document.querySelector('.qa-grid'), 'home');
  w.location.hash = '#/profile'; await sleep(150);
  check('ALNC-2026 loads the full Sujal Chobe library', text(w).includes('Sujal Chobe') && w.StudyApp.state.ui.testsCatalog.length === 5 && w.StudyApp.state.ui.personalDetails.batches.length === 2 && w.StudyApp.state.content.chapters.length === 60);
  check('and stores it in the cloud', workspace(rowOf('sujal@mail.test')).name === 'Sujal Chobe' && rowOf('sujal@mail.test').payload.lectures.length === 19 && rowOf('sujal@mail.test').is_default_owner);
  check('the profile shows no sync status, dot or wording', !w.document.querySelector('[data-sync]') && !w.document.querySelector('.sync-row') && !/Synced|Syncing|Saved locally/i.test(text(w)));

  let v = await two.open();
  fill(v, { login: 'sujal@mail.test', password: 'sujal-pass-1' }); submit(v, 'account-form');
  await two.until(() => v.document.querySelector('.qa-grid'), 'home on phone two');
  const admin = await one.open('admin.html');
  check('Admin opens straight away for the signed-in account', Boolean(admin.document.querySelector('.sidebar')) && !admin.document.querySelector('#login-form'));
  const tests = A.parse((await one.call(admin, '/api/admin/data')).settings.workspace).testsCatalog; tests[0].title = 'EDITED ON PHONE ONE';
  await adminApi(admin, '/api/admin/settings', { method: 'POST', body: JSON.stringify({ workspace: { testsCatalog: tests } }) });
  await one.until(() => workspace(rowOf('sujal@mail.test')).testsCatalog[0].title === 'EDITED ON PHONE ONE', 'the save to reach the cloud');
  check('an Admin save reaches Supabase by itself', true);
  await v.AllenCloud.sync(); await two.until(() => v.StudyApp.state.ui.testsCatalog[0].title === 'EDITED ON PHONE ONE', 'phone two to update');
  check('and appears on the other phone', true);

  /* A protected edit lives in the real mocked Supabase workspace, not only this device. */
  let protectedRows = A.parse((await one.call(admin, '/api/admin/data')).settings.workspace).testsCatalog;
  protectedRows[1] = { ...protectedRows[1], sourceId: 'SHARED-EDIT', localEdited: false, score: 40 };
  await adminApi(admin, '/api/admin/settings', { method: 'POST', body: JSON.stringify({ workspace: { testsCatalog: protectedRows } }) });
  await admin.AllenCloud.sync(); await v.AllenCloud.sync();
  const staleRows = A.parse((await two.call(v, '/api/admin/data')).settings.workspace).testsCatalog;
  protectedRows = A.parse((await one.call(admin, '/api/admin/data')).settings.workspace).testsCatalog;
  protectedRows[1] = { ...protectedRows[1], score: 111, localEdited: true, editedAt: '2027-02-01T10:00:00.000Z' };
  await adminApi(admin, '/api/admin/settings', { method: 'POST', body: JSON.stringify({ workspace: { testsCatalog: protectedRows } }) });
  await admin.AllenCloud.sync();
  staleRows[1] = { ...staleRows[1], score: 17, localEdited: false };
  await v.StudyApp.post('/api/admin/settings', { importSource: 'allen', workspace: { testsCatalog: staleRows } });
  await v.AllenCloud.sync(); await admin.AllenCloud.sync();
  check('Supabase keeps manual edit when another device uploads a stale API score', workspace(rowOf('sujal@mail.test')).testsCatalog[1].score === 111 && workspace(rowOf('sujal@mail.test')).testsCatalog[1].localEdited === true);
  let secondEdit = A.parse((await two.call(v, '/api/admin/data')).settings.workspace).testsCatalog;
  secondEdit[1] = { ...secondEdit[1], score: 222, localEdited: true, editedAt: '2027-02-01T10:01:00.000Z' };
  await v.StudyApp.post('/api/admin/settings', { workspace: { testsCatalog: secondEdit } });
  await v.AllenCloud.sync(); await admin.AllenCloud.sync();
  check('a later manual edit on the other device can change the protected score again', workspace(rowOf('sujal@mail.test')).testsCatalog[1].score === 222 && A.parse((await one.call(admin, '/api/admin/data')).settings.workspace).testsCatalog[1].score === 222);

  console.log('\nOffline and at the same time');
  one.online = false;
  await adminApi(admin, '/api/admin/settings', { method: 'POST', body: JSON.stringify({ workspace: { phone: '98000 11111' } }) });
  await admin.AllenCloud.sync();
  check('offline edits are kept and the status says so', admin.AllenCloud.status().text === 'Offline — saved locally, will sync when online' && admin.document.querySelector('[data-sync]').dataset.state === 'offline');
  await v.StudyApp.post('/api/admin/settings', { workspace: { goal: 77 } }); await v.AllenCloud.sync();
  one.online = true; await admin.AllenCloud.sync(); await v.AllenCloud.sync();
  const merged = workspace(rowOf('sujal@mail.test'));
  check('edits made on both phones survive', merged.phone === '98000 11111' && merged.goal === 77 && merged.testsCatalog[0].title === 'EDITED ON PHONE ONE', [merged.phone, merged.goal]);
  check('both phones end up with the same library', A.same((await one.call(admin, '/api/cloud/state')).payload, (await two.call(v, '/api/cloud/state')).payload));
  // Phone one saves at the very moment phone two's newer copy is on its way to it.
  await v.StudyApp.post('/api/admin/settings', { workspace: { slogan: 'From phone two' } }); await v.AllenCloud.sync();
  const real = admin.fetch; let slipped = false;
  admin.fetch = async (url, options) => { const answer = await real(url, options); if (!slipped && /select=revision,payload/.test(url)) { slipped = true; await one.call(admin, '/api/admin/settings', 'POST', { workspace: { cta: 'Saved meanwhile' } }); } return answer; };
  await admin.AllenCloud.sync(); admin.fetch = real; await admin.AllenCloud.sync(); await v.AllenCloud.sync();
  const raced = workspace(rowOf('sujal@mail.test'));
  check('an edit saved while a newer copy arrives is not lost', slipped && raced.cta === 'Saved meanwhile' && raced.slogan === 'From phone two', [slipped, raced.cta, raced.slogan]);
  const idle = cloud.state.log.length; await admin.AllenCloud.sync();
  check('with nothing new, a check is three small reads', cloud.state.log.length - idle === 3 && !cloud.state.log.slice(idle).some((l) => /^(POST|PATCH|DELETE)|payload/.test(l)), cloud.state.log.slice(idle));

  one.close(); one.online = false;
  w = await one.open();
  check('a cold launch without internet stays signed in and shows the library', Boolean(w.document.querySelector('.qa-grid')) && w.StudyApp.state.ui.phone === '98000 11111');
  one.online = true; cloud.state.tokens.clear();
  check('an expired token is renewed without asking again', await w.AllenCloud.sync() === true && w.AllenCloud.signedIn);

  console.log('\nAI keys stay on the device');
  {
    const KEYS = /gsk-phone-main-1|sk-or-phone-two-2|gsk-old-upload-3/;
    const own = async (phone, win2) => (await phone.call(win2, '/api/admin/allie')).config;
    await w.StudyApp.post('/api/admin/allie', { provider: 'custom', baseUrl: 'https://api.groq.com/openai/v1', model: 'qwen/qwen3.8-27b', apiKey: 'gsk-phone-main-1', fallbacks: [{ id: 'or', baseUrl: 'https://openrouter.ai/api/v1', model: 'g', addKeys: 'sk-or-phone-two-2' }] });
    await w.AllenCloud.sync(); await v.AllenCloud.sync();
    check('routes sync to Supabase without any key', rowOf('sujal@mail.test').payload.settings.allie.fallbacks[0].model === 'g' && !KEYS.test(JSON.stringify(cloud.state)));
    const other = await own(two, v);
    check('the other phone gets the routes and asks for its own keys', other.fallbacks.length === 1 && !other.hasKey && !other.fallbacks[0].hasKey, other);
    await v.StudyApp.post('/api/admin/settings', { workspace: { goal: 78 } }); await v.StudyApp.post('/api/admin/allie', { teacher: 'Meera' }); await v.AllenCloud.sync(); await w.AllenCloud.sync();
    let here = await own(one, w);
    check('pulling a newer copy keeps the keys saved on this phone', here.teacher === 'Meera' && here.hasKey && here.fallbacks[0].hasKey, here);
    // A copy uploaded by 1.7.11 or earlier still holds its key in the cloud.
    const row = rowOf('sujal@mail.test'); row.payload.settings.allie.apiKey = 'gsk-old-upload-3'; row.revision += 1;
    await v.AllenCloud.sync(); await v.AllenCloud.sync(); await w.AllenCloud.sync();
    here = await own(one, w);
    check('a key uploaded by an older version is removed from the cloud, and a phone without one keeps it', !KEYS.test(JSON.stringify(cloud.state)) && (await own(two, v)).keyHint.endsWith('ad-3') && here.keyHint.endsWith('in-1'), [(await own(two, v)).keyHint, here.keyHint]);
    await w.StudyApp.post('/api/admin/allie', { clearKey: true, fallbacks: [] }); await v.StudyApp.post('/api/admin/allie', { clearKey: true }); await w.AllenCloud.sync(); await v.AllenCloud.sync(); await w.AllenCloud.sync();
  }
  {
    const kept = A.keepKeys(JSON.stringify({ baseUrl: 'https://other.example/v1', fallbacks: [{ id: 'a', baseUrl: 'https://x.test/v1' }] }), JSON.stringify({ baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'k1', fallbacks: [{ id: 'a', baseUrl: 'https://x.test/v2', apiKey: 'k2' }] }));
    check('a synced change of provider does not send it the old provider’s key', JSON.parse(kept).apiKey === '' && JSON.parse(kept).fallbacks[0].apiKey === 'k2', kept);
  }

  console.log('\nProgress, practice, doubts and files');
  const app = w.StudyApp, lec = 'lec_phy_1';
  await app.post('/api/progress', { entries: [{ lectureId: lec, percent: 64, seconds: 27, updatedAt: new Date().toISOString() }] });
  app.store('attempts', [{ id: 'q1', ok: true, day: '2026-12-01', at: 1 }]); v.StudyApp.store('attempts', [{ id: 'q2', ok: false, day: '2026-12-02', at: 2 }]); app.store('mistakes', ['q2']);
  await app.post('/api/admin/allie', { provider: 'library' });
  const asked = await app.post('/api/doubts', { text: 'Why is range maximum at 45 degrees?', image: PNG });
  await w.AllenCloud.sync(); await w.AllenCloud.filesDone(); await v.AllenCloud.sync(); await v.AllenCloud.filesDone(); await w.AllenCloud.sync(); await sleep(60);
  check('watch progress follows the account', (await two.call(v, '/api/progress')).progress.find((r) => r.lectureId === lec)?.seconds === 27);
  check('practice from both phones adds up', v.StudyApp.load('attempts', []).length === 2 && app.load('attempts', []).length === 2 && v.StudyApp.load('mistakes', [])[0] === 'q2', [v.StudyApp.load('attempts', []), app.load('attempts', [])]);
  const theirs = (await two.call(v, '/api/doubts')).doubts;
  check('Allie doubts follow too', theirs.length === 1 && theirs[0].id === asked.doubt.id);
  const photo = A.filesIn(await two.call(v, `/api/doubts/${asked.doubt.id}`))[0];
  check('a doubt photo is stored as a file and copied to the other phone', Boolean(photo) && fs.existsSync(path.join(two.uploads, photo)), photo);
  await app.api(`/api/admin/doubts/${asked.doubt.id}`, { method: 'DELETE' }); await w.AllenCloud.sync(); await v.AllenCloud.sync();
  check('a deleted doubt is gone everywhere and stays gone', !(await two.call(v, '/api/doubts')).doubts.length && !(await one.call(w, '/api/doubts')).doubts.length);
  await app.api('/api/admin/reset', { method: 'POST', body: JSON.stringify({ target: 'progress' }) }); await w.AllenCloud.sync(); await v.AllenCloud.sync(); await v.StudyApp.refresh({ force: true }); await v.AllenCloud.sync();
  check('cleared progress does not come back from another phone', !(await two.call(v, '/api/progress')).progress.length && !(await one.call(w, '/api/progress')).progress.length, (await two.call(v, '/api/progress')).progress);
  const picture = (await one.call(w, '/api/admin/upload', 'POST', { filename: 'cover.png', dataUrl: PNG })).url;
  await app.api('/api/admin/lectures/lec_phy_2', { method: 'PUT', body: JSON.stringify({ thumbnail: picture }) });
  await w.AllenCloud.sync(); await w.AllenCloud.filesDone(); await v.AllenCloud.sync(); await v.AllenCloud.filesDone();
  const sujalId = rowOf('sujal@mail.test').owner_id, file = path.basename(picture);
  check('a lecture image is uploaded to the account\u2019s own folder', cloud.state.files.has(`${sujalId}/${file}`), [...cloud.state.files.keys()]);
  check('and arrives on the other phone under the same address', fs.existsSync(path.join(two.uploads, file)) && v.StudyApp.lecture('lec_phy_2').thumbnail === picture);

  // Phone two hears about a picture before phone one has finished uploading it.
  const key = `${sujalId}/${file}`, parcel = cloud.state.files.get(key); cloud.state.files.delete(key); fs.rmSync(path.join(two.uploads, file)); two.close();
  v = await two.open(); await v.AllenCloud.sync(); await v.AllenCloud.filesDone(); const early = fs.existsSync(path.join(two.uploads, file));
  cloud.state.files.set(key, parcel); await v.AllenCloud.sync(); await v.AllenCloud.filesDone();
  check('a picture that is still being uploaded is fetched as soon as it is there', !early && fs.existsSync(path.join(two.uploads, file)));
  const intruder = await (await fetch(`${cloud.url}/auth/v1/signup`, { method: 'POST', headers: { apikey: cloud.key }, body: JSON.stringify({ email: 'intruder@mail.test', password: 'intruder-1' }) })).json();
  const lured = await two.open('index.html', `#access_token=${intruder.access_token}&refresh_token=${intruder.refresh_token}&expires_in=3600`);
  check('a link with someone else\u2019s session never replaces the signed-in account', lured.AllenCloud.user.email === 'sujal@mail.test' && lured.StudyApp.state.ui.name === 'Sujal Chobe' && !/access_token/.test(lured.location.href));

  /* ---------------------------------------------------------- new users */
  console.log('\nA new account');
  const three = phone();
  w = await three.open();
  w.document.querySelector('[data-acct=up]').click();
  check('Create Account asks for name, email, password and class', ['name', 'email', 'password', 'course'].every((n) => w.document.querySelector(`[name=${n}]`)) && [...w.document.querySelectorAll('[name=course] option')].some((o) => o.textContent === '12th · MHT-CET'));
  fill(w, { name: 'Riya Sen', email: 'riya@mail.test', password: 'riya-pass-1', course: '12th|MHT-CET' }); submit(w, 'account-form');
  await three.until(() => w.document.querySelector('.qa-grid'), 'home for the new user');
  const riya = rowOf('riya@mail.test'), tables = ['subjects', 'chapters', 'lectures', 'announcements'].map((t) => three.db.prepare(`SELECT * FROM ${t}`).all());
  check('the new workspace is clean in the cloud', riya && !SUJAL.test(JSON.stringify(riya)) && workspace(riya).name === 'Riya Sen' && workspace(riya).email === 'riya@mail.test' && workspace(riya).courses[0].exam === 'MHT-CET', riya && workspace(riya).name);
  check('and clean on the phone', !SUJAL.test(JSON.stringify(tables)) && !SUJAL.test(JSON.stringify(w.StudyApp.state.content)) && tables[2].length === 0);
  let leaked = ''; const crashed = [];
  for (const page of ['home', 'study', 'tests', 'break', 'profile', 'personal-details', 'noticeboard', 'practice', 'your-tests', 'pyq', 'planner', 'doubts', 'settings', 'subjects', 'notes', 'downloads', 'improvement', 'flashcards', 'order-details', 'help-support', 'whats-new']) { w.StudyApp.closeSheet(); w.location.hash = `#/${page}`; await sleep(40); if (SUJAL.test(text(w))) leaked += `${page} `; if (/undefined|NaN|\[object/.test(w.document.getElementById('view').textContent)) crashed.push(page); }
  check('no screen shows anything of the default account', leaked === '', leaked);
  check('every screen copes with an empty library', !crashed.length && !three.errors.length, [crashed, three.errors]);
  w.location.hash = '#/break'; await sleep(60); w.document.querySelector('[data-action="wb-help"]').click(); await sleep(40);
  const help = w.document.getElementById('sheet').textContent; w.StudyApp.closeSheet();
  check('a call for help never pretends that somebody was told', /can’t arrange a call/.test(help) && /14416/.test(help) && !/Send request|course owner/.test(help), help);
  check('the privacy text says that the account is stored online', /saved in your account/.test(w.StudyApp.label('legal.privacy')) && /stay on this device/.test(w.AllenCatalog.labelText['legal.privacy']));
  check('it gets its own code, never ALNC-2026', /^ALNC-[A-Z0-9]{6}$/.test(riya.access_code) && riya.is_default_owner === false, riya.access_code);
  w.location.hash = '#/home'; await sleep(80);
  check('the first screen offers Quick fill and Import JSON', Boolean(w.document.querySelector('.setup-card [data-action="setup-fill"]')) && Boolean(w.document.querySelector('.setup-card [data-action="setup-import"]')));
  const token = JSON.parse(w.__nativeKV.get('allenc.cloud.session')).access_token, rest = (url, options = {}) => fetch(cloud.url + url, { ...options, headers: { apikey: cloud.key, Authorization: `Bearer ${token}`, ...options.headers } });
  check('asking Supabase for everything returns only their own row', (await (await rest('/rest/v1/workspaces?select=owner_id')).json()).every((r) => r.owner_id === riya.owner_id));
  await rest(`/rest/v1/workspaces?owner_id=eq.${sujalId}`, { method: 'PATCH', body: '{"payload":{}}' });
  check('they cannot change Sujal\u2019s row, add to it, or take his code', workspace(rowOf('sujal@mail.test')).name === 'Sujal Chobe' && (await rest('/rest/v1/user_progress', { method: 'POST', body: JSON.stringify([{ owner_id: sujalId, kind: 'lecture', item_id: 'x', client_updated_at: '2026-01-01' }]) })).status === 403 && (await rest(`/rest/v1/workspaces?owner_id=eq.${riya.owner_id}`, { method: 'PATCH', body: '{"access_code":"alnc-2026"}' })).status === 409);
  check('nor open his files', (await rest(`/storage/v1/object/authenticated/allenc-media/${sujalId}/${file}`)).status === 400);

  console.log('\nFast setup');
  let a = await three.open('admin.html', '?setup=import');
  a.document.querySelector('.paste').open = true; a.document.getElementById('setup-raw').value = 'not json'; a.document.querySelector('[data-do=check]').click(); await sleep(30);
  check('a bad file is explained and cannot be imported', /not valid JSON/.test(a.document.querySelector('.import-report.bad')?.textContent || '') && !a.document.querySelector('[data-do=import]'));
  a.document.querySelector('[data-do=sample]').click(); await sleep(60);
  const template = three.documents.find((d) => d.name === 'allenclone-template.json');
  check('Download Sample JSON Template saves the file on the phone', Boolean(template) && Array.isArray(JSON.parse(template.body)._readme) && !SUJAL.test(template.body));
  const mine = JSON.parse(template.body); mine.settings.workspace.name = 'Riya Sen'; mine.settings.workspace.personalDetails.batches[0].batchName = 'RIYA-BATCH-7';
  a.document.getElementById('setup-raw').value = JSON.stringify(mine); a.document.querySelector('[data-do=check]').click(); await sleep(30);
  check('a good file is summarised before anything changes', /3 subjects/.test(a.document.querySelector('.import-report').textContent) && !workspace(rowOf('riya@mail.test')).testsCatalog.length, a.document.querySelector('.import-report').textContent);
  a.document.querySelector('[data-do=import]').click();
  await three.until(() => workspace(rowOf('riya@mail.test')).testsCatalog.length === 2, 'the import to reach the cloud');
  const filled = rowOf('riya@mail.test');
  check('Import JSON fills the account and Supabase', workspace(filled).personalDetails.batches[0].batchName === 'RIYA-BATCH-7' && workspace(filled).timetable.length === 3 && filled.payload.lectures.length > 30 && workspace(filled).questions.length === 1 && !workspace(filled).onboarding, filled.payload.lectures.length);
  check('the screen says what was imported', /Imported .*2 tests/.test(a.document.querySelector('.import-report.done')?.textContent || ''), a.document.querySelector('.import-report')?.textContent);

  const four = phone(); let x = await four.open();
  fill(x, { login: 'riya@mail.test', password: 'riya-pass-1' }); submit(x, 'account-form');
  await four.until(() => x.document.querySelector('.qa-grid'), 'home on the second device');
  check('a second device opens with the same data', x.StudyApp.state.ui.personalDetails.batches[0].batchName === 'RIYA-BATCH-7' && x.StudyApp.state.ui.testsCatalog.length === 2 && !x.document.querySelector('.setup-card') && !SUJAL.test(JSON.stringify(x.StudyApp.state.content)));

  let s = await four.open('admin.html', '?setup=fill');
  const type = (sel, value) => { const el = s.document.querySelector(sel); el.value = value; el.dispatchEvent(new s.Event('input', { bubbles: true })); el.dispatchEvent(new s.Event('change', { bubbles: true })); };
  type('[data-p="phone"]', '+91 90000 12345'); type('[data-p="mentor.mentorName"]', 'Asha Rao'); s.document.querySelector('[data-do=add-test]').click(); type('[data-p="tests.2.title"]', 'MAJOR TEST'); type('[data-p="tests.2.status"]', 'attempted'); type('[data-p="tests.2.score"]', '210'); type('[data-p="tests.2.rank"]', '4'); type('[data-p="tests.2.total"]', '90');
  type('[data-p="timetable.0.end"]', '07:00'); s.document.querySelector('.save-bar [data-do=save]').click(); await sleep(60);
  check('Quick fill refuses a class that ends before it starts', /end time/.test(s.document.getElementById('toast').textContent) && workspace(rowOf('riya@mail.test')).phone !== '+91 90000 12345');
  type('[data-p="timetable.0.end"]', '09:00'); s.document.querySelector('.save-bar [data-do=save]').click();
  await four.until(() => workspace(rowOf('riya@mail.test')).phone === '+91 90000 12345', 'the form to reach the cloud');
  const formed = workspace(rowOf('riya@mail.test')), major = formed.testsCatalog.find((t) => t.title === 'MAJOR TEST');
  check('Quick fill saves profile, mentor, timetable and tests at once', formed.wellbeing.mentorName === 'Asha Rao' && major.score === 210 && major.ranks[0].percentile === '96.67' && formed.testsCatalog.length === 3 && formed.testsCatalog.some((t) => t.subjects.length === 3), major);
  const ids = rowOf('riya@mail.test').payload.lectures.filter((l) => l.id.startsWith('tt_'));
  check('filling the calendar twice never doubles a class', new Set(ids.map((l) => l.scheduledAt)).size === ids.length && ids.some((l) => l.durationMin === 60), ids.length);
  await a.AllenCloud.sync();
  check('the first device follows', A.parse((await three.call(a, '/api/admin/data')).settings.workspace).phone === '+91 90000 12345');

  const put = (url, body) => adminApi(s, url, { method: 'POST', body: JSON.stringify(body) }), astro = (await put('/api/admin/subjects', { name: 'Astronomy' })).subject.id;
  await put('/api/admin/chapters', { subjectId: astro, title: 'Stars' }); await put('/api/admin/lectures', { subjectId: astro, title: 'Red giants' }); await put('/api/admin/announcements', { title: 'Star party' });
  await put('/api/admin/settings', { workspace: { practiceBoard: { liveCount: 321, showLive: true }, labels: { 'missed.button': 'See answers' }, navLabels: { home: 'Hub' } } }); await put('/api/admin/settings', { support: 'Write to me' }); await put('/api/admin/allie', { provider: 'library', teacher: 'Asha' });
  await s.AllenCloud.sync(); await a.AllenCloud.sync();
  const every = await three.call(a, '/api/admin/data'), everyWs = A.parse(every.settings.workspace);
  check('what any Admin tab saves reaches the other device', every.subjects.some((q) => q.name === 'Astronomy') && every.chapters.some((q) => q.title === 'Stars') && every.lectures.some((q) => q.title === 'Red giants') && every.announcements.some((q) => q.title === 'Star party') && everyWs.practiceBoard.liveCount === 321 && everyWs.labels['missed.button'] === 'See answers' && everyWs.navLabels.home === 'Hub' && every.settings.support === 'Write to me' && JSON.parse(every.settings.allie).teacher === 'Asha', [every.settings.support, everyWs.labels, every.settings.allie]);

  // A new phone signs in, but the library cannot be fetched yet. An edit made meanwhile has to survive.
  const slow = phone(); cloud.state.tables = false; let y = await slow.open();
  fill(y, { login: 'riya@mail.test', password: 'riya-pass-1' }); submit(y, 'account-form'); await slow.until(() => y.document.querySelector('.qa-grid'), 'home without the library');
  await y.StudyApp.post('/api/admin/settings', { workspace: { slogan: 'Typed early' } }); cloud.state.tables = true; await y.AllenCloud.sync();
  check('an edit made before the first successful sync is combined, not dropped', y.StudyApp && workspace(rowOf('riya@mail.test')).slogan === 'Typed early' && workspace(rowOf('riya@mail.test')).testsCatalog.length === 3 && A.parse((await slow.call(y, '/api/admin/data')).settings.workspace).testsCatalog.length === 3, [workspace(rowOf('riya@mail.test')).slogan, workspace(rowOf('riya@mail.test')).testsCatalog.length]);

  console.log('\nPIN, codes and switching accounts');
  await adminApi(s, '/api/admin/pin', { method: 'POST', body: JSON.stringify({ pin: '4826' }) });
  s = await four.open('admin.html');
  check('an optional PIN is asked for on the next visit', /admin PIN/.test(text(s)) && !s.document.querySelector('.sidebar'));
  s.document.getElementById('password').value = '1111'; submit(s, 'login-form'); await sleep(60);
  check('a wrong PIN is refused', /Incorrect PIN/.test(text(s)));
  s.document.getElementById('password').value = '4826'; submit(s, 'login-form'); await four.until(() => s.document.querySelector('.sidebar'), 'admin after the PIN');
  check('the PIN opens the user\u2019s own Admin', (await four.call(s, '/api/admin/data')).account.email === 'riya@mail.test');
  await adminApi(s, '/api/admin/settings', { method: 'POST', body: JSON.stringify({ accessCode: 'ALNC-2026' }) }); await s.AllenCloud.sync(); await s.AllenCloud.sync();
  check('a reserved code is refused and the old one kept', rowOf('riya@mail.test').access_code === riya.access_code && (await four.call(s, '/api/cloud/state')).code === riya.access_code);
  await four.call(x, '/api/admin/login', 'POST', { password: '4826' });
  await x.StudyApp.post('/api/admin/allie', { provider: 'custom', baseUrl: 'https://api.groq.com/openai/v1', model: 'm', apiKey: 'gsk-riya-only-7' }); await x.AllenCloud.sync();
  await x.StudyApp.leaveAccount(); await four.until(() => x.document.querySelector('.gate'), 'the login screen');
  check('signing out locks the phone', await four.call(x, '/api/session').then((r) => !r.unlocked && !r.account));
  fill(x, { login: 'sujal@mail.test', password: 'sujal-pass-1' }); submit(x, 'account-form'); await four.until(() => x.document.querySelector('.qa-grid'), 'home for Sujal');
  check('the next account on this phone does not get the previous one\u2019s AI key', !(await four.call(x, '/api/admin/allie')).config.hasKey);
  check('another account on the same phone sees only its own data', x.StudyApp.state.ui.name === 'Sujal Chobe' && !/Riya|Asha/.test(JSON.stringify(x.StudyApp.state.content)) && !(await four.call(x, '/api/admin/uploads')).files.some((f) => !A.filesIn(rowOf('sujal@mail.test').payload).includes(f.name)));
  // Sujal signs out and Riya signs in while an answer to him is still on its way (a slow connection).
  // What the cloud answers him must not end up with her, and what he had not sent must not get lost.
  await x.StudyApp.post('/api/progress', { entries: [{ lectureId: 'lec_bio_1', percent: 51, seconds: 77 }] }); x.StudyApp.store('mistakes', ['sujal-only']); await x.AllenCloud.sync();
  const sent = cloud.state.user_progress.some((r) => r.owner_id === sujalId && r.item_id === 'lec_bio_1');
  const quick = x.fetch; let held = 0;
  x.fetch = (url, options = {}) => (/user_progress|user_doubts/.test(url) ? quick(url, options).then((answer) => new Promise((resolve, reject) => { held += 1; options.signal.addEventListener('abort', () => reject(new Error('aborted'))); setTimeout(() => resolve(answer), 9000).unref(); })) : quick(url, options));
  await x.StudyApp.post('/api/progress', { entries: [{ lectureId: 'lec_math_1', percent: 22, seconds: 33 }] }); x.AllenCloud.sync(); await sleep(60); await x.StudyApp.leaveAccount(); await four.until(() => x.document.querySelector('.gate'), 'the login screen');
  x.fetch = quick; fill(x, { login: 'riya@mail.test', password: 'riya-pass-1' }); submit(x, 'account-form'); await four.until(() => x.document.querySelector('.qa-grid'), 'home for Riya'); await x.AllenCloud.sync();
  await four.call(x, '/api/admin/login', 'POST', { password: '4826' });
  check('an AI key survives signing out and back in, and never reaches Supabase', (await four.call(x, '/api/admin/allie')).config.keyHint.endsWith('ly-7') && !JSON.stringify(cloud.state).includes('gsk-riya-only-7'), (await four.call(x, '/api/admin/allie')).config);
  const riyaRows = JSON.stringify(cloud.state.user_progress.filter((r) => r.owner_id === riya.owner_id));
  check('a sync cut off by switching accounts never lands in the next account', sent && held > 0 && !/lec_bio_1|lec_math_1|sujal-only/.test(riyaRows) && !(await four.call(x, '/api/cloud/progress')).progress.some((r) => r.lectureId === 'lec_bio_1') && x.StudyApp.load('mistakes', []).length === 0, [held, riyaRows]);
  await x.StudyApp.leaveAccount(); fill(x, { login: 'sujal@mail.test', password: 'sujal-pass-1' }); submit(x, 'account-form'); await four.until(() => x.document.querySelector('.qa-grid'), 'home for Sujal again'); await x.AllenCloud.sync();
  check('and what it had not sent yet is sent at the next sign-in', cloud.state.user_progress.some((r) => r.owner_id === sujalId && r.item_id === 'lec_math_1' && r.data.seconds === 33));
  check('and neither account was mixed up in the cloud', workspace(rowOf('riya@mail.test')).name === 'Riya Sen' && workspace(rowOf('sujal@mail.test')).name === 'Sujal Chobe');
  await x.StudyApp.post('/api/admin/reset', { target: 'feedback' });
  await x.StudyApp.leaveAccount(); await four.until(() => x.document.querySelector('.gate'), 'the login screen');
  fill(x, { login: riya.access_code, password: 'riya-pass-1' }); submit(x, 'account-form'); await four.until(() => x.document.querySelector('.qa-grid'), 'home by code');
  check('a personal code works on a device that knows it', x.StudyApp.state.ui.name === 'Riya Sen');
  cloud.state.refresh.clear(); cloud.state.tokens.clear(); await x.AllenCloud.sync(); await four.until(() => x.document.querySelector('.gate'), 'the login screen');
  check('a session ended elsewhere returns to the login screen with a reason', /session ended/.test(x.document.querySelector('.error').textContent));

  /* ------------------------------------------------ update from 1.5 + setup */
  console.log('\nUpdating a phone from 1.5, and an unfinished Supabase');
  const fresh = await startSupabase({ confirmEmail: true }), old = makePhone({ url: '', key: '' }); phones.push(old);
  let o = await old.open();
  fill(o, { name: 'Sujal', code: 'ALNC-2026' }); submit(o, 'gate-form'); await old.until(() => o.document.querySelector('.qa-grid'), 'home without accounts');
  check('without a URL and key the app works as before', o.AllenCloud.enabled === false && !o.document.querySelector('[data-sync]'));
  await old.call(o, '/api/admin/login', 'POST', { password: 'allen2026' }); await old.call(o, '/api/admin/settings', 'POST', { workspace: { goal: 123 } });
  await old.call(o, '/api/progress', 'POST', { entries: [{ lectureId: 'lec_chem_1', percent: 40, seconds: 90 }] }); o.StudyApp.store('mistakes', ['q9']);
  old.close();
  const updated = Object.assign(makePhone(fresh), {}); phones.push(updated); updated.db.exec(`ATTACH '${old.db.prepare('PRAGMA database_list').get().file}' AS was`);
  for (const t of ['meta', 'settings', 'admin', 'subjects', 'chapters', 'lectures', 'announcements', 'progress']) updated.db.exec(`INSERT OR REPLACE INTO ${t} SELECT * FROM was.${t}`);
  updated.db.exec('DETACH was');
  fresh.sql.addUser('sujal@mail.test', 'sujal-pass-1'); fresh.sql.claim('sujal@mail.test');
  o = await updated.open(); fill(o, { login: 'sujal@mail.test', password: 'sujal-pass-1' }); submit(o, 'account-form'); await updated.until(() => o.document.querySelector('.qa-grid'), 'home after the update');
  check('the first ALNC-2026 sign-in keeps the edits, progress and practice already on the phone', workspace(fresh.state.workspaces[0]).goal === 123 && (await updated.call(o, '/api/progress')).progress[0]?.seconds === 90 && o.StudyApp.load('mistakes', [])[0] === 'q9');
  const five = makePhone(fresh); phones.push(five); let f = await five.open();
  f.document.querySelector('[data-acct=up]').click(); fill(f, { name: 'Dev', email: 'dev@mail.test', password: 'dev-pass-11' }); submit(f, 'account-form'); await five.until(() => /Check your email/.test(text(f)), 'the confirmation screen');
  check('with email confirmation on, the app says to check the inbox', text(f).includes('dev@mail.test'));
  submit(f, 'account-form'); fill(f, { password: 'dev-pass-11' }); submit(f, 'account-form'); await five.until(() => f.document.querySelector('.error').textContent, 'an answer');
  check('and explains an unconfirmed sign-in', /Confirm your email/.test(f.document.querySelector('.error').textContent));
  fresh.state.users.find((u) => u.email === 'dev@mail.test').confirmed = true; fresh.state.tables = false; fresh.state.bucket = false;
  fill(f, { password: 'dev-pass-11' }); submit(f, 'account-form'); await five.until(() => f.document.querySelector('.qa-grid'), 'home without tables');
  check('before schema.sql has run, the app works locally and says what is missing', /schema\.sql/.test(f.AllenCloud.status().text) && f.StudyApp.state.ui.name === 'Dev' && !SUJAL.test(JSON.stringify(f.StudyApp.state.content)));
  await f.StudyApp.post('/api/admin/settings', { workspace: { goal: 61 } }); fresh.state.tables = true; await f.AllenCloud.sync();
  check('and uploads everything once it has', workspace(fresh.state.workspaces.find((r) => r.profile_name === 'Dev')).goal === 61);
  const devId = f.AllenCloud.user.id; await f.AllenCloud.deleteAccount();
  check('Delete Account also clears this phone', !JSON.stringify(['meta', 'settings', 'progress', 'doubts'].map((t) => five.db.prepare(`SELECT * FROM ${t}`).all())).includes(devId));
  check('Delete Account removes the account from the cloud', !fresh.state.users.some((u) => u.email === 'dev@mail.test') && fresh.state.workspaces.length === 1);
  check('no page error on any phone', phones.every((p) => !p.errors.length), phones.flatMap((p) => p.errors).slice(0, 3));

  /* ------------------------------------------------------------ web server */
  console.log('\nTwo people on one web server');
  const port = await new Promise((done) => { const probe = net.createServer(); probe.listen(0, '127.0.0.1', () => { const p = probe.address().port; probe.close(() => done(p)); }); });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-cloud-'));
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ALLENC_DB: path.join(dir, 'a.db'), SESSION_SECRET: 'cloud', SUPABASE_URL: cloud.url, SUPABASE_PUBLISHABLE_KEY: cloud.key, ALLENC_OWNER_EMAIL: 'sujal@mail.test' } });
  const site = `http://127.0.0.1:${port}`;
  try {
    for (let i = 0; i < 60; i += 1) { if (await fetch(`${site}/api/health`).then((r) => r.ok, () => false)) break; await sleep(100); }
    const person = async (email, password) => {
      const auth = await (await fetch(`${cloud.url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: cloud.key }, body: JSON.stringify({ email, password }) })).json();
      const res = await fetch(`${site}/api/cloud/session`, { method: 'POST', body: JSON.stringify({ access_token: auth.access_token }) }), { token: local } = await res.json(), cookie = res.headers.get('set-cookie').split(';')[0];
      const call = async (method, url, body, extra) => { const r = await fetch(site + url, { method, headers: { 'X-Allen-Account': local, ...extra }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => ({})) }; };
      return { call, cookie, local, access: auth.access_token };
    };
    check('the page is told which Supabase to use, without any secret', /window\.ALLEN_SUPABASE = .*sb_publishable_test/.test(await (await fetch(`${site}/js/supabase-config.js`)).text()));
    const visitor = (url, method = 'GET', body) => fetch(site + url, { method, body: body && JSON.stringify(body) }).then((r) => r.status);
    check('visitors get nothing, not even with the old owner password', await visitor('/api/content') === 401 && await visitor('/api/admin/data') === 401 && await visitor('/api/admin/login', 'POST', { password: 'allen2026' }) === 401 && await visitor('/api/cloud/state') === 401 && await visitor('/api/session', 'POST', { name: 'x', code: 'ALNC-2026' }) === 401);
    check('a made-up token is refused', await visitor('/api/cloud/session', 'POST', { access_token: 'x'.repeat(40) }) === 401);
    const su = await person('sujal@mail.test', 'sujal-pass-1'), ri = await person('riya@mail.test', 'riya-pass-1');
    await su.call('POST', '/api/cloud/seed', { access_token: su.access });
    const seeded = (await su.call('GET', '/api/admin/data')).data, clean = (await ri.call('GET', '/api/admin/data')).data;
    check('each person is the admin of their own library only', C.read(seeded.settings.workspace).name === 'Sujal Chobe' && C.read(clean.settings.workspace).name === 'Riya Sen' && !SUJAL.test(JSON.stringify(clean)), C.read(clean.settings.workspace).name);
    check('only the owner of ALNC-2026 can load the default library', (await ri.call('POST', '/api/cloud/seed', { access_token: ri.access })).status === 403);
    await ri.call('POST', '/api/admin/subjects', { name: 'Riya Only' }); const target = seeded.lectures[0].id;
    check('one person\u2019s edits never reach the other', !(await su.call('GET', '/api/admin/data')).data.subjects.some((q) => q.name === 'Riya Only') && (await ri.call('PUT', `/api/admin/lectures/${target}`, { title: 'hacked' })).status === 404 && (await ri.call('DELETE', `/api/admin/lectures/${target}`)).status === 404);
    const up = (await su.call('POST', '/api/admin/upload', { filename: 'x.png', dataUrl: PNG })).data.url, get = (cookie) => fetch(site + up, { headers: cookie ? { cookie } : {} }).then((r) => (r.status === 200 && r.headers.get('vary') !== 'Cookie' ? 'cacheable' : r.status));
    check('uploaded files open only for their owner', await get(su.cookie) === 200 && await get(ri.cookie) === 404 && await get('') === 404 && !(await ri.call('GET', '/api/admin/uploads')).data.files.length);
    check('the account folder cannot be reached by address', await fetch(`${site}/uploads/accounts/${sujalId}/${path.basename(up)}`, { headers: { cookie: ri.cookie } }).then((r) => r.status) === 404);
    await ri.call('POST', '/api/progress', { entries: [{ lectureId: 'none', percent: 5 }] }); await su.call('POST', '/api/progress', { entries: [{ lectureId: target, percent: 30, seconds: 9 }] });
    check('progress and doubts are separate', (await su.call('GET', '/api/progress')).data.progress.length === 1 && !(await ri.call('GET', '/api/cloud/progress')).data.progress.length);
    await ri.call('POST', '/api/admin/allie', { provider: 'custom', baseUrl: 'https://api.groq.com/openai/v1', model: 'm', apiKey: 'gsk-web-only-5' });
    const webState = (await ri.call('GET', '/api/cloud/state')).data; webState.payload.settings.tagline = 'From another device';
    await ri.call('POST', '/api/cloud/state', { payload: webState.payload, base: true });
    const webData = (await ri.call('GET', '/api/admin/data')).data, webAllie = (await ri.call('GET', '/api/admin/allie')).data.config;
    check('on the web too, sync never reads an AI key and a pulled copy never erases it', !JSON.stringify(webState).includes('gsk-web') && webData.settings.tagline === 'From another device' && webAllie.keyHint.endsWith('ly-5'), webAllie);
    const pin = (await ri.call('POST', '/api/admin/pin', { pin: '9071' })).data.pin;
    check('a PIN protects Admin on the web too', (await ri.call('GET', '/api/admin/data')).status === 401 && (await ri.call('GET', '/api/admin/data', undefined, { 'X-Allen-Pin': pin })).status === 200 && (await ri.call('POST', '/api/admin/login', { password: '0000' })).status === 401);
    await su.call('POST', '/api/session/revoke', {});
    check('“Log out of all devices” ends the web sessions of that account only', (await su.call('GET', '/api/content')).status === 401 && (await ri.call('GET', '/api/content')).status === 200);
    await ri.call('POST', '/api/cloud/forget', {});
    check('forgetting an account removes its files from the server', (await ri.call('GET', '/api/content')).status === 401 && !fs.existsSync(path.join(dir, 'accounts', `${riya.owner_id}.db`)) && fs.existsSync(path.join(dir, 'accounts', `${sujalId}.db`)));
    check('a secret key switches accounts off instead of being used', await new Promise((done) => { let out = ''; const bad = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', 'console.log(require("./lib/accounts").config().enabled, require("./lib/accounts").configScript())'], { cwd: path.join(__dirname, '..'), env: { ...process.env, SUPABASE_URL: cloud.url, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_very_private', ALLENC_DB: path.join(dir, 'b.db') } }); bad.stdout.on('data', (d) => { out += d; }); bad.on('close', () => done(/^false/.test(out) && !out.includes('very_private'))); }));
  } finally { child.kill(); }

  phones.forEach((p) => p.destroy());
  await cloud.close(); await fresh.close();
  fs.rmSync(dir, { recursive: true, force: true });
};

// npm test runs this from native-backend.js. On its own: node tests/cloud-sync.js
if (require.main === module) {
  let pass = 0; const fails = [];
  const report = (name, ok, extra) => { if (ok) { pass += 1; console.log('  PASS  ' + name); } else { fails.push(name); console.log('  FAIL  ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra).slice(0, 400) : '')); } };
  module.exports(report).then(() => { console.log(`\n${pass} passed, ${fails.length} failed`); process.exit(fails.length ? 1 : 0); }, (error) => { console.error('suite crashed:', error); process.exit(1); });
}
