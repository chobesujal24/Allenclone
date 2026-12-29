'use strict';
/**
 * Content store backed by SQLite (data/allenc.db).
 *
 * `load()` returns the whole content set as a plain object; mutate it and call
 * `save()` (debounced) or `saveNow()`. `save()` writes every table back in a
 * single transaction.
 *
 * A legacy data/db.json is imported once, then renamed to db.json.migrated.
 *
 * `require('./store')` is this installation's own library. With Supabase set up,
 * every account gets a store of its own from `createStore()` (see accounts.js):
 * a separate database file and uploads folder, so nothing can mix.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dbLayer = require('./db');
const { seedData } = require('./seed');
const auth = require('./auth');

const DATA_DIR = dbLayer.DATA_DIR;
const DB_FILE = dbLayer.DB_FILE;
const DB_PATH = DB_FILE; // backwards compatible name
const LEGACY_JSON = path.join(DATA_DIR, 'db.json');

const now = () => new Date().toISOString();
const newId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

function defaults(data) {
  data.version = data.version || 1;
  data.admin = data.admin || {};
  data.settings = {
    appName: 'ALLEN',
    tagline: 'Learn. Practice. Succeed.',
    requireCode: true,
    accessCode: 'ALNC-2026',
    support: '',
    ...(data.settings || {}),
  };
  data.subjects = Array.isArray(data.subjects) ? data.subjects : [];
  data.chapters = Array.isArray(data.chapters) ? data.chapters : [];
  data.lectures = Array.isArray(data.lectures) ? data.lectures : [];
  data.announcements = Array.isArray(data.announcements) ? data.announcements : [];
  for (const s of data.subjects) {
    if (typeof s.visible !== 'boolean') s.visible = true;
    if (typeof s.order !== 'number') s.order = 0;
  }
  for (const l of data.lectures) {
    if (typeof l.published !== 'boolean') l.published = true;
    if (typeof l.free !== 'boolean') l.free = false;
    if (typeof l.order !== 'number') l.order = 0;
    l.scheduledAt = l.scheduledAt || '';
    l.thumbnail = l.thumbnail || '';
    l.notesUrl = l.notesUrl || '';
    l.description = l.description || '';
    l.faculty = l.faculty || '';
    l.sourceType = l.sourceType || 'none';
    l.sourceUrl = l.sourceUrl || '';
  }
  return data;
}

function importLegacyJson() {
  if (!fs.existsSync(LEGACY_JSON)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(LEGACY_JSON, 'utf8'));
    return parsed;
  } catch (err) {
    console.warn(`  data/db.json could not be imported (${err.message}) — ignoring it.`);
    return null;
  }
}

/** `starter` returns the first contents of an account's library. Without it, this is the
    installation's own library: starter content, legacy import and an owner password. */
function createStore({ file = DB_FILE, uploads: UPLOADS = path.join(__dirname, '..', 'uploads'), starter = null } = {}) {
let handle = null;
let db = null;
let saveTimer = null;

function load() {
  if (db) return db;
  handle = dbLayer.openDb(file);
  if (starter) {
    const fresh = dbLayer.tableEmpty(handle, 'settings');
    db = defaults(fresh ? { ...starter(), admin: {} } : dbLayer.readState(handle));
    if (fresh) dbLayer.writeState(handle, db);
    return db;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (dbLayer.tableEmpty(handle, 'settings') && dbLayer.tableEmpty(handle, 'subjects')) {
    const legacy = importLegacyJson();
    if (legacy) {
      db = defaults(legacy);
      if (!db.admin.salt || !db.admin.passwordHash) {
        const pw = auth.hashPassword(process.env.ALLENC_ADMIN_PASSWORD || 'allen2026');
        db.admin = { salt: pw.salt, passwordHash: pw.passwordHash, mustChange: true, updatedAt: now() };
      }
      dbLayer.writeState(handle, db);
      fs.renameSync(LEGACY_JSON, `${LEGACY_JSON}.migrated`);
      console.log(`  Imported data/db.json into ${path.basename(DB_FILE)} (SQLite).`);
      console.log('  The old file was renamed to data/db.json.migrated.\n');
      return db;
    }

    const pw = auth.hashPassword(process.env.ALLENC_ADMIN_PASSWORD || 'allen2026');
    db = defaults(seedData(pw.salt, pw.passwordHash));
    dbLayer.writeState(handle, db);
    console.log(`\n  Created ${path.relative(path.join(__dirname, '..'), DB_FILE)} (SQLite) with starter content.`);
    console.log('  Change it from Admin → Settings after your first login.\n');
    return db;
  }

  db = defaults(dbLayer.readState(handle));
  if (!db.admin.salt) {
    const pw = auth.hashPassword(process.env.ALLENC_ADMIN_PASSWORD || 'allen2026');
    db.admin = { salt: pw.salt, passwordHash: pw.passwordHash, mustChange: true, updatedAt: now() };
    dbLayer.writeState(handle, db);
  }
  return db;
}

function saveNow() {
  if (!db || !handle) return;
  db.updatedAt = now();
  dbLayer.writeState(handle, db);
}

/** Debounced save — call after mutating the object returned by load(). */
function save() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      saveNow();
    } catch (err) {
      console.error('Failed to persist data:', err.message);
    }
  }, 120);
}

function close() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (handle) {
    try {
      saveNow();
      handle.close();
    } catch {
      /* already closed */
    }
    handle = null;
    db = null;
  }
}

/** Swaps in a whole library, for example the newer copy from another device. */
function replace(state) {
  load();
  db.settings = { ...db.settings, ...state.settings, updatedAt: now() };
  for (const key of ['subjects', 'chapters', 'lectures', 'announcements']) db[key] = state[key] || [];
  defaults(db);
  saveNow();
}

const metaGet = (key) => { load(); return dbLayer.metaGet(handle, key); };
const metaSet = (key, value) => { load(); dbLayer.metaSet(handle, key, value); };

function stats() {
  return handle ? dbLayer.stats(handle) : null;
}

function readProgress(owner) {
  return handle.prepare('SELECT lecture_id AS lectureId, percent, seconds, updated_at AS updatedAt FROM progress WHERE student = ?')
    .all(owner).map(row => ({ ...row, watched: row.percent >= 100 }));
}

function allProgress() {
  return handle.prepare('SELECT lecture_id AS lectureId, student, percent, seconds, updated_at AS updatedAt FROM progress').all();
}

function clearProgress(lectureId) {
  if (lectureId) handle.prepare('DELETE FROM progress WHERE lecture_id = ?').run(lectureId);
  else handle.prepare('DELETE FROM progress').run();
}

function writeProgress(owner, entries) {
  const upsert = handle.prepare(`INSERT OR REPLACE INTO progress
    (id, lecture_id, student, percent, seconds, updated_at) VALUES (?, ?, ?, ?, ?, ?)`);
  handle.exec('BEGIN');
  try {
    for (const entry of entries) {
      upsert.run(`${owner}:${entry.lectureId}`, entry.lectureId, owner, entry.percent, entry.seconds, entry.updatedAt);
    }
    handle.exec('COMMIT');
  } catch (error) {
    handle.exec('ROLLBACK');
    throw error;
  }
}

function listDoubts(owner) {
  return handle.prepare('SELECT data FROM doubts WHERE student = ? ORDER BY updated_at DESC LIMIT 200').all(owner).map(r => JSON.parse(r.data));
}

function allDoubts() {
  return handle.prepare('SELECT data FROM doubts ORDER BY updated_at DESC LIMIT 500').all().map(r => JSON.parse(r.data));
}

function getDoubt(id) {
  const row = handle.prepare('SELECT data FROM doubts WHERE id = ?').get(id);
  return row ? JSON.parse(row.data) : null;
}

function saveDoubt(doubt) {
  handle.prepare('INSERT OR REPLACE INTO doubts (id, student, status, data, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(doubt.id, doubt.owner, doubt.status, JSON.stringify(doubt), doubt.updatedAt);
}

function deleteDoubt(id) {
  handle.prepare('DELETE FROM doubts WHERE id = ?').run(id);
}

function clearDoubts() {
  handle.prepare('DELETE FROM doubts').run();
}

function writeUpload(name, mime, bytes) {
  fs.mkdirSync(UPLOADS, { recursive: true });
  fs.writeFileSync(path.join(UPLOADS, path.basename(name)), bytes);
}

function listUploads() {
  if (!fs.existsSync(UPLOADS)) return [];
  return fs.readdirSync(UPLOADS, { withFileTypes: true }).filter((item) => item.isFile() && !item.name.startsWith('.')).map(({ name }) => {
    const info = fs.statSync(path.join(UPLOADS, name));
    return { name, size: info.size, createdAt: info.mtime.toISOString() };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function deleteUploads(names) {
  for (const name of names) fs.rmSync(path.join(UPLOADS, path.basename(name)), { force: true });
}

return {
  load,
  replace,
  metaGet,
  metaSet,
  uploadsDir: UPLOADS,
  defaults,
  listDoubts,
  allDoubts,
  getDoubt,
  saveDoubt,
  deleteDoubt,
  clearDoubts,
  readProgress,
  allProgress,
  clearProgress,
  writeProgress,
  writeUpload,
  listUploads,
  deleteUploads,
  save,
  saveNow,
  close,
  stats,
  now,
  newId,
  DB_PATH,
  DB_FILE,
  DATA_DIR,
  LEGACY_JSON,
};
}

module.exports = createStore();
module.exports.createStore = createStore;
