/* Account rules shared by the Node server, the Android app, the sync client and the tests:
   what a clean account contains, how a library becomes one JSON document and back, how two
   devices' edits are combined, and how an imported file is checked.
   Pure functions only. No storage, no network. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./catalog.js'), require('./result-core.js'));
  else root.AllenAccount = factory(root.AllenCatalog, root.AllenResults);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C, Result) {
  'use strict';

  const DEFAULT_CODE = 'ALNC-2026';
  const KNOWN = {
    sub_physics: { name: 'Physics', icon: 'physics', color: '#005AA9', match: /^phy/i },
    sub_chemistry: { name: 'Chemistry', icon: 'chemistry', color: '#0F9D6B', match: /^chem/i },
    sub_maths: { name: 'Maths', icon: 'maths', color: '#6C4BD8', match: /^math/i },
    sub_biology: { name: 'Biology', icon: 'biology', color: '#E4457A', match: /^bio/i },
  };
  const CLASSES = [
    ['11th', 'JEE Main'], ['12th', 'JEE Main'], ['11th', 'MHT-CET'], ['12th', 'MHT-CET'],
    ['11th', 'NEET'], ['12th', 'NEET'], ['Dropper', 'JEE Main'], ['Dropper', 'NEET'],
  ].map(([grade, exam]) => ({ id: `${grade}|${exam}`, grade, exam, label: `${grade} · ${exam}` }));

  const text = (value, max = 400) => (value === undefined || value === null || typeof value === 'object' ? '' : String(value).replace(/\u0000/g, '').trim().slice(0, max));
  const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const has = (o, k) => plain(o) && Object.prototype.hasOwnProperty.call(o, k);
  const parse = (raw, fallback) => { if (typeof raw !== 'string') return raw === undefined || raw === null ? fallback : raw; try { return JSON.parse(raw) ?? fallback; } catch { return fallback; } };
  const list = v => (Array.isArray(v) ? v : []);
  const slug = v => text(v, 60).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'item';

  /** Same text for the same data, whatever order the keys come back in (Postgres reorders them). */
  const stable = value => JSON.stringify(value, (key, v) => (plain(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v));
  const same = (a, b) => stable(a) === stable(b);
  /** A short fingerprint, to notice that something changed without sending all of it around. */
  function mark(value) {
    const t = stable(value) || ''; let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < t.length; i += 1) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return `${t.length.toString(36)}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
  }

  /** A secret key in the app would open every account to everyone, so the app refuses to start with one. */
  function isSecretKey(key) {
    if (/^sb_secret_/i.test(key || '')) return true;
    try {
      const body = String(key).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const json = typeof atob === 'function' ? atob(body) : Buffer.from(body, 'base64').toString('utf8');
      return JSON.parse(json).role === 'service_role';
    } catch { return false; }
  }
  function newCode() {
    const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', bytes = new Uint8Array(6);
    if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes); else bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256); });
    return `ALNC-${Array.from(bytes, n => letters[n % letters.length]).join('')}`;
  }
  const isDefaultCode = code => text(code, 40).toUpperCase() === DEFAULT_CODE;
  const subjectIdsFor = exam => ['sub_physics', 'sub_chemistry', /neet|medical|bio/i.test(exam || '') ? 'sub_biology' : 'sub_maths'];
  const knownSubject = (id, order) => { const { match, ...s } = KNOWN[id]; return { id, ...s, description: '', order, visible: true }; };

  /* ------------------------------------------------------------ clean account */

  /** A new account: its own name, email and class, the subjects of that exam, and nothing else. */
  function blankPayload(who = {}) {
    const grade = text(who.grade, 16) || '11th', exam = text(who.exam, 32) || 'JEE Main', ids = subjectIdsFor(exam);
    return {
      version: 1,
      settings: {
        appName: 'ALLEN', tagline: 'Learn. Practice. Succeed.', support: '', requireCode: true, accessCode: text(who.code, 40) || newCode(),
        workspace: C.read({
          blank: true, onboarding: 'new', name: text(who.name, 60), email: text(who.email, 120), phone: text(who.phone, 30),
          mockExams: [exam.toUpperCase()], courses: [{ grade, exam, mode: text(who.mode, 28) || 'Classroom', subjects: ids }],
        }),
        allie: {}, feedback: [], requests: [],
      },
      subjects: ids.map((id, i) => knownSubject(id, i + 1)), chapters: [], lectures: [], announcements: [],
    };
  }

  /* ------------------------------------------- local library <-> one document */

  const s = (v, d = '') => (v === undefined || v === null ? d : String(v)), n = v => Number(v) || 0, yes = v => v === true || v === 1 || v === '1';
  const ROW = {
    subjects: x => ({ id: s(x.id), name: s(x.name), icon: s(x.icon, 'general'), color: s(x.color, '#005AA9'), description: s(x.description), order: n(x.order), visible: x.visible !== false && x.visible !== 0 }),
    chapters: x => ({ id: s(x.id), subjectId: s(x.subjectId), title: s(x.title), description: s(x.description), order: n(x.order) }),
    lectures: x => ({
      id: s(x.id), subjectId: s(x.subjectId), chapterId: s(x.chapterId), title: s(x.title), description: s(x.description), faculty: s(x.faculty), durationMin: n(x.durationMin),
      thumbnail: s(x.thumbnail), notesUrl: s(x.notesUrl), sourceType: s(x.sourceType, 'none'), classType: s(x.classType, 'offline'), sourceUrl: s(x.sourceUrl),
      free: yes(x.free), published: x.published !== false && x.published !== 0, scheduledAt: s(x.scheduledAt), order: n(x.order), createdAt: s(x.createdAt), updatedAt: s(x.updatedAt),
    }),
    announcements: x => ({ id: s(x.id), title: s(x.title), body: s(x.body), active: x.active !== false && x.active !== 0, createdAt: s(x.createdAt) }),
  };
  const TABLES = Object.keys(ROW);
  const rows = (kind, value) => list(value).filter(x => plain(x) && x.id).map(ROW[kind]).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  function toPayload(state) {
    const x = state.settings || {};
    return {
      version: 1,
      settings: {
        appName: s(x.appName, 'ALLEN'), tagline: s(x.tagline), support: s(x.support), requireCode: x.requireCode !== false && x.requireCode !== '0', accessCode: s(x.accessCode),
        workspace: C.read(x.workspace), allie: withoutKeys(parse(x.allie, {})), feedback: list(parse(x.feedback, [])), requests: list(parse(x.requests, [])),
      },
      ...Object.fromEntries(TABLES.map(kind => [kind, rows(kind, state[kind])])),
    };
  }
  /** AI keys stay on the device that saved them: the synced library, exports and the cloud never hold one. */
  function withoutKeys(allie) {
    if (!plain(allie)) return {};
    const { apiKey, ...out } = allie;
    if (Array.isArray(out.fallbacks)) out.fallbacks = out.fallbacks.filter(plain).map(({ apiKey: _, ...route }) => route);
    return out;
  }
  const holdsKeys = payload => { const allie = parse(payload?.settings?.allie, {}); return plain(allie) && Boolean(allie.apiKey || list(allie.fallbacks).some(r => r?.apiKey)); };
  const origin = url => (/^https?:\/\/[^/?#]+/i.exec(String(url || '')) || [''])[0].toLowerCase();
  /** Puts this device's keys back into Allie settings that arrived without them. A key only returns to
      the provider it was saved for. A key an older version did upload is adopted if there is none here. */
  function keepKeys(incoming, local) {
    const next = parse(incoming, {}), mine = parse(local, {});
    if (!plain(next) || !Object.keys(next).length) return incoming || '';
    const own = plain(mine) ? mine : {};
    const give = (route, saved) => { const key = saved && saved.apiKey && origin(saved.baseUrl) === origin(route.baseUrl) ? saved.apiKey : route.apiKey || ''; return { ...route, apiKey: key }; };
    const out = give(next, own);
    if (Array.isArray(next.fallbacks)) out.fallbacks = next.fallbacks.filter(plain).map(r => give(r, list(own.fallbacks).find(x => x && x.id === r.id)));
    return JSON.stringify(out);
  }
  /** `isDefault` comes from the account, never from the document, so a clean account stays clean. */
  function fromPayload(payload, isDefault) {
    const p = plain(payload) ? payload : {}, x = plain(p.settings) ? p.settings : {}, allie = parse(x.allie, {});
    return {
      settings: {
        appName: text(x.appName, 40) || 'ALLEN', tagline: text(x.tagline, 160), support: text(x.support, 400), requireCode: x.requireCode !== false, accessCode: text(x.accessCode, 40),
        workspace: JSON.stringify(C.adopt(isDefault ? '' : { blank: true }, x.workspace)),
        allie: plain(allie) && Object.keys(allie).length ? JSON.stringify(allie) : '', feedback: JSON.stringify(list(parse(x.feedback, []))), requests: JSON.stringify(list(parse(x.requests, []))),
      },
      ...Object.fromEntries(TABLES.map(kind => [kind, rows(kind, p[kind])])),
    };
  }
  const isEmptyPayload = p => !plain(p) || !plain(p.settings);
  /** Every uploaded file a document points at. */
  const filesIn = value => [...new Set(Array.from(JSON.stringify(value ?? '').matchAll(/\/uploads\/([\w-]+(?:\.[\w-]+)+)/g), m => m[1]))];

  /* --------------------------------------------- two devices, one account */

  /** Keeps both sides' edits. `base` is what this device last synced. When both changed the very
      same value, this device's edit is kept, because it is the one being saved now. */
  function merge3(base, local, remote) {
    const isRows = v => Array.isArray(v) && v.length > 0 && v.every(x => plain(x) && typeof x.id === 'string');
    const deep = (b, l, r) => {
      const protectedCopy = plain(l) && plain(r) && Result && Result.protectedWinner(b, l, r);
      if (protectedCopy) return protectedCopy;
      if (same(l, b)) return r;
      if (same(r, b) || same(l, r)) return l;
      if ((isRows(l) || isRows(r)) && Array.isArray(l) && Array.isArray(r)) return mergeRows(list(b), l, r);
      if (plain(l) && plain(r)) return mergeKeys(plain(b) ? b : {}, l, r);
      return l;
    };
    const mergeKeys = (b, l, r) => {
      const out = {};
      for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
        const value = has(l, k) && has(r, k) ? deep(b[k], l[k], r[k]) : has(l, k) ? (has(b, k) && same(l[k], b[k]) ? undefined : l[k]) : (has(b, k) && same(r[k], b[k]) ? undefined : r[k]);
        if (value !== undefined) out[k] = value;
      }
      return out;
    };
    const mergeRows = (b, l, r) => {
      const index = v => new Map(v.filter(plain).map(x => [x.id, x])), B = index(b), L = index(l), R = index(r);
      const order = (v, other) => v.filter(x => B.has(x.id) && other.has(x.id)).map(x => x.id).join('|');
      const moved = order(l, L) !== order(b, L), ids = [...new Set((moved ? [...l, ...r] : [...r, ...l]).map(x => x.id))], out = [];
      for (const id of ids) {
        if (L.has(id) && R.has(id)) out.push(deep(B.get(id), L.get(id), R.get(id)));
        else if (L.has(id) && !(B.has(id) && same(L.get(id), B.get(id)))) out.push(L.get(id)); // added or edited here
        else if (R.has(id) && !(B.has(id) && same(R.get(id), B.get(id)))) out.push(R.get(id)); // added or edited there
      }
      return out;
    };
    const merged = deep(plain(base) ? base : {}, local, remote);
    // Fast unchanged-branch returns above may bypass individual rows. Re-enforce overrides
    // after merging so even a stale client's full-workspace write cannot clear protection.
    // Lecture edit-locks live in allenMarks.lectures: once either side marks a lecture as edited,
    // the merged document keeps it locked so no device's ALLEN import can overwrite it later.
    const protectMarks = (out, l, r) => {
      if (!plain(out)) return out;
      const sides = [l?.allenMarks?.lectures, r?.allenMarks?.lectures].filter(plain);
      if (!sides.length) return out;
      const lectures = { ...(plain(out.allenMarks?.lectures) ? out.allenMarks.lectures : {}) };
      let changed = false;
      for (const side of sides) for (const [id, mark] of Object.entries(side)) {
        if (!plain(mark) || mark.localEdited !== true || lectures[id]?.localEdited === true) continue;
        lectures[id] = { ...(lectures[id] || {}), ...mark, localEdited: true }; changed = true;
      }
      return changed ? { ...out, allenMarks: { ...(plain(out.allenMarks) ? out.allenMarks : {}), lectures } } : out;
    };
    const protect = (rawOut, l, r) => {
      const out = protectMarks(rawOut, l, r);
      if (!plain(out) || !Array.isArray(out.testsCatalog) || !Result) return out;
      const candidates = [...list(l?.testsCatalog), ...list(r?.testsCatalog)].filter(t => t.localEdited);
      return { ...out, testsCatalog: out.testsCatalog.map(t => {
        let chosen = t;
        for (const c of candidates) {
          if (c.id !== t.id && !(c.sourceId && c.sourceId === t.sourceId)) continue;
          chosen = Result.protectedWinner(undefined, chosen, c) || chosen;
        }
        return chosen;
      }) };
    };
    if (plain(merged?.settings?.workspace)) {
      return { ...merged, settings: { ...merged.settings, workspace: protect(merged.settings.workspace, local?.settings?.workspace, remote?.settings?.workspace) } };
    }
    return protect(merged, local, remote);
  }
  /** Practice answers are only ever added, so two devices' lists are simply joined. */
  function mergeAttempts(a, b) {
    const seen = new Map(), count = new Map();
    for (const side of [list(a), list(b)]) {
      count.clear();
      for (const x of side) {
        if (!plain(x) || !x.id) continue;
        let key = `${x.day}|${x.id}|${x.ok ? 1 : 0}|`;
        if (x.at) key += x.at; else { const i = (count.get(key) || 0) + 1; count.set(key, i); key += `#${i}`; }
        if (!seen.has(key)) seen.set(key, x);
      }
    }
    return [...seen.values()].sort((x, y) => String(x.day).localeCompare(String(y.day)) || (x.at || 0) - (y.at || 0)).slice(-2500);
  }

  /* ---------------------------------------------------------------- import */

  const NOUNS = {
    batches: ['batch', 'batches'], subjects: ['subject', 'subjects'], chapters: ['chapter', 'chapters'], lectures: ['lecture', 'lectures'], testsCatalog: ['test', 'tests'], timetable: ['daily class', 'daily classes'], notices: ['notice', 'notices'], questions: ['question', 'questions'], courses: ['course', 'courses'],
    pyqPapers: ['PYQ paper', 'PYQ papers'], pyqFiles: ['PYQ file', 'PYQ files'], faqs: ['FAQ', 'FAQs'], modules: ['module solution', 'module solutions'], howToUse: ['how-to story', 'how-to stories'], ongoingTopics: ['ongoing topic', 'ongoing topics'], announcements: ['announcement', 'announcements'], calendar: ['calendar class', 'calendar classes'],
  };
  const countOf = (key, count) => `${count} ${NOUNS[key][count === 1 ? 0 : 1]}`;
  const clock = v => { const m = /^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/i.exec(text(v, 12)); if (!m) return ''; let h = Number(m[1]); if (m[3]) h = h % 12 + (/pm/i.test(m[3]) ? 12 : 0); return h < 24 && Number(m[2]) < 60 ? `${String(h).padStart(2, '0')}:${m[2]}` : ''; };

  /** Checks a file before anything is saved. Returns what it holds, what was skipped and why. */
  function readImport(input, current = {}) {
    const errors = [], warnings = [], found = [];
    const warn = message => { if (warnings.length < 40) warnings.push(message); };
    const stop = message => ({ ok: false, errors: [message], warnings, found, doc: null });
    let raw = input;
    if (typeof input === 'string') {
      let body = input.replace(/^\uFEFF/, '').trim();
      const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(body); // pasted from an AI chat
      if (fenced) body = fenced[1].trim();
      if (!body) return stop('Choose a JSON file, or paste its contents first.');
      try { raw = JSON.parse(body); } catch (error) {
        const at = /position (\d+)/.exec(error.message), line = at ? body.slice(0, Number(at[1])).split('\n').length : 0;
        return stop(`This is not valid JSON${line ? ` (check line ${line})` : ''}. A missing comma or quote is the usual cause.`);
      }
    }
    if (Array.isArray(raw)) return stop('This file holds a list. It should be one object with sections such as "settings" and "subjects". Download the sample to see the layout.');
    if (!plain(raw)) return stop('This file does not hold an Allenclone library.');
    if (plain(raw.backup)) raw = raw.backup; else if (plain(raw.payload)) raw = raw.payload;

    let settings = raw.settings;
    if (Array.isArray(settings)) settings = Object.fromEntries(settings.filter(r => plain(r) && typeof r.key === 'string' && !r.key.startsWith('client.')).map(r => [r.key, r.value]));
    settings = plain(settings) ? settings : {};
    const ws = { ...(plain(parse(settings.workspace, {})) ? parse(settings.workspace, {}) : {}), ...(plain(raw.workspace) ? raw.workspace : {}) };
    // Short names people and AI tools tend to write at the top level.
    for (const [alias, key] of [['tests', 'testsCatalog'], ...['testsCatalog', 'timetable', 'notices', 'questions', 'courses', 'personalDetails', 'wellbeing', 'practiceBoard', 'pyqPapers', 'pyqFiles'].map(k => [k, k])]) if (raw[alias] !== undefined && ws[key] === undefined) ws[key] = raw[alias];
    if (ws.tests !== undefined && ws.testsCatalog === undefined) ws.testsCatalog = ws.tests;
    if (plain(raw.profile)) {
      const p = raw.profile;
      for (const k of ['name', 'phone', 'email']) if (p[k] !== undefined) ws[k] = p[k];
      const own = Object.fromEntries(['gender', 'bloodGroup', 'dob', 'parentName', 'parentPhone'].filter(k => p[k] !== undefined).map(k => [k, p[k]]));
      if (Object.keys(own).length) ws.personalDetails = { ...own, ...(plain(ws.personalDetails) ? ws.personalDetails : {}) };
      const grade = p.grade || p.class;
      if (grade && p.exam && !Array.isArray(ws.courses)) ws.courses = [{ grade, exam: p.exam, mode: p.mode || 'Classroom', subjects: [] }];
    }
    if (Array.isArray(raw.batches)) ws.personalDetails = { ...(plain(ws.personalDetails) ? ws.personalDetails : {}), batches: raw.batches };
    if (plain(raw.mentor)) ws.wellbeing = { mentorName: raw.mentor.name, mentorRole: raw.mentor.role, mentorPhone: raw.mentor.phone, mentorNote: raw.mentor.note, ...(plain(ws.wellbeing) ? ws.wellbeing : {}) };
    for (const key of Object.keys(ws)) if (key.startsWith('_') || ['blank', 'onboarding', 'tests'].includes(key)) delete ws[key];

    const known = new Set(Object.keys(C.blankDefaults));
    const odd = Object.keys(ws).filter(k => !known.has(k));
    if (odd.length) { warn(`Not used by the app: ${odd.slice(0, 6).join(', ')}.`); odd.forEach(k => delete ws[k]); }

    const doc = { workspace: ws, settings: {} };
    for (const [key, max] of [['appName', 40], ['tagline', 160], ['support', 400]]) if (text(settings[key], max)) doc.settings[key] = text(settings[key], max);
    if (plain(parse(settings.allie, null))) doc.settings.allie = parse(settings.allie, null);

    /* Subjects first: everything else points at them, by id or simply by name. */
    const subjects = new Map(), extra = new Map(), mine = list(current.subjects);
    const cleanId = (value, prefix, label) => text(value, 60).replace(/[^\w-]/g, '_') || `${prefix}_${slug(label)}`;
    const unique = (id, taken) => { let next = id; for (let i = 2; taken.has(next); i += 1) next = `${id.slice(0, 54)}_${i}`; return next; };
    if (raw.subjects !== undefined && !Array.isArray(raw.subjects)) warn('"subjects" should be a list, so it was skipped.');
    list(raw.subjects).slice(0, 200).forEach((x, i) => {
      const name = text(x?.name || x?.title, 60);
      if (!name) return warn(`Subject ${i + 1} has no name.`);
      const like = Object.entries(KNOWN).find(([, k]) => k.match.test(name)), id = cleanId(x.id, 'sub', like ? like[1].name : name);
      if (subjects.has(id)) return warn(`${name}: another subject already uses the id "${id}".`);
      subjects.set(id, { id, name, icon: text(x.icon, 600) || like?.[1].icon || 'general', color: /^#[0-9a-f]{6}$/i.test(x.color || '') ? x.color : like?.[1].color || '#005AA9', description: text(x.description, 300), order: Number(x.order ?? x.ord) || i + 1, visible: x.visible !== false && x.visible !== 0 });
    });
    function subjectOf(ref) {
      const want = text(ref, 60), low = want.toLowerCase();
      if (!want) return '';
      const hit = [...subjects.values(), ...(subjects.size ? [] : mine), ...extra.values()].find(x => x.id === want || String(x.name).toLowerCase() === low);
      if (hit) return hit.id;
      const like = Object.entries(KNOWN).find(([id, k]) => id === want || k.match.test(want));
      if (!like) return '';
      const near = [...subjects.values(), ...(subjects.size ? [] : mine), ...extra.values()].find(x => like[1].match.test(x.name));
      if (near) return near.id;
      extra.set(like[0], knownSubject(like[0], subjects.size + mine.length + extra.size + 1));
      warn(`${like[1].name} was added, because other rows in the file use it.`);
      return like[0];
    }

    const chapters = new Map(), lectures = new Map(), news = new Map();
    list(raw.chapters).slice(0, 1000).forEach((x, i) => {
      const title = text(x?.title || x?.name, 120), subjectId = subjectOf(x?.subjectId || x?.subject_id || x?.subject);
      if (!title) return warn(`Chapter ${i + 1} has no title.`);
      if (!subjectId) return warn(`Chapter "${title}" has no matching subject.`);
      const id = unique(cleanId(x.id, 'chap', title), chapters);
      chapters.set(id, { id, subjectId, title, description: text(x.description, 600), order: Number(x.order ?? x.ord) || i + 1 });
    });
    list(raw.lectures).slice(0, 3000).forEach((x, i) => {
      const title = text(x?.title, 160), subjectId = subjectOf(x?.subjectId || x?.subject_id || x?.subject);
      if (!title) return warn(`Lecture ${i + 1} has no title.`);
      if (!subjectId) return warn(`Lecture "${title}" has no matching subject.`);
      const ref = text(x.chapterId || x.chapter_id || x.chapter, 120).toLowerCase(), chapter = ref && [...chapters.values(), ...(chapters.size ? [] : list(current.chapters))].find(c => c.subjectId === subjectId && (c.id.toLowerCase() === ref || c.title.toLowerCase() === ref));
      const when = text(x.scheduledAt || x.scheduled_at, 40), url = text(x.sourceUrl || x.source_url, 1200);
      if (when && !Number.isFinite(new Date(when).getTime())) warn(`Lecture "${title}": "${when}" is not a date, so it was left unscheduled.`);
      const id = unique(cleanId(x.id, 'lec', title), lectures);
      lectures.set(id, {
        id, subjectId, chapterId: chapter ? chapter.id : '', title, faculty: text(x.faculty, 80), description: text(x.description, 2000), classType: x.classType || x.class_type, sourceType: url ? text(x.sourceType || x.source_type, 20) || 'link' : 'none', sourceUrl: url,
        thumbnail: text(x.thumbnail, 1200), notesUrl: text(x.notesUrl || x.notes_url, 1200), durationMin: Math.max(0, Number(x.durationMin ?? x.duration_min) || 0), free: yes(x.free), published: x.published !== false && x.published !== 0,
        scheduledAt: when && Number.isFinite(new Date(when).getTime()) ? when : '', order: Number(x.order ?? x.ord) || i + 1, ...(x.createdAt || x.created_at ? { createdAt: text(x.createdAt || x.created_at, 40) } : {}),
      });
    });
    list(raw.announcements).slice(0, 500).forEach((x, i) => {
      const title = text(x?.title, 140);
      if (!title) return warn(`Announcement ${i + 1} has no title.`);
      const id = unique(cleanId(x.id, 'ann', title), news);
      news.set(id, { id, title, body: text(x.body, 1200), active: x.active !== false && x.active !== 0, ...(x.createdAt || x.created_at ? { createdAt: text(x.createdAt || x.created_at, 40) } : {}) });
    });

    if (Array.isArray(ws.testsCatalog)) {
      const today = new Date().toISOString().slice(0, 10);
      ws.testsCatalog = ws.testsCatalog.filter(plain).map((t, i) => {
        const date = C.dates.iso(t.date) || C.dates.iso(t.fullDate), scored = t.score !== undefined && t.score !== null && t.score !== '';
        if (!date && !t.dateLabel) warn(`Test "${text(t.title, 80) || i + 1}" has no date. Write it as 2026-12-27.`);
        const status = ['upcoming', 'attempted', 'missed'].includes(t.status) ? t.status : /done|complete/i.test(t.status || '') || scored ? 'attempted' : date && date >= today ? 'upcoming' : 'missed';
        return { ...t, id: text(t.id, 50) || `test_${slug(`${t.title || 'test'}_${date || i + 1}`)}`, ...(date ? { date } : {}), status };
      });
    }
    if (Array.isArray(ws.timetable)) ws.timetable = ws.timetable.filter(plain).map((x, i) => {
      const subjectId = subjectOf(x.subjectId || x.subject), start = clock(x.start), end = clock(x.end), name = text(x.title, 160) || `Class ${i + 1}`;
      if (!subjectId) { warn(`Timetable: "${name}" has no matching subject.`); return null; }
      if (!start || !end || end <= start) { warn(`Timetable: "${name}" needs a start and a later end, such as 08:00 and 09:30.`); return null; }
      return { ...x, subjectId, title: text(x.title, 160) || `${({ ...Object.fromEntries(mine.map(m => [m.id, m])), ...Object.fromEntries(subjects), ...Object.fromEntries(extra) })[subjectId]?.name || 'Subject'} class`, start, end };
    }).filter(Boolean);
    if (Array.isArray(ws.questions)) ws.questions = ws.questions.filter(plain).map((q, i) => {
      const subjectId = subjectOf(q.subjectId || q.subject), prompt = text(q.prompt || q.question, 600);
      let options = list(q.options).map(o => text(o, 240)).filter(Boolean);
      const answer = text(q.answer, 240), at = options.findIndex(o => o.toLowerCase() === answer.toLowerCase());
      if (at > 0) options = [options[at], ...options.filter((_, k) => k !== at)]; // the app keeps the right answer first
      else if (answer && at < 0) options = [answer, ...options];
      if (!prompt || options.length < 2 || !subjectId) { warn(`Question ${i + 1} needs a subject, a prompt and at least two options.`); return null; }
      return { id: text(q.id, 64) || `q_${slug(prompt).slice(0, 40)}_${i + 1}`, subjectId, prompt, options: options.slice(0, 4), reason: text(q.reason || q.explanation, 600), exam: text(q.exam, 64) };
    }).filter(Boolean);
    if (Array.isArray(ws.notices)) ws.notices = ws.notices.filter(plain).map((x, i) => ({ ...x, id: text(x.id, 40) || `nt_${slug(x.title).slice(0, 24)}_${i + 1}` }));
    if (Array.isArray(ws.courses)) ws.courses = ws.courses.filter(plain).map(c => ({ ...c, subjects: list(c.subjects).map(subjectOf).filter(Boolean) }));
    if (Array.isArray(ws.personalDetails?.batches)) ws.personalDetails = { ...ws.personalDetails, batches: ws.personalDetails.batches.filter(plain).map(b => ({ ...b, batchName: b.batchName || b.name || b.batch, program: b.program || b.course })) };

    if (subjects.size) doc.subjects = [...subjects.values(), ...extra.values()]; else if (extra.size) doc.extraSubjects = [...extra.values()];
    if (Array.isArray(raw.chapters)) doc.chapters = [...chapters.values()];
    if (Array.isArray(raw.lectures)) doc.lectures = [...lectures.values()];
    if (Array.isArray(raw.announcements)) doc.announcements = [...news.values()];

    if (['name', 'phone', 'email'].some(k => text(ws[k]))) found.push({ key: 'profile', count: 1, text: text(ws.name) ? `Profile: ${text(ws.name, 60)}` : 'Profile' });
    if (ws.personalDetails?.batches?.length) found.push({ key: 'batches', count: ws.personalDetails.batches.length, text: countOf('batches', ws.personalDetails.batches.length) });
    if (text(ws.wellbeing?.mentorName)) found.push({ key: 'mentor', count: 1, text: `Mentor: ${text(ws.wellbeing.mentorName, 80)}` });
    const sizes = { subjects: subjects.size, chapters: chapters.size, lectures: lectures.size, ...Object.fromEntries(Object.keys(NOUNS).filter(k => Array.isArray(ws[k])).map(k => [k, ws[k].length])), announcements: news.size };
    for (const [key, count] of Object.entries(sizes)) if (count) found.push({ key, count, text: countOf(key, count) });
    if (!found.length && !Object.keys(ws).length && !Object.keys(doc.settings).length) errors.push('Nothing in this file matches an Allenclone library. Download the sample to see the layout.');
    return { ok: !errors.length, errors, warnings, found, doc };
  }

  /** The complete library after an import. Sections the file leaves out are kept as they are.
      `merge` adds the file's rows to yours; `replace` swaps the sections the file contains. */
  function planImport(current, read, mode) {
    const doc = read.doc, merge = mode === 'merge', now = C.read(current.settings?.workspace);
    const upsert = (a, b) => { const out = new Map(list(a).map(x => [x.id, x])); list(b).forEach(x => out.set(x.id, { ...(out.get(x.id) || {}), ...x })); return [...out.values()]; };
    const swap = (a, b) => (b === undefined ? list(a) : merge ? upsert(a, b) : b);
    const ws = { ...now };
    for (const [key, value] of Object.entries(doc.workspace)) {
      if (merge && Array.isArray(value) && value.every(x => plain(x) && x.id)) ws[key] = upsert(now[key], value);
      else if (['name', 'email', 'phone'].includes(key) && !text(value)) continue; // an empty box never wipes the profile
      else if (plain(value) && plain(now[key])) ws[key] = { ...now[key], ...Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) };
      else ws[key] = value;
    }
    delete ws.onboarding;
    const subjects = upsert(swap(current.subjects, doc.subjects), doc.extraSubjects), ids = new Set(subjects.map(x => x.id));
    if (!merge && doc.subjects && !doc.workspace.courses) ws.courses = ws.courses.map(c => ({ ...c, subjects: c.subjects.filter(id => ids.has(id)) }));
    const inside = value => value.filter(x => ids.has(x.subjectId));
    return { settings: { ...doc.settings, workspace: ws }, subjects, chapters: inside(swap(current.chapters, doc.chapters)), lectures: inside(swap(current.lectures, doc.lectures)), announcements: swap(current.announcements, doc.announcements) };
  }

  /** Calendar classes from a daily timetable. `weekdays` uses 0 = Monday. */
  function timetableClasses(timetable, { from = new Date(), days = 14, weekdays = [0, 1, 2, 3, 4, 5] } = {}) {
    const out = [], minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    for (let i = 0; i < days; i += 1) {
      const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
      if (!weekdays.includes((day.getDay() + 6) % 7)) continue;
      for (const r of timetable) {
        const start = minutes(r.start);
        // The same day and slot always gets the same id, so filling twice never doubles a class.
        const id = `tt_${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}_${r.start.replace(':', '')}`;
        out.push({ id, subjectId: r.subjectId, title: r.title, faculty: r.faculty || '', classType: r.classType || 'offline', thumbnail: r.thumbnail || '', durationMin: minutes(r.end) - start, scheduledAt: new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(start / 60), start % 60).toISOString(), sourceType: 'none', published: true });
      }
    }
    return out.slice(0, 200);
  }

  /* -------------------------------------------------------------- template */

  /** The sample a new user downloads. Same layout as Export JSON, with notes that import ignores. */
  function sampleTemplate(who = {}) {
    const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const exam = text(who.exam, 32) || 'JEE Main', third = subjectIdsFor(exam)[2] === 'sub_biology'
      ? { id: 'sub_biology', name: 'Biology', about: 'Botany and zoology', chapter: ['chap_cell', 'Cell: The Unit of Life'], theme: 'green' }
      : { id: 'sub_maths', name: 'Maths', about: 'Algebra and calculus', chapter: ['chap_sets', 'Sets'], theme: 'teal' };
    return {
      _readme: [
        'Replace the sample values with your own, then open Admin → Setup / Import → Import JSON.',
        'Delete any section you do not need. Sections you leave out are not changed.',
        'Keep the key names. Lines that start with an underscore, like this one, are ignored.',
        'Dates are YYYY-MM-DD. Times are 24-hour HH:MM.',
        'subjectId can be an id from "subjects" or just the subject name. In questions, the first option is the correct answer.',
      ],
      _askAnAI: 'Fill this JSON with my details and return only the JSON, keeping every key name the same. My details: <paste your batch, timetable, tests and marks here>',
      settings: {
        support: 'Ask my mentor for help with this course.',
        workspace: {
          name: text(who.name, 60) || 'Your Full Name', phone: text(who.phone, 30) || '+91 98765 43210', email: text(who.email, 120) || 'you@example.com', goal: 50,
          courses: [{ grade: text(who.grade, 16) || '11th', exam, mode: 'Classroom', subjects: ['sub_physics', 'sub_chemistry', third.id] }],
          personalDetails: {
            gender: 'FEMALE', bloodGroup: 'O+', dob: '15-08-2009', parentName: 'Parent Full Name', parentPhone: '+91 90000 00000',
            batches: [{ program: `${exam.toUpperCase()} + XI (SCI.) ENGLISH`, tag: 'Regular', timing: 'Morning', batchName: 'YOUR-BATCH-NAME', validTill: '31-03-2027', formId: '1234567890' }],
          },
          wellbeing: { mentorName: 'Mentor Full Name', mentorRole: 'Your Personal Mentor', mentorPhone: '+91 91111 11111', mentorNote: 'Call after 6 PM for test planning.' },
          _timetable: 'Your daily classes. classType is offline, live or recorded.',
          timetable: [
            { subjectId: 'sub_physics', title: 'Physics class', faculty: 'Teacher name', start: '08:00', end: '09:30', classType: 'offline' },
            { subjectId: third.id, title: `${third.name} class`, faculty: 'Teacher name', start: '09:45', end: '11:15', classType: 'offline' },
            { subjectId: 'sub_chemistry', title: 'Chemistry class', faculty: 'Teacher name', start: '11:30', end: '13:00', classType: 'offline' },
          ],
          _tests: 'status is upcoming, attempted or missed. Marks and ranks are for attempted tests.',
          testsCatalog: [
            { id: 'test_next', title: 'MINOR TEST', date: day(10), time: '09:00', status: 'upcoming', durationMin: 180, mode: 'Offline', maxScore: 300, resultsOut: false, syllabus: `Physics: Kinematics • Chemistry: Mole Concept • ${third.name}: ${third.chapter[1]}` },
            {
              id: 'test_last', title: 'MINOR TEST', date: day(-14), status: 'attempted', durationMin: 180, mode: 'Offline', score: 142, maxScore: 300, classAvg: 118, accuracy: 55, summary: { correct: 41, correctMarks: 164, incorrect: 22, incorrectMarks: -22, unattempted: 12 },
              ranks: [{ label: 'Test Rank', rank: 24, total: 180, percentile: '87.22' }, { label: 'Batch Rank', rank: 6, total: 60, percentile: '91.67' }],
              subjects: [
                { id: 'physics', name: 'PHYSICS', label: 'Physics', theme: 'indigo', score: 50, maxScore: 100, classAvg: 41, correct: 14, correctMarks: 56, incorrect: 6, incorrectMarks: -6, unattempted: 5, accuracy: 56 },
                { id: 'chemistry', name: 'CHEMISTRY', label: 'Chemistry', theme: 'purple', score: 47, maxScore: 100, classAvg: 40, correct: 14, correctMarks: 56, incorrect: 9, incorrectMarks: -9, unattempted: 2, accuracy: 56 },
                { id: third.name.toLowerCase(), name: third.name.toUpperCase(), label: third.name, theme: third.theme, score: 45, maxScore: 100, classAvg: 37, correct: 13, correctMarks: 52, incorrect: 7, incorrectMarks: -7, unattempted: 5, accuracy: 52 },
              ],
              leaderboard: [{ rank: 24, name: 'You', score: 142, isYou: true }],
            },
          ],
          notices: [{ id: 'notice_1', category: 'Announcements', important: true, dateLabel: '5 Jan', title: 'Parent meeting on Saturday', body: 'Bring your last test report.', attachments: [] }],
          questions: [{ id: 'question_1', subjectId: 'sub_physics', prompt: 'What is the SI unit of force?', options: ['Newton', 'Joule', 'Watt', 'Pascal'], reason: '1 N = 1 kg·m/s².', exam: '' }],
        },
      },
      subjects: [
        { id: 'sub_physics', name: 'Physics', icon: 'physics', color: '#005AA9', description: 'Mechanics and electricity', order: 1 },
        { id: 'sub_chemistry', name: 'Chemistry', icon: 'chemistry', color: '#0F9D6B', description: 'Physical, organic and inorganic', order: 2 },
        { id: third.id, name: third.name, icon: KNOWN[third.id].icon, color: KNOWN[third.id].color, description: third.about, order: 3 },
      ],
      chapters: [
        { id: 'chap_kinematics', subjectId: 'sub_physics', title: 'Kinematics', description: '', order: 1 },
        { id: 'chap_mole', subjectId: 'sub_chemistry', title: 'Mole Concept', description: '', order: 1 },
        { id: third.chapter[0], subjectId: third.id, title: third.chapter[1], description: '', order: 1 },
      ],
      _lectures: 'sourceType is none, youtube, mp4, pdf or link. scheduledAt puts the class on the calendar and can be left out.',
      lectures: [{ id: 'lec_kinematics_1', subjectId: 'sub_physics', chapterId: 'chap_kinematics', title: 'Kinematics: motion in a straight line', faculty: 'Teacher name', description: 'Distance, displacement and velocity.', durationMin: 90, classType: 'offline', sourceType: 'none', sourceUrl: '', notesUrl: '', published: true }],
      announcements: [{ id: 'ann_1', title: 'Welcome', body: 'My library is ready.', active: true }],
    };
  }

  return { DEFAULT_CODE, CLASSES, KNOWN, text, parse, plain, stable, same, mark, countOf, isSecretKey, isDefaultCode, newCode, subjectIdsFor, knownSubject, blankPayload, toPayload, fromPayload, withoutKeys, keepKeys, holdsKeys, isEmptyPayload, filesIn, merge3, mergeAttempts, readImport, planImport, timetableClasses, sampleTemplate };
});
