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
    };
  }

  function adminRow() {
    return DB.one('SELECT * FROM admin WHERE id = 1');
  }

  function isUnlocked(settings) {
    var student = readStudent();
    if (!settings.requireCode) return true;
    if (!student) return false;
    return String(student.code || '').toLowerCase() === String(settings.accessCode).toLowerCase();
  }

  function requireAdmin() {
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
        workspace: settings.workspace,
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

  function adminPayload() {
    var settings = settingsMap();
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
      admin: { mustChange: adminSession.mustChange },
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
    var order = f.order || (Number(DB.one('SELECT COUNT(*) AS n FROM subjects').n) || 0) + 1;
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
    var order = f.order || (Number(DB.one('SELECT COUNT(*) AS n FROM chapters WHERE subject_id = ?', [f.subjectId]).n) || 0) + 1;
    DB.run(
      'INSERT OR REPLACE INTO chapters (id, subject_id, title, description, ord) VALUES (?, ?, ?, ?, ?)',
      [nextId, f.subjectId, f.title, f.description, order]
    );
    return { id: nextId, subjectId: f.subjectId, title: f.title, description: f.description, order: order };
  }

  function saveLecture(body, id) {
    var existing = id ? DB.one('SELECT * FROM lectures WHERE id = ?', [id]) : null;
    if (id && !existing) throw fail(404, 'Lecture not found.');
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
    var order = f.order || (Number(DB.one('SELECT COUNT(*) AS n FROM lectures').n) || 0) + 1;
    DB.run(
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
    );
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
    var allowed = { 'image/png': 1, 'image/jpeg': 1, 'image/jpg': 1, 'image/webp': 1, 'image/gif': 1, 'application/pdf': 1 };
    if (!allowed[mime]) throw fail(415, 'Only PNG, JPG, WEBP, GIF or PDF files are supported.');
    var res = parse(bridge.saveUpload(String(body.filename || 'upload'), dataUrl));
    if (res.error) throw fail(400, res.error);
    return res;
  }

  /* -------------------------------------------------------------- router */

  function route(pathname, method, body) {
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
      return publicContent();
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
      return saveUpload(body);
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
      if (hit) {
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
      if (body.workspace !== undefined) patch.push(['workspace', JSON.stringify(window.AllenCatalog.read(body.workspace))]);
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
      return { ok: true, settings: settingsMap() };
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

    if (pathname === '/api/progress') {
      if (!isUnlocked(settingsMap())) throw fail(401, 'Please enter your access code.');
      var studentKey = (readStudent() || {}).name || 'guest';
      if (method === 'GET') {
        DB.run("UPDATE OR IGNORE progress SET student = ? WHERE student = ''", [studentKey]);
        return { progress: DB.all('SELECT lecture_id, percent, seconds, updated_at FROM progress WHERE student = ?', [studentKey])
          .map(function (r) { return { lectureId: r.lecture_id, percent: Number(r.percent), seconds: Number(r.seconds), watched: Number(r.percent) >= 100, updatedAt: r.updated_at }; }) };
      }
      if (method === 'POST' || method === 'PUT') {
        if (!Array.isArray(body.entries) || body.entries.length > 100) throw fail(400, 'Invalid progress');
        var updates = body.entries.filter(function (entry) {return entry && entry.lectureId;}).map(function (entry) {
          var lecture = str(entry.lectureId,80);
          return ['INSERT OR REPLACE INTO progress (id, lecture_id, student, percent, seconds, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
            [JSON.stringify([studentKey, lecture]), lecture, studentKey, entry.watched ? 100 : Math.max(0, Math.min(int(entry.percent, 0), 100)), Math.max(0,int(entry.seconds,0)), entry.updatedAt || nowIso()]];
        });
        if (updates.length) DB.batch(updates);
        return { ok: true };
      }
    }

    throw fail(404, 'Unknown API route.');
  }

  /* --------------------------------------------------------------- boot */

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
