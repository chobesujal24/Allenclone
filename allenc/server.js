'use strict';
/**
 * AllenC — a self-hosted study app you control from an admin panel.
 * Zero runtime dependencies: Node's http module + SQLite.
 *
 *   Student app   ->  http://localhost:3000/
 *   Admin panel   ->  http://localhost:3000/admin
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./lib/store');
const catalog = require('./public/js/catalog');
const auth = require('./lib/auth');
const allie = require('./public/js/allie-core');
const accounts = require('./lib/accounts');
const core = require('./public/js/account-core');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const UPLOAD_DIR = path.join(ROOT, 'uploads');

const MAX_JSON_BODY = 1024 * 1024;
const MAX_UPLOAD_BODY = 15 * 1024 * 1024;
const MAX_LIBRARY_BODY = 24 * 1024 * 1024;
const MAX_MEDIA_BODY = 52 * 1024 * 1024;

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const fail = (res, status, message) => json(res, status, { error: message });

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req, limit = MAX_JSON_BODY) {
  const buf = await readBody(req, limit);
  if (!buf.length) return {};
  try {
    const parsed = JSON.parse(buf.toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    throw Object.assign(new Error('Invalid JSON body'), { status: 400 });
  }
}

const str = (value, max = 400) =>
  typeof value === 'string' ? value.replace(/\u0000/g, '').trim().slice(0, max) : '';
const bool = (value) => value === true || value === 'true' || value === 1 || value === '1';
const int = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const color = (value, fallback = '#5B45F5') => (COLOR_RE.test(String(value)) ? String(value) : fallback);

function cleanUrl(value) {
  const v = str(value, 1200);
  if (!v) return '';
  if (/^https?:\/\/[^\s]+$/i.test(v)) return v;
  if (/^\/[^\s]*$/.test(v)) return v;
  return '';
}

/** Subject artwork can be a bundled icon name, an uploaded file or an https image. */
function cleanIcon(value, fallback = 'general') {
  const v = str(value, 600);
  if (/^[a-z0-9-]{1,40}$/i.test(v)) return v;
  if (/^\/(uploads|assets)\/[A-Za-z0-9._/-]+$/.test(v)) return v;
  if (/^https?:\/\/[^\s"'()`]+$/i.test(v)) return v;
  return fallback;
}

function sortByOrder(list) {
  return list.sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.name || a.title || '').localeCompare(String(b.name || b.title || '')));
}

/* ------------------------------------------------------------------ */
/* auth                                                                */
/* ------------------------------------------------------------------ */

/* With accounts on, `req.account` is set and everyone is the admin of their own library.
   A PIN, when they set one, is asked for on top. Without accounts, the owner password applies. */
function adminFromReq(req, db) {
  if (req.account) {
    if (!db.admin.passwordHash) return { role: 'admin' };
    const pin = auth.verifyToken(req.headers['x-allen-pin']);
    return pin && pin.role === 'admin' && pin.uid === req.account.uid && pin.v === String(db.admin.passwordHash).slice(0, 12) ? pin : null;
  }
  const token = auth.parseCookies(req.headers.cookie).adm;
  const payload = auth.verifyToken(token);
  if (!payload || payload.role !== 'admin') return null;
  const stamp = String(db.admin.passwordHash || '').slice(0, 12);
  if (payload.v !== stamp) return null; // invalidated by password change
  return payload;
}

function revocations(db) {
  try { return JSON.parse(db.settings.revoked || '{}') || {}; } catch { return {}; }
}

function studentFromReq(req, db) {
  if (req.account) return { role: 'student', name: str(core.parse(db.settings.workspace, {}).name, 60) || 'Student' };
  const token = auth.parseCookies(req.headers.cookie).stu;
  const payload = auth.verifyToken(token);
  if (!payload || payload.role !== 'student') return null;
  if (db.settings.requireCode) {
    const expected = auth.sha256(`${db.settings.accessCode}`);
    if (payload.codeHash !== expected) return null; // code changed by admin
  }
  // "Log out of all devices" rejects every session this student opened earlier.
  const cut = revocations(db)[auth.sha256(String(payload.name))];
  if (cut && !(payload.iat > cut)) return null;
  return payload;
}

function contentUnlocked(req, db) {
  if (req.account) return true;
  if (!db.settings.requireCode) return true;
  if (adminFromReq(req, db)) return true;
  return Boolean(studentFromReq(req, db));
}

/* login rate limiting (in-memory, per IP) */
const attempts = new Map();
function tooManyAttempts(ip) {
  const entry = attempts.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.first > 10 * 60 * 1000) {
    attempts.delete(ip);
    return false;
  }
  return entry.count >= 10;
}
function noteFailure(ip) {
  const entry = attempts.get(ip);
  if (!entry || Date.now() - entry.first > 10 * 60 * 1000) {
    attempts.set(ip, { first: Date.now(), count: 1 });
  } else {
    entry.count += 1;
  }
}

/* ------------------------------------------------------------------ */
/* public payloads                                                     */
/* ------------------------------------------------------------------ */

function publicContent(db) {
  const visibleSubjects = db.subjects.filter((s) => s.visible !== false);
  const subjectIds = new Set(visibleSubjects.map((s) => s.id));
  const lectures = db.lectures
    .filter((l) => l.published !== false && subjectIds.has(l.subjectId))
    .sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.createdAt).localeCompare(String(b.createdAt)));

  return {
    settings: {
      appName: db.settings.appName,
      tagline: db.settings.tagline,
      support: db.settings.support,
      workspace: catalog.publish(db.settings.workspace),
      requireCode: db.settings.requireCode,
    },
    subjects: sortByOrder(
      visibleSubjects.map((s) => ({
        id: s.id,
        name: s.name,
        icon: s.icon,
        color: s.color,
        description: s.description,
        order: s.order || 0,
        chapterCount: db.chapters.filter((c) => c.subjectId === s.id).length,
        lectureCount: lectures.filter((l) => l.subjectId === s.id).length,
      }))
    ),
    chapters: db.chapters
      .filter((c) => subjectIds.has(c.subjectId))
      .sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.title).localeCompare(String(b.title)))
      .map((c) => ({ id: c.id, subjectId: c.subjectId, title: c.title, description: c.description || '', order: c.order || 0 })),
    lectures: lectures.map((l) => ({
      id: l.id,
      subjectId: l.subjectId,
      chapterId: l.chapterId,
      title: l.title,
      faculty: l.faculty,
      description: l.description,
      sourceType: l.sourceType,
      classType: l.classType || 'offline',
      sourceUrl: l.sourceUrl,
      thumbnail: l.thumbnail,
      notesUrl: l.notesUrl,
      durationMin: l.durationMin,
      free: l.free,
      order: l.order || 0,
      scheduledAt: l.scheduledAt || '',
      createdAt: l.createdAt,
    })),
    announcements: db.announcements
      .filter((a) => a.active !== false)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((a) => ({ id: a.id, title: a.title, body: a.body, createdAt: a.createdAt })),
  };
}

function adminPayload(db) {
  return {
    // The Allie API key never leaves the server, not even in backups.
    settings: { ...db.settings, allie: JSON.stringify(allie.masked(allie.read(db.settings.allie))), feedback: undefined, requests: undefined, revoked: undefined },
    subjects: sortByOrder(db.subjects.map((s) => ({ ...s }))),
    chapters: sortByOrder(db.chapters.map((c) => ({ ...c }))),
    lectures: db.lectures
      .map((l) => ({ ...l }))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    announcements: db.announcements
      .map((a) => ({ ...a }))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    admin: { mustChange: Boolean(db.admin.mustChange), hasPin: Boolean(db.admin.passwordHash) },
    meta: { updatedAt: db.updatedAt, version: db.version },
  };
}

/* ------------------------------------------------------------------ */
/* entity normalisers                                                  */
/* ------------------------------------------------------------------ */

function subjectFields(body, existing = {}) {
  // Partial PUT (e.g. { visible: false }) keeps the existing name/text.
  const name = body.name === undefined ? existing.name || '' : str(body.name, 60);
  if (!name) throw Object.assign(new Error('Subject name is required'), { status: 400 });
  return {
    name,
    icon: body.icon === undefined ? existing.icon || 'general' : cleanIcon(body.icon, 'general'),
    color: color(body.color, existing.color || '#5B45F5'),
    description: body.description === undefined ? existing.description || '' : str(body.description, 300),
    visible: body.visible === undefined ? existing.visible !== false : bool(body.visible),
    order: body.order === undefined ? existing.order || 0 : int(body.order, 0),
  };
}

function chapterFields(body, db, existing = {}) {
  const title = body.title === undefined ? existing.title || '' : str(body.title, 120);
  if (!title) throw Object.assign(new Error('Chapter title is required'), { status: 400 });
  const subjectId = str(body.subjectId, 60) || existing.subjectId;
  if (!db.subjects.some((s) => s.id === subjectId)) {
    throw Object.assign(new Error('Pick a valid subject for this chapter'), { status: 400 });
  }
  return {
    title,
    subjectId,
    description: body.description === undefined ? existing.description || '' : str(body.description, 600),
    order: body.order === undefined ? existing.order || 0 : int(body.order, 0),
  };
}

/* Same rule as Bridge.java: only token/session headers and content-type from ALLEN reach the
   app. Cookies, caching and every other upstream header are dropped. */
function allenResponseHeaders(headers) {
  const forwarded = {};
  const entries = headers && typeof headers.entries === 'function' ? headers.entries() : Object.entries(headers || {});
  for (const [name, value] of entries) {
    const lower = String(name).toLowerCase();
    if (lower.startsWith('x-') || lower === 'sessionid' || lower === 'session_id' || lower === 'authorization' || lower === 'content-type') forwarded[lower] = String(value);
  }
  return forwarded;
}

// Class times Allie reads out. Hosts usually run in UTC; the classes follow Indian time.
const TIME_ZONE = (() => {
  const zone = process.env.ALLENC_TIME_ZONE || 'Asia/Kolkata';
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return zone; } catch { console.warn(`ALLENC_TIME_ZONE "${zone}" is not a time zone; using Asia/Kolkata.`); return 'Asia/Kolkata'; }
})();
const SOURCE_TYPES = new Set(['none', 'youtube', 'mp4', 'hls', 'link', 'pdf']);

function recordLectureChange(db, id, body) {
  const doc = catalog.read(db.settings.workspace), marks = doc.allenMarks || { lectures: {} };
  const previous = marks.lectures[id] || {};
  marks.lectures[id] = { ...previous, localEdited: body.importSource !== 'allen', sourceId: body.sourceId || previous.sourceId || '' };
  db.settings = { ...db.settings, workspace: JSON.stringify(catalog.merge(db.settings.workspace, { allenMarks: marks })) };
}

function lectureFields(body, db, existing = {}) {
  // Partial PUT (e.g. { published: false }) keeps the existing title.
  const title = body.title === undefined ? existing.title || '' : str(body.title, 180);
  if (!title) throw Object.assign(new Error('Lecture title is required'), { status: 400 });
  const subjectId = str(body.subjectId, 60) || existing.subjectId;
  if (!db.subjects.some((s) => s.id === subjectId)) {
    throw Object.assign(new Error('Pick a valid subject for this lecture'), { status: 400 });
  }
  let chapterId = body.chapterId === undefined ? existing.chapterId || '' : str(body.chapterId, 60);
  if (chapterId) {
    const chapter = db.chapters.find((c) => c.id === chapterId);
    if (!chapter || chapter.subjectId !== subjectId) chapterId = '';
  }
  const sourceType = SOURCE_TYPES.has(body.sourceType) ? body.sourceType : existing.sourceType || 'none';
  const sourceUrl = body.sourceUrl === undefined ? existing.sourceUrl || '' : cleanUrl(body.sourceUrl);
  const updatingSource = !existing.id || body.sourceType !== undefined || body.sourceUrl !== undefined;
  if (updatingSource && sourceType !== 'none' && !sourceUrl) {
    throw Object.assign(new Error('Add a link for the selected lecture format'), { status: 400 });
  }
  const scheduledAt = body.scheduledAt === undefined ? existing.scheduledAt || '' : str(body.scheduledAt, 40);
  return {
    title,
    subjectId,
    chapterId,
    faculty: body.faculty === undefined ? existing.faculty || '' : str(body.faculty, 80),
    description: body.description === undefined ? existing.description || '' : str(body.description, 2000),
    classType: ['live', 'recorded', 'offline'].includes(body.classType) ? body.classType : existing.classType || (sourceType === 'none' ? 'offline' : 'recorded'),
    sourceType,
    sourceUrl,
    thumbnail: body.thumbnail === undefined ? existing.thumbnail || '' : cleanUrl(body.thumbnail),
    notesUrl: body.notesUrl === undefined ? existing.notesUrl || '' : cleanUrl(body.notesUrl),
    durationMin: body.durationMin === undefined ? existing.durationMin || 0 : Math.max(0, int(body.durationMin, 0)),
    free: body.free === undefined ? Boolean(existing.free) : bool(body.free),
    published: body.published === undefined ? existing.published !== false : bool(body.published),
    scheduledAt,
    order: body.order === undefined ? existing.order || 0 : int(body.order, 0),
  };
}

/* ------------------------------------------------------------------ */
/* static files                                                        */
/* ------------------------------------------------------------------ */

function serveFile(req, res, filePath, cacheControl) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;

  const ext = path.extname(filePath).toLowerCase();
  const etag = `W/"${stat.size.toString(16)}-${stat.mtimeMs.toString(16)}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag });
    res.end();
    return true;
  }

  let cache = 'no-cache';
  if (filePath.startsWith(path.join(PUBLIC_DIR, 'assets')) || filePath.startsWith(UPLOAD_DIR)) {
    cache = 'public, max-age=604800';
  }

  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cacheControl || cache,
    // A picture kept by a shared browser is only reused for the same signed-in account.
    ...(cacheControl ? { Vary: 'Cookie' } : {}),
    ETag: etag,
    'Accept-Ranges': 'bytes',
  };

  // support range requests for uploaded media
  const range = req.headers.range;
  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const [startRaw, endRaw] = range.replace('bytes=', '').split('-');
    const start = startRaw ? Number(startRaw) : Math.max(0, stat.size - Number(endRaw));
    let end = startRaw && endRaw ? Number(endRaw) : stat.size - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return true;
    }
    end = Math.min(end, stat.size - 1);
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    headers['Content-Length'] = end - start + 1;
    res.writeHead(206, headers);
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(filePath, { start, end }).pipe(res);
    return true;
  }

  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function safePath(base, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\u0000')) return null;
  const normalized = path.normalize(decoded).replace(/^([/\\])+/, '');
  const full = path.join(base, normalized);
  const baseWithSep = base.endsWith(path.sep) ? base : base + path.sep;
  if (full !== base && !full.startsWith(baseWithSep)) return null;
  return full;
}

/* ------------------------------------------------------------------ */
/* request handler                                                     */
/* ------------------------------------------------------------------ */

async function handle(req, res) {
  const url = new URL(req.url, 'http://internal');
  const pathname = url.pathname;


  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // A local Supabase (http://127.0.0.1:54321) is not covered by https:, so its origin is named.
  const local = accounts.config().url.startsWith('http://') ? ` ${accounts.config().url}` : '';
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https: blob:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self'",
    "font-src 'self' data:",
    `connect-src 'self' https:${local}`,
    "worker-src 'self' blob:",
    "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
    "object-src 'none'",
  ].join('; '));

  if (pathname.startsWith('/api/')) {
    const result = await dispatch({
      pathname, method: req.method, headers: req.headers,
      ip: req.socket.remoteAddress || 'unknown', read: (limit) => readJson(req, limit), raw: (limit) => readBody(req, limit),
    }, store);
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
    return;
  }

  /* ---------------- static ---------------- */


  if (req.method === 'GET' || req.method === 'HEAD') {
    if (pathname === '/js/supabase-config.js') {
      res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : accounts.configScript());
    }
    if (pathname.startsWith('/uploads/')) {
      // With accounts on, a file is only served to the account it belongs to.
      const account = accounts.config().enabled ? accounts.fromCookie(req) : null;
      if (accounts.config().enabled && !account) return fail(res, 404, 'Not found.');
      const file = safePath(account ? accounts.uploadsOf(account.uid) : UPLOAD_DIR, pathname.replace(/^\/uploads\//, ''));
      if (file && !/[\\/]accounts[\\/]/.test(pathname) && serveFile(req, res, file, account ? 'private, max-age=604800' : undefined)) return;
      return fail(res, 404, 'Not found.');
    }
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (relative === 'admin' || relative === 'admin/') {
      if (serveFile(req, res, path.join(PUBLIC_DIR, 'admin.html'))) return;
    }
    const candidates = [path.join(PUBLIC_DIR, relative)];
    if (!path.extname(relative)) candidates.push(path.join(PUBLIC_DIR, `${relative}.html`));
    for (const candidate of candidates) {
      if (!candidate.startsWith(PUBLIC_DIR)) continue;
      if (serveFile(req, res, candidate)) return;
    }
  }

  fail(res, 404, 'Not found.');
}

/* ------------------------------------------------------------------ */

/** Shared Fetch response contract. Only the storage adapter differs between
 * the standalone Node/SQLite deployment and a managed Next.js preview. */
async function dispatch(req, store) {
  const { pathname, ip } = req;
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  const reply = (status, body) => Response.json(body, { status, headers });
  const reject = (status, error) => reply(status, { error });
  if (accounts.config().enabled) {
    req.account = accounts.fromHeader(req);
    const answer = await cloudRoute(req, store, { headers, reply, reject });
    if (answer) return answer;
    store = accounts.storeFor(req.account.uid); // everything below works on this account only
  }
  const db = store.load();
  /* ---------------- student API ---------------- */

  if (pathname === '/api/health') return reply(200, { ok: true, uptime: process.uptime() });

  if (pathname === '/api/session' && req.method === 'GET') {
    const student = studentFromReq(req, db);
    return reply(200, {
      admin: Boolean(adminFromReq(req, db)),
      student: student ? { name: student.name || 'Student' } : null,
      unlocked: contentUnlocked(req, db),
      requireCode: Boolean(db.settings.requireCode),
      appName: db.settings.appName,
      tagline: db.settings.tagline,
      ...(req.account ? { cloud: true, account: accountView(req.account, db) } : {}),
    });
  }

  if (pathname === '/api/session' && req.method === 'POST') {
    const body = await req.read();
    const name = str(body.name, 60) || 'Student';
    if (db.settings.requireCode) {
      const given = str(body.code, 40);
      if (!given || given.toLowerCase() !== String(db.settings.accessCode).toLowerCase()) {
        return reject(401, 'That access code is not valid. Ask your mentor for the current code.');
      }
    }
    const token = auth.signToken(
      { role: 'student', name, iat: Date.now(), codeHash: auth.sha256(`${db.settings.accessCode}`) },
      30 * 24 * 3600
    );
    headers.set('Set-Cookie', auth.serializeCookie('stu', token, { maxAge: 30 * 24 * 3600 }));
    return reply(200, { ok: true, name });
  }

  if (pathname === '/api/session' && req.method === 'DELETE') {
    headers.set('Set-Cookie', auth.serializeCookie('stu', '', { maxAge: 0 }));
    return reply(200, { ok: true });
  }

  if (pathname === '/api/session/revoke' && req.method === 'POST') {
    const student = studentFromReq(req, db);
    if (student) {
      const cut = revocations(db);
      cut[auth.sha256(String(student.name))] = Date.now();
      db.settings = { ...db.settings, revoked: JSON.stringify(Object.fromEntries(Object.entries(cut).slice(-2000))) };
      store.saveNow();
    }
    headers.set('Set-Cookie', auth.serializeCookie('stu', '', { maxAge: 0 }));
    return reply(200, { ok: true });
  }

  if (pathname === '/api/icons' && req.method === 'GET') {
    // subject artwork shipped with the app (extracted from the original icon set)
    const { icons } = require('./public/assets/subjects/index.json');
    return reply(200, { icons });
  }

  if (pathname === '/api/content' && req.method === 'GET') {
    if (!contentUnlocked(req, db)) {
      return reply(401, { error: 'locked', requireCode: Boolean(db.settings.requireCode) });
    }
    return reply(200, { ...publicContent(db), allie: allie.publicView(allie.read(db.settings.allie)) });
  }

  if (pathname === '/api/progress') {
    if (!contentUnlocked(req, db)) return reject(401, 'Please enter your access code.');
    const device = req.headers['x-study-device'] || '';
    const session = studentFromReq(req, db);
    // Anonymous devices must never share a single, public progress row.
    if (!req.account && !/^[a-f0-9-]{32,64}$/i.test(device)) {
      return req.method === 'GET' ? reply(200, { progress: [] }) : reject(400, 'Missing device profile.');
    }
    const owner = req.account ? req.account.uid : auth.sha256(`${device}:${session?.name || 'guest'}`);
    const visible = new Set(publicContent(db).lectures.map(l => l.id));
    if (req.method === 'GET') {
      const progress = await store.readProgress(owner);
      return reply(200, { progress: progress.filter(row => visible.has(row.lectureId)) });
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      const { entries } = await req.read();
      if (!Array.isArray(entries) || entries.length > 100) return reject(400, 'Invalid progress.');
      const changes = entries.filter(entry => visible.has(entry?.lectureId)).map(entry => ({
        lectureId: entry.lectureId, updatedAt: store.now(),
        percent: entry.watched ? 100 : Math.max(0, Math.min(100, int(entry.percent))),
        seconds: Math.max(0, Math.min(864000, int(entry.seconds))),
      }));
      await store.writeProgress(owner, changes);
      return reply(200, { ok: true });
    }
  }

  /* ---------------- admin auth ---------------- */

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    if (tooManyAttempts(ip)) {
      return reject(429, 'Too many attempts. Wait a few minutes and try again.');
    }
    const body = await req.read();
    if (req.account && !db.admin.passwordHash) return reply(200, { ok: true, mustChange: false });
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password || !auth.verifyPassword(password, db.admin.salt, db.admin.passwordHash)) {
      noteFailure(ip);
      return reject(401, req.account ? 'Incorrect PIN.' : 'Incorrect password.');
    }
    attempts.delete(ip);
    const stamp = String(db.admin.passwordHash).slice(0, 12);
    if (req.account) return reply(200, { ok: true, mustChange: false, pin: auth.signToken({ role: 'admin', uid: req.account.uid, v: stamp }, 12 * 3600) });
    const token = auth.signToken({ role: 'admin', v: stamp }, 7 * 24 * 3600);
    headers.set('Set-Cookie', auth.serializeCookie('adm', token, { maxAge: 7 * 24 * 3600 }));
    return reply(200, { ok: true, mustChange: Boolean(db.admin.mustChange) });
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    headers.set('Set-Cookie', auth.serializeCookie('adm', '', { maxAge: 0 }));
    return reply(200, { ok: true });
  }

  if (pathname === '/api/admin/data' && req.method === 'GET') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const activity = await buildActivity(store, db);
    return reply(200, { ...adminPayload(db), activity, ...(req.account ? { account: accountView(req.account, db) } : {}) });
  }

  if (pathname === '/api/admin/pin' && req.method === 'POST' && req.account) {
    if (!adminFromReq(req, db)) return reject(401, 'Enter your admin PIN.');
    const pin = String((await req.read()).pin || '').trim();
    if (pin && !/^\d{4,8}$/.test(pin)) return reject(400, 'Use 4 to 8 digits.');
    const made = pin ? auth.hashPassword(pin) : {};
    db.admin = pin ? { salt: made.salt, passwordHash: made.passwordHash, mustChange: false, updatedAt: store.now() } : {};
    store.saveNow();
    return reply(200, { ok: true, hasPin: Boolean(pin), ...(pin ? { pin: auth.signToken({ role: 'admin', uid: req.account.uid, v: made.passwordHash.slice(0, 12) }, 12 * 3600) } : {}) });
  }

  /* ---------------- admin uploads ---------------- */

  if (pathname === '/api/admin/upload' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read(MAX_UPLOAD_BODY);
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    const match = /^data:([a-z0-9.+/-]+);base64,([a-z0-9+/=\s]+)$/i.exec(dataUrl);
    if (!match) return reject(400, 'Unsupported file.');
    const mime = match[1].toLowerCase();
    const allowed = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/webp': '.webp',
      'image/gif': '.gif',
      'application/pdf': '.pdf',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'audio/mpeg': '.mp3',
      'audio/mp4': '.m4a',
    };
    const ext = allowed[mime];
    if (!ext) return reject(415, 'Only PNG, JPG, WEBP, GIF, PDF, MP4, WEBM or MP3 files are supported.');
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length) return reject(400, 'That file looks empty.');
    if (buffer.length > 14 * 1024 * 1024) return reject(413, 'Keep uploads under 14 MB.');
    const file = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    await store.writeUpload(file, mime, buffer);
    return reply(201, { ok: true, url: `/uploads/${file}`, size: buffer.length });
  }

  if (pathname === '/api/admin/uploads') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    if (req.method === 'GET') return reply(200, { files: (await store.listUploads()).map((f) => ({ ...f, url: `/uploads/${f.name}`, used: uploadUses(db, `/uploads/${f.name}`) })) });
    if (req.method === 'DELETE') {
      const names = ((await req.read()).names || []).filter((n) => typeof n === 'string' && /^[\w-]+(?:\.[\w-]+)*$/.test(n)).slice(0, 500);
      if (!names.length) return reject(400, 'Choose at least one file.');
      await store.deleteUploads(names);
      return reply(200, { ok: true, removed: names.length });
    }
  }

  /* ---------------- admin: subjects ---------------- */

  if (pathname === '/api/admin/subjects' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read();
    const fields = subjectFields(body);
    const subject = { id: store.newId('sub'), ...fields };
    if (!body.order && body.order !== 0) subject.order = db.subjects.length + 1;
    db.subjects.push(subject);
    store.saveNow();
    return reply(201, { ok: true, subject });
  }

  const subjectMatch = /^\/api\/admin\/subjects\/([\w-]+)$/.exec(pathname);
  if (subjectMatch) {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const subject = db.subjects.find((s) => s.id === subjectMatch[1]);
    if (!subject) return reject(404, 'Subject not found.');
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await req.read();
      Object.assign(subject, subjectFields(body, subject));
      store.saveNow();
      return reply(200, { ok: true, subject });
    }
    if (req.method === 'DELETE') {
      const chapterIds = db.chapters.filter((c) => c.subjectId === subject.id).map((c) => c.id);
      db.subjects = db.subjects.filter((s) => s.id !== subject.id);
      db.chapters = db.chapters.filter((c) => c.subjectId !== subject.id);
      db.lectures = db.lectures.filter((l) => l.subjectId !== subject.id);
      store.saveNow();
      return reply(200, { ok: true, removedChapters: chapterIds.length });
    }
  }

  /* ---------------- admin: chapters ---------------- */

  if (pathname === '/api/admin/chapters' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read();
    const chapter = { id: store.newId('chap'), ...chapterFields(body, db) };
    if (body.order === undefined) {
      chapter.order = db.chapters.filter((c) => c.subjectId === chapter.subjectId).length + 1;
    }
    db.chapters.push(chapter);
    store.saveNow();
    return reply(201, { ok: true, chapter });
  }

  const chapterMatch = /^\/api\/admin\/chapters\/([\w-]+)$/.exec(pathname);
  if (chapterMatch) {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const chapter = db.chapters.find((c) => c.id === chapterMatch[1]);
    if (!chapter) return reject(404, 'Chapter not found.');
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await req.read();
      Object.assign(chapter, chapterFields(body, db, chapter));
      store.saveNow();
      return reply(200, { ok: true, chapter });
    }
    if (req.method === 'DELETE') {
      db.chapters = db.chapters.filter((c) => c.id !== chapter.id);
      db.lectures = db.lectures.filter((l) => l.chapterId !== chapter.id);
      store.saveNow();
      return reply(200, { ok: true });
    }
  }

  /* ---------------- admin: lectures ---------------- */

  if (pathname === '/api/admin/lectures' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read();
    const stamp = store.now();
    const lecture = {
      id: store.newId('lec'),
      ...lectureFields(body, db),
      createdAt: stamp,
      updatedAt: stamp,
    };
    if (body.order === undefined) lecture.order = db.lectures.length + 1;
    db.lectures.push(lecture);
    recordLectureChange(db, lecture.id, body);
    store.saveNow();
    return reply(201, { ok: true, lecture });
  }

  const lectureMatch = /^\/api\/admin\/lectures\/([\w-]+)$/.exec(pathname);
  if (lectureMatch && lectureMatch[1] !== 'bulk') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const lecture = db.lectures.find((l) => l.id === lectureMatch[1]);
    if (!lecture) return reject(404, 'Lecture not found.');
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await req.read();
      // ALLEN may only refresh a lecture it created itself and the owner never edited. Lectures
      // created by hand (or shipped with the library) have no sync mark and are never overwritten.
      const allenMark = catalog.read(db.settings.workspace).allenMarks.lectures[lecture.id];
      if (body.importSource === 'allen' && (!allenMark || allenMark.localEdited || !allenMark.sourceId)) return reply(200, { ok: true, skipped: true, lecture });
      Object.assign(lecture, lectureFields(body, db, lecture), { updatedAt: store.now() });
      recordLectureChange(db, lecture.id, body);
      store.saveNow();
      return reply(200, { ok: true, lecture });
    }
    if (req.method === 'DELETE') {
      db.lectures = db.lectures.filter((l) => l.id !== lecture.id);
      store.saveNow();
      return reply(200, { ok: true });
    }
  }

  /* ---------------- admin: announcements ---------------- */

  if (pathname === '/api/admin/announcements' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read();
    const title = str(body.title, 140);
    if (!title) return reject(400, 'Give the announcement a title.');
    const announcement = {
      id: store.newId('ann'),
      title,
      body: str(body.body, 1200),
      active: body.active === undefined ? true : bool(body.active),
      createdAt: store.now(),
    };
    db.announcements.push(announcement);
    store.saveNow();
    return reply(201, { ok: true, announcement });
  }

  const annMatch = /^\/api\/admin\/announcements\/([\w-]+)$/.exec(pathname);
  if (annMatch) {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const announcement = db.announcements.find((a) => a.id === annMatch[1]);
    if (!announcement) return reject(404, 'Announcement not found.');
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await req.read();
      if (body.title !== undefined) {
        const title = str(body.title, 140);
        if (!title) return reject(400, 'Give the announcement a title.');
        announcement.title = title;
      }
      if (body.body !== undefined) announcement.body = str(body.body, 1200);
      if (body.active !== undefined) announcement.active = bool(body.active);
      store.saveNow();
      return reply(200, { ok: true, announcement });
    }
    if (req.method === 'DELETE') {
      db.announcements = db.announcements.filter((a) => a.id !== announcement.id);
      store.saveNow();
      return reply(200, { ok: true });
    }
  }

  /* ---------------- admin: ALLEN proxy (CORS-free) ----------------
     Enforces the exact same HTTPS two-host allowlist as Bridge.java:
     only https://api.allen-live.in and https://allen.in are permitted. */

  if (pathname === '/api/admin/allen/request' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read(2 * 1024 * 1024);
    const allowedMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
    const reqMethod = String(body.method || 'GET').toUpperCase();
    const method = allowedMethods.includes(reqMethod) ? reqMethod : 'GET';
    let target;
    try { target = new URL(String(body.url || '')); } catch { target = null; }
    if (!target || target.protocol !== 'https:' || (target.port && target.port !== '443') || target.username || target.password || !['api.allen-live.in', 'allen.in'].includes(target.hostname)) {
      return reject(400, 'Only https://api.allen-live.in and https://allen.in can be called.');
    }
    const reqHeaders = {};
    const forbidden = /^(host|connection|content-length|transfer-encoding|expect|cookie|origin|referer|x-allen-pin)$/i;
    for (const [name, value] of Object.entries(body.headers || {})) {
      if (typeof value === 'string' && value.length < 4096 && !forbidden.test(name)) reqHeaders[name] = value;
    }
    if (!reqHeaders['Content-Type'] && !reqHeaders['content-type']) reqHeaders['Content-Type'] = 'application/json';
    const hasBody = method !== 'GET' && method !== 'HEAD' && typeof body.body === 'string' && body.body.length > 0;
    try {
      const answer = await fetch(target.href, {
        method,
        headers: reqHeaders,
        body: hasBody ? body.body : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(20000),
      });
      const chunks = []; let bytes = 0;
      if (answer.body) for await (const chunk of answer.body) {
        bytes += chunk.length;
        if (bytes > 2000000) throw new Error('ALLEN response exceeded the 2 MB safety limit. Narrow the request or use pagination.');
        chunks.push(chunk);
      }
      return reply(200, {
        status: answer.status,
        headers: allenResponseHeaders(answer.headers),
        body: Buffer.concat(chunks).toString('utf8'),
      });
    } catch (problem) {
      return reply(200, { status: 0, headers: {}, body: '', error: problem.message });
    }
  }

  /* ---------------- admin: settings + password ---------------- */

  if (pathname === '/api/admin/settings' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read(4 * 1024 * 1024);
    const s = { ...db.settings };
    // Each editor sends only its own keys, so saving one never resets another.
    if (body.workspace !== undefined) s.workspace = JSON.stringify((body.importSource === 'allen' ? catalog.mergeImported : catalog.merge)(s.workspace, body.workspace));
    if (body.appName !== undefined) {
      const name = str(body.appName, 40);
      if (!name) return reject(400, 'The app needs a name.');
      s.appName = name;
    }
    if (body.tagline !== undefined) s.tagline = str(body.tagline, 160);
    if (body.support !== undefined) s.support = str(body.support, 400);
    if (body.requireCode !== undefined) s.requireCode = bool(body.requireCode);
    if (body.accessCode !== undefined) {
      const code = str(body.accessCode, 40).replace(/[^A-Za-z0-9-_ ]/g, '');
      if (!code) return reject(400, 'The access code cannot be empty.');
      s.accessCode = code;
    }
    s.updatedAt = store.now();
    db.settings = s;
    store.saveNow();
    return reply(200, { ok: true, settings: adminPayload(db).settings });
  }

  if (pathname === '/api/admin/password' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read();
    const current = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const next = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!auth.verifyPassword(current, db.admin.salt, db.admin.passwordHash)) {
      return reject(400, 'Your current password is not correct.');
    }
    if (next.length < 8) return reject(400, 'Use at least 8 characters for the new password.');
    const hashed = auth.hashPassword(next);
    db.admin.salt = hashed.salt;
    db.admin.passwordHash = hashed.passwordHash;
    db.admin.mustChange = false;
    db.admin.updatedAt = store.now();
    store.saveNow();
    // re-issue cookie so the current session stays valid after the stamp changes
    const token = auth.signToken({ role: 'admin', v: db.admin.passwordHash.slice(0, 12) }, 7 * 24 * 3600);
    headers.set('Set-Cookie', auth.serializeCookie('adm', token, { maxAge: 7 * 24 * 3600 }));
    return reply(200, { ok: true });
  }

  /* ---------------- Allie AI doubts ---------------- */

  if (pathname === '/api/doubts' || pathname.startsWith('/api/doubts/')) {
    if (!contentUnlocked(req, db)) return reject(401, 'Please enter your access code.');
    const owner = doubtOwner(req, db);
    if (!owner) return req.method === 'GET' && pathname === '/api/doubts' ? reply(200, { doubts: [], config: allie.publicView(allie.read(db.settings.allie)) }) : reject(400, 'Missing device profile.');
    const cfg = allie.read(db.settings.allie);
    if (pathname === '/api/doubts' && req.method === 'GET') {
      const list = await store.listDoubts(owner);
      return reply(200, { doubts: list.map(allie.summary), config: allie.publicView(cfg) });
    }
    if (pathname === '/api/doubts' && req.method === 'POST') {
      if (!cfg.enabled) return reject(403, allie.COPY.disabled);
      if (allieLimited(owner)) return reject(429, 'You have asked a lot of doubts in the last hour. Please try again a little later.');
      const body = await req.read(6 * 1024 * 1024);
      const text = str(body.text, 1500);
      if (allie.profane(text)) return reject(400, allie.COPY.profanity);
      const { image, imageData, error } = await doubtImage(body, cfg, store);
      if (error) return reject(...error);
      if (!text && !image) return reject(400, 'Explain your question clearly so we can give a better answer');
      const subject = db.subjects.find((s) => s.id === body.subjectId && s.visible !== false);
      const student = studentFromReq(req, db);
      const stamp = store.now();
      const doubt = {
        id: store.newId('dbt'), owner, name: bool(body.anonymous) ? 'Anonymous' : (student?.name || 'Student'), anonymous: bool(body.anonymous),
        subjectId: subject?.id || '', subject: subject?.name || '', language: allie.LANGUAGES.includes(body.language) ? body.language : 'English',
        course: str(body.course, 120), concise: body.mode === 'short' || body.mode === 'concise', mode: body.mode === 'guided' ? 'guided' : body.mode === 'short' || body.mode === 'concise' ? 'short' : 'detailed', status: 'thinking', followUps: 0, createdAt: stamp, updatedAt: stamp,
        messages: [allie.message('student', text, image ? { image } : null)],
      };
      await allieAnswer(db, doubt, { imageData });
      doubt.updatedAt = store.now();
      await store.saveDoubt(doubt);
      return reply(201, { doubt: allie.studentView(doubt) });
    }
    const one = /^\/api\/doubts\/([\w-]+)(?:\/(messages|resolve|escalate))?$/.exec(pathname);
    if (!one) return reject(404, 'Unknown API route.');
    const doubt = await store.getDoubt(one[1]);
    if (!doubt || doubt.owner !== owner) return reject(404, 'This doubt is not available.');
    if (!one[2] && req.method === 'GET') return reply(200, { doubt: allie.studentView(doubt) });
    if (req.method !== 'POST') return reject(405, 'Method not allowed.');
    if (one[2] === 'messages') {
      const body = await req.read(6 * 1024 * 1024);
      const text = str(body.text, 1500);
      if (doubt.status === 'replied') return reject(409, allie.COPY.followUpClosed);
      if (doubt.status === 'resolved' || doubt.status === 'closed') return reject(409, allie.COPY.replyNotAllowed);
      if ((doubt.followUps || 0) >= cfg.followUps) return reject(429, allie.COPY.followUpLimit);
      if (allie.profane(text)) return reject(400, allie.COPY.profanity);
      if (doubt.status !== 'sent' && allieLimited(owner)) return reject(429, 'You have asked a lot of doubts in the last hour. Please try again a little later.');
      const { image, imageData, error } = await doubtImage(body, cfg, store);
      if (error) return reject(...error);
      if (!text && !image) return reject(400, 'Type your message first.');
      doubt.messages.push(allie.message('student', text, image ? { image } : null));
      doubt.followUps = (doubt.followUps || 0) + 1;
      if (doubt.status !== 'sent') await allieAnswer(db, doubt, { imageData });
      doubt.updatedAt = store.now();
      await store.saveDoubt(doubt);
      return reply(200, { doubt: allie.studentView(doubt) });
    }
    if (one[2] === 'resolve') {
      if (doubt.status === 'closed') return reject(409, allie.COPY.closed);
      if (doubt.status !== 'resolved') {
        doubt.status = 'resolved';
        doubt.messages.push(allie.message('system', allie.COPY.resolved, { kind: 'resolved' }));
        doubt.updatedAt = store.now();
        await store.saveDoubt(doubt);
      }
      return reply(200, { doubt: allie.studentView(doubt) });
    }
    if (one[2] === 'escalate') {
      if (doubt.status === 'resolved' || doubt.status === 'closed') return reject(409, allie.COPY.replyNotAllowed);
      if (doubt.status !== 'sent') {
        doubt.status = 'sent';
        doubt.messages.push(allie.message('system', allie.COPY.sentToTeacher, { kind: 'sent' }));
        doubt.updatedAt = store.now();
        await store.saveDoubt(doubt);
      }
      return reply(200, { doubt: allie.studentView(doubt) });
    }
  }

  if (pathname === '/api/feedback' && req.method === 'POST') {
    if (!contentUnlocked(req, db)) return reject(401, 'Please enter your access code.');
    const body = await req.read();
    const rating = int(body.rating, 0);
    if (rating < 1 || rating > 5) return reject(400, 'Choose a rating from 1 to 5 stars.');
    let list = [];
    try { list = JSON.parse(db.settings.feedback || '[]'); } catch { list = []; }
    if (!Array.isArray(list)) list = [];
    const student = studentFromReq(req, db);
    list.unshift({ id: store.newId('fb'), rating, comment: str(body.comment, 600), name: student?.name || 'Student', createdAt: store.now() });
    db.settings = { ...db.settings, feedback: JSON.stringify(list.slice(0, 200)) };
    store.saveNow();
    return reply(201, { ok: true });
  }

  if (pathname === '/api/requests' && req.method === 'POST') {
    if (!contentUnlocked(req, db)) return reject(401, 'Please enter your access code.');
    const body = await req.read();
    const kind = str(body.kind, 20);
    if (!['counsellor', 'friend'].includes(kind)) return reject(400, 'Unknown request.');
    if (kind === 'friend' && !str(body.note, 400)) return reject(400, 'Add a short note first.');
    if (allieLimited(`requests:${ip}`)) return reject(429, 'Too many requests. Please try again later.');
    const list = readList(db.settings.requests);
    // "Help a friend" is anonymous, so the sender's name is never stored.
    list.unshift({ id: store.newId('req'), kind, name: kind === 'friend' ? 'Anonymous' : (studentFromReq(req, db)?.name || str(body.name, 60) || 'Student'), who: str(body.who, 80), slot: str(body.slot, 60), note: str(body.note, 400), createdAt: store.now() });
    db.settings = { ...db.settings, requests: JSON.stringify(list.slice(0, 200)) };
    store.saveNow();
    return reply(201, { ok: true });
  }
  const reqMatch = /^\/api\/admin\/requests\/([\w-]+)$/.exec(pathname);
  if (reqMatch && req.method === 'DELETE') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    db.settings = { ...db.settings, requests: JSON.stringify(readList(db.settings.requests).filter((r) => r.id !== reqMatch[1])) };
    store.saveNow();
    return reply(200, { ok: true });
  }

  if (pathname === '/api/admin/allie' || pathname === '/api/admin/allie/test' || pathname === '/api/admin/allie/models') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    if (pathname === '/api/admin/allie' && req.method === 'GET') {
      const cfg = allie.read(db.settings.allie);
      return reply(200, { config: allie.masked(cfg), routes: allie.routerStatus(cfg), providers: allie.PROVIDERS, languages: allie.LANGUAGES });
    }
    if (pathname === '/api/admin/allie' && req.method === 'POST') {
      const cfg = allie.merge(db.settings.allie, await req.read());
      db.settings = { ...db.settings, allie: JSON.stringify(cfg), updatedAt: store.now() };
      store.saveNow();
      return reply(200, { ok: true, config: allie.masked(cfg), routes: allie.routerStatus(cfg) });
    }
    if (pathname === '/api/admin/allie/models' && req.method === 'POST') {
      const body = await req.read();
      try {
        return reply(200, { ok: true, models: await allie.listModels(body.draft ? allie.merge(db.settings.allie, body.draft) : allie.read(db.settings.allie)) });
      } catch (error) {
        return reply(200, { ok: false, error: error.message });
      }
    }
    if (pathname === '/api/admin/allie/test' && req.method === 'POST') {
      const body = await req.read();
      const cfg = body.draft ? allie.merge(db.settings.allie, body.draft) : allie.read(db.settings.allie);
      const question = str(body.question, 400) || 'In one sentence, what is Newton\u2019s second law?';
      if (cfg.provider === 'library') return reply(200, { ok: true, text: allie.libraryAnswer(question, publicContent(db)), model: 'library', ms: 0 });
      if (body.check === 'routes') return reply(200, { ok: true, routes: await allie.checkRoutes(cfg) });
      try {
        const pub = publicContent(db);
        let ws = {}; try { ws = JSON.parse(pub.settings?.workspace || '{}'); } catch { ws = {}; }
        const result = await allie.ask(cfg, [{ role: 'system', content: allie.systemPrompt(cfg, { appName: db.settings.appName, toolsEnabled: cfg.provider === 'custom' && cfg.enableTools !== false }) }, { role: 'user', content: question }], { timeout: 40000, mode: 'short', concise: true, toolContext: { content: pub, workspace: ws, timeZone: TIME_ZONE } });
        return reply(200, { ok: true, ...result });
      } catch (error) {
        return reply(200, { ok: false, error: error.message, attempts: error.attempts });
      }
    }
  }

  if (pathname === '/api/admin/doubts' && req.method === 'GET') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const list = await store.allDoubts();
    let feedback = [];
    try { feedback = JSON.parse(db.settings.feedback || '[]'); } catch { feedback = []; }
    return reply(200, { doubts: list.map(allie.ownerView), feedback: Array.isArray(feedback) ? feedback : [], requests: readList(db.settings.requests) });
  }

  const adminDoubt = /^\/api\/admin\/doubts\/([\w-]+)(?:\/(reply|close))?$/.exec(pathname);
  if (adminDoubt) {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const doubt = await store.getDoubt(adminDoubt[1]);
    if (!doubt) return reject(404, 'Doubt not found.');
    if (!adminDoubt[2] && req.method === 'DELETE') {
      await store.deleteDoubt(doubt.id);
      return reply(200, { ok: true });
    }
    if (adminDoubt[2] === 'reply' && req.method === 'POST') {
      const text = str((await req.read()).text, 3000);
      if (!text) return reject(400, 'Write a reply first.');
      const cfg = allie.read(db.settings.allie);
      doubt.messages.push(allie.message('teacher', text, { name: cfg.teacher }));
      doubt.status = 'replied';
      doubt.updatedAt = store.now();
      await store.saveDoubt(doubt);
      return reply(200, { ok: true, doubt: allie.studentView(doubt) });
    }
    if (adminDoubt[2] === 'close' && req.method === 'POST') {
      doubt.status = 'closed';
      doubt.messages.push(allie.message('system', allie.COPY.closed, { kind: 'closed' }));
      doubt.updatedAt = store.now();
      await store.saveDoubt(doubt);
      return reply(200, { ok: true, doubt: allie.studentView(doubt) });
    }
  }

  /* ---------------- admin: reorder, bulk, import, reset, feedback ---------------- */

  if (pathname === '/api/admin/reorder' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read();
    const list = { subjects: db.subjects, chapters: db.chapters, lectures: db.lectures }[body.kind];
    if (!list || !Array.isArray(body.ids)) return reject(400, 'Invalid reorder request.');
    const byId = new Map(list.map((item) => [item.id, item]));
    let idx = 1;
    for (const rawId of body.ids) {
      const item = byId.get(String(rawId));
      if (item) { item.order = idx; idx += 1; }
    }
    store.saveNow();
    return reply(200, { ok: true });
  }

  if (pathname === '/api/admin/lectures/bulk' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read();
    if (body.action === 'create') {
      const rows = Array.isArray(body.lectures) ? body.lectures : [];
      if (!rows.length || rows.length > 200) return reject(400, 'Add between 1 and 200 classes at a time.');
      const stamp = store.now();
      const created = rows.map((row, i) => ({ id: store.newId('lec'), ...lectureFields({ ...row, order: row.order === undefined ? db.lectures.length + i + 1 : row.order }, db), createdAt: stamp, updatedAt: stamp }));
      db.lectures.push(...created);
      created.forEach((l, i) => recordLectureChange(db, l.id, rows[i]));
      store.saveNow();
      return reply(201, { ok: true, affected: created.length, ids: created.map((l) => l.id) });
    }
    const idSet = new Set((Array.isArray(body.ids) ? body.ids : []).map((v) => str(v, 60)).filter(Boolean));
    if (!idSet.size) return reject(400, 'Select at least one lecture.');
    const action = str(body.action, 24);
    let affected = 0;
    if (action === 'delete') {
      const before = db.lectures.length;
      db.lectures = db.lectures.filter((l) => !idSet.has(l.id));
      affected = before - db.lectures.length;
    } else if (action === 'publish' || action === 'unpublish') {
      const target = action === 'publish';
      for (const l of db.lectures) {
        if (idSet.has(l.id)) { l.published = target; l.updatedAt = store.now(); affected += 1; }
      }
    } else if (action === 'shift-days') {
      const days = Math.max(-365, Math.min(365, int(body.days, 1)));
      for (const l of db.lectures) {
        if (idSet.has(l.id) && l.scheduledAt) {
          const d = new Date(l.scheduledAt);
          if (Number.isFinite(d.getTime())) {
            d.setDate(d.getDate() + days);
            l.scheduledAt = d.toISOString();
            l.updatedAt = store.now();
            affected += 1;
          }
        }
      }
    } else {
      return reject(400, 'Unsupported bulk action.');
    }
    store.saveNow();
    return reply(200, { ok: true, affected });
  }

  if (pathname === '/api/admin/import' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read(MAX_LIBRARY_BODY);
    const mode = body.mode === 'merge' ? 'merge' : 'replace';
    const counts = applyBackupImport(db, body.backup || body, mode, store, Boolean(req.account));
    store.saveNow();
    return reply(200, { ok: true, mode, counts });
  }

  if (pathname === '/api/admin/reset' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read();
    const target = str(body.target, 24);
    if (target === 'progress') {
      if (store.clearProgress) await store.clearProgress(str(body.lectureId, 60) || undefined);
      return reply(200, { ok: true });
    }
    if (target === 'doubts') {
      if (store.clearDoubts) await store.clearDoubts();
      return reply(200, { ok: true });
    }
    if (target === 'feedback') {
      db.settings = { ...db.settings, feedback: '[]', updatedAt: store.now() };
      store.saveNow();
      return reply(200, { ok: true });
    }
    if (target === 'demo' && catalog.isBlank(db.settings.workspace)) {
      const ws = catalog.read(db.settings.workspace), clean = core.fromPayload(core.blankPayload({ ...ws, ...ws.courses[0], code: db.settings.accessCode }), false);
      store.replace({ ...clean, settings: { workspace: clean.settings.workspace } });
      return reply(200, { ok: true });
    }
    if (target === 'demo') {
      const shared = require('./public/js/seed-data.js');
      const stamp = store.now();
      db.subjects = (shared.subjects || []).map((s, i) => ({ ...s, order: s.order ?? i + 1, visible: s.visible !== false }));
      db.chapters = (shared.chapters || []).map((c, i) => ({ ...c, description: c.description || '', order: c.order ?? i + 1 }));
      db.lectures = (shared.lectures || []).map((l, i) => ({
        ...l,
        classType: l.classType || (l.sourceType === 'none' ? 'offline' : 'recorded'),
        order: l.order ?? i + 1,
        free: Boolean(l.free),
        published: l.published !== false,
        scheduledAt: l.scheduledAt || '',
        thumbnail: l.thumbnail || '',
        notesUrl: l.notesUrl || '',
        description: l.description || '',
        faculty: l.faculty || '',
        sourceUrl: l.sourceUrl || '',
        createdAt: stamp,
        updatedAt: stamp,
      }));
      db.announcements = (shared.announcements || []).map((a) => ({ ...a, active: a.active !== false, createdAt: stamp }));
      db.settings = { ...db.settings, workspace: JSON.stringify(catalog.defaults), updatedAt: stamp };
      store.saveNow();
      return reply(200, { ok: true });
    }
    return reject(400, 'Choose a valid reset target.');
  }

  const fbMatch = /^\/api\/admin\/feedback\/([\w-]+)$/.exec(pathname);
  if (fbMatch && req.method === 'DELETE') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    let list = [];
    try { list = JSON.parse(db.settings.feedback || '[]'); } catch { list = []; }
    db.settings = { ...db.settings, feedback: JSON.stringify((Array.isArray(list) ? list : []).filter((f) => f && f.id !== fbMatch[1])), updatedAt: store.now() };
    store.saveNow();
    return reply(200, { ok: true });
  }

  return reject(404, 'Unknown API route.');
}

/* ---------------- accounts (Supabase) ---------------- */

const isDefaultLibrary = (db) => !catalog.isBlank(db.settings.workspace);
const accountView = (account, db) => ({ id: account.uid, email: account.email, code: db.settings.accessCode, isDefault: isDefaultLibrary(db) });

/** The local half of sync. public/js/cloud.js talks to Supabase with the user's own token and
 *  uses these routes to read and write this server's copy. native.js answers the same routes from
 *  the phone's database. Returns nothing when the request should carry on to the normal routes. */
async function cloudRoute(req, guestStore, { headers, reply, reject }) {
  const { pathname, method, account } = req;
  const is = (path, verb) => pathname === path && method === verb;

  if (is('/api/cloud/session', 'POST')) {
    const user = await accounts.verify((await req.read()).access_token);
    const db = accounts.storeFor(user.uid, user.who).load();
    headers.append('Set-Cookie', accounts.cookie(accounts.token(user), req));
    return reply(200, { ok: true, token: accounts.token(user), account: accountView(user, db) });
  }
  if (is('/api/session', 'DELETE') || is('/api/session/revoke', 'POST')) {
    if (account && pathname.endsWith('revoke')) accounts.storeFor(account.uid).metaSet('signedOutBefore', Date.now());
    headers.append('Set-Cookie', accounts.cookie('', req));
    return reply(200, { ok: true });
  }
  if (!account) {
    if (is('/api/health', 'GET')) return reply(200, { ok: true, uptime: process.uptime() });
    if (is('/api/icons', 'GET')) return reply(200, { icons: require('./public/assets/subjects/index.json').icons });
    if (is('/api/session', 'GET')) return reply(200, { admin: false, student: null, unlocked: false, requireCode: true, appName: 'ALLEN', tagline: 'Learn. Practice. Succeed.', cloud: true, account: null });
    return reject(401, 'Sign in to your account.');
  }
  if (is('/api/session', 'POST')) return reject(400, 'Sign in with your email and password.');
  if (!pathname.startsWith('/api/cloud/')) return null;

  const store = accounts.storeFor(account.uid), db = store.load(), payload = () => core.toPayload(db);
  const base = () => core.parse(store.metaGet('cloud.base'), null);

  // `check` answers "is there anything to send?" in a few bytes; `state` also carries the library.
  if (is('/api/cloud/check', 'GET') || is('/api/cloud/state', 'GET')) {
    const now = payload(), saved = base(), dirty = saved ? !core.same(now, saved) : false;
    if (!saved) store.metaSet('cloud.base', JSON.stringify(now)); // first look: this is where edits are counted from
    const answer = { account: account.uid, revision: Number(store.metaGet('cloud.revision')) || 0, dirty, mark: core.mark(now), isDefault: isDefaultLibrary(db), code: db.settings.accessCode };
    return reply(200, pathname.endsWith('check') ? answer : { ...answer, payload: now, base: saved || now });
  }
  // `payload` replaces the library; `base` alone records what the cloud now holds.
  if (is('/api/cloud/state', 'POST')) {
    const body = await req.read(MAX_LIBRARY_BODY);
    if (body.payload) {
      if (core.isEmptyPayload(body.payload)) return reject(400, 'That library is empty.');
      // Someone saved here while the newer copy was on its way: keep that edit and combine again.
      if (body.expect && body.expect !== core.mark(payload())) return reject(409, 'The library changed in the meantime.');
      const next = core.fromPayload(body.payload, body.isDefault === true);
      next.settings.allie = core.keepKeys(next.settings.allie, db.settings.allie);
      store.replace(next);
    }
    if (body.base) store.metaSet('cloud.base', JSON.stringify(body.base === true ? payload() : body.base));
    if (body.revision !== undefined) store.metaSet('cloud.revision', int(body.revision, 0));
    if (body.code) { db.settings.accessCode = str(body.code, 40); store.saveNow(); }
    return reply(200, { ok: true, changed: Boolean(body.payload) });
  }
  if (is('/api/cloud/forget', 'POST')) {
    accounts.forget(account.uid);
    headers.append('Set-Cookie', accounts.cookie('', req));
    return reply(200, { ok: true });
  }
  if (is('/api/cloud/seed', 'POST')) {
    // The default library may hold the owner's own edits, so Supabase has to confirm the owner.
    if (!(await accounts.ownsDefault((await req.read()).access_token, account.uid))) return reject(403, 'This account does not own the default library.');
    const from = guestStore.load();
    store.replace({ ...core.fromPayload(core.toPayload(from), true), settings: { ...core.fromPayload(core.toPayload(from), true).settings, allie: from.settings.allie || '', accessCode: core.DEFAULT_CODE } });
    for (const file of guestStore.listUploads()) {
      const to = path.join(store.uploadsDir, file.name);
      fs.mkdirSync(store.uploadsDir, { recursive: true });
      if (!fs.existsSync(to)) fs.copyFileSync(path.join(guestStore.uploadsDir, file.name), to);
    }
    return reply(200, { ok: true });
  }
  if (pathname === '/api/cloud/progress') {
    if (method === 'GET') return reply(200, { progress: store.readProgress(account.uid) });
    if (method === 'POST') {
      const { entries = [], removed = [] } = await req.read(4 * 1024 * 1024);
      const mine = new Map(store.readProgress(account.uid).map((r) => [r.lectureId, r]));
      const fresh = entries.filter((e) => e && str(e.lectureId, 80) && String(e.updatedAt) > String(mine.get(e.lectureId)?.updatedAt || ''))
        .map((e) => ({ lectureId: str(e.lectureId, 80), percent: Math.max(0, Math.min(100, int(e.percent))), seconds: Math.max(0, Math.min(864000, int(e.seconds))), updatedAt: str(e.updatedAt, 40) }));
      store.writeProgress(account.uid, fresh);
      for (const id of removed.slice(0, 3000)) store.clearProgress(str(id, 80));
      return reply(200, { ok: true, applied: fresh.length });
    }
  }
  if (is('/api/cloud/doubts/index', 'GET')) return reply(200, { doubts: store.listDoubts(account.uid).map((d) => ({ id: d.id, updatedAt: d.updatedAt })) });
  if (pathname === '/api/cloud/doubts') {
    if (method === 'GET') return reply(200, { doubts: store.listDoubts(account.uid) });
    if (method === 'POST') {
      const { doubts = [], removed = [] } = await req.read(MAX_LIBRARY_BODY);
      for (const d of doubts) {
        if (!d || !/^[\w-]{1,120}$/.test(d.id || '') || !Array.isArray(d.messages)) continue;
        const mine = store.getDoubt(d.id);
        if (!mine || (mine.owner === account.uid && String(d.updatedAt) > String(mine.updatedAt))) store.saveDoubt({ ...d, owner: account.uid });
      }
      for (const id of removed.slice(0, 3000)) if (store.getDoubt(String(id))?.owner === account.uid) store.deleteDoubt(String(id));
      return reply(200, { ok: true });
    }
  }
  if (is('/api/cloud/media', 'GET')) return reply(200, { files: store.listUploads().map((f) => ({ name: f.name, size: f.size })) });
  const media = /^\/api\/cloud\/media\/([\w-]+(?:\.[\w-]+)+)$/.exec(pathname);
  if (media && method === 'PUT') {
    const bytes = await req.raw(MAX_MEDIA_BODY);
    if (!MEDIA_NAME.test(media[1]) || !bytes.length) return reject(415, 'That file type is not supported.');
    store.writeUpload(media[1], '', bytes);
    return reply(200, { ok: true });
  }
  return reject(404, 'Unknown API route.');
}
const MEDIA_NAME = /\.(png|jpe?g|webp|gif|pdf|mp4|m4v|mov|webm|mp3|m4a)$/i;

/** Where an uploaded file is still shown, so the media list never hides a file in use. */
function uploadUses(db, url) {
  const uses = [];
  for (const l of db.lectures) if ([l.thumbnail, l.notesUrl, l.sourceUrl].includes(url)) uses.push(l.title);
  for (const s of db.subjects) if (s.icon === url) uses.push(s.name);
  if (String(db.settings.workspace || '').includes(JSON.stringify(url).slice(1, -1))) uses.push('Student app');
  if (/\/doubt-/.test(url)) uses.push('A student doubt');
  return uses.slice(0, 4);
}

/* ---------------- admin analytics + backup import helpers ---------------- */

async function buildActivity(store, db) {
  const lectureIds = new Set((db.lectures || []).map((l) => l.id));
  const rows = store.allProgress ? await store.allProgress() : [];
  const students = new Set();
  const byLecture = {};
  let completions = 0;
  let entries = 0;
  for (const r of rows) {
    if (!lectureIds.has(r.lectureId)) continue;
    entries += 1;
    if (r.student) students.add(r.student);
    const pct = Number(r.percent) || 0;
    if (pct >= 100) completions += 1;
    const slot = byLecture[r.lectureId] || (byLecture[r.lectureId] = { viewers: 0, completed: 0, sum: 0, avgPercent: 0 });
    slot.viewers += 1;
    if (pct >= 100) slot.completed += 1;
    slot.sum += pct;
  }
  for (const k of Object.keys(byLecture)) {
    byLecture[k].avgPercent = Math.round(byLecture[k].sum / byLecture[k].viewers);
    delete byLecture[k].sum;
  }
  const doubts = store.allDoubts ? await store.allDoubts() : [];
  let feedback = [];
  try { feedback = JSON.parse(db.settings.feedback || '[]'); } catch { feedback = []; }
  if (!Array.isArray(feedback)) feedback = [];
  const ratingCount = feedback.length;
  const ratingAvg = ratingCount ? Number((feedback.reduce((n, f) => n + (Number(f.rating) || 0), 0) / ratingCount).toFixed(1)) : 0;
  return {
    students: students.size,
    entries,
    completions,
    byLecture,
    doubtsTotal: doubts.length,
    doubtsWaiting: doubts.filter((d) => d.status === 'sent').length,
    ratingCount,
    ratingAvg,
  };
}

function applyBackupImport(db, raw, mode, store, isAccount = false) {
  if (!raw || typeof raw !== 'object') throw Object.assign(new Error('Choose a valid JSON backup file.'), { status: 400 });
  let settingsIn = raw.settings;
  // Android raw export stores settings as [{ key, value }, ...].
  if (Array.isArray(settingsIn)) {
    const map = {};
    for (const row of settingsIn) if (row && typeof row.key === 'string' && !row.key.startsWith('client.')) map[row.key] = row.value;
    settingsIn = map;
  }
  const hasCatalog = Array.isArray(raw.subjects) || Array.isArray(raw.chapters) || Array.isArray(raw.lectures) || Array.isArray(raw.announcements) || (settingsIn && typeof settingsIn === 'object');
  if (!hasCatalog) throw Object.assign(new Error('Backup JSON does not contain subjects, lectures or settings.'), { status: 400 });

  const stamp = store.now();
  const nextSubjects = mode === 'merge' ? db.subjects.map((x) => ({ ...x })) : [];
  const upsert = (arr, item) => {
    const i = arr.findIndex((x) => x.id === item.id);
    if (i >= 0) arr[i] = item; else arr.push(item);
  };

  if (Array.isArray(raw.subjects)) {
    raw.subjects.slice(0, 200).forEach((s, idx) => {
      if (!s || typeof s !== 'object') return;
      const normalized = subjectFields({
        name: s.name,
        icon: s.icon,
        color: s.color,
        description: s.description,
        visible: s.visible,
        order: s.order !== undefined ? s.order : s.ord !== undefined ? s.ord : idx + 1,
      });
      upsert(nextSubjects, { id: str(s.id, 60) || store.newId('sub'), ...normalized });
    });
  }

  const tempDb = { subjects: nextSubjects, chapters: [] };
  const nextChapters = mode === 'merge' ? db.chapters.filter((c) => nextSubjects.some((s) => s.id === c.subjectId)).map((x) => ({ ...x })) : [];
  if (Array.isArray(raw.chapters)) {
    raw.chapters.slice(0, 1000).forEach((c, idx) => {
      if (!c || typeof c !== 'object') return;
      const subjectId = str(c.subjectId || c.subject_id, 60);
      if (!nextSubjects.some((s) => s.id === subjectId)) return;
      const normalized = chapterFields({
        title: c.title,
        subjectId,
        description: c.description,
        order: c.order !== undefined ? c.order : c.ord !== undefined ? c.ord : idx + 1,
      }, tempDb);
      upsert(nextChapters, { id: str(c.id, 60) || store.newId('chap'), ...normalized });
    });
  }
  tempDb.chapters = nextChapters;

  const nextLectures = mode === 'merge' ? db.lectures.filter((l) => nextSubjects.some((s) => s.id === l.subjectId)).map((x) => ({ ...x })) : [];
  if (Array.isArray(raw.lectures)) {
    raw.lectures.slice(0, 3000).forEach((l, idx) => {
      if (!l || typeof l !== 'object') return;
      const subjectId = str(l.subjectId || l.subject_id, 60);
      if (!nextSubjects.some((s) => s.id === subjectId)) return;
      const srcType = l.sourceType || l.source_type || 'none';
      const srcUrl = l.sourceUrl !== undefined ? l.sourceUrl : l.source_url || '';
      const normalized = lectureFields({
        title: l.title,
        subjectId,
        chapterId: l.chapterId || l.chapter_id || '',
        faculty: l.faculty,
        description: l.description,
        classType: l.classType || l.class_type,
        sourceType: srcUrl ? srcType : 'none',
        sourceUrl: srcUrl,
        thumbnail: l.thumbnail,
        notesUrl: l.notesUrl !== undefined ? l.notesUrl : l.notes_url,
        durationMin: l.durationMin !== undefined ? l.durationMin : l.duration_min,
        free: l.free,
        published: l.published,
        scheduledAt: l.scheduledAt !== undefined ? l.scheduledAt : l.scheduled_at,
        order: l.order !== undefined ? l.order : l.ord !== undefined ? l.ord : idx + 1,
      }, tempDb);
      upsert(nextLectures, {
        id: str(l.id, 60) || store.newId('lec'),
        ...normalized,
        createdAt: str(l.createdAt || l.created_at, 40) || stamp,
        updatedAt: stamp,
      });
    });
  }

  const nextAnnouncements = mode === 'merge' ? db.announcements.map((x) => ({ ...x })) : [];
  if (Array.isArray(raw.announcements)) {
    raw.announcements.slice(0, 500).forEach((a) => {
      if (!a || typeof a !== 'object') return;
      const title = str(a.title, 140);
      if (!title) return;
      upsert(nextAnnouncements, {
        id: str(a.id, 60) || store.newId('ann'),
        title,
        body: str(a.body, 1200),
        active: a.active === undefined ? true : bool(a.active),
        createdAt: str(a.createdAt || a.created_at, 40) || stamp,
      });
    });
  }

  db.subjects = nextSubjects;
  db.chapters = nextChapters;
  db.lectures = nextLectures;
  db.announcements = nextAnnouncements;

  if (settingsIn && typeof settingsIn === 'object') {
    const nextSettings = { ...db.settings };
    if (settingsIn.appName) nextSettings.appName = str(settingsIn.appName, 40) || nextSettings.appName;
    if (settingsIn.tagline !== undefined) nextSettings.tagline = str(settingsIn.tagline, 160);
    if (settingsIn.support !== undefined) nextSettings.support = str(settingsIn.support, 400);
    if (settingsIn.requireCode !== undefined && !isAccount) nextSettings.requireCode = bool(settingsIn.requireCode);
    if (settingsIn.accessCode && !isAccount) {
      const code = str(settingsIn.accessCode, 40).replace(/[^A-Za-z0-9-_ ]/g, '');
      if (code) nextSettings.accessCode = code;
    }
    if (settingsIn.workspace !== undefined) nextSettings.workspace = JSON.stringify(catalog.adopt(nextSettings.workspace, settingsIn.workspace));
    if (settingsIn.allie !== undefined) {
      const imported = allie.importSettings(db.settings.allie, settingsIn.allie);
      if (imported) nextSettings.allie = JSON.stringify(imported);
    }
    nextSettings.updatedAt = stamp;
    db.settings = nextSettings;
  }

  return {
    subjects: db.subjects.length,
    chapters: db.chapters.length,
    lectures: db.lectures.length,
    announcements: db.announcements.length,
  };
}

/* ---------------- Allie helpers ---------------- */

function doubtOwner(req, db) {
  if (req.account) return req.account.uid;
  const device = req.headers['x-study-device'] || '';
  if (!/^[a-f0-9-]{32,64}$/i.test(device)) return null;
  const session = studentFromReq(req, db);
  return auth.sha256(`doubts:${device}:${session?.name || 'guest'}`);
}

function readList(raw) {
  try { const list = JSON.parse(raw || '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
}

async function doubtImage(body, cfg, store) {
  if (typeof body.image !== 'string' || !body.image) return { image: '', imageData: '' };
  if (!cfg.allowImages) return { error: [403, 'Photo doubts are turned off.'] };
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=\s]+)$/i.exec(body.image);
  if (!match) return { error: [415, 'Attach a PNG, JPG or WEBP photo of your doubt.'] };
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > 4 * 1024 * 1024) return { error: [413, 'Keep the photo under 4 MB.'] };
  const ext = { 'image/png': '.png', 'image/webp': '.webp' }[match[1].toLowerCase()] || '.jpg';
  const file = `doubt-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
  await store.writeUpload(file, match[1].toLowerCase(), buffer);
  return { image: `/uploads/${file}`, imageData: body.image };
}

const allieHits = new Map();
function allieLimited(owner) {
  const since = Date.now() - 3600 * 1000;
  const hits = (allieHits.get(owner) || []).filter((t) => t > since);
  hits.push(Date.now());
  allieHits.set(owner, hits);
  return hits.length > 40;
}

async function allieAnswer(db, doubt, opts) {
  const cfg = allie.read(db.settings.allie);
  const content = publicContent(db);
  const question = doubt.messages.filter((m) => m.role === 'student').map((m) => m.text).join('\n');
  if (cfg.provider === 'library') {
    doubt.messages.push(allie.message('allie', allie.libraryAnswer(question, content, doubt.subjectId), { source: 'library' }));
    doubt.status = 'answered';
    return;
  }
  const hits = allie.libraryMatches(question, content, 3, doubt.subjectId);
  const toolsEnabled = cfg.provider === 'custom' && cfg.enableTools !== false;
  const system = allie.systemPrompt(cfg, {
    appName: db.settings.appName, course: doubt.course, subject: doubt.subject, language: doubt.language, concise: doubt.concise, guided: doubt.mode === 'guided', toolsEnabled,
    library: hits.map((h) => `- ${h.title} (${[h.subject, h.chapter].filter(Boolean).join(', ')})`).join('\n'),
  });
  const messages = [{ role: 'system', content: system }, ...allie.history(doubt)];
  let ws = {};
  try { ws = JSON.parse(content.settings?.workspace || '{}'); } catch { ws = {}; }
  try {
    const result = await allie.ask(cfg, messages, {
      timeout: cfg.timeout * 1000,
      mode: doubt.mode,
      concise: doubt.concise,
      imageData: opts.imageData || '',
      toolContext: { content, workspace: ws, timeZone: TIME_ZONE },
    });
    doubt.messages.push(allie.message('allie', result.text, { model: result.model }));
    doubt.status = 'answered';
    delete doubt.lastError;
  } catch (error) {
    doubt.lastError = error.message;
    doubt.messages.push(allie.message('system', allie.COPY.checkFailed, { kind: 'check-failed' }));
    if (hits.length && cfg.libraryFallback) doubt.messages.push(allie.message('allie', allie.libraryAnswer(question, content, doubt.subjectId), { source: 'library' }));
    doubt.messages.push(allie.message('system', allie.COPY.sentToTeacher, { kind: 'sent' }));
    doubt.status = 'sent';
  }
}

module.exports = { dispatch, MIME, allenResponseHeaders };

if (require.main === module) {
  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      const status = err.status || 500;
      if (status >= 500) console.error(err);
      if (!res.headersSent) fail(res, status, status >= 500 ? 'Something went wrong on the server.' : err.message);
      else res.end();
    });
  });

  store.load();
  server.listen(PORT, HOST, () => {
    const where = `http://localhost:${PORT}`;
    console.log(`\n  AllenC is running\n  Student app : ${where}\n  Admin panel : ${where}/admin\n  Accounts    : ${accounts.config().enabled ? accounts.config().url : 'off (local library only)'}\n`);
  });

  process.on('SIGINT', () => {
    try {
      store.saveNow();
      accounts.closeAll();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    try {
      store.saveNow();
      accounts.closeAll();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
}
