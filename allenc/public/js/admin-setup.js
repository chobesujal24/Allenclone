/* Admin → Setup / Import. Two ways to fill a library: one form with everything a new student
   needs, or one JSON file. Both save the whole library in a single request, so a failure can
   never leave half of it behind, and cloud.js sends the result to Supabase straight away. */
'use strict';
(function () {
  const F = window.AdminForm, C = window.AllenCatalog, A = window.AllenAccount, { esc } = F;
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const TYPES = [['offline', 'Offline class'], ['live', 'Live class'], ['recorded', 'Recorded class']];
  const STATUS = [['upcoming', 'Upcoming'], ['attempted', 'Done'], ['missed', 'Missed']];
  const local = { pane: 'fill', doc: null, dirty: false, saved: null, raw: '', file: '', mode: 'replace', calendar: true, read: null };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const minutes = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };

  function pick(data) {
    const ws = C.read(data.settings.workspace), course = ws.courses[0];
    return {
      name: ws.name, phone: ws.phone, email: ws.email || data.account?.email || '', course: `${course.grade}|${course.exam}`, mode: course.mode,
      batches: F.clone(ws.personalDetails.batches), mentor: { ...ws.wellbeing }, timetable: F.clone(ws.timetable),
      calendar: { on: true, days: 14, weekdays: [0, 1, 2, 3, 4, 5] },
      tests: ws.testsCatalog.map(t => ({ id: t.id, title: t.title, date: t.date, status: t.status, durationMin: t.durationMin, score: t.score, maxScore: t.maxScore, rank: t.ranks[0]?.rank || 0, total: t.ranks[0]?.total || 0 })),
    };
  }

  /* --------------------------------------------------------------- views */
  const section = (title, note, body) => `<section class="card"><div class="card-head"><h2>${title}</h2></div><div class="card-body form-stack">${note ? `<p class="page-note">${note}</p>` : ''}${body}</div></section>`;
  const removeButton = (what, i, label) => `<div class="row-tools"><button type="button" class="btn btn-danger btn-sm" data-do="del-${what}" data-n="${i}" aria-label="Remove ${esc(label)}">Remove</button></div>`;
  const addButton = (what, label) => `<div class="toolbar flush"><button type="button" class="btn btn-ghost" data-do="add-${what}">${label}</button></div>`;
  function fillView(d, data) {
    const classes = [...A.CLASSES.map(c => [c.id, c.label]), ...(A.CLASSES.some(c => c.id === d.course) ? [] : [[d.course, d.course.replace('|', ' · ')]])];
    const batch = (b, i) => `<div class="line-card">${F.text('Program', `batches.${i}.program`, b.program, { max: 140, ph: 'JEE MAIN + XI (SCI.) ENGLISH' })}<div class="field-row">${F.text('Batch name', `batches.${i}.batchName`, b.batchName, { max: 60 })}${F.text('Tag', `batches.${i}.tag`, b.tag, { max: 24, ph: 'Regular' })}</div><div class="field-row-3">${F.text('Timing', `batches.${i}.timing`, b.timing, { max: 40, ph: 'Morning' })}${F.text('Valid till', `batches.${i}.validTill`, b.validTill, { max: 32, ph: '31-03-2027' })}${F.text('Form Id', `batches.${i}.formId`, b.formId, { max: 40 })}</div>${removeButton('batch', i, b.batchName || 'batch')}</div>`;
    const slot = (r, i) => `<div class="line-card"><div class="field-row">${F.select('Subject', `timetable.${i}.subjectId`, r.subjectId, options(d, data).map(s => [s.id, s.name]))}${F.text('Class name', `timetable.${i}.title`, r.title, { max: 160 })}</div><div class="setup-times">${F.text('Starts', `timetable.${i}.start`, r.start, { type: 'time' })}${F.text('Ends', `timetable.${i}.end`, r.end, { type: 'time' })}</div><div class="field-row">${F.text('Teacher', `timetable.${i}.faculty`, r.faculty, { max: 80 })}${F.select('Type', `timetable.${i}.classType`, r.classType, TYPES)}</div>${removeButton('slot', i, r.title || 'class')}</div>`;
    const test = (t, i) => `<div class="line-card"><div class="field-row">${F.text('Test name', `tests.${i}.title`, t.title, { max: 80 })}${F.text('Date', `tests.${i}.date`, t.date, { type: 'date' })}</div>${F.select('Status', `tests.${i}.status`, t.status, STATUS)}
      ${t.status === 'attempted' ? `<div class="setup-times">${F.number('Marks', `tests.${i}.score`, t.score)}${F.number('Out of', `tests.${i}.maxScore`, t.maxScore, { min: 1 })}${F.number('Rank', `tests.${i}.rank`, t.rank, { min: 0 })}${F.number('Rank out of', `tests.${i}.total`, t.total, { min: 0 })}</div>` : ''}${removeButton('test', i, t.title || 'test')}</div>`;
    return `${section('About you', '', `<div class="field-row">${F.text('Full name', 'name', d.name, { max: 60 })}${F.text('Phone', 'phone', d.phone, { max: 30, type: 'tel' })}</div><div class="field-row">${F.text('Email on your profile', 'email', d.email, { max: 120, type: 'email' })}${F.select('Class and exam', 'course', d.course, classes)}</div>`)}
      ${section('Batch', d.batches.length ? '' : 'Shown on Personal details.', `${d.batches.map(batch).join('')}${addButton('batch', d.batches.length ? 'Add another batch' : 'Add your batch')}`)}
      ${section('Mentor', 'Shown on the Break tab, with a call button when there is a number.', `<div class="field-row">${F.text('Name', 'mentor.mentorName', d.mentor.mentorName, { max: 80 })}${F.text('Phone', 'mentor.mentorPhone', d.mentor.mentorPhone, { max: 30, type: 'tel' })}</div>${F.text('Note (optional)', 'mentor.mentorNote', d.mentor.mentorNote, { max: 260, ph: 'Call after 6 PM' })}`)}
      ${section('Daily timetable', d.timetable.length ? '' : 'Your usual classes on a normal day.', `${d.timetable.map(slot).join('')}<div class="toolbar flush"><button type="button" class="btn btn-ghost" data-do="add-slot">Add class</button>${d.timetable.length ? '' : '<button type="button" class="btn btn-ghost" data-do="std-slots">Start with 3 classes</button>'}</div>
        ${d.timetable.length ? `<hr/>${F.toggle('Put these classes on my calendar', 'calendar.on', d.calendar.on, 'They appear in Schedule and the Study Planner.')}${d.calendar.on ? `${F.select('For the next', 'calendar.days', d.calendar.days, [[7, '7 days'], [14, '14 days'], [30, '30 days'], [60, '60 days']])}<fieldset class="days"><legend>On</legend>${DAYS.map((w, i) => `<label class="check-option"><input type="checkbox" data-do="weekday" data-n="${i}" ${d.calendar.weekdays.includes(i) ? 'checked' : ''}/>${w}</label>`).join('')}</fieldset>` : ''}` : ''}`)}
      ${section('Tests', d.tests.length ? 'Subject reports, topics and leaderboards are in the Tests tab.' : 'Upcoming tests, and marks for the ones you have taken.', `${d.tests.map(test).join('')}${addButton('test', d.tests.length ? 'Add another test' : 'Add a test')}`)}
      ${F.saveBar(local.dirty, 'Save my library')}`;
  }
  const options = (d, data) => {
    const needed = A.subjectIdsFor(d.course.split('|')[1]).filter(id => !data.subjects.some(s => s.id === id || A.KNOWN[id].match.test(s.name)));
    return [...data.subjects, ...needed.map((id, i) => A.knownSubject(id, data.subjects.length + i + 1))];
  };
  const chips = items => `<ul>${items.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
  function report(read) {
    if (!read) return '';
    if (!read.ok) return `<div class="import-report bad" role="alert"><b>This file can’t be imported</b><p>${esc(read.errors[0])}</p></div>`;
    return `<div class="import-report" role="status"><b>Ready to import${local.file ? ` ${esc(local.file)}` : ''}</b>${chips(read.found.map(f => f.text))}${read.warnings.length ? `<details ${read.warnings.length < 4 ? 'open' : ''}><summary>${read.warnings.length} note${read.warnings.length === 1 ? '' : 's'}</summary><ul class="notes">${read.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}</div>`;
  }
  function importView() {
    const read = local.read, classes = read?.ok && read.doc.workspace.timetable?.length;
    return `${section('1. Get the sample file', 'It shows every section with example values and short notes. Fill it in yourself, or give it to an AI with your details.', `<div class="toolbar flush"><button type="button" class="btn btn-primary" data-do="sample">Download Sample JSON Template</button><button type="button" class="btn btn-ghost" data-do="copy-sample">Copy for an AI</button></div>`)}
      ${section('2. Import your file', '', `<label class="drop-file"><b>${local.file ? esc(local.file) : 'Choose a JSON file'}</b><small>${local.file ? 'Choose a different file' : 'Your filled-in sample, or any Allenclone export'}</small><input type="file" id="setup-file" accept="application/json,text/plain,application/octet-stream,.json"/></label>
        <details class="paste" ${local.raw && !local.file ? 'open' : ''}><summary>Or paste JSON</summary><textarea class="textarea mono" id="setup-raw" rows="7" spellcheck="false" aria-label="JSON to import" placeholder='{ "settings": { … }, "subjects": [ … ] }'>${local.file ? '' : esc(local.raw)}</textarea><button type="button" class="btn btn-ghost" data-do="check">Check pasted JSON</button></details>
        ${report(read)}
        ${read?.ok ? `<div class="field"><label for="setup-mode">What should happen to what you have now?</label><select class="select" id="setup-mode"><option value="replace" ${local.mode === 'replace' ? 'selected' : ''}>Replace the sections in this file</option><option value="merge" ${local.mode === 'merge' ? 'selected' : ''}>Add to what I have</option></select><div class="hint">Sections that are not in the file stay as they are.</div></div>
        ${classes ? `<label class="check-option"><input type="checkbox" id="setup-calendar" ${local.calendar ? 'checked' : ''}/>Put the timetable on my calendar for the next 14 days (Mon–Sat)</label>` : ''}
        <button type="button" class="btn btn-primary" data-do="import">Import now</button>` : ''}`)}`;
  }

  /* -------------------------------------------------------------- saving */
  /** Fresh copy first: another device may have saved while this form was open. */
  const latest = kit => kit.api('/api/admin/data');
  const send = (kit, library) => kit.api('/api/admin/import', { method: 'POST', body: JSON.stringify({ mode: 'replace', backup: library }) });
  /** Calendar classes made from an earlier timetable are swapped for the new ones, from today on. */
  function onCalendar(lectures, timetable, plan) {
    const made = A.timetableClasses(timetable, plan), start = new Date(); start.setHours(0, 0, 0, 0);
    return { made, lectures: [...lectures.filter(l => !(String(l.id).startsWith('tt_') && new Date(l.scheduledAt) >= start)), ...made] };
  }
  async function saveForm(kit) {
    const d = local.doc, bad = (message, path) => { const el = path && document.querySelector(`[data-p="${path}"]`); el?.focus(); throw new Error(message); };
    if (!d.name.trim()) bad('Enter your name.', 'name');
    d.timetable.forEach((r, i) => { if (!r.title.trim()) bad('Give every class a name.', `timetable.${i}.title`); if (!r.start || !r.end || minutes(r.end) <= minutes(r.start)) bad(`${r.title}: the end time has to be after the start.`, `timetable.${i}.end`); });
    d.tests.forEach((t, i) => { if (!t.date) bad(`Choose a date for ${t.title || 'the test'}.`, `tests.${i}.date`); });
    if (d.timetable.length && d.calendar.on && !d.calendar.weekdays.length) bad('Choose at least one weekday for the calendar.');

    const data = await latest(kit), ws = C.read(data.settings.workspace), subjects = options(d, data), [grade, exam] = d.course.split('|');
    const known = new Map(ws.testsCatalog.map(t => [t.id, t]));
    const tests = d.tests.map(t => {
      const old = known.get(t.id) || {}, done = t.status === 'attempted', ranks = done && (t.rank || old.ranks?.length) ? [{ label: 'Test Rank', ...(old.ranks?.[0] || {}), rank: t.rank, total: t.total, percentile: C.percentile(t.rank, t.total) }, ...(old.ranks || []).slice(1)] : [];
      return { ...old, id: t.id, title: t.title.trim() || 'TEST', date: t.date, dateLabel: C.dates.label(t.date), fullDate: C.dates.full(t.date), status: t.status, durationMin: t.durationMin, resultsOut: t.status !== 'upcoming', ...(done ? { score: t.score, maxScore: t.maxScore, ranks, leaderboard: old.leaderboard?.length ? old.leaderboard.map(r => (r.isYou ? { ...r, rank: t.rank, score: t.score } : r)) : t.rank ? [{ rank: t.rank, name: 'You', score: t.score, isYou: true }] : [] } : {}) };
    });
    const wanted = A.subjectIdsFor(exam).map(id => subjects.find(s => s.id === id || A.KNOWN[id].match.test(s.name))?.id).filter(Boolean), was = ws.courses[0];
    const next = {
      ...ws, onboarding: '', name: d.name, phone: d.phone, email: d.email, testsCatalog: tests, timetable: d.timetable.map(r => ({ ...r, title: r.title.trim() })),
      courses: [{ ...was, grade, exam, mode: d.mode, subjects: `${was.grade}|${was.exam}` === d.course ? was.subjects : wanted }, ...ws.courses.slice(1)],
      personalDetails: { ...ws.personalDetails, batches: d.batches.filter(b => b.program || b.batchName) }, wellbeing: d.mentor,
    };
    const plan = d.timetable.length && d.calendar.on ? { days: Number(d.calendar.days), weekdays: d.calendar.weekdays } : null, calendar = plan ? onCalendar(data.lectures, next.timetable, plan) : { made: [], lectures: data.lectures };
    await send(kit, { settings: { workspace: next }, subjects, chapters: data.chapters, lectures: calendar.lectures, announcements: data.announcements });
    return { title: 'Your library is saved', items: [`Profile: ${d.name.trim()}`, ...[['batches', next.personalDetails.batches], ['timetable', d.timetable], ['calendar', calendar.made], ['testsCatalog', tests]].filter(([, list]) => list.length).map(([key, list]) => A.countOf(key, list.length))] };
  }
  async function runImport(kit) {
    const data = await latest(kit), read = A.readImport(local.raw, data);
    if (!read.ok) throw new Error(read.errors[0]);
    const library = A.planImport(data, read, local.mode), timetable = read.doc.workspace.timetable || [];
    let made = [];
    if (local.calendar && timetable.length) ({ made, lectures: library.lectures } = onCalendar(library.lectures, C.adopt(data.settings.workspace, library.settings.workspace).timetable, { days: 14 }));
    await send(kit, library);
    return { read, made: made.length };
  }

  /* -------------------------------------------------------------- screen */
  window.AdminSetup = function (content, kit) {
    const { toast, data, unsaved } = kit;
    if (!local.doc || !local.dirty) local.doc = pick(data);
    let root;
    const tab = (id, label) => `<button type="button" class="${local.pane === id ? 'on' : ''}" aria-pressed="${local.pane === id}" data-do="pane" data-id="${id}">${label}</button>`;
    const dirty = () => { local.dirty = true; local.saved = null; unsaved(true); F.markDirty(root); };
    function draw() {
      content.innerHTML = `<div class="mod setup">${local.saved ? `<div class="import-report done" role="status"><b>${esc(local.saved.title)}</b>${chips(local.saved.items)}<p>${esc(window.AllenCloud?.enabled ? 'It is on its way to your other devices.' : 'Saved on this device.')}</p><a class="btn btn-primary" href="/">Open my app</a></div>` : ''}
        <div class="toolbar"><div class="seg-tabs">${tab('fill', 'Quick fill')}${tab('import', 'Import JSON')}</div></div>${local.pane === 'fill' ? fillView(local.doc, data) : importView()}</div>`;
      root = content.firstElementChild;
      F.bind(root, () => local.doc, path => { dirty(); if (/^(course|calendar\.on|tests\.\d+\.status)$/.test(path)) draw(); });
    }
    const edit = fn => { fn(); dirty(); draw(); };
    const check = (raw, file) => { Object.assign(local, { raw, file, read: A.readImport(raw, data), saved: null }); draw(); root.querySelector('.import-report')?.scrollIntoView?.({ block: 'nearest' }); };
    draw();

    content.onchange = event => {
      const el = event.target;
      if (el.id === 'setup-file' && el.files?.[0]) {
        const file = el.files[0];
        if (file.size > 20 * 1024 * 1024) return toast('That file is too large. A library is usually under 1 MB.', 'error');
        const reader = new FileReader();
        reader.onload = () => check(String(reader.result || ''), file.name);
        reader.onerror = () => toast('Could not read that file.', 'error');
        reader.readAsText(file);
      }
      if (el.id === 'setup-mode') local.mode = el.value;
      if (el.id === 'setup-calendar') local.calendar = el.checked;
      if (el.dataset.do === 'weekday') { const n = Number(el.dataset.n), on = new Set(local.doc.calendar.weekdays); if (el.checked) on.add(n); else on.delete(n); local.doc.calendar.weekdays = [...on].sort(); dirty(); }
    };
    content.onclick = async event => {
      const btn = event.target.closest('button[data-do]');
      if (!btn) return;
      const d = local.doc, n = Number(btn.dataset.n), subjects = options(d, data);
      const who = { ...d, grade: d.course.split('|')[0], exam: d.course.split('|')[1] };
      const last = d.timetable[d.timetable.length - 1], pad = t => `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      switch (btn.dataset.do) {
        case 'pane': local.pane = btn.dataset.id; local.saved = null; return draw();
        case 'add-batch': return edit(() => d.batches.push({ program: '', tag: 'Regular', timing: 'Morning', batchName: '', validTill: '', formId: '' }));
        case 'del-batch': return edit(() => d.batches.splice(n, 1));
        case 'add-slot': return edit(() => { const from = last ? Math.min(minutes(last.end) + 15, 1320) : 480, s = subjects[d.timetable.length % subjects.length] || {}; d.timetable.push({ subjectId: s.id || '', title: `${s.name || 'My'} class`, faculty: '', start: pad(from), end: pad(Math.min(from + 90, 1439)), classType: 'offline', thumbnail: '' }); });
        case 'std-slots': return edit(() => { d.timetable = C.blankTimetable.map((r, i) => { const s = subjects[i % subjects.length]; return { ...r, subjectId: s.id, title: `${s.name} class`, thumbnail: s.id === r.subjectId ? r.thumbnail : '' }; }); });
        case 'del-slot': return edit(() => d.timetable.splice(n, 1));
        case 'add-test': return edit(() => d.tests.push({ id: F.uid('test'), title: 'MINOR TEST', date: today(), status: 'upcoming', durationMin: 180, score: 0, maxScore: 300, rank: 0, total: 0 }));
        case 'del-test': return edit(() => d.tests.splice(n, 1));
        case 'discard': local.dirty = false; local.doc = null; unsaved(false); return window.AdminSetup(content, kit);
        case 'save':
          btn.disabled = true;
          try { const message = await saveForm(kit); local.dirty = false; local.saved = message; unsaved(false); await kit.reload(); window.scrollTo(0, 0); toast('Library saved'); }
          catch (error) { btn.disabled = false; toast(error.message, 'error'); }
          return;
        case 'sample': return F.download('allenclone-template.json', A.sampleTemplate(who)).then(m => toast(m), e => toast(e.message, 'error'));
        case 'copy-sample': return navigator.clipboard.writeText(JSON.stringify(A.sampleTemplate(who), null, 2)).then(() => toast('Copied. Paste it into an AI chat with your details.'), () => toast('Could not copy. Download the file instead.', 'error'));
        case 'check': return check(root.querySelector('#setup-raw').value, '');
        case 'import':
          btn.disabled = true;
          try {
            const { read, made } = await runImport(kit);
            local.saved = { title: 'Imported into your library', items: [...read.found.map(f => f.text), ...(made ? [A.countOf('calendar', made)] : [])] };
            Object.assign(local, { read: null, raw: '', file: '', dirty: false, doc: null }); unsaved(false);
            await kit.reload(); window.scrollTo(0, 0); toast('Import complete');
          } catch (error) { btn.disabled = false; toast(error.message, 'error'); }
          return;
        default:
      }
    };
  };
  /** Opens on a given pane, for the links in the student app. */
  window.AdminSetup.open = pane => { local.pane = pane === 'import' ? 'import' : 'fill'; };
})();
