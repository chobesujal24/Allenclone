/* Admin → Practice & stories, and Admin → Text & images. */
'use strict';
(function () {
  const F = window.AdminForm, C = window.AllenCatalog, { esc } = F;
  const TARGETS = [['#/home', 'Home'], ['#/planner', 'Study Planner'], ['#/study-home', 'Study'], ['#/practice', 'Custom Practice'], ['#/improvement', 'Improvement Book'], ['#/flashcards', 'Flashcards'], ['#/doubts', 'Allie'], ['#/tests', 'Tests'], ['#/your-tests', 'Your tests'], ['#/break', 'Break'], ['#/library', 'Library'], ['#/notes', 'Revision Notes'], ['#/downloads', 'Downloads'], ['#/noticeboard', 'Noticeboard'], ['#/pyq', 'PYQ zone']];
  const CARD_NAMES = { assigned: 'Homework list', question: 'Question', planner: 'Study planner', progress: 'Weekly progress', leaderboard: 'Leaderboard', mistake: 'Missed question', flash: 'Flash card', chat: 'Allie chat', teacher: 'Teacher reply', tests: 'Past test', rank: 'Test result', gain: 'Marks to gain', mentor: 'Mentor', mood: 'Mood check', timer: 'Break timer', chapters: 'Chapters', video: 'Video', notes: 'Saved notes' };
  const RANK = [['published', 'Show ranks'], ['calculating', 'Rank is being calculated'], ['hidden', 'Hide leaderboard']];
  const size = n => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  /** Shared draft handling: draw(), edit(), save and discard for one slice of the settings document. */
  function mount(content, kit, local, pick, view, label, actions, ready = d => d) {
    const { toast, data, saveWorkspace, unsaved } = kit;
    if (!local.dirty || !local.doc) local.doc = F.clone(pick(C.read(data.settings.workspace)));
    let root;
    const dirty = () => { local.dirty = true; unsaved(true); F.markDirty(root); };
    function draw() {
      content.innerHTML = `<div class="mod">${view(local.doc)}${F.saveBar(local.dirty, label)}</div>`;
      root = content.firstElementChild;
      kit.uploads(root);
      F.bind(root, () => local.doc, (path, el) => { dirty(); if (local.changed?.(path) && el !== document.activeElement) draw(); });
      local.ready?.(root, draw);
    }
    const edit = fn => { fn(); dirty(); draw(); };
    content.onchange = null;
    content.onclick = async event => {
      const btn = event.target.closest('button[data-do]');
      if (!btn) return;
      if (btn.dataset.do === 'discard') { local.dirty = false; local.doc = null; unsaved(false); return mount(content, kit, local, pick, view, label, actions, ready); }
      if (btn.dataset.do === 'save') {
        try { local.dirty = false; await saveWorkspace(ready(local.doc), 'Saved'); }
        catch (error) { local.dirty = true; unsaved(true); toast(error.message, 'error'); }
        return;
      }
      actions(btn.dataset, edit, draw, root);
    };
    draw();
  }

  /* ------------------------------------------------- practice & stories */
  const practice = { doc: null, dirty: false, pane: 'practice' };
  window.AdminPractice = function (content, kit) {
    const { data } = kit;
    const start = b => data.subjects.map(s => b.find(x => x.subjectId === s.id) || { subjectId: s.id, correct: 0, incorrect: 0 });
    const pane = (id, label) => `<button type="button" class="${practice.pane === id ? 'on' : ''}" aria-pressed="${practice.pane === id}" data-do="pane" data-id="${id}">${label}</button>`;
    const progress = d => `<section class="card"><div class="card-head"><h2>Starting numbers</h2></div><div class="card-body form-stack"><p class="page-note">These are added to what the student really answers. Set them to 0 to show only real practice.</p>
        ${d.practiceBoard.base.map((b, i) => `<div class="line-card"><div class="base-grid"><b class="cell-name">${esc(data.subjects.find(s => s.id === b.subjectId)?.name || 'Subject')}</b>${F.number('Correct', `practiceBoard.base.${i}.correct`, b.correct, { min: 0 })}${F.number('Incorrect', `practiceBoard.base.${i}.incorrect`, b.incorrect, { min: 0 })}</div></div>`).join('')}</div></section>
      <section class="card"><div class="card-head"><h2>Weekly progress</h2></div><div class="card-body form-stack"><div class="field-row">${F.number('Weekly target (questions)', 'goal', d.goal, { min: 1, max: 999 })}${F.number('Done this week', 'practiceBoard.weekDone', d.practiceBoard.weekDone, { min: 0 })}</div>
        <div class="week-grid">${d.practiceBoard.weeks.map((w, i) => F.number(i === 4 ? 'Last week' : `${5 - i} weeks ago`, `practiceBoard.weeks.${i}`, w, { min: 0 })).join('')}</div></div></section>
      <section class="card"><div class="card-head"><h2>Leaderboard</h2></div><div class="card-body form-stack"><div class="field-row">${F.select('Rank display', 'practiceBoard.rankStatus', d.practiceBoard.rankStatus, RANK)}${F.text('Campus under the student’s name', 'practiceBoard.campus', d.practiceBoard.campus, { max: 60 })}</div>
        ${d.practiceBoard.entries.map((e, i) => `<div class="line-card"><div class="time-grid">${F.text('Name', `practiceBoard.entries.${i}.name`, e.name, { max: 60 })}${F.text('Campus', `practiceBoard.entries.${i}.campus`, e.campus, { max: 60 })}${F.select('Shown in', `practiceBoard.entries.${i}.group`, e.group, [['both', 'Centre and batch'], ['centre', 'My Centre'], ['batch', 'My Batch']])}${F.number('This week', `practiceBoard.entries.${i}.week`, e.week, { min: 0 })}${F.number('Last week', `practiceBoard.entries.${i}.last`, e.last, { min: 0 })}</div><div class="row-tools"><button type="button" class="btn btn-danger btn-sm" data-do="del-entry" data-n="${i}">Remove</button></div></div>`).join('')}
        <div class="toolbar flush"><button type="button" class="btn btn-ghost" data-do="add-entry">Add student</button></div></div></section>
      <section class="card"><div class="card-head"><h2>Students counter</h2></div><div class="card-body form-stack"><div class="field-row">${F.toggle('Show the counter', 'practiceBoard.showLive', d.practiceBoard.showLive, 'Below “Keep going, practice more”.')}${F.number('Number to show', 'practiceBoard.liveCount', d.practiceBoard.liveCount, { min: 0, hint: 'Shown exactly as typed. The app does not measure it.' })}</div></div></section>`;
    const stories = d => `<p class="page-note">Tap a story ring on Home to open these slides. A picture replaces the drawn phone screen.</p>${d.howToUse.map((h, i) => `<details class="card story-card" data-story="${esc(h.id)}" ${practice.story === h.id ? 'open' : ''}><summary><i style="background:${esc(h.color)}"></i><b>${esc(h.title)}</b><small>${h.slides.length} slides${h.visible ? '' : ' · Hidden'}</small></summary><div class="card-body form-stack">
        <div class="field-row-3">${F.text('Title', `howToUse.${i}.title`, h.title, { max: 32 })}${F.text('Background', `howToUse.${i}.color`, h.color, { type: 'color' })}${F.select('Button opens', `howToUse.${i}.target`, h.target, TARGETS.some(t => t[0] === h.target) ? TARGETS : [...TARGETS, [h.target, h.target]])}</div>${F.toggle('Show on Home', `howToUse.${i}.visible`, h.visible)}${F.file('Ring picture (optional)', `howToUse.${i}.image`, h.image)}
        ${h.slides.map((s, n) => `<div class="line-card"><h3 class="sub-title">Slide ${n + 1}</h3><div class="field-row">${F.text('Heading', `howToUse.${i}.slides.${n}.title`, s.title, { max: 48 })}${F.select('Phone screen', `howToUse.${i}.slides.${n}.card`, s.card, C.storyCards.map(c => [c, CARD_NAMES[c] || c]))}</div>${F.text('Text', `howToUse.${i}.slides.${n}.text`, s.text, { max: 160 })}${F.file('Picture (optional)', `howToUse.${i}.slides.${n}.image`, s.image)}<div class="row-tools"><button type="button" class="icon-only" data-do="up-slide" data-i="${i}" data-n="${n}" aria-label="Move up">↑</button><button type="button" class="icon-only" data-do="down-slide" data-i="${i}" data-n="${n}" aria-label="Move down">↓</button><button type="button" class="btn btn-danger btn-sm" data-do="del-slide" data-i="${i}" data-n="${n}" ${h.slides.length < 2 ? 'disabled' : ''}>Remove</button></div></div>`).join('')}
        <div class="toolbar flush"><button type="button" class="btn btn-ghost btn-sm" data-do="add-slide" data-i="${i}">Add slide</button><span class="spacer"></span><button type="button" class="icon-only" data-do="up-story" data-i="${i}" aria-label="Move story up">↑</button><button type="button" class="icon-only" data-do="down-story" data-i="${i}" aria-label="Move story down">↓</button><button type="button" class="btn btn-danger btn-sm" data-do="del-story" data-i="${i}">Delete story</button></div></div></details>`).join('')}
      <div class="toolbar flush"><button type="button" class="btn btn-ghost" data-do="add-story">Add story</button><button type="button" class="btn btn-ghost" data-do="reset-stories">Restore the original stories</button></div>`;
    mount(content, kit, practice, ws => ({ goal: ws.goal, practiceBoard: { ...ws.practiceBoard, base: start(ws.practiceBoard.base) }, howToUse: ws.howToUse }),
      d => `<div class="toolbar"><div class="seg-tabs">${pane('practice', 'Custom Practice')}${pane('stories', 'How-to stories')}</div></div>${practice.pane === 'practice' ? progress(d) : stories(d)}`, 'Save changes',
      (b, edit, draw) => {
        const d = practice.doc, i = Number(b.i), n = Number(b.n), h = d.howToUse[i], open = () => { practice.story = h?.id; };
        const run = {
          pane: () => { practice.pane = b.id; draw(); }, 'add-entry': () => edit(() => d.practiceBoard.entries.push({ id: F.uid('lb'), name: 'Student name', campus: d.practiceBoard.campus, group: 'both', week: 0, last: 0 })), 'del-entry': () => edit(() => d.practiceBoard.entries.splice(n, 1)),
          'add-slide': () => edit(() => { open(); h.slides.push({ title: 'New slide', text: '', card: 'assigned', image: '' }); }), 'del-slide': () => edit(() => { open(); h.slides.splice(n, 1); }), 'up-slide': () => edit(() => { open(); F.move(h.slides, n, -1); }), 'down-slide': () => edit(() => { open(); F.move(h.slides, n, 1); }),
          'up-story': () => edit(() => F.move(d.howToUse, i, -1)), 'down-story': () => edit(() => F.move(d.howToUse, i, 1)), 'del-story': () => { if (confirm(`Delete the ${h.title} story?`)) edit(() => d.howToUse.splice(i, 1)); },
          'add-story': () => edit(() => { const id = F.uid('story'); practice.story = id; d.howToUse.push({ id, title: 'New story', color: '#0B2A6B', target: '#/home', visible: true, image: '', slides: [{ title: 'New slide', text: '', card: 'assigned', image: '' }] }); }),
          'reset-stories': () => { if (confirm('Replace every story with the original eight?')) edit(() => { d.howToUse = F.clone(C.defaults.howToUse); }); },
        }[b.do];
        run?.();
      }, d => ({ ...d, practiceBoard: { ...d.practiceBoard, base: d.practiceBoard.base.filter(b => b.correct || b.incorrect) } }));
    content.addEventListener('toggle', event => { if (event.target.dataset.story) practice.story = event.target.open ? event.target.dataset.story : practice.story === event.target.dataset.story ? '' : practice.story; }, true);
  };

  /* ------------------------------------------------------ text & images */
  const design = { doc: null, dirty: false, pane: 'text', find: '', files: null };
  const groups = [...new Set(C.labelDefs.map(d => d[0]))];
  window.AdminDesign = function (content, kit) {
    const { api, toast } = kit;
    const pane = (id, label) => `<button type="button" class="${design.pane === id ? 'on' : ''}" aria-pressed="${design.pane === id}" data-do="pane" data-id="${id}">${label}</button>`;
    const key = k => k.replace('.', '__');
    const words = d => `<div class="toolbar"><div class="search-input"><input class="input" type="search" id="find-text" placeholder="Search text" value="${esc(design.find)}" aria-label="Search text"/></div></div><p class="page-note">Leave a box empty to use the original text. Put *stars* around the words to highlight.</p>
      ${groups.map(g => `<section class="card" data-group><div class="card-head"><h2>${esc(g)}</h2></div><div class="card-body form-stack">${C.labelDefs.filter(x => x[0] === g).map(([, k, text, long]) => `<div data-find="${esc(`${text} ${d.labels[key(k)] || ''}`.toLowerCase())}">${long ? F.area(k === 'legal.terms' ? 'Terms & Condition' : 'Privacy Policy', `labels.${key(k)}`, d.labels[key(k)], { rows: 5, max: 4000, ph: text }) : F.text(text, `labels.${key(k)}`, d.labels[key(k)], { max: 200, ph: text })}</div>`).join('')}</div></section>`).join('')}`;
    // Each card shows the picture students see now, so it is redrawn after an upload or a clear.
    design.changed = path => /^images\./.test(path);
    const pictures = d => `<p class="page-note">Upload your own picture for any part of the app. Clear it to bring the original back.</p><div class="art-grid">${C.artwork.map(([name, label, where]) => `<div class="card art"><div class="art-pic">${d.images[name] ? `<img src="${esc(d.images[name])}" alt=""/>` : name === 'avatar' || name === 'mentor' ? '<span>No photo</span>' : `<img src="/assets/art/${name}.webp" alt=""/>`}</div><b>${esc(label)}</b><small>${esc(where)}</small>${F.file('Your picture', `images.${name}`, d.images[name])}</div>`).join('')}</div>`;
    const files = () => {
      if (!design.files) return '<div class="card"><div class="card-body">Loading files…</div></div>';
      const free = design.files.filter(f => !f.used.length);
      return `<div class="toolbar"><b class="crumb">${design.files.length} file${design.files.length === 1 ? '' : 's'}, ${size(design.files.reduce((n, f) => n + f.size, 0))}</b><span class="spacer"></span>${free.length ? `<button type="button" class="btn btn-danger" data-do="clear-files">Delete ${free.length} unused file${free.length === 1 ? '' : 's'}</button>` : ''}</div>
        ${design.files.length ? `<div class="art-grid">${design.files.map(f => `<div class="card art"><div class="art-pic">${/\.(png|jpe?g|webp|gif)$/i.test(f.name) ? `<img src="${esc(f.url)}" alt="" loading="lazy"/>` : `<span>${esc(f.name.split('.').pop().toUpperCase())}</span>`}</div><b>${esc(f.name)}</b><small>${size(f.size)} · ${f.used.length ? `Used in ${esc(f.used.join(', '))}` : 'Not used'}</small><div class="row-tools"><a class="btn btn-ghost btn-sm" href="${esc(f.url)}" target="_blank" rel="noopener">Open</a><button type="button" class="btn btn-danger btn-sm" data-do="del-file" data-id="${esc(f.name)}" data-used="${f.used.length}">Delete</button></div></div>`).join('')}</div>` : '<div class="card"><div class="empty-state"><h3>No uploaded files</h3><p>Pictures, PDFs and videos you upload are listed here.</p></div></div>'}`;
    };
    const load = draw => api('/api/admin/uploads').then(r => { design.files = r.files; if (design.pane === 'files') draw(); }, e => toast(e.message, 'error'));
    design.ready = (root, draw) => {
      if (design.pane === 'files' && !design.files) load(draw);
      const find = root.querySelector('#find-text');
      if (!find) return;
      const filter = () => { design.find = find.value; const q = find.value.trim().toLowerCase(); root.querySelectorAll('[data-find]').forEach(el => { el.hidden = !el.dataset.find.includes(q); }); root.querySelectorAll('[data-group]').forEach(g => { g.hidden = !g.querySelector('[data-find]:not([hidden])'); }); };
      find.addEventListener('input', filter); if (design.find) filter();
    };
    const drop = async (names, draw) => { try { await api('/api/admin/uploads', { method: 'DELETE', body: JSON.stringify({ names }) }); toast(names.length === 1 ? 'File deleted' : `${names.length} files deleted`); design.files = null; draw(); } catch (e) { toast(e.message, 'error'); } };
    mount(content, kit, design, ws => ({ labels: Object.fromEntries(C.labelDefs.map(([, k]) => [key(k), ws.labels[k] || ''])), images: Object.fromEntries(C.artwork.map(([n]) => [n, ws.images[n] || ''])) }),
      d => `<div class="toolbar"><div class="seg-tabs">${pane('text', 'Text')}${pane('images', 'Images')}${pane('files', 'Uploaded files')}</div></div>${design.pane === 'text' ? words(d) : design.pane === 'images' ? pictures(d) : files()}`, 'Save changes',
      (b, edit, draw) => {
        if (b.do === 'pane') { design.pane = b.id; if (b.id === 'files') design.files = null; draw(); }
        if (b.do === 'del-file' && confirm(Number(b.used) ? 'This file is still used in the app. Delete it anyway?' : 'Delete this file?')) drop([b.id], draw);
        if (b.do === 'clear-files') { const names = design.files.filter(f => !f.used.length).map(f => f.name); if (confirm(`Delete ${names.length} unused files?`)) drop(names, draw); }
      }, d => ({ labels: Object.fromEntries(C.labelDefs.map(([, k]) => [k, d.labels[key(k)]])), images: d.images }));
  };
})();
