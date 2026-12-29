'use strict';
/**
 * Accounts on the Node server.
 *
 * Supabase Auth decides who someone is; this file only keeps their local copy apart from
 * everyone else's. Each account has its own SQLite file (data/accounts/<id>.db) and its own
 * uploads folder (uploads/accounts/<id>/). The browser proves the account once with its Supabase
 * token, gets a signed local token back, and sends that with every request.
 */
const fs = require('fs');
const path = require('path');
const auth = require('./auth');
const main = require('./store');
const core = require('../public/js/account-core.js');
const fileConfig = require('../public/js/supabase-config.js');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAYS_30 = 30 * 24 * 3600;
const ACCOUNTS_DIR = path.join(path.dirname(main.DB_FILE), 'accounts');
// An isolated database (tests, a second installation) keeps its account files beside it.
const UPLOADS_DIR = process.env.ALLENC_DB ? path.join(ACCOUNTS_DIR, 'uploads') : path.join(main.uploadsDir, 'accounts');

let cached = null;
/** The environment wins over public/js/supabase-config.js; an empty variable turns the cloud off. */
function config() {
  if (cached) return cached;
  const env = process.env, first = (...values) => String(values.find((v) => v !== undefined) || '').trim();
  const url = first(env.SUPABASE_URL, fileConfig.url).replace(/\/+$/, '');
  let key = first(env.SUPABASE_PUBLISHABLE_KEY, env.SUPABASE_ANON_KEY, fileConfig.publishableKey);
  if (core.isSecretKey(key)) {
    console.error('\n  SUPABASE KEY REFUSED: that is a secret key. It would open every account to every visitor.\n  Use the publishable key (sb_publishable_…). Accounts are switched off until it is replaced.\n');
    key = '';
  }
  const enabled = /^https?:\/\/[^\s/]+$/i.test(url) && Boolean(key);
  cached = {
    enabled, url: enabled ? url : '', publishableKey: enabled ? key : '', bucket: fileConfig.bucket || 'allenc-media',
    defaultAccount: { accessCode: core.DEFAULT_CODE, email: first(env.ALLENC_OWNER_EMAIL, fileConfig.defaultAccount && fileConfig.defaultAccount.email) },
  };
  return cached;
}
/** What the browser loads as /js/supabase-config.js, so both sides always agree. */
const configScript = () => `window.ALLEN_SUPABASE = ${JSON.stringify(config()).replace(/</g, '\\u003c')};\n`;

/* ------------------------------------------------------------------ stores */

const open = new Map();
/** The library of one account. `who` fills a clean one the first time. */
function storeFor(uid, who = {}) {
  if (!UUID.test(uid)) throw Object.assign(new Error('Unknown account.'), { status: 401 });
  const id = uid.toLowerCase();
  let store = open.get(id);
  if (!store) {
    store = main.createStore({
      file: path.join(ACCOUNTS_DIR, `${id}.db`), uploads: path.join(UPLOADS_DIR, id),
      starter: () => core.fromPayload(core.blankPayload(who), false),
    });
    // Close libraries nobody has used for a while. Never a recent one: a request that is still
    // waiting for an AI answer will write to it again.
    if (open.size >= 200) for (const [other, entry] of open) if (Date.now() - entry.usedAt > 15 * 60000) { entry.close(); open.delete(other); }
  }
  store.usedAt = Date.now();
  open.set(id, store);
  return store;
}
const closeAll = () => { for (const store of open.values()) store.close(); open.clear(); };
/** Removes this server's copy of an account that its owner deleted. */
function forget(uid) {
  const store = open.get(uid);
  if (store) { store.close(); open.delete(uid); }
  for (const end of ['', '-wal', '-shm']) fs.rmSync(path.join(ACCOUNTS_DIR, `${uid}.db${end}`), { force: true });
  fs.rmSync(uploadsOf(uid), { recursive: true, force: true });
}
const uploadsOf = (uid) => path.join(UPLOADS_DIR, String(uid).toLowerCase());

/* ---------------------------------------------------------------- sessions */

function read(token) {
  const payload = config().enabled ? auth.verifyToken(token) : null;
  if (!payload || payload.role !== 'account' || !UUID.test(payload.uid || '')) return null;
  if (!open.has(payload.uid) && !fs.existsSync(path.join(ACCOUNTS_DIR, `${payload.uid}.db`))) return null;
  const cut = Number(storeFor(payload.uid).metaGet('signedOutBefore')) || 0;
  return payload.iat > cut ? { uid: payload.uid, email: payload.email || '' } : null;
}
/** API calls carry the token in a header, which another website cannot send for the user. */
const fromHeader = (req) => read(req.headers['x-allen-account']);
/** Pictures and videos cannot send a header, so /uploads/ also accepts the cookie. */
const fromCookie = (req) => read(auth.parseCookies(req.headers.cookie).acct);

const token = (account) => auth.signToken({ role: 'account', uid: account.uid, email: account.email, iat: Date.now() }, DAYS_30);
function cookie(value, req) {
  const https = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  return auth.serializeCookie('acct', value, { maxAge: value ? DAYS_30 : 0, ...(https ? { sameSite: 'None', secure: true, partitioned: true } : {}) });
}

async function ask(pathname, accessToken) {
  const { url, publishableKey } = config();
  let res;
  try {
    res = await fetch(url + pathname, { headers: { apikey: publishableKey, Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(12000) });
  } catch {
    throw Object.assign(new Error('Supabase could not be reached. Check the connection and try again.'), { status: 503 });
  }
  return { status: res.status, ok: res.ok, data: await res.json().catch(() => null) };
}
/** Supabase confirms the token itself, so no JWT secret is needed on this server. */
async function verify(accessToken) {
  if (typeof accessToken !== 'string' || accessToken.length < 20 || accessToken.length > 8192 || /\s/.test(accessToken)) throw Object.assign(new Error('Sign in again.'), { status: 401 });
  const res = await ask('/auth/v1/user', accessToken);
  if (!res.ok || !UUID.test(res.data?.id || '')) throw Object.assign(new Error('Sign in again.'), { status: res.status >= 500 ? 503 : 401 });
  const meta = res.data.user_metadata || {};
  return { uid: res.data.id.toLowerCase(), email: res.data.email || '', who: { name: meta.full_name || meta.name, email: res.data.email, grade: meta.grade, exam: meta.exam } };
}
/** Only the database can say who owns ALNC-2026. The browser's word is never enough. */
async function ownsDefault(accessToken, uid) {
  const res = await ask(`/rest/v1/workspaces?owner_id=eq.${uid}&select=is_default_owner`, accessToken);
  return res.ok && Array.isArray(res.data) && res.data[0]?.is_default_owner === true;
}

module.exports = { config, configScript, storeFor, forget, closeAll, uploadsOf, fromHeader, fromCookie, token, cookie, verify, ownsDefault };
