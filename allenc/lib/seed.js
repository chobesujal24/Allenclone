'use strict';
/**
 * Seed content for a fresh install.
 * The data itself lives in public/js/seed-data.js so the Android app can seed
 * its on-device database with exactly the same starter library.
 */
const shared = require('../public/js/seed-data.js');

function seedData(adminSalt, adminHash) {
  const stamp = new Date().toISOString();
  return {
    version: 1,
    createdAt: stamp,
    updatedAt: stamp,
    admin: {
      salt: adminSalt,
      passwordHash: adminHash,
      iterations: 16384,
      mustChange: true,
      updatedAt: stamp,
    },
    settings: { ...shared.settings, workspace: JSON.stringify(require('../public/js/catalog.js').defaults), updatedAt: stamp },
    subjects: shared.subjects.map((s) => ({ ...s, visible: true })),
    chapters: shared.chapters.map((c) => ({ ...c })),
    lectures: shared.lectures.map((l) => ({
      ...l,
      scheduledAt: l.scheduledAt || '',
      createdAt: stamp,
      updatedAt: stamp,
    })),
    announcements: shared.announcements.map((a) => ({ ...a, createdAt: stamp })),
  };
}

module.exports = { seedData, shared };
