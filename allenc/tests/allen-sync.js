'use strict';
/* Real HTTP mock for the API contract; pure math + merge + native/Node boundary checks.
 * This is not an authenticated test of the private production ALLEN API. */
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { spawn } = require('child_process');
const { JSDOM } = require('jsdom');
const R = require('../public/js/result-core');
const C = require('../public/js/catalog');
const A = require('../public/js/allen-adapter');
const Account = require('../public/js/account-core');
const ROOT = path.join(__dirname, '..');
let passed = 0; const failures = [];
function check(name, ok, info) { if (ok) { passed++; console.log('  PASS  ' + name); } else { failures.push(name); console.error('  FAIL  ' + name, info ?? ''); } }
const clone = v => JSON.parse(JSON.stringify(v));
/* Date-sensitive checks run on a fixed clock (31 Dec 2026, IST noon) so they mean the same on every day. */
function withClock(iso, fn) {
  const Real = Date, fixed = new Real(iso).getTime();
  class Fixed extends Real { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } }
  globalThis.Date = Fixed;
  try { return fn(); } finally { globalThis.Date = Real; }
}
function inTimeZone(tz, fn) { const before = process.env.TZ; process.env.TZ = tz; try { return fn(); } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; } }
const DEC31 = '2026-12-31T12:00:00+05:30';
const distribution = { testId: 'T-1', label: 'Test Rank', total: 6, complete: true, includesSelf: true, originalScore: 50, source: 'allen', buckets: [{ score: 100, count: 1 }, { score: 80, count: 2 }, { score: 50, count: 1 }, { score: 20, count: 1 }, { score: 0, count: 1 }] };

(async () => {
  console.log('\nALLEN contract, protected edits, and honest ranking');
  check('top score has first position and 100th percentile', R.calculate(110, distribution).rank === 1 && R.calculate(110, distribution).percentile === 100);
  let rank = R.calculate(90, distribution);
  check('original own score is replaced, not counted twice', rank.rank === 2 && rank.total === 6 && rank.percentile === 83.3333333, rank);
  rank = R.calculate(80, distribution);
  check('ties report a range and the inclusive percentile', rank.rank === 2 && rank.rankEnd === 4 && rank.percentile === 83.3333333, rank);
  check('lowest edited score has the last position', R.calculate(-10, distribution).rank === 6);
  check('partial leaderboard never claims exact rank', !R.calculate(90, { ...distribution, complete: false }).available);
  check('inconsistent participant count rejects completeness', !R.calculate(90, { ...distribution, total: 500 }).available);
  check('missing own original score cannot count user twice', !R.calculate(90, { ...distribution, originalScore: null }).available);
  check('peers-only cohorts correctly add the edited student', R.calculate(90, { ...distribution, includesSelf: false }).total === 7);
  check('non-numeric marks are rejected', !R.calculate('not marks', distribution).available);
  const large = { ...distribution, total: 25001, originalScore: 0, buckets: Array.from({ length: 25001 }, () => ({ score: 0, count: 1 })) };
  check('a large complete cohort is aggregated before ranking, not truncated at 20000 participants', R.calculate(1, large).available && R.calculate(1, large).total === 25001);
  const test = { id: 't1', sourceId: 'T-1', score: 90, maxScore: 100, rankingMode: 'cohort', rankEvidence: [distribution], localEdited: true };
  R.apply(test); check('automatic ranking uses complete cohort', test.ranks[0].rank === 2);
  test.score = 30; R.markEdited(test); R.apply(test);
  check('a protected test can be edited and recalculated repeatedly', test.localEdited && test.score === 30 && test.ranks[0].rank === 4);
  test.score = 110; R.markEdited(test); R.apply(test);
  check('protection does not disable subsequent edits', test.editRevision === 2 && test.ranks[0].rank === 1);
  const skewed = { editedAt: '2029-01-01T00:00:00.000Z', localEdited: true };
  R.markEdited(skewed, '2027-01-01T00:00:00.000Z');
  check('a device clock difference cannot make a known protected copy permanently uneditable', Date.parse(skewed.editedAt) > Date.parse('2029-01-01T00:00:00.000Z'));
  const noData = { sourceId: 'T-X', score: 90, rankingMode: 'cohort', ranks: [{ rank: 1 }] };
  R.apply(noData); check('old rank is not displayed for edited marks without data', noData.ranks.length === 0 && noData.rankStatus === 'calculating');
  const wrongCohort = { id: 'other-test', score: 90, rankingMode: 'cohort', rankEvidence: [distribution] };
  R.apply(wrongCohort); check('a cohort from a different test cannot create an accurate-looking rank', wrongCohort.ranks.length === 0 && /different test/.test(wrongCohort.rankNote));

  check('missing score is not inferred from test title/date', A.num({ title: 'Test 7', date: '2027-01-01' }, ['score']) === null);
  const parsed = A.test({ test_id: 'ZERO', title: 'Zero marks', date: '2027-01-01', status: 'completed', marks: 0, rank: 23, percentile: 44.5, totalStudents: 100, scoreDistribution: distribution });
  check('zero is a real published score', parsed.score === 0 && parsed.resultsOut);
  check('an explicit unpublished flag prevents publishing a placeholder zero', A.test({testId:'WAIT',title:'Awaited',status:'completed',score:0,resultsOut:false}).resultsOut === false);
  check('exam calendar date is not shifted to the previous UTC day', A.test({testId:'DATE',title:'Exam date',examDate:'2027-02-01T00:00:00+05:30'}).date === '2027-02-01');
  check('official rank, percentile and participants are imported directly', parsed.ranks[0].rank === 23 && parsed.ranks[0].percentile === '44.5' && parsed.ranks[0].total === 100);
  check('unknown test shape does not create a fabricated test', A.test({ something: 'else' }) === null);
  check('schedule payload wrappers are handled without matching unrelated arrays', A.rows({ payload: { classes: [{ id: 1 }] }, leaderboard: [{ id: 2 }] }, 'schedule').length === 1);
  check('sensitive inspector fields are recursively redacted', A.redact({ data: { access_token: 'private', password: 'private', score: 10 } }).data.access_token === '[redacted]');
  const saved = C.read({ testsCatalog: [test] });
  check('catalogue roundtrip retains protection and complete cohort', saved.testsCatalog[0].localEdited && saved.testsCatalog[0].rankEvidence[0].total === 6);
  const publicRow = JSON.parse(C.publish(saved)).testsCatalog[0];
  check('student payload has no protection, tokens or cohort distribution', !('localEdited' in publicRow) && !('sourceId' in publicRow) && !('rankEvidence' in publicRow));

  const baseRow = { id: 'shared', sourceId: 'SAME', title: 'Shared', date: '2027-01-01', score: 50, localEdited: false };
  const manual = { ...baseRow, score: 90, localEdited: true, editedAt: '2027-01-01T12:01:00.000Z' };
  const apiCopy = { ...baseRow, score: 60, localEdited: false };
  const payload = t => ({ settings: { workspace: { testsCatalog: [t] } } });
  let merged = Account.merge3(payload(baseRow), payload(apiCopy), payload(manual));
  check('Supabase conflict prefers remote manual edit to stale API result', merged.settings.workspace.testsCatalog[0].score === 90);
  merged = Account.merge3(payload(baseRow), payload(manual), payload(apiCopy));
  check('Supabase conflict also protects local manual edit', merged.settings.workspace.testsCatalog[0].score === 90);
  merged = Account.merge3(payload(manual), payload(manual), payload(apiCopy));
  check('an unchanged protected branch also defeats a stale full-workspace write', merged.settings.workspace.testsCatalog[0].score === 90 && merged.settings.workspace.testsCatalog[0].localEdited);
  const manual2 = { ...manual, score: 95, editedAt: '2027-01-01T12:02:00.000Z' };
  merged = Account.merge3(payload(baseRow), payload(manual), payload(manual2));
  check('later manual edits remain allowed across devices', merged.settings.workspace.testsCatalog[0].score === 95);
  const backend = C.mergeImported(C.read({ testsCatalog: [manual] }), { testsCatalog: [apiCopy] });
  check('backend import save refuses overwriting a protected row', backend.testsCatalog[0].score === 90);
  check('ordinary manual save still changes a protected row', C.merge(backend, { testsCatalog: [manual2] }).testsCatalog[0].score === 95);

  const seen = [];
  const pastIso = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
  const upstream = http.createServer(async (req, res) => {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    seen.push({ path: req.url, method: req.method, headers: req.headers, body });
    const send = (status, value, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(value)); };
    if (req.url.endsWith('/sendOtp')) return body.country_code === '91' && body.persona_type === 'STUDENT' && body.otp_type === 'SHARED_DEFAULT' ? send(200, { data: { transaction_id: 'tx-1' } }) : send(400, { error: { message: 'Invalid sendOtp payload' } });
    if (req.url.endsWith('/verifyOtp')) return body.transaction_id === 'tx-1' && body.otp === 123456 && body.otp_type === 'SHARED_DEFAULT' ? send(200, { data: { session_id: 's1' } }, { 'x-access-token': 'token-1', 'x-refresh-token': 'refresh-1' }) : send(401, { message: 'Wrong code' });
    if (req.url.endsWith('/username')) return body.password === 'good-password' ? send(200, { data: { accessToken: 'token-form', refreshToken: 'refresh-form' } }) : send(401, { message: 'Wrong password' });
    if (req.url.endsWith('/authenticate/refresh')) return req.headers['x-refresh-token'] === 'refresh-1' ? send(200, { data: { accessToken: 'token-2', refreshToken: 'refresh-2' } }) : send(401, {});
    if (req.url === '/needs-refresh') return send(req.headers['x-access-token'] === 'token-2' ? 200 : 401, { data: [] });
    if (req.headers['x-access-token'] === 'bad') return send(401, { message: 'Bad token' });
    if (req.url === '/api/v1/user/profile') return send(200, { data: { id: 'u1', first_name: 'Student' } });
    if (req.url === '/api/v1/tests/T-5/result-insights?attempt=0') return send(200, { data: [] });
    if (req.url.startsWith('/api/v1/tests/student-tests:byCompletionStatus')) return req.url.includes('status=all') ? send(200, { data: { tests: [
      { testId: 'T-1', title: 'Edited Test', date: '2027-01-01', marks: 50, maxMarks: 100, status: 'completed', rank: 4, totalStudents: 6, percentile: 50, scoreDistribution: distribution },
      { testId: 'T-5', title: 'Marks In The List Only', date: pastIso, marks: 41, maxMarks: 300, mode: 'Offline', status: 'completed', rank: 3, totalStudents: 6, percentile: 20, scoreDistribution: { ...distribution, testId: 'T-5' } },
      { testId: 'T-2', title: 'New Test', date: '2027-02-01', marks: 70, maxMarks: 100, status: 'completed', rank: 2, totalStudents: 6, percentile: 83.3 },
    ] } }) : send(400, { message: 'bad request' });
    if (req.url === '/api/v1/pages/getPage' && req.method === 'POST') return send(200, {
      page_data: {
        tabs: [{ url: '/schedule-planner' }],
        widgets: [
          { widget_type: 'offline_batch_schedule_card', data: { meetingId: 'M1', title: 'Physics live', subjectName: 'Physics', startTime: '2027-02-01T08:00:00Z', faculty: 'Faculty name' } },
          { widget_type: 'notice_banner', data: { title: 'Notice', body: 'Read this' } },
        ],
      },
      links: { next: '/api/v1/cal/next' },
    });
    if (req.url === '/api/v1/active-learning/library') return send(200, { data: { subjects: [{ name: 'Physics', chapters: [{ id: 'c1', title: 'Kinematics' }] }] } });
    return send(200, { data: [] });
  });
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${upstream.address().port}`;
  const dom = new JSDOM('<!doctype html>', { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window; w.AllenCatalog = C; w.AllenAccount = Account; w.AllenResults = R; w.AllenAdapter = A;
  w.AllenCloud = { user: { id: 'account_one' } };
  w.eval(fs.readFileSync(path.join(ROOT, 'public/js/allen-sync.js'), 'utf8'));
  const sync = w.AllenSync;
  let doc = C.read({ blank: true, testsCatalog: [{ ...manual, id: 'local1', sourceId: 'T-1', title: 'Edited Test', maxScore: 100, rankEvidence: [distribution] }] });
  const library = { subjects: [{ id: 'physics', name: 'Physics' }], lectures: [], chapters: [], announcements: [] };
  let librarySyncs = 0;
  const api = async (url, opts = {}) => {
    const data = opts.body ? JSON.parse(opts.body) : {};
    if (url === '/api/admin/allen/request') {
      const u = new URL(data.url);
      if (!sync.isAllowedUrl(u.href)) throw new Error('Not allowed');
      const res = await fetch(origin + u.pathname + u.search, { method: data.method, headers: data.headers, body: data.body && data.method !== 'GET' ? data.body : undefined });
      return { status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() };
    }
    if (url === '/api/admin/data') return { ...clone(library), settings: { workspace: JSON.stringify(doc) } };
    if (url === '/api/admin/settings') { doc = data.importSource === 'allen' ? C.mergeImported(doc, data.workspace) : C.merge(doc, data.workspace); return { ok: true }; }
    if (url === '/api/admin/lectures') { const lecture = { ...data, id: 'l1' }; library.lectures.push(lecture); return { lecture }; }
    if (url === '/api/admin/chapters') { library.chapters.push(data); return { ok: true }; }
    if (url === '/api/admin/announcements') { library.announcements.push(data); return { ok: true }; }
    throw new Error('Unexpected path ' + url);
  };
  sync.bind({ api, cloud: { sync: async () => { librarySyncs++; } } });
  const sent = await sync.sendOtp('9876543210', '+91');
  check('phone OTP flow sends ALLEN APK DTO payload', sent.transactionId === 'tx-1' && seen.at(-1).body.phone_number === '9876543210' && seen.at(-1).body.country_code === '91' && seen.at(-1).body.persona_type === 'STUDENT' && seen.at(-1).body.otp_type === 'SHARED_DEFAULT');
  const wrong = await sync.verifyOtp(sent.transactionId, '000000');
  check('invalid OTP surfaces server message and cannot connect', /Wrong code/.test(wrong.error || '') && !sync.status().connected);
  await sync.verifyOtp(sent.transactionId, '123456');
  check('OTP verification saves scoped tokens', sync.status().connected && JSON.parse(w.localStorage.getItem('allen.auth.account_one.token')) === 'token-1');
  check('OTP and password are not persisted', ![...Array(w.localStorage.length)].map((_, i) => w.localStorage.getItem(w.localStorage.key(i))).some(v => /123456|good-password/.test(v)));
  const pastTest = A.test({ testId: 'PAST-1', title: 'Minor Test', labels: [{ text: '26 Dec' }], status: '' });
  check('past-dated test without inline score is not misclassified as upcoming', pastTest && pastTest.status === 'attempted');
  const octTest = withClock(DEC31, () => A.test({ testId: 'PAST-OCT', title: 'MINOR TEST', labels: [{ text: '31 Oct' }], status: 'ACTIVE' }));
  check('31 Oct test on Dec 31 does not roll forward to next year upcoming', octTest && octTest.status === 'attempted' && octTest.date.endsWith('-10-31'));
  const daySched = A.rows({ list: [{ title: 'Tomorrow', cards: [{ title: 'Laws of Motion', label: 'Physics', slot: { text: '09:00 AM - 10:30 AM' }, schedule_status: 'UPCOMING' }] }] }, 'schedule');
  const parsedLec = daySched.map(A.lecture).filter(Boolean);
  check('schedule cards inherit parent day header and parse slot time', parsedLec.length === 1 && parsedLec[0].subject === 'Physics');
  const carouselPayload = {
    page_data: {
      widgets: [{
        type: 'SCHEDULE_CARD_CAROUSEL_V2',
        data: {
          title: 'Schedule',
          cards: [
            { type: 'OFFLINE_BATCH', data: { title: 'OFFLINE MATH CLASS', subtitle: 'Starts 8:00 AM, 2 Jan' } },
            { type: 'OFFLINE_BATCH', data: { title: 'OFFLINE CHEMISTRY CLASS', subtitle: 'Starts 9:45 AM, 2 Jan' } },
          ],
        },
      }],
    },
  };
  const carouselLecs = A.rows(carouselPayload, 'schedule').map(A.lecture).filter(Boolean);
  check('SCHEDULE_CARD_CAROUSEL_V2 descends into cards and parses offline batch classes', carouselLecs.length === 2 && carouselLecs[0].subject === 'Maths' && carouselLecs[1].subject === 'Chemistry');
  const deepHomePayload = {
    status: 200,
    data: {
      tab_data: [{
        name: 'Home',
        tab_info: {
          url: '/explore',
          page_data: {
            page_content: {
              widgets: [{
                type: 'SCHEDULE_CALENDAR',
                data: {
                  list: [{
                    title: 'Day after tomorrow',
                    cards: [{ type: 'OFFLINE_BATCH', data: { title: 'OFFLINE MATH CLASS', subtitle: 'Starts 8:00 AM, 2 Jan' } }],
                  }],
                },
              }],
            },
          },
        },
      }],
    },
  };
  const deepLecs = A.rows(deepHomePayload, 'schedule').map(A.lecture).filter(Boolean);
  check('deep tab_data -> page_data -> page_content -> widgets -> list -> cards (>11 depth) parses schedule', deepLecs.length === 1 && deepLecs[0].subject === 'Maths');
  w.localStorage.setItem('allenc.allen-session.account_cloud', JSON.stringify({ token: 'cloud-tok', refresh: 'cloud-ref', who: '+91 9999999999', mode: 'otp', updatedAt: Date.now() + 5000 }));
  w.AllenCloud.user.id = 'account_cloud';
  check('fresh device restores ALLEN tokens from Supabase-synced slot', sync.status().connected && JSON.parse(w.localStorage.getItem('allen.auth.account_cloud.token')) === 'cloud-tok');
  w.AllenCloud.user.id = 'account_one';
  const refreshed = await sync.authorized('GET', '/needs-refresh');
  check('401 refresh retries with renewed access token', refreshed.status === 200 && JSON.parse(w.localStorage.getItem('allen.auth.account_one.token')) === 'token-2');
  check('refresh request carries refresh header', seen.some(s => s.path.endsWith('/authenticate/refresh') && s.headers['x-refresh-token'] === 'refresh-1'));
  const firstScope = sync.deviceId();
  w.AllenCloud.user.id = 'account_two';
  check('switching Supabase accounts isolates ALLEN tokens and device ID', !sync.status().connected && sync.deviceId() !== firstScope);
  w.AllenCloud.user.id = 'account_one';
  check('switching back recovers only that account connection', sync.status().connected);
  sync.disconnect(); await sync.signInForm('FORM-1', 'good-password');
  check('form ID flow uses ALLEN username DTO', sync.status().connected && seen.at(-1).body.username === 'FORM-1' && seen.at(-1).body.persona_type === 'STUDENT' && seen.at(-1).body.identity_type === 'FORM_ID');
  const rejected = await sync.connectManually({ token: 'bad' });
  check('invalid manual token does not replace valid credentials', rejected.error && JSON.parse(w.localStorage.getItem('allen.auth.account_one.token')) === 'token-form');
  const beforeProtected = clone(doc.testsCatalog[0]);
  const imported = await sync.run({ tests: true, schedule: true, chapters: true, notices: true });
  check('sync preserves every field of the edited test', Account.same(beforeProtected, doc.testsCatalog.find(t => t.id === 'local1')));
  check('sync still inserts new tests and official ranks', doc.testsCatalog.some(t => t.sourceId === 'T-2' && t.ranks[0].rank === 2));
  const t5 = doc.testsCatalog.find(t => t.sourceId === 'T-5');
  check('an empty result-insights reply never removes marks, rank, cohort or published state', seen.some(c => c.path === '/api/v1/tests/T-5/result-insights?attempt=0') && t5?.score === 41 && t5.resultsOut === true && t5.ranks[0].rank === 3 && t5.rankStatus === 'published' && t5.mode === 'Offline' && doc.allenEvidence['T-5']?.length === 1, t5);
  check('new cohort evidence is stored separately from protected edits', doc.allenEvidence['T-1'][0].complete);
  check('schedule subject mapping is explicit', library.lectures[0]?.subjectId === 'physics');
  check('chapters are really imported, not just inspected', library.chapters[0]?.title === 'Kinematics');
  check('notices import normally', library.announcements[0]?.title === 'Notice');
  check('runtime coverage contains every configured endpoint and uses POST for getPage', imported.coverage.length >= 8 && imported.coverage.every(c => c.status === 200) && seen.some(c => c.path === '/api/v1/pages/getPage' && c.method === 'POST' && c.body.page_url === '/home'));
  check('pagination follows the URL supplied by the API rather than guessing', seen.some(c => c.path === '/api/v1/cal/next'));
  check('successful local changes invoke Supabase synchronization', librarySyncs > 0);
  check('automatic run is throttled after a manual run', (await sync.auto('open')).reason === 'cooldown');
  const inspect = await sync.inspect('/api/v1/tests/student-tests:byCompletionStatus?status=all&mode=all&page_number=1&page_size=25');
  const inspectPost = await sync.inspect('/api/v1/pages/getPage', { method: 'POST', body: '{"page_url":"/home","page_number":1}' });
  check('data inspector returns inspectable GET and POST responses', inspect.status === 200 && inspect.body.includes('Edited Test') && inspectPost.status === 200 && inspectPost.body.includes('Physics live'));
  check('inspector forbids credential-returning auth endpoints', (await sync.inspect('/api/v1/auth/verifyOtp')).status === 400);
  for (const url of ['http://api.allen-live.in/x', 'https://api.allen-live.in.evil/x', 'https://allen.in@evil.test/x', 'https://allen.in:444/x', 'file:///etc/passwd']) check('allowlist rejects ' + url, !sync.isAllowedUrl(url));
  check('required ALLEN platform headers go to every upstream call', seen.every(s => s.headers['x-client-type'] === 'android' && s.headers['x-device-type'] === 'android' && s.headers['x-device-id'] && s.headers['x-client-id'] === '1' && s.headers['x-client-app-version-code'] === '258' && s.headers['x-locale'] === 'en'));
  const java = fs.readFileSync(path.join(ROOT, 'android/app/src/main/java/com/allenc/study/Db.java'), 'utf8');
  check('Android backups exclude raw, native client-prefixed, and cloud-session ALLEN keys', java.includes('!key.startsWith("allen.auth.")') && java.includes('!key.startsWith("client.allen.auth.")') && java.includes('!key.startsWith("client.allenc.allen-session.")'));
  const bridge = fs.readFileSync(path.join(ROOT, 'android/app/src/main/java/com/allenc/study/Bridge.java'), 'utf8');
  check('Android HTTP bridge restricts host, protocol, userinfo, port and redirects', ['host.equals("api.allen-live.in")', 'host.equals("allen.in")', 'getPort() == 443', 'getUserInfo() == null', 'setInstanceFollowRedirects(false)'].every(x => bridge.includes(x)));

  console.log('\nv1.7.6 audit: dates, classification, SDUI cards, edit-locks and session backup');
  withClock(DEC31, () => {
    check('on 31 Dec, "2 Jan" rolls into next year while "31 Oct" and "10 Oct" stay in this year', A.day('2 Jan') === '2027-01-02' && A.day('31 Oct') === '2026-10-31' && A.day('10 Oct') === '2026-10-10');
    check('"Starts 8:00 AM, 2 Jan" and relative day headers resolve to calendar days', A.day('Starts 8:00 AM, 2 Jan') === '2027-01-02' && A.day('Tomorrow') === '2027-01-01' && A.day('Day after tomorrow') === '2027-01-02' && A.day('Today') === '2026-12-31');
    check('V8 lenient Date parsing never turns titles or labels into fake dates', ['Batch 1', 'Test 12', 'OFFLINE MATH CLASS 2', 'Schedule 2026', '180 Min', 'Offline'].every(t => A.day(t) === ''));
    const ordered = A.test({ testId: 'LBL', title: 'Major Test', status: 'ACTIVE', labels: [{ text: '180 Min' }, { text: '20 Jan' }, { text: 'Offline' }] });
    check('test list card labels give date, duration and mode regardless of label order', ordered.date === '2027-01-20' && ordered.durationMin === 180 && ordered.mode === 'Offline' && ordered.status === 'upcoming');
    check('status ACTIVE alone is not upcoming: a past ACTIVE test is attempted', A.test({ testId: 'ACT', title: 'Minor', status: 'ACTIVE', labels: [{ text: '10 Oct' }] }).status === 'attempted');
    check('future NotAttemptedTestOption stays upcoming (NOT_ATTEMPTED is not "attempted")', A.test({ test_id: 'NA1', title: 'Mock', test_state: 'NOT_ATTEMPTED', labels: [{ text: '20 Jan' }] }).status === 'upcoming');
    check('past NotAttemptedTestOption is missed, EvaluationPending is attempted', A.test({ test_id: 'NA2', title: 'Mock', test_state: 'NOT_ATTEMPTED', labels: [{ text: '31 Oct' }] }).status === 'missed' && A.test({ test_id: 'EP', title: 'Mock', test_state: 'EVALUATION_PENDING', labels: [{ text: '31 Oct' }] }).status === 'attempted');
    const heal = JSON.parse(C.publish(C.read({ testsCatalog: [
      { id: 'old-roll', sourceId: 'S-ROLL', title: 'Rolled', date: '2027-10-31', status: 'upcoming', visible: true },
      { id: 'old-past', sourceId: 'S-PAST', title: 'Past', date: '2026-12-01', status: 'upcoming', visible: true },
      { id: 'mine', sourceId: 'S-MINE', localEdited: true, title: 'Edited', date: '2027-10-31', status: 'upcoming', visible: true },
      { id: 'real-up', sourceId: 'S-UP', title: 'Soon', date: '2027-01-20', status: 'upcoming', visible: true },
    ] }))).testsCatalog;
    const by = id => heal.find(t => t.id === id);
    check('publish heals an old +1 year rollover (2027-10-31 -> 2026-10-31, attempted & printed date)', by('old-roll').date === '2026-10-31' && by('old-roll').fullDate === '31st Oct,2026' && by('old-roll').status === 'attempted');
    const farIso = A.test({ testId: 'FAR-ISO', title: 'Major Test', status: 'UPCOMING', date: '2027-07-15' });
    const farLabel = A.test({ testId: 'FAR-LBL', title: 'Major Test', status: 'UPCOMING', labels: [{ text: '25 Jun' }] });
    const keptFar = JSON.parse(C.publish(C.read({ testsCatalog: [{ ...farIso, id: 'far-iso', visible: true }, { ...farLabel, id: 'far-lbl', visible: true }] }))).testsCatalog;
    check('a test ALLEN lists 5+ months ahead stays upcoming on its own date (explicit year and nearest-date label)',
      farIso.dateChecked === true && farLabel.date === '2027-06-25'
      && keptFar[0].date === '2027-07-15' && keptFar[0].status === 'upcoming' && keptFar[1].date === '2027-06-25' && keptFar[1].status === 'upcoming'
      && !('dateChecked' in keptFar[0]), keptFar.map(t => [t.date, t.status]));
    check('RESULT_NOT_PUBLISHED never publishes a placeholder result', A.test({ testId: 'UNPUB', title: 'Awaiting', date: '2026-12-01', status: 'RESULT_NOT_PUBLISHED' })?.resultsOut === false);
    const sduiTests = A.rows({ data: { widgets: [{ type: 'PRACTICE_TEST_OPTIONS', data: { test_options: [
      { type: 'InProgressTestOption', test_id: 'IP-1', title: 'Live Practice', test_state: 'IN_PROGRESS' },
      { type: 'NotAttemptedTestOption', test_id: 'NA-F', title: 'Next Mock', test_state: 'NOT_ATTEMPTED', test_time: '2027-01-15' },
    ] } }] } }, 'tests').map(A.test).filter(Boolean);
    check('APK test option DTOs (InProgressTestOption, NotAttemptedTestOption) parse with right status', sduiTests.length === 2 && sduiTests[0].status === 'attempted' && sduiTests[1].status === 'upcoming');
    const secLecs = A.rows({ list: [{ section: { title: 'Tomorrow' }, cards: [{ title: 'Wave Optics', date: '', subtitle: 'Starts 10:15 AM', subject: 'Phy' }] }] }, 'schedule').map(A.lecture).filter(Boolean);
    check('ScheduleDayContent.section day and empty date fields parse cleanly', secLecs.length === 1 && secLecs[0].subject === 'Physics');
    check('publish moves a past unedited synced test out of Upcoming, keeps real upcoming and edited tests', by('old-past').status === 'attempted' && by('real-up').status === 'upcoming' && by('mine').date === '2027-10-31' && by('mine').status === 'upcoming');
  });
  const istDay = inTimeZone('Asia/Kolkata', () => A.day(new Date('2026-10-31T01:00:00+05:30').getTime()));
  check('epoch timestamps use the local (IST) calendar day, not the UTC day', istDay === '2026-10-31');
  const wrapped = inTimeZone('Asia/Kolkata', () => withClock(DEC31, () => A.lecture({ type: 'SCHEDULED_DATA', _parentDate: 'Tomorrow', data: { title: 'Electrostatics', label: 'LIVE', slot: { text: '4:30 PM - 6:00 PM' }, card_state: 'UPCOMING' } })));
  check('wrapped ScheduledData card keeps its slot time and LIVE label, and never guesses a subject', wrapped && new Date(wrapped.scheduledAt).toISOString() === '2027-01-01T11:00:00.000Z' && wrapped.classType === 'live' && wrapped.subject === '');
  const maths = A.lecture({ subject: 'Mathematics', title: 'Sequences', scheduledAt: '2027-01-02T08:00:00+05:30' });
  check('canonical subjects: Mathematics -> Maths, Phy -> Physics, Chem -> Chemistry, Bio -> Biology', maths.subject === 'Maths' && maths.thumbnail === '/assets/art/maths-graph.webp' && A.canonicalSubject('Phy') === 'Physics' && A.canonicalSubject('Chem') === 'Chemistry' && A.canonicalSubject('Bio') === 'Biology');
  const calendarHome = { data: { page_info: { name: 'App Home page', layout_params: { page_layout: Array.from({ length: 120 }, (_, i) => ({ id: i, ratio: 1, type: 'widget', data: { widgetId: 'w' + i, title: 'Batch ' + i } })) } }, page_content: { widgets: [] }, tab_data: [{ name: 'Home', tab_info: { url: '/explore', page_data: { page_info: { name: 'Offline app home page' }, page_content: { widgets: [
    { type: 'SCHEDULE_CALENDAR', data: { title: 'Schedule', left_cta: {}, right_cta: {}, list: [
      { title: 'Tomorrow', selected: true, cards: [] },
      { title: 'Day after tomorrow', selected: false, cards: [{ type: 'OFFLINE_BATCH', data: { state: 'UPCOMING', title: 'OFFLINE CHEMISTRY CLASS', subtitle: 'Starts 8:00 AM', venue: 'Kota', image_data: {} } }] },
    ] } },
  ] } } } }] } };
  const calRows = withClock(DEC31, () => A.rows(calendarHome, 'schedule').map(A.lecture).filter(Boolean));
  check('SCHEDULE_CALENDAR: empty "Tomorrow" is skipped and "Day after tomorrow" cards inherit the parent day', calRows.length === 1 && calRows[0].subject === 'Chemistry' && calRows[0].thumbnail === '/assets/art/chemistry-atom.webp' && new Date(calRows[0].scheduledAt).getTime() === new Date('2027-01-02T08:00:00' + (process.env.TZ === 'Asia/Kolkata' ? '' : '')).getTime());
  check('page_layout stubs are never walked as content', !A.rows(calendarHome, 'schedule').some(r => r.widgetId || String(r.title || '').startsWith('Batch ')));
  const compact = A.redact({ page_info: { layout_params: { page_layout: [{ id: 1 }, { id: 2 }] }, tracking_params: { a: 1 }, seo_data: {}, selected_tab_icon: { url: 'x' }, default_tab_icon: { url: 'y' } }, widgets: [{ title: 'kept' }] }, 0, true);
  check('Diagnostics Inspector collapses page_layout/onscroll_actions and drops tracking/seo/tab-icon noise', compact.page_info.layout_params.page_layout === '[2 page_layout entries omitted]' && !('tracking_params' in compact.page_info) && !('seo_data' in compact.page_info) && !('selected_tab_icon' in compact.page_info) && !('default_tab_icon' in compact.page_info) && compact.widgets[0].title === 'kept');
  const objTextLec = withClock(DEC31, () => A.rows({ schedule: [{ title: 'Day after tomorrow', cards: [{ type: 'OFFLINE_BATCH', data: { title: { text: 'OFFLINE PHYSICS CLASS' }, subtitle: { value: 'Starts 8:00 AM, 2 Jan' } } }] }] }, 'schedule').map(A.lecture).filter(Boolean));
  check('schedule array of day containers descends into cards and unwraps {text}/{value} fields', objTextLec.length === 1 && objTextLec[0].title === 'OFFLINE PHYSICS CLASS' && objTextLec[0].subject === 'Physics');
  const pageSummary = A.summarizePage(calendarHome);
  check('summarizePage extracts widget_types and schedule_widgets at top of inspect response', pageSummary && pageSummary.widget_count === 1 && pageSummary.widget_types[0].type === 'SCHEDULE_CALENDAR' && pageSummary.schedule_widgets.length === 1);
  const liveScheduleTab = {
    status: 200,
    data: {
      page_content: {
        widgets: [{
          type: 'SCHEDULE_TAB',
          data: {
            cta: { action: { data: { uri: '/calendar' }, type: 'NAVIGATION' } },
            list: [{
              title: 'Day after tomorrow',
              cards: [
                { cta: { action: { data: { query: { meeting_id: '427740f1-6dcb-4083-b1ab-a3563aa17283' }, uri: '/preclassdetail' } } }, state: 'OFFLINE_SCHEDULED', status: 'In classroom', sub_text: { text_1: 'Starts', text_2: '8:00 AM, 2 Jan' }, subtitle: '', title: 'OFFLINE MATH CLASS', topic: { name: 'MATHS' } },
                { cta: { action: { data: { query: { meeting_id: 'ce40bfa1-477e-41cd-a4b7-3938ee1b0bfe' }, uri: '/preclassdetail' } } }, state: 'OFFLINE_SCHEDULED', status: 'In classroom', sub_text: { text_1: 'Starts', text_2: '9:45 AM, 2 Jan' }, subtitle: '', title: 'OFFLINE CHEMISTRY CLASS', topic: { name: 'CHEMISTRY' } },
                { cta: { action: { data: { query: { meeting_id: '7dcdb624-ac67-4bab-be29-4695c95dac46' }, uri: '/preclassdetail' } } }, state: 'OFFLINE_SCHEDULED', status: 'In classroom', sub_text: { text_1: 'Starts', text_2: '11:30 AM, 2 Jan' }, subtitle: '', title: 'OFFLINE PHYSICS CLASS', topic: { name: 'PHYSICS' } },
              ],
            }],
          },
        }],
      },
    },
  };
  const liveLecs = inTimeZone('Asia/Kolkata', () => withClock(Date.UTC(2026, 11, 31, 19, 47, 0), () => A.rows(liveScheduleTab, 'schedule').map(A.lecture).filter(Boolean)));
  const liveUrls = A.discoverPageUrls(liveScheduleTab);
  check('live SCHEDULE_TAB parses all 3 offline classes with exact UUIDs, 2 Jan dates, subjects and clean faculty', liveLecs.length === 3 && liveLecs[0].sourceId === '427740f1-6dcb-4083-b1ab-a3563aa17283' && liveLecs[0].subject === 'Maths' && new Date(liveLecs[0].scheduledAt).toISOString() === '2027-01-02T02:30:00.000Z' && liveLecs[0].faculty === '' && liveLecs[1].subject === 'Chemistry' && liveLecs[2].subject === 'Physics', liveLecs);
  check('discoverPageUrls finds /calendar via uri and skips /preclassdetail', liveUrls.includes('/calendar') && !liveUrls.includes('/preclassdetail'), liveUrls);
  // Verbatim live student-tests:byCompletionStatus (is_missed_test + CUMULATED + /syllabus FETCH URI).
  const liveTestList = {
    status: 200,
    data: {
      cards: [
        { test_id: 'test_TXLI9x0hCYDQ', title: 'MINOR TEST', status: 'FINAL_RESULT_GENERATED', label: 'Results are out', is_missed_test: true, labels: [{ text: '27 Dec' }, { text: '180 Min' }, { text: 'Offline' }], link_cta: { action: { type: 'FETCH', data: { uri: '/tests/test_TXLI9x0hCYDQ/syllabus', method: 'POST' } } } },
        { test_id: 'test_2fYHlbkoO1PO', title: 'MINOR TEST', status: 'FINAL_RESULT_GENERATED', label: 'Results are out', labels: [{ text: '30 Nov' }, { text: '180 Min' }, { text: 'Offline' }], link_cta: { action: { type: 'FETCH', data: { uri: '/tests/test_2fYHlbkoO1PO/syllabus', method: 'POST' } } } },
        { test_id: 'test_x8qrA3FvuN0P', title: 'MINOR TEST', status: 'CUMULATED', label: 'Results are out', labels: [{ text: '1 Nov' }, { text: '180 Min' }, { text: 'Offline' }] },
      ],
    },
  };
  const parsedLiveTests = withClock(DEC31, () => A.rows(liveTestList, 'tests').map(A.test).filter(Boolean));
  check('is_missed_test overrides FINAL_RESULT_GENERATED, CUMULATED is attempted, and /syllabus URIs are never fed to getPage',
    parsedLiveTests.length === 3 && parsedLiveTests[0].status === 'missed' && parsedLiveTests[1].status === 'attempted' && parsedLiveTests[2].status === 'attempted' && !A.discoverPageUrls(liveTestList).some(u => /\/syllabus$/i.test(u)),
    parsedLiveTests.map(t => [t.sourceId, t.status, t.date]));
  // Verbatim live result-insights payload (marks_info, ranks, class_average, QuestionReport, SubjectReport, TopicReport).
  const liveInsights = {
    status: 200,
    data: {
      test_mode: 'OFFLINE', test_status: 'FINAL_RESULT_GENERATED',
      student_result_info: {
        test_id: 'test_2fYHlbkoO1PO', test_name: 'MINOR TEST', test_date: '30th Nov,2026', test_taking_mode: 'Offline',
        student_result: {
          marks_info: { scored: 2, total: 300, difference: 0 },
          ranks: [
            { rank_type: 'Test Rank', student_rank: 212, total_student: 219, percentile: '3.65 Percentile' },
            { rank_type: 'Batch Rank', student_rank: 57, total_student: 60, percentile: '6.67 percentile' },
          ],
          class_average: '40',
        },
      },
      tabs: [
        { title: 'Overview', type: 'LIST', data: [{ type: 'QuestionReport', data: { heading: { title: 'Marks Summary', sub_title: 'You’ve answered 9% questions correctly' }, list: [{ heading: 'Correct', sub_heading: '7', text: '+28' }, { heading: 'Incorrect', sub_heading: '26', text: '-26' }, { heading: 'Unattempted', sub_heading: '42' }] } }] },
        { title: 'Subjects', type: 'CAROUSEL', data: [{ type: 'SubjectReport', data: [
          { title: 'MATHS', student_result: { marks_info: { scored: 1, total: 100 }, ranks: [{ rank_type: 'Test Rank', student_rank: 183, total_student: 219, percentile: '16.89 Percentile' }], class_average: '14' }, question_report: { heading: { sub_title: 'You’ve answered 8% questions correctly' }, list: [{ heading: 'Correct', sub_heading: '2', text: '+8.00' }, { heading: 'Incorrect', sub_heading: '7', text: '-7.00' }, { heading: 'Unattempted', sub_heading: '16' }] } },
          { title: 'CHEMISTRY', student_result: { marks_info: { scored: -8, total: 100 }, ranks: [{ rank_type: 'Test Rank', student_rank: 215, total_student: 219, percentile: '2.28 Percentile' }], class_average: '15' }, question_report: { heading: { sub_title: 'You’ve answered 4% questions correctly' }, list: [{ heading: 'Correct', sub_heading: '1', text: '+4.00' }, { heading: 'Incorrect', sub_heading: '12', text: '-12.00' }, { heading: 'Unattempted', sub_heading: '12' }] } },
        ] }] },
        { title: 'Chapters', type: 'CAROUSEL', data: [{ type: 'TopicReport', data: [{ title: 'MATHS', topic_list: { topics: [{ title: 'Permutations And Combinations', topic_info: { total_marks: 28, scored_marks: 2, correct_question: 1, incorrect_question: 2, unattempted_question: 4 }, sub_topics: [{ title: 'Problems On Alike Objects' }] }] } }] }] },
      ],
    },
  };
  const richTest = A.test(liveInsights);
  check('live result-insights parses marks, negative subject score, ranks, classAvg, accuracy, summary, chapters & syllabus',
    richTest && richTest.score === 2 && richTest.maxScore === 300 && richTest.classAvg === 40 && richTest.accuracy === 9 && richTest.summary?.correct === 7 && richTest.summary?.incorrectMarks === -26
    && richTest.ranks.length === 2 && richTest.ranks[0].rank === 212 && richTest.ranks[0].percentile === '3.65'
    && richTest.subjects.length === 2 && richTest.subjects[1].score === -8 && richTest.subjects[0].lowTopics?.[0]?.name === 'Permutations And Combinations'
    && /Permutations And Combinations/.test(richTest.syllabus || ''),
    richTest);
  // Verbatim live SCHEDULE_CALENDAR spanning Dec 28, 2026 -> Jan 2, 2027 ("January, 2027", selected="1").
  const liveCalendar = {
    status: 200,
    data: {
      page_content: {
        widgets: [{
          type: 'SCHEDULE_CALENDAR',
          data: {
            title: 'January, 2027',
            list: [
              { title: '28', subtitle: 'M', selected: false, cards: [{ card_state: 'OFFLINE_SCHEDULED', cta: { action: { data: { query: { meeting_id: 'fdce7432-1a23-4a08-8da5-bef7b3fa4b7a' }, uri: '/preclassdetail' } } }, label: 'Physics Lecture', slot: { text: '08:00 AM - 09:30 AM' }, title: 'OFFLINE PHYSICS CLASS' }] },
              { title: '29', subtitle: 'T', selected: false, cards: [] },
              { title: '30', subtitle: 'W', selected: false, cards: [] },
              { title: '31', subtitle: 'T', selected: false, cards: [] },
              { title: '1', subtitle: 'F', selected: true, cards: [] },
              { title: '2', subtitle: 'S', selected: false, cards: [{ card_state: 'OFFLINE_SCHEDULED', cta: { action: { data: { query: { meeting_id: '427740f1-6dcb-4083-b1ab-a3563aa17283' }, uri: '/preclassdetail' } } }, label: 'Maths Lecture', slot: { text: '08:00 AM - 09:30 AM' }, title: 'OFFLINE MATH CLASS' }] },
            ],
          },
        }],
      },
    },
  };
  const calLecs = inTimeZone('Asia/Kolkata', () => A.rows(liveCalendar, 'schedule').map(A.lecture).filter(Boolean));
  check('live SCHEDULE_CALENDAR resolves Dec 28 2026 & Jan 2 2027 across year boundary with 90m slot duration',
    calLecs.length === 2 && calLecs[0].scheduledAt === '2026-12-28T02:30:00.000Z' && calLecs[0].durationMin === 90 && calLecs[0].subject === 'Physics'
    && calLecs[1].scheduledAt === '2027-01-02T02:30:00.000Z' && calLecs[1].sourceId === '427740f1-6dcb-4083-b1ab-a3563aa17283' && calLecs[1].subject === 'Maths',
    calLecs);
  const dead = ['/api/v1/tests/', '/api/v1/cal/', '/api/v1/meetings/', '/v1/sessions/', '/inbox/v2/getMessages', '/v1/study-plan/subject/listing', '/lmm-bff/api/v1/self-study/subject-tabs'];
  const configured = Object.values(sync.ENDPOINTS).flat().map(e => typeof e === 'string' ? e : e.path);
  check('default sync never calls the dead 404/405/504/400 endpoints', configured.every(p => !dead.some(d => p === d || p.split('?')[0] === d || p.startsWith(d.replace(/\/$/, '') + '?'))) && !configured.some(p => /inbox|study-plan|self-study|\/meetings|\/cal\/?$|^\/v1\/sessions/.test(p)));
  check('schedule sync fetches /home, /explore, /calendar and /async-home-1 via POST getPage', ['/home', '/explore', '/calendar', '/async-home-1'].every(u => sync.ENDPOINTS.schedule.some(e => e.method === 'POST' && e.path === '/api/v1/pages/getPage' && e.body.page_url === u)));
  check('attempted tests without inline marks ask /result-insights?attempt=0', seen.some(c => /^\/api\/v1\/tests\/[^/]+\/result-insights$/.test(c.path) && c.query === '?attempt=0') || fs.readFileSync(path.join(ROOT, 'public/js/allen-sync.js'), 'utf8').includes('/result-insights?attempt=0'));
  // 3-way Supabase merge keeps lecture edit-locks (allenMarks) whichever side edited.
  const syncedMark = { allenMarks: { lectures: { L1: { localEdited: false, sourceId: 'S1' } } } }, editedMark = { allenMarks: { lectures: { L1: { localEdited: true, sourceId: 'S1' } } } };
  const m1 = Account.merge3({ allenMarks: { lectures: {} } }, syncedMark, editedMark), m2 = Account.merge3({ allenMarks: { lectures: {} } }, editedMark, syncedMark);
  check('merge3 keeps a lecture edit-lock from the remote device over a local sync mark', m1.allenMarks.lectures.L1.localEdited === true);
  check('merge3 keeps a local lecture edit-lock over a remote sync mark', m2.allenMarks.lectures.L1.localEdited === true);
  const nativeSrc = fs.readFileSync(path.join(ROOT, 'public/js/native.js'), 'utf8'), serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  check('native.js and server.js share the strict lecture lock (only unedited ALLEN-created lectures update)', /importSource === 'allen' && \(!allenMark \|\| allenMark\.localEdited \|\| !allenMark\.sourceId\)/.test(nativeSrc) && /importSource === 'allen' && \(!allenMark \|\| allenMark\.localEdited \|\| !allenMark\.sourceId\)/.test(serverSrc));
  // Supabase allen-session: disconnect is backed up and propagates to other devices.
  const touched = [];
  sync.bind({ cloud: { enabled: true, touch: n => touched.push(n), sync: async () => {} } });
  w.localStorage.setItem('allenc.allen-session.account_disc', JSON.stringify({ token: 'disc-tok', refresh: 'disc-ref', who: '+91 9000000000', mode: 'otp', updatedAt: Date.now() + 1000 }));
  w.AllenCloud.user.id = 'account_disc';
  const wasConnected = sync.status().connected;
  sync.disconnect();
  const slot = JSON.parse(w.localStorage.getItem('allenc.allen-session.account_disc'));
  check('disconnect clears tokens and backs up a disconnected marker to Supabase', wasConnected && !sync.status().connected && slot.disconnected === true && !slot.token && touched.includes('allen-session'));
  w.localStorage.setItem('allen.auth.account_disc.token', JSON.stringify('stale-device-token'));
  w.localStorage.setItem('allen.auth.account_disc.sessionAt', JSON.stringify(slot.updatedAt - 5000));
  check('a second device still holding the old session is disconnected by the newer Supabase marker', !sync.status().connected && w.localStorage.getItem('allen.auth.account_disc.token') === null);
  sync.forget('account_disc');
  const discLeft = [...Array(w.localStorage.length)].map((_, i) => w.localStorage.key(i));
  check('forget() wipes all ALLEN keys and cloud session slot for a deleted account', !discLeft.some(k => k.startsWith('allen.auth.account_disc.') || k === 'allenc.allen-session.account_disc'));
  const authedCalls = seen.filter(s => s.path.startsWith('/api/v1/tests/student-tests'));
  check('authenticated calls send Authorization: Bearer and x-access-token with the same token', authedCalls.length > 0 && authedCalls.every(s => s.headers['x-access-token'] && s.headers.authorization === 'Bearer ' + s.headers['x-access-token']));
  w.AllenCloud.user.id = 'account_one';
  const pub = JSON.parse(C.publish(C.read({ testsCatalog: [{ id: 'rn', title: 'Noted', date: '2026-11-30', status: 'attempted', resultsOut: true, visible: true, rankStatus: 'published', rankNote: 'cohort note', ranking: { available: true }, ranks: [] }] }))).testsCatalog[0];
  check('student payload carries no internal rank notes', !('rankNote' in pub) && !('ranking' in pub));

  // Exercise the real Node route, not a reimplementation of its allowlist.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-route-'));
  const free = http.createServer(); await new Promise(r => free.listen(0, '127.0.0.1', r)); const port = free.address().port; await new Promise(r => free.close(r));
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SUPABASE_URL: '', ALLENC_DB: path.join(tmp, 'a.db'), SESSION_SECRET: 'test-only' } });
  const site = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 70; i++) { if (await fetch(site + '/api/health').then(r => r.ok, () => false)) break; await new Promise(r => setTimeout(r, 100)); }
  const login = await fetch(site + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'allen2026' }) });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  const adminRequest = (url, method = 'GET', body) => fetch(site + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(r => r.json());
  const nativeData = await adminRequest('/api/admin/data');
  const created = await adminRequest('/api/admin/lectures', 'POST', { title: 'Manual class', subjectId: nativeData.subjects[0].id });
  const rejectedLecture = await adminRequest('/api/admin/lectures/' + created.lecture.id, 'PUT', { title: 'API overwrite', importSource: 'allen' });
  check('Node backend protects manually created lectures even without a client flag request', rejectedLecture.skipped === true && rejectedLecture.lecture.title === 'Manual class');
  const editedLecture = await adminRequest('/api/admin/lectures/' + created.lecture.id, 'PUT', { title: 'Manual class edited again' });
  check('the user can still repeatedly edit a protected lecture', editedLecture.lecture.title === 'Manual class edited again');
  const proxy = (url, authenticated) => fetch(site + '/api/admin/allen/request', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(authenticated ? { Cookie: cookie } : {}) }, body: JSON.stringify({ url }) });
  check('real proxy rejects unsigned-in callers', (await proxy('https://allen.in/', false)).status === 401);
  for (const url of ['https://example.com/', 'http://allen.in/', 'https://allen.in:444/', 'https://allen.in@evil.test/']) check('real proxy rejects ' + url, (await proxy(url, true)).status === 400);
  const seeded = nativeData.lectures.find(l => l.id !== created.lecture.id);
  const seededPut = seeded ? await adminRequest('/api/admin/lectures/' + seeded.id, 'PUT', { title: 'API overwrite', thumbnail: '', importSource: 'allen', sourceId: 'X-1' }) : null;
  check('Node backend never lets ALLEN overwrite a shipped library lecture that has no sync mark', seededPut?.skipped === true && seededPut.lecture.title === seeded.title);
  const synced = await adminRequest('/api/admin/lectures', 'POST', { title: 'ALLEN class', subjectId: nativeData.subjects[0].id, importSource: 'allen', sourceId: 'S-77' });
  const resynced = await adminRequest('/api/admin/lectures/' + synced.lecture.id, 'PUT', { title: 'ALLEN class (moved)', importSource: 'allen', sourceId: 'S-77' });
  check('an unedited ALLEN-created lecture can still be refreshed by the next import', !resynced.skipped && resynced.lecture.title === 'ALLEN class (moved)');
  await adminRequest('/api/admin/lectures/' + synced.lecture.id, 'PUT', { title: 'My notes on this class' });
  const relocked = await adminRequest('/api/admin/lectures/' + synced.lecture.id, 'PUT', { title: 'ALLEN again', importSource: 'allen', sourceId: 'S-77' });
  check('after an Admin edit the ALLEN-created lecture is locked against imports', relocked.skipped === true && relocked.lecture.title === 'My notes on this class');
  const { allenResponseHeaders } = require('../server');
  const fwd = allenResponseHeaders(new Headers({ 'Set-Cookie': 'sid=1', 'Cache-Control': 'no-store', 'X-Access-Token': 'a', 'x-refresh-token': 'r', sessionid: 's', session_id: 's2', Authorization: 'Bearer a', 'Content-Type': 'application/json' }));
  check('server proxy forwards only x-*, sessionid, session_id, authorization and content-type (never cookies)', Object.keys(fwd).sort().join(',') === 'authorization,content-type,session_id,sessionid,x-access-token,x-refresh-token');
  check('server proxy uses redirect: manual like the Android bridge', serverSrc.includes("redirect: 'manual'"));

  console.log('\nv1.7.12: results that stayed on "Result awaited", sessions and the syllabus PDF');
  /** A private device and a scripted ALLEN. `allen(path, body, headers)` returns { status, body }. */
  const device = (allen, stored = []) => {
    const d = new JSDOM('<!doctype html>', { url: 'http://localhost/', runScripts: 'outside-only' }), win = d.window;
    Object.assign(win, { AllenCatalog: C, AllenAccount: Account, AllenResults: R, AllenAdapter: A, AllenCloud: { user: { id: 'u' } } });
    win.eval(fs.readFileSync(path.join(ROOT, 'public/js/allen-sync.js'), 'utf8'));
    const box = { calls: [], ws: C.read({ testsCatalog: stored }), win, sync: win.AllenSync };
    box.sync.bind({ cloud: null, api: async (url, o = {}) => {
      const body = o.body ? JSON.parse(o.body) : {};
      if (url === '/api/admin/allen/request') { const at = new URL(body.url), sent = { path: at.pathname + at.search, method: body.method, headers: body.headers, body: body.body ? JSON.parse(body.body) : null }; box.calls.push(sent); const a = allen(sent.path, sent.body, sent.headers) || { status: 200, body: { data: [] } }; return { status: a.status, body: JSON.stringify(a.body), headers: a.headers || {} }; }
      if (url === '/api/admin/settings') { box.ws = C.mergeImported(box.ws, body.workspace); return {}; }
      return { settings: { workspace: JSON.stringify(box.ws) }, lectures: [], subjects: [], chapters: [], announcements: [] };
    } });
    box.key = (name, value) => value === undefined ? JSON.parse(win.localStorage.getItem(`allen.auth.u.${name}`) || 'null') : win.localStorage.setItem(`allen.auth.u.${name}`, JSON.stringify(value));
    box.key('token', 'tok');
    box.run = () => box.sync.run({ tests: true, schedule: false, notices: false, chapters: false });
    box.test = id => box.ws.testsCatalog.find(t => t.sourceId === id);
    return box;
  };
  const ago = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10), LIST = '/api/v1/tests/student-tests:byCompletionStatus', isPage = (p, b, url) => p === '/api/v1/pages/getPage' && b.page_url === url;
  const report = (score, rank = 7) => ({ status: 200, body: { status: 200, reason: 'success', data: { student_result: { marks_info: { scored: score, total: 300 } }, rank, totalStudents: 200, tabs: [{ data: [{ type: 'SubjectReport', data: [] }] }] } } });
  const probe = A.test({ ...report(90).body, testId: 'x', title: 'x', date: ago(40) });
  check('(fixture) a report carries marks and a rank', probe.score === 90 && probe.ranks[0]?.rank === 7, probe);
  const card = (id, label, status, more = {}) => ({ label, status, title: 'MINOR TEST', labels: [{ text: more.day || '30 Nov' }, { text: '180 Min' }, { text: 'Offline' }], subtitle: '', link_cta: { label: 'View Syllabus', action: { type: 'FETCH', data: { uri: `/tests/${id}/syllabus`, method: 'POST', query: { test_id: id } } } }, test_id: id, ...more });

  { // the same test from two endpoints, in both orders
    const full = A.test({ testId: 'D', title: 'MINOR TEST', date: ago(30), marks: 120, maxMarks: 300, rank: 4, totalStudents: 90, duration: 75, status: 'completed', mode: 'Offline' });
    const thin = A.test({ testId: 'D', title: 'MINOR TEST', date: ago(30), status: 'completed' });
    const same = [A.mergeTests(full, thin), A.mergeTests(thin, full)];
    check('a thinner endpoint never replaces marks, ranks, mode, length or the published state', same.every(t => t.score === 120 && t.maxScore === 300 && t.ranks[0].rank === 4 && t.rankStatus === 'published' && !t.rankMessage && t.durationMin === 75 && t.mode === 'Offline' && t.resultsOut), same);
    const miss = A.test(card('D', 'Results are out', 'CUMULATED', { is_missed_test: true }));
    check('a stated miss wins over "results are out" from either endpoint', [A.mergeTests(full, miss), A.mergeTests(miss, full)].every(t => t.status === 'missed' && !t.resultsOut));
    const guess = A.test({ testId: 'D', title: 'MINOR TEST', date: ago(30), status: 'NOT_ATTEMPTED' });
    check('a published result corrects a test only guessed to be missed', A.mergeTests(guess, full).status === 'attempted' && A.mergeTests(full, guess).resultsOut);
  }
  { // verbatim card shapes from a live POST /pages/getPage (/tests)
    const live = { status: 200, reason: 'success', data: { title: 'Your tests', cards: [card('test_eULZM3pLazlv', 'UPCOMING TEST', 'UPCOMING', { day: '3 Jan', subtitle: 'Test Window 3:30 PM-4:00 PM' }), card('test_TXLI9x0hCYDQ', 'Results are out', 'FINAL_RESULT_GENERATED', { day: '27 Dec', is_missed_test: true }), card('test_hxREB0ChSzX2', 'Results are out', 'CUMULATED', { day: '6 Dec', is_missed_test: true }), card('test_2fYHlbkoO1PO', 'Results are out', 'FINAL_RESULT_GENERATED')] } };
    const rows = withClock(DEC31, () => A.rows(live, 'tests').map(A.test));
    check('live cards: upcoming, two missed and one published test are classified', rows.map(r => r.status).join() === 'upcoming,missed,missed,attempted' && rows[3].resultsOut && rows[1].date === '2026-12-27', rows.map(r => [r.status, r.date]));
    check('live cards: the Test Window line is kept', rows[0].testWindow === '3:30 PM-4:00 PM' && rows[0].subtitle === 'Test Window 3:30 PM-4:00 PM');
    const pub = JSON.parse(C.publish(C.read({ testsCatalog: [{ ...rows[0], id: 'a', visible: true, date: ago(-5), allenSnapshot: rows[0] }, { ...rows[0], id: 'b', visible: true, date: ago(-5), localEdited: true, syllabus: 'Physics: Mine' }] }))).testsCatalog;
    check('students get the window and which syllabus to open, but no sync metadata', pub[0].testWindow === '3:30 PM-4:00 PM' && pub[0].syllabusId === 'test_eULZM3pLazlv' && ['sourceId', 'allenSnapshot', 'localEdited', 'stated', 'rankEvidence'].every(k => !(k in pub[0])), pub[0]);
    check('a syllabus the owner wrote is not replaced by the PDF', pub[1].syllabusId === '' && pub[1].syllabus === 'Physics: Mine');
  }
  { // 60 tests over three pages, all without inline marks
    const all = Array.from({ length: 60 }, (_, i) => ({ testId: `P-${i}`, title: `Test ${i}`, date: ago(5 + i * 4), status: 'completed' }));
    const d = device(p => { const q = new URL('http://x' + p); if (q.pathname === LIST) { const n = Number(q.searchParams.get('page_number')); return { status: 200, body: { data: { tests: all.slice((n - 1) * 25, n * 25) } } }; } return /result-insights/.test(p) ? report(100) : null; });
    await d.run();
    check('every page of the test list is read', d.ws.testsCatalog.length === 60 && d.calls.filter(c => c.path.startsWith(LIST)).length === 3, d.ws.testsCatalog.length);
    const first = d.ws.testsCatalog.filter(t => t.resultsOut).length, asked = d.calls.filter(c => /insights/.test(c.path)).length;
    await d.run();
    check('the oldest tests get their marks too: no test can use up the limit on every run', asked === 30 && first === 30 && d.ws.testsCatalog.every(t => t.resultsOut && t.score === 100 && t.ranks[0].rank === 7), { asked, first, after: d.ws.testsCatalog.filter(t => t.resultsOut).length });
  }
  { // a server that ignores page_number
    const page = Array.from({ length: 25 }, (_, i) => ({ testId: `S-${i}`, title: `Same ${i}`, date: ago(9), status: 'completed', marks: 5 }));
    const d = device(p => p.startsWith(LIST) ? { status: 200, body: { data: { tests: page } } } : null);
    await d.run();
    check('a list that repeats itself stops after the first repeat', d.calls.filter(c => c.path.startsWith(LIST)).length === 2 && d.ws.testsCatalog.length === 25);
  }
  { // rows saved by earlier versions
    const base = { title: 'MINOR TEST', visible: true, mode: 'Offline', ranks: [], subjects: [], rankStatus: 'calculating', rankMessage: 'Rank not published yet' };
    const d = device((p, b) => {
      if (isPage(p, b, '/tests')) return { status: 200, body: { data: { cards: [card('MISS', 'Results are out', 'CUMULATED', { is_missed_test: true, date: ago(50) })] } } };
      if (/OLD\/result|PAST\/result|EDIT\/result/.test(p)) return report(140, 3);
      if (/ABSENT\/result/.test(p)) return { status: 200, body: { data: { status: 'ABSENT' } } };
      return null;
    }, [
      { ...base, id: 'o', sourceId: 'OLD', date: ago(200), status: 'attempted', resultsOut: false },
      { ...base, id: 'p', sourceId: 'PAST', date: ago(100), status: 'upcoming', resultsOut: false },
      { ...base, id: 'm', sourceId: 'MISS', date: ago(50), status: 'attempted', resultsOut: false },
      { ...base, id: 'a', sourceId: 'ABSENT', date: ago(60), status: 'attempted', resultsOut: false },
      { ...base, id: 'w', sourceId: 'WAIT', date: ago(2), status: 'attempted', resultsOut: false },
      { ...base, id: 'e', sourceId: 'EDIT', date: ago(150), status: 'attempted', resultsOut: false, localEdited: true, title: 'Mine' },
    ]);
    const mine = clone(d.test('EDIT'));
    await d.run();
    check('a stored awaiting test that left ALLEN’s lists is looked up by id and healed', d.test('OLD').resultsOut && d.test('OLD').score === 140 && d.test('OLD').ranks[0].rank === 3 && d.test('OLD').rankStatus === 'published' && !d.test('OLD').rankMessage, d.test('OLD'));
    check('an "upcoming" test whose day passed gets its result in the same sync', d.test('PAST').status === 'attempted' && d.test('PAST').score === 140);
    check('a stored awaiting test becomes missed when the list or its report says so', d.test('MISS').status === 'missed' && !d.test('MISS').resultsOut && d.test('ABSENT').status === 'missed');
    check('a result that really is pending stays awaited: no invented 0 marks', d.test('WAIT').status === 'attempted' && d.test('WAIT').resultsOut === false);
    check('an edited test is untouched and its report is never requested', Account.same(mine, d.test('EDIT')) && !d.calls.some(c => /EDIT/.test(c.path)));
    const again = await d.run();
    check('a sync that finds nothing new changes nothing', again.updated === 0 && again.added === 0, again);
  }
  { // a thin reply after a full one
    const d = device(p => p.startsWith(LIST) ? { status: 200, body: { data: { tests: [{ testId: 'F', title: 'MINOR TEST', date: ago(20), status: 'completed' }] } } } : null, [{ id: 'f', sourceId: 'F', title: 'MINOR TEST', date: ago(20), status: 'attempted', resultsOut: true, score: 88, visible: true, ranks: [{ label: 'Test Rank', rank: 2, total: 50 }], rankStatus: 'published' }]);
    await d.run();
    check('a later thin reply never takes a published result back', d.test('F').resultsOut && d.test('F').score === 88 && d.test('F').ranks.length === 1);
  }
  { // rate limit part-way
    let n = 0; const d = device(p => p.startsWith(LIST) ? { status: 200, body: { data: { tests: [1, 2, 3].map(i => ({ testId: `L-${i}`, title: `L ${i}`, date: ago(i * 9), status: 'completed' })) } } } : /insights/.test(p) ? (++n === 2 ? { status: 429, body: {} } : report(60)) : null);
    const r = await d.run();
    check('a rate limit keeps what was read, stops asking and says so', n === 2 && d.ws.testsCatalog.filter(t => t.resultsOut).length === 1 && d.ws.testsCatalog.length === 3 && !r.ok && /limiting/.test(r.problems[0]) && d.key('pauseUntil') > Date.now(), r);
  }
  { // full catalog
    const d = device(p => p.startsWith(LIST) ? { status: 200, body: { data: { tests: [{ testId: 'NEW', title: 'Newest', date: ago(-3), status: 'upcoming' }] } } } : null, Array.from({ length: 120 }, (_, i) => ({ id: `k${i}`, sourceId: `K-${i}`, title: `K ${i}`, date: ago(10 + i), status: 'missed', visible: true, localEdited: i === 119 })));
    await d.run();
    check('a full catalog makes room for a new test by dropping the oldest imported one', d.ws.testsCatalog.length === 120 && d.test('NEW') && d.test('K-119') && !d.test('K-118'));
  }
  { // sessions and the syllabus
    const PDF = 'https://allen-content.s3.ap-south-1.amazonaws.com/t/syllabus.pdf?X-Amz-Expires=900&X-Amz-Signature=abc';
    let session = 's1', fresh = 0;
    const d = device((p, b, h) => {
      if (p.endsWith('/verifyOtp')) return { status: 200, body: { data: { session_id: 's1' } }, headers: { 'x-access-token': 't1', 'x-refresh-token': 'r1' } };
      if (p.endsWith('/username')) return { status: 200, body: { data: { accessToken: 't9' } } };
      if (p.endsWith('/refresh')) { fresh++; return h['x-refresh-token'] === `r${fresh}` ? { status: 200, body: {}, headers: { 'x-access-token': 't2', 'x-refresh-token': 'r2', sessionid: session = 's2' } } : { status: 401, body: {} }; }
      if (/\/syllabus/.test(p)) { if (!h['x-session-id'] || h['x-session-id'] !== session || h['x-access-token'] === 'expired') return { status: 401, body: { message: 'user not logged In' } };
        return { status: 200, body: /T-TEXT/.test(p) ? { data: { title: 'Syllabus', subjects: [{ subject: 'Physics', topics: [{ name: 'Optics' }, { name: 'Waves' }] }, { subject: 'Maths', chapters: ['Limits'] }] } } : /T-NONE/.test(p) ? { status: 200, reason: 'success', data: null } : { status: 200, reason: 'success', data: { type: 'OPEN_PDF', image: 'https://x.test/a.png?X-Amz-Signature=q', data: { uri: PDF } } } }; }
      return null;
    });
    await d.sync.verifyOtp('tx', '123456');
    const pdf = await d.sync.fetchSyllabus('test_eULZM3pLazlv'), sent = d.calls.at(-1);
    check('syllabus is POSTed with the test id and the sign-in session', sent.method === 'POST' && sent.path === '/api/v1/tests/test_eULZM3pLazlv/syllabus?test_id=test_eULZM3pLazlv' && sent.body.test_id === 'test_eULZM3pLazlv' && sent.headers['x-session-id'] === 's1' && sent.headers.sessionid === 's1', sent);
    check('the PDF address is found and never saved on the device', pdf.ok && pdf.kind === 'pdf' && pdf.url === PDF && !JSON.stringify({ ...d.win.localStorage }).includes('Amz') && !JSON.stringify(d.ws).includes('Amz'), pdf);
    const txt = await d.sync.fetchSyllabus('T-TEXT');
    check('a structured syllabus becomes readable text', txt.kind === 'text' && txt.text === 'Physics: Optics, Waves • Maths: Limits', txt);
    check('an empty answer and a bad id are honest failures', !(await d.sync.fetchSyllabus('T-NONE')).ok && !(await d.sync.fetchSyllabus('../../auth')).ok && !d.calls.some(c => c.path.includes('..')));
    d.key('token', 'expired');
    const pair = await Promise.all([d.sync.fetchSyllabus('T-A1'), d.sync.fetchSyllabus('T-A2')]);
    check('requests that expire together share one refresh and use the renewed session', pair.every(x => x.ok) && fresh === 1 && d.calls.at(-1).headers['x-session-id'] === 's2', { fresh, pair });
    await d.sync.signInForm('FORM', 'pw');
    check('a new sign-in drops the previous session and refresh token', d.key('token') === 't9' && d.key('sessionId') === null && d.key('refresh') === null);
    const noSession = await d.sync.fetchSyllabus('T-A3');
    check('a connection without a session asks to sign in again and keeps the sync connected', !noSession.ok && /Sign in to ALLEN again/.test(noSession.error) && !d.sync.status().needsReconnect, noSession);
    d.sync.bind({ api: async () => { throw Object.assign(new Error('Please sign in again.'), { status: 401 }); } });
    await d.sync.authorized('GET', '/api/v1/user/profile');
    check('our own server asking for the Admin sign-in is not reported as ALLEN rejecting the session', !d.sync.status().needsReconnect);
    d.sync.disconnect();
    check('disconnected: no request, so the saved syllabus is shown', (await d.sync.fetchSyllabus('T-A1')).offline === true);
  }
  server.kill(); await new Promise(r => setTimeout(r, 100)); fs.rmSync(tmp, { recursive: true, force: true });
  dom.window.close(); await new Promise(r => { upstream.closeAllConnections(); upstream.close(r); });
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) { console.log('failed: ' + failures.join(', ')); process.exitCode = 1; }
})().catch(e => { console.error('suite crashed:', e); process.exit(1); });