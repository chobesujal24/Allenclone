'use strict';
/**
 * Tiny JSON-file data store with atomic writes.
 * All content lives in data/db.json so it is easy to back up or edit by hand.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { seedData } = require('./seed');
const auth = require('./auth');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

let db = null;
let saveTimer = null;

const now = () => new Date().toISOString();
const newId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

function defaults(data) {
  data.version = data.version || 1;
  data.admin = data.admin || {};
  data.settings = {
    appName: 'AllenC',
    tagline: 'Lectures, notes and practice — all in one place.',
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

function readFile() {
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw new Error(`data/db.json is not valid JSON: ${err.message}`);
  }
}

function load() {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let data = readFile();
  if (!data) {
    const pw = auth.hashPassword(process.env.ALLENC_ADMIN_PASSWORD || 'allen2026');
    data = seedData(pw.passwordHash, pw.salt);
    db = defaults(data);
    saveNow();
    console.log('\n  Created data/db.json with starter content.');
    console.log(`  Admin password: ${process.env.ALLENC_ADMIN_PASSWORD || 'allen2026'}`);
    console.log('  Change it from Admin → Settings after your first login.\n');
    return db;
  }
  db = defaults(data);
  return db;
}

function saveNow() {
  if (!db) return;
  db.updatedAt = now();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_PATH);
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

module.exports = { load, save, saveNow, now, newId, DB_PATH, DATA_DIR };
