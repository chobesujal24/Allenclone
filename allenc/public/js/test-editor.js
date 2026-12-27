/* Form editor for one test in Admin → Tests / Student app → Tests & Mentor.
   Every number a student sees on the Tests and Test Result screens has a field here.
   The same functions turn the form into data and data into the form, so nothing is lost on save. */
(function () {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const N = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  let auto = 0;
  const uid = name => `${name}_${++auto}`;
  const num = (name, label, v, attrs = '') => `<label class="editor-field"><span>${label}</span><input class="input" id="${uid(name)}" name="${name}" inputmode="decimal" value="${esc(v)}" ${attrs}/></label>`;
  const text = (name, label, v, max = 120, fixedId = '') => `<label class="editor-field"><span>${label}</span><input class="input" id="${esc(fixedId || uid(name))}" name="${name}" value="${esc(v)}" maxlength="${max}"/></label>`;
  const area = (name, label, v, max = 600) => `<label class="editor-field wide"><span>${label}</span><textarea class="textarea" name="${name}" maxlength="${max}" rows="2">${esc(v)}</textarea></label>`;
  const opts = (name, label, v, list) => `<label class="editor-field"><span>${label}</span><select class="select" name="${name}">${list.map(([val, lab]) => `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select></label>`;
  const rowBtns = (rmLabel = 'Remove') => `<div class="editor-item-actions"><button type="button" class="btn btn-ghost btn-sm" data-tmove="up" title="Move up">↑</button><button type="button" class="btn btn-ghost btn-sm" data-tmove="down" title="Move down">↓</button><button type="button" class="btn btn-danger btn-sm" data-remove>${rmLabel}</button></div>`;
  const THEMES = [['teal', 'Teal'], ['purple', 'Purple'], ['indigo', 'Indigo'], ['green', 'Green'], ['rose', 'Rose'], ['amber', 'Amber']];
  const LEVELS = [['Easy', 'Easy'], ['Medium', 'Medium'], ['Hard', 'Hard']];

  const rankRows = (p, r, attr = 'data-rank') => `<div class="mini-row" ${attr}>
    ${text(p + '_label', 'Rank label', r.label || '', 40)}${num(p + '_rank', 'Rank', r.rank ?? '')}${num(p + '_total', 'Out of', r.total ?? '')}${num(p + '_percentile', 'Percentile', r.percentile ?? '')}
    ${rowBtns()}</div>`;
  const topicRow = (p, t) => `<fieldset class="mini-group" data-topic>
    <legend>Topic</legend>
    <div class="field-row">${text(p + '_name', 'Topic name', t.name || '', 80)}${num(p + '_scored', 'Marks scored', t.scored ?? 0)}${num(p + '_max', 'Marks out of', t.max ?? 0)}
      ${num(p + '_correct', 'Correct Qs', t.correct ?? 0)}${num(p + '_incorrect', 'Incorrect Qs', t.incorrect ?? 0)}${num(p + '_unattempted', 'Unattempted Qs', t.unattempted ?? '')}</div>
    ${area(p + '_subtopics', 'Sub-topics (one per line)', (t.subtopics || []).join('\n'), 400)}
    ${rowBtns('Remove topic')}</fieldset>`;
  const gainRow = (p, g) => `<div class="mini-row" data-gain>${num(p + '_gain', 'Gain (marks)', g.gain ?? 0)}${num(p + '_count', 'Questions', g.count ?? 0)}${opts(p + '_level', 'Difficulty', g.level || 'Easy', LEVELS)}
    ${rowBtns()}</div>`;
  const subjectBlock = (s, i) => `<fieldset class="mini-group subject" data-subject data-sid="${esc(s.id || '')}">
    <legend>Subject report ${i + 1}${s.label ? ` · ${esc(s.label)}` : ''}</legend>
    <div class="field-row-3">${text('s_name', 'Name shown (e.g. MATHS)', s.name || '', 24)}${text('s_label', 'Label (e.g. Maths)', s.label || '', 24)}${opts('s_theme', 'Card colour', s.theme || 'indigo', THEMES)}</div>
    <div class="field-row-3">${num('s_score', 'Score', s.score ?? 0)}${num('s_max', 'Out of', s.maxScore ?? 100)}${num('s_avg', 'Class average', s.classAvg ?? 0)}</div>
    <div class="field-row-3">${num('s_rank', 'Rank', s.rank ?? 1)}${num('s_total', 'Out of', s.total ?? 100)}${num('s_percentile', 'Percentile', s.percentile ?? '')}</div>
    <div class="field-row-3">${num('s_correct', 'Correct Qs', s.correct ?? 0)}${num('s_correct_marks', 'Marks gained', s.correctMarks ?? 0)}${num('s_unattempted', 'Unattempted Qs', s.unattempted ?? 0)}</div>
    <div class="field-row-3">${num('s_incorrect', 'Incorrect Qs', s.incorrect ?? 0)}${num('s_incorrect_marks', 'Marks lost (negative)', s.incorrectMarks ?? 0)}${num('s_accuracy', 'Correct % (blank = auto)', s.accuracy ?? '')}</div>
    <details style="margin-top:4px"><summary style="font-size:12px;cursor:pointer;color:var(--muted)">Custom subject rank cards (${Array.isArray(s.ranks) ? s.ranks.length : 0} · leave empty to use Rank / Out of / Percentile above)</summary>
      <div data-list="srank" style="margin-top:8px">${(Array.isArray(s.ranks) ? s.ranks : []).map(r => rankRows('sr', r, 'data-srank')).join('')}</div>
      <button type="button" class="btn btn-ghost btn-sm" data-add="srank" style="margin-top:6px">+ Add subject rank card</button></details>
    <h4>Where can you improve</h4><div data-list="gains">${(s.improvements || []).map(g => gainRow('g', g)).join('')}</div><button type="button" class="btn btn-ghost btn-sm" data-add="gain">+ Add improvement row</button>
    <h4>Low scoring topics</h4><div data-list="low">${(s.lowTopics || []).map(t => topicRow('lt', t)).join('')}</div><button type="button" class="btn btn-ghost btn-sm" data-add="low">+ Add low scoring topic</button>
    <h4>Remaining topics</h4><div data-list="remaining">${(s.remainingTopics || []).map(t => topicRow('rt', t)).join('')}</div><button type="button" class="btn btn-ghost btn-sm" data-add="remaining">+ Add remaining topic</button>
    ${rowBtns('Remove subject')}</fieldset>`;
  const leaderRow = r => `<div class="mini-row" data-leader>
    ${num('l_rank', 'Rank', r.rank ?? '')}${text('l_name', 'Name', r.name ?? '', 60)}${num('l_score', 'Score', r.score ?? '')}
    <label class="check-option"><input type="checkbox" name="l_you" ${r.isYou ? 'checked' : ''}/> This is the student</label>
    ${rowBtns()}</div>`;

  window.TestEditor = {
    html(t) {
      const solId = `f_sol_${String(t.id || 'new').replace(/[^a-zA-Z0-9_-]/g, '')}`;
      return `<div class="test-editor">
        <div class="ed-grid three">
          ${text('t_title', 'Test title', t.title, 80)}${text('t_date', 'Short date (27 Dec)', t.dateLabel, 24)}${text('t_full', 'Full date (30th Nov,2026)', t.fullDate, 40)}
          ${opts('t_status', 'Status', t.status, [['attempted', 'Past / Attempted'], ['missed', 'Missed'], ['upcoming', 'Upcoming']])}
          ${opts('t_mode', 'Mode', t.mode, [['Offline', 'Offline'], ['Online', 'Online']])}
          ${text('t_paper', 'Paper name (Main Test)', t.paperType, 32)}
          ${num('t_dur', 'Duration (min)', t.durationMin, 'min="10" max="600"')}
          ${opts('t_out', 'Results are out', t.resultsOut === false ? '0' : '1', [['1', 'Yes'], ['0', 'No']])}
          ${num('t_score', 'Student score', t.score)}
        </div>
        <div class="ed-grid three">
          ${num('t_max', 'Maximum score', t.maxScore ?? 300)}${num('t_avg', 'Class average', t.classAvg)}${num('t_acc', 'Answered correctly %', t.accuracy)}
          ${num('m_correct', 'Correct Qs', t.summary?.correct)}${num('m_correct_marks', 'Marks gained', t.summary?.correctMarks)}${num('m_incorrect', 'Incorrect Qs', t.summary?.incorrect)}
          ${num('m_incorrect_marks', 'Marks lost (negative)', t.summary?.incorrectMarks)}${num('m_unattempted', 'Unattempted Qs', t.summary?.unattempted)}<span></span>
        </div>
        ${area('t_syl', 'Syllabus (separate subjects with •)', t.syllabus, 600)}
        <div class="upload-row" style="align-items:end;gap:10px">
          <div style="flex:1;min-width:200px">${text('t_sol', 'Answer key / solutions file (PDF link)', t.solutionUrl, 500, solId)}</div>
          ${window.ALLEN_NATIVE
            ? `<button type="button" class="btn btn-ghost file-btn" data-native-pick="pdf" data-target="${esc(solId)}"><svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20V8M7.5 12.5 12 8l4.5 4.5M5 4h14"/></svg>Pick PDF</button>`
            : `<label class="btn btn-ghost file-btn"><svg class="icon icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20V8M7.5 12.5 12 8l4.5 4.5M5 4h14"/></svg>Upload PDF<input type="file" accept="application/pdf" data-target="t_sol" data-source="test"/></label>`}
        </div>
        <h3>Ranks (swipeable cards under the score)</h3><div data-list="rank">${(t.ranks || []).map(r => rankRows('r', r)).join('')}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-add="rank">+ Add rank card</button>
        <h3>Leaderboard</h3><div data-list="leader">${(t.leaderboard || []).map(leaderRow).join('')}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-add="leader">+ Add student</button>
        <h3>Subject reports (Overview table, Subjects and Chapters tabs)</h3><div data-list="subject">${(t.subjects || []).map(subjectBlock).join('')}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-add="subject">+ Add subject report</button>
      </div>`;
    },
    /** Collect the form. Unknown fields already stored on the test are kept. */
    read(scope, previous = {}) {
      const q = n => scope.querySelector(`[name="${n}"]`);
      const v = n => (q(n) ? q(n).value.trim() : '');
      const list = kind => [...scope.querySelectorAll(`[data-list="${kind}"]`)].flatMap(l => [...l.children]);
      const rank = (el, p) => ({ label: el.querySelector(`[name="${p}_label"]`).value.trim(), rank: N(el.querySelector(`[name="${p}_rank"]`).value), total: N(el.querySelector(`[name="${p}_total"]`).value), percentile: el.querySelector(`[name="${p}_percentile"]`).value.trim() });
      const topic = (el, p) => {
        const g = n => N(el.querySelector(`[name="${p}_${n}"]`).value);
        const correct = g('correct'), incorrect = g('incorrect'), max = g('max');
        return {
          name: el.querySelector(`[name="${p}_name"]`).value.trim(),
          scored: g('scored'), max, correct, incorrect,
          unattempted: el.querySelector(`[name="${p}_unattempted"]`).value === '' ? Math.max(0, Math.round(max / 4) - correct - incorrect) : g('unattempted'),
          subtopics: el.querySelector(`[name="${p}_subtopics"]`).value.split('\n').map(s => s.trim()).filter(Boolean),
        };
      };
      const sum = { correct: N(v('m_correct')), correctMarks: N(v('m_correct_marks')), incorrect: N(v('m_incorrect')), incorrectMarks: N(v('m_incorrect_marks')), unattempted: N(v('m_unattempted')) };
      return {
        ...previous,
        title: v('t_title') || 'Test', dateLabel: v('t_date'), fullDate: v('t_full') || v('t_date'), status: v('t_status'), mode: v('t_mode') || 'Offline',
        paperType: v('t_paper') || 'Main Test', durationMin: N(v('t_dur'), 180), resultsOut: v('t_out') !== '0',
        score: N(v('t_score')), maxScore: Math.max(1, N(v('t_max'), 300)), classAvg: N(v('t_avg')),
        accuracy: v('t_acc') === '' ? Math.round(sum.correct / Math.max(1, sum.correct + sum.incorrect + sum.unattempted) * 100) : Math.max(0, Math.min(100, N(v('t_acc')))),
        summary: sum, syllabus: v('t_syl'), solutionUrl: v('t_sol'),
        ranks: list('rank').map(el => rank(el, 'r')),
        leaderboard: list('leader').map(el => ({ rank: N(el.querySelector('[name="l_rank"]').value), name: el.querySelector('[name="l_name"]').value.trim() || 'Student', score: N(el.querySelector('[name="l_score"]').value), isYou: el.querySelector('[name="l_you"]').checked }))
          .map((row, _i, all) => { const pos = all.filter(r => !r.isYou).findIndex(r => r === row) + 1; return pos >= 1 && pos <= 3 ? { ...row, medal: ['gold', 'silver', 'bronze'][pos - 1] } : (({ medal, ...rest }) => rest)(row); }),
        subjects: list('subject').map(el => {
          const prevSub = (previous.subjects || []).find(x => x.id === el.dataset.sid) || {};
          const sranks = [...el.querySelector('[data-list="srank"]').children].map(sr => rank(sr, 'sr')).filter(r => r.label);
          const out = {
            ...prevSub,
            id: el.dataset.sid || 'sub_' + Math.random().toString(36).slice(2, 8),
            name: el.querySelector('[name="s_name"]').value.trim().toUpperCase(),
            label: el.querySelector('[name="s_label"]').value.trim(),
            theme: el.querySelector('[name="s_theme"]').value,
            score: N(el.querySelector('[name="s_score"]').value),
            maxScore: Math.max(1, N(el.querySelector('[name="s_max"]').value, 100)),
            classAvg: N(el.querySelector('[name="s_avg"]').value),
            rank: N(el.querySelector('[name="s_rank"]').value),
            total: N(el.querySelector('[name="s_total"]').value),
            percentile: el.querySelector('[name="s_percentile"]').value.trim(),
            correct: N(el.querySelector('[name="s_correct"]').value),
            correctMarks: N(el.querySelector('[name="s_correct_marks"]').value),
            incorrect: N(el.querySelector('[name="s_incorrect"]').value),
            incorrectMarks: N(el.querySelector('[name="s_incorrect_marks"]').value),
            unattempted: N(el.querySelector('[name="s_unattempted"]').value),
            accuracy: el.querySelector('[name="s_accuracy"]').value === '' ? undefined : Math.max(0, Math.min(100, N(el.querySelector('[name="s_accuracy"]').value))),
            improvements: [...el.querySelector('[data-list="gains"]').children].map(g => ({ gain: N(g.querySelector('[name="g_gain"]').value), count: N(g.querySelector('[name="g_count"]').value), level: g.querySelector('[name="g_level"]').value })),
            lowTopics: [...el.querySelector('[data-list="low"]').children].map(t => topic(t, 'lt')),
            remainingTopics: [...el.querySelector('[data-list="remaining"]').children].map(t => topic(t, 'rt')),
          };
          if (sranks.length) out.ranks = sranks;
          else delete out.ranks;
          return out;
        }),
      };
    },
    fullTemplate(newId) {
      return {
        id: newId,
        title: 'MINOR TEST',
        dateLabel: '15 Jan',
        fullDate: '15th Jan,2027',
        durationMin: 180,
        mode: 'Offline',
        paperType: 'Main Test',
        status: 'attempted',
        resultsOut: true,
        solutionUrl: '',
        syllabus: 'Physics: Kinematics, Laws of Motion • Chemistry: Mole Concept, Atomic Structure • Maths: Sets, Functions, Trigonometry',
        score: 180,
        maxScore: 300,
        classAvg: 112,
        accuracy: 72,
        summary: { correct: 48, correctMarks: 192, incorrect: 12, incorrectMarks: -12, unattempted: 15 },
        ranks: [
          { label: 'Test Rank', rank: 18, total: 220, percentile: '91.82' },
          { label: 'Center Rank', rank: 18, total: 220, percentile: '91.82' },
          { label: 'Batch Rank', rank: 6, total: 45, percentile: '86.67' },
        ],
        subjects: [
          { id: 'maths', name: 'MATHS', label: 'Maths', theme: 'teal', score: 60, maxScore: 100, classAvg: 35, rank: 20, total: 220, percentile: '90.91', accuracy: 70, correct: 16, correctMarks: 64, incorrect: 4, incorrectMarks: -4, unattempted: 5, improvements: [{ gain: 12, count: 3, level: 'Easy' }, { gain: 8, count: 2, level: 'Medium' }], lowTopics: [{ name: 'Trigonometry', scored: 12, max: 32, correct: 4, incorrect: 4, unattempted: 0, subtopics: ['Compound angles'] }], remainingTopics: [{ name: 'Functions', scored: 48, max: 68, correct: 12, incorrect: 0, unattempted: 5, subtopics: ['Domain & range'] }] },
          { id: 'chemistry', name: 'CHEMISTRY', label: 'Chemistry', theme: 'purple', score: 64, maxScore: 100, classAvg: 40, rank: 15, total: 220, percentile: '93.18', accuracy: 76, correct: 17, correctMarks: 68, incorrect: 4, incorrectMarks: -4, unattempted: 4, improvements: [{ gain: 12, count: 3, level: 'Easy' }], lowTopics: [{ name: 'Atomic Structure', scored: 16, max: 36, correct: 5, incorrect: 4, unattempted: 0, subtopics: ['Quantum numbers'] }], remainingTopics: [{ name: 'Mole Concept', scored: 48, max: 64, correct: 12, incorrect: 0, unattempted: 4, subtopics: ['Limiting reagent'] }] },
          { id: 'physics', name: 'PHYSICS', label: 'Physics', theme: 'indigo', score: 56, maxScore: 100, classAvg: 37, rank: 22, total: 220, percentile: '90.00', accuracy: 68, correct: 15, correctMarks: 60, incorrect: 4, incorrectMarks: -4, unattempted: 6, improvements: [{ gain: 16, count: 4, level: 'Easy' }], lowTopics: [{ name: 'Laws of Motion', scored: 16, max: 40, correct: 5, incorrect: 4, unattempted: 1, subtopics: ['Friction & pulleys'] }], remainingTopics: [{ name: 'Kinematics', scored: 40, max: 60, correct: 10, incorrect: 0, unattempted: 5, subtopics: ['Projectile motion'] }] },
        ],
        leaderboard: [
          { rank: 1, name: 'Aarav Kulkarni', score: 272, medal: 'gold' },
          { rank: 2, name: 'Diya Deshmukh', score: 258, medal: 'silver' },
          { rank: 3, name: 'Rohan Joshi', score: 244, medal: 'bronze' },
          { rank: 18, name: 'You', score: 180, isYou: true },
        ],
      };
    },
    /** Listen on the document: the admin panel rebuilds the form on every tab switch. */
    wire() {
      if (document.body.dataset.testEditorWired) return;
      document.body.dataset.testEditorWired = '1';
      let seq = 0;
      document.addEventListener('click', e => {
        const scope = e.target.closest('.test-editor');
        if (!scope) return;
        const mv = e.target.closest('[data-tmove]');
        if (mv) {
          const item = mv.closest('[data-rank],[data-srank],[data-gain],[data-topic],[data-subject],[data-leader]');
          if (!item) return;
          const sib = mv.dataset.tmove === 'up' ? item.previousElementSibling : item.nextElementSibling;
          if (sib) {
            if (mv.dataset.tmove === 'up') item.parentNode.insertBefore(item, sib);
            else item.parentNode.insertBefore(sib, item);
          }
          return;
        }
        const add = e.target.closest('[data-add]'), rem = e.target.closest('[data-remove]');
        if (rem) { rem.closest('[data-rank],[data-srank],[data-gain],[data-topic],[data-subject],[data-leader]')?.remove(); return; }
        if (!add) return;
        const kind = add.dataset.add;
        const list = (add.closest('[data-subject]') || scope).querySelector(`[data-list="${kind}"]`);
        if (!list) return;
        const blank = {
          rank: () => rankRows('r', { label: '', rank: '', total: '', percentile: '' }),
          srank: () => rankRows('sr', { label: '', rank: '', total: '', percentile: '' }, 'data-srank'),
          leader: () => leaderRow({ rank: '', name: '', score: '' }),
          gain: () => gainRow('g', { gain: '', count: '', level: 'Easy' }),
          low: () => topicRow('lt', { name: '', scored: 0, max: 20, correct: 0, incorrect: 0, unattempted: '', subtopics: [] }),
          remaining: () => topicRow('rt', { name: '', scored: 0, max: 20, correct: 0, incorrect: 0, unattempted: '', subtopics: [] }),
          subject: () => subjectBlock({ name: '', label: '', theme: 'indigo', improvements: [], lowTopics: [], remainingTopics: [] }, list.children.length),
        }[kind];
        if (!blank) return;
        list.insertAdjacentHTML('beforeend', blank());
        const made = list.lastElementChild;
        if (kind === 'subject') made.dataset.sid = 'sub_' + Date.now().toString(36) + (seq++);
        made.querySelector('input,select')?.focus();
      });
    },
  };
})();
