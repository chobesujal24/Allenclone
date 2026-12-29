'use strict';
/* A small in-memory Supabase for the tests: Auth, PostgREST and Storage over real HTTP.
 * It enforces the same rules as supabase/schema.sql (owner-only rows and files, revision counter,
 * reserved ALNC-2026 code, newest progress wins), so a client that asks for someone else's data
 * gets nothing back here either. `sql` stands for the SQL editor. */
const http = require('http');
const crypto = require('crypto');

module.exports = async function startSupabase({ confirmEmail = false, tables = true, bucket = true } = {}) {
  const state = { users: [], refresh: new Map(), tokens: new Map(), workspaces: [], user_progress: [], user_doubts: [], files: new Map(), log: [], down: false, tables, bucket, tokenLife: 3600, sizeLimit: 52428800 };
  const PUBLISHABLE = 'sb_publishable_test';
  const view = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, user_metadata: u.meta, identities: [{ id: u.id }] });
  function session(u) {
    const access = `at_${crypto.randomUUID()}`, refresh = `rt_${crypto.randomUUID()}`;
    state.tokens.set(access, { uid: u.id, until: Date.now() + state.tokenLife * 1000 });
    state.refresh.set(refresh, u.id);
    return { access_token: access, token_type: 'bearer', expires_in: state.tokenLife, refresh_token: refresh, user: view(u) };
  }
  const KEYS = { workspaces: ['owner_id'], user_progress: ['owner_id', 'kind', 'item_id'], user_doubts: ['owner_id', 'doubt_id'] };
  let clock = Date.now();
  const stamp = () => { clock = Math.max(clock + 1, Date.now()); return new Date(clock).toISOString().replace('Z', '+00:00'); };
  const guard = (row, old) => {
    row.revision = old ? old.revision + 1 : 1; row.updated_at = stamp(); row.owner_id = old ? old.owner_id : row.owner_id;
    row.is_default_owner = old ? old.is_default_owner : false;
    const code = String(row.access_code || '').toUpperCase();
    if ((code === 'ALNC-2026' && !row.is_default_owner) || (code && state.workspaces.some((w) => w.owner_id !== row.owner_id && String(w.access_code).toUpperCase() === code))) throw { status: 409, body: { code: '23505', message: 'duplicate key value violates unique constraint' } };
    return row;
  };

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks), url = new URL(req.url, 'http://x'), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization, apikey, content-type, prefer, x-upsert', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
      const send = (status, body, type = 'application/json') => { res.writeHead(status, { ...cors, 'Content-Type': type }); res.end(body === undefined ? '' : Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
      if (req.method === 'OPTIONS') return send(204);
      if (state.down) return req.socket.destroy();
      state.log.push(`${req.method} ${url.pathname}${url.search}`);
      try { handle(req, url, raw, send); } catch (error) { if (error.status) send(error.status, error.body); else { console.error(error); send(500, { message: String(error) }); } }
    });
  });
  function handle(req, url, raw, send) {
    if (req.headers.apikey !== PUBLISHABLE) return send(401, { message: 'Invalid API key' });
    const json = () => JSON.parse(raw.toString() || '{}'), path = url.pathname;
    const bearer = String(req.headers.authorization || '').replace(/^Bearer /, ''), held = state.tokens.get(bearer), uid = held && held.until > Date.now() ? held.uid : null;

    if (path === '/auth/v1/signup') {
      const { email, password, data } = json();
      if (state.users.some((u) => u.email === email.toLowerCase())) return confirmEmail ? send(200, { id: crypto.randomUUID(), email, identities: [] }) : send(422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' });
      if (String(password).length < 6) return send(422, { error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
      const u = { id: crypto.randomUUID(), email: email.toLowerCase(), password, meta: data || {}, confirmed: !confirmEmail };
      state.users.push(u);
      return send(200, confirmEmail ? { ...view(u), confirmation_sent_at: stamp() } : session(u));
    }
    if (path === '/auth/v1/token') {
      const body = json();
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const owner = state.users.find((u) => u.id === state.refresh.get(body.refresh_token));
        if (!owner) return send(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
        state.refresh.delete(body.refresh_token);
        return send(200, session(owner));
      }
      const u = state.users.find((x) => x.email === String(body.email).toLowerCase() && x.password === body.password);
      if (!u) return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      if (!u.confirmed) return send(400, { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' });
      return send(200, session(u));
    }
    if (path.startsWith('/auth/v1/')) {
      if (!uid) return send(401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' });
      const u = state.users.find((x) => x.id === uid);
      if (path === '/auth/v1/user' && req.method === 'PUT') { u.password = json().password; return send(200, view(u)); }
      if (path === '/auth/v1/user') return send(200, view(u));
      if (path === '/auth/v1/logout') { for (const [t, id] of state.refresh) if (id === uid && url.searchParams.get('scope') === 'global') state.refresh.delete(t); state.tokens.delete(bearer); return send(204); }
    }
    if (path.startsWith('/rest/v1/')) {
      const table = path.slice(9);
      if (bearer && !uid) return send(401, { code: 'PGRST303', message: 'JWT expired' });
      if (!state.tables) return send(404, { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache` });
      if (!uid) return send(401, { code: '42501', message: `permission denied for table ${table}` });
      if (table === 'rpc/delete_my_account') { state.users = state.users.filter((u) => u.id !== uid); for (const t of Object.keys(KEYS)) state[t] = state[t].filter((r) => r.owner_id !== uid); return send(204); }
      const q = url.searchParams, tests = [];
      for (const [k, v] of q) {
        if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(k)) continue;
        const [, op, value] = /^(\w+)\.([\s\S]*)$/.exec(v);
        tests.push((r) => (op === 'eq' ? String(r[k]) === value : op === 'gte' ? Date.parse(r[k]) >= Date.parse(value) : op === 'in' ? value.slice(1, -1).split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(r[k])) : false));
      }
      const visible = state[table].filter((r) => r.owner_id === uid), hits = visible.filter((r) => tests.every((t) => t(r))); // row level security
      const pick = (r) => Object.fromEntries((q.get('select') || Object.keys(r).join()).split(',').map((c) => [c, r[c]]));
      if (req.method === 'GET') { const from = Number(q.get('offset') || 0); return send(200, hits.sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at)).slice(from, from + Number(q.get('limit') || 1000)).map(pick)); }
      if (req.method === 'POST') {
        const rows = [].concat(json());
        if (rows.some((r) => (r.owner_id || uid) !== uid)) return send(403, { code: '42501', message: `new row violates row-level security policy for table "${table}"` });
        const out = rows.map((r) => {
          const old = state[table].find((x) => KEYS[table].every((k) => x[k] === r[k]));
          if (old && table === 'workspaces') throw { status: 409, body: { code: '23505', message: 'duplicate key value violates unique constraint "workspaces_owner_id_key"' } };
          if (old && Date.parse(r.client_updated_at) < Date.parse(old.client_updated_at)) return old;
          const next = table === 'workspaces' ? guard({ id: crypto.randomUUID(), ...r }, null) : { ...old, ...r, client_updated_at: new Date(Math.min(Date.parse(r.client_updated_at), Date.now())).toISOString(), updated_at: stamp() };
          if (old) Object.assign(old, next); else state[table].push(next);
          return next;
        });
        return /representation/.test(req.headers.prefer || '') ? send(201, out.map(pick)) : send(201);
      }
      if (req.method === 'PATCH') { const patch = json(); for (const r of hits) Object.assign(r, guard({ ...r, ...patch }, r)); return send(200, hits.map(pick)); }
      if (req.method === 'DELETE') { state[table] = state[table].filter((r) => !hits.includes(r)); return send(204); }
    }
    if (path.startsWith('/storage/v1/object')) {
      if (!uid) return send(400, { statusCode: '403', error: 'Unauthorized', message: 'jwt expired' });
      if (!state.bucket) return send(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
      if (path === '/storage/v1/object/list/allenc-media') { const { prefix } = json(); return send(200, prefix === uid ? [...state.files.keys()].filter((k) => k.startsWith(`${uid}/`)).map((k) => ({ name: k.slice(uid.length + 1) })) : []); }
      if (req.method === 'DELETE') { for (const p of json().prefixes) if (p.startsWith(`${uid}/`)) state.files.delete(p); return send(200, []); }
      const key = decodeURIComponent(path.replace(/^\/storage\/v1\/object\/(authenticated\/)?allenc-media\//, ''));
      if (!key.startsWith(`${uid}/`)) return send(400, req.method === 'POST' ? { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } : { statusCode: '404', error: 'not_found', message: 'Object not found' });
      if (req.method === 'POST') { if (raw.length > state.sizeLimit) return send(400, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' }); state.files.set(key, { bytes: raw, type: req.headers['content-type'] }); return send(200, { Key: key }); }
      const file = state.files.get(key);
      return file ? send(200, file.bytes, file.type) : send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    }
    return send(404, { message: `No route for ${req.method} ${path}` });
  }
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    url: base, key: PUBLISHABLE, state,
    sql: {
      addUser(email, password, meta = {}) { const u = { id: crypto.randomUUID(), email, password, meta, confirmed: true }; state.users.push(u); return u.id; },
      /** public.claim_default_account(email) */
      claim(email) {
        const u = state.users.find((x) => x.email === email), row = state.workspaces.find((w) => w.owner_id === u.id);
        if (row) Object.assign(row, { payload: row.is_default_owner ? row.payload : {}, is_default_owner: true, access_code: 'ALNC-2026', revision: row.revision + 1, updated_at: stamp() });
        else state.workspaces.push({ id: crypto.randomUUID(), owner_id: u.id, access_code: 'ALNC-2026', is_default_owner: true, profile_name: 'Sujal Chobe', payload: {}, revision: 1, updated_at: stamp() });
      },
    },
    close: () => new Promise((done) => { server.closeAllConnections?.(); server.close(done); }),
  };
};
