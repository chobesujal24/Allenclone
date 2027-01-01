'use strict';
/**
 * SQLite layer (Node 22+ `node:sqlite`, no external packages).
 *
 * The whole content set lives in a normal relational database:
 *   settings, admin, subjects, chapters, lectures, announcements, progress
 *
 * `readState()` returns the same plain object shape the rest of the server
 * already works with, and `writeState()` saves it back in one transaction.
 * For a single-user lecture library (hundreds of rows) that is fast and keeps
 * the code easy to reason about, while still giving you a real .db file you can
 * open with any SQLite tool, back up or query directly.
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = process.env.ALLENC_DB
  ? path.resolve(process.env.ALLENC_DB)
  : path.join(DATA_DIR, 'allenc.db');
const SCHEMA_FILE = path.join(__dirname, 'schema.sql');

const SETTING_DEFAULTS = {
  appName: 'ALLEN',
  tagline: 'Learn. Practice. Succeed.',
  requireCode: '1',
  accessCode: 'ALNC-2026',
  support: '',
};

const bool = (v) => v === true || v === 1 || v === '1';
const int = (v) => (bool(v) ? 1 : 0);

function loadSqlite() {
  try { return require('node:sqlite'); } catch (err) {
    if (err && err.code === 'ERR_UNKNOWN_BUILTIN_MODULE') {
      const e = new Error(`node:sqlite is not available in Node ${process.versions.node}. ALLEN needs Node 22.13 or newer (on 22.5–22.12 start with --experimental-sqlite).`);
      e.code = 'ERR_SQLITE_UNAVAILABLE';
      throw e;
    }
    throw err;
  }
}
function openDb(file = DB_FILE) {
  const { DatabaseSync } = loadSqlite();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  const schema = fs.readFileSync(SCHEMA_FILE, 'utf8');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(schema);
    if (!db.prepare('PRAGMA table_info(lectures)').all().some(c => c.name === 'class_type')) {
      db.exec("ALTER TABLE lectures ADD COLUMN class_type TEXT NOT NULL DEFAULT 'offline'");
    }
    if (!db.prepare('PRAGMA table_info(progress)').all().some(c => c.name === 'student')) {
      db.exec('ALTER TABLE progress RENAME TO progress_v1');
      db.exec(schema);
      db.exec('INSERT INTO progress(id, lecture_id, percent, updated_at) SELECT id, lecture_id, percent, updated_at FROM progress_v1; DROP TABLE progress_v1');
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return db;
}

function tableEmpty(db, table) {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get();
  return !row || Number(row.n) === 0;
}

function readSettings(db) {
  const out = { ...SETTING_DEFAULTS };
  for (const row of db.prepare('SELECT key, value FROM settings').all()) {
    out[row.key] = row.value;
  }
  out.requireCode = bool(out.requireCode === true ? 1 : out.requireCode);
  return out;
}

function readAdmin(db) {
  const row = db.prepare('SELECT * FROM admin WHERE id = 1').get();
  if (!row) return null;
  return {
    salt: row.salt,
    passwordHash: row.hash,
    iterations: Number(row.iterations) || 120000,
    mustChange: bool(row.must_change),
    updatedAt: row.updated_at || '',
  };
}

function readState(db) {
  return {
    version: 1,
    settings: readSettings(db),
    admin: readAdmin(db) || {},
    subjects: db
      .prepare('SELECT * FROM subjects ORDER BY ord, name')
      .all()
      .map((r) => ({
        id: r.id,
        name: r.name,
        icon: r.icon,
        color: r.color,
        description: r.description,
        order: Number(r.ord),
        visible: bool(r.visible),
      })),
    chapters: db
      .prepare('SELECT * FROM chapters ORDER BY ord, title')
      .all()
      .map((r) => ({
        id: r.id,
        subjectId: r.subject_id,
        title: r.title,
        description: r.description,
        order: Number(r.ord),
      })),
    lectures: db
      .prepare('SELECT * FROM lectures ORDER BY ord, title')
      .all()
      .map((r) => ({
        id: r.id,
        subjectId: r.subject_id,
        chapterId: r.chapter_id,
        title: r.title,
        description: r.description,
        faculty: r.faculty,
        durationMin: Number(r.duration_min) || 0,
        thumbnail: r.thumbnail,
        notesUrl: r.notes_url,
        sourceType: r.source_type,
        classType: r.class_type,
        sourceUrl: r.source_url,
        free: bool(r.free),
        published: bool(r.published),
        scheduledAt: r.scheduled_at,
        order: Number(r.ord),
        createdAt: r.created_at || '',
        updatedAt: r.updated_at || '',
      })),
    announcements: db
      .prepare('SELECT * FROM announcements ORDER BY created_at DESC')
      .all()
      .map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        active: bool(r.active),
        createdAt: r.created_at || '',
      })),
  };
}

function writeState(db, state) {
  const s = state.settings || {};
  const a = state.admin || {};
  db.exec('BEGIN');
  try {
    const setSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    for (const [key, value] of Object.entries({
      appName: s.appName || 'ALLEN',
      tagline: s.tagline || '',
      requireCode: s.requireCode ? '1' : '0',
      accessCode: s.accessCode || '',
      support: s.support || '',
      workspace: s.workspace || '',
      allie: s.allie || '',
      feedback: s.feedback || '',
      requests: s.requests || '',
      revoked: s.revoked || '',
    })) {
      setSetting.run(key, String(value));
    }

    db.exec('DELETE FROM admin');
    if (a.salt && a.passwordHash) {
      db.prepare(
        'INSERT INTO admin (id, salt, hash, iterations, must_change, updated_at) VALUES (1, ?, ?, ?, ?, ?)'
      ).run(
        String(a.salt),
        String(a.passwordHash),
        Number(a.iterations) || 120000,
        int(a.mustChange),
        a.updatedAt || new Date().toISOString()
      );
    }

    db.exec('DELETE FROM subjects');
    const addSubject = db.prepare(
      'INSERT INTO subjects (id, name, icon, color, description, ord, visible) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const x of state.subjects || []) {
      addSubject.run(
        x.id,
        x.name || 'Subject',
        x.icon || 'general',
        x.color || '#005AA9',
        x.description || '',
        Number(x.order) || 0,
        x.visible === false ? 0 : 1
      );
    }

    db.exec('DELETE FROM chapters');
    const addChapter = db.prepare(
      'INSERT INTO chapters (id, subject_id, title, description, ord) VALUES (?, ?, ?, ?, ?)'
    );
    for (const x of state.chapters || []) {
      addChapter.run(
        x.id,
        x.subjectId || '',
        x.title || 'Chapter',
        x.description || '',
        Number(x.order) || 0
      );
    }

    db.exec('DELETE FROM lectures');
    const addLecture = db.prepare(
      `INSERT INTO lectures
        (id, subject_id, chapter_id, title, description, faculty, duration_min, thumbnail,
         notes_url, source_type, source_url, free, published, scheduled_at, ord, created_at, updated_at, class_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const x of state.lectures || []) {
      addLecture.run(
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
        int(x.free),
        x.published === false ? 0 : 1,
        x.scheduledAt || '',
        Number(x.order) || 0,
        x.createdAt || null,
        x.updatedAt || null,
        x.classType || 'offline'
      );
    }

    db.exec('DELETE FROM announcements');
    const addAnn = db.prepare(
      'INSERT INTO announcements (id, title, body, active, created_at) VALUES (?, ?, ?, ?, ?)'
    );
    for (const x of state.announcements || []) {
      addAnn.run(x.id, x.title || 'Update', x.body || '', x.active === false ? 0 : 1, x.createdAt || null);
    }

    db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run('updatedAt', new Date().toISOString());

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const metaGet = (db, key) => db.prepare('SELECT value FROM meta WHERE key = ?').get(key)?.value ?? '';
const metaSet = (db, key, value) => db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, String(value));

function stats(db) {
  const c = (t) => Number(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n);
  return {
    file: DB_FILE,
    sizeBytes: fs.existsSync(DB_FILE) ? fs.statSync(DB_FILE).size : 0,
    subjects: c('subjects'),
    chapters: c('chapters'),
    lectures: c('lectures'),
    announcements: c('announcements'),
  };
}

module.exports = {
  openDb,
  readState,
  writeState,
  tableEmpty,
  metaGet,
  metaSet,
  stats,
  DATA_DIR,
  DB_FILE,
  SCHEMA_FILE,
  SETTING_DEFAULTS,
};
