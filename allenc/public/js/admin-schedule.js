/* Admin → Schedule. The planner week as students see it, with a reusable daily timetable
   that starts as the one in the blueprint: Physics 8:00, Maths 9:45, Chemistry 11:30. */
'use strict';
(function () {
  const F = window.AdminForm, C = window.AllenCatalog, { esc } = F;
  const local = { day: new Date(), table: null, dirty: false };
  const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const TYPES = [['offline', 'Offline class'], ['live', 'Live class'], ['recorded', 'Recorded class']];
  const GLYPH = { offline: 'ic_play', live: 'ic_streaming_bold', recorded: 'ic_video_play_bold' };
  const pad = n => String(n).padStart(2, '0');
  const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const shift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);
  const monday = d => shift(d, -((d.getDay() + 6) % 7));
  const clock = d => `${pad(d.getHours() % 12 || 12)}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
  const minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const long = d => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const at = (day, time) => new Date(`${day}T${time}:00`).toISOString();

  window.AdminSchedule = function (content, kit) {
    const { api, toast, svgIcon, data, reload, openSheet, openLectureForm, saveWorkspace, unsaved, uploads, imageTools } = kit;
    if (!local.dirty || !local.table) local.table = F.clone(C.read(data.settings.workspace).timetable);
    const subject = id => data.subjects.find(s => s.id === id);
    const on = day => data.lectures.filter(l => l.scheduledAt && key(new Date(l.scheduledAt)) === day).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
    let root;

    const slot = l => {
      const from = new Date(l.scheduledAt), to = new Date(from.getTime() + (l.durationMin || 0) * 60000);
      return `<div class="slot-item ${l.published ? '' : 'off'}"><time>${clock(from)}${l.durationMin ? ` – ${clock(to)}` : ''}</time><div class="slot-box"><i style="--g:url('/assets/extra/${GLYPH[l.classType] || 'ic_play'}.svg')"></i><div><small>${esc(subject(l.subjectId)?.name || 'Subject')} Lecture${l.faculty ? ` · ${esc(l.faculty)}` : ''}${l.published ? '' : ' · Draft'}</small><b>${esc(l.title)}</b>${imageTools(l)}</div>
        <div class="row-tools"><button type="button" class="btn btn-ghost btn-sm" data-act="image" data-kind="lecture" data-id="${esc(l.id)}">Image</button><button type="button" class="btn btn-ghost btn-sm" data-act="edit" data-kind="lecture" data-id="${esc(l.id)}">Edit</button><button type="button" class="icon-only" data-act="toggle" data-kind="lecture" data-id="${esc(l.id)}" aria-label="${l.published ? 'Unpublish' : 'Publish'} ${esc(l.title)}">${svgIcon('eye', 'icon icon-sm')}</button><button type="button" class="icon-only" data-act="del" data-kind="lecture" data-id="${esc(l.id)}" aria-label="Delete ${esc(l.title)}">${svgIcon('trash', 'icon icon-sm')}</button></div></div></div>`;
    };
    const line = (r, i) => `<div class="line-card"><div class="time-grid">${F.select('Subject', `table.${i}.subjectId`, r.subjectId, data.subjects.map(s => [s.id, s.name]))}${F.text('Class name', `table.${i}.title`, r.title, { max: 160 })}${F.text('Faculty', `table.${i}.faculty`, r.faculty, { max: 80 })}${F.text('Starts', `table.${i}.start`, r.start, { type: 'time' })}${F.text('Ends', `table.${i}.end`, r.end, { type: 'time' })}${F.select('Type', `table.${i}.classType`, r.classType, TYPES)}</div>${F.file('Picture', `table.${i}.thumbnail`, r.thumbnail, { hint: 'Upload your own picture, paste an address or pick one below. Empty shows the subject icon.' })}<div class="cover-row" role="group" aria-label="Pictures from the app">${C.coverArt.map(([url, name]) => `<button type="button" data-do="cover" data-n="${i}" data-id="${esc(url)}" title="${esc(name)}"><img src="${esc(url)}" alt="${esc(name)}"/></button>`).join('')}</div>
      <div class="row-tools"><button type="button" class="icon-only" data-do="up" data-n="${i}" aria-label="Move up">↑</button><button type="button" class="icon-only" data-do="down" data-n="${i}" aria-label="Move down">↓</button><button type="button" class="btn btn-danger btn-sm" data-do="remove" data-n="${i}">Remove</button></div></div>`;

    function draw() {
      const first = monday(local.day), today = key(new Date()), day = key(local.day), rows = on(day);
      content.innerHTML = `<div class="mod"><section class="card"><div class="week-head"><button type="button" class="icon-only" data-do="week" data-n="-7" aria-label="Previous week">←</button><label class="week-pick"><b>${local.day.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><input type="date" data-do="jump" value="${day}" aria-label="Go to date"/></label><button type="button" class="btn btn-ghost btn-sm" data-do="today">Today</button><button type="button" class="icon-only" data-do="week" data-n="7" aria-label="Next week">→</button></div>
          <div class="week-days">${WEEK.map((w, i) => { const d = shift(first, i), k = key(d), n = on(k).length; return `<button type="button" class="${k === day ? 'on' : ''} ${k === today ? 'now' : ''}" aria-pressed="${k === day}" aria-label="${long(d)}, ${n} classes" data-do="day" data-id="${k}"><span>${w}</span><b>${d.getDate()}</b><em>${n || '–'}</em></button>`; }).join('')}</div>
          <div class="card-body"><div class="toolbar flush"><h2 class="day-title">${long(local.day)}</h2><span class="spacer"></span><button type="button" class="btn btn-primary btn-sm" data-do="add">Add class</button><button type="button" class="btn btn-ghost btn-sm" data-do="fill">Fill from timetable</button>${rows.length ? '<button type="button" class="btn btn-ghost btn-sm" data-do="copy">Copy day</button><button type="button" class="btn btn-danger btn-sm" data-do="clear">Clear day</button>' : ''}</div>
          ${rows.length ? rows.map(slot).join('') : '<div class="empty-state"><h3>No classes on this day</h3><p>Add one class, or fill the day from your timetable.</p></div>'}</div></section>
        <section class="card"><div class="card-head"><h2>Daily timetable</h2><span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-do="reset">Use blueprint timetable</button></div><div class="card-body form-stack"><p class="page-note">These classes are added when you fill days. Classes already on the calendar don’t change.</p>${local.table.map(line).join('')}<div class="toolbar flush"><button type="button" class="btn btn-ghost" data-do="row">Add class to timetable</button></div></div></section>
        ${F.saveBar(local.dirty, 'Save timetable')}</div>`;
      root = content.firstElementChild;
      F.bind(root, () => local, () => dirty());
      uploads(root);
    }
    const dirty = () => { local.dirty = true; unsaved(true); F.markDirty(root); };
    const edit = fn => { fn(); dirty(); draw(); };
    const create = lectures => api('/api/admin/lectures/bulk', { method: 'POST', body: JSON.stringify({ action: 'create', lectures }) });
    const remove = ids => api('/api/admin/lectures/bulk', { method: 'POST', body: JSON.stringify({ action: 'delete', ids }) });
    const markCreated = async (ids) => {
      try {
        const list = (ids || []).filter(Boolean);
        if (!list.length || !window.AllenCatalog) return;
        const fresh = await api('/api/admin/data');
        const marks = window.AllenCatalog.read(fresh.settings?.workspace).allenMarks || { lectures: {} };
        if (!marks.lectures) marks.lectures = {};
        list.forEach(id => { marks.lectures[id] = { ...(marks.lectures[id] || {}), localEdited: true }; });
        await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ workspace: { allenMarks: marks } }) });
      } catch { /* non-fatal */ }
    };
    const usable = () => {
      const bad = local.table.find(r => minutes(r.end) <= minutes(r.start) || !subject(r.subjectId) || !r.title.trim());
      if (bad) throw new Error(`Check ${bad.title || 'the unnamed class'} in the timetable: it needs a subject, a name and an end time after its start.`);
      if (!local.table.length) throw new Error('Add at least one class to the timetable first.');
      return local.table;
    };
    const dateField = (id, label, value) => `<div class="field"><label for="${id}">${label}</label><input class="input" type="date" id="${id}" name="${id}" value="${value}" required/></div>`;

    function fillForm() {
      const from = key(local.day);
      openSheet({
        title: 'Fill from timetable', subtitle: local.table.map(r => r.title).join(', '), submitLabel: 'Add classes',
        body: `<div class="field-row">${dateField('from', 'From', from)}${dateField('to', 'To', from)}</div><fieldset class="days"><legend>Days</legend>${WEEK.map((w, i) => `<label class="check-option"><input type="checkbox" name="days" value="${i}" ${i < 6 || i === (local.day.getDay() + 6) % 7 ? 'checked' : ''}/>${w}</label>`).join('')}</fieldset><label class="check-option"><input type="checkbox" name="replace" value="1" checked/>Replace the classes already on those days</label>`,
        onSubmit: async form => {
          const table = usable(), days = new Set(form.getAll('days').map(Number)), start = new Date(`${form.get('from')}T12:00:00`), end = new Date(`${form.get('to')}T12:00:00`), dates = [];
          if (!(end >= start)) throw new Error('“To” must be on or after “From”.');
          for (let d = start; d <= end; d = shift(d, 1)) if (days.has((d.getDay() + 6) % 7)) dates.push(key(d));
          if (!dates.length) throw new Error('No days match. Tick the weekdays you need.');
          if (dates.length * table.length > 200) throw new Error(`That is ${dates.length * table.length} classes. Add up to 200 at a time.`);
          const old = form.get('replace') ? dates.flatMap(d => on(d).map(l => l.id)) : [];
          const made = await create(dates.flatMap(d => table.map(r => ({ subjectId: r.subjectId, title: r.title, faculty: r.faculty, classType: r.classType, thumbnail: r.thumbnail, durationMin: minutes(r.end) - minutes(r.start), scheduledAt: at(d, r.start), sourceType: 'none', published: true }))));
          await markCreated(made?.ids);
          if (old.length) await remove(old);
          local.day = new Date(`${dates[0]}T12:00:00`);
          await reload(); toast(`${made.affected} classes added on ${dates.length} day${dates.length === 1 ? '' : 's'}`);
        },
      });
    }
    function copyForm(rows) {
      openSheet({
        title: 'Copy day', subtitle: `${rows.length} classes from ${long(local.day)}`, submitLabel: 'Copy classes', body: dateField('to', 'Copy to', key(shift(local.day, 1))),
        onSubmit: async form => {
          const to = form.get('to');
          const copied = await create(rows.map(l => { const d = new Date(l.scheduledAt); return { ...l, id: undefined, order: undefined, scheduledAt: at(to, `${pad(d.getHours())}:${pad(d.getMinutes())}`) }; }));
          await markCreated(copied?.ids);
          local.day = new Date(`${to}T12:00:00`);
          await reload(); toast('Classes copied');
        },
      });
    }
    draw();

    content.onchange = event => { if (event.target.dataset.do === 'jump' && event.target.value) { local.day = new Date(`${event.target.value}T12:00:00`); draw(); } };
    content.onclick = async event => {
      const btn = event.target.closest('button[data-do]');
      if (!btn) return;
      const d = btn.dataset, n = Number(d.n), rows = on(key(local.day));
      switch (d.do) {
        case 'week': local.day = shift(local.day, n); return draw();
        case 'today': local.day = new Date(); return draw();
        case 'day': local.day = new Date(`${d.id}T12:00:00`); return draw();
        case 'add': return openLectureForm(null, { scheduledAt: `${key(local.day)}T08:00:00`, durationMin: 90, classType: 'offline' });
        case 'fill': return fillForm();
        case 'copy': return copyForm(rows);
        case 'clear': if (!confirm(`Delete ${rows.length} class${rows.length === 1 ? '' : 'es'} on ${long(local.day)}?`)) return; try { await remove(rows.map(l => l.id)); await reload(); toast('Day cleared'); } catch (e) { toast(e.message, 'error'); } return;
        case 'row': return edit(() => local.table.push({ subjectId: data.subjects[0]?.id || '', title: 'OFFLINE CLASS', faculty: '', start: '14:00', end: '15:30', classType: 'offline', thumbnail: '' }));
        case 'remove': return edit(() => local.table.splice(n, 1));
        case 'cover': return edit(() => { local.table[n].thumbnail = d.id; });
        case 'up': return edit(() => F.move(local.table, n, -1));
        case 'down': return edit(() => F.move(local.table, n, 1));
        case 'reset': return edit(() => { local.table = F.clone(C.isBlank(data.settings.workspace) ? C.blankTimetable : C.defaults.timetable); });
        case 'discard': local.dirty = false; local.table = null; unsaved(false); return window.AdminSchedule(content, kit);
        case 'save': try { usable(); local.dirty = false; await saveWorkspace({ timetable: local.table }, 'Timetable saved'); } catch (e) { local.dirty = true; unsaved(true); toast(e.message, 'error'); } return;
        default:
      }
    };
  };
})();
