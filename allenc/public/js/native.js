/* ALLEN · on-device backend.
 *
 * In the Android app there is no Node server: this script implements the very
 * same /api/* endpoints the web app already talks to, backed by SQLite through
 * the AllenNative bridge (see android/.../Bridge.java).
 *
 * Loaded before app.js / admin.js. In a browser (normal `npm start`) the bridge
 * is missing and this file does nothing at all.
 */
(function () {
  var bridge = window.AllenNative;
  if (!bridge || typeof bridge.isNative !== 'function' || String(bridge.isNative()) !== '1') return;

  window.ALLEN_NATIVE = true;

  /* ------------------------------------------------------------ helpers */

  function parse(raw) {
    if (!raw) return {};
    try {
      return JSON.parse(raw);
    } catch (err) {
      return { error: 'Bridge returned invalid JSON' };
    }
  }

  var DB = {
    all: function (sql, params) {
      var res = parse(bridge.sqlQuery(sql, JSON.stringify(params || [])));
      if (res.error) throw new Error(res.error);
      return res.rows || [];
    },
    one: function (sql, params) {
      return DB.all(sql, params)[0] || null;
    },
    run: function (sql, params) {
      var res = parse(bridge.sqlExec(sql, JSON.stringify(params || [])));
      if (res.error) throw new Error(res.error);
      return res;
    },
    batch: function (statements) {
      var res = parse(bridge.sqlBatch(JSON.stringify(statements)));
      if (res.error) throw new Error(res.error);
      return res;
    },
  };

  function fail(status, message) {
    var err = new Error(message);
    err.status = status;
    return err;
  }

  function str(value, max) {
    if (value === undefined || value === null) return '';
    var s = String(value).replace(/\s+/g, ' ').trim();
    return max ? s.slice(0, max) : s;
  }

  function bool(value) {
    return value === true || value === 1 || value === '1' || value === 'true';
  }

  function int(value, fallback) {
    var n = parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
  }

  function color(value, fallback) {
    var s = String(value || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
  }

  function cleanUrl(value) {
    var s = String(value || '').trim();
    if (!s) return '';
    if (/^(https?:\/\/|\/uploads\/|\/assets\/)[^\s]+$/i.test(s)) return s.slice(0, 1200);
    return '';
  }

  function newId(prefix) {
    var rand = '';
    for (var i = 0; i < 12; i += 1) rand += Math.floor(Math.random() * 16).toString(16);
    return prefix + '_' + rand;
  }

  var nowIso = function () {
    return new Date().toISOString();
  };

  /* ------------------------------------------------------------- seeding */

  function seedIfEmpty() {
    // Device preferences and the old localPort row are not content seeds.
    if (DB.one("SELECT 1 FROM settings WHERE key = 'appName'") || DB.one('SELECT 1 FROM subjects LIMIT 1')) {
      if (!adminExists()) bridge.setAdminPassword('allen2026');
      return;
    }
    var seed = window.ALLEN_SEED || { settings: {}, subjects: [], chapters: [], lectures: [], announcements: [] };
    var stamp = nowIso();
    var statements = [];
    var s = seed.settings || {};
    [
      ['appName', s.appName || 'ALLEN'],
      ['tagline', s.tagline || ''],
      ['requireCode', s.requireCode === false ? '0' : '1'],
      ['accessCode', s.accessCode || 'ALNC-2026'],
      ['support', s.support || ''],
      ['workspace', window.AllenCatalog ? JSON.stringify(window.AllenCatalog.defaults) : ''],
    ].forEach(function (pair) {
      statements.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', pair]);
    });
    (seed.subjects || []).forEach(function (x) {
      statements.push([
        'INSERT OR REPLACE INTO subjects (id, name, icon, color, description, ord, visible) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [x.id, x.name || 'Subject', x.icon || 'general', x.color || '#005AA9', x.description || '', Number(x.order) || 0, x.visible === false ? 0 : 1],
      ]);
    });
    (seed.chapters || []).forEach(function (x) {
      statements.push([
        'INSERT OR REPLACE INTO chapters (id, subject_id, title, description, ord) VALUES (?, ?, ?, ?, ?)',
        [x.id, x.subjectId || '', x.title || 'Chapter', x.description || '', Number(x.order) || 0],
      ]);
    });
    (seed.lectures || []).forEach(function (x) {
      statements.push([
        'INSERT OR REPLACE INTO lectures (id, subject_id, chapter_id, title, description, faculty, duration_min, thumbnail, notes_url, source_type, source_url, free, published, scheduled_at, ord, created_at, updated_at, class_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          x.id,
          x.subjectId || '',
          x.chapterId || '',
          x.title || 'Lecture',
          x.description || '',
          x.faculty || '',
          Number(x.durationMin) || 0,
          x.thumbnail || '',
          x.notesUrl || '',
          x.sourceType || 'none',
          x.sourceUrl || '',
          x.free ? 1 : 0,
          x.published === false ? 0 : 1,
          x.scheduledAt || '',
          Number(x.order) || 0,
          stamp,
          stamp,
          x.classType || 'offline',
        ],
      ]);
    });
    (seed.announcements || []).forEach(function (x) {
      statements.push([
        'INSERT OR REPLACE INTO announcements (id, title, body, active, created_at) VALUES (?, ?, ?, ?, ?)',
        [x.id, x.title || 'Update', x.body || '', x.active === false ? 0 : 1, x.createdAt || stamp],
      ]);
    });
    statements.push(['INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', ['createdAt', stamp]]);
    DB.batch(statements);
    if (!adminExists()) bridge.setAdminPassword('allen2026');
  }

  function adminExists() {
    try {
      return String(bridge.hasAdminPassword()) === '1';
    } catch (err) {
      return false;
    }
  }

  /* -------------------------------------------------------------- state */

  var STUDENT_KEY = 'allenc.student';
  var KV_PREFIX = 'client.';
  var adminSession = { ok: false, mustChange: false };

  // SQLite is authoritative, including a tombstone after logout. Migrate a
  // previous same-origin value once, never silently write only to Web Storage.
  function kvGet(key) {
    var row = DB.one('SELECT value FROM settings WHERE key = ?', [KV_PREFIX + key]);
    if (row) return row.value || null;
    var previous = null;
    try { previous = localStorage.getItem(key); } catch (_) { /* optional */ }
    if (previous !== null) kvSet(key, previous);
    return previous;
  }
  function kvSet(key, value) {
    DB.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [KV_PREFIX + key, String(value)]);
    try { localStorage.removeItem(key); } catch (_) { /* optional */ }
  }
  function kvRemove(key) { kvSet(key, ''); }
  window.__nativeKV = { get: kvGet, set: kvSet, remove: kvRemove };

  function readStudent() {
    var stored = kvGet(STUDENT_KEY);
    try { return stored ? JSON.parse(stored) : null; } catch (_) { return null; }
  }
  function writeStudent(value) {
    if (value) kvSet(STUDENT_KEY, JSON.stringify(value));
    else kvRemove(STUDENT_KEY);
  }

  function settingsMap() {
    var out = {};
    DB.all('SELECT key, value FROM settings').forEach(function (row) {
      out[row.key] = row.value;
    });
    return {
      appName: out.appName || 'ALLEN',
      tagline: out.tagline || '',
      requireCode: out.requireCode !== '0',
      accessCode: out.accessCode || '',
      support: out.support || '',
      workspace: out.workspace || '',
      allie: out.allie || '',
      feedback: out.feedback || '',
      requests: out.requests || '',
    };
  }

  function adminRow() {
    return DB.one('SELECT * FROM admin WHERE id = 1');
  }

  /* ------------------------------------------------------------ accounts
     With Supabase set up, the content tables hold the library of whoever is signed in. Signing
     in or out swaps libraries in one SQLite transaction, so a crash can never leave one person's
     content under another person's name. Everyone else's copy waits in `meta`. */

  var CORE = window.AllenAccount, CONFIG = window.ALLEN_SUPABASE || {};
  var cloudOn = Boolean(CORE && CONFIG.url && CONFIG.publishableKey && !CORE.isSecretKey(CONFIG.publishableKey));
  var PIECE = 400000; // Android cannot read a row above about 2 MB, so long values are kept in pieces

  function metaStatements(key, value) {
    var rest = String(value), out = [['DELETE FROM meta WHERE key LIKE ?', [key + '#%']]], i = 0;
    while (rest) {
      var cut = Math.min(PIECE, rest.length), last = rest.charCodeAt(cut - 1);
      if (cut < rest.length && last >= 0xD800 && last <= 0xDBFF) cut -= 1; // never split an emoji
      out.push(['INSERT INTO meta (key, value) VALUES (?, ?)', [key + '#' + String(i).padStart(4, '0'), rest.slice(0, cut)]]);
      rest = rest.slice(cut); i += 1;
    }
    return out;
  }
  function metaSet(key, value) { DB.batch(metaStatements(key, value)); }
  function metaGet(key) {
    return DB.all('SELECT value FROM meta WHERE key LIKE ? ORDER BY key', [key + '#%']).map(function (r) { return r.value; }).join('');
  }
  function metaJson(key, fallback) { return CORE.parse(metaGet(key) || undefined, fallback); }

  function account() { return cloudOn ? metaJson('cloud.scope', null) : null; }
  function libraryPayload() {
    return CORE.toPayload({ settings: settingsMap(), subjects: subjectsQuery(true), chapters: chaptersQuery(null), lectures: lecturesQuery(true), announcements: announcementsQuery(true) });
  }
  function libraryStatements(state) {
    var set = state.settings, out = ['subjects', 'chapters', 'lectures', 'announcements'].map(function (t) { return ['DELETE FROM ' + t, []]; });
    ['appName', 'tagline', 'support', 'accessCode', 'workspace', 'allie', 'feedback', 'requests'].forEach(function (key) {
      out.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, String(set[key] || '')]]);
    });
    out.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['requireCode', set.requireCode === false ? '0' : '1']]);
    state.subjects.forEach(function (x) { out.push(['INSERT OR REPLACE INTO subjects (id, name, icon, color, description, ord, visible) VALUES (?, ?, ?, ?, ?, ?, ?)', [x.id, x.name, x.icon, x.color, x.description, x.order, x.visible ? 1 : 0]]); });
    state.chapters.forEach(function (x) { out.push(['INSERT OR REPLACE INTO chapters (id, subject_id, title, description, ord) VALUES (?, ?, ?, ?, ?)', [x.id, x.subjectId, x.title, x.description, x.order]]); });
    state.lectures.forEach(function (x) {
      out.push(['INSERT OR REPLACE INTO lectures (id, subject_id, chapter_id, title, description, faculty, duration_min, thumbnail, notes_url, source_type, source_url, free, published, scheduled_at, ord, created_at, updated_at, class_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [x.id, x.subjectId, x.chapterId, x.title, x.description, x.faculty, x.durationMin, x.thumbnail, x.notesUrl, x.sourceType, x.sourceUrl, x.free ? 1 : 0, x.published ? 1 : 0, x.scheduledAt, x.order, x.createdAt, x.updatedAt, x.classType]]);
    });
    state.announcements.forEach(function (x) { out.push(['INSERT OR REPLACE INTO announcements (id, title, body, active, created_at) VALUES (?, ?, ?, ?, ?)', [x.id, x.title, x.body, x.active ? 1 : 0, x.createdAt]]); });
    return out;
  }
  function isDefaultLibrary() { return !window.AllenCatalog.isBlank(settingsMap().workspace); }
  /** next: { id, email, who } for an account, or null for this phone's own library. */
  function enter(next) {
    var now = metaJson('cloud.scope', null), from = now ? now.id : 'local', to = next ? next.id : 'local';
    var scope = next ? JSON.stringify({ id: next.id, email: next.email || '' }) : '';
    adminSession = { ok: false, mustChange: false };
    if (from === to) { metaSet('cloud.scope', scope); return; }
    var saved = metaJson('library.' + to, null), payload = saved || (next ? CORE.blankPayload(next.who || {}) : null);
    // AI keys are not part of a library, so each account's own settings wait beside it on this phone.
    var steps = metaStatements('library.' + from, JSON.stringify(libraryPayload())).concat(metaStatements('allie.' + from, settingsMap().allie), metaStatements('cloud.scope', scope));
    if (payload) {
      var state = CORE.fromPayload(payload, Boolean(saved) && !window.AllenCatalog.isBlank(saved.settings.workspace));
      state.settings.allie = CORE.keepKeys(state.settings.allie, metaGet('allie.' + to));
      steps = steps.concat(libraryStatements(state));
    }
    DB.batch(steps);
  }
  /** The first sign-in of ALNC-2026 brings along the library, progress and doubts already on this
      phone, so an update from 1.5 loses nothing. */
  function adoptLocal(me) {
    var local = metaJson('library.local', null) || libraryPayload(), state = CORE.fromPayload(local, true);
    state.settings.accessCode = CORE.DEFAULT_CODE;
    state.settings.allie = CORE.keepKeys(state.settings.allie, metaGet('allie.local') || settingsMap().allie);
    var steps = libraryStatements(state), old = CORE.parse(kvGet(STUDENT_KEY) || undefined, null), name = (old && old.name) || 'guest';
    DB.all('SELECT * FROM progress WHERE student = ? OR student = ?', [name, '']).forEach(function (r) {
      steps.push(['INSERT OR IGNORE INTO progress (id, lecture_id, student, percent, seconds, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [JSON.stringify([me.id, r.lecture_id]), r.lecture_id, me.id, r.percent, r.seconds, r.updated_at || nowIso()]]);
    });
    ensureDoubts();
    listDoubts('device:' + name).forEach(function (d) { d.owner = me.id; steps.push(['UPDATE doubts SET student = ?, data = ? WHERE id = ?', [me.id, JSON.stringify(d), d.id]]); });
    DB.batch(steps);
    ['progress', 'attempts', 'mistakes', 'scores', 'saved', 'leaves', 'boards', 'wellbeing-log', 'personal-override', 'course'].forEach(function (key) {
      var before = kvGet('allenc.' + key + '.' + name);
      if (before && !kvGet('allenc.' + key + '.' + me.id)) kvSet('allenc.' + key + '.' + me.id, before);
    });
  }
  /** Files on this phone that belong to the signed-in account. */
  function ownFiles(me) {
    var names = new Set(metaJson('files.' + me.id, []).concat(CORE.filesIn([libraryPayload(), listDoubts(me.id)])));
    return names;
  }
  function noteFile(url) {
    var me = account(), name = /^\/uploads\/([\w-]+(?:\.[\w-]+)+)$/.exec(url || '');
    if (!me || !name) return;
    var names = metaJson('files.' + me.id, []);
    if (names.indexOf(name[1]) === -1) metaSet('files.' + me.id, JSON.stringify(names.concat(name[1])));
  }
  function person() {
    var me = account();
    if (!me) return cloudOn ? null : readStudent();
    return { id: me.id, name: str(CORE.parse(settingsMap().workspace, {}).name, 60) || 'Student' };
  }
  function studentKey() { var p = person(); return (p && (p.id || p.name)) || 'guest'; }
  function accountView(me) { return { id: me.id, email: me.email, code: settingsMap().accessCode, isDefault: isDefaultLibrary() }; }
  function pinHash(pin, salt) { return typeof bridge.hashSecret === 'function' ? String(bridge.hashSecret(pin, salt)) : ''; }

  var lastCheck = null;
  function rowChanges() { return Number(DB.one('SELECT total_changes() AS n').n); }
  /** Same routes as cloudRoute() in server.js. Returns undefined when the request should carry on. */
  function cloudRoute(pathname, method, body) {
    var me = account();
    if (pathname === '/api/cloud/session' && method === 'POST') {
      var user = body.user || {};
      if (!/^[0-9a-f-]{36}$/i.test(user.id || '')) throw fail(401, 'Sign in again.');
      enter({ id: String(user.id).toLowerCase(), email: user.email, who: user.who });
      me = account();
      return { ok: true, account: accountView(me) };
    }
    if ((pathname === '/api/session' && method === 'DELETE') || (pathname === '/api/session/revoke' && method === 'POST')) { enter(null); return { ok: true }; }
    if (pathname === '/api/session' && method === 'GET') {
      var p = person();
      return { admin: Boolean(me) && (adminSession.ok || !metaGet('pin.' + me.id)), student: p ? { name: p.name } : null, unlocked: Boolean(me), requireCode: true, appName: settingsMap().appName, tagline: settingsMap().tagline, native: true, cloud: true, account: me ? accountView(me) : null };
    }
    if (pathname === '/api/session' && method === 'POST') throw fail(400, 'Sign in with your email and password.');
    if (pathname === '/api/health' || pathname === '/api/icons') return undefined;
    if (!me) throw fail(401, 'Sign in to your account.');

    if (pathname === '/api/admin/login' && method === 'POST') {
      var pin = metaJson('pin.' + me.id, null);
      if (pin && pinHash(String(body.password || ''), pin.salt) !== pin.hash) throw fail(401, 'Incorrect PIN.');
      adminSession = { ok: true, mustChange: false };
      return { ok: true, mustChange: false };
    }
    if (pathname === '/api/admin/pin' && method === 'POST') {
      requireAdmin();
      var next = String(body.pin || '').trim();
      if (next && !/^\d{4,8}$/.test(next)) throw fail(400, 'Use 4 to 8 digits.');
      var salt = Array.from(crypto.getRandomValues(new Uint8Array(16)), function (n) { return n.toString(16).padStart(2, '0'); }).join(''), hash = next ? pinHash(next, salt) : '';
      if (next && !hash) throw fail(400, 'A PIN is not available on this version of the app.');
      metaSet('pin.' + me.id, next ? JSON.stringify({ salt: salt, hash: hash }) : '');
      adminSession = { ok: true, mustChange: false };
      return { ok: true, hasPin: Boolean(next) };
    }
    if (pathname === '/api/admin/backup' && method === 'POST' && typeof bridge.saveDocument === 'function') {
      requireAdmin();
      var library = libraryPayload();
      if (window.AllieCore) library.settings.allie = window.AllieCore.masked(window.AllieCore.read(JSON.stringify(library.settings.allie)));
      var kept = parse(bridge.saveDocument('allen-backup.json', JSON.stringify(library, null, 2)));
      if (kept.error) throw fail(500, kept.error);
      return { ok: true, path: kept.path || 'your phone' };
    }

    if ((pathname === '/api/cloud/check' || pathname === '/api/cloud/state') && method === 'GET') {
      // Asked every few seconds: when no row changed since, whatever page wrote it, the last answer holds.
      if (pathname === '/api/cloud/check' && lastCheck && lastCheck.id === me.id && lastCheck.changes === rowChanges()) return lastCheck.answer;
      var now = libraryPayload(), saved = metaJson('cloud.base.' + me.id, null);
      if (!saved) metaSet('cloud.base.' + me.id, JSON.stringify(now));
      var answer = { account: me.id, revision: Number(metaGet('cloud.revision.' + me.id)) || 0, dirty: saved ? !CORE.same(now, saved) : false, mark: CORE.mark(now), isDefault: isDefaultLibrary(), code: settingsMap().accessCode };
      lastCheck = { changes: rowChanges(), id: me.id, answer: answer };
      return pathname === '/api/cloud/check' ? answer : Object.assign({ payload: now, base: saved || now }, answer);
    }
    if (pathname === '/api/cloud/state' && method === 'POST') {
      var steps = [];
      if (body.payload) {
        if (CORE.isEmptyPayload(body.payload)) throw fail(400, 'That library is empty.');
        // Someone saved here while the newer copy was on its way: keep that edit and combine again.
        if (body.expect && body.expect !== CORE.mark(libraryPayload())) throw fail(409, 'The library changed in the meantime.');
        var incoming = CORE.fromPayload(body.payload, body.isDefault === true);
        incoming.settings.allie = CORE.keepKeys(incoming.settings.allie, settingsMap().allie);
        steps = libraryStatements(incoming);
      }
      if (body.base && body.base !== true) steps = steps.concat(metaStatements('cloud.base.' + me.id, JSON.stringify(body.base)));
      if (body.revision !== undefined) steps = steps.concat(metaStatements('cloud.revision.' + me.id, String(int(body.revision, 0))));
      if (body.code) steps.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['accessCode', str(body.code, 40)]]);
      if (steps.length) DB.batch(steps);
      if (body.base === true) metaSet('cloud.base.' + me.id, JSON.stringify(libraryPayload()));
      return { ok: true, changed: Boolean(body.payload) };
    }
    if (pathname === '/api/cloud/seed' && method === 'POST') { adoptLocal(me); return { ok: true }; }
    if (pathname === '/api/cloud/forget' && method === 'POST') {
      // The owner deleted this account: its copy, files, lists and sign-in leave the phone too.
      var files = Array.from(ownFiles(me));
      enter(null);
      DB.batch([['DELETE FROM meta WHERE key LIKE ? OR key LIKE ? OR key LIKE ? OR key LIKE ? OR key LIKE ?', ['library.' + me.id + '#%', 'allie.' + me.id + '#%', 'cloud.%.' + me.id + '#%', 'pin.' + me.id + '#%', 'files.' + me.id + '#%']],
        ['DELETE FROM settings WHERE key LIKE ? OR key LIKE ?', ['client.allenc.%.' + me.id, 'client.allen.auth.' + me.id + '.%']], ['DELETE FROM progress WHERE student = ?', [me.id]], ['DELETE FROM doubts WHERE student = ?', [me.id]]]);
      if (files.length && typeof bridge.deleteUploads === 'function') bridge.deleteUploads(JSON.stringify(files));
      return { ok: true };
    }
    if (pathname === '/api/cloud/progress') {
      var rows = {};
      DB.all('SELECT lecture_id, percent, seconds, updated_at FROM progress WHERE student = ?', [me.id]).forEach(function (r) { rows[r.lecture_id] = { lectureId: r.lecture_id, percent: Number(r.percent), seconds: Number(r.seconds), watched: Number(r.percent) >= 100, updatedAt: r.updated_at || '' }; });
      if (method === 'GET') return { progress: Object.keys(rows).map(function (k) { return rows[k]; }) };
      var writes = (body.entries || []).filter(function (e) { return e && e.lectureId && String(e.updatedAt) > String((rows[e.lectureId] || {}).updatedAt || ''); }).map(function (e) {
        var id = str(e.lectureId, 80);
        return ['INSERT OR REPLACE INTO progress (id, lecture_id, student, percent, seconds, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [JSON.stringify([me.id, id]), id, me.id, Math.max(0, Math.min(100, int(e.percent, 0))), Math.max(0, int(e.seconds, 0)), str(e.updatedAt, 40)]];
      });
      var applied = writes.length;
      (body.removed || []).forEach(function (id) { writes.push(['DELETE FROM progress WHERE student = ? AND lecture_id = ?', [me.id, str(id, 80)]]); });
      if (writes.length) DB.batch(writes);
      return { ok: true, applied: applied };
    }
    if (pathname === '/api/cloud/doubts/index' && method === 'GET') { ensureDoubts(); return { doubts: listDoubts(me.id).map(function (d) { return { id: d.id, updatedAt: d.updatedAt }; }) }; }
    if (pathname === '/api/cloud/doubts') {
      ensureDoubts();
      if (method === 'GET') return { doubts: listDoubts(me.id) };
      (body.doubts || []).forEach(function (d) {
        if (!d || !/^[\w-]{1,120}$/.test(d.id || '') || !Array.isArray(d.messages)) return;
        var mine = getDoubt(d.id);
        if (!mine || (mine.owner === me.id && String(d.updatedAt) > String(mine.updatedAt))) saveDoubt(Object.assign({}, d, { owner: me.id }));
      });
      (body.removed || []).forEach(function (id) { DB.run('DELETE FROM doubts WHERE id = ? AND student = ?', [str(id, 120), me.id]); });
      return { ok: true };
    }
    if (pathname === '/api/cloud/media' && method === 'GET') {
      return { files: typeof bridge.listUploads === 'function' ? parse(bridge.listUploads()).files || [] : [] };
    }
    if (pathname === '/api/cloud/media' && method === 'POST') { noteFile('/uploads/' + body.name); return { ok: true }; }
    return undefined;
  }

  function isUnlocked(settings) {
    if (cloudOn) return Boolean(account());
    var student = readStudent();
    if (!settings.requireCode) return true;
    if (!student) return false;
    return String(student.code || '').toLowerCase() === String(settings.accessCode).toLowerCase();
  }

  function requireAdmin() {
    // Everyone is the admin of their own account; a PIN, if they set one, is asked for on top.
    var me = account();
    if (me && (adminSession.ok || !metaGet('pin.' + me.id))) return;
    if (me) throw fail(401, 'Enter your admin PIN.');
    if (!adminSession.ok) throw fail(401, 'Please sign in again.');
  }

  /* ------------------------------------------------------------ content */

  function subjectsQuery(includeHidden) {
    var rows = DB.all('SELECT * FROM subjects ORDER BY ord, name');
    return rows
      .filter(function (r) {
        return includeHidden || Number(r.visible) === 1;
      })
      .map(function (r) {
        return {
          id: r.id,
          name: r.name,
          icon: r.icon,
          color: r.color,
          description: r.description,
          order: Number(r.ord) || 0,
          visible: Number(r.visible) === 1,
        };
      });
  }

  function chaptersQuery(subjectIds) {
    return DB.all('SELECT * FROM chapters ORDER BY ord, title')
      .filter(function (r) {
        return !subjectIds || subjectIds.has(r.subject_id);
      })
      .map(function (r) {
        return {
          id: r.id,
          subjectId: r.subject_id,
          title: r.title,
          description: r.description,
          order: Number(r.ord) || 0,
        };
      });
  }

  function lecturesQuery(includeDrafts) {
    return DB.all('SELECT * FROM lectures ORDER BY ord, title')
      .filter(function (r) {
        return includeDrafts || Number(r.published) === 1;
      })
      .map(function (r) {
        return {
          id: r.id,
          subjectId: r.subject_id,
          chapterId: r.chapter_id,
          title: r.title,
          faculty: r.faculty,
          description: r.description,
          durationMin: Number(r.duration_min) || 0,
          thumbnail: r.thumbnail,
          notesUrl: r.notes_url,
          sourceType: r.source_type,
          classType: r.class_type,
          sourceUrl: r.source_url,
          free: Number(r.free) === 1,
          published: Number(r.published) === 1,
          order: Number(r.ord) || 0,
          scheduledAt: r.scheduled_at || '',
          createdAt: r.created_at || '',
          updatedAt: r.updated_at || '',
        };
      });
  }

  function announcementsQuery(includeInactive) {
    return DB.all('SELECT * FROM announcements ORDER BY created_at DESC')
      .filter(function (r) {
        return includeInactive || Number(r.active) === 1;
      })
      .map(function (r) {
        return {
          id: r.id,
          title: r.title,
          body: r.body,
          active: Number(r.active) === 1,
          createdAt: r.created_at || '',
        };
      });
  }

  function publicContent() {
    var settings = settingsMap();
    var subjects = subjectsQuery(false);
    var ids = new Set(subjects.map(function (s) { return s.id; }));
    var lectures = lecturesQuery(false).filter(function (l) { return ids.has(l.subjectId); });
    return {
      settings: {
        appName: settings.appName,
        tagline: settings.tagline,
        support: settings.support,
        workspace: window.AllenCatalog.publish(settings.workspace),
        requireCode: settings.requireCode,
      },
      subjects: subjects.map(function (s) {
        return Object.assign({}, s, {
          chapterCount: chaptersQuery(ids).filter(function (c) { return c.subjectId === s.id; }).length,
          lectureCount: lectures.filter(function (l) { return l.subjectId === s.id; }).length,
        });
      }),
      chapters: chaptersQuery(ids),
      lectures: lectures,
      announcements: announcementsQuery(false),
    };
  }

  function nativeActivity(rawSettings) {
    ensureDoubts();
    var rows = DB.all('SELECT lecture_id, student, percent FROM progress');
    var lectureIds = new Set(DB.all('SELECT id FROM lectures').map(function (r) { return r.id; }));
    var students = new Set(), byLecture = {}, completions = 0, entries = 0;
    rows.forEach(function (r) {
      if (!lectureIds.has(r.lecture_id)) return;
      entries += 1;
      if (r.student) students.add(r.student);
      var pct = Number(r.percent) || 0;
      if (pct >= 100) completions += 1;
      var slot = byLecture[r.lecture_id] || (byLecture[r.lecture_id] = { viewers: 0, completed: 0, sum: 0, avgPercent: 0 });
      slot.viewers += 1;
      if (pct >= 100) slot.completed += 1;
      slot.sum += pct;
    });
    Object.keys(byLecture).forEach(function (k) {
      byLecture[k].avgPercent = Math.round(byLecture[k].sum / byLecture[k].viewers);
      delete byLecture[k].sum;
    });
    var doubtsTotal = Number((DB.one('SELECT COUNT(*) AS n FROM doubts') || {}).n) || 0;
    var doubtsWaiting = Number((DB.one("SELECT COUNT(*) AS n FROM doubts WHERE status = 'sent'") || {}).n) || 0;
    var fb = [];
    try { fb = JSON.parse((rawSettings && rawSettings.feedback) || '[]'); } catch (_) { fb = []; }
    if (!Array.isArray(fb)) fb = [];
    var ratingCount = fb.length;
    var ratingAvg = ratingCount ? Number((fb.reduce(function (n, f) { return n + (Number(f.rating) || 0); }, 0) / ratingCount).toFixed(1)) : 0;
    return { students: students.size, entries: entries, completions: completions, byLecture: byLecture, doubtsTotal: doubtsTotal, doubtsWaiting: doubtsWaiting, ratingCount: ratingCount, ratingAvg: ratingAvg };
  }

  function adminPayload() {
    var rawSettings = settingsMap();
    var activity = nativeActivity(rawSettings);
    var settings = Object.assign({}, rawSettings);
    if (window.AllieCore) settings.allie = JSON.stringify(window.AllieCore.masked(window.AllieCore.read(settings.allie)));
    delete settings.feedback; delete settings.requests;
    var stats = {
      subjects: Number(DB.one('SELECT COUNT(*) AS n FROM subjects').n) || 0,
      chapters: Number(DB.one('SELECT COUNT(*) AS n FROM chapters').n) || 0,
      lectures: Number(DB.one('SELECT COUNT(*) AS n FROM lectures').n) || 0,
      announcements: Number(DB.one('SELECT COUNT(*) AS n FROM announcements').n) || 0,
    };
    var info = parse(bridge.dbInfo());
    return {
      settings: settings,
      subjects: subjectsQuery(true),
      chapters: chaptersQuery(null),
      lectures: lecturesQuery(true),
      announcements: announcementsQuery(true),
      admin: { mustChange: adminSession.mustChange, hasPin: Boolean(account() && metaGet('pin.' + account().id)) },
      account: account() ? accountView(account()) : undefined,
      activity: activity,
      meta: {
        updatedAt: nowIso(),
        version: 1,
        storage: 'sqlite',
        database: info.file || '',
        sizeBytes: Number(info.sizeBytes) || 0,
        counts: stats,
        app: parse(bridge.appInfo()),
      },
    };
  }

  /* ------------------------------------------------------- normalisers */

  /* Subject artwork may be one of the extracted icon names, a file picked on
     the phone (/uploads/...), or a remote https:// image. */
  function cleanIcon(value, fallback) {
    var s = String(value === undefined || value === null ? '' : value).trim();
    if (!s) return fallback || 'general';
    if (/^[a-z0-9-]{1,40}$/i.test(s)) return s;
    if (/^\/(?:uploads|assets)\/[a-z0-9_.\/-]+$/i.test(s) && !s.includes('..')) return s.slice(0, 600);
    if (/^https:\/\/[^\s"'`]+$/i.test(s)) return s.slice(0, 600);
    return fallback || 'general';
  }

  function subjectFields(body, existing) {
    var name = body.name === undefined ? (existing && existing.name) || '' : str(body.name, 60);
    if (!name) throw fail(400, 'Subject name is required');
    return {
      name: name,
      icon: body.icon === undefined ? (existing && existing.icon) || 'general'
        : cleanIcon(body.icon, (existing && existing.icon) || 'general'),
      color: color(body.color, (existing && existing.color) || '#005AA9'),
      description: body.description === undefined ? (existing && existing.description) || '' : str(body.description, 300),
      visible: body.visible === undefined ? !(existing && existing.visible === false) : bool(body.visible),
      order: body.order === undefined ? (existing && existing.order) || 0 : int(body.order, 0),
    };
  }

  function chapterFields(body, existing) {
    var title = body.title === undefined ? (existing && existing.title) || '' : str(body.title, 120);
    if (!title) throw fail(400, 'Chapter title is required');
    var subjectId = str(body.subjectId, 60) || (existing && existing.subjectId) || '';
    var found = DB.one('SELECT id FROM subjects WHERE id = ?', [subjectId]);
    if (!found) throw fail(400, 'Pick a valid subject for this chapter');
    return {
      title: title,
      subjectId: subjectId,
      description: body.description === undefined ? (existing && existing.description) || '' : str(body.description, 600),
      order: body.order === undefined ? (existing && existing.order) || 0 : int(body.order, 0),
    };
  }

  var SOURCE_TYPES = ['none', 'youtube', 'mp4', 'hls', 'link', 'pdf'];

  function lectureFields(body, existing) {
    var title = body.title === undefined ? (existing && existing.title) || '' : str(body.title, 160);
    if (!title) throw fail(400, 'Lecture title is required');
    var subjectId = str(body.subjectId, 60) || (existing && existing.subjectId) || '';
    if (subjectId && !DB.one('SELECT id FROM subjects WHERE id = ?', [subjectId])) {
      throw fail(400, 'Pick a valid subject for this lecture');
    }
    if (!subjectId) throw fail(400, 'Pick a valid subject for this lecture');
    var chapterId = body.chapterId === undefined ? (existing && existing.chapterId) || '' : str(body.chapterId, 60);
    if (chapterId && !DB.one('SELECT id FROM chapters WHERE id = ? AND subject_id = ?', [chapterId,subjectId])) chapterId = '';
    var sourceType = str(body.sourceType, 20) || (existing && existing.sourceType) || 'none';
    if (SOURCE_TYPES.indexOf(sourceType) === -1) sourceType = 'none';
    var sourceUrl = body.sourceUrl === undefined ? (existing && existing.sourceUrl) || '' : cleanUrl(body.sourceUrl);
    if ((!existing || body.sourceType !== undefined || body.sourceUrl !== undefined) && sourceType !== 'none' && !sourceUrl) {
      throw fail(400, 'Add a link for the selected lecture format');
    }
    return {
      title: title,
      subjectId: subjectId,
      chapterId: chapterId,
      faculty: body.faculty === undefined ? (existing && existing.faculty) || '' : str(body.faculty, 80),
      description: body.description === undefined ? (existing && existing.description) || '' : str(body.description, 2000),
      classType: ['offline','recorded','live'].indexOf(body.classType) >= 0 ? body.classType :
        ((existing && existing.classType) || (sourceType === 'none' ? 'offline' : 'recorded')),
      sourceType: sourceType,
      sourceUrl: sourceUrl,
      thumbnail: body.thumbnail === undefined ? (existing && existing.thumbnail) || '' : cleanUrl(body.thumbnail),
      notesUrl: body.notesUrl === undefined ? (existing && existing.notesUrl) || '' : cleanUrl(body.notesUrl),
      durationMin: body.durationMin === undefined ? (existing && existing.durationMin) || 0 : Math.max(0, int(body.durationMin, 0)),
      free: body.free === undefined ? Boolean(existing && existing.free) : bool(body.free),
      published: body.published === undefined ? !(existing && existing.published === false) : bool(body.published),
      scheduledAt: body.scheduledAt === undefined ? (existing && existing.scheduledAt) || '' : str(body.scheduledAt, 40),
      order: body.order === undefined ? (existing && existing.order) || 0 : int(body.order, 0),
    };
  }

  /* ------------------------------------------------------- CRUD writers */

  function saveSubject(body, id) {
    var existing = id ? DB.one('SELECT * FROM subjects WHERE id = ?', [id]) : null;
    if (id && !existing) throw fail(404, 'Subject not found.');
    var f = subjectFields(body, existing && {
      name: existing.name,
      icon: existing.icon,
      color: existing.color,
      description: existing.description,
      visible: Number(existing.visible) === 1,
      order: Number(existing.ord),
    });
    var nextId = id || newId('sub');
    var order = (body.order !== undefined || existing) ? f.order : (Number(DB.one('SELECT COUNT(*) AS n FROM subjects').n) || 0) + 1;
    DB.run(
      'INSERT OR REPLACE INTO subjects (id, name, icon, color, description, ord, visible) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [nextId, f.name, f.icon, f.color, f.description, order, f.visible ? 1 : 0]
    );
    return { id: nextId, name: f.name, icon: f.icon, color: f.color, description: f.description, order: order, visible: f.visible };
  }

  function saveChapter(body, id) {
    var existing = id ? DB.one('SELECT * FROM chapters WHERE id = ?', [id]) : null;
    if (id && !existing) throw fail(404, 'Chapter not found.');
    var f = chapterFields(body, existing && {
      title: existing.title,
      subjectId: existing.subject_id,
      description: existing.description,
      order: Number(existing.ord),
    });
    var nextId = id || newId('chap');
    var order = (body.order !== undefined || existing) ? f.order : (Number(DB.one('SELECT COUNT(*) AS n FROM chapters WHERE subject_id = ?', [f.subjectId]).n) || 0) + 1;
    DB.run(
      'INSERT OR REPLACE INTO chapters (id, subject_id, title, description, ord) VALUES (?, ?, ?, ?, ?)',
      [nextId, f.subjectId, f.title, f.description, order]
    );
    return { id: nextId, subjectId: f.subjectId, title: f.title, description: f.description, order: order };
  }

  function saveLecture(body, id) {
    var existing = id ? DB.one('SELECT * FROM lectures WHERE id = ?', [id]) : null;
    if (id && !existing) throw fail(404, 'Lecture not found.');
    var marks = window.AllenCatalog.read(settingsMap().workspace).allenMarks || { lectures: {} };
    // ALLEN may only refresh a lecture it created itself and the owner never edited (same rule as server.js).
    var allenMark = id ? marks.lectures[id] : null;
    if (id && body.importSource === 'allen' && (!allenMark || allenMark.localEdited || !allenMark.sourceId)) return lecturesQuery(true).find(function(l) { return l.id === id; });
    var f = lectureFields(body, existing && {
      title: existing.title,
      subjectId: existing.subject_id,
      chapterId: existing.chapter_id,
      faculty: existing.faculty,
      description: existing.description,
      sourceType: existing.source_type,
      classType: existing.class_type,
      sourceUrl: existing.source_url,
      thumbnail: existing.thumbnail,
      notesUrl: existing.notes_url,
      durationMin: Number(existing.duration_min),
      free: Number(existing.free) === 1,
      published: Number(existing.published) === 1,
      scheduledAt: existing.scheduled_at,
      order: Number(existing.ord),
    });
    var stamp = nowIso();
    var nextId = id || newId('lec');
    var order = (body.order !== undefined || existing) ? f.order : (Number(DB.one('SELECT COUNT(*) AS n FROM lectures').n) || 0) + 1;
    var statement = [
      'INSERT OR REPLACE INTO lectures (id, subject_id, chapter_id, title, description, faculty, duration_min, thumbnail, notes_url, source_type, source_url, free, published, scheduled_at, ord, created_at, updated_at, class_type) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        nextId,
        f.subjectId,
        f.chapterId,
        f.title,
        f.description,
        f.faculty,
        f.durationMin,
        f.thumbnail,
        f.notesUrl,
        f.sourceType,
        f.sourceUrl,
        f.free ? 1 : 0,
        f.published ? 1 : 0,
        f.scheduledAt,
        order,
        (existing && existing.created_at) || stamp,
        stamp,
        f.classType,
      ]
    ];
    var previousMark = marks.lectures[nextId] || {};
    marks.lectures[nextId] = { localEdited: body.importSource !== 'allen', sourceId: body.sourceId || previousMark.sourceId || '' };
    DB.batch([statement, ['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['workspace', JSON.stringify(window.AllenCatalog.merge(settingsMap().workspace, { allenMarks: marks }))]]]);
    return Object.assign({ id: nextId }, f, { order: order });
  }

  function saveAnnouncement(body, id) {
    var existing = id ? DB.one('SELECT * FROM announcements WHERE id = ?', [id]) : null;
    if (id && !existing) throw fail(404, 'Announcement not found.');
    var title = body.title === undefined ? (existing && existing.title) || '' : str(body.title, 140);
    if (!title) throw fail(400, 'Give the announcement a title.');
    var nextId = id || newId('ann');
    DB.run(
      'INSERT OR REPLACE INTO announcements (id, title, body, active, created_at) VALUES (?, ?, ?, ?, ?)',
      [
        nextId,
        title,
        body.body === undefined ? (existing && existing.body) || '' : str(body.body, 1200),
        body.active === undefined ? !(existing && Number(existing.active) === 0) : bool(body.active) ? 1 : 0,
        (existing && existing.created_at) || nowIso(),
      ]
    );
    return { id: nextId, title: title };
  }

  /* ------------------------------------------------------------- uploads */

  function saveUpload(body) {
    var dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    var match = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
    if (!match) throw fail(400, 'Unsupported file.');
    var mime = match[1].toLowerCase();
    var allowed = { 'image/png': 1, 'image/jpeg': 1, 'image/jpg': 1, 'image/webp': 1, 'image/gif': 1, 'application/pdf': 1, 'video/mp4': 1, 'video/webm': 1, 'audio/mpeg': 1, 'audio/mp4': 1 };
    if (!allowed[mime]) throw fail(415, 'Only PNG, JPG, WEBP, GIF, PDF, MP4, WEBM or MP3 files are supported.');
    var res = parse(bridge.saveUpload(String(body.filename || 'upload'), dataUrl));
    if (res.error) throw fail(400, res.error);
    return res;
  }

  /* -------------------------------------------------------------- router */

  function route(pathname, method, body) {
    if (cloudOn) {
      var answer = cloudRoute(pathname, method, body);
      if (answer !== undefined) return answer;
    }
    if (pathname === '/api/health') {
      return { ok: true, mode: 'native', storage: 'sqlite' };
    }

    if (pathname === '/api/session' && method === 'GET') {
      var settings = settingsMap();
      var student = readStudent();
      var unlocked = isUnlocked(settings);
      return {
        admin: adminSession.ok,
        student: unlocked && student ? { name: student.name || 'Student' } : null,
        unlocked: unlocked,
        requireCode: settings.requireCode,
        appName: settings.appName,
        tagline: settings.tagline,
        native: true,
      };
    }

    if (pathname === '/api/session' && method === 'POST') {
      var s = settingsMap();
      var name = str(body.name, 60) || 'Student';
      var code = str(body.code, 40);
      if (s.requireCode && (!code || code.toLowerCase() !== String(s.accessCode).toLowerCase())) {
        throw fail(401, 'That access code is not valid. Ask your mentor for the current code.');
      }
      writeStudent({ name: name, code: code, at: nowIso() });
      return { ok: true, name: name };
    }

    if (pathname === '/api/session' && method === 'DELETE') {
      writeStudent(null);
      return { ok: true };
    }

    if (pathname === '/api/icons' && method === 'GET') {
      var index = document.querySelector('meta[name="allen-icons"]');
      return { icons: index ? index.content.split(',').filter(Boolean) : ['physics', 'chemistry', 'maths', 'biology', 'general'] };
    }

    if (pathname === '/api/content' && method === 'GET') {
      var set = settingsMap();
      if (!isUnlocked(set)) throw fail(401, 'locked');
      var content = publicContent();
      if (window.AllieCore) content.allie = window.AllieCore.publicView(window.AllieCore.read(set.allie));
      return content;
    }

    if (pathname === '/api/admin/login' && method === 'POST') {
      var pwd = typeof body.password === 'string' ? body.password : '';
      if (!pwd || String(bridge.checkAdminPassword(pwd)) !== '1') throw fail(401, 'Incorrect password.');
      var row = adminRow();
      adminSession = { ok: true, mustChange: row ? Number(row.must_change) === 1 : true };
      return { ok: true, mustChange: adminSession.mustChange };
    }

    if (pathname === '/api/admin/logout' && method === 'POST') {
      adminSession = { ok: false, mustChange: false };
      return { ok: true };
    }

    if (pathname === '/api/admin/data' && method === 'GET') {
      requireAdmin();
      return adminPayload();
    }

    if (pathname === '/api/admin/upload' && method === 'POST') {
      requireAdmin();
      var stored = saveUpload(body);
      noteFile(stored.url);
      return stored;
    }

    var crud = [
      { match: '/api/admin/subjects', prefix: 'sub', save: saveSubject, table: 'subjects', label: 'Subject' },
      { match: '/api/admin/chapters', prefix: 'chap', save: saveChapter, table: 'chapters', label: 'Chapter' },
      { match: '/api/admin/lectures', prefix: 'lec', save: saveLecture, table: 'lectures', label: 'Lecture' },
      { match: '/api/admin/announcements', prefix: 'ann', save: saveAnnouncement, table: 'announcements', label: 'Announcement' },
    ];

    for (var i = 0; i < crud.length; i += 1) {
      var entity = crud[i];
      var single = new RegExp('^' + entity.match + '/([\\w-]+)$');
      var hit = single.exec(pathname);
      if (hit && hit[1] !== 'bulk') {
        requireAdmin();
        if (method === 'DELETE') {
          if (entity.table === 'subjects') {
            DB.batch([
              ['DELETE FROM lectures WHERE subject_id = ?', [hit[1]]],
              ['DELETE FROM chapters WHERE subject_id = ?', [hit[1]]],
              ['DELETE FROM subjects WHERE id = ?', [hit[1]]],
            ]);
          } else if (entity.table === 'chapters') {
            DB.batch([
              ['DELETE FROM lectures WHERE chapter_id = ?', [hit[1]]],
              ['DELETE FROM chapters WHERE id = ?', [hit[1]]],
            ]);
          } else {
            DB.run('DELETE FROM ' + entity.table + ' WHERE id = ?', [hit[1]]);
          }
          return { ok: true };
        }
        if (method === 'PUT' || method === 'PATCH') {
          return { ok: true, [entity.prefix === 'sub' ? 'subject' : entity.prefix === 'chap' ? 'chapter' : entity.prefix === 'lec' ? 'lecture' : 'announcement']: entity.save(body, hit[1]) };
        }
        throw fail(405, 'Method not allowed.');
      }

      if (pathname === entity.match && method === 'POST') {
        requireAdmin();
        var created = entity.save(body, null);
        return {
          ok: true,
          [entity.prefix === 'sub' ? 'subject' : entity.prefix === 'chap' ? 'chapter' : entity.prefix === 'lec' ? 'lecture' : 'announcement']: created,
        };
      }
    }

    if (pathname === '/api/admin/settings' && method === 'POST') {
      requireAdmin();
      var patch = [];
      if (body.workspace !== undefined) patch.push(['workspace', JSON.stringify((body.importSource === 'allen' ? window.AllenCatalog.mergeImported : window.AllenCatalog.merge)(settingsMap().workspace, body.workspace))]);
      if (body.appName !== undefined) {
        var appName = str(body.appName, 40);
        if (!appName) throw fail(400, 'The app needs a name.');
        patch.push(['appName', appName]);
      }
      if (body.tagline !== undefined) patch.push(['tagline', str(body.tagline, 160)]);
      if (body.support !== undefined) patch.push(['support', str(body.support, 400)]);
      if (body.requireCode !== undefined) patch.push(['requireCode', bool(body.requireCode) ? '1' : '0']);
      if (body.accessCode !== undefined) {
        var code2 = str(body.accessCode, 40).replace(/[^A-Za-z0-9-_ ]/g, '');
        if (!code2) throw fail(400, 'The access code cannot be empty.');
        patch.push(['accessCode', code2]);
      }
      var statements = patch.map(function (pair) {
        return ['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', pair];
      });
      if (statements.length) DB.batch(statements);
      return { ok: true, settings: adminPayload().settings };
    }

    if (pathname === '/api/admin/password' && method === 'POST') {
      requireAdmin();
      var cur = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      var next = typeof body.newPassword === 'string' ? body.newPassword : '';
      if (String(bridge.checkAdminPassword(cur)) !== '1') throw fail(400, 'Your current password is not correct.');
      if (next.length < 8) throw fail(400, 'Use at least 8 characters for the new password.');
      var setRes = parse(bridge.setAdminPassword(next));
      if (setRes.error) throw fail(400, setRes.error);
      DB.run('UPDATE admin SET must_change = 0 WHERE id = 1', []);
      adminSession.mustChange = false;
      return { ok: true };
    }

    if (pathname === '/api/admin/backup' && method === 'POST') {
      requireAdmin();
      var exported = parse(bridge.exportBackup());
      if (exported.error || !exported.ok) throw fail(500, exported.error || 'Backup failed.');
      return exported;
    }

    if (pathname === '/api/admin/reorder' && method === 'POST') {
      requireAdmin();
      var table = { subjects: 'subjects', chapters: 'chapters', lectures: 'lectures' }[body.kind];
      if (!table || !Array.isArray(body.ids)) throw fail(400, 'Invalid reorder request.');
      var ordStmts = body.ids.map(function (rawId, i) {
        return ['UPDATE ' + table + ' SET ord = ? WHERE id = ?', [i + 1, str(rawId, 80)]];
      });
      if (ordStmts.length) DB.batch(ordStmts);
      return { ok: true };
    }

    if (pathname === '/api/admin/uploads') {
      requireAdmin();
      if (method === 'GET') {
        var files = typeof bridge.listUploads === 'function' ? parse(bridge.listUploads()).files || [] : [];
        var mineOnly = account() && ownFiles(account());
        if (mineOnly) files = files.filter(function (f) { return mineOnly.has(f.name); });
        var haystack = JSON.stringify([DB.all('SELECT thumbnail, notes_url, source_url FROM lectures'), DB.all('SELECT icon FROM subjects'), settingsMap().workspace]);
        return { files: files.map(function (f) { return { name: f.name, size: f.size, createdAt: f.createdAt, url: '/uploads/' + f.name, used: haystack.indexOf('/uploads/' + f.name) !== -1 ? ['Student app'] : /^doubt-/.test(f.name) ? ['A student doubt'] : [] }; }) };
      }
      if (method === 'DELETE') {
        var gone = (Array.isArray(body.names) ? body.names : []).filter(function (n) { return typeof n === 'string' && /^[\w-]+(?:\.[\w-]+)*$/.test(n); });
        if (account()) { var allowed = ownFiles(account()); gone = gone.filter(function (n) { return allowed.has(n); }); }
        if (!gone.length) throw fail(400, 'Choose at least one file.');
        var wiped = parse(bridge.deleteUploads(JSON.stringify(gone)));
        if (wiped.error) throw fail(400, wiped.error);
        return { ok: true, removed: gone.length };
      }
    }

    if (pathname === '/api/admin/lectures/bulk' && method === 'POST') {
      requireAdmin();
      if (body.action === 'create') {
        var rows = Array.isArray(body.lectures) ? body.lectures : [];
        if (!rows.length || rows.length > 200) throw fail(400, 'Add between 1 and 200 classes at a time.');
        // Check every row before writing, so one bad row never leaves half a timetable.
        rows.forEach(function (row) { lectureFields(row); });
        return { ok: true, affected: rows.length, ids: rows.map(function (row) { return saveLecture(row).id; }) };
      }
      var idsArr = (Array.isArray(body.ids) ? body.ids : []).map(function (v) { return str(v, 80); }).filter(Boolean);
      if (!idsArr.length) throw fail(400, 'Select at least one lecture.');
      var act = str(body.action, 24);
      var bulkStmts = [];
      if (act === 'delete') {
        idsArr.forEach(function (lid) { bulkStmts.push(['DELETE FROM lectures WHERE id = ?', [lid]]); });
      } else if (act === 'publish' || act === 'unpublish') {
        var pub = act === 'publish' ? 1 : 0;
        idsArr.forEach(function (lid) { bulkStmts.push(['UPDATE lectures SET published = ?, updated_at = ? WHERE id = ?', [pub, nowIso(), lid]]); });
      } else if (act === 'shift-days') {
        var delta = Math.max(-365, Math.min(365, int(body.days, 1)));
        idsArr.forEach(function (lid) {
          var row = DB.one('SELECT scheduled_at FROM lectures WHERE id = ?', [lid]);
          if (row && row.scheduled_at) {
            var dt = new Date(row.scheduled_at);
            if (isFinite(dt.getTime())) {
              dt.setDate(dt.getDate() + delta);
              bulkStmts.push(['UPDATE lectures SET scheduled_at = ?, updated_at = ? WHERE id = ?', [dt.toISOString(), nowIso(), lid]]);
            }
          }
        });
      } else {
        throw fail(400, 'Unsupported bulk action.');
      }
      if (bulkStmts.length) DB.batch(bulkStmts);
      return { ok: true, affected: bulkStmts.length };
    }

    if (pathname === '/api/admin/import' && method === 'POST') {
      requireAdmin();
      return nativeImportBackup(body.backup || body, body.mode === 'merge' ? 'merge' : 'replace');
    }

    if (pathname === '/api/admin/reset' && method === 'POST') {
      requireAdmin();
      var tgt = str(body.target, 24);
      if (tgt === 'progress') {
        var plid = str(body.lectureId, 80);
        if (account()) DB.run('DELETE FROM progress WHERE student = ? AND (? = \'\' OR lecture_id = ?)', [account().id, plid, plid]);
        else if (plid) DB.run('DELETE FROM progress WHERE lecture_id = ?', [plid]);
        else DB.run('DELETE FROM progress', []);
        return { ok: true };
      }
      if (tgt === 'doubts') {
        ensureDoubts();
        if (account()) DB.run('DELETE FROM doubts WHERE student = ?', [account().id]);
        else DB.run('DELETE FROM doubts', []);
        return { ok: true };
      }
      if (tgt === 'feedback') {
        setSetting('feedback', '[]');
        return { ok: true };
      }
      if (tgt === 'demo' && account() && !isDefaultLibrary()) {
        var was = settingsMap(), own = window.AllenCatalog.read(was.workspace), clean = CORE.fromPayload(CORE.blankPayload(Object.assign({}, own, own.courses[0], { code: was.accessCode })), false);
        clean.settings = Object.assign({}, was, { workspace: clean.settings.workspace });
        DB.batch(libraryStatements(clean));
        return { ok: true };
      }
      if (tgt === 'demo') {
        var seed = window.ALLEN_SEED || {};
        var st = nowIso();
        var demoStmts = [
          ['DELETE FROM subjects', []],
          ['DELETE FROM chapters', []],
          ['DELETE FROM lectures', []],
          ['DELETE FROM announcements', []],
          ['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['workspace', JSON.stringify(window.AllenCatalog.defaults)]],
        ];
        (seed.subjects || []).forEach(function (x, i) {
          demoStmts.push(['INSERT INTO subjects (id, name, icon, color, description, ord, visible) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [x.id, x.name, x.icon || 'general', x.color || '#005AA9', x.description || '', x.order || i + 1, x.visible === false ? 0 : 1]]);
        });
        (seed.chapters || []).forEach(function (x, i) {
          demoStmts.push(['INSERT INTO chapters (id, subject_id, title, description, ord) VALUES (?, ?, ?, ?, ?)',
            [x.id, x.subjectId, x.title, x.description || '', x.order || i + 1]]);
        });
        (seed.lectures || []).forEach(function (x, i) {
          demoStmts.push(['INSERT INTO lectures (id, subject_id, chapter_id, title, description, faculty, duration_min, thumbnail, notes_url, source_type, source_url, free, published, scheduled_at, ord, created_at, updated_at, class_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [x.id, x.subjectId, x.chapterId || '', x.title, x.description || '', x.faculty || '', x.durationMin || 0, x.thumbnail || '', x.notesUrl || '', x.sourceType || 'none', x.sourceUrl || '', x.free ? 1 : 0, x.published === false ? 0 : 1, x.scheduledAt || '', x.order || i + 1, st, st, x.classType || (x.sourceType === 'none' ? 'offline' : 'recorded')]]);
        });
        (seed.announcements || []).forEach(function (x) {
          demoStmts.push(['INSERT INTO announcements (id, title, body, active, created_at) VALUES (?, ?, ?, ?, ?)',
            [x.id, x.title, x.body || '', x.active === false ? 0 : 1, st]]);
        });
        DB.batch(demoStmts);
        return { ok: true };
      }
      throw fail(400, 'Choose a valid reset target.');
    }

    var fbDel = /^\/api\/admin\/feedback\/([\w-]+)$/.exec(pathname);
    if (fbDel && method === 'DELETE') {
      requireAdmin();
      var fbCur = [];
      try { fbCur = JSON.parse(settingsMap().feedback || '[]'); } catch (_) { fbCur = []; }
      setSetting('feedback', JSON.stringify((Array.isArray(fbCur) ? fbCur : []).filter(function (f) { return f && f.id !== fbDel[1]; })));
      return { ok: true };
    }

    if (pathname === '/api/requests' && method === 'POST') {
      var rset = settingsMap();
      if (!isUnlocked(rset)) throw fail(401, 'Please enter your access code.');
      var kind = str(body.kind, 20);
      if (kind !== 'counsellor' && kind !== 'friend') throw fail(400, 'Unknown request.');
      if (kind === 'friend' && !str(body.note, 400)) throw fail(400, 'Add a short note first.');
      var rlist = [];
      try { rlist = JSON.parse(rset.requests || '[]'); } catch (_) { rlist = []; }
      if (!Array.isArray(rlist)) rlist = [];
      rlist.unshift({ id: newId('req'), kind: kind, name: kind === 'friend' ? 'Anonymous' : ((person() || {}).name || str(body.name, 60) || 'Student'), who: str(body.who, 80), slot: str(body.slot, 60), note: str(body.note, 400), createdAt: nowIso() });
      setSetting('requests', JSON.stringify(rlist.slice(0, 200)));
      return { ok: true };
    }
    var reqDel = /^\/api\/admin\/requests\/([\w-]+)$/.exec(pathname);
    if (reqDel && method === 'DELETE') {
      requireAdmin();
      var rcur = [];
      try { rcur = JSON.parse(settingsMap().requests || '[]'); } catch (_) { rcur = []; }
      setSetting('requests', JSON.stringify(rcur.filter(function (r) { return r.id !== reqDel[1]; })));
      return { ok: true };
    }
    if (pathname === '/api/session/revoke' && method === 'POST') { writeStudent(null); return { ok: true }; }

    if (window.AllieCore && (pathname.indexOf('/api/doubts') === 0 || pathname === '/api/feedback' || pathname.indexOf('/api/admin/allie') === 0 || pathname.indexOf('/api/admin/doubts') === 0)) {
      return allieRoute(pathname, method, body);
    }

    if (pathname === '/api/progress') {
      if (!isUnlocked(settingsMap())) throw fail(401, 'Please enter your access code.');
      var learner = studentKey();
      if (method === 'GET') {
        if (!account()) DB.run("UPDATE OR IGNORE progress SET student = ? WHERE student = ''", [learner]);
        return { progress: DB.all('SELECT lecture_id, percent, seconds, updated_at FROM progress WHERE student = ?', [learner])
          .map(function (r) { return { lectureId: r.lecture_id, percent: Number(r.percent), seconds: Number(r.seconds), watched: Number(r.percent) >= 100, updatedAt: r.updated_at }; }) };
      }
      if (method === 'POST' || method === 'PUT') {
        if (!Array.isArray(body.entries) || body.entries.length > 100) throw fail(400, 'Invalid progress');
        var updates = body.entries.filter(function (entry) {return entry && entry.lectureId;}).map(function (entry) {
          var lecture = str(entry.lectureId,80);
          return ['INSERT OR REPLACE INTO progress (id, lecture_id, student, percent, seconds, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
            [JSON.stringify([learner, lecture]), lecture, learner, entry.watched ? 100 : Math.max(0, Math.min(int(entry.percent, 0), 100)), Math.max(0,int(entry.seconds,0)), entry.updatedAt || nowIso()]];
        });
        if (updates.length) DB.batch(updates);
        return { ok: true };
      }
    }

    throw fail(404, 'Unknown API route.');
  }

  /* --------------------------------------------------------------- boot */

  /* ------------------------------------------------- Allie AI doubts */

  function ensureDoubts() {
    if (ensureDoubts.done) return;
    DB.run("CREATE TABLE IF NOT EXISTS doubts (id TEXT PRIMARY KEY, student TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'thinking', data TEXT NOT NULL DEFAULT '{}', updated_at TEXT)", []);
    ensureDoubts.done = true;
  }
  function saveDoubt(d) {
    DB.run('INSERT OR REPLACE INTO doubts (id, student, status, data, updated_at) VALUES (?, ?, ?, ?, ?)', [d.id, d.owner, d.status, JSON.stringify(d), d.updatedAt]);
  }
  function getDoubt(id) {
    var row = DB.one('SELECT data FROM doubts WHERE id = ?', [id]);
    return row ? JSON.parse(row.data) : null;
  }
  function listDoubts(owner) {
    return DB.all('SELECT data FROM doubts' + (owner ? ' WHERE student = ?' : '') + ' ORDER BY updated_at DESC LIMIT 500', owner ? [owner] : [])
      .map(function (r) { return JSON.parse(r.data); });
  }
  function setSetting(key, value) {
    DB.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, String(value)]);
  }
  function nativeImportBackup(raw, mode) {
    if (!raw || typeof raw !== 'object') throw fail(400, 'Choose a valid JSON backup file.');
    var settingsIn = raw.settings;
    if (Array.isArray(settingsIn)) {
      var smap = {};
      settingsIn.forEach(function (r) { if (r && typeof r.key === 'string' && r.key.indexOf('client.') !== 0) smap[r.key] = r.value; });
      settingsIn = smap;
    }
    var hasAny = Array.isArray(raw.subjects) || Array.isArray(raw.chapters) || Array.isArray(raw.lectures) || Array.isArray(raw.announcements) || (settingsIn && typeof settingsIn === 'object');
    if (!hasAny) throw fail(400, 'Backup JSON does not contain subjects, lectures or settings.');
    var st = nowIso();
    var stmts = mode === 'replace' ? [
      ['DELETE FROM subjects', []],
      ['DELETE FROM chapters', []],
      ['DELETE FROM lectures', []],
      ['DELETE FROM announcements', []],
    ] : [];
    var subjectIds = new Set(mode === 'merge' ? DB.all('SELECT id FROM subjects').map(function (r) { return r.id; }) : []);
    if (Array.isArray(raw.subjects)) {
      raw.subjects.slice(0, 200).forEach(function (s, i) {
        if (!s || !str(s.name, 60)) return;
        var sid = str(s.id, 60) || newId('sub');
        subjectIds.add(sid);
        stmts.push(['INSERT OR REPLACE INTO subjects (id, name, icon, color, description, ord, visible) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [sid, str(s.name, 60), cleanIcon(s.icon, 'general'), color(s.color, '#005AA9'), str(s.description, 300), int(s.order !== undefined ? s.order : s.ord, i + 1), s.visible === false || s.visible === 0 ? 0 : 1]]);
      });
    }
    var chapterSubjects = {};
    if (mode === 'merge') DB.all('SELECT id, subject_id FROM chapters').forEach(function (r) { chapterSubjects[r.id] = r.subject_id; });
    if (Array.isArray(raw.chapters)) {
      raw.chapters.slice(0, 1000).forEach(function (c, i) {
        var csub = str(c && (c.subjectId || c.subject_id), 60);
        if (!c || !str(c.title, 120) || !subjectIds.has(csub)) return;
        var cid = str(c.id, 60) || newId('chap');
        chapterSubjects[cid] = csub;
        stmts.push(['INSERT OR REPLACE INTO chapters (id, subject_id, title, description, ord) VALUES (?, ?, ?, ?, ?)',
          [cid, csub, str(c.title, 120), str(c.description, 600), int(c.order !== undefined ? c.order : c.ord, i + 1)]]);
      });
    }
    if (Array.isArray(raw.lectures)) {
      raw.lectures.slice(0, 3000).forEach(function (l, i) {
        var lsub = str(l && (l.subjectId || l.subject_id), 60);
        if (!l || !str(l.title, 160) || !subjectIds.has(lsub)) return;
        var lid = str(l.id, 60) || newId('lec');
        var lchap = str(l.chapterId || l.chapter_id, 60);
        if (chapterSubjects[lchap] !== lsub) lchap = '';
        var surl = cleanUrl(l.sourceUrl !== undefined ? l.sourceUrl : l.source_url);
        var stype = surl ? str(l.sourceType || l.source_type, 20) : 'none';
        if (SOURCE_TYPES.indexOf(stype) === -1) stype = 'none';
        var ctype = str(l.classType || l.class_type, 20);
        if (['offline', 'recorded', 'live'].indexOf(ctype) === -1) ctype = stype === 'none' ? 'offline' : 'recorded';
        stmts.push(['INSERT OR REPLACE INTO lectures (id, subject_id, chapter_id, title, description, faculty, duration_min, thumbnail, notes_url, source_type, source_url, free, published, scheduled_at, ord, created_at, updated_at, class_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [lid, lsub, lchap, str(l.title, 160), str(l.description, 2000), str(l.faculty, 80), Math.max(0, int(l.durationMin !== undefined ? l.durationMin : l.duration_min, 0)), cleanUrl(l.thumbnail), cleanUrl(l.notesUrl !== undefined ? l.notesUrl : l.notes_url), stype, surl, bool(l.free) ? 1 : 0, l.published === false || l.published === 0 ? 0 : 1, str(l.scheduledAt !== undefined ? l.scheduledAt : l.scheduled_at, 40), int(l.order !== undefined ? l.order : l.ord, i + 1), str(l.createdAt || l.created_at, 40) || st, st, ctype]]);
      });
    }
    if (Array.isArray(raw.announcements)) {
      raw.announcements.slice(0, 500).forEach(function (a) {
        if (!a || !str(a.title, 140)) return;
        stmts.push(['INSERT OR REPLACE INTO announcements (id, title, body, active, created_at) VALUES (?, ?, ?, ?, ?)',
          [str(a.id, 60) || newId('ann'), str(a.title, 140), str(a.body, 1200), a.active === false || a.active === 0 ? 0 : 1, str(a.createdAt || a.created_at, 40) || st]]);
      });
    }
    if (settingsIn && typeof settingsIn === 'object') {
      if (settingsIn.appName && str(settingsIn.appName, 40)) stmts.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['appName', str(settingsIn.appName, 40)]]);
      if (settingsIn.tagline !== undefined) stmts.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['tagline', str(settingsIn.tagline, 160)]]);
      if (settingsIn.support !== undefined) stmts.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['support', str(settingsIn.support, 400)]]);
      if (settingsIn.requireCode !== undefined && !account()) stmts.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['requireCode', bool(settingsIn.requireCode) ? '1' : '0']]);
      if (settingsIn.accessCode && !account()) {
        var ac = str(settingsIn.accessCode, 40).replace(/[^A-Za-z0-9-_ ]/g, '');
        if (ac) stmts.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['accessCode', ac]]);
      }
      if (settingsIn.workspace !== undefined && window.AllenCatalog) {
        stmts.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['workspace', JSON.stringify(window.AllenCatalog.adopt(settingsMap().workspace, settingsIn.workspace))]]);
      }
      if (settingsIn.allie !== undefined && window.AllieCore) {
        var imported = window.AllieCore.importSettings(settingsMap().allie, settingsIn.allie);
        if (imported) stmts.push(['INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['allie', JSON.stringify(imported)]]);
      }
    }
    if (stmts.length) DB.batch(stmts);
    return {
      ok: true,
      mode: mode,
      counts: {
        subjects: Number(DB.one('SELECT COUNT(*) AS n FROM subjects').n) || 0,
        chapters: Number(DB.one('SELECT COUNT(*) AS n FROM chapters').n) || 0,
        lectures: Number(DB.one('SELECT COUNT(*) AS n FROM lectures').n) || 0,
        announcements: Number(DB.one('SELECT COUNT(*) AS n FROM announcements').n) || 0,
      },
    };
  }
  function nativeMistakes() {
    // Same key as app.js `scoped()`: the account id, or the student's name without accounts.
    // Never another person's list, and never an unscoped one.
    var acc = account(), who = readStudent();
    var raw = kvGet('allenc.mistakes.' + ((acc && acc.id) || (who && who.name) || 'guest'));
    try { var parsed = JSON.parse(raw || '[]'); return Array.isArray(parsed) ? parsed : []; } catch (_) { return []; }
  }
  function nativeToolContext(content) {
    var ws = {};
    try { ws = JSON.parse((content && content.settings && content.settings.workspace) || '{}'); } catch (_) { ws = {}; }
    return { content: content, workspace: ws, mistakes: nativeMistakes() };
  }
  function nativeAnswer(set, doubt, opts) {
    opts = opts || {};
    var AC = window.AllieCore, cfg = AC.read(set.allie), content = publicContent();
    var question = doubt.messages.filter(function (m) { return m.role === 'student'; }).map(function (m) { return m.text; }).join('\n');
    if (cfg.provider === 'library') {
      doubt.messages.push(AC.message('allie', AC.libraryAnswer(question, content, doubt.subjectId), { source: 'library' }));
      doubt.status = 'answered';
      return Promise.resolve();
    }
    var hits = AC.libraryMatches(question, content, 3, doubt.subjectId);
    var toolsEnabled = cfg.provider === 'custom' && cfg.enableTools !== false;
    var system = AC.systemPrompt(cfg, { appName: set.appName, course: doubt.course, subject: doubt.subject, language: doubt.language, concise: doubt.concise, guided: doubt.mode === 'guided', toolsEnabled: toolsEnabled,
      library: hits.map(function (h) { return '- ' + h.title + ' (' + [h.subject, h.chapter].filter(Boolean).join(', ') + ')'; }).join('\n') });
    var msgs = [{ role: 'system', content: system }].concat(AC.history(doubt));
    var reqOpts = { mode: doubt.mode, concise: doubt.concise, imageData: opts.imageData || '', toolContext: nativeToolContext(content) };
    return AC.ask(cfg, msgs, reqOpts).then(function (result) {
      doubt.messages.push(AC.message('allie', result.text, { model: result.model }));
      doubt.status = 'answered';
      delete doubt.lastError;
    }, function (error) {
      doubt.lastError = error.message;
      doubt.messages.push(AC.message('system', AC.COPY.checkFailed, { kind: 'check-failed' }));
      if (hits.length && cfg.libraryFallback) doubt.messages.push(AC.message('allie', AC.libraryAnswer(question, content, doubt.subjectId), { source: 'library' }));
      doubt.messages.push(AC.message('system', AC.COPY.sentToTeacher, { kind: 'sent' }));
      doubt.status = 'sent';
    });
  }
  /** A photo is kept as a file, not inside the database row: Android cannot read rows that large,
      and a file can be copied to the account's other devices. */
  function keepPhoto(dataUrl) {
    if (typeof bridge.writeUpload !== 'function') return dataUrl;
    var cut = dataUrl.indexOf(','), type = /^data:image\/(png|jpeg|webp)/i.exec(dataUrl)[1].toLowerCase();
    var name = 'doubt-' + Date.now().toString(36) + '-' + newId('p').slice(2, 10) + { png: '.png', jpeg: '.jpg', webp: '.webp' }[type];
    var saved = parse(bridge.writeUpload(name, dataUrl.slice(cut + 1), true, true));
    if (saved.error) return dataUrl;
    noteFile('/uploads/' + name);
    return '/uploads/' + name;
  }
  function allieRoute(pathname, method, body) {
    var AC = window.AllieCore;
    return Promise.resolve().then(function () {
      ensureDoubts();
      var set = settingsMap();
      var cfg = AC.read(set.allie);
      var stamp = nowIso();
      if (pathname.indexOf('/api/admin/') === 0) {
        requireAdmin();
        if (pathname === '/api/admin/allie' && method === 'GET') return { config: AC.masked(cfg), routes: AC.routerStatus(cfg), providers: AC.PROVIDERS, languages: AC.LANGUAGES };
        if (pathname === '/api/admin/allie' && method === 'POST') {
          var next = AC.merge(set.allie, body);
          setSetting('allie', JSON.stringify(next));
          return { ok: true, config: AC.masked(next), routes: AC.routerStatus(next) };
        }
        if (pathname === '/api/admin/allie/models' && method === 'POST') {
          return AC.listModels(body.draft ? AC.merge(set.allie, body.draft) : cfg)
            .then(function (models) { return { ok: true, models: models }; }, function (e) { return { ok: false, error: e.message }; });
        }
        if (pathname === '/api/admin/allie/test' && method === 'POST') {
          var tcfg = body.draft ? AC.merge(set.allie, body.draft) : cfg;
          var q = str(body.question, 400) || 'In one sentence, what is Newton\u2019s second law?';
          if (tcfg.provider === 'library') return { ok: true, text: AC.libraryAnswer(q, publicContent()), model: 'library', ms: 0 };
          if (body.check === 'routes') return AC.checkRoutes(tcfg).then(function (routes) { return { ok: true, routes: routes }; });
          var tContent = publicContent();
          return AC.ask(tcfg, [{ role: 'system', content: AC.systemPrompt(tcfg, { appName: set.appName, toolsEnabled: tcfg.provider === 'custom' && tcfg.enableTools !== false }) }, { role: 'user', content: q }], { timeout: 40000, mode: 'short', concise: true, toolContext: nativeToolContext(tContent) })
            .then(function (r) { return Object.assign({ ok: true }, r); }, function (e) { return { ok: false, error: e.message, attempts: e.attempts }; });
        }
        if (pathname === '/api/admin/doubts' && method === 'GET') {
          var fb = [];
          try { fb = JSON.parse(set.feedback || '[]'); } catch (_) { fb = []; }
          return { doubts: listDoubts(account() ? account().id : '').map(AC.ownerView), feedback: Array.isArray(fb) ? fb : [], requests: JSON.parse(set.requests || '[]') };
        }
        var ad = /^\/api\/admin\/doubts\/([\w-]+)(?:\/(reply|close))?$/.exec(pathname);
        if (ad) {
          var item = getDoubt(ad[1]);
          if (!item || (account() && item.owner !== account().id)) throw fail(404, 'Doubt not found.');
          if (!ad[2] && method === 'DELETE') { DB.run('DELETE FROM doubts WHERE id = ?', [item.id]); return { ok: true }; }
          if (ad[2] === 'reply' && method === 'POST') {
            var reply = str(body.text, 3000);
            if (!reply) throw fail(400, 'Write a reply first.');
            item.messages.push(AC.message('teacher', reply, { name: cfg.teacher }));
            item.status = 'replied'; item.updatedAt = stamp; saveDoubt(item);
            return { ok: true, doubt: AC.studentView(item) };
          }
          if (ad[2] === 'close' && method === 'POST') {
            item.status = 'closed'; item.messages.push(AC.message('system', AC.COPY.closed, { kind: 'closed' }));
            item.updatedAt = stamp; saveDoubt(item);
            return { ok: true, doubt: AC.studentView(item) };
          }
        }
        throw fail(404, 'Unknown API route.');
      }
      if (!isUnlocked(set)) throw fail(401, 'Please enter your access code.');
      var student = person();
      var owner = account() ? account().id : 'device:' + ((student && student.name) || 'guest');
      if (pathname === '/api/feedback' && method === 'POST') {
        var rating = int(body.rating, 0);
        if (rating < 1 || rating > 5) throw fail(400, 'Choose a rating from 1 to 5 stars.');
        var list = [];
        try { list = JSON.parse(set.feedback || '[]'); } catch (_) { list = []; }
        if (!Array.isArray(list)) list = [];
        list.unshift({ id: newId('fb'), rating: rating, comment: str(body.comment, 600), name: (student && student.name) || 'Student', createdAt: stamp });
        setSetting('feedback', JSON.stringify(list.slice(0, 200)));
        return { ok: true };
      }
      if (pathname === '/api/doubts' && method === 'GET') return { doubts: listDoubts(owner).map(AC.summary), config: AC.publicView(cfg) };
      if (pathname === '/api/doubts' && method === 'POST') {
        if (!cfg.enabled) throw fail(403, AC.COPY.disabled);
        var text = str(body.text, 1500);
        var rawImg = cfg.allowImages && typeof body.image === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(body.image) && body.image.length < 6000000 ? body.image : '';
        var image = rawImg ? keepPhoto(rawImg) : '';
        if (!text && !image) throw fail(400, 'Explain your question clearly so we can give a better answer');
        if (AC.profane(text)) throw fail(400, AC.COPY.profanity);
        var subject = subjectsQuery(false).filter(function (s) { return s.id === body.subjectId; })[0];
        var doubt = { id: newId('dbt'), owner: owner, name: bool(body.anonymous) ? 'Anonymous' : ((student && student.name) || 'Student'), anonymous: bool(body.anonymous),
          subjectId: subject ? subject.id : '', subject: subject ? subject.name : '', language: AC.LANGUAGES.indexOf(body.language) !== -1 ? body.language : 'English',
          course: str(body.course, 120), concise: body.mode === 'short' || body.mode === 'concise', mode: body.mode === 'guided' ? 'guided' : body.mode === 'short' || body.mode === 'concise' ? 'short' : 'detailed', status: 'thinking', followUps: 0, createdAt: stamp, updatedAt: stamp,
          messages: [AC.message('student', text, image ? { image: image } : null)] };
        return nativeAnswer(set, doubt, { imageData: rawImg }).then(function () { doubt.updatedAt = nowIso(); saveDoubt(doubt); return { doubt: AC.studentView(doubt) }; });
      }
      var one = /^\/api\/doubts\/([\w-]+)(?:\/(messages|resolve|escalate))?$/.exec(pathname);
      if (!one) throw fail(404, 'Unknown API route.');
      var d = getDoubt(one[1]);
      if (!d || d.owner !== owner) throw fail(404, 'This doubt is not available.');
      if (!one[2] && method === 'GET') return { doubt: AC.studentView(d) };
      if (one[2] === 'messages' && method === 'POST') {
        var msg = str(body.text, 1500);
        var fimgRaw = cfg.allowImages && typeof body.image === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(body.image) && body.image.length < 6000000 ? body.image : '';
        if (!msg && !fimgRaw) throw fail(400, 'Type your message first.');
        if (d.status === 'replied') throw fail(409, AC.COPY.followUpClosed);
        if (d.status === 'resolved' || d.status === 'closed') throw fail(409, AC.COPY.replyNotAllowed);
        if ((d.followUps || 0) >= cfg.followUps) throw fail(429, AC.COPY.followUpLimit);
        if (AC.profane(msg)) throw fail(400, AC.COPY.profanity);
        var fimg = fimgRaw ? keepPhoto(fimgRaw) : '';
        d.messages.push(AC.message('student', msg, fimg ? { image: fimg } : null));
        d.followUps = (d.followUps || 0) + 1;
        var wait = d.status === 'sent' ? Promise.resolve() : nativeAnswer(set, d, { imageData: fimgRaw });
        return wait.then(function () { d.updatedAt = nowIso(); saveDoubt(d); return { doubt: AC.studentView(d) }; });
      }
      if (one[2] === 'resolve' && method === 'POST') {
        if (d.status === 'closed') throw fail(409, AC.COPY.closed);
        if (d.status !== 'resolved') { d.status = 'resolved'; d.messages.push(AC.message('system', AC.COPY.resolved, { kind: 'resolved' })); d.updatedAt = stamp; saveDoubt(d); }
        return { doubt: AC.studentView(d) };
      }
      if (one[2] === 'escalate' && method === 'POST') {
        if (d.status === 'resolved' || d.status === 'closed') throw fail(409, AC.COPY.replyNotAllowed);
        if (d.status !== 'sent') { d.status = 'sent'; d.messages.push(AC.message('system', AC.COPY.sentToTeacher, { kind: 'sent' })); d.updatedAt = stamp; saveDoubt(d); }
        return { doubt: AC.studentView(d) };
      }
      throw fail(405, 'Method not allowed.');
    }).catch(function (err) {
      err.status = err.status || 500;
      err.data = { error: err.message };
      throw err;
    });
  }

  function request(path, options) {
    options = options || {};
    var method = (options.method || 'GET').toUpperCase();
    var pathname = String(path).split('?')[0];
    var body = {};
    if (options.body) {
      try {
        body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
      } catch (err) {
        body = {};
      }
    }
    return new Promise(function (resolve, reject) {
      // A pagehide/visibilitychange flush must reach SQLite before teardown.
      if (pathname === '/api/progress') {
        resolve(route(pathname, method, body));
        return;
      }
      setTimeout(function () {
        try {
          resolve(route(pathname, method, body));
        } catch (err) {
          err.status = err.status || 500;
          err.data = { error: err.message };
          reject(err);
        }
      }, 0);
    });
  }

  try {
    seedIfEmpty();
    // Accounts were switched off in the config: go back to this phone's own library.
    if (CORE && !cloudOn && metaGet('cloud.scope')) enter(null);
  } catch (err) {
    window.__ALLEN_NATIVE_ERROR = err.message;
    if (window.console) console.error('Native database seed failed:', err);
  }

/* -------------------------------------------------- native file picker */

  var pendingPick = null;

  window.__pickNativeFile = function (kind, targetId) {
    return new Promise(function (resolve) {
      if (pendingPick) { resolve({error: 'A file is already being imported.'}); return; }
      pendingPick = { resolve: resolve, targetId: targetId, kind: kind };
      try {
        bridge.pickFile(kind || 'any');
      } catch (err) {
        pendingPick = null;
        resolve({ error: err.message || 'Could not open the file picker' });
      }
    });
  };

  window.__onNativeFile = function (raw) {
    var data = parse(raw);
    var pick = pendingPick;
    pendingPick = null;
    if (data && data.url) {
      if (cloudOn) noteFile(data.url);
      var input = pick && pick.targetId ? document.getElementById(pick.targetId) : null;
      if (input) {
        input.value = data.url;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (window.appToast) window.appToast('Added from your phone');
    } else if (data && data.error && window.appToast) {
      window.appToast(data.error);
    }
    if (pick) pick.resolve(data || {});
  };

  // /admin and /admin.html share the same document. Use a real link there,
  // not a new browsing context (native APIs have no HTTP endpoints).
  if (/^\/admin(?:\.html)?\/?$/.test(location.pathname) && bridge.setChrome) {
    bridge.setChrome(kvGet('allenc.theme') === 'light', false);
  }

  window.__nativeRequest = request;
  window.__nativeDB = DB;
})();
