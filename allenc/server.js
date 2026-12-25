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

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const UPLOAD_DIR = path.join(ROOT, 'uploads');

const MAX_JSON_BODY = 1024 * 1024;
const MAX_UPLOAD_BODY = 15 * 1024 * 1024;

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

function adminFromReq(req, db) {
  const token = auth.parseCookies(req.headers.cookie).adm;
  const payload = auth.verifyToken(token);
  if (!payload || payload.role !== 'admin') return null;
  const stamp = String(db.admin.passwordHash || '').slice(0, 12);
  if (payload.v !== stamp) return null; // invalidated by password change
  return payload;
}

function studentFromReq(req, db) {
  const token = auth.parseCookies(req.headers.cookie).stu;
  const payload = auth.verifyToken(token);
  if (!payload || payload.role !== 'student') return null;
  if (db.settings.requireCode) {
    const expected = auth.sha256(`${db.settings.accessCode}`);
    if (payload.codeHash !== expected) return null; // code changed by admin
  }
  return payload;
}

function contentUnlocked(req, db) {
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
      workspace: db.settings.workspace || '',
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
      .map((c) => ({ id: c.id, subjectId: c.subjectId, title: c.title, order: c.order || 0 })),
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
    settings: db.settings,
    subjects: sortByOrder(db.subjects.map((s) => ({ ...s }))),
    chapters: sortByOrder(db.chapters.map((c) => ({ ...c }))),
    lectures: db.lectures
      .map((l) => ({ ...l }))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    announcements: db.announcements
      .map((a) => ({ ...a }))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    admin: { mustChange: Boolean(db.admin.mustChange) },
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
    order: body.order === undefined ? existing.order || 0 : int(body.order, 0),
  };
}

const SOURCE_TYPES = new Set(['none', 'youtube', 'mp4', 'hls', 'link', 'pdf']);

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

function serveFile(req, res, filePath) {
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
    'Cache-Control': cache,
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
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' https: blob:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self'",
    "font-src 'self' data:",
    "connect-src 'self' https:",
    "worker-src 'self' blob:",
    "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
    "object-src 'none'",
  ].join('; '));

  if (pathname.startsWith('/api/')) {
    const result = await dispatch({
      pathname, method: req.method, headers: req.headers,
      ip: req.socket.remoteAddress || 'unknown', read: (limit) => readJson(req, limit),
    }, store);
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
    return;
  }

  /* ---------------- static ---------------- */


  if (req.method === 'GET' || req.method === 'HEAD') {
    if (pathname.startsWith('/uploads/')) {
      const file = safePath(UPLOAD_DIR, pathname.replace(/^\/uploads\//, ''));
      if (file && serveFile(req, res, file)) return;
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
  const db = store.load();
  const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  const reply = (status, body) => Response.json(body, { status, headers });
  const reject = (status, error) => reply(status, { error });
  /* ---------------- student API ---------------- */

  if (pathname === '/api/health') return reply(200, { ok: true, uptime: process.uptime() });

  if (pathname === '/api/session' && req.method === 'GET') {
    const student = studentFromReq(req, db);
    return reply(200, {
      admin: Boolean(adminFromReq(req, db)),
      ...(req.hosted ? {hasBuilds:true} : {}),
      student: student ? { name: student.name || 'Student' } : null,
      unlocked: contentUnlocked(req, db),
      requireCode: Boolean(db.settings.requireCode),
      appName: db.settings.appName,
      tagline: db.settings.tagline,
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
      { role: 'student', name, codeHash: auth.sha256(`${db.settings.accessCode}`) },
      30 * 24 * 3600
    );
    headers.set('Set-Cookie', auth.serializeCookie('stu', token, { maxAge: 30 * 24 * 3600 }));
    return reply(200, { ok: true, name });
  }

  if (pathname === '/api/session' && req.method === 'DELETE') {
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
    return reply(200, publicContent(db));
  }

  if (pathname === '/api/progress') {
    if (!contentUnlocked(req, db)) return reject(401, 'Please enter your access code.');
    const device = req.headers['x-study-device'] || '';
    const session = studentFromReq(req, db);
    // Anonymous devices must never share a single, public progress row.
    if (!/^[a-f0-9-]{32,64}$/i.test(device)) {
      return req.method === 'GET' ? reply(200, { progress: [] }) : reject(400, 'Missing device profile.');
    }
    const owner = auth.sha256(`${device}:${session?.name || 'guest'}`);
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
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password || !auth.verifyPassword(password, db.admin.salt, db.admin.passwordHash)) {
      noteFailure(ip);
      return reject(401, 'Incorrect password.');
    }
    attempts.delete(ip);
    const stamp = String(db.admin.passwordHash).slice(0, 12);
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
    return reply(200, adminPayload(db));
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
    };
    const ext = allowed[mime];
    if (!ext) return reject(415, 'Only PNG, JPG, WEBP, GIF or PDF files are supported.');
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length) return reject(400, 'That file looks empty.');
    if (buffer.length > 12 * 1024 * 1024) return reject(413, 'Keep uploads under 12 MB.');
    const file = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${ext}`;
    await store.writeUpload(file, mime, buffer);
    return reply(201, { ok: true, url: `/uploads/${file}`, size: buffer.length });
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
    store.saveNow();
    return reply(201, { ok: true, lecture });
  }

  const lectureMatch = /^\/api\/admin\/lectures\/([\w-]+)$/.exec(pathname);
  if (lectureMatch) {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const lecture = db.lectures.find((l) => l.id === lectureMatch[1]);
    if (!lecture) return reject(404, 'Lecture not found.');
    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await req.read();
      Object.assign(lecture, lectureFields(body, db, lecture), { updatedAt: store.now() });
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

  /* ---------------- admin: settings + password ---------------- */

  if (pathname === '/api/admin/settings' && req.method === 'POST') {
    if (!adminFromReq(req, db)) return reject(401, 'Please sign in again.');
    const body = await req.read();
    const s = { ...db.settings };
    if (body.workspace !== undefined) s.workspace = JSON.stringify(catalog.read(body.workspace));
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
    return reply(200, { ok: true, settings: s });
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

  return reject(404, 'Unknown API route.');
}

module.exports = { dispatch, MIME };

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
    console.log(`\n  AllenC is running\n  Student app : ${where}\n  Admin panel : ${where}/admin\n`);
  });

  process.on('SIGINT', () => {
    try {
      store.saveNow();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    try {
      store.saveNow();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
}
