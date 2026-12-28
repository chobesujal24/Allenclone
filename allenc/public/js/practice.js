/* Custom Practice: progress, weekly target and leaderboard.
   Every count is the owner's starting number plus the questions this student answered here. */
'use strict';
(function (app) {
  const { state, view, esc, icon, label, picture, load, store, dayKey, shift, monday, subjects, profile, openSheet, closeSheet, toast } = app;
  const prev = app.tools;
  const ui = { week: 5, span: 'week', group: 'centre' };
  const RANK_ORDER = ['chem', 'math', 'phys'];
  const order = s => { const i = RANK_ORDER.findIndex(k => s.name.toLowerCase().includes(k)); return i < 0 ? 9 : i; };
  const BAR = [[/chem/i, '#e3a6f6'], [/math/i, '#7fe3f0'], [/phys/i, '#a9b8ff']];
  const short = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const percent = (part, all) => (all ? Math.round(part / all * 100) : 0);
  const target = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="6.600"/><circle cx="12" cy="12" r="2.200"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3"/></g></svg>';
  const bolt = '<svg viewBox="0 0 24 30" aria-hidden="true"><path d="M14.500 1 3 17h7l-3 12L21 11.500h-8L17 1z" fill="#2f86f6"/><path d="M14.500 1 3 17h4.500L17 1z" fill="#8cc2ff"/></svg>';
  const accuracy = n => `<span class="pct">${target}${n}%</span>`;

  /* ----------------------------------------------------------- numbers */
  function weeks() {
    const board = state.ui.practiceBoard, first = shift(monday(new Date()), -35), mine = load('attempts', []);
    return Array.from({ length: 6 }, (_, i) => {
      const from = shift(first, i * 7), to = shift(from, 6), a = dayKey(from), b = dayKey(to);
      const label = from.getMonth() === to.getMonth() ? `${from.getDate()} – ${short(to)}` : `${short(from)} – ${short(to)}`;
      return { label, done: (i < 5 ? board.weeks[i] : board.weekDone) + mine.filter(x => x.day >= a && x.day <= b).length };
    });
  }
  function totals() {
    const board = state.ui.practiceBoard, owner = new Map(state.ui.questions.map(q => [q.id, q.subjectId])), rows = new Map();
    subjects().forEach(s => rows.set(s.id, { subject: s, right: 0, wrong: 0 }));
    board.base.forEach(b => { const r = rows.get(b.subjectId); if (r) { r.right += b.correct; r.wrong += b.incorrect; } });
    load('attempts', []).forEach(x => { const r = rows.get(owner.get(x.id)); if (r) r[x.ok ? 'right' : 'wrong'] += 1; });
    return [...rows.values()].sort((a, b) => (b.right + b.wrong) - (a.right + a.wrong) || order(a.subject) - order(b.subject));
  }

  /* ------------------------------------------------------------- cards */
  function hero() {
    const rows = totals(), right = rows.reduce((n, r) => n + r.right, 0), wrong = rows.reduce((n, r) => n + r.wrong, 0), all = right + wrong;
    return `<section class="prog-hero"><div class="prog-top"><div><small>${esc(label('practice.total'))}</small><b><span data-count="${all}">${all}</span><i>Q.</i></b></div>${accuracy(percent(right, all))}</div>
      <div class="prog-bar" style="grid-template-columns:${right || (all ? 0.02 : 1)}fr ${wrong || (all ? 0.02 : 1)}fr"><i class="${right ? 'on' : ''}"></i><i></i></div>
      <div class="prog-key"><span><i class="on"></i><b>${right}</b>correct</span><span><b>${wrong}</b>incorrect<i></i></span></div><hr>
      <h2>${esc(label('practice.subjects'))}</h2><div class="prog-subs">${rows.map(({ subject, right: r, wrong: w }) => `<div><h3>${esc(subject.name)}</h3><p><span><b>${r}</b> / ${r + w} Qs.</span>${accuracy(percent(r, r + w))}</p><u><i style="transform:scaleX(${percent(r, r + w) / 100});background:${(BAR.find(([k]) => k.test(subject.name)) || [0, '#ffd48a'])[1]}"></i></u></div>`).join('')}</div></section>`;
  }
  function weekly() {
    const list = weeks(), goal = state.ui.goal, now = ui.week === 5, done = list[ui.week].done, left = Math.max(0, goal - done);
    const line = now ? (left ? `<b>${left} Qs.</b> ${esc(label('practice.left'))}` : esc(label('practice.done')))
      : done >= goal ? `<b>${done} Qs.</b> answered. Target completed` : `<b>${done} Qs.</b> answered of ${goal} that week`;
    return `<section class="prog-card" id="prog-week"><header><h2>${esc(label('practice.weekly'))}</h2><small>${esc(label('practice.weeks'))}</small></header>
      <div class="prog-weeks">${list.map((w, i) => `${i === 5 ? '<hr>' : ''}<button class="${i === ui.week ? 'on' : ''}" aria-pressed="${i === ui.week}" data-action="prog-week" data-index="${i}">${i === 5 ? 'This week' : `<i class="${w.done >= goal ? 'met' : ''}"></i>${w.label}`}</button>`).join('')}</div>
      <div class="prog-goal"><p>${bolt}<span>${line}</span></p><div role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.min(done, goal)}"><i style="transform:scaleX(${Math.min(1, done / goal)})"></i><span>${done}/${goal} Qs.</span></div></div></section>`;
  }
  function board() {
    const b = state.ui.practiceBoard, mine = load('boards', []), custom = mine.find(x => x.id === ui.group);
    if (b.rankStatus === 'hidden') return '';
    if (!custom && !['centre', 'batch'].includes(ui.group)) ui.group = 'centre';
    const list = weeks(), last = ui.span === 'last', you = { name: `${profile().name} (You)`, campus: ui.group === 'batch' ? '' : b.campus, qs: list[last ? 4 : 5].done, you: true };
    const others = custom ? [] : b.entries.filter(e => e.group === 'both' || e.group === ui.group).map(e => ({ name: e.name, campus: ui.group === 'batch' ? '' : e.campus, qs: last ? e.last : e.week }));
    const rows = [you, ...others].sort((x, y) => y.qs - x.qs || (y.you ? 1 : 0) - (x.you ? 1 : 0)).map((r, i) => ({ ...r, rank: i + 1 }));
    const shown = rows.slice(0, 10); if (!shown.some(r => r.you)) shown.push(rows.find(r => r.you));
    const waiting = b.rankStatus === 'calculating';
    const row = r => `<div class="prog-row ${r.you ? 'you' : ''}">${waiting ? app.waitMark : r.rank <= 3 ? `<img src="${esc(picture('medal-' + r.rank))}" alt="Rank ${r.rank}">` : `<b class="n">${r.rank}</b>`}<span><b>${esc(r.name)}</b>${waiting ? `<small class="wait">${esc(label('rank.calculating'))}</small>` : r.campus ? `<small>${esc(r.campus)}</small>` : ''}</span><em><b>${r.qs}</b> Qs</em></div>`;
    const pill = (id, text) => `<button class="${ui.group === id ? 'on' : ''}" aria-pressed="${ui.group === id}" data-action="prog-group" data-id="${esc(id)}">${esc(text)}</button>`;
    return `<section class="prog-card" id="prog-board"><header><h2>${esc(label('practice.board'))}</h2><div class="prog-span">${[['last', 'Last week'], ['week', 'This week']].map(([id, text]) => `<button class="${ui.span === id ? 'on' : ''}" aria-pressed="${ui.span === id}" data-action="prog-span" data-id="${id}">${text}</button>`).join('')}</div></header>
      <button class="prog-note" data-action="prog-info">${esc(label('practice.refresh'))}${icon('ic_info_circle_outlined')}</button>
      <div class="prog-groups">${pill('centre', 'My Centre')}${pill('batch', 'My Batch')}${mine.map(x => pill(x.id, x.name)).join('')}<button class="new" data-action="prog-create"><b>+</b> Create<sup>NEW</sup></button></div>
      ${(waiting ? [you] : shown).map(row).join('')}
      ${custom ? `<div class="prog-custom"><button data-action="refer">Invite friends</button><button data-action="prog-remove" data-id="${esc(custom.id)}">Remove leaderboard</button></div>` : ''}</section>`;
  }
  function screen() {
    const b = state.ui.practiceBoard;
    return `<div class="prog"><header class="prog-head"><button class="prog-back" data-back="#/home" aria-label="Back">${icon('ui-back')}</button><div><h1>${esc(state.ui.tools.find(t => t.id === 'practice')?.title || 'Custom Practice')}</h1><p>${esc(label('practice.subtitle'))}</p></div></header>
      ${hero()}${weekly()}${board()}
      <footer class="prog-foot"><button data-go="#/practice-set">${esc(label('practice.cta'))}${icon('ic_arrow_right')}</button>${b.showLive ? `<p><i></i><b>${b.liveCount}</b> ${esc(label('practice.live'))}</p>` : ''}</footer></div>`;
  }
  /** Counts up once when the screen opens. The final number is already in the page. */
  function countUp(el) {
    const end = Number(el.dataset.count), start = performance.now();
    if (!end || app.calm()) return;
    (function step(now) { const t = Math.min(1, (now - start) / 620); el.textContent = Math.round(end * (1 - (1 - t) ** 3)); if (t < 1 && el.isConnected) requestAnimationFrame(step); })(start);
  }
  const redraw = (id, html) => { const x = view.querySelector(id), y = x?.querySelector('.prog-weeks')?.scrollLeft; if (!x) return; x.outerHTML = html; const w = view.querySelector(`${id} .prog-weeks`); if (w) w.scrollLeft = y; };

  /* ------------------------------------------------------- rank status */
  app.waitMark = '<span class="wait-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10M7 21h10M8 3v3.500c0 2.600 4 3.900 4 5.500s-4 2.900-4 5.500V21M16 3v3.500c0 2.600-4 3.900-4 5.500s4 2.900 4 5.500V21"/></svg></span>';

  app.tools = {
    ...prev,
    screen(id, key, params) {
      if (id === 'practice') return screen();
      if (id === 'practice-set') return prev.screen('practice', key, params).replace('data-back="#/home"', 'data-back="#/practice"');
      return prev.screen(id, key, params);
    },
    bind() {
      prev.bind();
      const strip = view.querySelector('.prog-weeks');
      if (!strip) return;
      strip.scrollLeft = strip.scrollWidth;
      countUp(view.querySelector('[data-count]'));
    },
    async handle(action, btn) {
      const d = btn.dataset;
      switch (action) {
        case 'prog-week': ui.week = Number(d.index); return redraw('#prog-week', weekly());
        case 'prog-span': ui.span = d.id; return redraw('#prog-board', board());
        case 'prog-group': ui.group = d.id; return redraw('#prog-board', board());
        case 'prog-info': return openSheet(label('practice.board'), `<p class="copy">${esc(label('practice.refreshInfo'))}</p><button class="primary" data-action="close">Got it</button>`);
        case 'prog-remove': store('boards', load('boards', []).filter(x => x.id !== d.id)); ui.group = 'centre'; return redraw('#prog-board', board());
        case 'prog-create': {
          openSheet('Create leaderboard', '<form class="sheet-form"><p class="copy">Name a leaderboard for your study group. It is kept on this device.</p><label>Name<input class="input" name="name" maxlength="24" placeholder="JEE 2027 squad" required></label><button class="primary" type="submit">Create</button></form>');
          document.querySelector('#sheet form').onsubmit = event => {
            event.preventDefault();
            const name = String(new FormData(event.target).get('name')).trim(), list = load('boards', []);
            if (!name) return;
            if (list.length >= 5) return toast('You can keep up to 5 leaderboards.');
            ui.group = `own_${Date.now().toString(36)}`;
            store('boards', [...list, { id: ui.group, name }]);
            closeSheet(); redraw('#prog-board', board()); toast('Leaderboard created');
          };
          return;
        }
        default: return prev.handle(action, btn);
      }
    },
  };
})(window.StudyApp);
