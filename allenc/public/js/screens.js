/* Home extras, Study, Tests, results, Break, profile details and notices.
   Sizes in screens.css are measured from the 720px reference screenshots (16px = 1rem).
   Wraps app.tools; everything shown here comes from the owner's settings, the library or
   this student's own activity. */
'use strict';
(function (app) {
  const { state, view, esc, label: L, rich, picture, icon, subjectMark, toast, openSheet, closeSheet, load, store, course, subjects, lectures, subjectName, profile, range, post } = app;
  const prev = app.tools;
  const ui = { wn: false, homeTab: '', testTab: 'past', status: 'all', mode: 'all', resTab: 'overview', improve: '', subj: 0, chapOpen: true, search: null, help: 0 };
  const art = (name, cls = '') => `<img class="${cls}" src="${esc(picture(name))}" alt="" draggable="false"/>`;
  const catalog = () => state.ui.testsCatalog || [];
  const find = id => catalog().find(t => t.id === id);
  const chapterOf = id => state.content.chapters.find(c => c.id === id);
  const tone = name => /chem/i.test(name) ? 'chemistry' : /math/i.test(name) ? 'maths' : /phys/i.test(name) ? 'physics' : 'other';
  const chev = (cls = '') => icon('ic_chevron_left', 'next ' + cls);
  const link = (label, attr) => `<button class="blue-link" ${attr}>${label}</button>`;
  const heading = (title, right = '', cls = '') => `<div class="sec-head ${cls}"><h2>${title}</h2>${right}</div>`;
  const sheetText = (title, text, button = '<button class="primary" data-action="close">Got it</button>') => openSheet(title, `<p class="copy">${esc(text)}</p>${button}`);
  const brush = (color, cls = '') => `<svg class="brush ${cls}" preserveAspectRatio="none" viewBox="0 0 88 9" aria-hidden="true"><path d="M1 7.2C25 3.4 60 1.6 84 2.2q3 .4.4 2.6" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round"/></svg>`;
  const tile = (img, label, go) => `<button class="qa" data-go="${go}"><span class="qa-tile"><span class="qa-face">${img}</span></span><span class="qa-label">${label}</span></button>`;
  const spriteArt = id => `<span class="qa-art" style="--art:${window.AllenCatalog.toolArt[id]}"></span>`;

  /* ------------------------------------------------------------- Home */
  // WHAT'S NEW: a 17 s, three-scene showcase, placed and timed from the reference frames
  // (1rem = 16 px of the 720 px capture; keyframes in screens.css). The clock survives
  // re-renders, so the loop never jumps back mid-scene.
  let wnStart = 0;
  const wnClock = () => wnStart ? ((performance.now() - wnStart) / 1000) % 17 : 0;
  const HAND = '<svg class="wn-hand" viewBox="0 0 188 212"><path d="M25 26C22 13 29 3 41 3C52 3 58 9 61 19L71 58C75 51 95 49 103 64C108 55 130 54 136 68C141 61 160 60 167 76C172 95 184 125 184 148C184 185 158 208 124 208C104 208 86 200 70 186L12 138C2 130 1 118 8 110C14 103 24 103 32 108L51 121Z"/></svg>';
  const ROUTE = '<svg class="guided-ico" viewBox="0 0 24 24"><path d="M17 5H9a3.5 3.5 0 0 0 0 7h6a3.5 3.5 0 0 1 0 7H7"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/></svg>';
  const ARCS = '<svg class="wn-arcs" viewBox="-118.5 -118.5 237 237"><path class="comet" d="M-121-45Q-117.6-69.900-97.500-81.600M121 45Q117.600 69.900 97.500 81.600"/><path class="thin" d="M-25-91Q32-96 68-63M25 91Q-32 96-68 63"/><path class="thin p" d="M110 12Q113 58 80 89"/><circle cx="-120" cy="-73" r="2.800"/><circle cx="68" cy="-63" r="2.800"/><circle cx="134" cy="46" r="2.200"/></svg>';
  const wnRow = (n, ico, label) => `<span class="wn-row r${n}">${ico ? icon(ico) : ROUTE}<b>${label}</b>${n === 1 ? `<em>${icon('ic_check')}</em>` : ''}</span>`;
  const cross = '<em class="no"><svg viewBox="0 0 10 10"><path d="m3 3 4 4m0-4-4 4"/></svg></em>';
  const tick = '<em class="yes"><svg viewBox="0 0 10 10"><path d="m2.700 5.200 1.600 1.600 3-3.400"/></svg></em>';
  const whatsNewDrawer = () => {
    if (ui.wn && !wnStart) wnStart = performance.now();
    const kicker = L('home.newKicker');
    return `<div class="wn ${ui.wn ? 'open live' : ''}" id="wn-drawer" style="--w:${wnClock().toFixed(2)}s"><div class="wn-clip"><div class="wn-body">
      <button class="wn-close" data-action="wn-close" aria-label="Close">${icon('ui-close')}</button>
      <div class="wn-stage">
        <div class="wn-window" aria-hidden="true">
          <span class="wn-orb">${ARCS}</span>
          <span class="wn-diamond">${app.mascot('still')}<i></i><i></i><i></i><i></i></span>
          <p class="wn-head hb">Choose how Allie explains</p>
          <div class="wn-composer"><span>Type, scan or speak your doubt</span><i class="cam2">${icon('ic_camera_filled')}</i><i class="mode2">${icon('ic_detailed_mode')}Detailed</i>${icon('ic_mic', 'mic2')}<i class="send2">${icon('ic_send_filled')}</i></div>
          <div class="wn-sheet"><i class="grab"></i>${wnRow(1, 'ic_detailed_mode', 'Detailed')}${wnRow(2, 'ic_short_mode', 'Short')}<i class="rule"></i>${wnRow(3, '', 'Guided')}</div>
          ${HAND}
          <p class="wn-head hc">Review tests smarter with Allie</p>
          <div class="wn-ques"><p>Ques 1 ${cross}</p><i class="l1"></i><i class="l2"></i><span class="a">A${cross}</span><span class="b">B</span><span class="c">C</span><span class="d">D${tick}</span></div>
          <div class="wn-explain"><i></i><i></i><i></i><i></i><i></i></div>
          <p class="wn-bubble">See where you went wrong</p>
          <span class="wn-buddy">${app.mascot('still')}<i></i><i></i><i></i></span>
        </div>
        <p class="wn-intro" style="--n:${Math.max(8, kicker.length)}">${esc(kicker)}</p>
        <h2 class="wn-title">${esc(L('home.newTitle'))}</h2>
      </div>
      <button class="wn-cta" data-action="wn-try">${esc(L('home.newButton'))} ${icon('ic_arrow_right')}</button></div></div></div>`;
  };
  /** Opens and closes the drawer with transforms only: the page takes its final layout
      once, then slides as a single layer from where it was. */
  let wnMoves = [];
  function slideDrawer(open) {
    const drawer = view.querySelector('#wn-drawer'), body = drawer.querySelector('.wn-body'), stage = drawer.querySelector('.wn-window'), page = drawer.parentElement;
    wnMoves.forEach(move => move.cancel()); wnMoves = [];
    drawer.querySelector('.wn-ghost')?.remove();
    // The pill's row comes and goes with the drawer, so follow the course row below it.
    const course = page.querySelector('.home-head .course') || page.querySelector('.home-head'), pill = page.querySelector('.home-head .news-row');
    const from = course.getBoundingClientRect().top, pillBox = pill?.getBoundingClientRect(), top = window.scrollY;
    const moving = Boolean(body.animate) && !app.calm();
    drawer.classList.remove('closing', 'opening');
    drawer.classList.toggle('open', open);
    if (!moving) return Promise.resolve();
    // Scenes start at 1.1 s: leave them out until the slide is over, then join the clock.
    drawer.classList.add(open ? 'opening' : 'closing');
    const gap = from - course.getBoundingClientRect().top;
    // Closing at the very end of a page leaves it shorter than the scroll position, and the
    // browser pulls the page down by this much. The page glides through it; what is pinned
    // to the screen (the docked panel, the course row) sits it out.
    const pulled = top - window.scrollY;
    if (open && pillBox?.bottom > 0) {
      // The pill stays until the blue panel has slid over it.
      const ghost = pill.cloneNode(true);
      ghost.classList.add('wn-ghost'); ghost.inert = true; ghost.setAttribute('aria-hidden', 'true');
      ghost.style.top = `${pillBox.top - from + course.offsetTop - page.offsetTop}px`;
      page.querySelector('.home-head').appendChild(ghost);
    }
    const timing = { duration: open ? 380 : 300, easing: 'cubic-bezier(.22,1,.36,1)' };
    // The panel starts as the thin blue line across the pill, its content anchored to the
    // bottom. It sits inside the moving page, hence the "- gap".
    const line = { transform: `translateY(calc(-100% + 3rem - ${gap * (open ? 1 : 0)}px))`, clipPath: 'inset(calc(100% - .15rem) 2rem 0 2rem round .2rem)' };
    const full = { transform: open ? 'none' : `translateY(${-gap}px)`, clipPath: 'inset(0 0 0 0 round 0 0 2.4rem 2.4rem)' };
    wnMoves = [page.animate([{ transform: `translateY(${gap - pulled}px)` }, { transform: 'none' }], timing), body.animate(open ? [line, full] : [full, line], timing)];
    if (pulled) for (const pinned of [drawer, page.querySelector('.home-head')]) wnMoves.push(pinned.animate([{ transform: `translateY(${pulled}px)` }, { transform: 'none' }], timing));
    return Promise.all(wnMoves.map(move => move.finished)).then(() => {
      if (open) stage.style.setProperty('--w', `${wnClock().toFixed(3)}s`);
      drawer.classList.remove('closing', 'opening');
      view.querySelector('.wn-ghost')?.remove();
    }, () => {});
  }
  const meta = t => `<div class="test-meta"><span>${icon('ic_calendar_stroked')}${esc(t.dateLabel)}</span><i></i><span>${icon('ic_clock')}${esc(t.durationMin)} Min</span><i></i><span>${icon('ic_test_mode')}${esc(t.mode)}</span></div>`;
  const windowLine = t => t.status === 'upcoming' && t.testWindow ? `<p class="test-window">Test Window ${esc(t.testWindow)}</p>` : '';
  const syllabus = t => `<button class="syllabus" data-action="test-syllabus" data-id="${esc(t.id)}">${icon('ic_view_syllabus')}${esc(L('tests.syllabus'))}</button>`;
  const buttons = t => t.status === 'upcoming' ? '' : `<div class="test-btns"><button data-action="test-again" data-id="${esc(t.id)}">${esc(L('tests.again'))}</button><button class="fill" data-go="#/${t.status === 'missed' ? 'test-missed' : 'test-result'}/${esc(t.id)}">${esc(L('tests.result'))}</button></div>`;
  const strip = t => t.status === 'upcoming' ? `<div class="strip soon">${esc(L('tests.upcomingStrip'))}</div>` : t.status === 'attempted' && !t.resultsOut ? `<div class="strip waiting">${esc(L('tests.waiting'))}</div>` : t.resultsOut ? `<div class="strip">${esc(t.stripText || L('tests.strip'))}</div>` : '';
  function yourTestsWidget(plain) {
    // Home opens on the tab the owner picked; the Tests tab opens on past tests.
    const tab = plain ? ui.testTab : ui.homeTab || state.ui.homeTestTab || 'upcoming';
    const rows = catalog().filter(t => tab === 'upcoming' ? t.status === 'upcoming' : tab === 'missed' ? t.status === 'missed' : t.status !== 'upcoming');
    const none = L({ upcoming: 'tests.noneUpcoming', past: 'tests.nonePast', missed: 'tests.noneMissed' }[tab]);
    return `<section class="your-tests ${plain ? 'first' : ''}">${heading(esc(L('tests.title')), link(esc(L('tests.all')), 'data-go="#/your-tests"'), 'big')}
      <div class="seg tabs" role="tablist">${['upcoming', 'past', 'missed'].map(id => `<button class="seg-btn ${tab === id ? 'active' : ''}" role="tab" aria-selected="${tab === id}" data-action="home-test-tab" data-tab="${id}">${esc(L('tests.' + id))}</button>`).join('')}</div>
      ${rows.length ? `<div class="hscroll test-scroll">${rows.map(t => `<article class="test-card${t.status === 'upcoming' ? ' upcoming' : ''}">${strip(t)}<div class="test-in"><h3>${esc(t.title)}</h3>${meta(t)}${windowLine(t)}<div class="grow"></div>${syllabus(t)}${buttons(t)}</div></article>`).join('')}</div>`
      : `<div class="no-tests">${art('no-tests')}<b>${esc(none)}</b><p>${esc(L('tests.noneNote'))}</p></div>`}</section>`;
  }
  const HOW_ART = { homework: 1, practice: 1, improvement: 1, flashcards: 1, doubts: 1 };
  const HOW_ICON = { tests: ['ic_test_selected', '#1d4ed8', '#7ab4ff'], break: ['ic_break_filled', '#92600a', '#ffd166'], library: ['ic_book_filled', '#4c1d95', '#b79cff'] };
  const howToUseSection = () => `<section class="how">${heading(esc(L('home.how')), '', 'big')}<div class="hscroll how-row">${(state.ui.howToUse || []).filter(h => h.visible).map(h => `<button data-action="htu-open" data-id="${esc(h.id)}">${h.image ? `<img class="how-photo" src="${esc(h.image)}" alt="">` : HOW_ART[h.id] ? art('how-' + h.id)
    : `<span class="how-made" style="--a:${HOW_ICON[h.id]?.[1] || h.color};--b:${HOW_ICON[h.id]?.[2] || '#fff'}">${icon(HOW_ICON[h.id]?.[0] || 'ic_book')}</span>`}<span>${esc(h.title).replace(' ', '<br>')}</span></button>`).join('')}</div></section>`;
  function promoBannersSection() {
    const r = state.ui.referral, t = state.ui.tabletPromo;
    // "₹1000 amazon voucher" prints its amount large and the rest small.
    const prize = text => { const m = /^(\S*\d\S*(?:\s+off)?)\s+(.+)$/i.exec(text); return m ? `<b>${esc(m[1])}</b><i>${esc(m[2])}</i>` : `<b class="text">${esc(text)}</b>`; };
    return `<section class="promos"><button class="refer" data-action="refer">${art('refer-students', 'duo')}<h3>${esc(r.headline)}</h3><em>${esc(r.ribbon)}</em><span class="prize">${art('refer-gift')}<span><small>You win</small>${prize(r.youWin)}</span><u>+</u><span><small>They win</small>${prize(r.theyWin)}</span></span></button>
      <div class="tablet"><div class="tablet-top"><span class="wordmark" role="img" aria-label="ALLEN"></span><i></i><b>Learning Tablet</b></div>
        <div class="tablet-row"><h3>${esc(t.subtitle).replace(/\. /g, '.<br>')}</h3><div class="tablet-dev" aria-hidden="true"><div><span class="wordmark"></span><b>Today’s classes</b><i></i><i></i><i></i></div></div></div>
        <ul>${t.features.map((f, i) => `<li>${icon(['ic_teacher_profile_placeholder', 'ic_thunder_filled', 'ic_tick_circle', 'ic_watch'][i] || 'ic_check')}${esc(f)}</li>`).join('')}</ul>
        <button data-action="tablet-info">${esc(t.cta)} ${icon('ic_arrow_right')}</button></div></section>`;
  }

  /* ------------------------------------------------------------ Study */
  const clock = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const recentFor = id => (state.ui.ongoingTopics || []).filter(o => o.subjectId === id).map(o => state.content.chapters.find(c => c.subjectId === id && c.title.toLowerCase() === o.title.toLowerCase())).filter(Boolean);
  function isDone(c) {
    const rows = lectures().filter(l => l.chapterId === c.id);
    return (state.ui.completedChapters || []).includes(c.id) || (rows.length > 0 && rows.every(l => app.watched(l.id)));
  }
  function results(q) {
    q = q.trim().toLowerCase();
    if (!q) return '';
    const ids = new Set(subjects().map(s => s.id));
    const name = id => subjects().find(s => s.id === id)?.name || '';
    const rows = [...state.content.chapters.filter(c => ids.has(c.subjectId) && c.title.toLowerCase().includes(q)).slice(0, 12).map(c => [`#/chapter/${c.id}`, c.title, `${name(c.subjectId)} · Chapter`]),
      ...lectures().filter(l => [l.title, l.faculty, subjectName(l)].join(' ').toLowerCase().includes(q)).slice(0, 12).map(l => [`#/class/${l.id}`, l.title, `${subjectName(l)} · ${range(l) || 'Lecture'}`])];
    return rows.length ? `<div class="group">${rows.map(([go, a, b]) => `<button class="topic" data-go="${esc(go)}"><span><b>${esc(a)}</b><small>${esc(b)}</small></span>${chev()}</button>`).join('')}</div>` : app.empty('No matching chapters or videos.');
  }
  function studyHome() {
    const order = ['chemistry', 'maths', 'physics'], list = subjects().slice().sort((a, b) => (order.indexOf(tone(a.name)) + 9) % 9 - (order.indexOf(tone(b.name)) + 9) % 9);
    const shown = list.filter(s => order.includes(tone(s.name))).concat(list.filter(s => !order.includes(tone(s.name))));
    const ongoing = (state.ui.ongoingTopics || []).filter(o => subjects().some(s => s.id === o.subjectId));
    const video = l => ['mp4', 'hls', 'youtube'].includes(l.sourceType);
    const vids = lectures().filter(l => video(l) && !app.watched(l.id)).sort((a, b) => String(state.progress[b.id]?.updatedAt || '').localeCompare(String(state.progress[a.id]?.updatedAt || '')) || ['maths', 'chemistry', 'physics', 'other'].indexOf(tone(subjectName(a))) - ['maths', 'chemistry', 'physics', 'other'].indexOf(tone(subjectName(b)))).slice(0, 10);
    const book = s => { const t = tone(s.name), exact = t !== 'other' && s.name.toLowerCase() === t; return `<button class="book ${exact ? '' : 'made'}" style="--c:${esc(s.color)}" data-go="#/subject/${esc(s.id)}" aria-label="${esc(s.name)}">${exact ? art('book-' + t) : `${subjectMark(s)}<b>${esc(s.name)}</b>`}</button>`; };
    return `<section class="study"><label class="big-search">${icon('ic_search_normal')}<input type="search" id="study-search" placeholder="${esc(L('study.search'))}" aria-label="${esc(L('study.search'))}"></label><div id="study-results"></div>
      <div id="study-main">${ongoing.length ? `<h2 class="t">${lastWord(L('study.ongoing'), brush('#c9a227'))}</h2><div class="group">${ongoing.map(o => { const c = recentFor(o.subjectId).find(x => x.title.toLowerCase() === o.title.toLowerCase()); return `<button class="topic" data-go="${c ? '#/chapter/' + esc(c.id) : '#/subject/' + esc(o.subjectId)}"><span><b>${esc(o.title)}</b><small>${esc(subjects().find(s => s.id === o.subjectId)?.name || o.subject)}</small></span>${chev()}</button>`; }).join('')}</div>` : ''}
      <h2 class="t browse-t">${esc(L('study.browse'))}</h2><div class="tray ${shown.length > 3 ? 'many' : ''}">${shown.map(book).join('')}</div>
      ${vids.length ? `<div class="continue"><h2>${esc(L('study.continue'))}<sup><svg viewBox="0 0 20 20"><path d="M6 1c.5 4 1.500 5 5 5.500C7.500 7 6.500 8 6 12c-.5-4-1.500-5-5-5.500C4.500 6 5.500 5 6 1ZM15 8c.3 3 1 3.700 4 4-3 .3-3.700 1-4 4-.3-3-1-3.700-4-4 3-.3 3.700-1 4-4ZM16 0c.2 2 .7 2.500 2.500 2.700C16.700 3 16.200 3.500 16 5.500c-.2-2-.7-2.500-2.500-2.800C15.300 2.500 15.800 2 16 0Z" fill="currentColor"/></svg></sup>${brush('#c9a227')}</h2><small>${esc(L('study.videos'))}</small><div class="hscroll">${vids.map(l => { const p = state.progress[l.id] || {}; const src = app.resource(l.thumbnail);
        return `<button class="vid ${tone(subjectName(l))}" data-go="#/class/${esc(l.id)}"><span class="vid-img">${src ? `<img src="${esc(src)}" alt="">` : subjectMark(subjects().find(s => s.id === l.subjectId))}</span><b>${esc(l.title)}</b><span class="vid-meta"><i>${clock(p.seconds || 0)}/${clock((l.durationMin || 0) * 60)}</i><span>${esc(chapterOf(l.chapterId)?.title || subjectName(l))}</span></span></button>`; }).join('')}</div></div>` : ''}
      <h2 class="t">${esc(L('study.practice'))}</h2><div class="qa-grid">${tile(art('mock-tests', 'mock'), 'Mock Tests', '#/tests')}${tile(spriteArt('improvement'), 'Improvement Book', '#/improvement')}${tile(spriteArt('practice'), 'Custom Practice', '#/practice')}</div>
      <h2 class="t">${esc(L('study.revise'))}</h2><div class="qa-grid">${tile(spriteArt('notes'), 'Revision Notes', '#/notes')}${tile(spriteArt('flashcards'), 'Flashcards', '#/flashcards')}</div></div></section>`;
  }
  function subjectPage(id) {
    const s = subjects().find(x => x.id === id);
    if (!s) return `${app.header('Subjects', '#/study')}${app.empty('This subject isn’t in your current course.')}`;
    const chapters = state.content.chapters.filter(c => c.subjectId === id), done = chapters.filter(isDone), recent = recentFor(id).filter(c => !done.includes(c))[0], just = done[done.length - 1];
    const other = lectures().filter(l => l.subjectId === id && !chapters.some(c => c.id === l.chapterId));
    const grade = `Class ${esc(course().grade.replace(/(st|nd|rd|th)$/i, ''))}`;
    const pin = (c, label, cls) => `<button class="pin" data-go="#/chapter/${esc(c.id)}"><span><b>${esc(c.title)}</b><small class="${cls}">${label}</small></span>${chev()}</button>`;
    return `<div class="subject-page ${tone(s.name)}" style="--accent:${esc(s.color)}"><header class="subject-bar"><button class="icon-button" data-back="#/study" aria-label="Back">${icon('ui-back')}</button><div class="mini"><b>${esc(s.name)}</b><small>${grade}</small></div><button class="icon-button find" data-action="chap-search" aria-label="Search chapters">${icon('ic_search_normal')}</button></header>
      <div class="subject-hero"><i class="lines" aria-hidden="true"></i><h1>${esc(s.name)}<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M16 2c1 9 4 12 14 14-10 2-13 5-14 14-1-9-4-12-14-14C12 14 15 11 16 2Z"/><path d="M31 24c.5 4 2 5.500 6 6-4 .5-5.500 2-6 6-.5-4-2-5.500-6-6 4-.5 5.500-2 6-6Z"/></svg></h1><p>${grade}</p></div>
      ${ui.search !== null ? `<label class="big-search in-page">${icon('ic_search_normal')}<input type="search" id="chap-search" placeholder="Search ${esc(s.name)} chapters" value="${esc(ui.search)}" aria-label="Search chapters"></label>` : ''}
      <div class="subject-body">${(recent || just) ? `<div class="group flat">${recent ? pin(recent, 'Recent Topic', 'amber') : ''}${just ? pin(just, 'Just Completed', 'green') : ''}</div>` : ''}
        <div class="group flat"><button class="acc" data-action="chap-acc" aria-expanded="${ui.chapOpen}"><span><b>All Chapters</b><small>${chapters.length} chapters${done.length ? ` <i>•</i> <em>${done.length} Completed</em>` : ''}</small></span>${icon('ic_chevron_left', 'turn')}</button>
          <div class="acc-body"><div>${chapters.length ? chapters.map(c => `<button class="chap" data-title="${esc(c.title.toLowerCase())}" data-go="#/chapter/${esc(c.id)}"><span><b>${esc(c.title)}</b>${c === recent ? '<small class="amber">Recent Topic</small>' : ''}</span>${done.includes(c) ? `<i class="tick" role="img" aria-label="Completed">${icon('ic_check')}</i>` : ''}</button>`).join('') : app.empty('No chapters published yet.')}</div></div></div>
        ${other.length ? `<div class="group flat"><div class="acc"><span><b>Classes</b><small>${other.length} scheduled</small></span></div>${other.map(l => `<button class="chap" data-go="#/class/${esc(l.id)}"><span><b>${esc(l.title)}</b><small>${esc(when(l))}</small></span>${chev()}</button>`).join('')}</div>` : ''}</div></div>`;
  }
  const when = l => { const d = app.when(l); return [d && d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), range(l)].filter(Boolean).join(' · '); };
  const chapterRows = list => `<div class="group flat">${list.map(l => { const p = state.progress[l.id]; return `<button class="chap" data-go="#/class/${esc(l.id)}"><span><b>${esc(l.title)}</b><small>${esc([l.faculty, app.watched(l.id) ? 'Completed' : p?.percent ? p.percent + '% watched' : range(l)].filter(Boolean).join(' · '))}</small></span>${app.watched(l.id) ? `<i class="tick">${icon('ic_check')}</i>` : chev()}</button>`; }).join('')}</div>`;
  function chapterPage(id) {
    const c = chapterOf(id), s = c && subjects().find(x => x.id === c.subjectId);
    if (!s) return `${app.header('Chapter', '#/study')}${app.empty('This chapter is no longer available.')}`;
    const rows = lectures().filter(l => l.chapterId === id), others = rows.length ? [] : lectures().filter(l => l.subjectId === s.id).slice(0, 4), qs = state.ui.questions.filter(q => q.subjectId === s.id).length;
    return `${app.header(c.title, '#/subject/' + esc(s.id))}<section class="body-block tool-page">${c.description ? `<p class="copy">${esc(c.description)}</p>` : ''}
      ${rows.length ? chapterRows(rows) : `<div class="empty-box">${app.empty('Lessons for this chapter haven’t been added yet.')}</div>` + (others.length ? `<h2>More ${esc(s.name)} lessons</h2>${chapterRows(others)}` : '')}
      <div class="button-grid">${qs ? `<button class="secondary" data-action="chap-practice" data-id="${esc(s.id)}">Practise ${esc(s.name)}</button>` : ''}<button class="secondary" data-go="#/doubts">Ask Allie</button></div></section>`;
  }

  /* ------------------------------------------------------------ Tests */
  function improvement() {
    const wrong = new Set(load('mistakes', [])), ever = new Set(load('attempts', []).filter(a => !a.ok).map(a => a.id).concat([...wrong]));
    const bank = state.ui.questions, first = bank.find(q => wrong.has(q.id)) || bank.find(q => ever.has(q.id)), s = first && state.content.subjects.find(x => x.id === first.subjectId);
    // The owner's starting numbers are added to the student's own missed questions.
    const base = state.ui.improvementCard, total = base.total + ever.size, fixed = Math.min(total, base.resolved + ever.size - wrong.size);
    return `<button class="improve-book" data-go="#/improvement"><span class="top">${!s || tone(s.name) === 'maths' ? art('set-square') : `<span class="mark" style="--c:${esc(s.color)}">${subjectMark(s)}</span>`}<b>${s ? esc(s.name) : base.total && base.title ? esc(base.title) : 'No mistakes yet'}</b><i>${icon('ic_arrow_right')}</i></span>
      <span class="bar"><i style="width:${total ? fixed / total * 100 : 0}%"></i></span><span class="cap">${total ? `<b>${fixed}/${total}</b> Mistakes resolved` : 'Questions you miss in practice collect here'}</span></button>`;
  }
  function testsHome() {
    const last = catalog().find(t => t.status === 'attempted' && t.resultsOut), on = state.ui.testSections;
    return `<section class="tests-home">${yourTestsWidget(true)}
      ${on.report ? `<button class="report" ${last ? `data-go="#/test-result/${esc(last.id)}"` : 'data-go="#/your-tests"'}><span class="flag">NEW</span><span class="top"><svg viewBox="0 0 92 52" aria-hidden="true"><defs><linearGradient id="rep" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#1b7a45"/><stop offset="1" stop-color="#1b7a45" stop-opacity=".05"/></linearGradient></defs><path d="M0 52C2 40 14 38 26 36S46 22 58 10 78 2 92 1v51Z" fill="url(#rep)"/></svg><span><b>${esc(L('tests.report'))}</b><small>${esc(L('tests.reportSub'))}</small></span><i>${icon('ic_arrow_right')}</i></span><span class="foot">${rich(L('tests.reportFoot'))}</span></button>` : ''}
      ${on.mock ? `<h2 class="t mock-t">${esc(L('tests.mock')).replace(/\*([^*]+)\*/, (_, w) => `<span>${w}${brush('#3b8cf0')}</span>`)}</h2>
      <div class="mock3">${state.ui.mockExams.map(e => `<button class="exam" data-action="mock" data-exam="${esc(e)}"><b>${esc(e)}</b><i>${chev()}</i></button>`).join('')}</div>
      <div class="mock3 low">${[['Full Tests', 'ic_view_syllabus', 'full'], ['Part Tests', 'ic_major_test_outlined', 'part'], ['Subject Tests', 'ic_subject_outlined', 'subject']].map(([l, g, k]) => `<button data-action="mock" data-kind="${k}">${icon(g)}<b>${l}</b></button>`).join('')}</div>` : ''}
      ${on.improvement ? `${heading(esc(L('tests.improvement')), link('View All', 'data-go="#/improvement"'))}${improvement()}` : ''}
      ${on.pyq && state.ui.pyqPapers.length ? `${heading(esc(L('tests.pyq')), link('View All', 'data-go="#/pyq"'))}<div class="pyqs">${state.ui.pyqPapers.map((p, i) => `<button data-go="#/pyq-paper/${i}">${art('exam')}<b>${esc(p)}</b></button>`).join('')}</div>` : ''}</section>`;
  }
  /* PYQ zone. A previous-year paper is shown as the paper itself: its PDF, and the key when there
     is one. Questions the owner typed in with the same exam and year are an extra, and are counted. */
  const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const pyqFiles = name => (state.ui.pyqFiles || []).filter(f => sameName(f.paper, name));
  const pyqTyped = name => { const mine = new Set(subjects().map(s => s.id)); return state.ui.questions.filter(q => q.exam && mine.has(q.subjectId) && (!name || sameName(q.exam, name))); };
  const pyqTitle = () => state.ui.tools.find(t => t.id === 'pyq')?.title || 'PYQ zone';
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const fileHome = url => { if (/^\/(uploads|assets)\//.test(url)) return 'Saved in this app'; try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
  function pyqStatus(name) {
    const files = pyqFiles(name), pdfs = files.filter(f => f.kind !== 'link' && f.url).length, pages = files.some(f => f.kind === 'link' && f.url), typed = pyqTyped(name).length;
    return [pdfs && plural(pdfs, 'PDF'), pages && 'Official page', typed && plural(typed, 'practice question')].filter(Boolean).join(' · ');
  }
  function pyqHome() {
    const papers = state.ui.pyqPapers, typed = pyqTyped('').length;
    return `${app.header(esc(pyqTitle()), '#/tests')}<section class="body-block tool-page pyq-zone">
      <p class="pyq-lead">Each paper opens as the original question paper. A paper your course owner hasn’t added yet is marked.</p>
      ${papers.length ? `<div class="pyq-list">${papers.map((p, i) => { const s = pyqStatus(p); return `<button class="pyq-row ${s ? '' : 'none'}" data-go="#/pyq-paper/${i}">${art('exam')}<span><b>${esc(p)}</b><small>${s || 'Not added yet'}</small></span>${chev()}</button>`; }).join('')}</div>` : `<div class="empty-box">${app.empty('No previous-year papers have been added to this course.')}</div>`}
      ${typed ? `<div class="pyq-practice"><h2>Quick practice</h2><p>${plural(typed, 'question')} in your question bank ${typed === 1 ? 'is' : 'are'} marked with an exam and year. This is a short practice set, not a full paper.</p><button class="secondary" data-action="pyq-practice" data-paper="">Practise ${plural(typed, 'question')}</button></div>` : ''}</section>`;
  }
  function pyqPaper(key) {
    const name = /^\d+$/.test(key) ? state.ui.pyqPapers[Number(key)] : '';
    if (!name) return `${app.header('PYQ paper', '#/pyq')}<section class="body-block tool-page"><div class="empty-box">${app.empty('This paper is no longer in the list.')}</div></section>`;
    const files = pyqFiles(name), typed = pyqTyped(name).length;
    const row = f => `<button class="pyq-row" data-action="pyq-open" data-id="${esc(f.id)}">${icon(f.kind === 'link' ? 'ic_arrow_diagonal_top_right' : 'ic_document')}<span><b>${esc(f.title || (f.kind === 'key' ? 'Answer key' : 'Question paper'))}</b><small>${[f.kind === 'link' ? 'Web page' : 'PDF', f.url ? fileHome(f.url) : 'File not added yet'].filter(Boolean).map(esc).join(' · ')}</small></span>${chev()}</button>`;
    const group = (title, kind) => { const rows = files.filter(f => f.kind === kind); return rows.length ? `<h2 class="pyq-group">${title}</h2><div class="pyq-list">${rows.map(row).join('')}</div>` : ''; };
    return `${app.header(esc(name), '#/pyq')}<section class="body-block tool-page pyq-zone">
      ${files.length ? `${group('Question papers', 'paper')}${group('Answer keys and solutions', 'key')}${group('Official source', 'link')}<p class="pyq-lead">Files open in your browser or PDF viewer. Web addresses need an internet connection.</p>` : `<div class="pyq-none">${art('exam')}<h2>This paper hasn’t been added yet</h2><p>Your course owner can attach the question paper and its answer key as PDFs in Admin → Tests → PYQ files.</p></div>`}
      <h2 class="pyq-group">Practice questions</h2>
      ${typed ? `<div class="pyq-practice"><p>${plural(typed, 'question')} from this paper ${typed === 1 ? 'has' : 'have'} been typed in for practice.${files.length ? ' The PDF is the complete paper.' : ''}</p><button class="secondary" data-action="pyq-practice" data-paper="${esc(name)}">Practise ${plural(typed, 'question')}</button></div>` : '<p class="pyq-lead">No questions from this paper have been typed in for practice.</p>'}</section>`;
  }
  function testList() {
    const rows = catalog().filter(t => (ui.status === 'all' || t.status === ui.status) && (ui.mode === 'all' || t.mode.toLowerCase() === ui.mode)), mine = load('scores', []);
    const pick = (id, label, value, opts) => `<label class="drop"><span>${value === 'all' ? label : opts.find(o => o[0] === value)[1]}</span>${icon('ic_chevron_down')}<select id="${id}" aria-label="${label}"><option value="all">All</option>${opts.map(([v, l]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    return `<div class="list-head"><header><button class="round" data-back="#/tests" aria-label="Back">${icon('ui-back')}</button><h1>${esc(L('tests.title'))}</h1><button class="round" data-action="tests-help" aria-label="Help">${icon('ic_faqs')}</button></header>
      <div class="drops">${pick('f-status', 'Status', ui.status, [['attempted', 'Attempted'], ['missed', 'Missed'], ['upcoming', 'Upcoming']])}${pick('f-mode', 'Mode', ui.mode, [['offline', 'Offline'], ['online', 'Online']])}</div></div>
      <div class="test-list">${rows.length ? rows.map(t => t.status === 'upcoming' ? `<article class="test-card upcoming">${strip(t)}<div class="test-in"><h3>${esc(t.title)}</h3>${meta(t)}${windowLine(t)}${syllabus(t)}</div></article>` : `<article><div class="tl-top"><h3>${esc(t.title)}</h3>${syllabus(t)}</div>${meta(t)}${t.status === 'missed' ? `<span class="missed">${esc(L('tests.missedTag'))}</span>` : ''}${buttons(t)}</article>`).join('') : app.empty('No tests match these filters.')}
      ${mine.length ? `<h2 class="t">Mock tests on this device</h2><div class="group flat">${mine.map(m => `<div class="chap"><span><b>${esc(m.label || 'Mock test')}</b><small>${esc(m.date)}</small></span><b>${esc(m.score)}/${esc(m.count)}</b></div>`).join('')}</div>` : ''}</div>`;
  }
  const bar = t => `<header class="res-bar"><button class="icon-button" data-back="#/your-tests" aria-label="Back">${icon('ui-back')}</button><div><h1>${esc(t.title)}</h1><p>${esc(t.fullDate)}<i></i>${esc(t.mode)} Mode</p></div><button class="paper" data-action="paper">${esc(t.paperType)}${icon('ic_chevron_down')}</button></header>`;
  function missed(id) {
    const t = find(id);
    if (!t) return app.header('Your tests', '#/your-tests') + app.empty('This test is no longer available.');
    return `<div class="missed-page">${bar(t)}<div class="mid">${art('missed')}<h2>${esc(L('missed.title'))}</h2><p>${rich(L('missed.text'), 'em')}</p></div><button class="outline" data-action="solution" data-key="1" data-id="${esc(t.id)}">${esc(L('missed.button'))}</button></div>`;
  }
  /** A test that is scheduled, or whose marks the owner has not released yet. */
  function waiting(t) {
    const soon = t.status === 'upcoming', when = [t.time && new Date(`2000-01-01T${t.time}`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), `${t.durationMin} Min`].filter(Boolean).join(' · ');
    return `<div class="missed-page pending-page">${bar(t)}<div class="mid">${soon ? art('no-tests') : app.waitMark}<h2>${esc(soon ? `${t.title} is on ${t.dateLabel}` : L('result.pending'))}</h2><p>${esc(soon ? when : L('result.pendingNote'))}</p></div><button class="outline" data-action="test-syllabus" data-id="${esc(t.id)}">${esc(L('tests.syllabus'))}</button></div>`;
  }
  const lastWord = (text, line) => { const at = text.lastIndexOf(' '); return `${esc(text.slice(0, at + 1))}<span>${esc(text.slice(at + 1))}${line}</span>`; };
  /** Shown in place of every rank while the owner has set "Rank is being calculated". */
  const rankWait = (t, cls = '', note = true) => `<div class="rank-wait ${cls}" role="status">${app.waitMark}<span><b>${esc(t.rankMessage || L('rank.calculating'))}</b>${note ? `<small>${esc(L('rank.calculatingNote'))}</small>` : ''}</span></div>`;
  const rankArea = (t, ranks) => t.rankStatus === 'calculating' ? rankWait(t) : t.rankStatus === 'published' && ranks.length ? rankRow(ranks) : '';
  const ring = (score, max, avg) => `<div class="ring">${art('ring')}<b>${esc(score)}</b><i></i><b>${esc(max)}</b></div><p class="avg">${esc(L('result.average'))} : ${esc(avg)}</p>`;
  const rankRow = ranks => `<div class="ranks">${ranks.map(r => r.pending ? `<div class="pending"><small>${esc(r.label)}</small><p>${esc(L('rank.calculating'))}</p></div>` : `<div><small>${esc(r.label)}</small><p><b>${esc(r.rank)}${r.rankEnd && r.rankEnd !== r.rank ? `-${esc(r.rankEnd)}` : ''}</b> /${esc(r.total)}</p>${r.percentile ? `<span>${esc(r.percentile)} Percentile</span>` : ''}</div>`).join('')}</div><div class="pager">${ranks.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>`;
  const marks = (pct, s) => `<h2 class="t">${esc(L('result.summary'))}</h2><p class="sub">${esc(L('result.answered').replace('{n}', pct))}</p><div class="marks"><div class="ok"><small>${esc(L('result.correct'))}</small><b>${esc(s.correct)}</b><span>(+${esc(s.correctMarks)} marks)</span></div><div class="bad"><small>${esc(L('result.incorrect'))}</small><b>${esc(s.incorrect)}</b><span>(${esc(s.incorrectMarks)} marks)</span></div><div><small>${esc(L('result.unattempted'))}</small><b>${esc(s.unattempted)}</b></div></div>`;
  const total = t => (t.correct || 0) + (t.incorrect || 0) + (t.unattempted || 0);
  const topicItem = t => `<div class="tp"><div class="tp-head"><b>${esc(t.name)}</b><span><em class="${t.scored / t.max >= .4 ? 'good' : ''}">${esc(t.scored)}</em> /${esc(t.max)} marks</span></div><div class="tp-box"><div><b>${t.correct}/${total(t)}</b><small>Correct</small></div><div><b>${t.incorrect}/${total(t)}</b><small>Incorrect</small></div><div><b>${t.unattempted}/${total(t)}</b><small>Unattempted</small></div>${t.subtopics?.length ? `<button data-action="subtopics" data-name="${esc(t.name)}" data-list="${esc(t.subtopics.join('|'))}">View Sub-topics ${chev()}</button>` : ''}</div></div>`;
  const SHAPES = {
    teal: '<g transform="rotate(-30 118 80)"><rect x="62" y="60" width="120" height="38" rx="5" fill="#12e0df"/></g><circle cx="96" cy="34" r="17" fill="#1bcd8b"/><circle cx="112" cy="112" r="17" fill="#abe8f7"/>',
    purple: '<path d="M22 66l24 22M46 88l32-52M78 36l62 40M140 76l-4 66M136 142l64-28" stroke="#8a3fd0" stroke-width="7"/><path d="M22 66l24 22M138 90l-2 40" stroke="#40205c" stroke-width="8"/><circle cx="46" cy="88" r="13" fill="#a65fe0"/><circle cx="78" cy="36" r="23" fill="#4e2270"/><circle cx="142" cy="76" r="29" fill="#a266c8"/><circle cx="136" cy="134" r="13" fill="#40205c"/><path d="M41 88h10M71 36h14M78 29v14M135 78h14" stroke="#d9a9ff" stroke-width="3"/>',
    indigo: '<ellipse cx="96" cy="112" rx="60" ry="30" fill="#0f0b9a"/><ellipse cx="96" cy="102" rx="60" ry="30" fill="#1a10d8"/><path d="M78 92l44-26-20 32-26 12Z" fill="#4b43f0"/><ellipse cx="100" cy="82" rx="8" ry="5" fill="#0b0870"/>' };
  function subjectColumn(t, s) {
    const theme = SHAPES[s.theme] || s.theme === 'green' ? s.theme : 'indigo', ranks = s.ranks || (s.rank || s.percentile ? ['Test Rank', 'Center Rank', 'Test Center Rank', 'Campus Rank'].map(label => ({ label, rank: s.rank, total: s.total, percentile: s.percentile })) : []);
    const pct = s.accuracy ?? Math.round(s.correct / Math.max(1, total(s)) * 100);
    return `<div class="col"><div class="report-card ${theme}"><svg class="shapes" viewBox="0 0 200 160" aria-hidden="true">${SHAPES[theme] || ''}</svg><h2>${esc(s.label)} Report</h2>${ring(s.score, s.maxScore, s.classAvg)}${rankArea(t, ranks)}<button class="outline" data-action="solution" data-id="${esc(t.id)}" data-subject="${esc(s.id)}">View ${esc(s.label.toLowerCase())} solution</button></div>
      <div class="col-in">${marks(pct, s)}</div>${s.lowTopics?.length ? `<h2 class="t">${esc(L('result.low'))}</h2><p class="sub">${esc(L('result.lowNote'))}</p><div class="tps">${s.lowTopics.map(topicItem).join('')}</div>` : ''}
      ${s.remainingTopics?.length ? `<hr><h2 class="t">${esc(L('result.remaining'))}</h2><div class="tps">${s.remainingTopics.map(topicItem).join('')}</div>` : ''}</div>`;
  }
  const why = level => L('result.' + level.toLowerCase());
  function result(id) {
    const t = find(id);
    if (!t) return app.header('Your tests', '#/your-tests') + app.empty('This test is no longer available.');
    if (t.status === 'missed') return missed(id);
    if (t.status === 'upcoming' || !t.resultsOut) return waiting(t);
    const subs = t.subjects || [], imp = subs.find(s => s.id === ui.improve) || subs.find(s => s.id === 'physics') || subs[0];
    if (ui.subj >= subs.length) ui.subj = 0;
    let body;
    if (ui.resTab === 'subjects') body = subs.length ? `<div class="sub-tabs"><div>${subs.map((s, i) => `<button class="${i === ui.subj ? 'on' : ''}" data-action="res-subject" data-index="${i}">${esc(s.name)}</button>`).join('')}</div></div><div class="cols">${subs.map(s => subjectColumn(t, s)).join('')}</div>` : app.empty('No subject report has been published.');
    else if (ui.resTab === 'chapters') body = subs.map(s => `<h2 class="t">${esc(s.label)}</h2><div class="tps">${[...(s.lowTopics || []), ...(s.remainingTopics || [])].map(topicItem).join('')}</div>`).join('') || app.empty('No chapter report has been published.');
    else body = `${marks(t.accuracy, t.summary)}${subs.length ? `<div class="sub-table"><div class="head"><span>SUBJECT</span><span>SCORE</span><span><i class="g">${icon('ic_check')}</i>Qs</span><span><i class="r">${icon('ui-close')}</i>Qs</span><span></span></div>${subs.map((s, i) => `<button data-action="res-open" data-index="${i}"><span><b>${esc(s.name)}</b><small>(${esc(s.maxScore)} marks)</small>${t.rankStatus === 'calculating' ? `<small class="dim">${esc(L('rank.calculating'))}</small>` : t.rankStatus === 'published' && s.rank ? `<small class="dim">Rank ${esc(s.rank)}</small>` : ''}</span><span>${esc(s.score)}</span><span>${esc(s.correct)}</span><span>${esc(s.incorrect)}</span><span>${chev()}</span></button>`).join('')}</div>` : ''}
      ${imp?.improvements?.length ? `<div class="improve-t"><em>NEW</em><h2 class="t">${esc(L('result.improve'))}</h2></div><div class="seg tabs in">${subs.slice().reverse().map(s => `<button class="seg-btn ${s === imp ? 'active' : ''}" data-action="res-improve" data-id="${esc(s.id)}">${esc(s.label)}</button>`).join('')}</div><div class="gains">${imp.improvements.map(g => `<button data-action="gain" data-subject="${esc(imp.label)}"><em><u>${icon('ic_arrow_diagonal_top_right')}</u>Gain ${esc(g.gain)} Marks</em><b>${esc(g.count)} ${esc(g.level)} Q. missed${chev()}</b><p>${esc(why(g.level))}</p></button>`).join('')}</div>` : ''}
      ${t.rankStatus === 'calculating' ? `${heading(esc(L('result.leaderboard')), '<span class="podium"><i></i><i></i><i></i></span>', 'lb-head')}${rankWait(t, 'plain')}` : t.leaderboard?.length ? `${heading(esc(L('result.leaderboard')), '<span class="podium"><i></i><i></i><i></i></span>', 'lb-head')}<div class="lb">${t.leaderboard.slice(0, 4).map(leader).join('')}</div>${link('View Details', `data-action="leaderboard" data-id="${esc(t.id)}"`)}` : ''}`;
    return `<div class="result">${bar(t)}<section class="res-hero">${art('climber', 'climber')}<i class="cloud a"></i><i class="cloud b"></i><i class="sun"></i>${ring(t.score, t.maxScore, t.classAvg)}${rankArea(t, t.ranks)}<div class="hero-btns"><button class="outline" data-action="solution" data-id="${esc(t.id)}">${esc(L('result.solution'))}</button><button class="outline" data-action="test-more" data-id="${esc(t.id)}" aria-label="More options">•••</button></div></section>
      <div class="res-seg"><div style="--i:${['overview', 'subjects', 'chapters'].indexOf(ui.resTab)}">${[['overview', 'Overview'], ['subjects', 'Subjects'], ['chapters', 'Chapters']].map(([k, l]) => `<button class="${ui.resTab === k ? 'on' : ''}" aria-pressed="${ui.resTab === k}" data-action="res-tab" data-tab="${k}">${l}</button>`).join('')}</div></div><div class="res-body ${ui.resTab}">${body}</div></div>`;
  }
  const leader = r => `<details class="${r.isYou ? 'you' : ''}"><summary>${r.rank <= 3 && !r.isYou ? art('medal-' + r.rank) : `<b class="rank">${esc(r.rank)}</b>`}<span>${esc(r.name)}</span><b>${esc(r.score)}</b>${icon('ic_chevron_down')}</summary><p>Rank ${esc(r.rank)} · ${esc(r.score)} marks</p></details>`;

  /* ------------------------------------------------------------ Break */
  const breakHome = () => { const w = state.ui.wellbeing; return `<section class="break-home"><h1>${esc(L('break.title'))}</h1><h2>${esc(L('break.mentors'))}</h2>
      <div class="mentor"><span class="face">${state.ui.images.mentor ? art('mentor') : `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="#0a4fa3"/><circle cx="24" cy="17" r="8" fill="#fff"/><path d="M9 38c0-9 6-12 15-12s15 3 15 12c-4 4-9 5.500-15 5.500S13 42 9 38Z" fill="#fff"/></svg>`}</span><span><b>${esc(w.mentorName || 'No mentor added yet')}</b><small>${esc(w.mentorRole)}</small></span><button data-action="mentor" aria-label="Contact ${esc(w.mentorName)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M21 16.500v2.700a1.900 1.900 0 0 1-2.100 1.900c-7.600-.7-13.700-6.500-15-14.500A1.900 1.900 0 0 1 5.800 3h2.600c.8 0 1.400.5 1.600 1.300l.7 2.800c.1.600-.1 1.200-.5 1.600L8.700 10a13 13 0 0 0 5.600 5.500l1.400-1.400c.4-.4 1-.6 1.600-.5l2.500.7c.7.200 1.200.8 1.200 1.700Z"/></svg></button></div>
      <div class="recharge"><h2 class="t">${esc(L('break.recharge'))}</h2><p>${esc(L('break.rechargeNote'))}</p>
      <button class="wide" data-action="wb-survey">${art('mood')}<span><b>${esc(L('break.survey'))}</b><small>${esc(L('break.surveyNote'))}</small><i>${chev()}</i></span></button>
      <div class="two"><button data-action="wb-help">${art('counsellor')}<b>${esc(L('break.help'))}</b><small>${esc(L('break.helpNote'))}</small><i>${chev()}</i></button><button data-action="wb-friend">${art('friend')}<b>${esc(L('break.friend'))}</b><small>${esc(L('break.friendNote'))}</small><i>${chev()}</i></button></div>
      <button class="blue-link past" data-action="wb-history">${esc(L('break.history'))} ${icon('ic_arrow_right')}</button></div></section>`; };

  /* --------------------------------------------------------- Profile */
  const details = () => ({ ...state.ui.personalDetails, ...load('personal-override', {}) });
  const dl = rows => { const own = rows.filter(r => r[1]); return own.length ? `<dl>${own.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '<p class="copy">Not added yet.</p>'; };
  function personal() {
    const p = profile(), d = details();
    return `${app.header('Personal Details', '#/profile')}<section class="personal">${dl([['Name', p.name], ['Phone', p.phone], ['Email', p.email]])}
      ${heading('Student Details', link('Edit', 'data-action="edit-details" data-part="student"'))}${dl([['Gender', d.gender], ['Blood Group', d.bloodGroup], ['Date of Birth', d.dob]])}
      ${heading('Parent Details', link('Edit', 'data-action="edit-details" data-part="parent"'))}${dl([['Name', d.parentName], ['Contact number', d.parentPhone]])}<hr>
      ${heading('Batch details')}${d.batches.length ? '' : '<p class="copy">No batch added yet.</p>'}${d.batches.map(b => `<dl><div class="batch"><dt>${esc(b.program)}</dt><dd>${esc(b.tag)}</dd></div>${[['Batch timing', b.timing], ['Batch name', b.batchName], ['Valid Till', b.validTill], ['Form Id', b.formId]].filter(r => r[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`).join('')}</section>`;
  }
  const notices = () => [...(state.content.announcements || []).map(a => ({ id: a.id, category: 'Announcements', important: false, title: a.title, body: a.body, attachments: [], dateLabel: a.createdAt ? new Date(a.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '' })), ...(state.ui.notices || [])];
  function noticeboard(title) {
    const rows = notices();
    return `<div class="notices"><header class="card-bar"><button class="icon-button" data-back="#/profile" aria-label="Back">${icon('ui-back')}</button><h1>${title}</h1></header>${rows.length ? rows.map(n => { const g = /general/i.test(n.category), f = n.attachments || [];
      return `<article class="${g ? 'general' : ''}" data-action="notice" data-id="${esc(n.id)}" role="button" tabindex="0">${art(g ? 'notice-general' : 'notice-announcement')}<div><p class="m"><span>${esc(n.category)}</span>${n.important ? '<em>IMPORTANT</em>' : ''}<time>${esc(n.dateLabel)}</time></p><h2>${esc(n.title)}</h2><p class="b">${esc(n.body)}</p>${f.length ? `<div class="files"><button data-action="notice-file" data-id="${esc(n.id)}" data-index="0"><i>PDF</i><span>${esc(f[0].name)}</span></button>${f.length > 1 ? `<button class="blue-link" data-action="notice" data-id="${esc(n.id)}">${f.length - 1} more...</button>` : ''}</div>` : ''}</div></article>`; }).join('') : app.empty('No notices yet.')}</div>`;
  }
  const LEGAL = { terms: ['Terms & Condition'], privacy: ['Privacy Policy'] };

  /* ------------------------------------------------------- behaviour */
  const sync = (box, dots) => { const kids = [...box.children]; if (!kids.length) return; let i = 0; const x = box.scrollLeft + box.clientWidth / 2; kids.forEach((k, n) => { if (k.offsetLeft - box.offsetLeft <= x - k.offsetWidth / 2 + 1) i = n; }); if (box.scrollLeft < 8) i = 0; if (box.scrollLeft + box.clientWidth > box.scrollWidth - 8) i = kids.length - 1; dots(i); };
  function onScroll() {
    const y = window.scrollY, r = view.querySelector('.res-bar'), h = view.querySelector('.res-hero'), s = view.querySelector('.subject-bar');
    if (r && h) r.classList.toggle('solid', y > h.offsetHeight - 130);
    if (s) s.classList.toggle('compact', y > 40);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  function subTab(i) {
    ui.subj = i;
    const box = view.querySelector('.sub-tabs>div'); if (!box) return;
    [...box.children].forEach((b, n) => b.classList.toggle('on', n === i));
    const b = box.children[i]; box.style.transform = `translateX(${box.parentNode.clientWidth / 2 - b.offsetLeft - b.offsetWidth / 2}px)`;
  }
  const sheetForm = (title, body, submit) => { openSheet(title, `<form class="sheet-form">${body}<p class="error" role="alert"></p></form>`); const f = document.querySelector('#sheet form'); f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector('[type=submit]'); b.disabled = true; try { await submit(Object.fromEntries(new FormData(f))); } catch (x) { f.querySelector('.error').textContent = x.message; b.disabled = false; } }; return f; };
  const log = (kind, title, note) => store('wellbeing-log', [{ kind, mood: title, note, at: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }, ...load('wellbeing-log', [])].slice(0, 50));
  const syllabusText = text => `<div class="syl">${String(text || '').split('•').map(x => x.trim()).filter(Boolean).map(x => { const [a, ...b] = x.split(':'); return b.length ? `<h3>${esc(a)}</h3><p class="copy">${esc(b.join(':').trim())}</p>` : `<p class="copy">${esc(x)}</p>`; }).join('') || '<p class="copy">The syllabus hasn’t been published yet.</p>'}</div>`;
  let syllabusWait = null;
  /** Connected: a fresh PDF from ALLEN. Offline, disconnected or no PDF: the syllabus saved with the test. */
  async function openSyllabus(t) {
    const sync = window.AllenSync, saved = note => openSheet('Syllabus', (note ? `<p class="syl-note" role="status">${esc(note)}</p>` : '') + syllabusText(t?.syllabus));
    if (!t?.syllabusId || navigator.onLine === false || !sync?.status().connected) return saved();
    if (syllabusWait) return;
    app.closeSheet(); // the test's own menu may be open above the page
    const from = document.activeElement, box = document.createElement('div'), wait = syllabusWait = { box };
    box.className = 'syl-load'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Opening syllabus');
    box.innerHTML = `<div>${app.waitMark}<b role="status">Opening syllabus</b><small>${esc(t.title)}${t.dateLabel ? ` · ${esc(t.dateLabel)}` : ''}</small><button type="button" data-close-sheet>Cancel</button></div>`;
    const close = () => { if (syllabusWait !== wait) return; syllabusWait = null; window.removeEventListener('hashchange', close); document.removeEventListener('keydown', escape); box.classList.add('leave'); setTimeout(() => box.remove(), 200); from?.focus?.({ preventScroll: true }); };
    const escape = e => { if (e.key === 'Escape') close(); };
    box.querySelector('button').onclick = close;
    window.addEventListener('hashchange', close); document.addEventListener('keydown', escape);
    document.body.append(box); box.querySelector('button').focus({ preventScroll: true });
    const got = await sync.fetchSyllabus(t.syllabusId);
    if (syllabusWait !== wait) return; // cancelled or left the page
    close();
    if (got.ok && got.kind === 'text') return openSheet('Syllabus', syllabusText(got.text));
    if (!got.ok) return saved(t.syllabus ? 'Couldn’t reach ALLEN. This is the saved syllabus.' : got.error);
    if (app.external(got.url)) return;
    // Browsers may block a new tab that opens after a wait; a real link always works.
    const tab = window.open(got.url, '_blank');
    if (tab) { try { tab.opener = null; } catch { /* already another origin */ } return; }
    openSheet('Syllabus', `<p class="copy">${esc(t.title)} syllabus is ready.</p><a class="primary syl-open" href="${esc(got.url)}" target="_blank" rel="noopener noreferrer">Open PDF</a>`);
  }
  function openFile(f) {
    const url = app.resource(f?.url);
    if (!url) return sheetText(f?.name || 'Attachment', 'This file hasn’t been uploaded yet. The course owner can attach it in Admin → Tests or Student app → Notices.');
    if (!app.external(url)) window.open(url, '_blank', 'noopener');
  }
  const askNativePerm = kind => new Promise(resolve => {
    window.__onNativePermission = raw => {
      try { const d = typeof raw === 'string' ? JSON.parse(raw) : raw; resolve(Boolean(d && d.granted)); }
      catch { resolve(false); }
    };
    try { window.AllenNative.requestPermission(kind); } catch { resolve(false); }
  });
  const PERM = {
    notification: () => app.native && typeof window.AllenNative?.requestPermission === 'function' ? askNativePerm('notification') : ('Notification' in window ? Notification.requestPermission().then(p => p === 'granted') : null),
    location: () => app.native && typeof window.AllenNative?.requestPermission === 'function' ? askNativePerm('location') : (navigator.geolocation ? new Promise(r => navigator.geolocation.getCurrentPosition(() => r(true), e => r(e.code !== 1), { timeout: 8000 })) : null),
    camera: () => app.native && typeof window.AllenNative?.requestPermission === 'function' ? askNativePerm('camera') : media({ video: true }),
    microphone: () => app.native && typeof window.AllenNative?.requestPermission === 'function' ? askNativePerm('microphone') : media({ audio: true }) };
  const media = c => navigator.mediaDevices?.getUserMedia ? navigator.mediaDevices.getUserMedia(c).then(s => { s.getTracks().forEach(t => t.stop()); return true; }, e => e.name === 'NotAllowedError' ? false : null) : null;

  app.blueprint = { whatsNewDrawer, yourTestsWidget, howToUseSection, promoBannersSection };
  app.permission = key => load('permissions', {})[key] !== false;
  app.tools = {
    ...prev,
    screen(id, key, params) {
      if (id !== 'subject') ui.search = null;
      if (id !== 'test-result') { ui.resTab = 'overview'; ui.subj = 0; ui.improve = ''; }
      switch (id) {
        case 'study-home': return studyHome();
        case 'subject': return subjectPage(key);
        case 'chapter': return chapterPage(key);
        case 'tests': return testsHome();
        case 'pyq': return pyqHome();
        case 'pyq-paper': return pyqPaper(key);
        case 'your-tests': return testList();
        case 'test-missed': return missed(key);
        case 'test-result': return result(key);
        case 'break': return breakHome();
        case 'personal-details': return personal();
        case 'noticeboard': return noticeboard('Noticeboard');
        case 'notifications': return noticeboard('Notifications');
        case 'terms': case 'privacy': return `${app.header(esc(LEGAL[id][0]).replace('&amp;', '&'), '#/profile')}<section class="body-block tool-page"><p class="copy">${esc(L('legal.' + id))}</p></section>`;
        default: return prev.screen(id, key, params);
      }
    },
    bind() {
      prev.bind(); onScroll();
      const s = view.querySelector('#study-search');
      if (s) s.oninput = () => { view.querySelector('#study-results').innerHTML = results(s.value); view.querySelector('#study-main').hidden = !!s.value.trim(); };
      const c = view.querySelector('#chap-search');
      if (c) c.oninput = () => { ui.search = c.value; const q = c.value.trim().toLowerCase(); view.querySelectorAll('.chap[data-title]').forEach(b => { b.hidden = !b.dataset.title.includes(q); }); };
      const a = view.querySelector('#f-status'), m = view.querySelector('#f-mode');
      if (a) { a.onchange = () => { ui.status = a.value; app.render(); }; m.onchange = () => { ui.mode = m.value; app.render(); }; }
      view.querySelectorAll('.ranks').forEach(b => b.addEventListener('scroll', () => sync(b, i => [...b.nextElementSibling.children].forEach((d, n) => d.classList.toggle('on', n === i))), { passive: true }));
      const cols = view.querySelector('.cols');
      if (cols) { cols.scrollLeft = cols.children[ui.subj]?.offsetLeft - cols.offsetLeft - 16 || 0; if (!ui.subj) cols.scrollLeft = 0; subTab(ui.subj); cols.addEventListener('scroll', () => sync(cols, i => { if (i !== ui.subj) subTab(i); }), { passive: true }); }
    },
    async handle(action, btn) {
      const d = btn.dataset, t = find(d.id);
      switch (action) {
        case 'wn-toggle': case 'wn-close': {
          ui.wn = action === 'wn-toggle' && !ui.wn;
          const drawer = view.querySelector('#wn-drawer');
          if (ui.wn) {
            // Always start from scene 1.
            drawer.classList.remove('live'); void drawer.offsetWidth;
            wnStart = performance.now(); drawer.style.setProperty('--w', '0s'); drawer.querySelector('.wn-window').style.removeProperty('--w'); drawer.classList.add('live');
            // The drawer docks at the top of the screen, above the course row, so the page stays
            // where it was being read. Only a screen too short to dock on goes back to the top,
            // and at once: the slide below is measured from where the page then stands.
            if (window.scrollY > 0 && getComputedStyle(drawer).position === 'relative') window.scrollTo(0, 0);
          }
          // Keep the artwork while the drawer slides shut, then stop the loop.
          slideDrawer(ui.wn).then(() => { if (!ui.wn) { drawer.classList.remove('live'); wnStart = 0; } });
          return;
        }
        case 'wn-try': ui.wn = false; wnStart = 0; return app.go('#/doubts');
        case 'home-test-tab': if (state.page === 'tests') ui.testTab = d.tab; else ui.homeTab = d.tab; view.querySelector('.your-tests').outerHTML = yourTestsWidget(state.page === 'tests'); return;
        case 'htu-open': return app.openStory(d.id);
        case 'tablet-info': { const p = state.ui.tabletPromo; if (p.url) { if (!app.external(p.url)) window.open(p.url, '_blank', 'noopener'); return; } return sheetText('ALLEN Learning Tablet', 'Ask your mentor about availability for your batch.'); }
        case 'chap-acc': ui.chapOpen = !ui.chapOpen; btn.setAttribute('aria-expanded', ui.chapOpen); return;
        case 'chap-search': ui.search = ui.search === null ? '' : null; app.render(); view.querySelector('#chap-search')?.focus(); return;
        case 'chap-practice': return app.startRound({ kind: 'practice', subjectId: d.id });
        case 'test-syllabus': return openSyllabus(t);
        case 'test-again': return openSheet('Re-attempt test', `<p class="copy">The original paper isn’t stored in this app. You can take an untimed mock using ${state.ui.questions.length} questions from your course’s question bank.</p><button class="primary" data-action="mock" data-kind="full">Start mock test</button><button class="secondary" data-action="close">Cancel</button>`);
        case 'mock': {
          closeSheet();
          if (d.kind === 'subject') return openSheet('Subject Tests', `<div class="option-list">${subjects().filter(s => state.ui.questions.some(q => q.subjectId === s.id)).map(s => `<button class="option" data-action="mock-subject" data-id="${esc(s.id)}"><span>${esc(s.name)}</span>${chev()}</button>`).join('')}</div>`);
          const label = d.exam || (d.kind === 'part' ? 'Part Test' : 'Full Test'), key = { 'JEE MAINS': /main/i, 'JEE ADVANCED': /adv/i, BITSAT: /bitsat/i }[d.exam];
          if (app.startRound({ kind: 'tests', label, exam: key, limit: d.kind === 'part' ? 5 : 0 })) return;
          return sheetText(label, key ? `No ${label} questions have been added yet. The course owner can tag questions with this exam in the question bank.` : 'No questions have been added to your course yet.');
        }
        case 'mock-subject': closeSheet(); return void app.startRound({ kind: 'tests', subjectId: d.id, label: `${subjects().find(s => s.id === d.id)?.name} Test` });
        case 'pyq-open': { const f = (state.ui.pyqFiles || []).find(x => x.id === d.id); return openFile({ name: f?.title || 'Question paper', url: f?.url }); }
        case 'pyq-practice': if (!app.startRound({ kind: 'pyq', label: d.paper || pyqTitle(), exam: d.paper ? new RegExp('^\\s*' + d.paper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'i') : undefined })) sheetText(d.paper || pyqTitle(), 'No practice questions have been typed in for this paper yet.'); return;
        case 'tests-help': return sheetText('Your tests', 'Use Status and Mode to filter. View Result opens marks, ranks and topic analysis for a test you took. Results are published by your course owner.');
        case 'solution': { const s = t?.subjects.find(x => x.id === d.subject), url = d.key ? t?.answerKeyUrl || t?.solutionUrl : s?.solutionUrl || t?.solutionUrl; if (url) return openFile({ name: 'Solution', url }); } return sheetText('Not uploaded yet', 'The course owner hasn’t uploaded the answer key and solutions for this test.');
        case 'test-more': return openSheet(t.title, `<div class="option-list"><button class="option" data-action="test-syllabus" data-id="${esc(t.id)}"><span>View syllabus</span>${chev()}</button><button class="option" data-action="test-again" data-id="${esc(t.id)}"><span>Re-attempt</span>${chev()}</button><button class="option" data-go="#/doubts"><span>Ask Allie a doubt</span>${chev()}</button></div>`);
        case 'paper': return openSheet('Select paper', '<div class="option-list"><button class="option on" data-action="close"><span>Main Test</span>' + icon('ic_check') + '</button></div>');
        case 'res-tab': case 'res-open': { ui.resTab = d.tab || 'subjects'; if (d.index) ui.subj = Number(d.index); app.render(); const top = view.querySelector('.res-seg').offsetTop - view.querySelector('.res-bar').offsetHeight; if (window.scrollY > top || action === 'res-open') window.scrollTo(0, top); return; }
        case 'res-subject': { const c = view.querySelector('.cols'), k = c.children[Number(d.index)]; c.scrollTo({ left: k.offsetLeft - c.children[0].offsetLeft, behavior: 'smooth' }); return subTab(Number(d.index)); }
        case 'res-improve': ui.improve = d.id; app.render(); return;
        case 'gain': { const s = subjects().find(x => x.name.toLowerCase() === d.subject.toLowerCase()); if (!s || !app.startRound({ kind: 'practice', subjectId: s.id })) sheetText('Practice', `No ${d.subject} questions have been added yet.`); return; }
        case 'subtopics': return openSheet(d.name, `<div class="group flat">${d.list.split('|').map(x => `<div class="chap"><span><b>${esc(x)}</b></span></div>`).join('')}</div>`);
        case 'leaderboard': return openSheet('Leaderboard', `<div class="lb">${t.leaderboard.map(leader).join('')}</div>`);
        case 'mentor': { const w = state.ui.wellbeing; return openSheet(w.mentorName || 'Your mentor', `<p class="copy">${esc(w.mentorNote)}</p>${w.mentorPhone ? `<a class="primary" href="tel:${esc(w.mentorPhone.replace(/[^+\d]/g, ''))}">Call ${esc(w.mentorPhone)}</a>` : '<p class="copy">A phone number hasn’t been added for your mentor yet.</p><button class="primary" data-action="wb-help">Request a call back</button>'}`); }
        case 'wb-survey': { const f = sheetForm('Mental health survey', `<p class="copy">How are you feeling today? ${state.session?.account ? 'Only you can see your answer.' : 'Your answer stays on this device.'}</p><div class="moods">${[['Great', 1], ['Good', 2], ['Okay', 3], ['Low', 4], ['Stressed', 5]].map(([l, i]) => `<label><input type="radio" name="mood" value="${l}" required><span>${['😄', '🙂', '😐', '😔', '😣'][i - 1]}</span>${l}</label>`).join('')}</div><label>Anything on your mind? (optional)<textarea name="note" rows="3" maxlength="300"></textarea></label><button class="primary" type="submit">Save check-in</button>`, async v => { log('Mental health survey', v.mood, v.note); closeSheet(); if (['Low', 'Stressed'].includes(v.mood)) openSheet('Thanks for sharing', `<p class="copy">Talking helps. ${state.session?.account ? 'Reach out to someone you trust.' : 'You can ask for a call with a counsellor.'} If you feel unsafe, call Tele-MANAS on 14416, free and open 24 hours in India.</p><button class="primary" data-action="wb-help">${state.session?.account ? 'Who can I talk to?' : 'Schedule a call'}</button><a class="secondary" href="tel:14416">Call 14416</a>`); else toast('Check-in saved'); }); return void f; }
        case 'wb-help': sheetForm('Professional help', '<p class="copy">Your name and this request go to your course owner, who will arrange the call.</p><label>Preferred time<select name="slot" class="input"><option>Morning, 9 AM – 12 PM</option><option>Afternoon, 12 – 4 PM</option><option>Evening, 4 – 8 PM</option></select></label><label>What would you like to talk about? (optional)<textarea name="note" rows="3" maxlength="400"></textarea></label><button class="primary" type="submit">Send request</button>', async v => { await post('/api/requests', { kind: 'counsellor', name: profile().name, ...v }); log('Professional help', v.slot, v.note); closeSheet(); toast('Request sent to your course owner'); }); return;
        case 'wb-friend': sheetForm('Help a friend', '<p class="copy">Your name is not sent. A mentor will read this and check in on your friend.</p><label>Friend’s name or batch<input class="input" name="who" maxlength="80" required></label><label>What have you noticed?<textarea name="note" rows="3" maxlength="400" required></textarea></label><button class="primary" type="submit">Send anonymously</button>', async v => { await post('/api/requests', { kind: 'friend', ...v }); log('Help a friend', 'Anonymous note sent', ''); closeSheet(); toast('Sent anonymously'); }); return;
        case 'wb-history': { const l = load('wellbeing-log', []); return openSheet('Past activities', l.length ? `<div class="group flat">${l.map(x => `<div class="chap"><span><b>${esc(x.mood)}</b><small>${esc([x.kind, x.at].join(' · '))}</small>${x.note ? `<small>${esc(x.note)}</small>` : ''}</span></div>`).join('')}</div>` : '<p class="copy">Your check-ins and requests will appear here.</p>'); }
        case 'edit-details': { const v = details(), f = (k, l, m, x = '') => `<label>${l}<input class="input" name="${k}" value="${esc(v[k])}" maxlength="${m}" ${x} required></label>`; sheetForm(d.part === 'student' ? 'Student Details' : 'Parent Details', (d.part === 'student' ? `<label>Gender<select class="input" name="gender">${['MALE', 'FEMALE', 'OTHER'].map(g => `<option ${g === v.gender ? 'selected' : ''}>${g}</option>`).join('')}</select></label><label>Blood Group<select class="input" name="bloodGroup">${['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(g => `<option ${g === v.bloodGroup ? 'selected' : ''}>${g}</option>`).join('')}</select></label>${f('dob', 'Date of Birth (DD-MM-YYYY)', 10, 'pattern="[0-9]{2}-[0-9]{2}-[0-9]{4}"')}` : f('parentName', 'Name', 60) + f('parentPhone', 'Contact number', 20)) + '<button class="primary" type="submit">Save</button>', async x => { store('personal-override', { ...load('personal-override', {}), ...x }); closeSheet(); app.render(); toast('Details saved'); }); return; }
        case 'notice': { const n = notices().find(x => x.id === d.id); return openSheet(n.category, `<h3 class="n-title">${esc(n.title)}</h3><p class="copy">${esc(n.body)}</p>${(n.attachments || []).map((f, i) => `<button class="option" data-action="notice-file" data-id="${esc(n.id)}" data-index="${i}"><span>${esc(f.name)}</span>${icon('ic_pdf')}</button>`).join('')}`); }
        case 'notice-file': return openFile(notices().find(x => x.id === d.id)?.attachments?.[Number(d.index)]);
        case 'toggle-perm': {
          const p = load('permissions', {}), k = d.perm, on = btn.getAttribute('aria-checked') === 'true';
          if (on) { p[k] = false; store('permissions', p); btn.setAttribute('aria-checked', 'false'); return; }
          const ok = await PERM[k]();
          if (ok === false) return sheetText('Permissions are disabled', `Enable ${k} for this app from your ${app.native ? 'phone' : 'browser'} settings, then try again.`);
          if (ok === null) return toast(`${k[0].toUpperCase() + k.slice(1)} isn’t available on this device`);
          p[k] = true; store('permissions', p); btn.setAttribute('aria-checked', 'true'); return;
        }
        case 'logout-all': return openSheet('Log out of all devices?', `<p class="copy">Every device signed in as ${esc(profile().name)} will need ${state.session?.account ? 'to sign in again' : 'the access code again'}.</p><button class="primary" data-action="logout-all-yes">Log out everywhere</button><button class="secondary" data-action="close">Cancel</button>`);
        case 'logout-all-yes': await post('/api/session/revoke', {}); return document.dispatchEvent(new CustomEvent('allen-signout'));
        default: return prev.handle(action, btn);
      }
    },
  };
})(window.StudyApp);
