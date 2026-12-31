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
  function looksLike(obj, kind) {
    if (!plain(obj)) return false;
    const type = String(obj.type || obj.widget_type || obj.widgetType || obj.card_type || '').toLowerCase();
    if (kind === 'tests') {
      return Boolean(scalar(obj, ['testId', 'examId', 'assessmentId'])) || /test_option|result_available|not_attempted|evaluation_pending|student_test/.test(type);
    }
    if (kind === 'schedule') {
      return Boolean(scalar(obj, ['meetingId', 'sessionId', 'lectureId'])) || /schedule_card|offline_batch_schedule|online_batch_schedule|live_class|activity_schedule/.test(type)
        || (Boolean(scalar(obj, ['title', 'topic'])) && Boolean(pick(obj, ['scheduledAt', 'startTime', 'startDateTime', 'venue', 'facultyName'])));
    }
    if (kind === 'notices') {
      return /notice|announcement|banner_notice|alert/.test(type) && Boolean(scalar(obj, ['title', 'subject']));
    }
    if (kind === 'chapters') {
      return Boolean(scalar(obj, ['chapterName', 'chapterId'])) || /continue_studying|subject_tab|chapter/.test(type)
        || (Boolean(scalar(obj, ['subjectName', 'name', 'title'])) && (Array.isArray(obj.chapters) || Array.isArray(obj.topics) || Array.isArray(obj.playlists)));
    }
    return false;
  }
  function rows(body, kind) {
    const names = {
      tests: ['tests', 'testList', 'studentTests', 'assessments', 'exams', 'results', 'practiceTests', 'testOptions', 'completedTests', 'upcomingTests', 'missedTests'],
      schedule: ['classes', 'lectures', 'meetings', 'sessions', 'events', 'schedule', 'scheduleCards', 'liveClasses', 'slots'],
      notices: ['messages', 'notices', 'announcements', 'inbox', 'notifications'],
      chapters: ['chapters', 'subjects', 'subjectEntries', 'subjectList', 'subjectTabs', 'tabs', 'library', 'topics', 'playlists', 'courses', 'continueStudying'],
    }[kind] || [];
    const wanted = new Set(names.map(key));
    const out = [], seen = new Set();
    const push = item => { if (plain(item) && !seen.has(item)) { seen.add(item); out.push(item); } };
    function walk(obj, depth = 0) {
      if (depth > 11 || !obj) return;
      if (Array.isArray(obj)) {
        for (const item of obj) {
          if (looksLike(item, kind)) { push(item); continue; }
          if (plain(item) || Array.isArray(item)) walk(item, depth + 1);
        }
        return;
      }
      if (!plain(obj)) return;
      if (looksLike(obj, kind)) { push(obj); return; }
      const consumed = new Set();
      for (const [k, v] of Object.entries(obj)) {
        if (Array.isArray(v) && wanted.has(key(k))) {
          consumed.add(k);
          for (const item of v) { if (plain(item)) push(item); }
        }
      }
      for (const [k, v] of Object.entries(obj)) {
        if (consumed.has(k)) continue;
        if (plain(v) || Array.isArray(v)) walk(v, depth + 1);
      }
    }
    walk(body);
    return out;
  }
  function discoverPageUrls(body) {
    const urls = new Set();
    function walk(obj, depth = 0) {
      if (depth > 11 || !obj) return;
      if (Array.isArray(obj)) { obj.forEach(x => walk(x, depth + 1)); return; }
      if (!plain(obj)) return;
      for (const k of ['page_url', 'pageUrl', 'url', 'route']) {
        const v = obj[k];
        if (typeof v === 'string' && /^\/[a-z0-9_/-]{2,80}$/i.test(v.trim())) {
          const p = v.trim();
          if (/test|sched|plan|study|cal|class|notice|learn|home/i.test(p) && !/^\/(api|v1|assets|doubts|download)/i.test(p)) urls.add(p);
        }
      }
      for (const v of Object.values(obj)) { if (plain(v) || Array.isArray(v)) walk(v, depth + 1); }
    }
    walk(body);
    return [...urls];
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
    const score = num(raw, ['score', 'marks', 'obtainedMarks', 'totalScore', 'proficiencyScore']);
    const labelDates = Array.isArray(raw.labels) ? raw.labels.map(x => typeof x === 'string' ? x : scalar(x, ['text', 'label', 'title'])).find(Boolean) : '';
    const date = day(pick(raw, ['examDate', 'date', 'scheduledAt', 'startTime', 'testTime'])) || day(labelDates);
    const state = scalar(raw, ['status', 'state', 'testStatus', 'testState']).toLowerCase();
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
    const title = scalar(raw, ['title', 'topic', 'meetingTitle', 'lectureName', 'name']);
    const start = pick(raw, ['scheduledAt', 'startTime', 'startDateTime', 'date']);
    const d = new Date(typeof start === 'number' && start < 1e12 ? start * 1000 : start);
    const sourceId = scalar(raw, ['meetingId', 'sessionId', 'lectureId', 'id']) || (title && Number.isFinite(d.getTime()) ? `sdui_${norm(title).slice(0, 28)}_${d.toISOString().slice(0, 16)}` : '');
    if (!sourceId || !title || !start || !Number.isFinite(d.getTime())) return null;
    const modeText = scalar(raw, ['mode', 'type', 'widgetType', 'state', 'venue']).toLowerCase();
    return { sourceId, title, scheduledAt: d.toISOString(), faculty: scalar(raw, ['faculty', 'facultyName', 'teacherName', 'subtitle', 'subText']), durationMin: num(raw, ['durationMin', 'duration']) || 60, classType: /live|online/.test(modeText) && !/offline/.test(modeText) ? 'live' : 'offline', subject: scalar(raw, ['subjectName', 'subject', 'label']) };
  }
  function redact(value, depth = 0) {
    if (depth > 12) return '[truncated]';
    if (Array.isArray(value)) return value.slice(0, 100).map(x => redact(x, depth + 1));
    if (!plain(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, /token|password|authorization|cookie|otp|secret|session.?id/i.test(k) ? '[redacted]' : redact(v, depth + 1)]));
  }
  return { pick, scalar, num, rows, discoverPageUrls, ranks, test, lecture, evidence, norm, redact, day };
});