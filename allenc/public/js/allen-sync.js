/* Optional ALLEN integration. Supabase owns the account and private library. */
(function () {
  'use strict';
  const A = window.AllenAdapter, C = window.AllenCatalog;
  const BASE = 'https://api.allen-live.in';
  const PAGE_HOME = { method: 'POST', path: '/api/v1/pages/getPage', body: { page_url: '/home', page_number: 1 }, label: 'POST /api/v1/pages/getPage (/home)' };
  const PAGE_EXPLORE = { method: 'POST', path: '/api/v1/pages/getPage', body: { page_url: '/explore', page_number: 1 }, label: 'POST /api/v1/pages/getPage (/explore)' };
  const PAGE_CALENDAR = { method: 'POST', path: '/api/v1/pages/getPage', body: { page_url: '/calendar', page_number: 1 }, label: 'POST /api/v1/pages/getPage (/calendar)' };
  const PAGE_TESTS = { method: 'POST', path: '/api/v1/pages/getPage', body: { page_url: '/tests', page_number: 1 }, label: 'POST /api/v1/pages/getPage (/tests)' };
  const PAGE_ASYNC = { method: 'POST', path: '/api/v1/pages/getPage', body: { page_url: '/async-home-1', page_number: 1 }, label: 'POST /api/v1/pages/getPage (/async-home-1)' };
  const ENDPOINTS = {
    tests: [
      { method: 'GET', path: '/api/v1/tests/student-tests:byCompletionStatus?status=all&mode=all&page_number=1&page_size=25', label: 'GET /api/v1/tests/student-tests:byCompletionStatus' },
      PAGE_TESTS,
      { method: 'GET', path: '/api/v1/custom-test/practice/v2' },
    ],
    schedule: [
      PAGE_HOME,
      PAGE_EXPLORE,
      PAGE_CALENDAR,
      PAGE_ASYNC,
    ],
    notices: [
      PAGE_HOME,
    ],
    chapters: [
      { method: 'GET', path: '/api/v1/active-learning/home?page_no=1' },
      { method: 'GET', path: '/api/v1/active-learning/library' },
    ],
  };
  let host = {}, sequence = 0;
  const requests = new Map(), runs = new Map(), generations = new Map();
  const scope = () => String(window.AllenCloud?.user?.id || host.accountId || window.StudyApp?.state.session?.account?.id || 'local').replace(/[^\w-]/g, '_');
  const native = () => window.ALLEN_NATIVE && window.__nativeKV;
  const key = (name, uid = scope()) => `allen.auth.${uid}.${name}`;
  const get = (name, fallback = null, uid = scope()) => {
    try { return JSON.parse((native() ? window.__nativeKV.get(key(name, uid)) : localStorage.getItem(key(name, uid))) || 'null') ?? fallback; } catch { return fallback; }
  };
  const put = (name, value, uid = scope()) => {
    try {
      if (native()) window.__nativeKV.set(key(name, uid), value == null ? '' : JSON.stringify(value));
      else if (value == null) localStorage.removeItem(key(name, uid));
      else localStorage.setItem(key(name, uid), JSON.stringify(value));
    } catch { /* Never toast from background work. */ }
  };
  const cloudSlot = (uid = scope()) => `allenc.allen-session.${uid}`;
  const readSlot = (slot) => {
    try { return JSON.parse((native() ? window.__nativeKV.get(slot) : localStorage.getItem(slot)) || 'null'); } catch { return null; }
  };
  const writeSlot = (slot, value) => {
    try {
      if (native()) window.__nativeKV.set(slot, value == null ? '' : JSON.stringify(value));
      else if (value == null) localStorage.removeItem(slot);
      else localStorage.setItem(slot, JSON.stringify(value));
    } catch { /* ignore */ }
  };
  function backupSessionToCloud(disconnected = false, uid = scope()) {
    const cloud = host.cloud || window.AllenCloud;
    if (!uid || uid === 'local' || !cloud?.enabled) return;
    const at = Date.now();
    put('sessionAt', at, uid);
    const payload = disconnected
      ? { disconnected: true, updatedAt: at }
      : {
          token: get('token', '', uid), refresh: get('refresh', '', uid), sessionId: get('sessionId', '', uid),
          deviceId: get('deviceId', '', uid), who: get('who', '', uid), mode: get('mode', '', uid),
          since: get('since', '', uid), toggles: toggles(), disconnected: false, updatedAt: at,
        };
    writeSlot(cloudSlot(uid), payload);
    try { cloud.touch?.('allen-session'); cloud.sync?.({ quiet: true }); } catch { /* ignore */ }
  }
  function hydrateFromCloud(uid = scope()) {
    if (!uid || uid === 'local') return false;
    const saved = readSlot(cloudSlot(uid));
    if (!saved || typeof saved !== 'object') {
      // Back up pre-existing on-device ALLEN tokens to Supabase automatically on upgrade.
      if (get('token', '', uid)) backupSessionToCloud(false, uid);
      return false;
    }
    const remoteAt = Number(saved.updatedAt) || 0, localAt = Number(get('sessionAt', 0, uid)) || 0;
    if (localAt && remoteAt <= localAt) return false;
    if (saved.disconnected) {
      for (const name of ['token', 'refresh', 'sessionId', 'who', 'mode', 'since', 'problem']) put(name, null, uid);
      put('sessionAt', remoteAt || Date.now(), uid);
      return true;
    }
    if (!saved.token) return false;
    for (const [k, v] of Object.entries({ token: saved.token, refresh: saved.refresh, sessionId: saved.sessionId, deviceId: saved.deviceId, who: saved.who, mode: saved.mode, since: saved.since })) {
      if (v || k === 'refresh' || k === 'sessionId') put(k, v || null, uid);
    }
    if (saved.toggles && typeof saved.toggles === 'object') put('toggles', { ...toggles(), ...saved.toggles }, uid);
    put('problem', null, uid);
    put('sessionAt', remoteAt || Date.now(), uid);
    return true;
  }
  const stamp = () => new Date().toISOString();
  const context = () => ({ uid: scope(), generation: generations.get(scope()) || 0 });
  const guard = ctx => { if (ctx.uid !== scope() || ctx.generation !== (generations.get(ctx.uid) || 0)) throw new Error('Account changed; request cancelled.'); };
  const log = (message, ctx) => { if (ctx) guard(ctx); put('log', [{ at: stamp(), text: String(message).slice(0, 400) }, ...get('log', [])].slice(0, 40)); };
  const deviceId = () => { let id = get('deviceId'); if (!id) { id = window.crypto.randomUUID?.() || Array.from(window.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''); put('deviceId', id); } return id; };
  const toggles = () => ({ tests: true, schedule: true, notices: false, chapters: false, ...get('toggles', {}) });
  const setToggles = patch => { put('toggles', { ...toggles(), ...patch }); if (get('token')) backupSessionToCloud(false); return toggles(); };
  const isAllowedUrl = value => {
    try { const u = new URL(value); return u.protocol === 'https:' && ['api.allen-live.in', 'allen.in'].includes(u.hostname) && (!u.port || u.port === '443') && !u.username && !u.password; } catch { return false; }
  };
  const bodyOf = answer => { try { return typeof answer.body === 'string' ? JSON.parse(answer.body) : answer.body; } catch { return null; } };
  const failure = answer => {
    if (answer.error) return answer.error;
    const b = bodyOf(answer);
    let detail = A.scalar(b, ['message', 'errorMessage', 'errMsg', 'statusMessage', 'detail', 'reason', 'error']);
    if (!detail && b?.error && typeof b.error === 'object') detail = A.scalar(b.error, ['message', 'detail', 'reason', 'code']);
    if (!detail && Array.isArray(b?.errors) && b.errors.length) {
      const first = b.errors[0];
      detail = typeof first === 'string' ? first.trim() : A.scalar(first, ['message', 'detail', 'error', 'field']);
    }
    if (!detail && typeof answer.body === 'string') {
      const raw = answer.body.replace(/\s+/g, ' ').trim();
      if (raw && !/^<!doctype|^<html/i.test(raw) && !/access[_-]?token|refresh[_-]?token|authorization/i.test(raw)) detail = raw.slice(0, 160);
      else if (/^<!doctype|^<html/i.test(raw)) detail = 'Server returned an HTML verification or error page.';
    }
    const status = answer.status || 0;
    return detail ? (status ? `ALLEN returned HTTP ${status}: ${detail}` : detail) : `ALLEN returned HTTP ${status}.`;
  };

  window.__onAllenHttp = (id, raw) => {
    const pending = requests.get(String(id)); if (!pending) return;
    clearTimeout(pending.timer); requests.delete(String(id));
    try { pending.resolve(typeof raw === 'string' ? JSON.parse(raw) : raw); } catch { pending.resolve({ status: 0, error: 'Invalid bridge response.' }); }
  };
  async function call(method, path, opts = {}) {
    const url = /^https?:/i.test(path) ? path : (opts.base || BASE) + (path.startsWith('/') ? path : `/${path}`);
    if (!isAllowedUrl(url)) return { status: 400, error: 'Only HTTPS api.allen-live.in and allen.in on port 443 are allowed.' };
    const headers = { 'Content-Type': 'application/json', 'x-client-type': 'android', 'x-device-type': 'android', 'x-device-id': deviceId(), 'x-client-id': '1', 'x-client-app-version-code': '258', 'x-locale': 'en' };
    if (opts.auth !== false && get('token')) { headers.Authorization = `Bearer ${get('token')}`; headers['x-access-token'] = get('token'); }
    // Without the session from sign-in, endpoints such as /tests/{id}/syllabus answer 401 "user not logged In".
    if (opts.auth !== false && get('sessionId')) { headers['x-session-id'] = get('sessionId'); headers.sessionid = get('sessionId'); }
    Object.assign(headers, opts.headers || {});
    const body = opts.body === undefined ? '' : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
    if (window.ALLEN_NATIVE && typeof window.AllenNative?.allenRequest === 'function') {
      return new Promise(resolve => {
        const id = `allen_${++sequence}`;
        const timer = setTimeout(() => { requests.delete(id); resolve({ status: 0, error: 'ALLEN request timed out.' }); }, 25000);
        requests.set(id, { resolve, timer });
        try { const early = window.AllenNative.allenRequest(id, method, url, JSON.stringify(headers), body); if (early) window.__onAllenHttp(id, early); }
        catch (e) { window.__onAllenHttp(id, { status: 0, error: e.message }); }
      });
    }
    if (!host.api) return { status: 0, error: 'Open Admin with your Supabase account first.' };
    try { return await host.api('/api/admin/allen/request', { method: 'POST', body: JSON.stringify({ method, url, headers, body }) }); }
    // This is our own server refusing (an expired Admin sign-in, say), not ALLEN: never report it as an ALLEN 401.
    catch (e) { return { status: 0, error: e.message }; }
  }
  function tokens(answer) {
    const h = Object.fromEntries(Object.entries(answer.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const b = bodyOf(answer);
    const bearer = typeof h.authorization === 'string' ? h.authorization.replace(/^Bearer\s+/i, '').trim() : '';
    return { token: h['x-access-token'] || h['x-auth-token'] || bearer || A.scalar(b, ['accessToken', 'token', 'authToken']), refresh: h['x-refresh-token'] || A.scalar(b, ['refreshToken']), sessionId: h.sessionid || h['x-session-id'] || h['session_id'] || A.scalar(b, ['sessionId', 'session_id']) };
  }
  function saveTokens(values, ctx) {
    guard(ctx);
    // A new sign-in must not keep the previous login's refresh token or session.
    if (values.mode) for (const name of ['refresh', 'sessionId']) put(name, null);
    for (const [k, v] of Object.entries(values)) if (v) put(k, v);
    put('problem', null); put('since', stamp());
    backupSessionToCloud(false, ctx.uid);
  }
  const renewals = new Map();
  function renew(ctx) {
    if (!renewals.has(ctx.uid)) renewals.set(ctx.uid, (async () => {
      const answer = await call('POST', '/api/v1/auth/authenticate/refresh', { auth: false, headers: { 'x-refresh-token': get('refresh') } }); guard(ctx);
      const found = tokens(answer);
      if (answer.error || answer.status < 200 || answer.status >= 300 || !found.token) return false;
      saveTokens(found, ctx); return true;
    })().finally(() => renewals.delete(ctx.uid)));
    return renewals.get(ctx.uid);
  }
  /** Opens one test's syllabus. ALLEN signs the PDF address for about 15 minutes, so it is asked for
      on every tap and never stored. */
  async function fetchSyllabus(testId) {
    const id = String(testId || '');
    if (!/^[\w-]{3,80}$/.test(id)) return { ok: false, error: 'This test has no ALLEN syllabus.' };
    if (!get('token')) return { ok: false, offline: true, error: 'Connect ALLEN to open the syllabus PDF.' };
    try {
      const q = encodeURIComponent(id);
      const res = await authorized('POST', `/api/v1/tests/${q}/syllabus?test_id=${q}`, { body: { test_id: id }, quiet: true });
      if (res.error || res.status < 200 || res.status >= 300) return { ok: false, status: res.status || 0, error: res.status === 401 && !get('sessionId') ? 'Sign in to ALLEN again (Admin → ALLEN sync) to open syllabus PDFs.' : failure(res) };
      const found = A.syllabus(bodyOf(res));
      return found ? { ok: true, ...found } : { ok: false, error: 'ALLEN has not published a syllabus for this test.' };
    } catch (e) { return { ok: false, error: e.message }; }
  }
  async function authorized(method, path, options = {}) {
    const ctx = context();
    const used = get('token');
    let res = await call(method, path, options); guard(ctx);
    if (res.status === 401 && get('refresh')) {
      // A refresh token works once, so requests that fail together share one renewal.
      if (get('token') !== used || await renew(ctx)) { res = await call(method, path, options); guard(ctx); }
    }
    if (res.status === 401 && !options.quiet) { put('problem', { at: stamp(), message: 'Reconnect needed. ALLEN rejected the saved session.' }); log('Reconnect needed.', ctx); }
    return res;
  }
  let phonePending = null;
  async function sendOtp(phone, country = '+91') {
    const ctx = context(), digits = String(phone || '').replace(/\D/g, '');
    const cleanCode = String(country || '91').replace(/\D/g, '') || '91';
    if (!/^\d{7,15}$/.test(digits) || (cleanCode === '91' && digits.length !== 10)) return { error: 'Enter a valid phone number.' };
    const answer = await call('POST', '/api/v1/auth/sendOtp', { auth: false, body: { phone_number: digits, country_code: cleanCode, persona_type: 'STUDENT', otp_type: 'SHARED_DEFAULT' } }); guard(ctx);
    if (answer.error || answer.status < 200 || answer.status >= 300) return { error: failure(answer) };
    const transactionId = A.scalar(bodyOf(answer), ['transaction_id', 'transactionId']);
    if (!transactionId) return { error: 'No transaction ID returned. The live API contract may have changed.' };
    phonePending = { transactionId, who: `+${cleanCode} ${digits}`, uid: ctx.uid };
    return { transactionId };
  }
  async function verifyOtp(transactionId, otp) {
    const ctx = context(), code = String(otp || '').trim();
    if (!/^\d{4,8}$/.test(code)) return { error: 'Enter the OTP sent by ALLEN.' };
    const res = await call('POST', '/api/v1/auth/verifyOtp', { auth: false, body: { transaction_id: transactionId, otp: Number(code), otp_type: 'SHARED_DEFAULT' } }); guard(ctx);
    const found = tokens(res);
    if (res.error || res.status < 200 || res.status >= 300 || !found.token) return { error: failure(res) };
    saveTokens({ ...found, mode: 'otp', who: phonePending?.uid === ctx.uid ? phonePending.who : 'Phone account' }, ctx);
    log('Connected using Phone + OTP.', ctx); return { ok: true };
  }
  async function signInForm(formId, password) {
    const ctx = context(), cleanId = String(formId || '').trim();
    if (!cleanId || !password) return { error: 'Enter your Form ID and password.' };
    const identityType = cleanId.includes('@') ? 'EMAIL' : 'FORM_ID';
    const res = await call('POST', '/api/v1/auth/username', { auth: false, body: { username: cleanId, password, persona_type: 'STUDENT', identity_type: identityType } }); guard(ctx);
    const found = tokens(res);
    if (res.error || res.status < 200 || res.status >= 300 || !found.token) return { error: failure(res) };
    saveTokens({ ...found, mode: 'form', who: cleanId }, ctx);
    log('Connected using Form ID.', ctx); return { ok: true };
  }
  async function connectManually(input) {
    const ctx = context(), token = String(input.token || '').trim();
    if (!token) return { error: 'Paste an access token.' };
    const res = await call('GET', '/api/v1/user/profile', { auth: false, headers: { Authorization: `Bearer ${token}`, 'x-access-token': token, 'x-device-id': input.device || deviceId() } }); guard(ctx);
    if (res.error || res.status < 200 || res.status >= 300) return { error: failure(res) };
    saveTokens({ token, refresh: input.refresh, sessionId: input.session, deviceId: input.device, mode: 'manual', who: 'Token connection' }, ctx);
    log('Connected with a verified manual token.', ctx); return { ok: true };
  }
  function disconnect() {
    const uid = scope(); generations.set(uid, (generations.get(uid) || 0) + 1);
    for (const name of ['token', 'refresh', 'sessionId', 'who', 'mode', 'since', 'problem']) put(name, null);
    backupSessionToCloud(true, uid);
    log('Disconnected. Imported data and your protected edits were kept.');
  }
  /** Removes every ALLEN key of one account from this device (used when the account is deleted). */
  function forget(uid = scope()) {
    generations.set(uid, (generations.get(uid) || 0) + 1);
    for (const name of ['token', 'refresh', 'sessionId', 'deviceId', 'who', 'mode', 'since', 'problem', 'toggles', 'log', 'coverage', 'lastSync', 'lastAttempt', 'lastPull', 'pauseUntil', 'sessionAt', 'insights']) put(name, null, uid);
    writeSlot(cloudSlot(uid), null);
  }
  const status = () => {
    hydrateFromCloud();
    return {
      connected: Boolean(get('token')), who: get('who', ''), mode: get('mode', ''), device: deviceId(),
      lastSync: get('lastSync', 0), lastAttempt: get('lastAttempt', 0),
      needsReconnect: Boolean(get('problem')), lastError: get('problem')?.message || '', problem: get('problem')?.at || '',
      toggles: toggles(), log: get('log', []), coverage: get('coverage', []),
    };
  };

  const normalizeSpec = item => typeof item === 'string' ? { method: 'GET', path: item } : { method: (item.method || 'GET').toUpperCase(), path: item.path, body: item.body, label: item.label };
  const specKey = s => `${s.method} ${s.path} ${s.body !== undefined ? JSON.stringify(s.body) : ''}`;
  const TEST_PAGES = 12, INSIGHTS_PER_RUN = 30, TESTS_KEPT = 120;
  /** ALLEN puts pagination_data at different depths on different pages. */
  function pagination(v, depth = 0) {
    if (!v || typeof v !== 'object' || depth > 8) return null;
    for (const k of ['pagination_data', 'paginationData']) if (v[k] && typeof v[k] === 'object') return v[k];
    for (const x of Object.values(v)) { const hit = pagination(x, depth + 1); if (hit) return hit; }
    return null;
  }
  async function collect(group, ctx, cache = new Map()) {
    const result = [], coverage = [];
    const queue = ENDPOINTS[group].map(normalizeSpec), visited = new Set();
    const known = new Set(), pageLimit = group === 'tests' ? TEST_PAGES : 4;
    let discovered = 0;
    for (let at = 0; at < queue.length && at < 40; at++) {
      const spec = queue[at], sk = specKey(spec);
      if (visited.has(sk)) continue;
      visited.add(sk);
      guard(ctx);
      let res = cache.get(sk);
      if (!res) {
        res = await authorized(spec.method, spec.path, spec.body !== undefined ? { body: spec.body } : {}); guard(ctx);
        cache.set(sk, res);
      }
      const body = bodyOf(res), ok = !res.error && res.status >= 200 && res.status < 300;
      const rows = ok ? A.rows(body, group) : [];
      const mapped = group === 'tests' ? rows.map(A.test).filter(Boolean).length : group === 'schedule' ? rows.map(A.lecture).filter(Boolean).length : rows.length;
      const label = spec.label || (spec.method === 'GET' ? spec.path : `${spec.method} ${spec.path}`);
      coverage.push({ path: label, group, status: res.status || 0, ok, count: rows.length, mapped, at: stamp(), message: ok ? rows.length ? mapped ? 'Response received' : 'Fields not recognized; inspect response' : 'Empty or unrecognized response; inspect mapping' : failure(res) });
      if (ok) {
        result.push(...rows);
        // A later page that repeats what is already here means the server ignored the page number.
        const before = known.size;
        for (const r of rows) known.add(JSON.stringify([A.scalar(r, ['testId', 'examId', 'assessmentId', 'meetingId', 'id']), A.scalar(r, ['title', 'name', 'testName'])]));
        const brought = known.size > before;
        const listPage = /[?&]page_number=(\d+)&page_size=(\d+)/.exec(spec.path);
        if (group === 'tests' && listPage && brought && rows.length >= Number(listPage[2]) && Number(listPage[1]) < pageLimit) {
          const n = Number(listPage[1]) + 1;
          queue.push({ ...spec, path: spec.path.replace(/page_number=\d+/, `page_number=${n}`), label: `${String(spec.label).replace(/ #\d+$/, '')} #${n}` });
        }
        if (spec.path === '/api/v1/pages/getPage' && discovered < 5 && typeof A.discoverPageUrls === 'function') {
          for (const pageUrl of A.discoverPageUrls(body)) {
            if (discovered >= 5) break;
            if (group === 'tests' && !/test|exam|result/i.test(pageUrl)) continue;
            if (group === 'schedule' && !/sched|plan|cal|class|explore|timetable/i.test(pageUrl)) continue;
            if (group === 'notices' && !/notice|announc|notif/i.test(pageUrl)) continue;
            const child = { method: 'POST', path: '/api/v1/pages/getPage', body: { page_url: pageUrl, page_number: 1 }, label: `POST /api/v1/pages/getPage (${pageUrl})` };
            if (!visited.has(specKey(child))) { queue.push(child); discovered++; }
          }
        }
        const pg = pagination(body), pageNow = Number(spec.body?.page_number) || 1;
        if (spec.path === '/api/v1/pages/getPage' && (pg?.has_next_page ?? pg?.hasNextPage) === true && (pageNow === 1 || brought)) {
          const nextPage = pageNow + 1;
          if (nextPage <= pageLimit) {
            const pageSpec = { method: 'POST', path: spec.path, body: { ...(spec.body || {}), page_number: nextPage }, label: `POST /api/v1/pages/getPage (${spec.body?.page_url || '/home'} #${nextPage})` };
            if (!visited.has(specKey(pageSpec))) queue.push(pageSpec);
          }
        }
        // Follow pagination only when the response provides the actual URL. Never invent
        // private endpoint names or cursor query parameters and call that full coverage.
        const next = body?.links?.next || body?.pagination?.nextUrl || body?.data?.pagination?.nextUrl || body?.nextUrl;
        if (typeof next === 'string' && next) {
          const url = new URL(next, /^https:/.test(spec.path) ? spec.path : BASE + spec.path).href;
          if (isAllowedUrl(url)) queue.push({ method: 'GET', path: url });
          else coverage.push({ path: next, group, status: 400, ok: false, count: 0, at: stamp(), message: 'Pagination target is outside the allowlist.' });
        }
      }
      if (res.status === 429) { put('pauseUntil', Date.now() + 60000); break; }
      if (res.status === 401) break;
    }
    if (queue.length > 40) coverage.push({ path: 'pagination', group, status: 0, ok: false, count: 0, at: stamp(), message: 'Pagination safety limit reached; more data may exist.' });
    return { result, coverage };
  }
  /** Adds the detailed report to a listed test. An empty or partial report never takes away what the
      list already gave: marks, published state, ranks, cohort data or the missed/attempted status. */
  function enrich(listed, rich) {
    const out = { ...listed };
    for (const [k, v] of Object.entries(rich)) {
      if (['sourceId', 'title', 'date', 'status', 'resultsOut', 'durationMin', 'rankStatus', 'rankMessage', 'stated'].includes(k)) continue;
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
      out[k] = v;
    }
    out.durationMin = listed.durationMin || rich.durationMin;
    if (listed.mode === 'Offline') out.mode = 'Offline'; // "Online" is only the fallback when a report names no mode
    out.resultsOut = Boolean(listed.resultsOut || rich.resultsOut);
    out.date = listed.date || rich.date;
    if (rich.status === 'missed' && (rich.stated?.missed || listed.score === undefined)) { out.status = 'missed'; out.resultsOut = false; }
    else if (out.resultsOut) out.status = 'attempted';
    if (out.ranks.length) { out.rankStatus = 'published'; delete out.rankMessage; }
    return out;
  }
  const uniq = rows => [...new Map(rows.filter(Boolean).map(r => [r.sourceId || `${r.title}|${r.date || r.scheduledAt}`, r])).values()];
  async function run(only) {
    const ctx = context();
    if (!get('token')) return { ok: false, reason: 'not-connected', added: 0, updated: 0 };
    if (runs.has(ctx.uid)) return runs.get(ctx.uid);
    const task = (async () => {
      put('lastAttempt', Date.now());
      const report = { ok: true, added: 0, updated: 0, skipped: 0, problems: [], coverage: [] };
      const groups = {}, want = { ...toggles(), ...only }, runCache = new Map();
      for (const name of Object.keys(ENDPOINTS)) {
        if (!want[name]) continue;
        const got = await collect(name, ctx, runCache); guard(ctx);
        groups[name] = got.result;
        report.coverage.push(...got.coverage);
      }
      put('coverage', report.coverage);
      const api = async (path, opts) => { guard(ctx); const v = await host.api(path, opts); guard(ctx); return v; };
      if (groups.tests) {
        const data = await api('/api/admin/data'), doc = C.read(data.settings.workspace);
        const list = JSON.parse(JSON.stringify(doc.testsCatalog)), evidence = { ...(doc.allenEvidence || {}) };
        const changed = new Set(), isOpen = t => t.status === 'attempted' && !t.resultsOut;
        const nowD = new Date(), todayIso = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}-${String(nowD.getDate()).padStart(2, '0')}`;
        const mine = t => t.sourceId && !t.localEdited;
        // First repair what earlier versions stored: a date that rolled a year ahead (the old ±45 day
        // parser) and "upcoming" tests whose day has passed. Their results are looked up below.
        for (const t of list.filter(x => mine(x) && x.status === 'upcoming' && x.date)) {
          const lastYear = `${Number(t.date.slice(0, 4)) - 1}${t.date.slice(4)}`;
          if (Date.parse(`${t.date}T12:00:00Z`) > nowD.getTime() + 150 * 86400000 && lastYear < todayIso && !t.dateChecked) { t.date = lastYear; t.dateLabel = C.dates.label(t.date); t.fullDate = C.dates.full(t.date); }
          if (t.date < todayIso) { t.status = 'attempted'; t.resultsOut = false; changed.add(t); }
        }
        const rows = [...groups.tests.map(A.test).filter(Boolean).reduce((all, t) => all.set(t.sourceId, A.mergeTests(all.get(t.sourceId), t)), new Map()).values()];
        const listed = new Set(rows.map(r => r.sourceId)), work = [];
        for (const incoming of rows) {
          const hit = list.find(t => t.sourceId === incoming.sourceId) || list.find(t => !listed.has(t.sourceId) && A.norm(t.title) === A.norm(incoming.title) && incoming.date && t.date === incoming.date);
          evidence[incoming.sourceId] = incoming.rankEvidence;
          if (hit?.localEdited) { report.skipped++; continue; }
          const noDetail = !hit?.subjects?.length && !hit?.ranks?.length;
          const settled = hit && hit.status === incoming.status && hit.status !== 'upcoming' && !isOpen(hit) && !(hit.status === 'attempted' && noDetail) && !(hit.rankStatus === 'calculating' && incoming.ranks.length);
          // A reply that merely lacks the result never takes a published one back.
          const sparser = hit?.status === 'attempted' && hit.resultsOut && !noDetail && !incoming.stated?.missed && !incoming.resultsOut;
          if (settled || sparser) { report.skipped++; continue; }
          work.push({ hit, incoming });
        }
        // Older tests drop off ALLEN's lists, so a stored test still waiting for its result is asked for by id.
        for (const t of list) if (mine(t) && isOpen(t) && !listed.has(t.sourceId)) work.push({ hit: t, incoming: { sourceId: t.sourceId, title: t.title, date: t.date, status: 'attempted', resultsOut: false, durationMin: t.durationMin, mode: t.mode, ranks: [], subjects: [], leaderboard: [], rankStatus: 'calculating', rankMessage: 'Rank not published yet' }, unlisted: true });
        // Each run looks up a limited number of reports. Those asked longest ago go first, so the same
        // tests can never use up the limit on every run and leave the older ones waiting forever.
        const asked = get('insights', {});
        const needs = work.filter(w => w.incoming.status === 'attempted' && (w.incoming.score === undefined || !w.incoming.subjects?.length))
          .sort((a, b) => (asked[a.incoming.sourceId] || 0) - (asked[b.incoming.sourceId] || 0) || String(b.incoming.date).localeCompare(String(a.incoming.date)));
        for (const w of needs.slice(0, INSIGHTS_PER_RUN)) {
          const det = await authorized('GET', `/api/v1/tests/${encodeURIComponent(w.incoming.sourceId)}/result-insights?attempt=0`); guard(ctx);
          if (det.status === 429) { put('pauseUntil', Date.now() + 60000); report.problems.push('ALLEN is limiting requests. The remaining results are checked on the next sync.'); break; }
          if (det.status === 401) break;
          asked[w.incoming.sourceId] = Date.now();
          if (det.error || det.status < 200 || det.status >= 300) continue;
          const rich = A.test({ ...bodyOf(det), testId: w.incoming.sourceId, title: w.incoming.title, date: w.incoming.date || undefined });
          if (rich) { w.incoming = enrich(w.incoming, rich); evidence[w.incoming.sourceId] = w.incoming.rankEvidence; }
        }
        put('insights', Object.fromEntries(Object.entries(asked).sort((a, b) => b[1] - a[1]).slice(0, 300)));
        for (const { hit, incoming, unlisted } of work) {
          if (unlisted && incoming.status === 'attempted' && !incoming.resultsOut) continue; // still nothing to add
          const snapshot = { ...incoming }; delete snapshot.rankEvidence; delete snapshot.stated;
          if (!hit) { list.push({ ...snapshot, id: `allen_${incoming.sourceId.replace(/[^\w-]/g, '').slice(0, 38)}`, visible: true, allenSnapshot: snapshot }); report.added++; continue; }
          const face = () => JSON.stringify({ ...hit, allenSnapshot: 0 }), was = face(), day = hit.date;
          for (const [k, v] of Object.entries(snapshot)) if (v !== undefined && v !== '' && (!Array.isArray(v) || v.length || incoming.status !== 'attempted' || !hit[k]?.length)) hit[k] = v;
          if (hit.date !== day) { hit.dateLabel = C.dates.label(hit.date); hit.fullDate = C.dates.full(hit.date); }
          if (incoming.rankStatus === 'published') hit.rankMessage = '';
          hit.allenSnapshot = snapshot;
          if (face() !== was) changed.add(hit); else report.skipped++;
        }
        report.updated += changed.size;
        // The catalog holds a fixed number of tests: the oldest imported ones make room, never the newest or the owner's.
        for (const old of list.filter(mine).sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, Math.max(0, list.length - TESTS_KEPT))) list.splice(list.indexOf(old), 1);
        // Re-read immediately before saving: a manual edit made while the API was loading wins.
        const latest = await api('/api/admin/data'), current = C.read(latest.settings.workspace);
        const combined = window.AllenAccount.merge3(doc, { ...doc, testsCatalog: list }, current);
        await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ importSource: 'allen', workspace: { testsCatalog: combined.testsCatalog, allenEvidence: { ...current.allenEvidence, ...evidence } } }) });
      }
      if (groups.schedule?.length) {
        for (const row of uniq(groups.schedule.map(A.lecture))) {
          const data = await api('/api/admin/data'), doc = C.read(data.settings.workspace), marks = doc.allenMarks || { lectures: {} };
          const hit = data.lectures.find(l => marks.lectures[l.id]?.sourceId === row.sourceId || (A.norm(l.title) === A.norm(row.title) && l.scheduledAt === row.scheduledAt));
          // Edit-lock: a lecture the owner edited, or created without ALLEN, is never replaced.
          const hitMark = hit ? marks.lectures[hit.id] : null;
          if (hit && (!hitMark || hitMark.localEdited || !hitMark.sourceId)) { report.skipped++; continue; }
          const canonical = v => {
            const n = A.norm(v);
            if (!n) return '';
            if (/\b(math|maths|mathematics)\b/.test(n)) return 'maths';
            if (/\b(phy|physics)\b/.test(n)) return 'physics';
            if (/\b(chem|chemistry|organic|inorganic)\b/.test(n)) return 'chemistry';
            if (/\b(bio|biology|botany|zoology)\b/.test(n)) return 'biology';
            return n;
          };
          const wantedSubj = canonical(row.subject) || canonical(row.title);
          const subject = data.subjects.find(s => A.norm(s.name) === A.norm(row.subject))
            || (wantedSubj ? data.subjects.find(s => canonical(s.name) === wantedSubj || A.norm(s.name).includes(wantedSubj) || wantedSubj.includes(A.norm(s.name))) : null);
          if (!hit && !subject) { report.problems.push(`Class "${row.title}": subject mapping missing; not assigned to a random subject.`); continue; }
          const body = { ...row, importSource: 'allen', subjectId: hit?.subjectId || subject.id }; delete body.subject;
          const saved = await api(hit ? `/api/admin/lectures/${hit.id}` : '/api/admin/lectures', { method: hit ? 'PUT' : 'POST', body: JSON.stringify(body) });
          const id = hit?.id || saved.lecture?.id;
          if (id) { marks.lectures[id] = { sourceId: row.sourceId, localEdited: false }; await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ importSource: 'allen', workspace: { allenMarks: marks } }) }); }
          report[hit ? 'updated' : 'added']++;
        }
      }
      if (groups.notices?.length) {
        const data = await api('/api/admin/data'), seen = new Set(data.announcements.map(n => A.norm(n.title)));
        for (const row of groups.notices) {
          const title = A.scalar(row, ['title', 'subject']); if (!title || seen.has(A.norm(title))) continue;
          await api('/api/admin/announcements', { method: 'POST', body: JSON.stringify({ title, body: A.scalar(row, ['body', 'message', 'text']), active: true }) });
          seen.add(A.norm(title)); report.added++;
        }
      }
      if (groups.chapters?.length) {
        const data = await api('/api/admin/data'), seen = new Set(data.chapters.map(c => `${c.subjectId}|${A.norm(c.title)}`));
        const candidates = [];
        for (const row of groups.chapters) {
          if (Array.isArray(row.chapters)) candidates.push(...row.chapters.map(c => ({ ...c, subjectName: A.scalar(row, ['subjectName', 'name']) })));
          else candidates.push(row);
        }
        for (const row of candidates) {
          const title = A.scalar(row, ['chapterName', 'title', 'name']), subjectName = A.scalar(row, ['subjectName', 'subject']);
          const subject = data.subjects.find(s => A.norm(s.name) === A.norm(subjectName));
          if (!title || !subject) continue;
          const id = `${subject.id}|${A.norm(title)}`; if (seen.has(id)) continue;
          await api('/api/admin/chapters', { method: 'POST', body: JSON.stringify({ title, subjectId: subject.id }) }); seen.add(id); report.added++;
        }
      }
      for (const row of report.coverage.filter(r => !r.ok)) report.problems.push(`${row.path}: ${row.message}`);
      report.ok = !report.problems.length;
      report.partial = !report.ok && report.coverage.some(c => c.ok);
      if (report.ok) put('lastSync', Date.now());
      report.summary = `${report.added} added · ${report.updated} updated · ${report.skipped} protected or unchanged${report.ok ? '' : ` · ${report.problems.length} issue(s)`}`;
      log(report.summary, ctx);
      if (report.problems.length) log(report.problems[0], ctx);
      if (report.added || report.updated) await host.cloud?.sync?.({ quiet: true });
      return report;
    })().catch(error => { if (ctx.uid === scope()) log(`Sync stopped: ${error.message}`); return { ok: false, added: 0, updated: 0, reason: error.message }; }).finally(() => runs.delete(ctx.uid));
    runs.set(ctx.uid, task); return task;
  }
  async function auto(trigger) {
    try {
      hydrateFromCloud();
      if (!get('token') || get('problem')) return { ok: false, reason: 'not-connected' };
      const last = Math.max(get('lastAttempt', 0), get('lastPull', 0));
      if (Date.now() - last < (trigger === 'pull' ? 60000 : 900000) || Date.now() < get('pauseUntil', 0)) return { ok: false, reason: 'cooldown' };
      if (trigger === 'pull') put('lastPull', Date.now());
      const res = await run();
      if (res.added || res.updated) await host.refresh?.({ force: false });
      return res;
    } catch { return { ok: false, reason: 'silent' }; }
  }
  async function inspect(path, opts = {}) {
    if (/\/auth\//i.test(path)) return { status: 400, error: 'Authentication responses are private. Use the sign-in form instead.' };
    const method = String(opts.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
    const callOpts = {};
    if (method === 'POST' && opts.body !== undefined && opts.body !== '') {
      if (typeof opts.body === 'string') { try { callOpts.body = JSON.parse(opts.body); } catch { return { status: 400, error: 'POST body must be valid JSON.' }; } }
      else callOpts.body = opts.body;
    }
    const res = await authorized(method, path, callOpts);
    const body = bodyOf(res);
    const summary = body && typeof A.summarizePage === 'function' ? A.summarizePage(body) : null;
    const shown = body ? (summary ? { _widgets_summary: summary, ...A.redact(body, 0, true) } : A.redact(body, 0, true)) : null;
    return { ...res, headers: A.redact(res.headers), body: shown ? JSON.stringify(shown, null, 2) : String(res.body || '').slice(0, 8000) };
  }
  window.AllenSync = { BASE, ENDPOINTS, isAllowedUrl, bind: ctx => { host = { ...host, ...ctx }; hydrateFromCloud(); return window.AllenSync; }, hydrateFromCloud, status, toggles, setToggles, appendLog: log, deviceId, call, authorized, sendOtp, verifyOtp, signInForm, connectManually, fetchSyllabus, disconnect, forget, run, auto, inspect };
})();