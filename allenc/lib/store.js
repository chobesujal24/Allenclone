'use strict';
/**
 * Content store backed by SQLite (data/allenc.db).
 *
 * `load()` returns the whole content set as a plain object; mutate it and call
 * `save()` (debounced) or `saveNow()`. `save()` writes every table back in a
 * single transaction.
 *
 * A legacy data/db.json is imported once, then renamed to db.json.migrated.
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

let handle = null;
let db = null;
let saveTimer = null;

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

function load() {
  if (db) return db;
  handle = dbLayer.openDb(DB_FILE);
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
  }
}

function stats() {
  return handle ? dbLayer.stats(handle) : null;
}

function readProgress(owner) {
  return handle.prepare('SELECT lecture_id AS lectureId, percent, seconds, updated_at AS updatedAt FROM progress WHERE student = ?')
    .all(owner).map(row => ({ ...row, watched: row.percent >= 100 }));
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

function writeUpload(file, mime, bytes) {
  const dir = path.join(__dirname, '..', 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), bytes);
}

module.exports = {
  load,
  readProgress,
  writeProgress,
  writeUpload,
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
