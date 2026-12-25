'use strict';
/* AllenC — student app. Vanilla JS, hash routing, no build step. */

const view = document.getElementById('view');
const nav = document.getElementById('nav');
const toastEl = document.getElementById('toast');
const splashEl = document.getElementById('splash');

const state = {
  session: null,
  content: null,
  route: null,
  installPrompt: null,
};

/* ---------------------------------------------------------------- utils */

const esc = (value) =>
  String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* generic glyphs that don't have an extracted asset */
/* ---------------------------------------------------------------- theme */

const THEME_KEY = 'allenc.theme';
function applyTheme(theme) {
  const value = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = value;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = value === 'dark' ? '#141414' : '#005aa9';
  try {
    localStorage.setItem(THEME_KEY, value);
  } catch (err) {
    /* private mode */
  }
  return value;
}

function currentTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || 'dark';
  } catch (err) {
    return 'dark';
  }
}

applyTheme(currentTheme());

const ICONS = {
  next: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m4.5 12.5 5 5L20 7"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  install: '<path d="M12 3v9"/><path d="m8.5 9.5 3.5 3.5 3.5-3.5"/><path d="M5 16v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
  logout: '<path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3"/><path d="m16 16 4-4-4-4"/><path d="M20 12H9"/>',
  external: '<path d="M14 4h6v6"/><path d="m20 4-8.5 8.5"/><path d="M18 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13h10l1-13"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9.5 5 2.5-5 2.5z"/>',
  spark: '<path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7L4.5 11 10.1 9z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.6V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.6 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.6 1z"/>',
  download: '<path d="M12 3v12"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4 19h16"/>',
};

const svgIcon = (name, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/** Icon from the APK's own asset set (public/assets/ui), tinted via currentColor. */
const uiIcon = (name, cls = 'mask-ico') =>
  `<i class="${cls}" style="-webkit-mask-image:url('/assets/ui/${name}.svg');mask-image:url('/assets/ui/${name}.svg')" aria-hidden="true"></i>`;

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

window.appToast = toast;

function hideSplash(delay = 350) {
  if (!splashEl) return;
  setTimeout(() => {
    splashEl.classList.add('hide');
    setTimeout(() => splashEl.remove(), 420);
  }, delay);
}

async function api(path, options = {}) {
  if (typeof window.__nativeRequest === 'function') return window.__nativeRequest(path, options);
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/* ---------------------------------------------------------------- progress */

const progressKey = () => `allenc.progress.${(state.session && state.session.student && state.session.student.name) || 'guest'}`;

function progress() {
  try {
    return JSON.parse(localStorage.getItem(progressKey()) || '{}');
  } catch {
    return {};
  }
}

function writeProgress(p) {
  try {
    localStorage.setItem(progressKey(), JSON.stringify(p));
  } catch {
    /* storage may be blocked */
  }
}

const isWatched = (id) => Boolean(progress()[id] && progress()[id].watched);

function setWatched(id, watched) {
  const p = progress();
  p[id] = { ...(p[id] || {}), watched, at: new Date().toISOString() };
  writeProgress(p);
}

function setLast(id) {
  const p = progress();
  p.__last = id;
  writeProgress(p);
}

function watchedCount() {
  return Object.entries(progress()).filter(([k, v]) => k !== '__last' && v && v.watched).length;
}

/* ---------------------------------------------------------------- data helpers */

const subjectById = (id) => (state.content.subjects || []).find((s) => s.id === id);
const chapterById = (id) => (state.content.chapters || []).find((c) => c.id === id);
const lecturesOf = (subjectId) => (state.content.lectures || []).filter((l) => l.subjectId === subjectId);
const chaptersOf = (subjectId) => (state.content.chapters || []).filter((c) => c.subjectId === subjectId);
const lectureById = (id) => (state.content.lectures || []).find((l) => l.id === id);

function iconUrl(icon) {
  if (!icon) return '/assets/subjects/general.svg';
  if (icon.startsWith('/') || icon.startsWith('http')) return icon;
  return `/assets/subjects/${encodeURIComponent(icon)}.svg`;
}

/** Subject artwork tinted with the tile's colour (same icons the APK ships). */
function subjectIcon(icon, cls = '') {
  const url = iconUrl(icon);
  return `<i class="mask-ico ${cls}" style="-webkit-mask-image:url('${esc(url)}');mask-image:url('${esc(url)}')" aria-hidden="true"></i>`;
}

function duration(min) {
  if (!min) return '';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function dateLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

const isUpcoming = (lecture) => {
  if (!lecture.scheduledAt) return false;
  const t = new Date(lecture.scheduledAt).getTime();
  return Number.isFinite(t) && t > Date.now();
};

/* ---------------------------------------------------------------- chrome */

function appbar(options = {}) {
  const { back = null, tagline = '', right = '', avatar = null } = options;
  return `
    <header class="appbar">
      ${back ? `<button class="bar-btn" type="button" data-go="${esc(back)}" aria-label="Back">${uiIcon('ui-back')}</button>` : ''}
      <a href="#/home" aria-label="ALLEN — home" style="display:flex;align-items:center"><span class="wordmark"></span></a>
      ${tagline ? `<span class="divider"></span><span class="tagline">${esc(tagline)}</span>` : ''}
      <span class="spacer"></span>
      ${right}
      ${avatar ? `<button class="avatar-btn" type="button" data-go="#/profile" aria-label="Profile">${esc(avatar)}</button>` : ''}
    </header>`;
}

const searchButton = `<button class="bar-btn" type="button" data-go="#/search" aria-label="Search">${uiIcon('ui-search')}</button>`;

function greetBlock(name) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return `
    <div class="greet">
      <p class="eyebrow">${greeting}</p>
      <h1>${esc(name)}</h1>
    </div>
    <div class="searchbar" data-go="#/search" role="button" tabindex="0" aria-label="Search subjects, chapters and lectures">
      ${uiIcon('ui-search')}
      <span class="ph">Search chapters, videos &amp; more</span>
      <span class="filter">${uiIcon('ui-filter')}</span>
    </div>`;
}

function pageTitle(eyebrow, title) {
  return `<div class="page-title"><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1></div>`;
}

/* ---------------------------------------------------------------- boot */

async function boot() {
  try {
    state.session = await api('/api/session');
  } catch {
    renderFatal();
    hideSplash(0);
    return;
  }
  document.title = state.session.appName || 'ALLEN';
  if (!state.session.unlocked) {
    renderGate();
    hideSplash(0);
    return;
  }
  try {
    state.content = await api('/api/content');
  } catch (err) {
    if (err.status === 401) {
      renderGate();
      hideSplash(0);
      return;
    }
    renderFatal(err.message);
    hideSplash(0);
    return;
  }
  nav.hidden = false;
  render();
  hideSplash();
}

/* ---------------------------------------------------------------- gate */

function renderGate(message = '') {
  nav.hidden = true;
  const requireCode = state.session ? state.session.requireCode : true;
  const appName = (state.session && state.session.appName) || 'ALLEN';
  view.innerHTML = `
    <div class="gate">
      <form class="gate-card" id="gate-form" autocomplete="on">
        <div class="gate-logo">
          <img src="/assets/img/allen-round.png" width="76" height="76" alt="" />
          <span class="wordmark" role="img" aria-label="${esc(appName)}"></span>
        </div>
        <h1>Welcome${requireCode ? '' : ' back'}</h1>
        <p class="lead">${
          requireCode
            ? 'Enter your name and the access code shared by your mentor to continue.'
            : 'Tell us your name so your progress is saved on this device.'
        }</p>
        <div class="field">
          <label for="gate-name">Your name</label>
          <input id="gate-name" name="name" placeholder="Full name" autocomplete="name" maxlength="60" required />
        </div>
        ${
          requireCode
            ? `<div class="field">
                <label for="gate-code">Access code</label>
                <input id="gate-code" name="code" placeholder="Enter access code" autocomplete="off" autocapitalize="characters" maxlength="40" required />
              </div>`
            : ''
        }
        <button class="btn btn-primary" type="submit">${requireCode ? 'Continue' : 'Get started'}</button>
        <div class="gate-err" id="gate-err">${esc(message)}</div>
        <div class="gate-foot">Content is managed by your mentor from the admin panel.</div>
      </form>
    </div>`;

  const form = document.getElementById('gate-form');
  const errEl = document.getElementById('gate-err');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Checking…';
    errEl.textContent = '';
    try {
      await api('/api/session', {
        method: 'POST',
        body: JSON.stringify({ name: data.get('name'), code: data.get('code') }),
      });
      await boot();
    } catch (err) {
      errEl.textContent = err.message;
      btn.disabled = false;
      btn.textContent = requireCode ? 'Continue' : 'Get started';
    }
  });
  const first = form.querySelector('input[name="name"]');
  if (first) first.focus();
}

/* ---------------------------------------------------------------- router */

function currentRoute() {
  const raw = location.hash || '#/home';
  const [pathPart, query] = raw.split('?');
  const seg = pathPart.replace(/^#\/?/, '').split('/').filter(Boolean);
  return { seg, params: new URLSearchParams(query || '') };
}

function navigate(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function setActiveNav() {
  const { seg } = currentRoute();
  const map = {
    '': 'home',
    home: 'home',
    subjects: 'subjects',
    subject: 'subjects',
    lectures: 'lectures',
    lecture: 'lectures',
    library: 'lectures',
    search: 'home',
    planner: 'planner',
    profile: 'profile',
  };
  const active = map[seg[0] || ''] || 'home';
  nav.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === `#/${active}`);
  });
}

function render() {
  if (!state.content) return;
  state.route = currentRoute();
  const { seg, params } = state.route;
  const page = seg[0] || 'home';

  if (page === 'home') view.innerHTML = viewHome();
  else if (page === 'subjects') view.innerHTML = viewSubjects();
  else if (page === 'subject') view.innerHTML = viewSubject(seg[1]);
  else if (page === 'lectures') view.innerHTML = viewLectures();
  else if (page === 'lecture') view.innerHTML = viewLecture(seg[1]);
  else if (page === 'library') view.innerHTML = viewLibrary();
  else if (page === 'planner') view.innerHTML = viewPlanner();
  else if (page === 'profile') view.innerHTML = viewProfile();
  else if (page === 'settings') view.innerHTML = viewSettings();
  else if (page === 'search') view.innerHTML = viewSearch(params.get('q') || '');
  else view.innerHTML = viewHome();

  setActiveNav();
  window.scrollTo({ top: 0 });
  bindPage(page);
}

window.addEventListener('hashchange', render);

nav.addEventListener('click', (event) => {
  const btn = event.target.closest('button[data-route]');
  if (!btn) return;
  navigate(btn.dataset.route);
});

view.addEventListener('click', (event) => {
  const go = event.target.closest('[data-go]');
  if (go) {
    navigate(go.dataset.go);
    return;
  }
  const action = event.target.closest('[data-action]');
  if (action) handleAction(action.dataset.action, action.dataset.id, action);
});

/* ---------------------------------------------------------------- home */

function resumeCard() {
  const p = progress();
  const last = p.__last ? lectureById(p.__last) : null;
  const fallback = (state.content.lectures || []).find((l) => l.sourceType !== 'none' && !isUpcoming(l));
  const lecture = last || fallback;
  if (!lecture) return '';
  const subject = subjectById(lecture.subjectId) || {};
  return `
    <button class="resume" type="button" data-go="#/lecture/${esc(lecture.id)}">
      <span class="resume-thumb">${subjectIcon(subject.icon, 'mask-26')}</span>
      <span class="resume-body">
        <p class="kicker">${last ? 'Continue Learning' : 'Start learning'}</p>
        <h3>${esc(lecture.title)}</h3>
        <span class="resume-meta">
          <span>${esc(subject.name || 'Lecture')}</span>
          ${lecture.durationMin ? `<span class="dot"></span><span>${esc(duration(lecture.durationMin))}</span>` : ''}
        </span>
      </span>
      <span class="resume-go">${uiIcon('ui-play')}</span>
    </button>`;
}

function subjectCard(subject) {
  return `
    <button class="subject-card" type="button" style="--c:${esc(subject.color)}" data-go="#/subject/${esc(subject.id)}">
      <span class="subject-icon">${subjectIcon(subject.icon)}</span>
      <span class="subject-name">${esc(subject.name)}</span>
      <span class="subject-meta">${subject.lectureCount} lecture${subject.lectureCount === 1 ? '' : 's'}${subject.chapterCount ? ` · ${subject.chapterCount} chapters` : ''}</span>
      <span class="chev">${svgIcon('next')}</span>
    </button>`;
}

function lectureRow(lecture, options = {}) {
  const subject = subjectById(lecture.subjectId) || {};
  const chapter = chapterById(lecture.chapterId);
  const up = isUpcoming(lecture);
  const watched = isWatched(lecture.id);
  const hasVideo = lecture.sourceType && lecture.sourceType !== 'none';
  const meta = [subject.name, lecture.faculty].filter(Boolean);

  return `
    <button class="lecture-row" type="button" data-go="#/lecture/${esc(lecture.id)}">
      <span class="thumb" style="--c:${esc(subject.color || '#005aa9')}">
        ${
          lecture.thumbnail
            ? `<img src="${esc(lecture.thumbnail)}" alt="" loading="lazy" />`
            : hasVideo
            ? `<span class="play-badge">${uiIcon('ui-play')}</span>`
            : subjectIcon(subject.icon, 'mask-26')
        }
        ${watched ? `<span class="done">${uiIcon('ui-check')}</span>` : ''}
        ${lecture.durationMin ? `<span class="pill">${esc(duration(lecture.durationMin))}</span>` : ''}
      </span>
      <span class="lecture-info">
        <h3>${esc(lecture.title)}</h3>
        <span class="lecture-sub">${meta.map((m) => `<span>${esc(m)}</span>`).join('<span class="dot"></span>')}</span>
        <span class="lecture-sub" style="margin-top:5px;gap:5px">
          ${up ? `<span class="tag soon">Starts ${esc(dateLabel(lecture.scheduledAt))}</span>` : ''}
          ${!up && lecture.free ? '<span class="tag free">Free</span>' : ''}
          ${chapter && options.showChapter ? `<span class="tag">${esc(chapter.title)}</span>` : ''}
          ${!hasVideo && !up ? '<span class="tag">Video coming soon</span>' : ''}
        </span>
      </span>
    </button>`;
}

function chipsRow() {
  const chips = ['11th', 'JEE Main', 'Classroom'];
  return `
    <div class="chips">
      ${chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}
      <button class="chip-link" type="button" data-go="#/subjects">Change course ${svgIcon('next', 'mask-ico')}</button>
    </div>`;
}

const QUICK_ACTIONS = [
  { label: 'Revision Notes', icon: 'ui-pdf', tint: '#5b5bd6', go: '#/library', badge: 'NEW' },
  { label: 'All Lectures', icon: 'nav-book', tint: '#8b5cf6', go: '#/lectures' },
  { label: 'Planner', icon: 'ui-calendar', tint: '#12b981', go: '#/planner' },
  { label: 'Bookmarks', icon: 'ui-bookmark', tint: '#f59e0b', go: '#/library' },
  { label: 'Subjects', icon: 'nav-courses', tint: '#0ea5e9', go: '#/subjects' },
  { label: 'Search', icon: 'ui-search', tint: '#38bdf8', go: '#/search' },
  { label: 'Admin', icon: 'nav-tests', tint: '#f43f5e', go: null, action: 'open-admin' },
];

function quickActions() {
  return `
    <section class="section" style="margin-top:6px">
      <div class="section-head"><h2>Quick Actions</h2></div>
      <div class="qa-grid">
        ${QUICK_ACTIONS.map(
          (tile) => `
          <button class="qa-tile" type="button" ${tile.go ? `data-go="${tile.go}"` : `data-action="${tile.action}"`}>
            <span class="qa-ico ${tile.badge ? 'qa-new-ring' : ''}" style="color:${tile.tint}">
              <i class="mask-ico" style="-webkit-mask-image:url('/assets/ui/${tile.icon}.svg');mask-image:url('/assets/ui/${tile.icon}.svg');background:${tile.tint}"></i>
              ${tile.badge ? `<em class="qa-badge">${tile.badge}</em>` : ''}
            </span>
            <span class="qa-label">${esc(tile.label)}</span>
          </button>`
        ).join('')}
      </div>
    </section>`;
}

function scheduledLectures() {
  return (state.content.lectures || [])
    .filter((l) => l.scheduledAt)
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
}

function slotCard(lecture) {
  const subject = subjectById(lecture.subjectId) || {};
  return `
    <div class="slot" data-go="#/lecture/${esc(lecture.id)}" role="button" tabindex="0">
      <span class="slot-ico">${uiIcon('ui-clock')}</span>
      <span class="slot-body">
        <small>${esc(subject.name || 'Class')} Lecture</small>
        <strong>${esc(lecture.title)}</strong>
      </span>
    </div>`;
}

function schedulePreview() {
  const today = new Date().toISOString().slice(0, 10);
  const todays = scheduledLectures().filter((l) => String(l.scheduledAt).slice(0, 10) === today);
  return `
    <section class="section">
      <div class="section-head">
        <h2>Schedule</h2>
        <a class="link" href="#/planner">Open planner ${svgIcon('next')}</a>
      </div>
      <div class="chips" style="padding:0 0 4px">
        <span class="chip">Today</span>
        <button class="chip" type="button" data-go="#/planner" style="opacity:.7">Tomorrow</button>
      </div>
      ${
        todays.length
          ? todays.slice(0, 3).map((l) => `${slotCard(l)}<div style="height:10px"></div>`).join('')
          : `<div class="card" style="padding:16px">
               <strong style="font-size:13px">No classes scheduled today</strong>
               <p class="section-sub" style="margin:6px 0 0">Schedule a lecture from the admin panel and it shows up here with its time.</p>
             </div>`
      }
    </section>`;
}

function viewHome() {
  const content = state.content;
  const name = (state.session.student && state.session.student.name) || 'Student';
  const announcement = (content.announcements || [])[0];
  const upcoming = content.lectures.filter(isUpcoming).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  const latest = content.lectures
    .filter((l) => !isUpcoming(l))
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || (a.order || 0) - (b.order || 0));

  const right = `${searchButton}<button class="bar-btn" type="button" data-go="#/library" aria-label="Notifications">${uiIcon('ui-bell')}</button>`;

  if (!content.subjects.length && !content.lectures.length) {
    return `
      ${appbar({ right, avatar: name.slice(0, 1).toUpperCase() })}
      <div class="page">
        <div class="card empty" style="margin-top:18px">
          ${svgIcon('spark')}
          <h3>Nothing published yet</h3>
          <p>Your admin hasn't added any subjects or lectures. Open the admin panel to add your first subject.</p>
          <button class="btn btn-ghost" type="button" style="margin-top:14px" data-action="open-admin">Open admin panel</button>
        </div>
      </div>`;
  }

  return `
    ${appbar({ right, avatar: name.slice(0, 1).toUpperCase() })}
    <div class="whats-new-row">
      <button class="whats-new" type="button" data-go="#/library">
        ${uiIcon('ui-bell')} What's new
      </button>
    </div>
    ${chipsRow()}
    <div class="page" style="padding-top:0">
      ${quickActions()}

      ${
        resumeCard()
          ? `<div class="section" style="margin-top:2px"><div class="section-head"><h2>Resume learning</h2></div>${resumeCard()}</div>`
          : ''
      }

      ${
        announcement
          ? `<div class="promo">
              <p class="kicker">${esc(announcement.title)}</p>
              <h3>${esc(announcement.body || 'Everything here is managed from your admin panel.')}</h3>
              <p class="accent">Stay at your peak</p>
              <button class="btn-white" type="button" data-go="#/lectures">Explore lectures ${svgIcon('next', 'icon icon-sm')}</button>
            </div>`
          : ''
      }

      ${schedulePreview()}

      ${
        content.subjects.length
          ? `<section class="section">
              <div class="section-head">
                <div>
                  <h2>Your subjects</h2>
                  <p class="section-sub">${content.subjects.length} subjects · ${content.lectures.length} lectures</p>
                </div>
                <a class="link" href="#/subjects">View all ${svgIcon('next')}</a>
              </div>
              <div class="subject-grid">${content.subjects.slice(0, 4).map(subjectCard).join('')}</div>
            </section>`
          : ''
      }

      ${
        latest.length
          ? `<section class="section">
              <div class="section-head">
                <h2>Latest lectures</h2>
                <a class="link" href="#/lectures">View all ${svgIcon('next')}</a>
              </div>
              <div class="lecture-list">${latest.slice(0, 4).map((l) => lectureRow(l, { showSubject: true })).join('')}</div>
            </section>`
          : ''
      }
    </div>`;
}

/* ---------------------------------------------------------------- planner */

function plannerDay() {
  try {
    return localStorage.getItem('allenc.plannerDay') || new Date().toISOString().slice(0, 10);
  } catch (err) {
    return new Date().toISOString().slice(0, 10);
  }
}

function plannerDays() {
  const out = [];
  const base = new Date();
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(base.getTime() + i * 86400000);
    out.push({
      key: d.toISOString().slice(0, 10),
      weekday: ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()],
      day: d.getDate(),
      month: d.toLocaleString('en', { month: 'long' }),
      year: d.getFullYear(),
    });
  }
  return out;
}

function viewPlanner() {
  const days = plannerDays();
  const selected = plannerDay();
  const active = days.find((d) => d.key === selected) || days[0];
  const scheduled = scheduledLectures();
  const forDay = scheduled.filter((l) => String(l.scheduledAt).slice(0, 10) === active.key);
  const time = (iso) => {
    const d = new Date(iso);
    return d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: true });
  };

  return `
    ${appbar({ tagline: 'Study Planner', right: `<button class="bar-btn" type="button" data-go="#/home" aria-label="Home">${uiIcon('ui-back')}</button>` })}
    <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 16px 8px">
      <strong style="font-size:15px">${esc(active.month)}, ${active.year}</strong>
      <span style="display:flex;gap:14px;color:var(--muted)">${uiIcon('ui-calendar')}</span>
    </div>
    <div class="day-strip">
      ${days
        .map(
          (d) => `<button class="day ${d.key === active.key ? 'active' : ''}" type="button"
                     data-action="planner-day" data-id="${d.key}">
                    ${d.weekday}<b>${d.day}</b>
                  </button>`
        )
        .join('')}
    </div>
    ${
      forDay.length
        ? forDay
            .map(
              (l) => `<div class="slot-time">${esc(time(l.scheduledAt))}${
                l.durationMin ? ` — ${esc(duration(l.durationMin))}` : ''
              }</div>${slotCard(l)}`
            )
            .join('')
        : `<div class="card" style="margin:16px;padding:18px">
             <strong style="font-size:13.5px">No classes on this day</strong>
             <p class="section-sub" style="margin:6px 0 12px">Pick another day, or schedule a lecture in the admin panel.</p>
             <button class="btn btn-ghost" type="button" data-action="open-admin">Open admin panel</button>
           </div>`
    }
    <div style="height:24px"></div>`;
}

function viewSubjects() {
  const subjects = state.content.subjects;
  return `
    ${appbar({ tagline: 'Courses', right: searchButton })}
    ${pageTitle('Browse', 'Your courses')}
    <div class="page">
      ${
        subjects.length
          ? `<div class="subject-grid">${subjects.map(subjectCard).join('')}</div>`
          : `<div class="empty">${svgIcon('grid')}<h3>No subjects yet</h3><p>Add a subject from the admin panel to see it here.</p></div>`
      }
    </div>`;
}

function viewSubject(id) {
  const subject = subjectById(id);
  if (!subject) {
    return `
      ${appbar({ back: '#/subjects', tagline: 'Courses' })}
      <div class="empty" style="padding-top:40px">
        ${svgIcon('grid')}<h3>Subject not found</h3><p>It may have been unpublished.</p>
        <a class="btn btn-ghost" style="margin-top:14px" href="#/subjects">All courses</a>
      </div>`;
  }
  const chapters = chaptersOf(id);
  const lectures = lecturesOf(id);
  const watched = lectures.filter((l) => isWatched(l.id)).length;
  const loose = lectures.filter((l) => !l.chapterId || !chapterById(l.chapterId));

  return `
    ${appbar({ back: '#/subjects', tagline: subject.name, right: searchButton })}
    <div class="subject-hero" style="--c:${esc(subject.color)}">
      <div class="art">${subjectIcon(subject.icon)}</div>
      <div style="min-width:0">
        <h1>${esc(subject.name)}</h1>
        <p>${esc(subject.description || `${lectures.length} lectures ready for you`)}</p>
      </div>
    </div>
    <div class="page">
      <div class="stat-row">
        <div class="stat"><b>${chapters.length}</b><span>Chapters</span></div>
        <div class="stat"><b>${lectures.length}</b><span>Lectures</span></div>
        <div class="stat"><b>${watched}</b><span>Completed</span></div>
      </div>

      ${
        lectures.length
          ? chapters
              .map((chapter, index) => {
                const items = lectures.filter((l) => l.chapterId === chapter.id);
                if (!items.length) return '';
                return `
                  <div class="chapter-block">
                    <h3 class="chapter-title">
                      <span class="num">${index + 1}</span>
                      ${esc(chapter.title)}
                      <span class="count">${items.length} lecture${items.length === 1 ? '' : 's'}</span>
                    </h3>
                    <div class="lecture-list">${items.map((l) => lectureRow(l)).join('')}</div>
                  </div>`;
              })
              .join('')
          : `<div class="empty" style="margin-top:24px">${svgIcon('video')}<h3>No lectures yet</h3><p>This subject is published but your admin hasn't added lectures to it.</p></div>`
      }

      ${
        loose.length
          ? `<div class="chapter-block">
              <h3 class="chapter-title"><span class="num">${svgIcon('next')}</span>More lectures</h3>
              <div class="lecture-list">${loose.map((l) => lectureRow(l)).join('')}</div>
            </div>`
          : ''
      }
    </div>`;
}

/* ---------------------------------------------------------------- all lectures */

function viewLectures() {
  const filter = state.route.params.get('subject') || 'all';
  const subjects = state.content.subjects;
  const all = state.content.lectures;
  const list = filter === 'all' ? all : all.filter((l) => l.subjectId === filter);

  return `
    ${appbar({ tagline: 'Lectures', right: searchButton })}
    ${pageTitle('Library', 'All lectures')}
    <div class="page">
      <div class="chips" style="margin:0 -16px 8px">
        <button class="chip ${filter === 'all' ? 'active' : ''}" type="button" data-go="#/lectures">All</button>
        ${subjects
          .map(
            (s) =>
              `<button class="chip ${filter === s.id ? 'active' : ''}" type="button" data-go="#/lectures?subject=${esc(s.id)}">${esc(s.name)}</button>`
          )
          .join('')}
      </div>
      ${
        list.length
          ? `<div class="lecture-list">${list.map((l) => lectureRow(l, { showChapter: true })).join('')}</div>`
          : `<div class="empty">${svgIcon('video')}<h3>No lectures here</h3><p>Try another subject, or ask your admin to publish content.</p></div>`
      }
      <div class="section" style="margin-top:20px">
        <div class="section-head">
          <h2>Saved for later</h2>
          <a class="link" href="#/library">Library ${svgIcon('next')}</a>
        </div>
        <p class="section-sub">Completed lectures and downloadable notes live in your library.</p>
      </div>
    </div>`;
}

/* ---------------------------------------------------------------- player */

function youtubeId(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : '';
}

function playerEmpty(text) {
  return `<div class="player-empty">${svgIcon('video')}<p>${esc(text)}</p></div>`;
}

function playerMarkup(lecture) {
  const type = lecture.sourceType || 'none';
  const url = lecture.sourceUrl || '';

  if (type === 'youtube') {
    const id = youtubeId(url);
    if (!id) return playerEmpty('That YouTube link looks incomplete. Ask your admin to check it.');
    return `<iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}?rel=0&modestbranding=1" title="${esc(lecture.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>`;
  }
  if (type === 'mp4' || type === 'hls') {
    if (!url) return playerEmpty('No video link yet.');
    return `<video id="player-video" controls playsinline preload="metadata" poster="${esc(lecture.thumbnail || '')}" src="${esc(url)}"></video>`;
  }
  if (type === 'pdf') return playerEmpty('This session is a PDF / notes set. Use the button below to open it.');
  if (type === 'link') return playerEmpty('This lecture opens on an external page. Use the button below.');
  return playerEmpty('The video for this lecture has not been uploaded yet. It will appear here as soon as your admin adds it.');
}

function viewLecture(id) {
  const lecture = lectureById(id);
  if (!lecture) {
    return `<div class="page" style="padding-top:40px"><div class="empty">${svgIcon('video')}<h3>Lecture not found</h3><p>It may have been unpublished or removed.</p><a class="btn btn-ghost" style="margin-top:14px" href="#/lectures">All lectures</a></div></div>`;
  }
  setLast(lecture.id);
  const subject = subjectById(lecture.subjectId) || {};
  const chapter = chapterById(lecture.chapterId);
  const watched = isWatched(lecture.id);
  const upNext = lecturesOf(lecture.subjectId).filter((l) => l.id !== lecture.id).slice(0, 4);
  const external = lecture.sourceType === 'pdf' || lecture.sourceType === 'link';
  const url = lecture.sourceUrl;

  return `
    <div class="player-bar">
      <button class="round-btn" type="button" data-go="#/subject/${esc(lecture.subjectId)}" aria-label="Back">${uiIcon('ui-back')}</button>
      <h1>${esc(lecture.title)}</h1>
      <button class="round-btn" type="button" data-go="#/search" aria-label="Search">${uiIcon('ui-search')}</button>
    </div>
    <div class="player-wrap" id="player-wrap">${playerMarkup(lecture)}</div>
    <div class="player-body">
      <h1>${esc(lecture.title)}</h1>
      <div class="player-meta">
        <span class="meta-chip">${esc(subject.name || 'Lecture')}</span>
        ${chapter ? `<span class="meta-chip">${esc(chapter.title)}</span>` : ''}
        ${lecture.faculty ? `<span class="meta-chip">${esc(lecture.faculty)}</span>` : ''}
        ${lecture.durationMin ? `<span class="meta-chip">${esc(duration(lecture.durationMin))}</span>` : ''}
        ${isUpcoming(lecture) ? `<span class="meta-chip">Starts ${esc(dateLabel(lecture.scheduledAt))}</span>` : ''}
      </div>

      <div class="action-row">
        <button class="btn ${watched ? 'btn-done' : 'btn-primary'}" type="button" data-action="toggle-watched" data-id="${esc(lecture.id)}">
          ${uiIcon('ui-check')} ${watched ? 'Completed' : 'Mark as completed'}
        </button>
        ${
          lecture.notesUrl
            ? `<a class="btn btn-ghost" href="${esc(lecture.notesUrl)}" target="_blank" rel="noopener">${uiIcon('ui-pdf')} Notes</a>`
            : ''
        }
        ${
          external && url
            ? `<a class="btn btn-ghost" href="${esc(url)}" target="_blank" rel="noopener">${svgIcon('external')} Open</a>`
            : ''
        }
      </div>

      <div class="panel">
        <h4>About this lecture</h4>
        <p>${lecture.description ? esc(lecture.description) : '<span class="muted">No description added yet.</span>'}</p>
      </div>

      ${
        lecture.notesUrl
          ? `<div class="panel"><h4>Recording and notes</h4><p class="muted">Notes and PDFs shared by your faculty.</p>
              <a class="btn btn-ghost" style="margin-top:10px" href="${esc(lecture.notesUrl)}" target="_blank" rel="noopener">${uiIcon('ui-download')} Open notes</a>
            </div>`
          : ''
      }

      ${
        upNext.length
          ? `<div class="section">
              <div class="section-head"><h2>Up next in ${esc(subject.name || 'this subject')}</h2></div>
              <div class="lecture-list">${upNext.map((l) => lectureRow(l)).join('')}</div>
            </div>`
          : ''
      }
    </div>`;
}

/* ---------------------------------------------------------------- library + profile */

function viewLibrary() {
  const p = progress();
  const watched = state.content.lectures.filter((l) => p[l.id] && p[l.id].watched);
  const notes = state.content.lectures.filter((l) => l.notesUrl || l.sourceType === 'pdf');

  return `
    ${appbar({ back: '#/home', tagline: 'Library', right: searchButton })}
    ${pageTitle('Your shelf', 'Library')}
    <div class="page">
      <section class="section" style="margin-top:6px">
        <div class="section-head"><h2>Completed lectures</h2><span class="section-sub">${watched.length}</span></div>
        ${
          watched.length
            ? `<div class="lecture-list">${watched.map((l) => lectureRow(l, { showChapter: true })).join('')}</div>`
            : `<div class="empty card">${uiIcon('ui-check', 'mask-ico mask-40')}<h3>Nothing completed yet</h3><p>Mark a lecture as completed and it will show up here.</p></div>`
        }
      </section>
      <section class="section">
        <div class="section-head"><h2>Notes &amp; PDFs</h2><span class="section-sub">${notes.length}</span></div>
        ${
          notes.length
            ? `<div class="lecture-list">${notes.map((l) => lectureRow(l, { showChapter: true })).join('')}</div>`
            : `<div class="empty card">${uiIcon('ui-pdf', 'mask-ico mask-40')}<h3>No notes shared</h3><p>When your admin attaches notes to a lecture, they appear here.</p></div>`
        }
      </section>
    </div>`;
}

function viewProfile() {
  const name = (state.session.student && state.session.student.name) || 'Student';
  const total = state.content.lectures.length;
  const done = watchedCount();
  const percent = total ? Math.round((done / total) * 100) : 0;

  return `
    ${appbar({ tagline: 'Profile', right: `<button class="bar-btn" type="button" data-action="signout" aria-label="Sign out">${svgIcon('logout')}</button>` })}
    <div class="page" style="padding-top:18px">
      <div class="card" style="padding:16px;display:flex;gap:13px;align-items:center">
        <div class="avatar-btn" style="width:52px;height:52px;font-size:19px;border-radius:14px">${esc(name.slice(0, 1).toUpperCase())}</div>
        <div style="min-width:0">
          <div style="font-size:16px;font-weight:700;letter-spacing:-0.01em">${esc(name)}</div>
          <div class="section-sub">${esc(state.content.settings.appName)} student</div>
        </div>
      </div>

      <div class="card" style="padding:15px;margin-top:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <strong style="font-size:13px">Your progress</strong>
          <span class="tag">${percent}%</span>
        </div>
        <div style="height:8px;border-radius:999px;background:var(--canvas);overflow:hidden">
          <div style="height:100%;width:${percent}%;border-radius:999px;background:linear-gradient(90deg,#005aa9,#0fbdf2)"></div>
        </div>
        <p class="section-sub" style="margin-top:8px">${done} of ${total} lectures completed</p>
      </div>

      <section class="section">
        <div class="section-head"><h2>This device</h2></div>
        <div class="card" style="padding:2px 14px">
          <div class="row-line">
            <span>${svgIcon('lock', 'icon icon-sm')} Access</span>
            <b>${state.session.requireCode ? 'Code protected' : 'Open access'}</b>
          </div>
          <div class="row-line">
            <span>${svgIcon('install', 'icon icon-sm')} Install</span>
            <button class="link" type="button" data-action="install">Add to home screen</button>
          </div>
          <div class="row-line">
            <span>${svgIcon('trash', 'icon icon-sm')} Progress</span>
            <button class="link" type="button" data-action="reset-progress">Reset</button>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>Manage</h2></div>
        <div class="card" style="padding:2px 14px">
          <div class="row-line">
            <span>${svgIcon('settings', 'icon icon-sm')} Settings</span>
            <button class="link" type="button" data-go="#/settings">Open</button>
          </div>
          <div class="row-line">
            <span>${svgIcon('lock', 'icon icon-sm')} Admin panel</span>
            <button class="link" type="button" data-action="open-admin">Launch</button>
          </div>
        </div>
      </section>

      ${
        state.content.settings.support
          ? `<div class="panel" style="margin-top:16px"><h4>Need help?</h4><p class="muted">${esc(state.content.settings.support)}</p></div>`
          : ''
      }
      <div style="text-align:center;padding:18px 0 8px;color:#9fb0be;font-size:11px">${esc(state.content.settings.appName)} · for your batch</div>
    </div>`;
}

/* ---------------------------------------------------------------- search */

/* ---------------------------------------------------------------- settings */

function viewSettings() {
  const native = Boolean(window.ALLEN_NATIVE);
  const info = state.session && state.session.native ? 'On this device' : 'This browser';
  return `
    ${appbar({ back: '#/profile', tagline: 'Settings' })}
    <div class="page" style="padding-top:16px">
      <section class="section" style="margin-top:0">
        <div class="section-head"><h2>Appearance</h2></div>
        <div class="card" style="padding:2px 14px">
          <div class="row-line">
            <span>${svgIcon('spark', 'icon icon-sm')} App theme</span>
            <button class="switch" type="button" role="switch" data-action="toggle-theme"
                    aria-checked="${currentTheme() === 'dark' ? 'true' : 'false'}"
                    aria-label="Toggle dark theme"></button>
          </div>
          <div class="row-line">
            <span>${svgIcon('grid', 'icon icon-sm')} Study planner</span>
            <button class="link" type="button" data-go="#/planner">Open</button>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>Admin</h2></div>
        <div class="card" style="padding:14px">
          <p class="section-sub" style="margin:0 0 12px">You control every subject, chapter and lecture. The admin panel opens inside the app.</p>
          <button class="btn btn-primary" type="button" style="width:100%" data-action="open-admin">
            ${svgIcon('settings')} Open admin panel
          </button>
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>Account</h2></div>
        <div class="card" style="padding:2px 14px">
          <div class="row-line">
            <span>${svgIcon('lock', 'icon icon-sm')} Access</span>
            <b>${state.session.requireCode ? 'Code protected' : 'Open access'}</b>
          </div>
          <div class="row-line">
            <span>${svgIcon('logout', 'icon icon-sm')} Session</span>
            <button class="link" type="button" data-action="signout">Sign out</button>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>Your data</h2></div>
        <div class="card" style="padding:2px 14px">
          <div class="row-line">
            <span>${svgIcon('grid', 'icon icon-sm')} Storage</span>
            <b>${native ? 'SQLite · on device' : info}</b>
          </div>
          <div class="row-line">
            <span>${svgIcon('download', 'icon icon-sm')} Backup</span>
            <button class="link" type="button" data-action="export-backup">Export JSON</button>
          </div>
          <div class="row-line">
            <span>${svgIcon('trash', 'icon icon-sm')} Progress</span>
            <button class="link" type="button" data-action="reset-progress">Reset</button>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-head"><h2>About</h2></div>
        <div class="card" style="padding:14px">
          <p class="section-sub" style="margin:0">
            ${esc(state.content.settings.appName)} · lectures, notes and progress stored ${native ? 'on this phone' : 'on your server'}.
            ${native ? 'No internet needed for content you have added.' : ''}
          </p>
        </div>
      </section>
    </div>`;
}

function viewSearch(initial) {
  return `
    ${appbar({ back: '#/home', tagline: 'Search' })}
    <div class="page" style="padding-top:14px">
      <div class="searchbar" style="margin:0 0 6px">
        ${uiIcon('ui-search')}
        <input id="search-input" placeholder="Search chapters, videos &amp; more" value="${esc(initial)}" autocomplete="off" style="flex:1;border:0;background:transparent;outline:none;font-size:14px;min-width:0" />
        <button type="button" class="filter" data-action="clear-search" aria-label="Clear">${uiIcon('ui-close')}</button>
      </div>
    </div>
    <div class="page" id="search-results"></div>`;
}

function renderSearchResults(query) {
  const host = document.getElementById('search-results');
  if (!host) return;
  const q = query.trim().toLowerCase();
  if (!q) {
    host.innerHTML = `<div class="empty">${uiIcon('ui-search', 'mask-ico mask-40')}<h3>Start typing</h3><p>Search across every subject, chapter and lecture you have access to.</p></div>`;
    return;
  }
  const subjects = state.content.subjects.filter((s) => s.name.toLowerCase().includes(q));
  const chapters = state.content.chapters.filter((c) => c.title.toLowerCase().includes(q));
  const lectures = state.content.lectures.filter(
    (l) => l.title.toLowerCase().includes(q) || (l.faculty || '').toLowerCase().includes(q) || (l.description || '').toLowerCase().includes(q)
  );

  if (!subjects.length && !chapters.length && !lectures.length) {
    host.innerHTML = `<div class="empty">${uiIcon('ui-search', 'mask-ico mask-40')}<h3>No matches</h3><p>Nothing found for “${esc(query)}”. Try a different word.</p></div>`;
    return;
  }

  host.innerHTML = `
    ${
      subjects.length
        ? `<div class="result-group"><h3>Subjects</h3><div class="subject-grid">${subjects.map(subjectCard).join('')}</div></div>`
        : ''
    }
    ${
      chapters.length
        ? `<div class="result-group"><h3>Chapters</h3>
            <div class="chips" style="margin:0;padding:0;flex-wrap:wrap;overflow:visible">
              ${chapters
                .map((c) => {
                  const s = subjectById(c.subjectId) || {};
                  return `<button class="chip" type="button" data-go="#/subject/${esc(c.subjectId)}">${esc(c.title)} · ${esc(s.name || '')}</button>`;
                })
                .join('')}
            </div></div>`
        : ''
    }
    ${
      lectures.length
        ? `<div class="result-group"><h3>Lectures</h3><div class="lecture-list">${lectures.map((l) => lectureRow(l, { showChapter: true })).join('')}</div></div>`
        : ''
    }`;
}

/* ---------------------------------------------------------------- actions + binding */

async function handleAction(action, id, element) {
  if (action === 'toggle-watched') {
    const lecture = lectureById(id);
    if (!lecture) return;
    const nowWatched = !isWatched(id);
    setWatched(id, nowWatched);
    element.classList.toggle('btn-done', nowWatched);
    element.classList.toggle('btn-primary', !nowWatched);
    element.innerHTML = `${uiIcon('ui-check')} ${nowWatched ? 'Completed' : 'Mark as completed'}`;
    toast(nowWatched ? 'Marked as completed' : 'Marked as not completed');
    return;
  }

  if (action === 'clear-search') {
    const input = document.getElementById('search-input');
    if (input) {
      input.value = '';
      input.focus();
      renderSearchResults('');
    }
    return;
  }

  if (action === 'signout') {
    if (!confirm('Sign out on this device? Your saved progress stays here.')) return;
    await api('/api/session', { method: 'DELETE' });
    location.hash = '#/home';
    location.reload();
    return;
  }

  if (action === 'reset-progress') {
    if (!confirm('Clear your watched lectures on this device?')) return;
    writeProgress({});
    render();
    toast('Progress cleared');
    return;
  }

  if (action === 'toggle-theme') {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
    render();
    return;
  }

  if (action === 'planner-day') {
    try {
      localStorage.setItem('allenc.plannerDay', id);
    } catch (err) {
      /* private mode */
    }
    render();
    return;
  }

  if (action === 'open-admin') {
    location.href = window.ALLEN_NATIVE ? '/admin.html' : '/admin';
    return;
  }

  if (action === 'export-backup') {
    if (!window.ALLEN_NATIVE || !window.AllenNative.exportBackup) {
      toast('Backups are available in the Android app.');
      return;
    }
    const result = JSON.parse(window.AllenNative.exportBackup() || '{}');
    toast(result.ok ? `Backup saved to ${result.path}` : result.error || 'Could not write the backup');
    return;
  }

  if (action === 'install') {
    if (window.ALLEN_NATIVE) {
      toast('You are already using the installed app.');
      return;
    }
    if (state.installPrompt) {
      state.installPrompt.prompt();
      const choice = await state.installPrompt.userChoice;
      state.installPrompt = null;
      if (choice.outcome === 'accepted') toast('Installing…');
    } else {
      toast('Use your browser menu → “Add to Home screen”.');
    }
  }
}

function bindPage(page) {
  if (page === 'search') {
    const input = document.getElementById('search-input');
    if (input) {
      const start = state.route.params.get('q') || '';
      renderSearchResults(start);
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
      let timer = null;
      input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          renderSearchResults(input.value);
          const q = input.value.trim();
          history.replaceState(null, '', q ? `#/search?q=${encodeURIComponent(q)}` : '#/search');
        }, 140);
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') navigate('#/home');
      });
    }
    return;
  }

  if (page === 'lecture') attachHls(document.getElementById('player-video'));
}

function attachHls(video) {
  if (!video) return;
  const lecture = lectureById(state.route.seg[1]);
  if (!lecture || lecture.sourceType !== 'hls') return;
  if (video.canPlayType('application/vnd.apple.mpegurl')) return;
  if (!window.Hls || !window.Hls.isSupported()) {
    video.insertAdjacentHTML(
      'afterend',
      `<div class="player-empty" style="position:absolute;inset:0;display:grid;place-items:center"><p>This browser can't play HLS streams. Open this lecture in Safari, or ask your admin for an MP4 or YouTube link.</p></div>`
    );
    video.remove();
    return;
  }
  const hls = new window.Hls({ enableWorker: true });
  hls.loadSource(lecture.sourceUrl);
  hls.attachMedia(video);
}

/* ---------------------------------------------------------------- fatal */

function renderFatal(message) {
  nav.hidden = true;
  view.innerHTML = `
    <div class="page" style="padding-top:56px">
      <div class="empty">
        ${svgIcon('lock')}
        <h3>Can't reach the server</h3>
        <p>${esc(message || 'Check your connection and try again.')}</p>
        <button class="btn btn-primary" style="margin-top:16px" type="button" id="retry-btn">Retry</button>
      </div>
    </div>`;
  const retry = document.getElementById('retry-btn');
  if (retry) retry.addEventListener('click', () => location.reload());
}

/* ---------------------------------------------------------------- keyboard + pwa */

document.addEventListener('keydown', (event) => {
  const target = event.target;
  if (target && target.matches && target.matches('[data-go][role="button"]') && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    navigate(target.dataset.go);
    return;
  }
  if (event.key === '/' && !/input|textarea/i.test(document.activeElement.tagName)) {
    event.preventDefault();
    navigate('#/search');
  }
});

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  state.installPrompt = event;
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

/* never leave the splash up if something stalls */
setTimeout(() => hideSplash(0), 2500);

boot();
