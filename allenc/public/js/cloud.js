/* Sync client for the web app and the Android app. Loaded before app.js and admin.js.
 *
 * It talks to Supabase with plain fetch calls: Auth (/auth/v1), PostgREST (/rest/v1) and Storage
 * (/storage/v1), always as the signed-in user. The app itself never waits for it: every screen
 * reads and writes the local SQLite copy (server.js or native.js), and this file then brings the
 * local copy and the cloud together:
 *
 *   library   one document with a revision number. A save only goes through if nobody else saved
 *             since; otherwise both sides' edits are combined first (AllenAccount.merge3).
 *   progress  one row per lecture or practice list; the newest wins.
 *   doubts    one row per doubt; the newest wins.
 *   files     /uploads/ files are copied to the account's private folder and back.
 *
 * Without a URL and key in supabase-config.js it does nothing at all.
 */
(function () {
  'use strict';
  const cfg = window.ALLEN_SUPABASE || {}, core = window.AllenAccount, native = !!window.ALLEN_NATIVE;
  const url = String(cfg.url || '').replace(/\/+$/, ''), bucket = cfg.bucket || 'allenc-media';
  const enabled = Boolean(core && url && cfg.publishableKey && !core.isSecretKey(cfg.publishableKey));
  if (core && core.isSecretKey(cfg.publishableKey) && window.console) console.error('supabase-config.js holds a secret key. Accounts stay off until it is replaced with the publishable key.');

  /* ------------------------------------------------------------ storage */
  const memory = new Map();
  const kv = { // `memory` steps in when the browser's storage is full or blocked
    get(key) { if (memory.has(key)) return memory.get(key); try { return native ? window.__nativeKV.get(key) : localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { if (native) window.__nativeKV.set(key, value); else if (value === '') localStorage.removeItem(key); else localStorage.setItem(key, value); memory.delete(key); } catch { memory.set(key, value); } },
  };
  const read = (key, fallback) => { try { return JSON.parse(kv.get(key) || 'null') ?? fallback; } catch { return fallback; } };
  const write = (key, value) => kv.set(key, JSON.stringify(value));
  const SESSION = 'allenc.cloud.session', LOCAL = 'allenc.cloud.local', CODES = 'allenc.cloud.codes';
  let session = enabled ? read(SESSION, null) : null;
  const uid = () => session.user.id;
  let running = null, queued = null, copying = null, timer = 0, due = 0, tries = 0; // see "scheduler"
  const mine = name => `allenc.cloud.${name}.${uid()}`;

  /* -------------------------------------------------------------- status */
  const TEXT = {
    off: '', out: '', idle: 'Saved on this device', syncing: 'Syncing…', synced: 'Synced', offline: 'Offline — saved locally, will sync when online',
    setup: 'Saved on this device. Run supabase/schema.sql to start syncing.', error: 'Saved locally. Sync will try again shortly.',
  };
  const listeners = new Set();
  let status = { state: enabled ? (session ? 'idle' : 'out') : 'off', at: 0, detail: '' };
  const emit = (type, detail) => listeners.forEach(fn => { try { fn(type, detail); } catch (error) { if (window.console) console.error(error); } });
  function show(state, detail = '') {
    const changed = state !== status.state || detail !== status.detail;
    status = { state, detail, at: state === 'synced' ? Date.now() : status.at };
    if (changed || state === 'synced') emit('status', { ...status, text: TEXT[state] });
  }

  /* ---------------------------------------------------------------- http */
  class CloudError extends Error { constructor(message, code, state) { super(message); this.status = code; this.code = state || ''; } }
  const live = new Set(); // requests under way
  let stopping = false;
  async function http(path, { method = 'GET', body, headers = {}, token: bearer, blob = false, wait = 20000 } = {}) {
    if (stopping) throw new CloudError('Stopped.', 0, 'offline');
    const control = new AbortController(), limit = setTimeout(() => control.abort(), wait);
    live.add(control);
    try {
      let res;
      try {
        res = await fetch(url + path, { method, cache: 'no-store', signal: control.signal, body, headers: { apikey: cfg.publishableKey, ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), ...headers } });
        if (res.ok && blob) return await res.blob();
      } catch { throw new CloudError('Supabase could not be reached. Check your connection.', 0, 'offline'); }
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new CloudError(data?.msg || data?.message || data?.error_description || data?.error || `Supabase answered ${res.status}.`, res.status, String(data?.error_code || data?.code || data?.error || ''));
      return data;
    } finally { clearTimeout(limit); live.delete(control); }
  }
  /** Ends every sync step before the account changes. Work that belongs to one person must never
      finish under another person's name. */
  async function settle() {
    stopping = true; clearTimeout(timer); due = 0;
    live.forEach(control => control.abort());
    while (running || queued || copying) await Promise.allSettled([running, queued, copying]);
  }

  /* ------------------------------------------------------------- session */
  function keep(data) {
    const user = data.user || session?.user || {};
    // Counted on this device's own clock, so a phone with the wrong time still refreshes correctly.
    session = { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600), user: { id: user.id, email: user.email || '', meta: user.user_metadata || user.meta || {} } };
    write(SESSION, session);
  }
  function forget() { session = null; kv.set(SESSION, ''); kv.set(LOCAL, ''); seen.reset(); }
  let refreshing = null;
  async function refresh() {
    const work = async () => {
      const latest = read(SESSION, null); // another tab may have renewed it already
      if (!native && latest?.user?.id !== uid()) { location.reload(); throw new CloudError('Another account was opened in a different tab.', 0, 'offline'); }
      if (latest && session && latest.user?.id === uid() && latest.refresh_token !== session.refresh_token) {
        session = latest;
        if (latest.expires_at - 60 > Date.now() / 1000) return latest.access_token;
      }
      try { keep(await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) })); }
      catch (error) {
        // Only a definite "no" ends the session. Being offline or a busy server never logs anyone out.
        if ([400, 401, 403].includes(error.status)) { await local('/api/session', 'DELETE').catch(() => {}); forget(); show('out'); emit('signedout', { message: 'Your session ended. Sign in again.' }); throw new CloudError('Your session ended. Sign in again.', 401, 'signed_out'); }
        throw error;
      }
      return session.access_token;
    };
    return navigator.locks?.request ? navigator.locks.request('allenc-refresh', work) : work();
  }
  async function token(force) {
    if (!session) throw new CloudError('Sign in to your account.', 401, 'signed_out');
    if (!force && session.expires_at - 60 > Date.now() / 1000) return session.access_token;
    refreshing = refreshing || refresh().finally(() => { refreshing = null; });
    return refreshing;
  }
  async function authed(path, options = {}) {
    try { return await http(path, { ...options, token: await token() }); }
    catch (error) {
      if (error.code === 'signed_out' || !(error.status === 401 || /jwt expired|exp.*claim/i.test(error.message))) throw error;
      return http(path, { ...options, token: await token(true) });
    }
  }
  const rest = (path, method = 'GET', body, prefer) => authed(`/rest/v1/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body, (key, v) => (typeof v === 'string' ? v.replace(/\u0000/g, '') : v)), headers: prefer ? { Prefer: prefer } : {} });
  async function restAll(path) {
    const out = [];
    for (let from = 0; from < 20000; from += 1000) { const page = await rest(`${path}&limit=1000&offset=${from}`); out.push(...page); if (page.length < 1000) break; }
    return out;
  }

  /* ------------------------------------------------- this device's copy */
  let pin = ''; // proof that the admin PIN was entered; forgotten when the page closes
  function headers() {
    // Another tab may have signed in as someone else since: never use their copy from here.
    const saved = enabled && !native && session ? read(LOCAL, null) : null;
    return saved?.token && saved.uid === uid() ? { 'X-Allen-Account': saved.token, ...(pin ? { 'X-Allen-Pin': pin } : {}) } : {};
  }
  async function local(path, method = 'GET', body) {
    if (native) return window.__nativeRequest(path, { method, body });
    let res;
    try { res = await fetch(path, { method, credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', ...headers() }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw new CloudError('The app server could not be reached.', 0, 'offline'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new CloudError(data.error || 'Something went wrong.', res.status, 'local');
    return data;
  }
  async function openLocal() {
    const access = await token(), meta = session.user.meta || {};
    const res = await local('/api/cloud/session', 'POST', native ? { user: { id: uid(), email: session.user.email, who: { name: meta.full_name, email: session.user.email, grade: meta.grade, exam: meta.exam } } } : { access_token: access });
    if (!native) write(LOCAL, { uid: uid(), token: res.token });
    return res.account;
  }
  /** Makes sure the local copy belongs to the signed-in account. Needs no network once it does. */
  async function start() {
    if (!enabled) return null;
    await adoptRedirect();
    if (!session) return null;
    const now = await local('/api/session').catch(() => null);
    if (now?.account?.id === uid()) return now.account;
    return openLocal();
  }

  /* ------------------------------------------------------------- sign in */
  const FRIENDLY = {
    invalid_credentials: 'Email or password is incorrect.', email_not_confirmed: 'Confirm your email first: open the link we sent you, then sign in.',
    user_already_exists: 'An account with this email already exists. Sign in instead.', email_exists: 'An account with this email already exists. Sign in instead.',
    over_email_send_rate_limit: 'Supabase has sent its limit of emails for now. Try again in an hour.', over_request_rate_limit: 'Too many attempts. Wait a minute and try again.',
    email_address_not_authorized: 'This Supabase project can only email its own team. The owner needs to add SMTP or turn off “Confirm email”.',
    signup_disabled: 'New accounts are switched off in this Supabase project.', email_address_invalid: 'Enter a real email address.', user_banned: 'This account has been suspended.',
  };
  const friendly = error => Object.assign(new CloudError(FRIENDLY[error.code] || error.message, error.status, error.code));
  function remember(code) { if (code && session) { const all = read(CODES, {}); all[String(code).toUpperCase()] = session.user.email; write(CODES, all); } }
  /** The email behind an access code: from the config for ALNC-2026, or from an earlier sign-in here. */
  function emailFor(code) {
    const key = String(code || '').trim().toUpperCase();
    return (key === core.DEFAULT_CODE && cfg.defaultAccount?.email) || read(CODES, {})[key] || '';
  }
  async function enter(data) {
    await settle();
    try { seen.reset(); filesDue = true; keep(data); await openLocal(); } finally { stopping = false; }
    await Promise.race([sync(), new Promise(done => { setTimeout(done, 15000); })]); // show the newest library first
    return local('/api/session').then(s => s.account);
  }
  async function signIn({ login, email, password }) {
    const name = String(login || '').trim(), byCode = !name.includes('@'), address = byCode ? String(email || '').trim() || emailFor(name) : name;
    if (!name) throw new CloudError('Enter your email or access code.', 400);
    if (!address) throw new CloudError('Enter the email of this account once. After that the code works by itself on this device.', 400, 'needs_email');
    if (!password) throw new CloudError('Enter your password.', 400);
    const data = await http('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: address, password }) }).catch(error => { throw friendly(error); });
    const account = await enter(data);
    return { account, unclaimed: byCode && core.isDefaultCode(name) && !account.isDefault };
  }
  async function signUp({ name, email, password, grade, exam }) {
    const back = native ? '' : `?redirect_to=${encodeURIComponent(`${location.origin}/`)}`;
    const data = await http(`/auth/v1/signup${back}`, { method: 'POST', body: JSON.stringify({ email, password, data: { full_name: name, grade, exam } }) }).catch(error => { throw friendly(error); });
    if (data.access_token) return { account: await enter(data), confirm: false };
    // With "Confirm email" on, Supabase answers the same way for a known address, but without identities.
    const user = data.user || data;
    if (Array.isArray(user.identities) && !user.identities.length) throw friendly(new CloudError('', 422, 'user_already_exists'));
    return { account: null, confirm: true };
  }
  const resend = email => http('/auth/v1/resend', { method: 'POST', body: JSON.stringify({ type: 'signup', email }) }).catch(error => { throw friendly(error); });
  const changePassword = password => authed('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password }) }).catch(error => { throw friendly(error); });
  async function signOut({ everywhere = false } = {}) {
    if (session) {
      await Promise.race([navigator.onLine === false ? null : sync(), new Promise(done => { setTimeout(done, 4000); })]).catch(() => {});
      await settle(); stopping = false;
      if (!session) return;
      const access = await token().catch(() => '');
      if (access) await http(`/auth/v1/logout?scope=${everywhere ? 'global' : 'local'}`, { method: 'POST', token: access, wait: 6000 }).catch(() => {});
    }
    await local(everywhere ? '/api/session/revoke' : '/api/session', everywhere ? 'POST' : 'DELETE', everywhere ? {} : undefined).catch(() => {});
    forget(); pin = ''; show('out');
  }
  async function deleteAccount() {
    await settle(); stopping = false;
    for (let page = 0; page < 20; page += 1) { // the list comes in pages of 1000
      const files = await authed(`/storage/v1/object/list/${bucket}`, { method: 'POST', body: JSON.stringify({ prefix: uid(), limit: 1000 }) }).catch(() => []);
      if (!files.length || !await authed(`/storage/v1/object/${bucket}`, { method: 'DELETE', body: JSON.stringify({ prefixes: files.map(f => `${uid()}/${f.name}`) }) }).catch(() => null)) break;
    }
    await rest('rpc/delete_my_account', 'POST', {});
    const id = uid();
    try { window.AllenSync?.forget?.(id); } catch { /* ALLEN Sync is optional */ }
    await local('/api/cloud/forget', 'POST', {}).catch(() => {}); // last: it also wipes the phone's key-value rows
    if (!native) try { Object.keys(localStorage).filter(k => (k.startsWith('allenc.') && k.endsWith(`.${id}`)) || k.startsWith(`allen.auth.${id}.`)).forEach(k => localStorage.removeItem(k)); } catch { /* storage blocked */ }
    forget(); show('out');
  }
  /** The confirmation email returns here with the new session in the address. */
  async function adoptRedirect() {
    const at = new URLSearchParams((location.hash || '').replace(/^#\/?/, ''));
    if (!at.get('access_token') && !at.get('error_description')) return;
    history.replaceState(null, '', `${location.pathname}#/home`);
    if (at.get('error_description')) { emit('notice', { message: at.get('error_description') }); return; }
    if (session) return; // a link never swaps the account of someone who is already signed in
    const access = at.get('access_token'), user = await http('/auth/v1/user', { token: access }).catch(() => null);
    if (user?.id) keep({ access_token: access, refresh_token: at.get('refresh_token'), expires_in: at.get('expires_in'), user });
  }

  /* ---------------------------------------------------------------- sync */
  const ms = value => { const t = Date.parse(value || ''); return Number.isFinite(t) ? t : 0; }, iso = value => new Date(value).toISOString();
  // What the cloud is known to hold, so only newer local rows are sent.
  const seen = { progress: new Map(), doubts: new Map(), cursor: {}, skip: new Set(), misses: new Map(), reset() { this.progress.clear(); this.doubts.clear(); this.cursor = {}; this.skip.clear(); this.misses.clear(); } };
  const nameOf = payload => core.text(payload.settings.workspace.name, 60) || null;

  let filesDue = true; // files are only compared when the library or a doubt changed
  async function syncLibrary() {
    let changed = false;
    for (let turn = 0; turn < 8; turn += 1) {
      let here = await local('/api/cloud/check');
      if (here.account !== uid()) { await openLocal(); continue; } // this copy belongs to someone else
      const [row] = await rest(`workspaces?owner_id=eq.${uid()}&select=revision,access_code,is_default_owner`);
      const settled = row && row.revision === here.revision && row.is_default_owner === here.isDefault;
      if (settled && !here.dirty) { remember(row.access_code); return changed; } // the usual case, a few hundred bytes
      here = await local('/api/cloud/state'); filesDue = true;
      if (!row) {
        const made = await rest('workspaces?select=revision', 'POST', { owner_id: uid(), access_code: here.code, profile_name: nameOf(here.payload), payload: here.payload }, 'return=representation').catch(async error => {
          if (error.code !== '23505') throw error;
          const [other] = await rest(`workspaces?owner_id=eq.${uid()}&select=revision`); // another device got there first
          if (!other) await local('/api/cloud/state', 'POST', { code: core.newCode() }); // or the code is taken
          return null;
        });
        if (made) { await local('/api/cloud/state', 'POST', { base: here.payload, revision: made[0].revision }); remember(here.code); return changed; }
        continue;
      }
      remember(row.access_code);
      if (settled) {
        if (!here.dirty) return changed;
        const saved = await rest(`workspaces?owner_id=eq.${uid()}&revision=eq.${row.revision}&select=revision`, 'PATCH', { payload: here.payload, profile_name: nameOf(here.payload), access_code: here.code }, 'return=representation').catch(async error => {
          if (error.code !== '23505') throw error;
          await local('/api/cloud/state', 'POST', { code: row.access_code || core.newCode() });
          emit('notice', { message: 'That account code is already taken, so your previous code was kept.' });
          changed = true;
          return [];
        });
        if (saved.length) { await local('/api/cloud/state', 'POST', { base: here.payload, revision: saved[0].revision }); return changed; }
        continue; // someone saved in between: look again and combine
      }
      const [full] = await rest(`workspaces?owner_id=eq.${uid()}&select=revision,payload,is_default_owner`), theirs = full.payload;
      if (core.isEmptyPayload(theirs)) {
        // A new default account: this device supplies the pre-seeded library.
        if (full.is_default_owner) { await local('/api/cloud/seed', 'POST', native ? {} : { access_token: await token() }); changed = true; }
        await local('/api/cloud/state', 'POST', { base: {}, revision: full.revision });
        continue;
      }
      const unclean = core.holdsKeys(theirs); // uploaded by 1.7.11 or earlier: replaced by a copy without AI keys
      const both = here.dirty; // also before the first sync ever succeeded here
      const taken = await local('/api/cloud/state', 'POST', { payload: both ? core.merge3(here.base, here.payload, theirs) : theirs, base: both || unclean ? theirs : true, revision: full.revision, isDefault: full.is_default_owner, expect: here.mark }).catch(error => { if (error.status !== 409) throw error; return null; });
      if (!taken) continue; // saved here in the meantime: read again, so that edit is combined too
      changed = true;
      if (!both && !unclean) return changed;
    }
    return changed;
  }

  const since = name => (seen.cursor[name] ? `&updated_at=gte.${encodeURIComponent(iso(ms(seen.cursor[name]) - 5000))}` : '');
  const gone = () => read(mine('gone'), { lecture: {}, doubt: {} });
  const upsert = (table, keys, list) => rest(`${table}?on_conflict=${keys}`, 'POST', list, 'resolution=merge-duplicates,return=minimal');

  /* Practice lists live in this device's key-value store under allenc.<name>.<account id>. */
  const LISTS = ['attempts', 'mistakes', 'scores', 'saved', 'leaves', 'boards', 'wellbeing-log', 'personal-override', 'course', 'allen-session'];
  async function syncProgress() {
    const rows = await restAll(`user_progress?owner_id=eq.${uid()}&select=kind,item_id,data,deleted,client_updated_at,updated_at&order=updated_at.asc${since('progress')}`);
    const here = new Map((await local('/api/cloud/progress')).progress.map(r => [r.lectureId, r])), times = read(mine('times'), {}), removedHere = gone();
    const entries = [], removed = [], send = [];
    let changed = false;
    for (const row of rows) {
      const at = ms(row.client_updated_at), key = `${row.kind}|${row.item_id}`, own = here.get(row.item_id);
      seen.progress.set(key, at); seen.cursor.progress = row.updated_at;
      if (row.kind === 'lecture') {
        if (row.deleted) { if (own && ms(own.updatedAt) <= at) removed.push(row.item_id); }
        else if (!(removedHere.lecture[row.item_id] > at) && (!own || ms(own.updatedAt) < at)) entries.push({ lectureId: row.item_id, percent: row.data.percent, seconds: row.data.seconds, updatedAt: iso(at) });
      } else if (LISTS.includes(row.item_id)) {
        const slot = `allenc.${row.item_id}.${uid()}`, value = read(slot, null);
        if (row.item_id === 'attempts') {
          const joined = core.mergeAttempts(row.data?.value, value);
          if (!core.same(joined, value)) { write(slot, joined); changed = true; }
          times.attempts = joined.length > (row.data?.value || []).length ? Math.max(Date.now(), at + 1) : at;
        } else if (!times[row.item_id] || times[row.item_id] < at) { const theirs = row.data?.value ?? null; if (!core.same(value, theirs)) { write(slot, theirs); changed = true; } times[row.item_id] = at; }
      }
    }
    for (const name of LISTS) if (!times[name] && read(`allenc.${name}.${uid()}`, null) !== null) times[name] = Date.now(); // from before accounts
    write(mine('times'), times);
    if (entries.length || removed.length) { await local('/api/cloud/progress', 'POST', { entries, removed }); dropSnapshot(removed); changed = true; }

    for (const e of entries) here.set(e.lectureId, e);
    for (const id of removed) here.delete(id);
    const row = (kind, item_id, data, at, deleted = false) => { if (!(at <= (seen.progress.get(`${kind}|${item_id}`) ?? -1))) send.push({ owner_id: uid(), kind, item_id, data, deleted, client_updated_at: iso(at) }); };
    for (const [id, at] of Object.entries(removedHere.lecture)) if (!here.has(id)) row('lecture', id, {}, at, true);
    for (const r of here.values()) row('lecture', r.lectureId, { percent: r.percent, seconds: r.seconds }, ms(r.updatedAt) || 1);
    for (const name of LISTS) if (times[name]) row('state', name, { value: read(`allenc.${name}.${uid()}`, null) }, times[name]);
    for (let i = 0; i < send.length; i += 200) await upsert('user_progress', 'owner_id,kind,item_id', send.slice(i, i + 200));
    for (const r of send) seen.progress.set(`${r.kind}|${r.item_id}`, ms(r.client_updated_at));
    if (Object.keys(removedHere.lecture).length) write(mine('gone'), { ...gone(), lecture: {} });
    return changed;
  }
  /** The app also keeps a snapshot for instant start; a cleared row must not come back from it. */
  function dropSnapshot(ids) {
    if (!ids.length) return;
    const slot = `allenc.progress.${uid()}`, snapshot = read(slot, null);
    if (snapshot) { ids.forEach(id => { delete snapshot[id]; if (snapshot.__last === id) delete snapshot.__last; }); write(slot, snapshot); }
  }

  async function syncDoubts() {
    const rows = await restAll(`user_doubts?owner_id=eq.${uid()}&select=doubt_id,deleted,client_updated_at,updated_at&order=updated_at.asc${since('doubts')}`);
    const here = new Map((await local('/api/cloud/doubts/index')).doubts.map(d => [d.id, d])), removedHere = gone(), want = [], removed = [];
    for (const r of rows) {
      const at = ms(r.client_updated_at), own = here.get(r.doubt_id);
      seen.doubts.set(r.doubt_id, at); seen.cursor.doubts = r.updated_at;
      if (r.deleted) { if (own && ms(own.updatedAt) <= at) removed.push(r.doubt_id); }
      else if (!removedHere.doubt[r.doubt_id] && (!own || ms(own.updatedAt) < at)) want.push(r.doubt_id);
    }
    const fetched = [];
    for (let i = 0; i < want.length; i += 40) fetched.push(...(await rest(`user_doubts?owner_id=eq.${uid()}&doubt_id=in.(${want.slice(i, i + 40).map(id => encodeURIComponent(`"${id}"`)).join(',')})&select=data`)).map(r => r.data));
    if (fetched.length || removed.length) await local('/api/cloud/doubts', 'POST', { doubts: fetched, removed });
    for (const d of fetched) here.set(d.id, d);
    for (const id of removed) here.delete(id);
    const newer = new Set([...here.values()].filter(d => !((ms(d.updatedAt) || 1) <= (seen.doubts.get(d.id) ?? -1))).map(d => d.id)), send = [];
    if (newer.size) for (const d of (await local('/api/cloud/doubts')).doubts.filter(x => newer.has(x.id))) send.push({ owner_id: uid(), doubt_id: d.id, status: d.status || 'answered', data: d, deleted: false, client_updated_at: iso(ms(d.updatedAt) || 1) });
    for (const [id, at] of Object.entries(removedHere.doubt)) if (!here.has(id)) send.push({ owner_id: uid(), doubt_id: id, status: 'deleted', data: {}, deleted: true, client_updated_at: iso(at) });
    for (let i = 0; i < send.length; i += 20) await upsert('user_doubts', 'owner_id,doubt_id', send.slice(i, i + 20));
    for (const r of send) seen.doubts.set(r.doubt_id, ms(r.client_updated_at));
    if (Object.keys(removedHere.doubt).length) write(mine('gone'), { ...gone(), doubt: {} });
    if (fetched.length || send.length) filesDue = true;
    return Boolean(fetched.length || removed.length);
  }

  /* --------------------------------------------------------------- files */
  const base64 = blob => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1] || ''); r.onerror = () => reject(new CloudError('Could not read a file.', 0)); r.readAsDataURL(blob); });
  async function keepFile(name, blob) {
    if (!native) {
      const res = await fetch(`/api/cloud/media/${name}`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', ...headers() }, body: blob });
      if (!res.ok) throw new CloudError('Could not store a file on this device.', res.status, 'local');
      return;
    }
    const step = 1.5 * 1024 * 1024; // a whole video at once would not fit through the Android bridge
    for (let at = 0; at < blob.size; at += step) {
      const res = JSON.parse(window.AllenNative.writeUpload(name, await base64(blob.slice(at, at + step)), at === 0, at + step >= blob.size) || '{}');
      if (res.error) throw new CloudError(res.error, 0, 'local');
    }
    await local('/api/cloud/media', 'POST', { name });
  }
  function syncFiles() { copying = copying || copyFiles().catch(error => { if (error.code === 'offline') filesDue = true; return false; }).finally(() => { copying = null; }); return copying; }
  async function copyFiles() {
    if (native && typeof window.AllenNative?.writeUpload !== 'function') return false;
    if (!filesDue) return false;
    filesDue = false;
    const wanted = core.filesIn([(await local('/api/cloud/state')).payload, (await local('/api/cloud/doubts')).doubts]).filter(name => !seen.skip.has(name));
    const have = new Set((await local('/api/cloud/media')).files.map(f => f.name));
    let sent = new Set(read(mine('files'), [])), got = false;
    const folder = `${bucket}/${uid()}`, order = name => (/\.(png|jpe?g|webp|gif)$/i.test(name) ? 0 : /\.pdf$/i.test(name) ? 1 : 2);
    if (wanted.some(name => have.has(name) && !sent.has(name))) {
      const there = await authed(`/storage/v1/object/list/${bucket}`, { method: 'POST', body: JSON.stringify({ prefix: uid(), limit: 1000 }) });
      sent = new Set([...sent, ...there.map(f => f.name)]);
    }
    for (const name of wanted.sort((a, b) => order(a) - order(b))) {
      try {
        if (have.has(name) && !sent.has(name)) {
          const file = await fetch(`/uploads/${name}`, { credentials: 'same-origin' });
          if (!file.ok) { seen.skip.add(name); continue; }
          const blob = await file.blob();
          await authed(`/storage/v1/object/${folder}/${name}`, { method: 'POST', body: blob, headers: { 'Content-Type': blob.type || 'application/octet-stream', 'x-upsert': 'true' }, wait: 180000 });
          sent.add(name);
        } else if (!have.has(name)) {
          await keepFile(name, await authed(`/storage/v1/object/authenticated/${folder}/${name}`, { blob: true, wait: 180000 }));
          sent.add(name); got = true;
        }
      } catch (error) {
        if (error.code === 'offline' || error.code === 'signed_out') { filesDue = true; break; }
        // The library can arrive before the other device has finished uploading, so a missing file is
        // looked for again on the next few checks. A refused one waits for the next start.
        const misses = have.has(name) ? 99 : (seen.misses.get(name) || 0) + 1;
        seen.misses.set(name, misses);
        if (misses < 15) filesDue = true; else seen.skip.add(name);
        if (error.status === 413 || /exceeded|too large|mime/i.test(error.message)) emit('notice', { message: 'One file is too large to sync, so it stays on this device.' });
      }
    }
    write(mine('files'), [...sent]);
    return got;
  }

  /* ----------------------------------------------------------- scheduler */
  async function run(quiet) {
    if (!quiet || status.state === 'idle') show('syncing');
    try {
      const library = await syncLibrary(), progress = await syncProgress(), doubts = await syncDoubts();
      tries = 0; show('synced');
      if (library || progress || doubts) emit('change', { library, progress, doubts });
      // Files follow in the background; a missing bucket never holds up the rest.
      syncFiles().then(got => { if (got) emit('change', { files: true }); });
      return true;
    } catch (error) {
      if (error.code === 'signed_out' || !session || stopping) return false;
      const missing = /^(PGRST20[25]|42P01)$/.test(error.code);
      show(error.code === 'offline' ? 'offline' : missing ? 'setup' : 'error', error.code === 'offline' || missing ? '' : error.message);
      tries += 1; soon(Math.min(300000, 15000 * 2 ** Math.min(tries, 5)));
      return false;
    }
  }
  function sync({ quiet = false } = {}) {
    if (!enabled || !session || stopping) return Promise.resolve(false);
    // A run already under way may have read the library before the latest edit, so one more follows
    // it, and whoever asked waits for that one.
    if (running) { queued = queued || running.then(() => { queued = null; return sync({ quiet }); }); return queued; }
    clearTimeout(timer); due = 0;
    running = run(quiet).finally(() => { running = null; });
    return running;
  }
  function soon(delay = 400) {
    if (!enabled || !session || stopping) return;
    const at = Date.now() + delay;
    if (due && due <= at) return; // something earlier is already planned
    clearTimeout(timer); due = at;
    timer = setTimeout(() => { due = 0; sync({ quiet: true }); }, delay);
  }

  /** Called after every successful local write, so nothing has to remember to sync. */
  function wrote(path, options, result) {
    const method = String(options?.method || 'GET').toUpperCase();
    if (!enabled || !session || method === 'GET' || path.startsWith('/api/cloud/') || path.startsWith('/api/session') || /\/(login|logout|pin|backup|test|models)$/.test(path)) return;
    let body = {}; try { body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body || {}; } catch { /* not JSON */ }
    const doubt = /^\/api\/admin\/doubts\/([\w-]+)$/.exec(path), now = Date.now(), dead = gone();
    if (doubt && method === 'DELETE') { dead.doubt[doubt[1]] = now; write(mine('gone'), dead); }
    if (path === '/api/admin/reset' && body.target === 'doubts') { for (const id of seen.doubts.keys()) dead.doubt[id] = now; write(mine('gone'), dead); }
    if (path === '/api/admin/reset' && body.target === 'progress') {
      const ids = body.lectureId ? [body.lectureId] : [...seen.progress.keys()].filter(k => k.startsWith('lecture|')).map(k => k.slice(8));
      ids.forEach(id => { dead.lecture[id] = now; });
      write(mine('gone'), dead); dropSnapshot(body.lectureId ? ids : Object.keys(read(`allenc.progress.${uid()}`, {})));
    }
    if (path === '/api/admin/uploads' && method === 'DELETE' && Array.isArray(body.names)) {
      write(mine('files'), read(mine('files'), []).filter(name => !body.names.includes(name)));
      authed(`/storage/v1/object/${bucket}`, { method: 'DELETE', body: JSON.stringify({ prefixes: body.names.map(name => `${uid()}/${name}`) }) }).catch(() => {});
    }
    if (navigator.onLine === false) show('offline');
    soon(path === '/api/progress' ? 5000 : 350); // a playing video reports every few seconds
    return result;
  }
  /** A practice list changed on this device. */
  function touch(name) {
    if (!enabled || !session || !LISTS.includes(name)) return;
    const times = read(mine('times'), {}); times[name] = Math.max(Date.now(), (times[name] || 0) + 1); write(mine('times'), times); soon(5000); // answers come in bursts
  }

  if (enabled) {
    const wake = () => { if (session && document.visibilityState !== 'hidden') sync({ quiet: true }); };
    window.addEventListener('online', wake);
    window.addEventListener('offline', () => { if (session) show('offline'); });
    // Signing in or out in another tab: start this one again as the same person.
    window.addEventListener('storage', event => { if (event.key === SESSION && read(SESSION, null)?.user?.id !== session?.user?.id) location.reload(); });
    document.addEventListener('visibilitychange', wake);
    // Another device's edits arrive within this many seconds while the app is open.
    setInterval(() => { if (session && document.visibilityState !== 'hidden' && navigator.onLine !== false && !running && !due) sync({ quiet: true }); }, 20000);
  }

  window.AllenCloud = {
    enabled, start, openLocal, sync, wrote, touch, headers, signIn, signUp, signOut, resend, changePassword, deleteAccount, emailFor,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get signedIn() { return Boolean(session); }, get user() { return session ? session.user : null; },
    status: () => ({ ...status, text: TEXT[status.state] }), setPin(value) { pin = value || ''; }, filesDone: () => copying || Promise.resolve(false),
  };
})();
