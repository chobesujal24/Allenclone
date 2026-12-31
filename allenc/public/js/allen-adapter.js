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
  function textOf(v) {
    if (typeof v === 'string' || typeof v === 'number') return String(v).trim();
    if (!plain(v)) return '';
    // ALLEN SDUI sub_text / widget_title blocks carry { text_1: "Starts", text_2: "8:00 AM, 2 Jan" }.
    const parts = ['text_1', 'text_2', 'text_3', 'text1', 'text2', 'text3']
      .map(k => (typeof v[k] === 'string' || typeof v[k] === 'number') ? String(v[k]).trim() : '')
      .filter(Boolean);
    if (parts.length) return parts.join(' ');
    for (const k of ['text', 'value', 'title', 'label', 'name']) {
      if (typeof v[k] === 'string' || typeof v[k] === 'number') {
        const s = String(v[k]).trim();
        if (s) return s;
      }
    }
    return '';
  }
  const scalar = (obj, names) => {
    for (const name of names) {
      const s = textOf(pick(obj, [name]));
      if (s) return s;
    }
    return '';
  };
  const ctaMeetingId = obj => {
    if (!plain(obj)) return '';
    for (const holder of [obj.cta, obj.primary_cta, obj.primaryCta, obj]) {
      const q = holder?.action?.data?.query || holder?.data?.query;
      const id = textOf(q?.meeting_id ?? q?.meetingId);
      if (id) return id;
    }
    return '';
  };
  const num = (obj, names) => R.number(pick(obj, names));
  const arr = v => Array.isArray(v) ? v : [];
  // First non-empty value among the names, in that order: an empty "date" never hides "startTime".
  const firstValue = (obj, names) => names.map(n => pick(obj, [n])).find(v => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim() !== ''));
  const norm = v => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const day = (v, preferFuture = false) => {
    // Epoch values are calendar days on this device (IST for ALLEN), not UTC days.
    if (typeof v === 'number') { const d = new Date(v < 1e12 ? v * 1000 : v); return Number.isFinite(d.getTime()) ? ymd(d) : ''; }
    if (typeof v !== 'string') return '';
    const s = v.trim(); if (!s) return '';
    if (/^\d{10,13}$/.test(s)) return day(Number(s), preferFuture);
    // An explicit offset (e.g. +05:30) keeps ALLEN's calendar day; UTC instants convert to local day.
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]00:?00)$/i.test(s)) { const d = new Date(s); if (Number.isFinite(d.getTime())) return ymd(d); }
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const now = new Date();
    if (/\btoday\b/i.test(s)) return ymd(now);
    if (/\bday after tomorrow\b/i.test(s)) { const d = new Date(now); d.setDate(d.getDate() + 2); return ymd(d); }
    if (/\btomorrow\b/i.test(s)) { const d = new Date(now); d.setDate(d.getDate() + 1); return ymd(d); }
    if (/\byesterday\b/i.test(s)) { const d = new Date(now); d.setDate(d.getDate() - 1); return ymd(d); }
    // "2 Jan", "30th Nov,2026", "Starts 8:00 AM, 2 Jan" and "Jan 2, 2027".
    const dayFirst = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?(?:[\s,]+(\d{4}))?\b/i);
    const monthFirst = dayFirst ? null : s.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?/i);
    const parts = dayFirst ? [dayFirst[1], dayFirst[2], dayFirst[3]] : monthFirst ? [monthFirst[2], monthFirst[1], monthFirst[3]] : null;
    if (parts) {
      const dd = Number(parts[0]), mm = MONTHS[parts[1].slice(0, 3).toLowerCase()], yy = parts[2] ? Number(parts[2]) : now.getFullYear();
      const cand = new Date(yy, mm, dd);
      if (dd >= 1 && cand.getMonth() === mm) {
        // No year printed: the nearest such date (±180 days). On 31 Dec "2 Jan" is next year,
        // while "31 Oct" and "10 Oct" stay in this year.
        if (!parts[2]) {
          const diffDays = (cand - now) / 86400000;
          if (diffDays < -180) cand.setFullYear(yy + 1);
          else if (diffDays > 180) cand.setFullYear(yy - 1);
        }
        return ymd(cand);
      }
    }
    // Indian day-first numeric dates: 05-01-2027 is 5 January.
    const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/);
    if (dmy) { const d = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])); return d.getMonth() === Number(dmy[2]) - 1 ? ymd(d) : ''; }
    // The engine's lenient parser turns "180 Min" or "Class 11" into a date: only strings that
    // carry a four-digit year may reach it.
    if (!/\b\d{4}\b/.test(s) || !(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}/i.test(s))) return '';
    const d = new Date(s); return Number.isFinite(d.getTime()) ? ymd(d) : '';
  };
  function isContainer(obj, type) {
    if (!plain(obj)) return false;
    const hasChildList = o => plain(o) && ['cards', 'list', 'widgets', 'items', 'sections', 'tabs', 'rows', 'classes', 'slots', 'test_options', 'testOptions'].some(k => Array.isArray(o[k]) && o[k].length > 0);
    if (hasChildList(obj) || hasChildList(obj.data)) return true;
    return /carousel|calendar|container|section|widget|list|group/.test(type);
  }
  function looksLike(obj, kind) {
    if (!plain(obj)) return false;
    const type = String(obj.type || obj.widget_type || obj.widgetType || obj.card_type || '').toLowerCase();
    if (kind !== 'chapters' && isContainer(obj, type)) return false;
    if (kind === 'tests') {
      // Types arrive as NOT_ATTEMPTED_TEST_OPTION or as APK class names such as InProgressTestOption.
      return Boolean(scalar(obj, ['testId', 'examId', 'assessmentId'])) || /testoption|resultavailable|notattempted|evaluationpending|inprogresstest|studenttest/.test(type.replace(/[_\s-]/g, ''));
    }
    if (kind === 'schedule') {
      const sub = scalar(obj, ['subText', 'subtitle', 'time']);
      const hasTimeText = /\b(?:starts?\s+)?\d{1,2}:\d{2}\s*(?:am|pm)?\b/i.test(sub);
      const st = scalar(obj, ['state']).toLowerCase();
      return Boolean(scalar(obj, ['meetingId', 'sessionId', 'lectureId']) || ctaMeetingId(obj))
        || /offlinebatch|onlinebatch|liveclass|scheduledclass|activityscheduleitem|scheduleddata/.test(type.replace(/[_\s-]/g, ''))
        || (Boolean(scalar(obj, ['title', 'topic'])) && Boolean(hasTimeText || /scheduled|live_class|offline_class|online_class/.test(st) || pick(obj, ['scheduledAt', 'startTime', 'startDateTime', 'venue', 'facultyName', 'scheduleStatus', 'cardState']) || plain(obj.slot)));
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
    const push = (item, dayHint = '') => {
      if (!plain(item) || seen.has(item)) return;
      seen.add(item);
      out.push(kind === 'schedule' && dayHint && firstValue(item, ['scheduledAt', 'startTime', 'startDateTime', 'date']) === undefined ? { ...item, _parentDate: dayHint } : item);
    };
    // ScheduleDayContent carries its day ("Tomorrow") on itself or on its `section`.
    const dayHintOf = obj => {
      if (!plain(obj)) return '';
      for (const source of [obj, obj.section]) {
        if (!plain(source)) continue;
        for (const k of ['date', 'day', 'title', 'subtitle', 'label']) {
          const v = source[k];
          if (typeof v === 'string' && day(v, true)) return v.trim();
        }
      }
      return '';
    };
    const SKIP_KEYS = new Set(['page_layout', 'onscroll_actions', 'onload_actions', 'tracking_params', 'view_tracking_params', 'click_tracking_params', 'seo_data', 'layout_params', 'selected_tab_icon', 'default_tab_icon']);
    function walk(obj, depth = 0, dayHint = '') {
      if (depth > 24 || !obj) return;
      if (Array.isArray(obj)) {
        for (const item of obj) {
          if (looksLike(item, kind)) { push(item, dayHint); continue; }
          if (plain(item) || Array.isArray(item)) walk(item, depth + 1, dayHint);
        }
        return;
      }
      if (!plain(obj)) return;
      const nextHint = (kind === 'schedule' && (Array.isArray(obj.cards) || Array.isArray(obj.slots) || Array.isArray(obj.classes) || Array.isArray(obj.data?.cards)) ? (dayHintOf(obj) || dayHintOf(obj.data)) : '') || dayHint;
      if (looksLike(obj, kind)) { push(obj, nextHint); return; }
      const consumed = new Set();
      for (const [k, v] of Object.entries(obj)) {
        if (SKIP_KEYS.has(k)) continue;
        if (Array.isArray(v) && wanted.has(key(k))) {
          consumed.add(k);
          for (const item of v) {
            if (!plain(item)) continue;
            const t = String(item.type || item.widget_type || item.widgetType || item.card_type || '').toLowerCase();
            if (kind !== 'chapters' && isContainer(item, t)) walk(item, depth + 1, nextHint);
            else push(item, nextHint);
          }
        }
      }
      for (const [k, v] of Object.entries(obj)) {
        if (consumed.has(k) || SKIP_KEYS.has(k)) continue;
        if (plain(v) || Array.isArray(v)) walk(v, depth + 1, nextHint);
      }
    }
    walk(body);
    return out;
  }
  function discoverPageUrls(body) {
    const urls = new Set();
    function walk(obj, depth = 0) {
      if (depth > 20 || !obj) return;
      if (Array.isArray(obj)) { obj.forEach(x => walk(x, depth + 1)); return; }
      if (!plain(obj)) return;
      for (const k of ['page_url', 'pageUrl', 'url', 'uri', 'route', 'deeplink', 'deep_link', 'path', 'target', 'link']) {
        const v = obj[k];
        if (typeof v !== 'string') continue;
        const cleaned = v.trim().replace(/^allen:\/\/[^/]*/i, '').replace(/^https?:\/\/allen\.in/i, '').split('?')[0];
        if (/^\/[a-z0-9_/-]{2,80}$/i.test(cleaned)) {
          if (/test|sched|plan|study|cal|class|notice|learn|home|timetable|explore/i.test(cleaned) && !/^\/(api|v1|assets|doubts|download|taj-ui|preclass|multi-course|profile|refer)/i.test(cleaned)) urls.add(cleaned);
        }
      }
      for (const [k, v] of Object.entries(obj)) { if (k !== 'page_layout' && k !== 'onscroll_actions' && (plain(v) || Array.isArray(v))) walk(v, depth + 1); }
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
    const score = num(raw, ['score', 'marks', 'obtainedMarks', 'marksObtained', 'marksScored', 'totalScore', 'studentScore', 'proficiencyScore']);
    // Test cards carry labels ([31 Oct] [180 Min] [Offline]) on themselves or inside `data`.
    const labelsText = Array.isArray(raw.labels) || Array.isArray(pick(raw, ['labels'])) ? (Array.isArray(raw.labels) ? raw.labels : pick(raw, ['labels'])).map(x => typeof x === 'string' ? x : scalar(x, ['text', 'label', 'title'])).filter(Boolean) : [];
    const state = scalar(raw, ['status', 'state', 'testStatus', 'testState']).toLowerCase();
    const resultFlag = pick(raw, ['resultsOut', 'resultPublished']);
    const resultText = scalar(raw, ['resultStatus', 'testState', 'status']);
    const published = resultFlag === true || (/publish|declared|result_out|result_available/i.test(resultText) && !/(?:not|un)[_\s-]?publish/i.test(resultText));
    const explicitUpcoming = /upcoming|scheduled|future|live/.test(state);
    const labelDate = labelsText.map(t => day(t, explicitUpcoming)).find(Boolean) || '';
    const date = day(firstValue(raw, ['examDate', 'date', 'scheduledAt', 'startTime', 'testTime']), explicitUpcoming) || labelDate;
    const today = ymd(new Date());
    const isPastDate = Boolean(date && date < today);
    let status;
    // NOT_ATTEMPTED contains "attempt", so it is decided before the generic attempted states.
    // ACTIVE is not an upcoming signal: only the date decides then.
    if (/missed|absent|expired/.test(state)) status = 'missed';
    else if (score !== null || published) status = 'attempted';
    else if (/not[_\s-]?attempted|unattempted/.test(state)) status = isPastDate ? 'missed' : 'upcoming';
    else if (/complete|attempt|done|submitted|eval|result|in[_\s-]?progress/.test(state)) status = 'attempted';
    else if (explicitUpcoming && !isPastDate) status = 'upcoming';
    else if (isPastDate) status = 'attempted';
    else status = 'upcoming';
    const durMatch = labelsText.join(' ').match(/(\d+)\s*min/i);
    const out = {
      sourceId, title, date, status, resultsOut: status === 'attempted' && resultFlag !== false && (score !== null || published),
      durationMin: num(raw, ['durationMin', 'duration']) || (durMatch ? Number(durMatch[1]) : 180),
      mode: /offline|centre|center/i.test(scalar(raw, ['mode']) + ' ' + labelsText.join(' ')) ? 'Offline' : 'Online',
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
  function parseTimeDate(start, slotText, parentDate = '') {
    if (typeof start === 'number') { const d = new Date(start < 1e12 ? start * 1000 : start); return Number.isFinite(d.getTime()) ? d : null; }
    if (typeof start === 'string') {
      const direct = new Date(start);
      if (Number.isFinite(direct.getTime()) && /\d{4}|T\d{2}:/.test(start)) return direct;
    }
    // Prefer an explicit date on the card itself ("8:00 AM, 2 Jan") over a cached parent tab title ("Day after tomorrow").
    const isoDay = day(start, true) || day(slotText, true) || day(parentDate, true);
    if (!isoDay) return null;
    const tm = `${start || ''} ${slotText || ''}`.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    let hh = 9, mm = 0;
    if (tm) {
      hh = Number(tm[1]); mm = Number(tm[2]);
      if (tm[3]) { const ap = tm[3].toUpperCase(); if (ap === 'PM' && hh < 12) hh += 12; if (ap === 'AM' && hh === 12) hh = 0; }
    }
    const built = new Date(`${isoDay}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`);
    return Number.isFinite(built.getTime()) ? built : null;
  }
  const SUBJECTS = [['Physics', /\b(physics|phys|phy)\b/i], ['Chemistry', /\b(chemistry|chem|organic|inorganic|physical chemistry)\b/i], ['Maths', /\b(maths?|mathematics)\b/i], ['Biology', /\b(biology|bio|botany|zoology)\b/i]];
  const canonicalSubject = text => (SUBJECTS.find(([, re]) => re.test(String(text || ''))) || [''])[0];
  function inferSubject(raw, title) {
    const direct = scalar(raw, ['subjectName', 'subject', 'label', 'topic']);
    // "Mathematics", "Phy" or "Chem" map onto the library's own subject names and artwork.
    const named = canonicalSubject(direct) || canonicalSubject(`${title} ${scalar(raw, ['subText', 'subtitle'])}`);
    if (named) return named;
    return direct && !/^(today|tomorrow|day after|live|offline|online|upcoming|scheduled|completed|ongoing|starts?)/i.test(direct) ? direct : '';
  }
  // SDUI cards arrive either flat or as { type, data: { title, subtitle, slot, ... } }.
  function unwrapCard(raw) {
    if (!plain(raw) || !plain(raw.data) || scalar({ title: raw.title, topic: raw.topic }, ['title', 'topic'])) return raw;
    const inner = raw.data;
    return { ...inner, type: inner.type || raw.type || raw.widget_type || raw.card_type, _parentDate: raw._parentDate, id: inner.id ?? raw.id };
  }
  function lecture(input) {
    const raw = unwrapCard(input);
    const title = scalar(raw, ['title', 'topic', 'meetingTitle', 'lectureName', 'name']);
    const explicitStart = firstValue(raw, ['scheduledAt', 'startTime', 'startDateTime', 'date']);
    const slotText = plain(raw.slot) ? textOf(raw.slot) : scalar(raw, ['slot', 'time', 'subText', 'subtitle']);
    const d = parseTimeDate(explicitStart, slotText, raw._parentDate);
    const sourceId = scalar(raw, ['meetingId', 'sessionId', 'lectureId', 'id']) || ctaMeetingId(raw) || (title && d ? `sdui_${norm(title).slice(0, 28)}_${d.toISOString().slice(0, 16)}` : '');
    if (!sourceId || !title || !d) return null;
    const modeText = ['mode', 'type', 'widgetType', 'state', 'status', 'venue', 'label', 'scheduleStatus', 'cardState'].map(k => scalar(raw, [k])).concat(title).join(' ').toLowerCase();
    const subject = inferSubject(raw, title);
    const artBySubject = { Physics: '/assets/art/physics-track.webp', Maths: '/assets/art/maths-graph.webp', Chemistry: '/assets/art/chemistry-atom.webp' };
    const facRaw = scalar(raw, ['faculty', 'facultyName', 'teacherName']);
    const subFallback = scalar(raw, ['subtitle', 'subText']);
    const faculty = facRaw || (/^starts?\s+\d/i.test(subFallback) ? '' : subFallback);
    return { sourceId, title, scheduledAt: d.toISOString(), faculty, durationMin: num(raw, ['durationMin', 'duration']) || 90, classType: /live|online/.test(modeText) && !/offline|classroom/.test(modeText) ? 'live' : 'offline', subject, thumbnail: artBySubject[subject] || '' };
  }
  // Layout stubs, survey bottomsheets, tracking and styles hide real page_content.widgets in Inspector.
  const COMPACT_SKIP = new Set(['page_layout', 'onscroll_actions', 'onload_actions', 'tracking_params', 'view_tracking_params', 'click_tracking_params', 'seo_data', 'selected_tab_icon', 'default_tab_icon', 'style']);
  function redact(value, depth = 0, compact = false) {
    if (depth > 22) return '[truncated]';
    if (Array.isArray(value)) return value.slice(0, 100).map(x => redact(x, depth + 1, compact));
    if (!plain(value)) return value;
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (compact && COMPACT_SKIP.has(k)) {
        if ((k === 'page_layout' || k === 'onscroll_actions' || k === 'onload_actions') && Array.isArray(v)) out[k] = `[${v.length} ${k} entries omitted]`;
        continue;
      }
      out[k] = /token|password|authorization|cookie|otp|secret|session.?id/i.test(k) ? '[redacted]' : redact(v, depth + 1, compact);
    }
    return out;
  }
  /** Builds a compact top-of-payload summary of SDUI widgets so mobile copy/paste never cuts off before widgets appear. */
  function summarizePage(body) {
    if (!plain(body)) return null;
    const roots = [body.data, body.page_data, ...(Array.isArray(body.data?.tab_data) ? body.data.tab_data.map(t => t?.tab_info?.page_data) : [])].filter(plain);
    const widgets = [];
    for (const r of roots) {
      for (const bucket of ['widgets', 'header_widgets', 'floating_widgets']) {
        if (Array.isArray(r.page_content?.[bucket])) widgets.push(...r.page_content[bucket].filter(plain));
      }
    }
    if (!widgets.length && !roots.length) return null;
    const pg = body.pagination_data || body.data?.pagination_data || roots.map(r => r.pagination_data).find(plain) || null;
    const widgetTypes = widgets.map((w, i) => ({
      i, type: scalar(w, ['type', 'widget_type', 'widgetType']) || '(unknown)',
      title: scalar(w, ['title', 'heading', 'name']).slice(0, 60),
      dataKeys: plain(w.data) ? Object.keys(w.data).slice(0, 12) : [],
    }));
    const schedRe = /sched|cal|class|batch|session|meeting|timetable|live|async|lecture/i;
    const scheduleWidgets = widgets.filter(w => schedRe.test(JSON.stringify(w).slice(0, 600))).slice(0, 6).map(w => redact(w, 0, true));
    return {
      page_name: scalar(body.data?.page_info || roots[0]?.page_info, ['name', 'title']),
      pagination_data: pg,
      widget_count: widgets.length,
      widget_types: widgetTypes,
      discovered_urls: discoverPageUrls(body),
      schedule_widgets: scheduleWidgets,
    };
  }
  return { pick, scalar, num, rows, discoverPageUrls, summarizePage, ranks, test, lecture, evidence, norm, redact, day, canonicalSubject };
});