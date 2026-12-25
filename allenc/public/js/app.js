'use strict';
/* AllenC — student app. Vanilla JS, hash routing, no build step. */

const view = document.getElementById('view');
const nav = document.getElementById('nav');
const toastEl = document.getElementById('toast');

const state = {
  session: null,
  content: null,
  route: null,
  installPrompt: null,
};

/* ---------------------------------------------------------------- utils */

const esc = (value) =>
  String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICONS = {
  home: '<path d="M4 10.6 12 4l8 6.6V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
  grid: '<path d="M12 3 3 8l9 5 9-5z"/><path d="m3 13 9 5 9-5"/>',
  play: '<path d="m8 5.5 11 6.5-11 6.5z"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9.5 5 2.5-5 2.5z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
  back: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m4.5 12.5 5 5L20 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  download: '<path d="M12 4v10"/><path d="m8 11 4 4 4-4"/><path d="M5 19h14"/>',
  bell: '<path d="M18 15v-5a6 6 0 1 0-12 0v5l-2 3h16z"/><path d="M10 21h4"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  spark: '<path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7L4.5 11 10.1 9z"/>',
  install: '<path d="M12 3v9"/><path d="m8.5 9.5 3.5 3.5 3.5-3.5"/><path d="M5 16v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
  logout: '<path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3"/><path d="m16 16 4-4-4-4"/><path d="M20 12H9"/>',
  external: '<path d="M14 4h6v6"/><path d="m20 4-8.5 8.5"/><path d="M18 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13h10l1-13"/>',
};

const svgIcon = (name, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

async function api(path, options = {}) {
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
    /* storage may be full or blocked */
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
const colorOf = (lecture) => (subjectById(lecture.subjectId) || {}).color || '#5b45f5';

function iconUrl(icon) {
  if (!icon) return '/assets/subjects/general.svg';
  if (icon.startsWith('/') || icon.startsWith('http')) return icon;
  return `/assets/subjects/${encodeURIComponent(icon)}.svg`;
}

/** Tintable subject icon: an SVG/PNG used as a CSS mask so it takes the tile colour. */
function subjectIcon(icon, cls = '') {
  const url = iconUrl(icon);
  return `<i class="mask-ico ${cls}" style="-webkit-mask-image:url('${esc(url)}');mask-image:url('${esc(url)}')"></i>`;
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

/* ---------------------------------------------------------------- boot */

async function boot() {
  try {
    state.session = await api('/api/session');
  } catch {
    renderFatal();
    return;
  }
  document.title = state.session.appName || 'AllenC';
  if (!state.session.unlocked) {
    renderGate();
    return;
  }
  try {
    state.content = await api('/api/content');
  } catch (err) {
    if (err.status === 401) {
      renderGate();
      return;
    }
    renderFatal(err.message);
    return;
  }
  nav.hidden = false;
  render();
}

/* ---------------------------------------------------------------- gate */

function renderGate(message = '') {
  nav.hidden = true;
  const requireCode = state.session ? state.session.requireCode : true;
  const appName = (state.session && state.session.appName) || 'AllenC';
  view.innerHTML = `
    <div class="gate">
      <form class="gate-card" id="gate-form" autocomplete="on">
        <div class="gate-badge">${svgIcon('lock')}</div>
        <h1>${esc(appName)}</h1>
        <p class="lead">${requireCode ? 'Enter your name and the access code shared by your mentor to open your lectures.' : 'Tell us your name so your progress is saved on this device.'}</p>
        <div class="field">
          <label for="gate-name">Your name</label>
          <input id="gate-name" name="name" placeholder="e.g. Aarav" autocomplete="name" maxlength="60" required />
        </div>
        ${
          requireCode
            ? `<div class="field">
                <label for="gate-code">Access code</label>
                <input id="gate-code" name="code" placeholder="ALNC-2026" autocomplete="off" autocapitalize="characters" maxlength="40" required />
              </div>`
            : ''
        }
        <button class="btn btn-primary" type="submit">${requireCode ? 'Unlock my lectures' : 'Continue'}</button>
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
      btn.textContent = requireCode ? 'Unlock my lectures' : 'Continue';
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
  const map = { '': 'home', home: 'home', subjects: 'subjects', subject: 'subjects', lectures: 'lectures', lecture: 'lectures', library: 'lectures', search: 'home', profile: 'profile' };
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
  else if (page === 'profile') view.innerHTML = viewProfile();
  else if (page === 'search') view.innerHTML = viewSearch(params.get('q') || '');
  else view.innerHTML = viewHome();

  setActiveNav();
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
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

function heroHeader(greeting, name, showSearch = true) {
  return `
    <header class="hero">
      <div class="hero-top">
        <div class="avatar">${esc((name || 'S').slice(0, 1).toUpperCase())}</div>
        <div class="hero-id">
          <p class="eyebrow">${esc(greeting)}</p>
          <h1>${esc(name || 'Student')}</h1>
        </div>
        <button class="icon-btn" type="button" data-go="#/search" aria-label="Search">
          ${svgIcon('search')}
        </button>
      </div>
      ${
        showSearch
          ? `<div class="search" data-go="#/search" role="button" tabindex="0" aria-label="Search subjects, chapters and lectures">
              ${svgIcon('search', 'icon icon-sm')}
              <span class="ph">Search subjects, chapters, lectures</span>
              <kbd>/</kbd>
            </div>`
          : ''
      }
    </header>`;
}

function resumeCard() {
  const p = progress();
  const last = p.__last ? lectureById(p.__last) : null;
  const fallback = (state.content.lectures || []).find((l) => l.sourceType !== 'none' && !isUpcoming(l));
  const lecture = last || fallback;
  if (!lecture) return '';
  const subject = subjectById(lecture.subjectId) || {};
  return `
    <div class="lift">
      <button class="card resume" type="button" data-go="#/lecture/${esc(lecture.id)}">
        <div class="resume-thumb" style="background:${esc(subject.color || '#5b45f5')}22;color:${esc(subject.color || '#5b45f5')}">
          ${subjectIcon(subject.icon, 'mask-40')}
        </div>
        <div class="resume-body">
          <p class="kicker">${last ? 'Continue where you left off' : 'Start here'}</p>
          <h3>${esc(lecture.title)}</h3>
          <div class="resume-meta">
            <span>${esc(subject.name || 'Lecture')}</span>
            ${lecture.durationMin ? `<span class="dot"></span><span>${esc(duration(lecture.durationMin))}</span>` : ''}
          </div>
        </div>
        <div class="resume-go">${svgIcon('play', 'icon icon-sm')}</div>
      </button>
    </div>`;
}

function lectureRow(lecture, options = {}) {
  const subject = subjectById(lecture.subjectId) || {};
  const chapter = chapterById(lecture.chapterId);
  const up = isUpcoming(lecture);
  const watched = isWatched(lecture.id);
  const hasVideo = lecture.sourceType && lecture.sourceType !== 'none';
  const meta = [subject.name, lecture.faculty, duration(lecture.durationMin)].filter(Boolean);
  return `
    <button class="lecture-row" type="button" data-go="#/lecture/${esc(lecture.id)}">
      <div class="thumb" style="--c:${esc(subject.color || '#5b45f5')}">
        ${lecture.thumbnail ? `<img src="${esc(lecture.thumbnail)}" alt="" loading="lazy" />` : hasVideo ? svgIcon('play') : subjectIcon(subject.icon, 'mask-26')}
        ${watched ? `<span class="done">${svgIcon('check', 'icon')}</span>` : ''}
        ${lecture.durationMin ? `<span class="pill">${esc(duration(lecture.durationMin))}</span>` : ''}
      </div>
      <div class="lecture-info">
        <h3>${esc(lecture.title)}</h3>
        <div class="lecture-sub">
          ${meta.map((m) => `<span>${esc(m)}</span>`).join('<span class="dot"></span>')}
        </div>
        <div class="lecture-sub" style="margin-top:6px;gap:6px">
          ${up ? `<span class="tag soon">Starts ${esc(dateLabel(lecture.scheduledAt))}</span>` : ''}
          ${!up && lecture.free ? '<span class="tag free">Free</span>' : ''}
          ${chapter && options.showChapter ? `<span class="tag">${esc(chapter.title)}</span>` : ''}
          ${!hasVideo && !up ? '<span class="tag">Video coming soon</span>' : ''}
        </div>
      </div>
    </button>`;
}

function viewHome() {
  const content = state.content;
  const name = (state.session.student && state.session.student.name) || 'Student';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const announcement = (content.announcements || [])[0];
  const upcoming = content.lectures.filter(isUpcoming).sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  const latest = content.lectures
    .filter((l) => !isUpcoming(l))
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || (a.order || 0) - (b.order || 0));

  if (!content.subjects.length && !content.lectures.length) {
    return `
      ${heroHeader(greeting, name)}
      <div class="page">
        <div class="lift"><div class="empty card" style="padding:34px 20px">
          ${svgIcon('spark')}
          <h3>Nothing published yet</h3>
          <p>Your admin hasn't added any subjects or lectures. Open the admin panel to add your first subject.</p>
          <a class="btn btn-ghost" style="margin-top:14px" href="/admin">Open admin panel</a>
        </div></div>
      </div>`;
  }

  return `
    ${heroHeader(greeting, name)}
    <div class="page">
      ${resumeCard()}
      ${
        announcement
          ? `<div class="banner">
              ${svgIcon('bell')}
              <div>
                <h3>${esc(announcement.title)}</h3>
                ${announcement.body ? `<p>${esc(announcement.body)}</p>` : ''}
              </div>
            </div>`
          : ''
      }

      ${
        content.subjects.length
          ? `<section class="section">
              <div class="section-head">
                <div>
                  <h2>Your subjects</h2>
                  <p class="section-sub">${content.subjects.length} subjects · ${content.lectures.length} lectures</p>
                </div>
                <a class="link" href="#/subjects">See all ${svgIcon('next', 'icon icon-sm')}</a>
              </div>
              <div class="subject-grid">
                ${content.subjects
                  .slice(0, 4)
                  .map(
                    (s) => `
                  <button class="subject-card" type="button" style="--c:${esc(s.color)}" data-go="#/subject/${esc(s.id)}">
                    <span class="subject-icon">${subjectIcon(s.icon)}</span>
                    <span class="subject-name">${esc(s.name)}</span>
                    <span class="subject-meta">${s.lectureCount} lecture${s.lectureCount === 1 ? '' : 's'}</span>
                  </button>`
                  )
                  .join('')}
              </div>
            </section>`
          : ''
      }

      ${
        upcoming.length
          ? `<section class="section">
              <div class="section-head"><h2>Live &amp; upcoming</h2></div>
              <div class="lecture-list">
                ${upcoming.slice(0, 3).map((l) => lectureRow(l, { showChapter: true })).join('')}
              </div>
            </section>`
          : ''
      }

      ${
        latest.length
          ? `<section class="section">
              <div class="section-head">
                <h2>Latest lectures</h2>
                <a class="link" href="#/lectures">View all ${svgIcon('next', 'icon icon-sm')}</a>
              </div>
              <div class="lecture-list">${latest.slice(0, 5).map((l) => lectureRow(l, { showChapter: true })).join('')}</div>
            </section>`
          : ''
      }
    </div>`;
}

/* ---------------------------------------------------------------- subjects */

function viewSubjects() {
  const subjects = state.content.subjects;
  return `
    <header class="hero" style="padding-bottom:34px">
      <div class="hero-top">
        <button class="icon-btn" type="button" data-go="#/home" aria-label="Back">${svgIcon('back')}</button>
        <div class="hero-id">
          <p class="eyebrow">Browse</p>
          <h1>Subjects</h1>
        </div>
        <button class="icon-btn" type="button" data-go="#/search" aria-label="Search">${svgIcon('search')}</button>
      </div>
    </header>
    <div class="page" style="margin-top:18px">
      ${
        subjects.length
          ? `<div class="subject-grid">
              ${subjects
                .map(
                  (s) => `
                <button class="subject-card" type="button" style="--c:${esc(s.color)}" data-go="#/subject/${esc(s.id)}">
                  <span class="subject-icon">${subjectIcon(s.icon)}</span>
                  <span class="subject-name">${esc(s.name)}</span>
                  <span class="subject-meta">${s.chapterCount} chapters · ${s.lectureCount} lectures</span>
                </button>`
                )
                .join('')}
            </div>`
          : `<div class="empty">${svgIcon('grid')}<h3>No subjects yet</h3><p>Add a subject from the admin panel to see it here.</p></div>`
      }
    </div>`;
}

function viewSubject(id) {
  const subject = subjectById(id);
  if (!subject) {
    return `<div class="page" style="padding-top:40px"><div class="empty">${svgIcon('grid')}<h3>Subject not found</h3><p>It may have been unpublished.</p><a class="btn btn-ghost" style="margin-top:14px" href="#/subjects">All subjects</a></div></div>`;
  }
  const chapters = chaptersOf(id);
  const lectures = lecturesOf(id);
  const watched = lectures.filter((l) => isWatched(l.id)).length;
  const loose = lectures.filter((l) => !l.chapterId || !chapterById(l.chapterId));

  return `
    <header class="subject-head" style="--c:${esc(subject.color)}">
      <button class="back" type="button" data-go="#/subjects">${svgIcon('back', 'icon icon-sm')} All subjects</button>
      <div class="subject-head-inner">
        <div class="big-icon">${subjectIcon(subject.icon)}</div>
        <div>
          <h1>${esc(subject.name)}</h1>
          <p>${esc(subject.description || `${lectures.length} lectures ready for you`)}</p>
        </div>
      </div>
    </header>
    <div class="page">
      <div class="card lift" style="padding:0">
        <div class="stat-row">
          <div class="stat"><b>${chapters.length}</b><span>Chapters</span></div>
          <div class="stat"><b>${lectures.length}</b><span>Lectures</span></div>
          <div class="stat"><b>${watched}</b><span>Completed</span></div>
        </div>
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
          : `<div class="empty" style="margin-top:26px">${svgIcon('video')}<h3>No lectures yet</h3><p>This subject is published but your admin hasn't added lectures to it.</p></div>`
      }

      ${
        loose.length
          ? `<div class="chapter-block">
              <h3 class="chapter-title"><span class="num">${svgIcon('file', 'icon icon-sm')}</span>More lectures</h3>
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
    <header class="hero" style="padding-bottom:30px">
      <div class="hero-top">
        <div class="hero-id">
          <p class="eyebrow">Library</p>
          <h1>All lectures</h1>
        </div>
        <button class="icon-btn" type="button" data-go="#/search" aria-label="Search">${svgIcon('search')}</button>
      </div>
    </header>
    <div class="page" style="margin-top:16px">
      <div class="chips" style="margin:0 -18px 6px">
        <button class="chip ${filter === 'all' ? 'active' : ''}" type="button" data-go="#/lectures">All</button>
        ${subjects
          .map(
            (s) => `<button class="chip ${filter === s.id ? 'active' : ''}" type="button" data-go="#/lectures?subject=${esc(s.id)}">${esc(s.name)}</button>`
          )
          .join('')}
      </div>
      ${
        list.length
          ? `<div class="lecture-list" style="margin-top:10px">${list.map((l) => lectureRow(l, { showChapter: true })).join('')}</div>`
          : `<div class="empty">${svgIcon('video')}<h3>No lectures here</h3><p>Try another subject, or ask your admin to publish content.</p></div>`
      }
      <div class="section" style="margin-top:22px">
        <div class="section-head"><h2>Saved for later</h2><a class="link" href="#/library">Library ${svgIcon('next', 'icon icon-sm')}</a></div>
        <p class="section-sub">Lectures you have finished and notes you can download live in your library.</p>
      </div>
    </div>`;
}

/* ---------------------------------------------------------------- player */

function youtubeId(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : '';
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
  if (type === 'pdf') {
    return `<div class="player-empty">${svgIcon('file')}<p>This session is a PDF / notes set. Use the button below to open it.</p></div>`;
  }
  if (type === 'link') {
    return `<div class="player-empty">${svgIcon('external')}<p>This lecture opens on an external page. Use the button below.</p></div>`;
  }
  return playerEmpty('The video for this lecture has not been uploaded yet. It will appear here as soon as your admin adds it.');
}

function playerEmpty(text) {
  return `<div class="player-empty">${svgIcon('video')}<p>${esc(text)}</p></div>`;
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
      <button class="round-btn" type="button" data-go="#/subject/${esc(lecture.subjectId)}" aria-label="Back">${svgIcon('back')}</button>
      <h1>${esc(lecture.title)}</h1>
      <button class="round-btn" type="button" data-go="#/search" aria-label="Search">${svgIcon('search')}</button>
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
          ${svgIcon('check', 'icon icon-sm')} ${watched ? 'Completed' : 'Mark as completed'}
        </button>
        ${
          lecture.notesUrl
            ? `<a class="btn btn-ghost" href="${esc(lecture.notesUrl)}" target="_blank" rel="noopener">${svgIcon('download', 'icon icon-sm')} Notes</a>`
            : ''
        }
        ${
          external && url
            ? `<a class="btn btn-ghost" href="${esc(url)}" target="_blank" rel="noopener">${svgIcon('external', 'icon icon-sm')} Open</a>`
            : ''
        }
      </div>

      <div class="panel">
        <h4>About this lecture</h4>
        <p>${lecture.description ? esc(lecture.description) : '<span class="muted">No description added yet.</span>'}</p>
      </div>

      ${
        lecture.notesUrl || lecture.sourceType === 'pdf'
          ? `<div class="panel"><h4>Study material</h4><p class="muted">Notes and PDFs shared by your faculty.</p>
              ${lecture.notesUrl ? `<a class="btn btn-ghost" style="margin-top:10px" href="${esc(lecture.notesUrl)}" target="_blank" rel="noopener">${svgIcon('file', 'icon icon-sm')} Open notes</a>` : ''}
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
    <header class="hero" style="padding-bottom:30px">
      <div class="hero-top">
        <div class="hero-id">
          <p class="eyebrow">Your shelf</p>
          <h1>Library</h1>
        </div>
        <button class="icon-btn" type="button" data-go="#/search" aria-label="Search">${svgIcon('search')}</button>
      </div>
    </header>
    <div class="page" style="margin-top:18px">
      <section class="section" style="margin-top:0">
        <div class="section-head"><h2>Completed lectures</h2><span class="section-sub">${watched.length}</span></div>
        ${
          watched.length
            ? `<div class="lecture-list">${watched.map((l) => lectureRow(l, { showChapter: true })).join('')}</div>`
            : `<div class="empty card">${svgIcon('check')}<h3>Nothing completed yet</h3><p>Mark a lecture as completed and it will show up here.</p></div>`
        }
      </section>
      <section class="section">
        <div class="section-head"><h2>Notes &amp; PDFs</h2><span class="section-sub">${notes.length}</span></div>
        ${
          notes.length
            ? `<div class="lecture-list">${notes.map((l) => lectureRow(l, { showChapter: true })).join('')}</div>`
            : `<div class="empty card">${svgIcon('file')}<h3>No notes shared</h3><p>When your admin attaches notes to a lecture, they appear here.</p></div>`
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
    <header class="hero" style="padding-bottom:52px">
      <div class="hero-top">
        <div class="avatar" style="width:54px;height:54px;border-radius:18px;font-size:20px">${esc(name.slice(0, 1).toUpperCase())}</div>
        <div class="hero-id">
          <p class="eyebrow">Signed in</p>
          <h1>${esc(name)}</h1>
        </div>
        <button class="icon-btn" type="button" data-action="signout" aria-label="Sign out">${svgIcon('logout')}</button>
      </div>
    </header>
    <div class="page">
      <div class="card lift" style="padding:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <strong style="font-size:13.5px">Progress</strong>
          <span class="tag free">${percent}%</span>
        </div>
        <div style="height:9px;border-radius:999px;background:#f1eff9;overflow:hidden">
          <div style="height:100%;width:${percent}%;border-radius:999px;background:linear-gradient(90deg,#5b45f5,#8f7bff)"></div>
        </div>
        <p class="section-sub" style="margin-top:8px">${done} of ${total} lectures completed</p>
      </div>

      <section class="section">
        <div class="section-head"><h2>This device</h2></div>
        <div class="card" style="padding:4px 14px">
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
        <div class="card" style="padding:14px">
          <p class="section-sub" style="margin:0 0 10px">You own this app. Add subjects, chapters and lectures from the admin panel.</p>
          <a class="btn btn-primary" href="/admin" style="width:100%">${svgIcon('external', 'icon icon-sm')} Open admin panel</a>
        </div>
      </section>

      ${
        state.content.settings.support
          ? `<div class="panel" style="margin-top:18px"><h4>Need help?</h4><p class="muted">${esc(state.content.settings.support)}</p></div>`
          : ''
      }
      <div style="text-align:center;padding:20px 0 8px;color:#a6a2bd;font-size:11.5px">${esc(state.content.settings.appName)} · built for your batch</div>
    </div>`;
}

/* ---------------------------------------------------------------- search */

function viewSearch(initial) {
  return `
    <header class="hero" style="padding-bottom:26px">
      <div class="hero-top">
        <button class="icon-btn" type="button" data-go="#/home" aria-label="Back">${svgIcon('back')}</button>
        <div class="hero-id">
          <p class="eyebrow">Find anything</p>
          <h1>Search</h1>
        </div>
      </div>
      <div class="search" style="margin-top:16px">
        ${svgIcon('search', 'icon icon-sm')}
        <input id="search-input" placeholder="Subjects, chapters, lectures" value="${esc(initial)}" autocomplete="off" />
        <button type="button" class="chip" data-action="clear-search" style="padding:4px 10px;font-size:11px">Clear</button>
      </div>
    </header>
    <div class="page" id="search-results" style="margin-top:8px"></div>`;
}

function renderSearchResults(query) {
  const host = document.getElementById('search-results');
  if (!host) return;
  const q = query.trim().toLowerCase();
  if (!q) {
    host.innerHTML = `<div class="empty">${svgIcon('search')}<h3>Start typing</h3><p>Search across every subject, chapter and lecture you have access to.</p></div>`;
    return;
  }
  const subjects = state.content.subjects.filter((s) => s.name.toLowerCase().includes(q));
  const chapters = state.content.chapters.filter((c) => c.title.toLowerCase().includes(q));
  const lectures = state.content.lectures.filter(
    (l) =>
      l.title.toLowerCase().includes(q) ||
      (l.faculty || '').toLowerCase().includes(q) ||
      (l.description || '').toLowerCase().includes(q)
  );

  if (!subjects.length && !chapters.length && !lectures.length) {
    host.innerHTML = `<div class="empty">${svgIcon('search')}<h3>No matches</h3><p>Nothing found for “${esc(query)}”. Try a different word.</p></div>`;
    return;
  }

  host.innerHTML = `
    ${
      subjects.length
        ? `<div class="result-group"><h3>Subjects</h3>
            <div class="subject-grid">
              ${subjects
                .map(
                  (s) => `<button class="subject-card" type="button" style="--c:${esc(s.color)}" data-go="#/subject/${esc(s.id)}">
                    <span class="subject-icon">${subjectIcon(s.icon)}</span>
                    <span class="subject-name">${esc(s.name)}</span>
                    <span class="subject-meta">${s.lectureCount} lectures</span>
                  </button>`
                )
                .join('')}
            </div></div>`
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
        ? `<div class="result-group"><h3>Lectures</h3>
            <div class="lecture-list">${lectures.map((l) => lectureRow(l, { showChapter: true })).join('')}</div></div>`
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
    element.innerHTML = `${svgIcon('check', 'icon icon-sm')} ${nowWatched ? 'Completed' : 'Mark as completed'}`;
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

  if (action === 'install') {
    if (state.installPrompt) {
      state.installPrompt.prompt();
      const choice = await state.installPrompt.userChoice;
      state.installPrompt = null;
      if (choice.outcome === 'accepted') toast('Installing…');
    } else {
      toast('Use your browser menu → “Add to Home screen”.');
    }
  }

  if (action === 'hls') {
    // handled after render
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

  if (page === 'lecture') {
    attachHls(document.getElementById('player-video'));
  }
}

function attachHls(video) {
  if (!video) return;
  const lecture = lectureById(state.route.seg[1]);
  if (!lecture || lecture.sourceType !== 'hls') return;
  if (video.canPlayType('application/vnd.apple.mpegurl')) return; // native support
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
    <div class="page" style="padding-top:60px">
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

boot();
