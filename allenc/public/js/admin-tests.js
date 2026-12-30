/* Admin → Tests. Every value on the student's test cards and result screens is edited here:
   date, marks, ranks, subject reports, topics, leaderboard, and the "Rank is being calculated" switch. */
'use strict';
(function () {
  const F = window.AdminForm, C = window.AllenCatalog, R = window.AllenResults, { esc } = F;
  const local = { tests: null, page: null, open: '', pane: 'basics', subject: 0, filter: 'all', dirty: false, auto: true, plus: 4, minus: 1 };
  const STATUS = [['attempted', 'Done'], ['missed', 'Missed'], ['upcoming', 'Upcoming']];
  const RANK = [['published', 'Show ranks'], ['calculating', 'Rank is being calculated'], ['hidden', 'Hide ranks']];
  const PANES = [['basics', 'Basics'], ['marks', 'Marks'], ['ranks', 'Ranks'], ['subjects', 'Subjects & topics'], ['board', 'Leaderboard']];
  const RANK_CARDS = ['Test Rank', 'Center Rank', 'Test Center Rank', 'Batch Rank', 'Campus Rank'];
  const LEVELS = ['Easy', 'Medium', 'Hard'];
  const chip = { attempted: 'ok', missed: 'bad', upcoming: 'brand' };
  const name = status => STATUS.find(s => s[0] === status)[1];
  const all = t => (t.correct || 0) + (t.incorrect || 0) + (t.unattempted || 0);
  const pct = (part, whole) => (whole ? Math.round(part / whole * 100) : 0);
  const blankTopic = () => ({ name: 'New topic', scored: 0, max: 0, correct: 0, incorrect: 0, unattempted: 0, subtopics: [] });
  const blankSubject = (label, theme) => ({ id: F.uid('sub'), name: label.toUpperCase(), label, theme, score: 0, maxScore: 100, classAvg: 0, rank: 0, total: 0, percentile: '', accuracy: 0, correct: 0, correctMarks: 0, incorrect: 0, incorrectMarks: 0, unattempted: 25, improvements: LEVELS.map(level => ({ gain: 0, count: 0, level })), lowTopics: [], remainingTopics: [] });
  const standard = () => [blankSubject('Maths', 'teal'), blankSubject('Chemistry', 'purple'), blankSubject('Physics', 'indigo')];
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function blankTest(status, date) {
    return C.read({ testsCatalog: [{ id: F.uid('test'), title: 'MINOR TEST', date, status, resultsOut: status !== 'upcoming', subjects: status === 'attempted' ? standard() : [], ranks: status === 'attempted' ? RANK_CARDS.map(label => ({ label, rank: 0, total: 0, percentile: '' })) : [], summary: {}, leaderboard: [] }] }).testsCatalog[0];
  }

  /* ------------------------------------------------------ calculations
     The same rules reproduce every number of the reference result: +4 / −1 marks,
     accuracy = correct ÷ all questions, percentile = (total − rank + 1) ÷ total. */
  function fromCounts(o) {
    o.correctMarks = o.correct * local.plus;
    o.incorrectMarks = -o.incorrect * local.minus || 0;
  }
  function totals(t) {
    if (!t.subjects.length) return;
    const sum = key => t.subjects.reduce((n, s) => n + (Number(s[key]) || 0), 0);
    t.summary = { correct: sum('correct'), correctMarks: sum('correctMarks'), incorrect: sum('incorrect'), incorrectMarks: sum('incorrectMarks'), unattempted: sum('unattempted') };
    t.score = sum('score'); t.maxScore = sum('maxScore') || t.maxScore;
    t.accuracy = pct(t.summary.correct, all(t.summary));
  }
  function you(t) {
    const row = t.leaderboard.find(r => r.isYou);
    if (!row) return;
    row.score = t.score;
    if (t.ranks[0]) row.rank = t.ranks[0].rank;
  }
  /** Runs after each edit. Only values that depend on the edited field change. */
  function follow(t, path, before) {
    if (path === 'date' && t.date) {
      const old = before && C.dates.iso(before);
      if (!old || !t.dateLabel || t.dateLabel === C.dates.label(old)) t.dateLabel = C.dates.label(t.date);
      if (!old || !t.fullDate || C.dates.iso(t.fullDate) === old) t.fullDate = C.dates.full(t.date);
    }
    if (!local.auto) return;
    const s = /^subjects\.(\d+)\.(\w+)$/.exec(path), topic = /^(subjects\.\d+\.(?:lowTopics|remainingTopics)\.\d+)\.(correct|incorrect|unattempted)$/.exec(path), rank = /^ranks\.(\d+)\.(rank|total)$/.exec(path), gain = /^(subjects\.\d+\.improvements\.\d+)\.count$/.exec(path);
    if (topic) { const x = F.get(t, topic[1]); x.scored = x.correct * local.plus - x.incorrect * local.minus; x.max = all(x) * local.plus; }
    if (gain) { const g = F.get(t, gain[1]); g.gain = g.count * local.plus; }
    if (s) {
      const x = t.subjects[s[1]];
      if (['correct', 'incorrect', 'unattempted'].includes(s[2])) { fromCounts(x); x.score = x.correctMarks + x.incorrectMarks; x.maxScore = all(x) * local.plus || x.maxScore; x.accuracy = pct(x.correct, all(x)); totals(t); }
      if (['correctMarks', 'incorrectMarks'].includes(s[2])) { x.score = x.correctMarks + x.incorrectMarks; totals(t); }
      if (['score', 'maxScore'].includes(s[2])) totals(t);
      if (['rank', 'total'].includes(s[2])) x.percentile = C.percentile(x.rank, x.total);
    }
    if (/^summary\.(correct|incorrect|unattempted)$/.test(path)) { fromCounts(t.summary); t.score = t.summary.correctMarks + t.summary.incorrectMarks; t.accuracy = pct(t.summary.correct, all(t.summary)); }
    if (rank) { const r = t.ranks[rank[1]]; r.percentile = C.percentile(r.rank, r.total); }
    if (R && /(^score$|^summary\.|^subjects\.\d+\.(score|correct|incorrect|correctMarks|incorrectMarks)$)/.test(path)) {
      if (t.sourceId && (!t.rankingMode || t.rankingMode === 'official')) t.rankingMode = 'cohort';
      R.apply(t);
    }
    you(t);
  }

  function rankingPanel(t, p) {
    if (!t.sourceId && !t.rankEvidence?.length) return '';
    const result = R?.calculate(t.score, t.rankEvidence?.[0]);
    const evidence = t.rankEvidence?.[0];
    const manual = t.rankingMode === 'manual';
    return `<section class="result-rules">
      <b>${t.localEdited ? 'Protected from sync. Edit anytime.' : 'Your marks, your control.'}</b>
      <div class="result-ranking-status">${manual
        ? '<strong>Manual ranks</strong><p>You control the rank values. They are not calculated from marks.</p>'
        : result?.available
          ? `<strong>Position ${result.rank}${result.rankEnd !== result.rank ? `–${result.rankEnd}` : ''} of ${result.total} · ${result.percentile} percentile</strong><p>Calculated from the complete supplied cohort, not an official reissued result.</p>`
          : `<strong>Accurate rank unavailable</strong><p>${esc(result?.reason || 'Complete cohort data is needed. Your edited marks are still saved.')}</p>`}
      </div>
      <details><summary>Ranking source &amp; options</summary><div class="form-stack">
        ${F.select('Ranking after a marks edit', `${p}.rankingMode`, t.rankingMode || 'cohort', [['cohort', 'Calculate from complete cohort'], ['manual', 'Enter ranks manually']])}
        ${evidence ? `<small>${esc(evidence.label)} · ${evidence.buckets.reduce((n, b) => n + b.count, 0)} / ${evidence.total} scores · ${evidence.complete ? 'Complete' : 'Incomplete'} · ${esc(evidence.source === 'allen' ? 'API data' : 'Imported sample/data')}</small>` : ''}
        <p>Saving an edit protects this test in Supabase from later API imports. You can keep editing it. Tied marks use a position range because official tie-break rules can differ.</p>
        <div class="toolbar flush"><button type="button" class="btn btn-ghost btn-sm" data-do="cohort-import">Import score distribution</button><button type="button" class="btn btn-ghost btn-sm" data-do="cohort-recalculate">Recalculate</button></div>
      </div></details>
    </section>`;
  }

  /* --------------------------------------------------------------- list */
  function row(t, i) {
    const p = `tests.${i}`, done = t.status === 'attempted';
    return `<article class="card test-row" data-i="${i}"><header><div><b>${esc(t.title)}</b><small>${esc(t.dateLabel)} · ${esc(t.durationMin)} min · ${esc(t.mode)}${t.visible ? '' : ' · Hidden from students'}</small></div><span class="chip ${chip[t.status]}">${name(t.status)}</span>${done && t.rankStatus === 'calculating' ? '<span class="chip warn">Rank being calculated</span>' : ''}</header>
      <div class="quick-grid">${F.text('Date', `${p}.date`, t.date, { type: 'date' })}${F.select('Status', `${p}.status`, t.status, STATUS)}
      ${done ? `${F.number('Marks', `${p}.score`, t.score)}${F.number('Out of', `${p}.maxScore`, t.maxScore, { min: 1 })}${F.number('Rank', `${p}.ranks.0.rank`, t.ranks[0]?.rank ?? 0, { min: 0 })}${F.number('Rank out of', `${p}.ranks.0.total`, t.ranks[0]?.total ?? 0, { min: 0 })}${F.select('Rank display', `${p}.rankStatus`, t.rankStatus, RANK)}` : F.toggle('Results are out', `${p}.resultsOut`, t.resultsOut)}</div>
      <footer><button type="button" class="btn btn-primary btn-sm" data-do="open">Edit all details</button><button type="button" class="btn btn-ghost btn-sm" data-do="see">View in app</button><span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-do="dup">Duplicate</button><button type="button" class="icon-only" data-do="up" aria-label="Move up">↑</button><button type="button" class="icon-only" data-do="down" aria-label="Move down">↓</button><button type="button" class="btn btn-danger btn-sm" data-do="del">Delete</button></footer></article>`;
  }
  const PYQ_KINDS = [['paper', 'Question paper (PDF)'], ['key', 'Answer key or solutions (PDF)'], ['link', 'Official web page']];
  function pyqFile(f, i) {
    const names = local.page.pyqPapers, p = `page.pyqFiles.${i}`;
    const papers = [...names.map(n => [n, n]), ...(names.includes(f.paper) ? [] : [[f.paper, f.paper ? `${f.paper} (not in the list above)` : 'Choose a paper']])];
    return `<div class="line-card"><div class="field-row-3">${F.select('Paper', `${p}.paper`, f.paper, papers)}${F.text('Label', `${p}.title`, f.title, { max: 80, ph: 'Paper 1 · English' })}${F.select('Type', `${p}.kind`, f.kind, PYQ_KINDS)}</div>
      ${F.file('PDF or web address', `${p}.url`, f.url, { accept: 'pdf' })}<div class="row-tools"><button type="button" class="btn btn-danger btn-sm" data-do="pyq-del" data-n="${i}">Remove</button></div></div>`;
  }
  function list() {
    const n = status => local.tests.filter(t => t.status === status).length;
    const shown = local.tests.map((t, i) => [t, i]).filter(([t]) => local.filter === 'all' || t.status === local.filter);
    return `<div class="toolbar"><div class="seg-tabs" role="group" aria-label="Filter tests">${[['all', `All ${local.tests.length}`], ...STATUS.map(([id, label]) => [id, `${label} ${n(id)}`])].map(([id, label]) => `<button type="button" class="${local.filter === id ? 'on' : ''}" aria-pressed="${local.filter === id}" data-do="filter" data-id="${id}">${label}</button>`).join('')}</div>
        <span class="spacer"></span><button type="button" class="btn btn-ghost" data-do="sort">Sort by date</button><button type="button" class="btn btn-ghost" data-do="several">Add several</button><button type="button" class="btn btn-primary" data-do="add">Add test</button></div>
      <p class="page-note">Change marks and ranks here for a quick edit. Cards that share the main rank, and the student’s own leaderboard row, change with it.</p>
      ${shown.length ? shown.map(([t, i]) => row(t, i)).join('') : '<div class="card"><div class="empty-state"><h3>No tests here</h3><p>Add a done, missed or upcoming test. It appears on Home and in the Tests tab.</p><button type="button" class="btn btn-primary" data-do="add">Add test</button></div></div>'}
      <section class="card"><div class="card-head"><h2>Tests tab</h2></div><div class="card-body form-stack">
        ${F.select('Tab that opens first on Home', 'page.homeTestTab', local.page.homeTestTab, [['upcoming', 'Upcoming'], ['past', 'Past Tests'], ['missed', 'Missed Tests']])}
        <div class="field-row">${F.toggle('Test Performance Report', 'page.testSections.report', local.page.testSections.report)}${F.toggle('Mock Test zone', 'page.testSections.mock', local.page.testSections.mock)}${F.toggle('Improvement Book', 'page.testSections.improvement', local.page.testSections.improvement)}${F.toggle('PYQ Solutions', 'page.testSections.pyq', local.page.testSections.pyq)}</div>
        <div class="field-row-3">${F.text('Improvement Book topic', 'page.improvementCard.title', local.page.improvementCard.title, { max: 60 })}${F.number('Mistakes resolved', 'page.improvementCard.resolved', local.page.improvementCard.resolved, { min: 0 })}${F.number('Total mistakes', 'page.improvementCard.total', local.page.improvementCard.total, { min: 0 })}</div><p class="page-note">These are starting numbers. Questions the student misses in practice are added to them.</p>
        ${F.text('Mock Test zone exams', 'page.mockExams', local.page.mockExams, { kind: 'list', hint: 'Separate names with commas.' })}
        ${F.area('PYQ papers', 'page.pyqPapers', local.page.pyqPapers, { kind: 'lines', rows: 5, hint: 'One paper per line. Each paper opens its own page with the files below, plus any questions whose Exam &amp; year is the same name.' })}
        <h3 class="sub-title">PYQ files</h3><p class="page-note">Students open a previous-year paper as its PDF. Attach the question paper and, if you have it, the answer key: upload a PDF or paste its web address. A paper with no file is shown as “Not added yet”.</p>
        ${local.page.pyqFiles.map(pyqFile).join('')}
        <div class="toolbar flush"><button type="button" class="btn btn-ghost" data-do="pyq-add">Add PYQ file</button></div>
        <div class="toolbar flush"><button type="button" class="btn btn-ghost btn-sm" data-do="export">Export tests (JSON)</button><button type="button" class="btn btn-ghost btn-sm" data-do="import">Import tests (JSON)</button></div></div></section>`;
  }

  /* ------------------------------------------------------------- editor */
  const scheme = () => `<div class="auto-box"><label class="switch-row"><span class="txt"><b>Calculate from answer counts</b><small>Counts update marks and accuracy. Cohort ranking is controlled separately.</small></span><span class="switch"><input type="checkbox" data-do="auto" ${local.auto ? 'checked' : ''} aria-label="Calculate from answer counts"/><span></span></span></label>
    <label>Correct +<input class="input" type="number" min="0" step="any" data-do="plus" value="${local.plus}"/></label><label>Incorrect −<input class="input" type="number" min="0" step="any" data-do="minus" value="${local.minus}"/></label></div>`;
  const tools = (kind, i, extra = '') => `<div class="row-tools">${extra}<button type="button" class="icon-only" data-do="up-${kind}" data-n="${i}" aria-label="Move up">↑</button><button type="button" class="icon-only" data-do="down-${kind}" data-n="${i}" aria-label="Move down">↓</button><button type="button" class="btn btn-danger btn-sm" data-do="del-${kind}" data-n="${i}">Remove</button></div>`;
  const PANE = {
    basics: (t, p) => `<div class="field-row">${F.text('Test name', `${p}.title`, t.title, { max: 80 })}${F.select('Status', `${p}.status`, t.status, STATUS)}</div>
      <div class="field-row-3">${F.text('Date', `${p}.date`, t.date, { type: 'date' })}${F.text('Start time (optional)', `${p}.time`, t.time, { type: 'time' })}${F.number('Duration (minutes)', `${p}.durationMin`, t.durationMin, { min: 5, max: 600 })}</div>
      <div class="field-row">${F.text('Date on the card', `${p}.dateLabel`, t.dateLabel, { max: 24, hint: 'Filled from the date. Change it only for a special label.' })}${F.text('Date on the result', `${p}.fullDate`, t.fullDate, { max: 40 })}</div>
      <div class="field-row">${F.select('Mode', `${p}.mode`, t.mode, [...new Set(['Offline', 'Online', t.mode])].map(m => [m, m]))}${F.text('Paper label', `${p}.paperType`, t.paperType, { max: 32 })}</div>
      <div class="field-row">${F.toggle('Results are out', `${p}.resultsOut`, t.resultsOut, 'Off shows “Result awaited” and hides the marks.')}${F.toggle('Show to students', `${p}.visible`, t.visible)}</div>
      ${t.sourceId ? `<div class="allen-test-meta"><span>From ALLEN${t.localEdited ? ' · Edited locally (ALLEN sync will skip this test)' : ' · Following ALLEN updates until edited'}</span><button type="button" class="btn btn-ghost btn-sm" data-do="allen-reset">Reset to ALLEN data</button></div>` : ''}
      ${F.text('Green strip text', `${p}.stripText`, t.stripText, { max: 48, ph: 'Results are out' })}
      ${F.area('Syllabus', `${p}.syllabus`, t.syllabus, { rows: 4, max: 1500, hint: 'Write “Physics: topics • Chemistry: topics”. Each • starts a new subject.' })}
      ${F.file('Solution file', `${p}.solutionUrl`, t.solutionUrl, { accept: 'pdf' })}${F.file('Answer key (missed test)', `${p}.answerKeyUrl`, t.answerKeyUrl, { accept: 'pdf', hint: 'Uses the solution file when empty.' })}`,
    marks: (t, p) => `<div class="field-row-3">${F.number('Marks scored', `${p}.score`, t.score)}${F.number('Out of', `${p}.maxScore`, t.maxScore, { min: 1 })}${F.number('Class average', `${p}.classAvg`, t.classAvg)}</div>${rankingPanel(t, p)}<details class="marking-details"><summary>Marking scheme &amp; answer counts</summary>${scheme()}
      <div class="field-row-3">${F.number('Correct', `${p}.summary.correct`, t.summary.correct, { min: 0 })}${F.number('Incorrect', `${p}.summary.incorrect`, t.summary.incorrect, { min: 0 })}${F.number('Unattempted', `${p}.summary.unattempted`, t.summary.unattempted, { min: 0 })}</div>
      <div class="field-row-3">${F.number('Marks from correct', `${p}.summary.correctMarks`, t.summary.correctMarks)}${F.number('Marks lost', `${p}.summary.incorrectMarks`, t.summary.incorrectMarks)}${F.number('Answered correctly (%)', `${p}.accuracy`, t.accuracy, { min: 0, max: 100 })}</div>
      ${t.subjects.length ? '<button type="button" class="btn btn-ghost" data-do="sum">Add up the subject reports</button>' : ''}</details>`,
    ranks: (t, p) => `${rankingPanel(t, p)}<fieldset class="choice"><legend>What students see</legend>${RANK.map(([id, label]) => `<label class="${t.rankStatus === id ? 'on' : ''}"><input type="radio" name="rank-status" value="${id}" data-do="rank-status" ${t.rankStatus === id ? 'checked' : ''}/><span><b>${label}</b><small>${{ published: 'Rank cards, subject ranks and the leaderboard.', calculating: 'Only this message, in place of every rank.', hidden: 'Marks only. No rank anywhere.' }[id]}</small></span></label>`).join('')}</fieldset>
      ${t.rankStatus === 'calculating' ? F.text('Message', `${p}.rankMessage`, t.rankMessage, { max: 120, ph: C.labelText['rank.calculating'] }) : ''}
      ${scheme()}<div class="rows">${t.ranks.map((r, i) => `<div class="line-card"><div class="rank-grid">${F.text('Card', `${p}.ranks.${i}.label`, r.label, { max: 32 })}${F.number('Rank', `${p}.ranks.${i}.rank`, r.rank, { min: 0 })}${F.number('Out of', `${p}.ranks.${i}.total`, r.total, { min: 0 })}${F.text('Percentile', `${p}.ranks.${i}.percentile`, r.percentile, { max: 8 })}</div>${tools('rank', i, `<label class="check-option"><input type="checkbox" data-p="${p}.ranks.${i}.pending" ${r.pending ? 'checked' : ''}/>Only this rank is being calculated</label>`)}</div>`).join('') || '<p class="page-note">No rank cards yet.</p>'}</div>
      <div class="toolbar flush"><button type="button" class="btn btn-ghost" data-do="add-rank">Add rank card</button>${t.ranks.length ? '' : '<button type="button" class="btn btn-ghost" data-do="std-ranks">Add the 5 standard cards</button>'}</div>`,
    subjects: (t, p) => {
      if (local.subject >= t.subjects.length) local.subject = 0;
      const s = t.subjects[local.subject], q = `${p}.subjects.${local.subject}`;
      const topic = (kind, x, i) => `<details class="line-card" ${x.name === 'New topic' ? 'open' : ''}><summary><b>${esc(x.name)}</b><span class="chip">${esc(x.scored)} / ${esc(x.max)}</span></summary>${F.text('Topic', `${q}.${kind}.${i}.name`, x.name, { max: 90 })}<div class="field-row-3">${F.number('Correct', `${q}.${kind}.${i}.correct`, x.correct, { min: 0 })}${F.number('Incorrect', `${q}.${kind}.${i}.incorrect`, x.incorrect, { min: 0 })}${F.number('Unattempted', `${q}.${kind}.${i}.unattempted`, x.unattempted, { min: 0 })}</div><div class="field-row">${F.number('Marks scored', `${q}.${kind}.${i}.scored`, x.scored)}${F.number('Out of', `${q}.${kind}.${i}.max`, x.max, { min: 0 })}</div>${F.text('Sub-topics', `${q}.${kind}.${i}.subtopics`, x.subtopics, { kind: 'list', hint: 'Separate with commas.' })}<div class="row-tools"><button type="button" class="btn btn-ghost btn-sm" data-do="swap-topic" data-kind="${kind}" data-n="${i}">Move to ${kind === 'lowTopics' ? 'Remaining' : 'Low scoring'}</button><button type="button" class="icon-only" data-do="up-topic" data-kind="${kind}" data-n="${i}" aria-label="Move up">↑</button><button type="button" class="icon-only" data-do="down-topic" data-kind="${kind}" data-n="${i}" aria-label="Move down">↓</button><button type="button" class="btn btn-danger btn-sm" data-do="del-topic" data-kind="${kind}" data-n="${i}">Remove</button></div></details>`;
      return `<div class="toolbar flush"><div class="seg-tabs">${t.subjects.map((x, i) => `<button type="button" class="${i === local.subject ? 'on' : ''}" aria-pressed="${i === local.subject}" data-do="subject" data-n="${i}">${esc(x.label)}</button>`).join('')}</div><button type="button" class="btn btn-ghost btn-sm" data-do="add-subject">Add subject</button>${t.subjects.length ? '' : '<button type="button" class="btn btn-ghost btn-sm" data-do="std-subjects">Add Maths, Chemistry and Physics</button>'}</div>
        ${s ? `${scheme()}<div class="field-row-3">${F.text('Name in the table', `${q}.name`, s.name, { max: 24 })}${F.text('Name on the report', `${q}.label`, s.label, { max: 24 })}${F.select('Card colour', `${q}.theme`, s.theme, [['teal', 'Teal'], ['purple', 'Purple'], ['indigo', 'Indigo'], ['green', 'Green']])}</div>
        <div class="field-row-3">${F.number('Correct', `${q}.correct`, s.correct, { min: 0 })}${F.number('Incorrect', `${q}.incorrect`, s.incorrect, { min: 0 })}${F.number('Unattempted', `${q}.unattempted`, s.unattempted, { min: 0 })}</div>
        <div class="field-row-3">${F.number('Marks scored', `${q}.score`, s.score)}${F.number('Out of', `${q}.maxScore`, s.maxScore, { min: 1 })}${F.number('Class average', `${q}.classAvg`, s.classAvg)}</div>
        <div class="field-row-3">${F.number('Marks from correct', `${q}.correctMarks`, s.correctMarks)}${F.number('Marks lost', `${q}.incorrectMarks`, s.incorrectMarks)}${F.number('Answered correctly (%)', `${q}.accuracy`, s.accuracy, { min: 0, max: 100 })}</div>
        <div class="field-row-3">${F.number('Subject rank', `${q}.rank`, s.rank, { min: 0 })}${F.number('Out of', `${q}.total`, s.total, { min: 0 })}${F.text('Percentile', `${q}.percentile`, s.percentile, { max: 8 })}</div>
        ${F.file('Subject solution (optional)', `${q}.solutionUrl`, s.solutionUrl || '', { accept: 'pdf', hint: 'Uses the test’s solution file when empty.' })}
        <h3 class="sub-title">Where can you improve?</h3><div class="field-row-3">${s.improvements.map((g, i) => `<div>${F.number(`${g.level} questions missed`, `${q}.improvements.${i}.count`, g.count, { min: 0 })}${F.number('Marks to gain', `${q}.improvements.${i}.gain`, g.gain)}</div>`).join('')}</div>
        ${s.improvements.length ? '' : '<button type="button" class="btn btn-ghost btn-sm" data-do="std-gains">Add Easy, Medium and Hard</button>'}
        ${[['lowTopics', 'Low scoring topics'], ['remainingTopics', 'Remaining topics in the test']].map(([kind, label]) => `<h3 class="sub-title">${label}</h3><div class="rows">${s[kind].map((x, i) => topic(kind, x, i)).join('') || '<p class="page-note">None yet.</p>'}</div><button type="button" class="btn btn-ghost btn-sm" data-do="add-topic" data-kind="${kind}">Add topic</button>`).join('')}
        <hr/>${tools('subject', local.subject)}` : '<p class="page-note">No subject reports. The result shows only the total.</p>'}`;
    },
    board: (t, p) => `<div class="rows">${t.leaderboard.map((r, i) => `<div class="line-card"><div class="rank-grid three">${F.number('Rank', `${p}.leaderboard.${i}.rank`, r.rank, { min: 0 })}${F.text('Name', `${p}.leaderboard.${i}.name`, r.name, { max: 60 })}${F.number('Marks', `${p}.leaderboard.${i}.score`, r.score)}</div>${tools('leader', i, `<label class="check-option"><input type="radio" name="leader-you" data-do="you" data-n="${i}" ${r.isYou ? 'checked' : ''}/>This is the student</label>`)}</div>`).join('') || '<p class="page-note">No rows yet. The leaderboard stays hidden.</p>'}</div>
      <div class="toolbar flush"><button type="button" class="btn btn-ghost" data-do="add-leader">Add student</button>${t.leaderboard.some(r => r.isYou) ? '' : '<button type="button" class="btn btn-ghost" data-do="add-you">Add “You” row</button>'}<button type="button" class="btn btn-ghost" data-do="sort-leader">Sort by rank</button></div>`,
  };

  /** Small copy of what the student will see, redrawn on every change. */
  function preview(t) {
    const strip = t.status === 'upcoming' ? '' : `<em class="${t.status === 'attempted' && !t.resultsOut ? 'wait' : ''}">${esc(t.status === 'attempted' && !t.resultsOut ? C.labelText['tests.waiting'] : t.stripText || C.labelText['tests.strip'])}</em>`;
    const card = `<div class="pv-card">${strip}<b>${esc(t.title)}</b><small>${esc(t.dateLabel)} | ${esc(t.durationMin)} Min | ${esc(t.mode)}</small></div>`;
    if (t.status !== 'attempted' || !t.resultsOut) return `${card}<p class="page-note">${t.status === 'missed' ? 'Opens “Looks like you missed this test”.' : t.status === 'upcoming' ? 'Listed under Upcoming.' : 'Marks stay hidden until results are out.'}</p>`;
    const ranks = t.rankStatus === 'calculating' ? `<div class="pv-wait">${esc(t.rankMessage || C.labelText['rank.calculating'])}</div>` : t.rankStatus === 'hidden' ? '' : `<div class="pv-ranks">${t.ranks.map(r => `<div><small>${esc(r.label)}</small>${r.pending ? `<span>${esc(C.labelText['rank.calculating'])}</span>` : `<b>${esc(r.rank)}<i>/${esc(r.total)}</i></b><span>${esc(r.percentile)} Percentile</span>`}</div>`).join('')}</div>`;
    return `${card}<div class="pv-hero"><div class="pv-ring"><img src="/assets/art/ring.webp" alt=""/><b>${esc(t.score)}</b><i></i><b>${esc(t.maxScore)}</b></div><p>Class average : ${esc(t.classAvg)}</p>${ranks}</div>
      <div class="pv-marks"><div class="ok"><small>Correct</small><b>${t.summary.correct}</b><small>+${t.summary.correctMarks}</small></div><div class="bad"><small>Incorrect</small><b>${t.summary.incorrect}</b><small>${t.summary.incorrectMarks}</small></div><div><small>Unattempted</small><b>${t.summary.unattempted}</b></div></div>
      ${t.subjects.map(s => `<div class="pv-sub"><b>${esc(s.name)}</b><span>${esc(s.score)} / ${esc(s.maxScore)}</span><span>${t.rankStatus === 'published' && s.rank ? `Rank ${esc(s.rank)}` : t.rankStatus === 'calculating' ? 'Rank pending' : ''}</span></div>`).join('')}`;
  }
  const editor = (t, i) => `<div class="toolbar"><button type="button" class="btn btn-ghost" data-do="back">← All tests</button><b class="crumb">${esc(t.title)} · ${esc(t.dateLabel)}</b><span class="spacer"></span><button type="button" class="btn btn-ghost" data-do="see">View in app</button></div>
    <div class="split"><section class="card"><div class="card-head"><div class="seg-tabs" role="tablist">${PANES.map(([id, label]) => `<button type="button" role="tab" class="${local.pane === id ? 'on' : ''}" aria-selected="${local.pane === id}" data-do="pane" data-id="${id}">${label}</button>`).join('')}</div></div><div class="card-body form-stack">${PANE[local.pane](t, `tests.${i}`)}</div></section>
    <aside class="card preview" aria-label="Preview"><div class="card-head"><h2>Student view</h2></div><div class="card-body" id="preview">${preview(t)}</div></aside></div>`;

  /* ------------------------------------------------------------- screen */
  window.AdminTests = function (content, kit) {
    const { toast, data, openSheet, saveWorkspace, unsaved } = kit;
    if (!local.dirty || !local.tests) {
      const ws = C.read(data.settings.workspace);
      local.tests = F.clone(ws.testsCatalog);
      local.tests.forEach(t => { if (t.sourceId && ws.allenEvidence?.[t.sourceId]?.length) t.rankEvidence = F.clone(ws.allenEvidence[t.sourceId]); });
      local.pristine = F.clone(local.tests);
      local.page = F.clone({ homeTestTab: ws.homeTestTab, testSections: ws.testSections, mockExams: ws.mockExams, pyqPapers: ws.pyqPapers, pyqFiles: ws.pyqFiles, improvementCard: ws.improvementCard });
    }
    let root;
    const at = () => local.tests.findIndex(t => t.id === local.open);
    const dirty = () => { local.dirty = true; unsaved(true); F.markDirty(root); };
    function draw() {
      const i = at();
      content.innerHTML = `<div class="mod">${i < 0 ? list() : editor(local.tests[i], i)}${F.saveBar(local.dirty, 'Save tests')}</div>`;
      root = content.firstElementChild;
      kit.uploads(root);
      F.bind(root, () => local, (path, el, was) => {
        dirty();
        const m = /^tests\.(\d+)\.(.+)$/.exec(path);
        if (!m) return;
        const t = local.tests[m[1]], key = m[2];
        R?.markEdited(t);
        if (t.sourceId && /(^score$|^summary\.|^subjects\.\d+\.score$)/.test(key) && (!t.rankingMode || t.rankingMode === 'official')) t.rankingMode = 'cohort';
        if (/^ranks\.\d+\.(rank|total|percentile)$/.test(key)) t.rankingMode = 'manual';
        const changedSubject = /^subjects\.(\d+)\.(score|correct|incorrect|correctMarks|incorrectMarks)$/.exec(key);
        if (t.sourceId && changedSubject) {
          const subject = t.subjects[changedSubject[1]];
          subject.rank = 0; subject.percentile = ''; subject.ranks = [];
        }
        if (key === 'rankingMode') { R?.apply(t); return draw(); }
        if (i < 0) {
          // Quick edit: cards holding the same main rank move together with it.
          const r = /^ranks\.0\.(rank|total)$/.exec(key);
          if (r) t.ranks.forEach((x, n) => { if (!n || x.linked) { x[r[1]] = t.ranks[0][r[1]]; x.percentile = C.percentile(x.rank, x.total); } });
        }
        follow(t, key, was);
        if (['status', 'rankStatus'].includes(key)) { if (key === 'status' && t.status === 'attempted') fill(t); return draw(); }
        F.sync(root, local);
        const pane = root.querySelector('#preview');
        if (pane) pane.innerHTML = preview(t);
        const info = root.querySelector('.result-ranking-status');
        if (info && /^score$|^summary\.|^subjects\./.test(key)) {
          const box = document.createElement('div'); box.innerHTML = rankingPanel(t, `tests.${m[1]}`);
          info.innerHTML = box.querySelector('.result-ranking-status').innerHTML;
        }
      });
      if (i < 0) local.tests.forEach(t => { const [a] = t.ranks; t.ranks.forEach(x => Object.defineProperty(x, 'linked', { value: x.rank === a.rank && x.total === a.total, configurable: true, writable: true })); if (!a) t.ranks.push({ label: RANK_CARDS[0], rank: 0, total: 0, percentile: '' }); });
    }
    /** A test that becomes "Done" gets the cards and subjects a result needs. */
    function fill(t) {
      if (!t.subjects.length) t.subjects = standard();
      if (t.ranks.length < 2) t.ranks = RANK_CARDS.map((label, n) => ({ label, rank: 0, total: 0, percentile: '', ...(n ? {} : t.ranks[0] || {}) }));
      t.resultsOut = true;
    }
    const ready = () => {
      // An untouched placeholder card is dropped, so tests without ranks stay without ranks.
      const tests = F.clone(local.tests);
      tests.forEach(t => { if (t.ranks.length === 1 && !t.ranks[0].rank && !t.ranks[0].total && !t.ranks[0].pending) t.ranks = []; });
      return { testsCatalog: tests, ...local.page };
    };
    function stampEdited(tests) {
      const strip = t => {
        const copy = F.clone(t);
        delete copy.localEdited;
        delete copy.editedAt;
        delete copy.allenReset;
        delete copy.editRevision;
        if (copy.ranks?.length === 1 && !copy.ranks[0].rank && !copy.ranks[0].total && !copy.ranks[0].pending) copy.ranks = [];
        return JSON.stringify(copy);
      };
      const before = new Map((local.pristine || []).map(t => [t.id, strip(t)]));
      const now = new Date().toISOString();
      tests.forEach(t => {
        if (t.allenReset) { t.localEdited = false; delete t.editedAt; delete t.allenReset; return; }
        if (!before.has(t.id) || before.get(t.id) !== strip(t)) {
          if (R) R.markEdited(t, now);
          else { t.localEdited = true; t.editedAt = now; }
        }
      });
    }
    async function save(message = 'Tests saved') {
      try {
        const out = ready();
        const bad = out.testsCatalog.find(t => !Number.isFinite(Number(t.score)) || Number(t.score) > Number(t.maxScore));
        if (bad) throw new Error(`${bad.title}: marks must not exceed the maximum.`);
        stampEdited(out.testsCatalog);
        out.testsCatalog.forEach(t => { if (t.rankingMode === 'cohort') R?.apply(t); });
        local.dirty = false;
        await saveWorkspace(out, message);
        local.pristine = F.clone(out.testsCatalog);
        return true;
      }
      catch (error) { local.dirty = true; unsaved(true); toast(error.message, 'error'); return false; }
    }
    function addForm() {
      openSheet({
        title: 'Add test', subtitle: 'You can edit every detail afterwards.', submitLabel: 'Add test',
        body: `<div class="field"><label for="n-status">Status</label><select class="select" id="n-status" name="status">${STATUS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
          <div class="field-row"><div class="field"><label for="n-title">Test name</label><input class="input" id="n-title" name="title" value="MINOR TEST" maxlength="80" required/></div><div class="field"><label for="n-date">Date</label><input class="input" id="n-date" name="date" type="date" value="${today()}" required/></div></div>
          <div class="field-row"><div class="field"><label for="n-dur">Duration (minutes)</label><input class="input" id="n-dur" name="durationMin" type="number" min="5" max="600" value="180"/></div><div class="field"><label for="n-mode">Mode</label><select class="select" id="n-mode" name="mode"><option>Offline</option><option>Online</option></select></div></div>
          <div class="field-row"><div class="field"><label for="n-score">Marks</label><input class="input" id="n-score" name="score" type="number" step="any" value="0"/></div><div class="field"><label for="n-max">Out of</label><input class="input" id="n-max" name="maxScore" type="number" min="1" value="300"/></div></div>
          <div class="field-row"><div class="field"><label for="n-rank">Rank</label><input class="input" id="n-rank" name="rank" type="number" min="0" value="0"/></div><div class="field"><label for="n-total">Rank out of</label><input class="input" id="n-total" name="total" type="number" min="0" value="0"/></div></div>
          <div class="field"><label for="n-show">Rank display</label><select class="select" id="n-show" name="rankStatus">${RANK.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><div class="hint">Marks and ranks apply to a done test.</div></div>`,
        onSubmit: async form => {
          const f = Object.fromEntries(form), t = blankTest(f.status, f.date);
          if (!C.dates.iso(f.date)) throw new Error('Choose a date.');
          Object.assign(t, { title: f.title.trim() || 'MINOR TEST', durationMin: Number(f.durationMin) || 180, mode: f.mode, maxScore: Number(f.maxScore) || 300 });
          if (f.status === 'attempted') { t.score = Number(f.score) || 0; t.rankStatus = f.rankStatus; t.ranks.forEach(r => { r.rank = Number(f.rank) || 0; r.total = Number(f.total) || 0; r.percentile = C.percentile(r.rank, r.total); }); t.leaderboard = [{ rank: t.ranks[0].rank, name: 'You', score: t.score, isYou: true }]; }
          local.tests.unshift(t); local.open = t.id; local.pane = 'basics'; local.filter = 'all';
          if (!await save('Test added')) throw new Error('The test was not saved.');
        },
      });
    }
    function severalForm() {
      openSheet({
        title: 'Add several tests', subtitle: 'One done test on each line', submitLabel: 'Add tests',
        body: `<div class="field"><label for="n-lines">Date, marks, rank</label><textarea class="textarea mono" id="n-lines" name="lines" rows="8" placeholder="27 Sep 2026, 45/300, 160/219&#10;13 Sep 2026, 62/300, 148/219&#10;30 Aug 2026, 58/300, pending" required></textarea><div class="hint">Write “pending” for the rank to show “Rank is being calculated”. Write “missed” instead of marks for a missed test.</div></div>`,
        onSubmit: async form => {
          const rows = String(form.get('lines')).split('\n').map(l => l.trim()).filter(Boolean);
          const made = rows.map((line, n) => {
            const cut = line.search(/,\s*(?=missed\b|-?\d+(?:\.\d+)?\s*\/)/i), date = C.dates.iso(cut < 0 ? line : line.slice(0, cut)), rest = cut < 0 ? '' : line.slice(cut + 1);
            const missed = /^\s*missed/i.test(rest), marks = /(-?\d+(?:\.\d+)?)\s*\/\s*(\d+)/.exec(rest), rank = /,\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(rest);
            if (!date || (!missed && !marks)) throw new Error(`Line ${n + 1} needs a date and marks, for example: 27 Sep 2026, 45/300, 160/219`);
            const t = blankTest(missed ? 'missed' : 'attempted', date);
            if (missed) return t;
            t.score = Number(marks[1]); t.maxScore = Number(marks[2]); t.rankStatus = /pending|calculat/i.test(rest) ? 'calculating' : rank ? 'published' : 'hidden';
            t.ranks.forEach(r => { r.rank = Number(rank?.[1] || 0); r.total = Number(rank?.[2] || 0); r.percentile = C.percentile(r.rank, r.total); });
            t.leaderboard = [{ rank: t.ranks[0].rank, name: 'You', score: t.score, isYou: true }];
            return t;
          });
          if (!made.length) throw new Error('Add at least one line.');
          local.tests.push(...made); byDate();
          if (!await save(`${made.length} test${made.length === 1 ? '' : 's'} added`)) throw new Error('The tests were not saved.');
        },
      });
    }
    function importForm() {
      openSheet({
        title: 'Import tests', subtitle: 'Paste JSON made with Export tests', submitLabel: 'Import',
        body: '<div class="field"><label for="n-json">Tests JSON</label><textarea class="textarea mono" id="n-json" name="json" rows="8" required></textarea></div><label class="check-option"><input type="checkbox" name="replace" value="1"/>Replace the tests I have now</label>',
        onSubmit: async form => {
          let rows; try { rows = JSON.parse(form.get('json')); } catch { throw new Error('That is not valid JSON.'); }
          rows = Array.isArray(rows) ? rows : rows?.testsCatalog;
          if (!Array.isArray(rows) || !rows.length) throw new Error('The JSON needs a list of tests.');
          local.tests = C.read({ testsCatalog: form.get('replace') ? rows : [...local.tests, ...rows] }).testsCatalog;
          if (!await save('Tests imported')) throw new Error('The tests were not saved.');
        },
      });
    }
    const byDate = () => local.tests.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    draw();

    content.onchange = event => {
      const what = event.target.dataset.do, t = local.tests[at()];
      if (what === 'auto') local.auto = event.target.checked;
      if (what === 'plus' || what === 'minus') local[what] = Math.max(0, Number(event.target.value) || 0);
      if (what === 'rank-status') { t.rankStatus = event.target.value; dirty(); draw(); }
      if (what === 'you') { t.leaderboard.forEach((r, n) => { if (n === Number(event.target.dataset.n)) r.isYou = true; else delete r.isYou; }); dirty(); }
    };
    content.onclick = async event => {
      const btn = event.target.closest('button[data-do]');
      if (!btn) return;
      const d = btn.dataset, n = Number(d.n), card = btn.closest('[data-i]'), i = card ? Number(card.dataset.i) : at(), t = local.tests[i], s = t?.subjects[local.subject];
      const edit = fn => { fn(); dirty(); draw(); };
      const [verb, kind] = d.do.split('-'), rows = { rank: t?.ranks, subject: t?.subjects, leader: t?.leaderboard, topic: s?.[d.kind] }[kind];
      switch (d.do) {
        case 'save': return save();
        case 'cohort-recalculate': return edit(() => { R?.markEdited(t); t.rankingMode = 'cohort'; R?.apply(t); });
        case 'cohort-import': return openSheet({
          title: 'Import the complete cohort', subtitle: 'Scores for this exact test, not a top-N leaderboard.', submitLabel: 'Validate & use distribution',
          body: `<p class="page-note">Paste JSON with total, complete, includesSelf, originalScore and buckets (score/count). If incomplete or inconsistent, the app will not claim an accurate rank.</p><div class="field"><label for="cohort-json">Score distribution JSON</label><textarea class="textarea mono" id="cohort-json" name="distribution" rows="9" required></textarea></div>`,
          onSubmit: async form => {
            let raw; try { raw = JSON.parse(form.get('distribution')); } catch { throw new Error('Enter valid JSON.'); }
            if (raw.testId && raw.testId !== (t.sourceId || t.id)) throw new Error('This cohort is for a different test. Import the scores for this test only.');
            const e = R.cleanEvidence({ ...raw, source: 'imported', testId: t.sourceId || t.id, fetchedAt: new Date().toISOString() });
            const result = R.calculate(t.score, e);
            if (!result.available) throw new Error(result.reason);
            t.rankEvidence = [e]; t.rankingMode = 'cohort'; R.markEdited(t); R.apply(t); dirty(); draw();
          },
        });
        case 'discard': local.dirty = false; local.tests = null; unsaved(false); return window.AdminTests(content, kit);
        case 'filter': local.filter = d.id; return draw();
        case 'pane': local.pane = d.id; return draw();
        case 'open': local.open = t.id; local.subject = 0; local.pane = t.status === 'attempted' ? 'marks' : 'basics'; draw(); return window.scrollTo(0, 0);
        case 'back': local.open = ''; return draw();
        case 'see': if (local.dirty && !await save()) return; return location.assign(`/#/${t.status === 'missed' ? 'test-missed' : 'test-result'}/${t.id}`);
        case 'add': return addForm();
        case 'several': return severalForm();
        case 'import': return importForm();
        case 'export': return F.download('allen-tests.json', ready().testsCatalog).then(m => toast(m), e => toast(e.message, 'error'));
        case 'pyq-add': return edit(() => local.page.pyqFiles.push({ id: F.uid('pyq'), paper: local.page.pyqPapers[0] || '', title: '', kind: 'paper', url: '' }));
        case 'pyq-del': return edit(() => local.page.pyqFiles.splice(n, 1));
        case 'sort': return edit(byDate);
        case 'dup': return edit(() => local.tests.splice(i + 1, 0, { ...F.clone(t), id: F.uid('test') }));
        case 'del': if (!confirm(`Delete ${t.title}, ${t.dateLabel}?`)) return; return edit(() => local.tests.splice(i, 1));
        case 'allen-reset': {
          if (!t.allenSnapshot) return toast('No original ALLEN snapshot saved for this test.', 'error');
          if (!confirm('Reset this test back to ALLEN data? Your local edits will be replaced.')) return;
          return edit(() => {
            const snap = F.clone(t.allenSnapshot);
            Object.assign(t, snap, { id: t.id, sourceId: t.sourceId || snap.sourceId || '', localEdited: false, allenSnapshot: snap, allenReset: true, syncResetAt: new Date().toISOString(), rankingMode: 'official' });
            delete t.editedAt;
          });
        }
        case 'up': return edit(() => F.move(local.tests, i, -1));
        case 'down': return edit(() => F.move(local.tests, i, 1));
        case 'sum': return edit(() => { totals(t); you(t); });
        case 'subject': local.subject = n; return draw();
        case 'add-rank': return edit(() => t.ranks.push({ label: 'New Rank', rank: 0, total: 0, percentile: '' }));
        case 'std-ranks': return edit(() => { t.ranks = RANK_CARDS.map(label => ({ label, rank: 0, total: 0, percentile: '' })); });
        case 'add-subject': return edit(() => { t.subjects.push(blankSubject('Subject', 'green')); local.subject = t.subjects.length - 1; });
        case 'std-subjects': return edit(() => { t.subjects = standard(); });
        case 'std-gains': return edit(() => { s.improvements = LEVELS.map(level => ({ gain: 0, count: 0, level })); });
        case 'add-topic': return edit(() => s[d.kind].push(blankTopic()));
        case 'swap-topic': return edit(() => s[d.kind === 'lowTopics' ? 'remainingTopics' : 'lowTopics'].push(s[d.kind].splice(n, 1)[0]));
        case 'add-leader': return edit(() => t.leaderboard.push({ rank: t.leaderboard.length + 1, name: 'Student name', score: 0 }));
        case 'add-you': return edit(() => t.leaderboard.push({ rank: t.ranks[0]?.rank || 0, name: 'You', score: t.score, isYou: true }));
        case 'sort-leader': return edit(() => t.leaderboard.sort((a, b) => a.rank - b.rank));
        default:
          if (!rows) return;
          if (verb === 'del') { if (kind === 'subject' && !confirm(`Remove ${s.label} from this test?`)) return; return edit(() => rows.splice(n, 1)); }
          if (kind === 'subject') local.subject = Math.max(0, Math.min(rows.length - 1, n + (verb === 'up' ? -1 : 1)));
          return edit(() => F.move(rows, n, verb === 'up' ? -1 : 1));
      }
    };
  };
})();
