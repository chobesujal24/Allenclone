/* Explicit, defensive field mapping. Unknown payloads are reported, never guessed. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./result-core.js'));
  else root.AllenAdapter = factory(root.AllenResults);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (R) {
  'use strict';
  const plain = v => v && typeof v === 'object' && !Array.isArray(v);
  const key = v => String(v).replace(/[_\s-]/g, '').toLowerCase();
  function pick(obj, names) {
    if (!plain(obj)) return undefined;
    const wanted = names.map(key), found = Object.keys(obj).find(k => wanted.includes(key(k)));
    if (found !== undefined && obj[found] !== null) return obj[found];
    for (const group of ['test', 'result', 'assessment', 'details', 'report', 'metadata', 'data']) {
      if (plain(obj[group])) { const v = pick(obj[group], names); if (v !== undefined) return v; }
    }
    return undefined;
  }
  const scalar = (obj, names) => {
    const v = pick(obj, names);
    return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
  };
  const num = (obj, names) => R.number(pick(obj, names));
  const arr = v => Array.isArray(v) ? v : [];
  const norm = v => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const day = v => {
    if (typeof v === 'number') { const d = new Date(v < 1e12 ? v * 1000 : v); if (!Number.isFinite(d.getTime())) return ''; v = d.toISOString(); }
    if (typeof v !== 'string') return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
    const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : '';
  };
  function rows(body, kind) {
    const names = {
      tests: ['tests', 'testList', 'assessments', 'exams', 'results', 'practiceTests'],
      schedule: ['classes', 'lectures', 'meetings', 'sessions', 'events', 'schedule'],
      notices: ['messages', 'notices', 'announcements', 'inbox'],
      chapters: ['chapters', 'subjects', 'subjectTabs', 'library', 'topics'],
    }[kind] || [];
    const out = [];
    function walk(obj, depth = 0) {
      if (depth > 7 || !obj) return;
      if (Array.isArray(obj)) { out.push(...obj.filter(plain)); return; }
      if (!plain(obj)) return;
      let found = false;
      for (const [k, v] of Object.entries(obj)) {
        if (names.map(key).includes(key(k)) && Array.isArray(v)) { out.push(...v.filter(plain)); found = true; }
      }
      if (found) return;
      for (const [k, v] of Object.entries(obj)) {
        if (['data', 'payload', 'response', 'content', 'items', 'rows', 'page', 'sections'].includes(k) || plain(v)) walk(v, depth + 1);
      }
    }
    walk(body);
    return out;
  }
  function ranks(raw) {
    const listed = arr(pick(raw, ['ranks', 'rankCards'])).map((r, i) => ({
      label: scalar(r, ['label', 'name', 'type']) || (i ? 'Cohort Rank' : 'Test Rank'),
      rank: num(r, ['rank', 'position']) || 0,
      total: num(r, ['total', 'totalStudents', 'totalCandidates', 'participants']) || 0,
      percentile: num(r, ['percentile', 'percentileScore']),
    }));
    if (!listed.length) {
      const rank = num(raw, ['rank', 'testRank', 'overallRank', 'air']);
      const total = num(raw, ['totalStudents', 'totalCandidates', 'participants', 'rankOutOf']);
      const percentile = num(raw, ['percentile', 'percentileScore']);
      if (rank !== null || percentile !== null) listed.push({ label: 'Test Rank', rank: rank || 0, total: total || 0, percentile });
    }
    return listed.filter(r => r.rank > 0 || r.percentile !== null).map(r => ({ ...r, percentile: r.percentile === null ? '' : String(r.percentile), basis: 'official' }));
  }
  function evidence(raw, testId, originalScore) {
    const items = arr(pick(raw, ['cohorts', 'rankEvidence'])).slice();
    const single = pick(raw, ['scoreDistribution', 'cohort', 'distribution']);
    if (plain(single)) items.push(single);
    return items.filter(c => !scalar(c, ['testId']) || scalar(c, ['testId']) === testId).map(c => {
      const entries = arr(pick(c, ['entries', 'scores', 'leaderboard']));
      const self = entries.find(r => r.isYou === true || r.isSelf === true);
      const buckets = arr(c.buckets).length ? c.buckets : entries.map(r => ({ score: typeof r === 'number' ? r : num(r, ['score', 'marks']), count: 1 }));
      return R.cleanEvidence({
        label: scalar(c, ['label', 'name']) || 'Test Rank', testId,
        total: num(c, ['total', 'totalStudents', 'totalCandidates']),
        complete: c.complete === true && !c.hasMore && !c.nextCursor,
        includesSelf: c.includesSelf === true || Boolean(self),
        originalScore: num(c, ['originalScore']) ?? (self ? num(self, ['score', 'marks']) : c.includesSelf === true ? originalScore : null),
        source: 'allen', fetchedAt: new Date().toISOString(), buckets,
      });
    }).filter(Boolean);
  }
  function test(raw) {
    const sourceId = scalar(raw, ['testId', 'examId', 'assessmentId', 'id', '_id']);
    const title = scalar(raw, ['testName', 'title', 'name', 'examName']);
    if (!title || !sourceId) return null;
    const score = num(raw, ['score', 'marks', 'obtainedMarks', 'totalScore']);
    const date = day(pick(raw, ['examDate', 'date', 'scheduledAt', 'startTime']));
    const state = scalar(raw, ['status', 'state', 'testStatus']).toLowerCase();
    const resultFlag = pick(raw, ['resultsOut', 'resultPublished']);
    const published = resultFlag === true || /publish|declared|result_out/i.test(scalar(raw, ['resultStatus']));
    const status = /missed|absent/.test(state) ? 'missed' : (/upcoming|scheduled|future/.test(state) || (resultFlag === false && !/complete|attempt|done|submitted/.test(state))) && !published ? 'upcoming' : score !== null || published || /complete|attempt|done|submitted/.test(state) ? 'attempted' : 'upcoming';
    const out = {
      sourceId, title, date, status, resultsOut: status === 'attempted' && resultFlag !== false && (score !== null || published),
      durationMin: num(raw, ['durationMin', 'duration']) || 180,
      mode: /offline|centre|center/.test(scalar(raw, ['mode']).toLowerCase()) ? 'Offline' : 'Online',
      ranks: ranks(raw),
      subjects: arr(pick(raw, ['subjects', 'subjectReports'])).map((s, i) => ({
        id: scalar(s, ['subjectId', 'id']) || `subject_${i}`, name: scalar(s, ['name', 'subjectName']).toUpperCase(),
        label: scalar(s, ['name', 'subjectName']), score: num(s, ['score', 'marks']) || 0,
        maxScore: num(s, ['maxScore', 'maxMarks']) || 100, rank: num(s, ['rank']) || 0,
        total: num(s, ['total', 'totalStudents']) || 0, percentile: String(num(s, ['percentile']) ?? ''),
      })),
      leaderboard: arr(pick(raw, ['leaderboard'])).slice(0, 50).map(r => ({ name: scalar(r, ['name']) || 'Student', score: num(r, ['score', 'marks']) || 0, rank: num(r, ['rank']) || 0, isYou: r.isYou === true || r.isSelf === true })),
      rankingMode: 'official', localEdited: false,
    };
    if (score !== null) out.score = score;
    const max = num(raw, ['maxScore', 'maxMarks', 'totalMarks']); if (max !== null) out.maxScore = max;
    out.rankEvidence = evidence(raw, sourceId, score);
    if (!out.ranks.length) { out.rankStatus = 'calculating'; out.rankMessage = 'Rank not published yet'; }
    return out;
  }
  function lecture(raw) {
    const sourceId = scalar(raw, ['meetingId', 'sessionId', 'lectureId', 'id']);
    const title = scalar(raw, ['title', 'topic', 'meetingTitle', 'lectureName', 'name']);
    const start = pick(raw, ['scheduledAt', 'startTime', 'startDateTime', 'date']);
    const d = new Date(typeof start === 'number' && start < 1e12 ? start * 1000 : start);
    if (!sourceId || !title || !start || !Number.isFinite(d.getTime())) return null;
    return { sourceId, title, scheduledAt: d.toISOString(), faculty: scalar(raw, ['faculty', 'facultyName', 'teacherName']), durationMin: num(raw, ['durationMin', 'duration']) || 60, classType: /live|online/.test(scalar(raw, ['mode', 'type']).toLowerCase()) ? 'live' : 'offline', subject: scalar(raw, ['subjectName', 'subject']) };
  }
  function redact(value, depth = 0) {
    if (depth > 12) return '[truncated]';
    if (Array.isArray(value)) return value.slice(0, 100).map(x => redact(x, depth + 1));
    if (!plain(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, /token|password|authorization|cookie|otp|secret|session.?id/i.test(k) ? '[redacted]' : redact(v, depth + 1)]));
  }
  return { pick, scalar, num, rows, ranks, test, lecture, evidence, norm, redact, day };
});