'use strict';
/* Four reference screens plus routing shared by the web and Android shell. */
(function (app) {
  const { state,view,native,esc,icon,subjectMark,toast,openSheet,closeSheet,api,get,put,load,store,
    course,profile,lectures,lecture,subjectOf,subjectName,dayKey,shift,monday,when,scheduled,range } = app;
  const days = ['M','T','W','T','F','S','S'];
  const monthTitle = d => `${d.toLocaleString('en-US',{month:'long'})}, ${d.getFullYear()}`;
  const navPages = ['home','study-home','tests','break','buddy','doubts'];
  const adminPath = native ? '/admin.html' : '/admin';
  const empty = message => `<p class="empty">${esc(message)}</p>`;
  function header(title, fallback='#/home', extra='') {
    return `<header class="page-head"><button class="icon-button back-btn" data-back="${esc(fallback)}" aria-label="Back">${icon('ui-back')}</button>
      ${title ? `<h1>${esc(title)}</h1>` : ''}${extra ? `<span class="spacer"></span>${extra}` : ''}</header>`;
  }
  function nav() {
    const labels = state.ui?.navLabels || {};
    const target = state.ui?.centerTarget || 'doubts';
    const showBadge = state.ui?.allieNavBadge !== false;
    const badgeText = state.ui?.allieNavBadgeText || 'NEW';
    const button = (page, name, glyph) => `<button class="nav-btn ${state.page===page?'active':''}" data-go="#/${page}" ${state.page===page?'aria-current="page"':''}>${icon(glyph)}<span>${esc(name)}</span></button>`;
    return `<nav class="nav" aria-label="Main" id="nav">
      <div class="nav-pill">${button('home',labels.home||'Home','ic_allen_selected')}${button('study-home',labels.planner||'Study','ic_todo_selected')}</div>
      <button class="nav-center ${state.page===target?'active':''}" aria-label="Allie, ask a doubt" data-go="#/${esc(target)}"><span class="nav-aura"></span><span class="nav-diamond"></span>${state.page===target?app.mascot('still','nav-allie'):icon('ic_doubt_v2_selected')}${showBadge?`<span class="nav-new">${esc(badgeText)}</span>`:''}</button>
      <div class="nav-pill">${button('tests',labels.tests||'Tests','ic_test_selected')}${button('break',labels.break||'Break','ic_break_filled')}</div>
    </nav>`;
  }
  function chips(c) {
    return `<span class="chips">${[c.grade,c.exam,c.mode].filter(Boolean).map(label=>`<span class="chip">${esc(label)}</span>`).join('')}</span>`;
  }
  function showCourses() {
    openSheet('Change course',`<div class="option-list">${state.ui.courses.map((c,i)=>`<button data-action="course" data-index="${i}" aria-pressed="${i===state.course}">${chips(c)}${i===state.course ? icon('ui-check') : ''}</button>`).join('')}</div>
      <button class="secondary" data-go="#/subjects">Browse subjects ${icon('ic_arrow_right')}</button>`);
  }
  function quickTile(t,i) {
    if (!t.visible) return '';
    const art = window.AllenCatalog?.toolArt?.[t.id] ?? i;
    return `<button class="qa" data-go="#/${t.id}">
      <span class="qa-tile${t.badge?' is-new':''}"><span class="qa-face">
        <span class="qa-art" style="--art:${art}"></span>${t.badge?'<span class="qa-new-tag">NEW</span>':''}
      </span></span><span class="qa-label">${esc(t.title)}</span></button>`;
  }
  function scheduleCard(l) {
    const subject = subjectOf(l);
    const src = app.resource(l.thumbnail);
    const color = /^#[a-f0-9]{6}$/i.test(subject?.color) ? subject.color : '#086772';
    const tone = /phys/i.test(subject?.name) ? 'physics' : /math/i.test(subject?.name) ? 'maths' : /chem/i.test(subject?.name) ? 'chemistry' : '';
    const d = when(l), start = d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}), day = d.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
    return `<button class="sched-card ${tone}" data-go="#/class/${esc(l.id)}">
      <span class="sched-thumb" style="--cover:${color}">${src ? `<img src="${esc(src)}" alt="" class="poster">` : subjectMark(subject)}</span>
      <span class="sched-title">${esc(l.title)}</span><span class="sched-time">Starts ${start}, ${day}</span>
      <span class="sched-go">View Details</span></button>`;
  }
  // Today / Tomorrow until the last class of the day ends, then Tomorrow / Day after tomorrow.
  function firstDay() {
    const now=Date.now();
    return scheduled(new Date()).some(l=>when(l).getTime()+60000*(l.durationMin||60)>now) ? 0 : 1;
  }
  function schedule() {
    const from = firstDay(), names = ['Today', 'Tomorrow', 'Day after tomorrow'];
    const candidates = from === 0 ? [0, 1, 2] : [1, 2];
    const activeDays = candidates.filter(i => scheduled(shift(new Date(), i)).length > 0).slice(0, 2);
    const days = activeDays.length ? activeDays : [from, Math.min(2, from + 1)].filter((v, idx, a) => a.indexOf(v) === idx);
    if (!days.includes(state.tab)) state.tab = days[0];
    const list = scheduled(shift(new Date(), state.tab));
    return `<div class="seg" aria-label="Day">${days.map(i=>`<button data-action="tab-day" data-day="${i}" class="hit seg-btn${state.tab===i?' active':''}" aria-pressed="${state.tab===i}">${names[i]}</button>`).join('')}</div>
      ${list.length ? `<div class="sched-scroll">${list.map(scheduleCard).join('')}</div>` : empty(`No classes scheduled ${names[state.tab].toLowerCase()}.`)}`;
  }
  function home() {
    const ui = state.ui;
    const practiceTool = ui.tools.find(t=>t.id==='practice');
    const bp = app.blueprint || {};
    return `${ui.showWhatsNew !== false && bp.whatsNewDrawer ? bp.whatsNewDrawer() : ''}<header class="home-head${last===location.hash && view.querySelector('.home-head.compact') ? ' compact' : ''}">
      ${ui.showWhatsNew !== false ? `<div class="news-wrap"><div class="news-row"><button class="whatsnew" data-action="wn-toggle">${app.boltIcon ? app.boltIcon() : icon('ui-whats-new')}${esc(ui.whatsNewLabel || "WHAT'S NEW")}</button></div></div>` : ''}
      <div class="course"><div class="course-details">${chips(course())}
        <button class="change-course hit" data-action="change-course">Change course ${icon('ic_arrow_right_bold_2')}</button></div>
        <div class="actions"><button class="icon-button bell" data-go="#/notifications" aria-label="Notifications">${icon('ui-bell')}</button>
          <button class="icon-button" data-go="#/profile" aria-label="Profile">${icon('ic_profile')}</button></div></div>
    </header>
    ${app.setupCard?.() || ''}
    ${ui.tools.some(t=>t.visible) ? `<section class="quick"><h2 class="home-title">${esc(ui.quickTitle || 'Quick Actions')}<svg viewBox="0 0 114 11" aria-hidden="true"><path d="M2 8C26 6 88-1 109 1Q122 2 109 9Q98 12 105 8L110 5C82 3 43 9 2 10Q-1 10 2 8Z"/></svg></h2>
      <div class="qa-grid">${ui.tools.map(quickTile).join('')}</div></section>` : ''}
    ${practiceTool?.visible && ui.showHero !== false ? `<button class="hero" data-go="#/practice">
      <span class="hero-kicker">${esc(ui.heroKicker || practiceTool.title)}</span>
      <span class="goal">Practice ${ui.goal}Qs / Week</span><span class="slogan">${esc(ui.slogan)}</span>
      <span class="hero-btn">${esc(ui.cta)}${icon('ic_arrow_right')}</span></button>` : ''}
    ${ui.showSchedule !== false ? `<section class="schedule"><div class="section-head"><h2 class="home-title">${esc(ui.scheduleTitle || 'Schedule')}</h2>
      <button class="calendar-btn icon-button" data-action="calendar" aria-label="Calendar" title="Study Planner">${icon('calender_filled')}</button></div>
      <div id="schedule-body">${schedule()}</div></section>` : ''}
    ${ui.showTestsWidget !== false && bp.yourTestsWidget ? bp.yourTestsWidget(false) : ''}
    ${ui.showHowToUse !== false && bp.howToUseSection ? bp.howToUseSection() : ''}
    ${ui.showPromoBanners !== false && bp.promoBannersSection ? bp.promoBannersSection() : ''}
    ${ui.showHomeLibrary !== false ? app.tools.homeLibrary() : ''}`;
  }

  // The selected date is a local calendar date, not a month offset. This
  // also covers weeks straddling two months, time zones and DST transitions.
  function planner() {
    const selected=state.day;
    const start=monday(selected);
    const list=scheduled(selected);
    return `<section class="planner-header">${header('Study Planner')}
      <div class="month-row"><button class="month-name hit" data-action="month" aria-label="Select date">${icon('ic_calendar_stroked')}${monthTitle(selected)}${icon('ic_chevron_left','next')}</button>
        <div class="month-arrows"><button class="icon-button" aria-label="Previous week" data-action="week-prev">${icon('ic_chevron_left')}</button><button class="icon-button" aria-label="Next week" data-action="week-next">${icon('ic_chevron_left','next')}</button></div></div>
      <div class="week-strip">${days.map((day,i)=>{
        const date=shift(start,i), active=dayKey(date)===dayKey(selected);
        return `<button class="week-day${active?' active':''}" data-action="pick-day" aria-label="${date.toDateString()}" aria-pressed="${active}" data-day="${i}"><span class="wd">${day}</span><span class="dn">${date.getDate()}</span></button>`;
      }).join('')}</div></section>
      <section class="slots">${list.length ? list.map(l=>{
        const glyph = l.classType==='recorded' ? 'ic_video_play_bold' : l.classType==='live' ? 'ic_streaming_bold' : 'ic_play';
        return `<div class="slot"><div class="slot-time">${range(l,true)}</div>
          <button class="slot-card" data-go="#/class/${esc(l.id)}"><span class="slot-glyph">${icon(glyph,l.classType==='live'?'live':'')}</span>
          <span><span class="slot-kicker">${esc(subjectName(l))} Lecture</span><span class="slot-title">${esc(l.title)}</span></span></button></div>`;
      }).join('') : `${empty('No classes planned for this date.')}<div class="empty-links"><button data-action="today">Go to today</button><button data-go="#/lectures">Browse lectures</button></div>`}</section>`;
  }
  function picker(date) {
    state.month = new Date(date.getFullYear(),date.getMonth(),1,12);
    const first = monday(state.month);
    const slots = new Set(lectures().filter(when).map(l=>dayKey(when(l))));
    openSheet('Select a date', `<div class="pick-heading"><button data-action="prev-month" aria-label="Previous month" class="icon-button">${icon('ic_chevron_left')}</button>
      <b>${monthTitle(state.month)}</b><button data-action="next-month" aria-label="Next month" class="icon-button">${icon('ic_chevron_left','next')}</button></div>
      <div class="month-picker">${days.map(d=>`<span>${d}</span>`).join('')}${Array.from({length:42},(_,i)=>{
        const d = shift(first,i);
        return `<button class="${d.getMonth()!==state.month.getMonth()?'other ':''}${slots.has(dayKey(d))?'planned':''}" aria-label="${d.toDateString()}" aria-pressed="${dayKey(d)===dayKey(state.day)}" data-action="pick-date" data-day="${i}">${d.getDate()}</button>`;
      }).join('')}</div><button class="secondary" data-action="today">Today</button>`);
  }
  function classDetail(id) {
    const l=lecture(id);
    if (!l) return header('Class details','#/planner')+empty('This class is no longer available.');
    const d=when(l), type=({live:'Live class',recorded:'Recorded class',offline:'Offline class'})[l.classType] || 'Offline class';
    const short = key=>d.toLocaleDateString('en-US',{[key]:'short'}).toUpperCase();
    const redundant = /\boffline\b/i.test(l.title); // the title already says how the class is held
    return `<section class="class-surface">${header('',d?'#/planner':'#/lectures')}
      <div class="class-card"><div class="class-data"><div class="class-kicker">${esc(subjectName(l))}</div>
        <h1 class="class-title">${esc(l.title)}</h1>
        <div class="class-meta">
          ${l.faculty ? `<div class="meta-row">${icon('ic_teacher_profile_placeholder')}<span>${esc(l.faculty)}</span></div>` : ''}
          ${range(l) ? `<div class="meta-row">${icon('ic_clock')}<span>${range(l)}</span></div>` : ''}
          <div class="meta-row" title="${type}">${icon('ic_room_with_people','room')}<span class="${redundant?'sr-only':''}">${type}</span></div>
        </div></div>
        ${d ? `<time datetime="${dayKey(d)}" class="date-badge"><span class="db-day">${short('weekday')}</span><span class="db-body"><span class="db-num">${d.getDate()}</span><span class="db-mon">${short('month')}</span></span></time>` : ''}
      </div></section>${app.media(l)}`;
  }
  function row(glyph,label,action,external=false) {
    const attr=action.startsWith('#') ? 'data-go' : 'data-action';
    return `<button class="row" ${attr}="${action}">${icon(glyph)}<span class="row-label">${label}</span>${external ? icon('ic_arrow_diagonal_top_right','external') : ''}</button>`;
  }
  function themeCard() {
    return `<button class="theme-card" data-action="theme" role="switch" aria-checked="${state.theme==='dark'}" aria-label="App Theme, dark mode"><span>App Theme</span>
      <span class="theme-toggle"><span class="theme-knob">${icon('ic_moon','moon')}${icon('ic_sun_filled','sun')}</span></span></button>`;
  }
  function settingsRows() {
    const ui = state.ui || {};
    return (ui.showAdminLink !== false ? row('ic_settings','Admin Panel','admin',true) : '') +
      (ui.showBackupExport !== false ? row('ic_download','Export JSON backup','export') : '') +
      (state.install ? row('ic_plus','Install app','install') : '');
  }
  function profileScreen() {
    const p = profile(), ui = state.ui || {};
    const meta = window.AllenCatalog?.profileMeta || {};
    const items = (ui.profileItems || []).filter(item => item.visible !== false && meta[item.id]);
    return `${header('Your Profile')}<div class="profile">
      <div class="profile-card"><h2 class="profile-name">${esc(p.name)}</h2>
        ${p.phone ? `<p class="profile-line">${esc(p.phone)}</p>` : ''}
        ${p.email ? `<p class="profile-line">${esc(p.email)}</p>` : ''}
        ${ui.images?.avatar ? `<img class="avatar" src="${esc(ui.images.avatar)}" alt="">` : icon('ic_profile_placeholder','avatar')}
        <p class="profile-batch">${esc(p.batch)}</p><span class="enrolled">${esc(ui.enrolledBadge || 'ENROLLED STUDENT')}</span></div>
      ${themeCard()}
      <div class="rows">
        ${items.map(item => { const m = meta[item.id]; return row(m.icon, esc(item.label), m.action, m.external); }).join('')}${row('ic_logout','Logout','logout')}
      </div>
      <p class="app-version">App Version ${esc(ui.appVersion || '6.27.2')}</p></div>`;
  }
  function settings() {
    const perms = load('permissions', {});
    const perm = (key, label) => `<button class="set-row" role="switch" aria-checked="${perms[key]===true}" data-action="toggle-perm" data-perm="${key}"><span>${label}</span><i class="switch"></i></button>`;
    const owner = settingsRows();
    return `${header('Settings','#/profile')}<div class="settings"><h2>App permissions</h2>
      ${perm('notification','Notification')}${perm('location','Location')}${perm('camera','Camera')}${perm('microphone','Microphone')}
      ${app.accountRows?.() || ''}
      <h2>Account settings</h2><button class="set-row" data-action="logout-all"><span>Log out of all devices</span></button>
      ${state.ui?.showDeleteAccount !== false ? '<button class="set-row" data-action="delete-account"><span>Delete Account</span></button>' : ''}
      ${owner ? `<h2>${state.session?.account ? 'Your library' : 'For the course owner'}</h2><div class="rows">${owner}</div>` : ''}</div>`;
  }

  // Keep history on the current origin. Explicit back buttons also work when
  // a class is opened as a deep link or after Android recreates the Activity.
  function route() {
    const [path,query=''] = (location.hash || '#/home').slice(1).split('?');
    const [page='home',id=''] = path.split('/').filter(Boolean);
    return {page:({study:'study-home',lecture:'class',course:'subjects'})[page] || page,id,params:new URLSearchParams(query)};
  }
  let goingForward = false;
  function go(hash, replace=false) {
    if (!/^#\/[a-z-]+/.test(hash)) return;
    closeSheet();
    if (replace || location.hash===hash) {
      history.replaceState(null,'',hash); render(); return;
    }
    const carousel=view.querySelector('.sched-scroll');
    history.replaceState({ ...history.state,scroll:window.scrollY || 0, carousel:carousel?.scrollLeft || 0 },'');
    goingForward = true;
    location.hash=hash;
  }
  function back(fallback='#/home') {
    if (history.state?.inApp && history.length>1) history.back(); else go(fallback,true);
  }
  let last='', renderSeq=0;
  function render(restore=false) {
    if (!state.content) return;
    app.disposePlayer();
    closeSheet();
    app.tools.dispose();
    const {page,id,params}=route();
    if (page!==state.page) document.getElementById('toast').classList.remove('show');
    if (page==='planner' && params.has('date')) {
      const parsed = new Date(params.get('date')+'T12:00:00');
      if (Number.isFinite(parsed.getTime())) state.day=parsed;
    }
    const prevPage=state.page;
    state.page=page;
    document.documentElement.dataset.page=page;
    const navbar=navPages.includes(page);
    view.classList.toggle('has-nav',navbar);
    let html;
    if (page==='home') html=home();
    else if (page==='planner') html=planner();
    else if (page==='class') html=classDetail(id);
    else if (page==='profile') html=profileScreen();
    else if (page==='settings') html=settings();
    else html=app.tools.screen(page,id,params);
    // The bar is a sibling of the page: a transformed ancestor would break its
    // fixed position, and keeping it still avoids a flash on every tap.
    const same=last===location.hash, y=window.scrollY || 0, had=view.querySelector('.nav');
    const motion=!prevPage || prevPage===page ? '' : navPages.includes(prevPage) && navbar ? 'anim-tab' : restore ? 'anim-pop' : 'anim-push';
    const slide=app.leave(motion);
    view.innerHTML=`<div class="page ${motion || (prevPage===page ? 'same' : '')}">${html}</div>${navbar?nav():''}`;
    slide();
    if (had && navbar) view.querySelector('.nav').classList.add('still');
    if (navbar && prevPage && prevPage!==page) view.querySelector('.nav').classList.add('moved');
    app.playNav?.(navbar ? view.querySelector('.nav') : null, !!prevPage && prevPage!==page);
    const name=state.content.settings.appName;
    const title=view.querySelector('h1')?.textContent;
    document.title=title ? title+' · '+name : name;
    if (page==='class') app.bindPlayer();
    if (page==='planner') {
      const strip=view.querySelector('.week-strip');
      let start;
      strip.addEventListener('touchstart',e=>{start=e.touches[0].clientX;},{passive:true});
      strip.addEventListener('touchend',e=>{
        const delta=e.changedTouches[0].clientX-start;
        if (Math.abs(delta)>55) selectDay(shift(state.day,delta>0?-7:7));
      });
    }
    app.tools.bind();
    if (restore && history.state?.carousel && view.querySelector('.sched-scroll')) view.querySelector('.sched-scroll').scrollLeft=history.state.carousel;
    window.scrollTo(0,same && page!=='round' ? y : restore ? history.state?.scroll || 0 : 0);
    // Apply native chrome/status-bar tint after bind/layout/scroll. On Allie switches, wait for
    // the painted WebView frame so the status-bar blue strip never flashes ahead of the screen.
    // Entering Allie: wait two frames so the blue strip only follows Allie's painted sky.
    // Leaving Allie: apply at once; Android's postVisualStateCallback then clears the strip on
    // the very frame Chromium commits the next screen, so blue never lingers over Home.
    const seq = ++renderSeq; // after fast taps only the newest render may tint the bars
    if (prevPage && prevPage !== page && page === 'doubts') {
      requestAnimationFrame(() => requestAnimationFrame(() => { if (seq === renderSeq && state.page === page) app.applyTheme(state.theme); }));
    } else {
      app.applyTheme(state.theme);
    }
    last=location.hash;
    resetHead();
  }
  /* Home header. The course row stays pinned; WHAT'S NEW folds away on the way down and
     blooms back on any scroll up, wherever the page is. It rests while the drawer is open
     or a pull to refresh is in hand. Distances come from the blueprint's TIMELINE.json. */
  const HEAD = { down:14, up:12, top:6, floor:24, jitter:2 };
  let headY=0, headRun=0, headFrame=0;
  const headBusy = () => Boolean(view.querySelector('#wn-drawer.open,#wn-drawer.opening,#wn-drawer.closing') || document.querySelector('.pull.on,.pull.busy'));
  function resetHead() { headY=Math.max(0,window.scrollY || 0); headRun=0; }
  function followHead() {
    headFrame=0;
    const y=Math.max(0,window.scrollY || 0), head=state.page==='home' ? view.querySelector('.home-head') : null;
    if (!head || headBusy()) { headY=y; headRun=0; return; }
    if (y<=HEAD.top) { headY=y; headRun=0; head.classList.remove('compact'); return; }
    const dy=y-headY;
    if (Math.abs(dy)<HEAD.jitter) return; // keeps headY, so a slow drag still adds up
    headY=y;
    // The end of the page: a bounce, or a shorter page pulling the scroll back, is not a scroll up.
    if (y+window.innerHeight>=document.documentElement.scrollHeight-2) { headRun=0; return; }
    headRun=(dy>0)===(headRun>0) ? headRun+dy : dy;
    if (headRun>=HEAD.down && y>HEAD.floor) head.classList.add('compact');
    else if (headRun<=-HEAD.up) head.classList.remove('compact');
  }
  window.addEventListener('scroll',()=>{ if (!headFrame) headFrame=requestAnimationFrame(followHead); },{passive:true});
  /** A short tick: 'threshold', 'confirm' or 'tick'. The APK plays it through the bridge, a
      phone browser may vibrate, anything else stays quiet. */
  app.haptic = kind => {
    try {
      const bridge=window.AllenNative;
      if (bridge && typeof bridge.haptic==='function') bridge.haptic(String(kind || 'tick'));
      else if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) navigator.vibrate?.(10);
    } catch { /* haptics are optional */ }
  };
  // The bar is fixed to the bottom of the viewport. A soft keyboard shrinks that viewport
  // (Android adjustResize), which lifted the bar over the page. It now hides while typing: at once
  // on focus where a soft keyboard is expected, and after that the viewport has the last word, so
  // closing the keyboard with Back brings the bar back even though the field keeps focus.
  (function watchKeyboard() {
    const root=document.documentElement, vv=window.visualViewport;
    const typing=el=>!!el && (el.tagName==='TEXTAREA' || el.isContentEditable===true || (el.tagName==='INPUT' && !/^(button|checkbox|radio|range|file|submit|reset|color|image|hidden)$/i.test(el.type)));
    const soft=()=>native || !!window.matchMedia?.('(pointer: coarse)')?.matches;
    const height=()=>Math.round(vv ? vv.height*vv.scale : window.innerHeight);
    let full=height(), width=window.innerWidth, expect=0, release=0;
    function update() {
      const h=height(), now=Date.now();
      if (window.innerWidth!==width) { width=window.innerWidth; full=h; }
      if (h>full) full=h;
      const shrunk=full-h>120, focused=typing(document.activeElement);
      root.toggleAttribute('data-keyboard', soft() && (shrunk ? focused || now<release : focused && now<expect));
    }
    const soon=(...waits)=>waits.forEach(ms=>setTimeout(update,ms));
    document.addEventListener('focusin',e=>{ if (typing(e.target)) { expect=Date.now()+900; update(); soon(950); } });
    document.addEventListener('focusout',e=>{ if (typing(e.target)) { expect=0; release=Date.now()+450; soon(60,500); } });
    window.addEventListener('resize',update);
    vv?.addEventListener('resize',update);
  })();
  function selectDay(date) {
    state.day=date;
    history.replaceState(history.state,'',`#/planner?date=${dayKey(date)}`);
    render();
  }
  function exportBackup() {
    if (native || !state.session.admin) {
      location.assign(adminPath+'?backup=1'); return;
    }
    api('/api/admin/data').then(app.download).catch(()=>location.assign(adminPath+'?backup=1'));
  }
  async function handle(action,btn) {
    switch(action) {
      case 'close':closeSheet();break;
      case 'theme':app.applyTheme(state.theme==='dark'?'light':'dark',true);break;
      case 'change-course':showCourses();break;
      case 'course':state.course=Number(btn.dataset.index);store('course',state.course);state.tab=0;app.tools.reset();go('#/home',true);break;
      case 'tab-day':
        state.tab=Number(btn.dataset.day);
        document.getElementById('schedule-body').innerHTML=schedule();break;
      case 'calendar':state.day=shift(new Date(),state.tab);go(state.tab ? '#/planner?date='+dayKey(state.day) : '#/planner');break;
      case 'month':picker(state.day);break;
      case 'prev-month':case 'next-month':picker(new Date(state.month.getFullYear(),state.month.getMonth()+(action==='prev-month'?-1:1),1));break;
      case 'pick-date':selectDay(shift(monday(state.month),Number(btn.dataset.day)));break;
      case 'pick-day':selectDay(shift(monday(state.day),Number(btn.dataset.day)));break;
      case 'today':selectDay(new Date());break;
      case 'week-prev':case 'week-next':selectDay(shift(state.day,action==='week-next'?7:-7));break;
      case 'mark':app.toggleMark(btn);break;
      case 'admin':location.assign(adminPath);break;
      case 'export':exportBackup();break;
      case 'install':if (state.install) { await state.install.prompt(); state.install=null; render(); } break;
      case 'logout':openSheet('Log out?', `<p class="copy">${state.session?.account ? 'Your library and progress stay in your account. Sign in on any device to continue.' : 'Your saved progress will stay on this device.'}</p><button class="primary" data-action="confirm-logout">Log out</button>`);break;
      case 'confirm-logout':
        if (app.leaveAccount) { closeSheet(); await app.leaveAccount(); break; }
        await api('/api/session',{method:'DELETE'});
        put('allenc.signedOut','yes');put('allenc.lastProfile','');closeSheet();app.tools.reset();
        history.replaceState(null,'','#/home');state.content=null;await boot();break;
      default:await app.tools.handle(action,btn);
    }
  }
  document.addEventListener('allen-signout',()=>handle('confirm-logout'));
  document.addEventListener('click',event=>{
    const btn=event.target.closest('[data-go],[data-back],[data-action],[data-open]');
    if (!btn) return;
    const d=btn.dataset;
    if (d.open !== undefined && app.external(btn.getAttribute('href'))) {event.preventDefault();return;}
    if (d.go) {
      if (btn.closest('.nav') && !btn.classList.contains('active')) app.haptic('tick'); // a tab change
      return go(d.go);
    }
    if (d.back) return back(d.back);
    if (d.action) handle(d.action,btn).catch(error=>toast(error.message));
  });
  // A broken remote thumbnail should not become a broken-image icon.
  view.addEventListener('error', event=>{
    const el=event.target;
    if (el.tagName==='IMG') {
      const item=lectures().find(l=>l.thumbnail===el.getAttribute('src'));
      if (item && el.classList.contains('poster')) el.outerHTML=subjectMark(subjectOf(item));
      else el.outerHTML=subjectMark({icon:'general'});
    }
  },true);
  if ('scrollRestoration' in history) history.scrollRestoration='manual';
  window.addEventListener('hashchange',()=>{
    // A tap in the app (or a plain link, which has no state yet) goes forward;
    // only Back/Forward return to an entry that already carries its state.
    const forward = goingForward || !history.state;
    if (forward) history.replaceState({inApp:true},'');
    goingForward=false; render(!forward);
  });
  window.addEventListener('pageshow',event=>{if(event.persisted) boot(true);});
  function disconnected(error) {
    const profileKey = !native && !get('allenc.signedOut') && get('allenc.lastProfile');
    let notes=[];
    // Offline mode reads only notes explicitly saved by this profile. Never
    // cache admin data, access codes or the authenticated library response.
    if (profileKey && !error.status) {
      try { notes=Object.values(JSON.parse(get('allenc.saved.'+profileKey) || '{}')); } catch { /* first run */ }
    }
    if (notes.length) {
      view.innerHTML=`<section class="body-block tool-page"><h1>Saved notes</h1><p class="copy">You’re offline. Reconnect for the full library.</p>
        <button class="secondary" id="retry">Reconnect</button>${notes.map(n=>`<article class="panel"><small>${esc(n.subject)}</small><h2>${esc(n.title)}</h2><p>${esc(n.description)}</p></article>`).join('')}</section>`;
      window.addEventListener('online',()=>{if(!state.content)boot();},{once:true});
    } else {
      view.innerHTML=`<section class="gate"><div><h1>Unable to open your library</h1><p>${esc(error.message)}</p><button class="primary" id="retry">Retry</button></div></section>`;
    }
    document.getElementById('retry').onclick=()=>boot();
  }
  function hideSplash() {
    const splash=document.getElementById('splash');
    if (!splash) return;
    splash.classList.add('hide');
    setTimeout(()=>splash.remove(),320);
  }
  /** Another device changed this account. New data is taken in at once; the page itself is only
      redrawn when that cannot interrupt someone who is typing, watching or answering. */
  async function refresh({force=false,doubts=false}={}) {
    if (!state.content) return;
    const [session,content]=await Promise.all([api('/api/session'),api('/api/content')]);
    if (!session.unlocked) return boot();
    Object.assign(state,{session,content,ui:window.AllenCatalog.read(content.settings.workspace)});
    if (!state.ui.courses[state.course]) state.course=0;
    await app.hydrateProgress();
    if (doubts) app.refreshDoubts?.();
    const typing=[...view.querySelectorAll('textarea,input')].some(el=>el===document.activeElement || (el.tagName==='TEXTAREA' && el.value));
    const busy=app.sheet.open || typing || ['class','round','ask','doubt'].includes(state.page) || document.querySelector('.story');
    if (!busy || (force && !typing && !app.sheet.open)) render();
  }
  async function boot(restore=false) {
    // The launch logo fades into the skeleton even when the library is still loading.
    if (!state.content && !view.firstElementChild) { view.innerHTML=app.skeleton('home'); setTimeout(hideSplash,360); }
    try {
      if (window.__ALLEN_NATIVE_ERROR) throw new Error(window.__ALLEN_NATIVE_ERROR);
      const cloud=window.AllenCloud;
      if (cloud?.enabled) await cloud.start();
      state.session=await api('/api/session');
      if (!state.session.unlocked || (!state.session.student && get('allenc.signedOut'))) {
        state.content=null;put('allenc.lastProfile','');app.gate();return;
      }
      state.content=await api('/api/content');
      if (!native) put('allenc.lastProfile',state.session.account?.id || state.session.student?.name || 'guest');
      state.ui=window.AllenCatalog.read(state.content.settings.workspace);
      state.course=Number(load('course',0));
      if (!state.ui.courses[state.course]) state.course=0;
      await app.hydrateProgress();
      render(restore);
      cloud?.sync?.({quiet:true}); // the screen is already up from the local copy
      window.AllenSync?.bind?.({ api, cloud, refresh });
      window.AllenSync?.auto?.('open');
    } catch(e) {
      state.content=null;
      if (e.status===401) {put('allenc.lastProfile','');app.gate();}
      else disconnected(e);
    } finally {hideSplash();}
  }
  Object.assign(app,{header,empty,go,back,render,boot,refresh});
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') window.AllenSync?.auto?.('open');
  });
  boot();
})(window.StudyApp);
