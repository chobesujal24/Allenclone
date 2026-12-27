-- ALLEN · content database schema (SQLite)
-- One source of truth: the Node server runs this on data/allenc.db,
-- the Android app runs the same file on device (shipped as an asset).

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  salt        TEXT NOT NULL,
  hash        TEXT NOT NULL,
  iterations  INTEGER NOT NULL DEFAULT 120000,
  must_change INTEGER NOT NULL DEFAULT 1,
  updated_at  TEXT
);

CREATE TABLE IF NOT EXISTS subjects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  icon        TEXT NOT NULL DEFAULT 'general',
  color       TEXT NOT NULL DEFAULT '#005AA9',
  description TEXT NOT NULL DEFAULT '',
  ord         INTEGER NOT NULL DEFAULT 0,
  visible     INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS chapters (
  id          TEXT PRIMARY KEY,
  subject_id  TEXT NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  ord         INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS chapters_subject ON chapters(subject_id, ord);

CREATE TABLE IF NOT EXISTS lectures (
  id           TEXT PRIMARY KEY,
  subject_id   TEXT NOT NULL DEFAULT '',
  chapter_id   TEXT NOT NULL DEFAULT '',
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  faculty      TEXT NOT NULL DEFAULT '',
  duration_min INTEGER NOT NULL DEFAULT 0,
  thumbnail    TEXT NOT NULL DEFAULT '',
  notes_url    TEXT NOT NULL DEFAULT '',
  class_type   TEXT NOT NULL DEFAULT 'offline',
  source_type  TEXT NOT NULL DEFAULT 'none',
  source_url   TEXT NOT NULL DEFAULT '',
  free         INTEGER NOT NULL DEFAULT 0,
  published    INTEGER NOT NULL DEFAULT 1,
  scheduled_at TEXT NOT NULL DEFAULT '',
  ord          INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT,
  updated_at   TEXT
);
CREATE INDEX IF NOT EXISTS lectures_subject ON lectures(subject_id, ord);
CREATE INDEX IF NOT EXISTS lectures_chapter ON lectures(chapter_id, ord);

CREATE TABLE IF NOT EXISTS announcements (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS progress (
  id         TEXT PRIMARY KEY,
  lecture_id TEXT NOT NULL,
  student    TEXT NOT NULL DEFAULT '',
  seconds    INTEGER NOT NULL DEFAULT 0,
  percent    INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT,
  UNIQUE(student, lecture_id)
);

-- Allie AI doubts (one row per doubt; the conversation is JSON in `data`)
CREATE TABLE IF NOT EXISTS doubts (
  id         TEXT PRIMARY KEY,
  student    TEXT NOT NULL DEFAULT '',
  status     TEXT NOT NULL DEFAULT 'thinking',
  data       TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS doubts_student ON doubts(student, updated_at);
