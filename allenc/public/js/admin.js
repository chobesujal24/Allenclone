'use strict';
/* AllenC — admin panel. Everything the student app shows is edited here. */

try {
  const preferred=window.__nativeKV ? window.__nativeKV.get('allenc.theme') : localStorage.getItem('allenc.theme');
  document.documentElement.dataset.theme=preferred==='light' ? 'light' : 'dark';
  if (window.AllenNative?.setChrome) window.AllenNative.setChrome(preferred==='light',false);
} catch (_) { /* keep dark default */ }
const root = document.getElementById('root');
const toastEl = document.getElementById('toast');
const modalHost = document.getElementById('modal-host');

const state = {
  data: null,
  tab: 'overview',
  icons: [],
  lectureFilter: { q: '', subject: 'all', status: 'all' },
  unsaved: new Set(), // tabs holding a draft that has not been saved
};

/* ---------------------------------------------------------------- helpers */

const esc = (value) =>
  String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5z"/><path d="m3 13 9 5 9-5"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9.5 5 2.5-5 2.5z"/>',
  megaphone: '<path d="M4 10v4a1 1 0 0 0 1 1h2l4 4V5L7 9H5a1 1 0 0 0-1 1z"/><path d="M16 8a5 5 0 0 1 0 8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 8.96 4.6H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/>',
  logout: '<path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3"/><path d="m16 16 4-4-4-4"/><path d="M20 12H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13h10l1-13"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/>',
  external: '<path d="M14 4h6v6"/><path d="m20 4-8.5 8.5"/><path d="M18 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  check: '<path d="m4.5 12.5 5 5L20 7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  upload: '<path d="M12 20V8"/><path d="m7.5 12.5 4.5-4.5 4.5 4.5"/><path d="M5 4h14"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8-8"/><path d="m15 8 2 2"/><path d="m18 5 2 2"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M15 5H5a2 2 0 0 0-2 2v10"/>',
  spark: '<path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7L4.5 11 10.1 9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>',
  up: '<path d="m7 14 5-5 5 5"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2.500"/><path d="M9 4a3 3 0 0 1 6 0"/><path d="m9 13 2 2 4-4"/>',
  calendar: '<rect x="4" y="5" width="16" height="16" rx="2.500"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  image: '<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><circle cx="9" cy="10" r="1.600"/><path d="m5 18 5-5 3 3 2.500-2.500L20 18"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>',
  chart: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  sync: '<path d="M21 12a9 9 0 0 1-15.4 6.4L3 16"/><path d="M3 12a9 9 0 0 1 15.4-6.4L21 8"/><path d="M3 20v-4h4"/><path d="M21 4v4h-4"/>',
};

const svgIcon = (name, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

window.adminToast = toast;

function toast(message, kind = '') {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  toastEl.style.background = kind === 'error' ? '#8f2327' : '#16142a';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

async function api(path, options = {}) {
  const cloud = window.AllenCloud;
  if (typeof window.__nativeRequest === 'function') { const answer = await window.__nativeRequest(path, options); cloud?.wrote(path, options, answer); return answer; }
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...cloud?.headers() },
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
    throw err;
  }
  cloud?.wrote(path, options, data);
  return data;
}

const maskIcon = (icon, extra = '') => {
  if (/^(?:https?:\/\/|\/(?:uploads|assets)\/)/i.test(icon || '')) return `<img alt="" src="${esc(icon)}" class="custom-art" />`;
  const url = !icon ? '/assets/subjects/general.svg' : `/assets/subjects/${encodeURIComponent(icon)}.svg`;
  return `<i class="mask-ico ${extra}" style="-webkit-mask-image:url('${esc(url)}');mask-image:url('${esc(url)}')"></i>`;
};

const subjectById = (id) => (state.data.subjects || []).find((s) => s.id === id);
const chapterById = (id) => (state.data.chapters || []).find((c) => c.id === id);

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });
}

const STATUS_LABEL = { youtube: 'YouTube', mp4: 'MP4 video', hls: 'HLS stream', pdf: 'PDF / notes', link: 'External link', none: 'No video yet' };

function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ---------------------------------------------------------------- boot */

async function boot() {
  const cloud = window.AllenCloud;
  try {
    // With accounts on, the signed-in user is the admin of their own library. No second password.
    if (cloud?.enabled && !await cloud.start()) return renderAccountLogin('account');
    state.data = await api('/api/admin/data');
  } catch (err) {
    if (cloud?.enabled && err.status === 401) {
      const session = await api('/api/session').catch(() => ({}));
      return renderAccountLogin(session.account ? 'pin' : 'account');
    }
    if (err.status === 401) {
      renderLogin();
      return;
    }
    root.innerHTML = `<div class="login-wrap"><div class="login-card" style="grid-template-columns:1fr"><div class="login-form"><h1>Something went wrong</h1><p class="sub">${esc(err.message)}</p><button class="btn btn-primary" id="boot-retry">Retry</button></div></div></div>`;
    const retry = document.getElementById('boot-retry');
    if (retry) retry.addEventListener('click', () => location.reload());
    return;
  }
  try {
    const icons = await api('/api/icons');
    state.icons = icons.icons || [];
  } catch {
    state.icons = ['physics', 'chemistry', 'maths', 'biology', 'general'];
  }
  const query = new URLSearchParams(location.search);
  if (query.has('setup')) { state.tab = 'setup'; window.AdminSetup.open(query.get('setup')); history.replaceState(null, '', location.pathname); }
  renderShell();
  if (query.has('backup')) {
    history.replaceState(null, '', location.pathname);
    viewBackup();
  }
  cloud?.sync?.({ quiet: true });
  window.AllenSync?.bind?.({ api, cloud });
}

/* The account sign-in, or the PIN its owner chose. */
function renderAccountLogin(kind, message = '') {
  const pin = kind === 'pin', cloud = window.AllenCloud;
  root.innerHTML = `<div class="login-wrap"><div class="login-card login-single"><form class="login-form" id="login-form">
      <img src="/assets/img/allen-round.png" alt="" width="52" height="52" />
      <h1>${pin ? 'Enter your admin PIN' : 'Sign in to your account'}</h1>
      <p class="sub">${pin ? 'You turned this on in Settings.' : 'Everyone manages their own library. Use the same sign-in as the app.'}</p>
      ${pin ? '<div class="field"><label for="password">Admin PIN</label><input class="input" id="password" type="password" inputmode="numeric" autocomplete="off" maxlength="8" required autofocus /></div>'
        : `<div class="field"><label for="login">Email or access code</label><input class="input" id="login" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="120" placeholder="you@example.com" required autofocus /></div>
           <div class="field" id="login-email" hidden><label for="email">Email of this account</label><input class="input" id="email" type="email" autocomplete="email" autocapitalize="none" maxlength="120" /></div>
           <div class="field"><label for="password">Password</label><input class="input" id="password" type="password" autocomplete="current-password" required /></div>`}
      <button class="btn btn-primary" type="submit">${svgIcon('lock', 'icon icon-sm')} ${pin ? 'Open admin' : 'Sign in'}</button>
      <div class="error" id="login-error" role="alert">${esc(message)}</div>
      ${pin ? '<button class="btn btn-ghost" type="button" data-act="logout">Sign out of this account</button>' : '<div class="login-hint">New here? <a href="/">Create an account in the app</a>.</div>'}
    </form></div></div>`;
  const form = document.getElementById('login-form'), error = document.getElementById('login-error'), value = (id) => document.getElementById(id)?.value || '';
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]');
    button.disabled = true; error.textContent = '';
    try {
      if (pin) cloud.setPin((await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: value('password') }) })).pin);
      else await cloud.signIn({ login: value('login'), email: value('email'), password: value('password') });
      await boot();
    } catch (err) {
      if (err.code === 'needs_email') document.getElementById('login-email').hidden = false;
      error.textContent = err.message; button.disabled = false;
    }
  });
}

/** Everything another device changed appears here too, unless that would wipe unsaved work. */
window.AllenCloud?.on?.((type, detail) => {
  if (type === 'status') document.querySelectorAll('[data-sync]').forEach((el) => { el.dataset.state = detail.state; el.querySelector('span').textContent = syncLabel(detail); });
  if (type === 'notice') toast(detail.message, 'error');
  if (type === 'signedout') renderAccountLogin('account', detail.message);
  if (type === 'change') window.AllenSync?.hydrateFromCloud?.();
  if (type === 'change' && state.data) {
    const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (state.unsaved.size || typing || modalHost.firstElementChild) toast('Updated on another device. Save or close this first to see it.');
    else reload().catch(() => {});
  }
});
const syncLabel = (s) => {
  const base = s.text || 'Ready';
  if (!s.at || s.state === 'syncing') return base;
  const sec = Math.max(0, Math.round((Date.now() - s.at) / 1000));
  const ago = sec < 15 ? 'just now' : sec < 60 ? `${sec}s ago` : sec < 3600 ? `${Math.round(sec / 60)}m ago` : `${Math.round(sec / 3600)}h ago`;
  return `${base} · ${ago}`;
};
const syncChip = () => { if (!window.AllenCloud?.enabled) return ''; const s = window.AllenCloud.status(); return `<button class="sync-chip" type="button" data-act="sync-now" data-sync data-state="${s.state}" title="Last synced: ${s.at ? esc(new Date(s.at).toLocaleString()) : 'not yet'} — click to sync"><i></i><span>${esc(syncLabel(s))}</span></button>`; };

/* ---------------------------------------------------------------- login */

function renderLogin(message = '') {
  root.innerHTML = `
    <div class="login-wrap">
      <div class="login-card">
        <div class="login-art">
          <div class="brand-mark">
            <span class="glyph" style="overflow:hidden;background:#fff"><img src="/assets/img/allen-round.png" alt="" style="width:100%;height:100%;object-fit:cover" /></span>
            <span>
              <span class="wordmark" style="height:17px;width:58px" role="img" aria-label="ALLEN"></span>
              <small style="display:block;font-size:10px;opacity:.65;letter-spacing:.1em;margin-top:3px">ADMIN PANEL</small>
            </span>
          </div>
          <div>
            <h2>Manage your<br />study library</h2>
            <p>Sign in to add subjects, upload lectures and publish them to the app in seconds.</p>
            <ul>
              <li>${svgIcon('check', 'icon icon-sm')} Add lectures with YouTube, MP4 or PDF</li>
              <li>${svgIcon('check', 'icon icon-sm')} Keep subject artwork consistent</li>
              <li>${svgIcon('check', 'icon icon-sm')} Publish instantly, no app update</li>
            </ul>
          </div>
        </div>
        <form class="login-form" id="login-form">
          <h1>Admin sign in</h1>
          <p class="sub">Enter the admin password for this installation.</p>
          <div class="field">
            <label for="password">Password</label>
            <input class="input" id="password" name="password" type="password" autocomplete="current-password" placeholder="••••••••" required autofocus />
          </div>
          <button class="btn btn-primary" type="submit" style="width:100%;height:42px;margin-top:16px">${svgIcon('lock', 'icon icon-sm')} Sign in</button>
          <div class="error" id="login-error">${esc(message)}</div>
          <div class="login-hint">Access is restricted to the course owner. Your student access code is separate from this password.</div>
        </form>
      </div>
    </div>`;

  const form = document.getElementById('login-form');
  const pwdInput = form.querySelector('#password');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    const errEl = document.getElementById('login-error');
    btn.disabled = true;
    errEl.textContent = '';
    try {
      await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: pwdInput.value }) });
      await boot();
    } catch (err) {
      errEl.textContent = err.message;
      btn.disabled = false;
      pwdInput.focus();
      pwdInput.select();
    }
  });
}

/* ---------------------------------------------------------------- shell */

const TABS = [
  { id: 'overview', label: 'Overview', icon: 'dashboard' },
  { id: 'setup', label: 'Setup / Import', icon: 'upload' },
  { id: 'tests', label: 'Tests', icon: 'clipboard' },
  { id: 'schedule', label: 'Schedule', icon: 'calendar' },
  { id: 'lectures', label: 'Lectures', icon: 'video' },
  { id: 'subjects', label: 'Subjects', icon: 'book' },
  { id: 'chapters', label: 'Chapters', icon: 'layers' },
  { id: 'practice', label: 'Practice', icon: 'chart' },
  { id: 'announcements', label: 'Notices', icon: 'megaphone' },
  { id: 'workspace', label: 'Student app', icon: 'phone' },
  { id: 'design', label: 'Text & images', icon: 'image' },
  { id: 'allie', label: 'Allie AI', icon: 'spark' },
  { id: 'allen', label: 'ALLEN Sync', icon: 'sync' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

function renderShell() {
  const d = state.data;
  const counts = {
    subjects: d.subjects.length,
    chapters: d.chapters.length,
    lectures: d.lectures.length,
    published: d.lectures.filter((l) => l.published).length,
    tests: window.AllenCatalog.read(d.settings.workspace).testsCatalog.length,
  };

  root.innerHTML = `
    <div class="layout">
      <aside class="sidebar">
        <div class="brand">
          <span class="glyph"><img src="/assets/img/allen-round.png" alt="" /></span>
          <span>${esc(d.settings.appName)}<small>Admin panel</small></span>
        </div>
        <div class="nav-label">Manage</div>
        <nav class="admin-nav">${TABS.map(
          (t) => `<button class="side-btn ${state.tab === t.id ? 'active' : ''} ${state.unsaved.has(t.id) ? 'unsaved' : ''}" data-act="tab" data-tab="${t.id}">
            ${svgIcon(t.icon)}
            <span>${t.label}</span>
            ${
              t.id === 'lectures'
                ? `<span class="badge">${counts.lectures}</span>`
                : t.id === 'tests'
                ? `<span class="badge">${counts.tests}</span>`
                : t.id === 'subjects'
                ? `<span class="badge">${counts.subjects}</span>`
                : ''
            }
          </button>`
        ).join('')}
        </nav><div class="sidebar-foot">

          <button class="side-btn" data-act="logout">${svgIcon('logout')} Sign out</button>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <div>
            <h1 id="page-title">Overview</h1>
            <p id="page-sub">Manage everything students see.</p>
          </div>
          <div class="spacer"></div>
          ${syncChip()}
          ${state.tab==='lectures' ? `<button class="btn btn-primary" data-act="add" data-kind="lecture">${svgIcon('plus', 'icon icon-sm')} New lecture</button>` : ''}
        </header>
        <div class="content" id="content"></div>
      </div>
    </div>`;

  renderContent();
  const active = root.querySelector('.admin-nav .side-btn.active');
  const navigation = active?.parentElement;
  if (navigation && window.innerWidth <= 665) navigation.scrollLeft = Math.max(0, active.offsetLeft - navigation.offsetLeft - navigation.clientWidth / 2 + active.clientWidth / 2);
}

function setHeader(title, sub) {
  const t = document.getElementById('page-title');
  const s = document.getElementById('page-sub');
  if (t) t.textContent = title;
  if (s) s.textContent = sub;
}

/** What the separate tab files need from this one. */
function kitFor(tab) {
  const unsaved = (on) => {
    if (on) state.unsaved.add(tab); else state.unsaved.delete(tab);
    document.querySelector(`.side-btn[data-tab="${tab}"]`)?.classList.toggle('unsaved', on);
  };
  return {
    api, toast, esc, svgIcon, reload, openSheet, openLectureForm, openLectureImage, imageTools, unsaved, data: state.data,
    uploads: (scope) => { wireSheetUploads(scope); wireNativePicker(scope); },
    async saveWorkspace(patch, message) {
      await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ workspace: patch }) });
      unsaved(false);
      await reload();
      toast(message);
    },
  };
}
window.addEventListener('beforeunload', (event) => { if (state.unsaved.size) event.preventDefault(); });

const PANELS = {
  setup: ['Setup / Import', 'Fill your whole library from one form or one file.', () => window.AdminSetup],
  tests: ['Tests', 'Dates, marks, ranks and reports for every test.', () => window.AdminTests],
  schedule: ['Schedule', 'Plan classes by day, exactly as the Study Planner shows them.', () => window.AdminSchedule],
  practice: ['Practice', 'Custom Practice progress, leaderboard and the How to use stories.', () => window.AdminPractice],
  design: ['Text & images', 'Every fixed sentence and picture in the student app.', () => window.AdminDesign],
};

function renderContent() {
  const content = document.getElementById('content');
  if (!content) return;
  const d = state.data;

  document.querySelectorAll('.side-btn[data-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.tab);
  });

  if (PANELS[state.tab]) {
    const [title, sub, mount] = PANELS[state.tab];
    setHeader(title, sub);
    mount()(content, kitFor(state.tab));
    return;
  }
  if (state.tab === 'overview') content.innerHTML = viewOverview();
  else if (state.tab === 'subjects') {
    setHeader('Subjects', 'Manage visibility, order and artwork.');
    content.innerHTML = viewSubjects();
  } else if (state.tab === 'chapters') {
    setHeader('Chapters', 'Group lectures by chapter so the app stays organised.');
    content.innerHTML = viewChapters();
  } else if (state.tab === 'lectures') {
    setHeader('Lectures', 'Add, edit and publish the videos students watch.');
    content.innerHTML = viewLectures();
  } else if (state.tab === 'announcements') {
    setHeader('Notices', 'Post updates to What’s New, Notifications and Noticeboard.');
    content.innerHTML = viewAnnouncements();
  } else if (state.tab === 'workspace') {
    setHeader('Student app','Manage profiles, courses, shortcuts and practice.');
    window.StudentEditor(content,d,async workspace=>{
      await api('/api/admin/settings',{method:'POST', body:JSON.stringify({workspace})});
      await reload();
    },toast);
  } else if (state.tab === 'allie') {
    setHeader('Allie AI', 'AI provider, teacher doubt inbox and student ratings.');
    window.AdminAllie(content, kitFor('allie'));
  } else if (state.tab === 'allen') {
    setHeader('ALLEN Sync', 'Supabase cloud status and optional read-only ALLEN account sync.');
    window.AdminAllenSync(content, kitFor('allen'));
  } else if (state.tab === 'settings') {
    setHeader('Settings', state.data.account ? 'Your account, app name, PIN and data.' : 'App identity, access code and admin password.');
    content.innerHTML = viewSettings();
  }

  if (state.tab === 'overview') {
    setHeader('Overview', 'Manage everything students see.');
  }
}

/* ---------------------------------------------------------------- overview */

function viewOverview() {
  const d = state.data;
  const upcoming = d.lectures.filter((l) => l.scheduledAt && new Date(l.scheduledAt) > new Date());
  const drafts = d.lectures.filter((l) => !l.published);
  const withoutVideo = d.lectures.filter((l) => l.published && l.sourceType === 'none');
  const recent = d.lectures.slice(0, 5);

  return `
    ${
      d.admin.mustChange
        ? `<div class="notice">${svgIcon('lock')}
            <div><strong>You're still using the starter password.</strong> Set your own password in Settings so only you can manage this app.</div>
            <button class="btn btn-sm btn-ghost" data-act="tab" data-tab="settings">Change it</button>
          </div>`
        : ''
    }

    <div class="stats">
      <div class="stat-card">
        <div class="label">${svgIcon('book', 'icon icon-sm')} Subjects</div>
        <b>${d.subjects.length}</b>
        <small>${d.subjects.filter((s) => s.visible).length} visible in app</small>
      </div>
      <div class="stat-card">
        <div class="label">${svgIcon('layers', 'icon icon-sm')} Chapters</div>
        <b>${d.chapters.length}</b>
        <small>across all subjects</small>
      </div>
      <div class="stat-card">
        <div class="label">${svgIcon('video', 'icon icon-sm')} Lectures</div>
        <b>${d.lectures.length}</b>
        <small>${d.lectures.filter((l) => l.published).length} published · ${drafts.length} drafts</small>
      </div>
      <div class="stat-card">
        <div class="label">${svgIcon('clock', 'icon icon-sm')} Upcoming</div>
        <b>${upcoming.length}</b>
        <small>scheduled sessions</small>
      </div>
    </div>

    <div class="stats" style="margin-top:12px">
      <div class="stat-card">
        <div class="label">${svgIcon('check', 'icon icon-sm')} Completions</div>
        <b>${d.activity ? d.activity.completions : 0}</b>
        <small>${d.activity ? d.activity.students : 0} active student${d.activity && d.activity.students === 1 ? '' : 's'}</small>
      </div>
      <div class="stat-card" style="cursor:pointer" data-act="tab" data-tab="allie">
        <div class="label">${svgIcon('megaphone', 'icon icon-sm')} Allie doubts</div>
        <b>${d.activity ? d.activity.doubtsTotal : 0}</b>
        <small>${d.activity && d.activity.doubtsWaiting ? `${d.activity.doubtsWaiting} waiting for teacher` : '0 waiting'}</small>
      </div>
      <div class="stat-card" style="cursor:pointer" data-act="tab" data-tab="allie">
        <div class="label">${svgIcon('spark', 'icon icon-sm')} App rating</div>
        <b>${d.activity && d.activity.ratingCount ? `★ ${d.activity.ratingAvg}` : '—'}</b>
        <small>${d.activity ? d.activity.ratingCount : 0} student rating${d.activity && d.activity.ratingCount === 1 ? '' : 's'}</small>
      </div>
      ${(() => {
        const tests = window.AllenCatalog.read(d.settings.workspace).testsCatalog, n = (s) => tests.filter((t) => t.status === s).length, waiting = tests.filter((t) => t.status === 'attempted' && t.rankStatus === 'calculating').length;
        return `<div class="stat-card" style="cursor:pointer" data-act="tab" data-tab="tests"><div class="label">${svgIcon('clipboard', 'icon icon-sm')} Tests done</div><b>${n('attempted')}</b><small>${n('missed')} missed · ${n('upcoming')} upcoming${waiting ? ` · ${waiting} rank pending` : ''}</small></div>`;
      })()}
      <div class="stat-card" style="cursor:pointer" data-act="tab" data-tab="workspace">
        <div class="label">${svgIcon('layers', 'icon icon-sm')} Question bank</div>
        <b>${window.AllenCatalog ? window.AllenCatalog.read(d.settings.workspace).questions.length : 0}</b>
        <small>practice &amp; PYQ items</small>
      </div>
    </div>

    <div class="section-title">
      <h2>Quick actions</h2>
      <div class="spacer"></div>
    </div>
    <div class="card">
      <div class="card-body" style="display:flex;flex-wrap:wrap;gap:10px">
        <button class="btn btn-primary" data-act="add" data-kind="lecture">${svgIcon('plus', 'icon icon-sm')} Add lecture</button>
        <button class="btn btn-ghost" data-act="tab" data-tab="setup">${svgIcon('upload', 'icon icon-sm')} Setup / Import</button>
        <button class="btn btn-ghost" data-act="tab" data-tab="tests">${svgIcon('clipboard', 'icon icon-sm')} Edit tests and ranks</button>
        <button class="btn btn-ghost" data-act="tab" data-tab="schedule">${svgIcon('calendar', 'icon icon-sm')} Set classes by day</button>
        <button class="btn btn-ghost" data-act="add" data-kind="subject">${svgIcon('plus', 'icon icon-sm')} Add subject</button>
        <button class="btn btn-ghost" data-act="add" data-kind="chapter">${svgIcon('plus', 'icon icon-sm')} Add chapter</button>
        <button class="btn btn-ghost" data-act="add" data-kind="announcement">${svgIcon('plus', 'icon icon-sm')} Post announcement</button>
        <button class="btn btn-ghost" data-act="tab" data-tab="workspace">${svgIcon('spark','icon icon-sm')} Student app</button>
        <a class="btn btn-ghost" href="/">${svgIcon('eye', 'icon icon-sm')} Preview app</a>
      </div>
    </div>

    ${
      withoutVideo.length
        ? `<div class="notice" style="margin-top:20px;background:#f2f6ff;border-color:#cfdcff;color:#27407a">
            ${svgIcon('video')}
            <div><strong>${withoutVideo.length} published lecture${withoutVideo.length === 1 ? '' : 's'} without a video.</strong> Class information and any attached notes remain visible.</div>
            <button class="btn btn-sm btn-ghost" data-act="tab" data-tab="lectures">Fix</button>
          </div>`
        : ''
    }

    <div class="section-title">
      <h2>Recently added</h2>
      <div class="spacer"></div>
      <button class="btn btn-sm btn-ghost" data-act="tab" data-tab="lectures">See all</button>
    </div>
    <div class="card">
      <div class="table-wrap">
        ${
          recent.length
            ? `<table class="recent-table">
                <thead><tr><th>Lecture</th><th>Subject</th><th>Status</th><th>Added</th><th></th></tr></thead>
                <tbody>
                  ${recent
                    .map((l) => {
                      const s = subjectById(l.subjectId) || {};
                      return `<tr>
                        <td>
                          <div class="cell-title">${esc(l.title)}</div>
                          <div class="cell-sub">${esc(l.faculty || 'No faculty set')} · ${esc(STATUS_LABEL[l.sourceType] || l.sourceType)}</div>
                        </td>
                        <td><span class="chip brand">${esc(s.name || '—')}</span></td>
                        <td>${l.published ? '<span class="chip ok">Published</span>' : '<span class="chip">Draft</span>'}</td>
                        <td class="muted">${esc(fmtDate(l.createdAt))}</td>
                        <td><div class="row-actions"><button class="icon-only" data-act="edit" data-kind="lecture" data-id="${esc(l.id)}" title="Edit">${svgIcon('edit', 'icon icon-sm')}</button></div></td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>`
            : `<div class="empty-state">${svgIcon('video')}<h3>No lectures yet</h3><p>Add your first lecture to get the app going.</p><button class="btn btn-primary" data-act="add" data-kind="lecture">${svgIcon('plus', 'icon icon-sm')} Add lecture</button></div>`
        }
      </div>
    </div>

    <div class="card" style="margin-top:20px">
      <div class="card-head"><h2>${d.account ? 'Your account' : 'Access'}</h2><div class="spacer"></div>${d.account ? '<span class="chip ok">Private</span>' : `<span class="chip ${d.settings.requireCode ? 'ok' : 'warn'}">${d.settings.requireCode ? 'Code protected' : 'Open access'}</span>`}</div>
      <div class="card-body" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
        <div>
          <div class="small muted" style="margin-bottom:5px">${d.account ? `${esc(d.account.email)} · account code` : 'Student access code'}</div>
          <div class="mono" style="font-size:17px;font-weight:600;letter-spacing:.06em">${esc(d.settings.accessCode)}</div>
        </div>
        <div class="spacer" style="flex:1"></div>
        <button class="btn btn-ghost btn-sm" data-act="copy-code">${svgIcon('copy', 'icon icon-sm')} Copy code</button>
        <button class="btn btn-ghost btn-sm" data-act="tab" data-tab="settings">${svgIcon('settings', 'icon icon-sm')} ${d.account ? 'Account settings' : 'Access settings'}</button>
      </div>
    </div>`;
}

/* ---------------------------------------------------------------- subjects */

const SWATCHES = ['#2F6BFF', '#5B45F5', '#0FA97B', '#E45B7C', '#F2994A', '#0EA5B7', '#8B5CF6', '#E4572E'];

function viewSubjects() {
  const subjects = state.data.subjects;
  return `
    <div class="toolbar">
      <span class="chip">${subjects.length} subjects</span>
      <div class="spacer"></div>
      <button class="btn btn-primary" data-act="add" data-kind="subject">${svgIcon('plus', 'icon icon-sm')} New subject</button>
    </div>
    ${
      subjects.length
        ? `<div class="subject-cards">
            ${subjects
              .map((s) => {
                const lectures = state.data.lectures.filter((l) => l.subjectId === s.id);
                const chapters = state.data.chapters.filter((c) => c.subjectId === s.id);
                return `<div class="subject-tile" style="--c:${esc(s.color)}">
                  <div class="subject-tile-head">
                    <div class="art">${maskIcon(s.icon)}</div>
                    <div style="min-width:0">
                      <h3>${esc(s.name)}</h3>
                      <p>${lectures.length} lectures · ${chapters.length} chapters</p>
                    </div>
                  </div>
                  <p>${esc(s.description || 'No description yet.')}</p>
                  <div class="subject-tile-foot">
                    <span class="chip ${s.visible ? 'ok' : ''}">${s.visible ? 'Visible' : 'Hidden'}</span>
                    <div class="spacer"></div>
                    <button class="icon-only" data-act="move" data-kind="subject" data-dir="up" data-id="${esc(s.id)}" title="Move earlier">${svgIcon('up', 'icon icon-sm')}</button>
                    <button class="icon-only" data-act="move" data-kind="subject" data-dir="down" data-id="${esc(s.id)}" title="Move later">${svgIcon('down', 'icon icon-sm')}</button>
                    <button class="icon-only" data-act="dup" data-kind="subject" data-id="${esc(s.id)}" title="Duplicate">${svgIcon('copy', 'icon icon-sm')}</button>
                    <button class="icon-only" data-act="edit" data-kind="subject" data-id="${esc(s.id)}" title="Edit">${svgIcon('edit', 'icon icon-sm')}</button>
                    <button class="icon-only" data-act="toggle" data-kind="subject" data-field="visible" data-id="${esc(s.id)}" title="${s.visible ? 'Hide' : 'Show'}">${svgIcon('eye', 'icon icon-sm')}</button>
                    <button class="icon-only" data-act="del" data-kind="subject" data-id="${esc(s.id)}" title="Delete">${svgIcon('trash', 'icon icon-sm')}</button>
                  </div>
                </div>`;
              })
              .join('')}
          </div>`
        : `<div class="card"><div class="empty-state">${svgIcon('book')}<h3>No subjects yet</h3><p>Subjects are the tiles on the app home screen. Start with Physics, Chemistry, Maths and Biology.</p><button class="btn btn-primary" data-act="add" data-kind="subject">${svgIcon('plus', 'icon icon-sm')} New subject</button></div></div>`
    }`;
}

/* ---------------------------------------------------------------- chapters */

function viewChapters() {
  const { chapters, subjects } = state.data;
  return `
    <div class="toolbar">
      <span class="chip">${chapters.length} chapters</span>
      <div class="spacer"></div>
      <button class="btn btn-primary" data-act="add" data-kind="chapter">${svgIcon('plus', 'icon icon-sm')} New chapter</button>
    </div>
    ${
      subjects.length
        ? subjects
            .map((s) => {
              const items = chapters.filter((c) => c.subjectId === s.id).sort((a, b) => (a.order || 0) - (b.order || 0));
              return `<div class="card" style="margin-bottom:16px">
                <div class="card-head">
                  <span class="subject-dot" style="background:${esc(s.color)}">${maskIcon(s.icon)}</span>
                  <h2>${esc(s.name)}</h2>
                  <span class="chip">${items.length}</span>
                  <div class="spacer"></div>
                  <button class="btn btn-sm btn-ghost" data-act="add" data-kind="chapter" data-subject="${esc(s.id)}">${svgIcon('plus', 'icon icon-sm')} Add</button>
                </div>
                ${
                  items.length
                    ? `<div class="table-wrap"><table><tbody>
                        ${items
                          .map(
                            (c) => `<tr>
                              <td style="width:60px" class="muted mono">#${esc(String(c.order || 0))}</td>
                              <td><div class="cell-title">${esc(c.title)}</div>
                                <div class="cell-sub">${state.data.lectures.filter((l) => l.chapterId === c.id).length} lectures${c.description ? ` · ${esc(c.description)}` : ''}</div></td>
                              <td style="text-align:right"><div class="row-actions">
                                <button class="icon-only" data-act="move" data-kind="chapter" data-dir="up" data-id="${esc(c.id)}" title="Move up">${svgIcon('up', 'icon icon-sm')}</button>
                                <button class="icon-only" data-act="move" data-kind="chapter" data-dir="down" data-id="${esc(c.id)}" title="Move down">${svgIcon('down', 'icon icon-sm')}</button>
                                <button class="icon-only" data-act="edit" data-kind="chapter" data-id="${esc(c.id)}" title="Edit">${svgIcon('edit', 'icon icon-sm')}</button>
                                <button class="icon-only" data-act="del" data-kind="chapter" data-id="${esc(c.id)}" title="Delete">${svgIcon('trash', 'icon icon-sm')}</button>
                              </div></td>
                            </tr>`
                          )
                          .join('')}
                      </tbody></table></div>`
                    : `<div class="empty-state" style="padding:26px">${svgIcon('layers')}<h3>No chapters in ${esc(s.name)}</h3><p>Chapters keep lectures grouped by topic.</p>
                        <button class="btn btn-sm btn-ghost" data-act="add" data-kind="chapter" data-subject="${esc(s.id)}">${svgIcon('plus', 'icon icon-sm')} Add chapter</button></div>`
                }
              </div>`;
            })
            .join('')
        : `<div class="card"><div class="empty-state">${svgIcon('book')}<h3>Add a subject first</h3><p>Chapters belong to a subject, so create a subject before adding chapters.</p><button class="btn btn-primary" data-act="add" data-kind="subject">${svgIcon('plus', 'icon icon-sm')} New subject</button></div></div>`
    }`;
}

/* ---------------------------------------------------------------- lectures */

function viewLectures() {
  const { lectures, subjects } = state.data;
  const f = state.lectureFilter;
  const q = f.q.trim().toLowerCase();
  const filtered = lectures.filter((l) => {
    if (f.subject !== 'all' && l.subjectId !== f.subject) return false;
    if (f.status === 'published' && !l.published) return false;
    if (f.status === 'drafts' && l.published) return false;
    if (f.status === 'upcoming' && !(l.scheduledAt && new Date(l.scheduledAt) > new Date())) return false;
    if (f.status === 'novideo' && !(l.published && l.sourceType === 'none')) return false;
    if (q) {
      const haystack = `${l.title} ${l.faculty} ${l.description}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return `
    <div class="toolbar lecture-filters">
      <div class="search-input">
        ${svgIcon('search', 'icon icon-sm')}
        <input class="input" id="lecture-search" placeholder="Search lectures, faculty…" value="${esc(f.q)}" />
      </div>
      <select class="select" id="filter-subject" style="width:auto">
        <option value="all">All subjects</option>
        ${subjects.map((s) => `<option value="${esc(s.id)}" ${f.subject === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
      </select>
      <select class="select" id="filter-status" style="width:auto">
        <option value="all">All statuses</option>
        <option value="published" ${f.status === 'published' ? 'selected' : ''}>Published</option>
        <option value="drafts" ${f.status === 'drafts' ? 'selected' : ''}>Drafts</option>
        <option value="upcoming" ${f.status === 'upcoming' ? 'selected' : ''}>Upcoming</option>
        <option value="novideo" ${f.status === 'novideo' ? 'selected' : ''}>Missing video</option>
      </select>
    </div>

    <div class="card">
      <div class="card-head" style="flex-wrap:wrap;gap:8px">
        <h2>${filtered.length} lecture${filtered.length === 1 ? '' : 's'}</h2>
        <div class="spacer"></div>
        ${filtered.length ? `
          <button class="btn btn-sm btn-ghost" data-act="bulk-lectures" data-bulk="publish">Publish shown</button>
          <button class="btn btn-sm btn-ghost" data-act="bulk-lectures" data-bulk="unpublish">Unpublish shown</button>
          <button class="btn btn-sm btn-ghost" data-act="bulk-lectures" data-bulk="shift-plus" title="Move scheduled dates forward by 1 day">Schedule +1d</button>
          <button class="btn btn-sm btn-ghost" data-act="bulk-lectures" data-bulk="shift-minus" title="Move scheduled dates back by 1 day">Schedule -1d</button>
        ` : ''}
        <a class="btn btn-sm btn-ghost" href="/">${svgIcon('eye', 'icon icon-sm')} Preview in app</a>
      </div>
      <div class="table-wrap">
        ${
          filtered.length
            ? `<table class="lecture-table">
                <thead>
                  <tr><th style="width:52px"></th><th>Lecture</th><th>Subject / Chapter</th><th>Format</th><th>Status</th><th style="text-align:right">Actions</th></tr>
                </thead>
                <tbody>
                  ${filtered
                    .map((l) => {
                      const s = subjectById(l.subjectId) || {};
                      const c = chapterById(l.chapterId);
                      const stat = state.data.activity && state.data.activity.byLecture ? state.data.activity.byLecture[l.id] : null;
                      return `<tr data-lecture-row="${esc(l.id)}">
                        <td><button type="button" class="thumb-mini thumb-btn" data-act="image" data-kind="lecture" data-id="${esc(l.id)}" title="Change image" aria-label="Change image: ${esc(l.title)}" style="--c:${esc(s.color || '#5b45f5')}">${
                          l.thumbnail ? `<img src="${esc(l.thumbnail)}" alt="" />` : maskIcon(s.icon)
                        }<span class="thumb-edit" aria-hidden="true">${svgIcon('edit', 'icon icon-sm')}</span></button></td>
                        <td>
                          <div class="cell-title">${esc(l.title)}</div>
                          <div class="cell-sub">${esc(l.faculty || 'No faculty')}${l.durationMin ? ` · ${l.durationMin} min` : ''}${l.free ? ' · Free' : ''}</div>
                          ${imageTools(l)}
                        </td>
                        <td>
                          <div class="cell-title" style="font-weight:500">${esc(s.name || '—')}</div>
                          <div class="cell-sub">${esc(c ? c.title : 'No chapter')}</div>
                        </td>
                        <td class="muted small">${esc(STATUS_LABEL[l.sourceType] || l.sourceType)}</td>
                        <td>
                          ${l.published ? '<span class="chip ok">Published</span>' : '<span class="chip">Draft</span>'}
                          ${l.scheduledAt ? `<div class="cell-sub">${esc(fmtDate(l.scheduledAt))}</div>` : ''}
                          ${stat ? `<div class="cell-sub">${stat.completed} done · ${stat.avgPercent}% avg</div>` : ''}
                        </td>
                        <td>
                          <div class="row-actions">
                            <button class="icon-only" data-act="dup" data-kind="lecture" data-id="${esc(l.id)}" title="Duplicate">${svgIcon('copy', 'icon icon-sm')}</button>
                            <button class="icon-only" data-act="toggle" data-kind="lecture" data-field="published" data-id="${esc(l.id)}" title="${l.published ? 'Unpublish' : 'Publish'}">${svgIcon('eye', 'icon icon-sm')}</button>
                            <button class="icon-only" data-act="image" data-kind="lecture" data-id="${esc(l.id)}" title="Change image">${svgIcon('upload', 'icon icon-sm')}</button>
                            <button class="icon-only" data-act="edit" data-kind="lecture" data-id="${esc(l.id)}" title="Edit">${svgIcon('edit', 'icon icon-sm')}</button>
                            <button class="icon-only" data-act="del" data-kind="lecture" data-id="${esc(l.id)}" title="Delete">${svgIcon('trash', 'icon icon-sm')}</button>
                          </div>
                        </td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>`
            : `<div class="empty-state">${svgIcon('video')}<h3>No lectures match</h3><p>Change the filters, or add a new lecture.</p><button class="btn btn-primary" data-act="add" data-kind="lecture">${svgIcon('plus', 'icon icon-sm')} New lecture</button></div>`
        }
      </div>
    </div>`;
}

/** Picture controls on a lecture card. The picture is saved as soon as it is chosen. */
function imageTools(l) {
  const label = l.thumbnail ? 'Change image' : 'Upload image', glyph = svgIcon('image', 'icon icon-sm');
  return `<div class="image-tools">${window.ALLEN_NATIVE
    ? `<button type="button" class="btn btn-ghost btn-sm" data-act="pick-image" data-id="${esc(l.id)}">${glyph} ${label}</button>`
    : `<label class="btn btn-ghost btn-sm file-btn">${glyph} ${label}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-lecture-image="${esc(l.id)}" aria-label="${label}: ${esc(l.title)}" /></label>`}${l.thumbnail ? `<button type="button" class="btn btn-ghost btn-sm" data-act="clear-image" data-id="${esc(l.id)}">Remove</button>` : ''}</div>`;
}
async function markLectureEdited(id) {
  if (!id || !window.AllenCatalog) return;
  try {
    const fresh = await api('/api/admin/data');
    const marks = window.AllenCatalog.read(fresh.settings?.workspace).allenMarks || { lectures: {} };
    if (!marks.lectures) marks.lectures = {};
    marks.lectures[id] = { ...(marks.lectures[id] || {}), localEdited: true };
    await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ workspace: { allenMarks: marks } }) });
  } catch { /* non-fatal: editing the lecture itself already saved */ }
}
async function setLectureImage(id, thumbnail, message) {
  await api(`/api/admin/lectures/${id}`, { method: 'PUT', body: JSON.stringify({ thumbnail }) });
  await markLectureEdited(id);
  await reload();
  toast(message);
}

/* ---------------------------------------------------------------- announcements */

function viewAnnouncements() {
  const items = state.data.announcements;
  return `
    <div class="toolbar">
      <span class="chip">${items.filter((a) => a.active).length} active</span>
      <div class="spacer"></div>
      <button class="btn btn-primary" data-act="add" data-kind="announcement">${svgIcon('plus', 'icon icon-sm')} New announcement</button>
    </div>
    <div class="card">
      ${
        items.length
          ? items
              .map(
                (a) => `<div class="announce-item">
                  <div style="flex:1;min-width:0">
                    <h4>${esc(a.title)}</h4>
                    <p>${esc(a.body || 'No body text.')}</p>
                    <div class="cell-sub" style="margin-top:6px">${esc(fmtDate(a.createdAt))}</div>
                  </div>
                  <span class="chip ${a.active ? 'ok' : ''}">${a.active ? 'Showing' : 'Hidden'}</span>
                  <div class="row-actions">
                    <button class="icon-only" data-act="toggle" data-kind="announcement" data-field="active" data-id="${esc(a.id)}" title="Toggle">${svgIcon('eye', 'icon icon-sm')}</button>
                    <button class="icon-only" data-act="edit" data-kind="announcement" data-id="${esc(a.id)}" title="Edit">${svgIcon('edit', 'icon icon-sm')}</button>
                    <button class="icon-only" data-act="del" data-kind="announcement" data-id="${esc(a.id)}" title="Delete">${svgIcon('trash', 'icon icon-sm')}</button>
                  </div>
                </div>`
              )
              .join('')
          : `<div class="empty-state">${svgIcon('megaphone')}<h3>No announcements</h3><p>Post a note for the course noticeboard.</p><button class="btn btn-primary" data-act="add" data-kind="announcement">${svgIcon('plus', 'icon icon-sm')} New announcement</button></div>`
      }
    </div>`;
}

/* ---------------------------------------------------------------- settings */

/** Settings of a signed-in account: who it is, the optional PIN and the password. */
function accountCards() {
  const { account, admin, settings } = state.data;
  return `<div class="card" style="margin-bottom:18px"><div class="card-head"><h2>Your account</h2><div class="spacer"></div>${account.isDefault ? '<span class="chip brand">Default account</span>' : ''}</div>
      <form class="card-body form-stack" id="account-form"><div class="field"><label for="acc-email">Email</label><input class="input" id="acc-email" value="${esc(account.email)}" readonly /></div>
        <div class="field"><label for="acc-code">Account code</label><input class="input mono" id="acc-code" value="${esc(settings.accessCode)}" maxlength="40" required /><div class="hint">You can type this instead of your email on devices where you have signed in before. Your password is still needed.</div></div>
        <div class="toolbar flush"><button class="btn btn-primary" type="submit">Save code</button><span class="spacer"></span>${syncChip()}</div></form></div>
    <div class="card" style="margin-bottom:18px"><div class="card-head"><h2>Admin PIN</h2><div class="spacer"></div><span class="chip ${admin.hasPin ? 'ok' : ''}">${admin.hasPin ? 'On' : 'Off'}</span></div>
      <form class="card-body form-stack" id="pin-form"><p class="page-note">Optional. Asks for a PIN before Admin opens on this device, for example when you share your phone. It does not replace your password.</p>
        <div class="field"><label for="pin-new">${admin.hasPin ? 'New PIN' : 'PIN'}</label><input class="input" id="pin-new" type="password" inputmode="numeric" pattern="[0-9]{4,8}" minlength="4" maxlength="8" autocomplete="off" placeholder="4 to 8 digits" required /></div>
        <div class="toolbar flush"><button class="btn btn-primary" type="submit">${admin.hasPin ? 'Change PIN' : 'Turn on PIN'}</button>${admin.hasPin ? '<button class="btn btn-ghost" type="button" data-act="pin-off">Turn off</button>' : ''}</div></form></div>
    <div class="card" style="margin-bottom:18px"><div class="card-head"><h2>Account password</h2></div>
      <form class="card-body form-stack" id="account-password-form"><div class="field"><label for="acc-pass">New password</label><input class="input" id="acc-pass" type="password" autocomplete="new-password" minlength="8" required /><div class="hint">At least 8 characters. Your other devices stay signed in.</div></div>
        <div><button class="btn btn-primary" type="submit">Update password</button></div></form></div>`;
}

function viewSettings() {
  const s = state.data.settings, own = Boolean(state.data.account);
  return `${own ? accountCards() : ''}
    <div class="card" style="margin-bottom:18px">
      <div class="card-head"><h2>App identity</h2></div>
      <form class="card-body" id="settings-form" style="display:grid;gap:16px">
        <div class="field-row">
          <div class="field">
            <label for="set-name">App name</label>
            <input class="input" id="set-name" value="${esc(s.appName)}" maxlength="40" required />
          </div>
          <div class="field">
            <label for="set-support">Support note (shown on profile)</label>
            <textarea class="textarea" id="set-support" maxlength="400" placeholder="Reach out to your mentor…">${esc(s.support)}</textarea>
          </div>
        </div>
        <div class="field">
          <label for="set-tagline">Tagline</label>
          <input class="input" id="set-tagline" value="${esc(s.tagline)}" maxlength="160" />
        </div>
        ${own ? '' : `<div class="field">
          <label for="set-code">Student access code</label>
          <input class="input mono" id="set-code" value="${esc(s.accessCode)}" maxlength="40" style="letter-spacing:.08em" />
          <div class="hint">Share this with your students. Changing it signs everyone out of the current code.</div>
        </div>
        <div class="switch-row">
          <div class="txt">
            <b>Require access code</b>
            <small>When off, anyone with the link can open the app.</small>
          </div>
          <label class="switch"><input type="checkbox" id="set-require" ${s.requireCode ? 'checked' : ''} /><span></span></label>
        </div>`}
        <div><button class="btn btn-primary" type="submit">Save settings</button></div>
      </form>
    </div>

    ${own ? '' : `<div class="card" style="margin-bottom:18px">
      <div class="card-head"><h2>Admin password</h2><div class="spacer"></div>${state.data.admin.mustChange ? '<span class="chip warn">Starter password in use</span>' : '<span class="chip ok">Custom password</span>'}</div>
      <form class="card-body" id="password-form" style="display:grid;gap:16px">
        <div class="field-row">
          <div class="field">
            <label for="pw-current">Current password</label>
            <input class="input" id="pw-current" type="password" autocomplete="current-password" required />
          </div>
          <div class="field">
            <label for="pw-new">New password</label>
            <input class="input" id="pw-new" type="password" autocomplete="new-password" minlength="8" required />
            <div class="hint">At least 8 characters.</div>
          </div>
        </div>
        <div><button class="btn btn-primary" type="submit">Update password</button></div>
      </form>
    </div>`}

    <div class="card">
      <div class="card-head"><h2>Your data</h2></div>
      <div class="card-body">
        <p class="small muted" style="margin:0 0 12px;line-height:1.6">
          ${window.ALLEN_NATIVE ? 'The library is stored in SQLite on this phone. Export saves a private backup and opens the file picker to save an additional copy. Keep it safe.' : 'Export your subjects, lectures, chapters, notices and settings. The JSON contains your access code; store it privately.'}
          Uploaded files are not embedded in the JSON.
        </p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn btn-primary btn-sm" data-act="export-json">${svgIcon('upload','icon icon-sm')} Export JSON</button>
          <button class="btn btn-ghost btn-sm" data-act="import-json">${svgIcon('plus', 'icon icon-sm')} Import / Restore JSON</button>
          <button class="btn btn-ghost btn-sm" data-act="view-json">${svgIcon('external', 'icon icon-sm')} View JSON</button>
          <button class="btn btn-ghost btn-sm" data-act="copy-code">${svgIcon('copy', 'icon icon-sm')} Copy access code</button>
          <a class="btn btn-ghost btn-sm" href="/">${svgIcon('eye', 'icon icon-sm')} Open student app</a>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:18px">
      <div class="card-head"><h2>Maintenance &amp; reset</h2></div>
      <div class="card-body">
        <p class="small muted" style="margin:0 0 12px;line-height:1.6">${own ? 'Clear your activity, or start the library again. Your account, code and saved Allie API key are kept.' : 'Clear student activity records or restore the starter demo library without changing your admin password or saved Allie API key.'}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn btn-ghost btn-sm" data-act="reset-data" data-target="progress">Clear student watch progress</button>
          <button class="btn btn-ghost btn-sm" data-act="reset-data" data-target="doubts">Clear all doubts</button>
          <button class="btn btn-ghost btn-sm" data-act="reset-data" data-target="feedback">Clear ratings</button>
          <button class="btn btn-danger btn-sm" data-act="reset-data" data-target="demo">${window.AllenCatalog.isBlank(s.workspace) ? 'Start again with an empty library' : 'Restore starter demo catalog'}</button>
        </div>
      </div>
    </div>`;
}

/* ---------------------------------------------------------------- sheets */

async function exportBackup() {
  if (window.ALLEN_NATIVE) {
    const saved=await api('/api/admin/backup',{method:'POST'});
    toast('Private backup saved to '+saved.path);return;
  }
  const data=await api('/api/admin/data');
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download='allen-backup.json';document.body.append(anchor);
  anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  toast('Backup downloaded');
}

function viewBackup() {
  openSheet({title:'JSON backup',subtitle:'Private course data. Uploaded files are stored separately.',
    body:`<pre class="backup-view">${esc(JSON.stringify(state.data,null,2))}</pre>`,
    submitLabel:'Export JSON',onSubmit:exportBackup});
}

function openImportBackup() {
  const form = openSheet({
    title: 'Import / Restore JSON backup',
    subtitle: 'Restores subjects, chapters, lectures, announcements and settings. Your admin password and saved Allie API key are preserved.',
    body: `
      <div class="field">
        <label for="imp-file">Choose a backup file (.json)</label>
        <input class="input" type="file" id="imp-file" accept="application/json,.json" />
      </div>
      <div class="field">
        <label for="imp-mode">Import mode</label>
        <select class="select" id="imp-mode" name="mode">
          <option value="replace">Replace current catalog with backup</option>
          <option value="merge">Merge backup items into current catalog</option>
        </select>
      </div>
      <div class="field">
        <label for="imp-raw">Or paste backup JSON</label>
        <textarea class="textarea mono" id="imp-raw" name="raw" rows="8" placeholder='{"settings":{...},"subjects":[...],"chapters":[...],"lectures":[...]}'></textarea>
      </div>`,
    submitLabel: 'Import backup',
    onSubmit: async (data) => {
      const rawText = String(data.get('raw') || '').trim();
      if (!rawText) throw new Error('Choose a JSON file or paste backup JSON first.');
      let parsed;
      try { parsed = JSON.parse(rawText); }
      catch { throw new Error('That file is not valid JSON.'); }
      const mode = data.get('mode') === 'merge' ? 'merge' : 'replace';
      const res = await api('/api/admin/import', { method: 'POST', body: JSON.stringify({ backup: parsed, mode }) });
      await reload();
      toast(`Imported ${res.counts.subjects} subjects and ${res.counts.lectures} lectures`);
    },
  });
  const fileInput = form.querySelector('#imp-file');
  fileInput.addEventListener('change', () => {
    const f = fileInput.files && fileInput.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => { form.querySelector('#imp-raw').value = String(reader.result || ''); };
    reader.readAsText(f);
  });
}

function closeSheet() {
  modalHost.innerHTML = '';
  document.body.style.overflow = '';
  document.removeEventListener('keydown', escClose);
}

function openSheet({ title, subtitle, body, submitLabel = 'Save', onSubmit, formId = 'sheet-form' }) {
  document.body.style.overflow = 'hidden';
  modalHost.innerHTML = `
    <div class="overlay" data-overlay>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="sheet-head">
          <div>
            <h2>${esc(title)}</h2>
            ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
          </div>
          <div class="spacer"></div>
          <button class="icon-only" data-close-sheet aria-label="Close">${svgIcon('x')}</button>
        </div>
        <form class="sheet-body" id="${formId}" novalidate>${body}</form>
        <div class="sheet-foot">
          <button class="btn btn-ghost" type="button" data-close-sheet>Cancel</button>
          <button class="btn btn-primary" type="submit" form="${formId}" id="sheet-submit">${esc(submitLabel)}</button>
        </div>
      </div>
    </div>`;

  const form = document.getElementById(formId);
  const overlay = modalHost.querySelector('[data-overlay]');
  overlay.addEventListener('mousedown', (event) => {
    if (event.target === overlay) closeSheet();
  });
  modalHost.querySelectorAll('[data-close-sheet]').forEach((btn) => btn.addEventListener('click', closeSheet));
  document.addEventListener('keydown', escClose);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = document.getElementById('sheet-submit');
    submit.disabled = true;
    try {
      await onSubmit(new FormData(form), form);
      closeSheet();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });

  wireSheetUploads(form);
  wireNativePicker(form);
  form.addEventListener('click', (event) => {
    const target = event.target.closest('[data-clear]'), input = target && form.querySelector(`#${target.dataset.clear}`);
    if (!input) return;
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return form;
}

function wireNativePicker(scope) {
  if (!window.ALLEN_NATIVE || typeof window.__pickNativeFile !== 'function') return;
  scope.querySelectorAll('[data-native-pick]').forEach((button) => button.addEventListener('click', async () => {
    const original = button.innerHTML;
    button.disabled = true;
    button.textContent = 'Importing…';
    const submit=document.getElementById('sheet-submit');
    if(submit)submit.disabled=true;
    const data = await window.__pickNativeFile(button.dataset.nativePick, button.dataset.target);
    button.disabled = false;
    button.innerHTML = original;
    if(submit)submit.disabled=false;
    if (data && data.url) {
      if (button.dataset.nativePick === 'video') {
        const type = scope.querySelector('#f-source-type');
        if (type) {
          type.value = 'mp4';
          type.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      toast('Added from your phone');
    } else if (data && data.error) {
      toast(data.error, 'error');
    }
  }));
}

function escClose(event) {
  if (event.key === 'Escape') {
    closeSheet();
    document.removeEventListener('keydown', escClose);
  }
}

/** Sends a file to this library and returns its /uploads/ address. */
async function uploadFile(file) {
  if (file.size > 14 * 1024 * 1024) throw new Error('Keep files under 14 MB');
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
  return (await api('/api/admin/upload', { method: 'POST', body: JSON.stringify({ filename: file.name, dataUrl }) })).url;
}

/** File inputs inside a sheet upload to /api/admin/upload and fill a text input. */
function wireSheetUploads(scope) {
  scope.addEventListener('change', async (event) => {
    const input = event.target.closest('input[type="file"][data-target]');
    if (!input) return;
    const file = input.files && input.files[0];
    if (!file) return;
    if (file.size > 14 * 1024 * 1024) return toast('Keep files under 14 MB', 'error');
    const target = scope.querySelector(`#${input.dataset.target}`);
    const label = input.closest('.file-btn');
    const original = label ? label.innerHTML : '';
    if (label) label.textContent = 'Uploading…';
    const submit=document.getElementById('sheet-submit');
    if(submit)submit.disabled=true;
    try {
      const url = await uploadFile(file);
      if (target) {
        target.value = url;
        target.dispatchEvent(new Event('input', { bubbles: true }));
        if (input.dataset.target === 'f-source-url') {
          const st = scope.querySelector('#f-source-type');
          if (st) {
            st.value = file.type === 'application/pdf' ? 'pdf' : 'mp4';
            st.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      }
      toast('Uploaded');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      if (label) label.innerHTML = original;
      if(submit)submit.disabled=false;
      input.value = '';
    }
  });

  scope.addEventListener('input', (event) => {
    if (event.target.id === 'f-thumb-url') {
      const preview = scope.querySelector('#thumb-preview');
      if (preview) {
        const url = event.target.value.trim();
        preview.innerHTML = url ? `<img src="${esc(url)}" alt="" /> Image attached` : 'No thumbnail — the app shows the subject icon instead.';
      }
    }
  });
}

/* ---------------------------------------------------------------- subject form */

function openSubjectForm(subject) {
  const isEdit = Boolean(subject);
  const model = subject || { name: '', icon: 'general', color: '#5B45F5', description: '', order: state.data.subjects.length + 1, visible: true };
  const icons = state.icons.length ? state.icons : ['physics', 'chemistry', 'maths', 'biology', 'general'];

  const body = `
    <div class="field">
      <label for="f-name">Subject name</label>
      <input class="input" id="f-name" name="name" value="${esc(model.name)}" placeholder="Physics" maxlength="60" required />
    </div>
    <div class="field">
      <label>Subject artwork</label>
      <input type="hidden" id="f-icon" name="icon" value="${esc(model.icon)}" />
      <div class="icon-picker" id="icon-picker">
        ${icons
          .map(
            (name) => `<button type="button" class="${model.icon === name ? 'selected' : ''}" data-icon="${esc(name)}" title="${esc(name)}">${maskIcon(name)}</button>`
          )
          .join('')}
      </div>
      <div class="hint">Select a built-in icon or use your own artwork.</div>
    </div>
    <div class="field">
      <label for="f-art-url">Custom artwork</label>
      <div class="upload-row">
        <input class="input" id="f-art-url" name="artwork" placeholder="/uploads/… or https://…" value="${esc(/^(?:https?:|\/)/.test(model.icon)?model.icon:'')}" maxlength="600"/>
        ${window.ALLEN_NATIVE ? `<button class="file-btn" type="button" data-native-pick="image" data-target="f-art-url">${svgIcon('upload','icon icon-sm')} Pick image</button>` : `<label class="file-btn">${svgIcon('upload','icon icon-sm')} Upload<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-target="f-art-url" /></label>`}
      </div>
      <div id="art-preview" class="preview-box" hidden></div>
    </div>
    <div class="field">
      <label>Tile colour</label>
      <div class="color-row" id="color-row">
        ${SWATCHES.map((c) => `<button type="button" class="swatch ${model.color.toLowerCase() === c.toLowerCase() ? 'selected' : ''}" style="background:${c}" data-color="${c}" title="${c}"></button>`).join('')}
        <input type="color" id="f-color" name="color" value="${esc(model.color)}" />
      </div>
    </div>
    <div class="field">
      <label for="f-desc">Short description</label>
      <textarea class="textarea" id="f-desc" name="description" maxlength="300" placeholder="Mechanics, electricity, optics and modern physics.">${esc(model.description)}</textarea>
    </div>
    <div class="field-row">
      <div class="field">
        <label for="f-order">Display order</label>
        <input class="input" id="f-order" name="order" type="number" value="${esc(model.order)}" min="0" step="1" />
      </div>
      <div class="field">
        <label>Visibility</label>
        <div class="switch-row" style="height:38px">
          <div class="txt"><b>Show in app</b></div>
          <label class="switch"><input type="checkbox" id="f-visible" name="visible" ${model.visible !== false ? 'checked' : ''} /><span></span></label>
        </div>
      </div>
    </div>`;

  const form = openSheet({
    title: isEdit ? 'Edit subject' : 'New subject',
    subtitle: isEdit ? model.name : 'Add a tile to the student home screen',
    body,
    submitLabel: isEdit ? 'Save changes' : 'Create subject',
    onSubmit: async (data) => {
      const payload = {
        name: data.get('name'),
        icon: data.get('artwork').trim() || data.get('icon'),
        color: data.get('color'),
        description: data.get('description'),
        order: Number(data.get('order') || 0),
        visible: document.getElementById('f-visible').checked,
      };
      if (!payload.name.trim()) throw new Error('Subject name is required.');
      if (data.get('artwork').trim() && !/^(?:https:\/\/[^\s"'`]+|\/(uploads|assets)\/[a-z0-9/_\.-]+)$/i.test(payload.icon)) throw new Error('Upload a picture or use an HTTPS image URL.');
      if (isEdit) await api(`/api/admin/subjects/${model.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/api/admin/subjects', { method: 'POST', body: JSON.stringify(payload) });
      await reload();
      toast(isEdit ? 'Subject updated' : 'Subject created');
    },
  });

  const artwork=form.querySelector('#f-art-url');
  const showArt = () => {
    const url=artwork.value.trim();
    const box=form.querySelector('#art-preview');
    box.hidden=!/^(https:\/\/|\/uploads\/|\/assets\/)/i.test(url);
    box.innerHTML=box.hidden?'':`<img src="${esc(url)}" alt="Subject artwork" /> Custom image`;
    if (url) form.querySelectorAll('#icon-picker button').forEach(b=>b.classList.remove('selected'));
  };
  artwork.addEventListener('input',showArt);showArt();
  if(artwork.value)form.querySelector('#f-icon').value='general';
  form.querySelector('#icon-picker').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-icon]');
    if (!btn) return;
    form.querySelector('#f-icon').value = btn.dataset.icon;
    artwork.value='';showArt();
    form.querySelectorAll('#icon-picker button').forEach((b) => b.classList.toggle('selected', b === btn));
  });
  form.querySelector('#color-row').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-color]');
    if (!btn) return;
    form.querySelector('#f-color').value = btn.dataset.color;
    form.querySelectorAll('#color-row .swatch').forEach((b) => b.classList.toggle('selected', b === btn));
  });
  form.querySelector('#f-color').addEventListener('input', (event) => {
    form.querySelectorAll('#color-row .swatch').forEach((b) => b.classList.toggle('selected', b.dataset.color.toLowerCase() === event.target.value.toLowerCase()));
  });
}

/* ---------------------------------------------------------------- chapter form */

function chapterStatus(chapter) {
  if (!chapter.id) return '';
  const ws = window.AllenCatalog.read(state.data.settings.workspace);
  if (ws.completedChapters.includes(chapter.id)) return 'done';
  return ws.ongoingTopics.some((o) => o.subjectId === chapter.subjectId && o.title.toLowerCase() === chapter.title.toLowerCase()) ? 'ongoing' : '';
}

async function saveChapterStatus(before, after, status) {
  const ws = window.AllenCatalog.read(state.data.settings.workspace);
  const is = (o, c) => o.subjectId === c.subjectId && o.title.toLowerCase() === String(c.title || '').toLowerCase();
  ws.completedChapters = ws.completedChapters.filter((id) => id !== after.id);
  if (status === 'done') ws.completedChapters.push(after.id);
  const at = ws.ongoingTopics.findIndex((o) => is(o, before) || is(o, after));
  const entry = { title: after.title, subjectId: after.subjectId, subject: (subjectById(after.subjectId) || {}).name || '' };
  if (status === 'ongoing') { if (at >= 0) ws.ongoingTopics[at] = entry; else ws.ongoingTopics.push(entry); }
  else if (at >= 0) ws.ongoingTopics.splice(at, 1);
  await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ workspace: ws }) });
}

function openChapterForm(chapter, presetSubject) {
  const isEdit = Boolean(chapter);
  const model = chapter || { title: '', subjectId: presetSubject || (state.data.subjects[0] || {}).id || '', order: 0 };
  if (!state.data.subjects.length) {
    toast('Add a subject first', 'error');
    return openSubjectForm(null);
  }
  const body = `
    <div class="field">
      <label for="f-subject">Subject</label>
      <select class="select" id="f-subject" name="subjectId" required>
        ${state.data.subjects.map((s) => `<option value="${esc(s.id)}" ${model.subjectId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
      </select>
    </div>
    <div class="field">
      <label for="f-title">Chapter title</label>
      <input class="input" id="f-title" name="title" value="${esc(model.title)}" placeholder="Kinematics" maxlength="120" required />
    </div>
    <div class="field">
      <label for="f-chap-status">Class progress</label>
      <select class="select" id="f-chap-status" name="status">${[['','Not started'],['ongoing','Ongoing (Recent Topic, shown in Ongoing Topics)'],['done','Completed (green tick)']].map(([v,l])=>`<option value="${v}" ${chapterStatus(model)===v?'selected':''}>${l}</option>`).join('')}</select>
    </div>
    <div class="field">
      <label for="f-chap-desc">Description (optional)</label>
      <textarea class="textarea" id="f-chap-desc" name="description" maxlength="600" placeholder="Topics covered in this chapter…">${esc(model.description || '')}</textarea>
    </div>
    <div class="field">
      <label for="f-order">Order within subject</label>
      <input class="input" id="f-order" name="order" type="number" value="${esc(model.order || 0)}" min="0" step="1" />
    </div>`;

  openSheet({
    title: isEdit ? 'Edit chapter' : 'New chapter',
    subtitle: isEdit ? model.title : 'Group lectures under a topic',
    body,
    submitLabel: isEdit ? 'Save changes' : 'Create chapter',
    onSubmit: async (data) => {
      const payload = {
        subjectId: data.get('subjectId'),
        title: data.get('title'),
        description: data.get('description'),
        order: Number(data.get('order') || 0),
      };
      const saved = isEdit ? await api(`/api/admin/chapters/${model.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await api('/api/admin/chapters', { method: 'POST', body: JSON.stringify(payload) });
      if (data.get('status') !== chapterStatus(model) || (isEdit && (payload.title !== model.title || payload.subjectId !== model.subjectId))) await saveChapterStatus(model, saved.chapter, data.get('status'));
      await reload();
      toast(isEdit ? 'Chapter updated' : 'Chapter created');
    },
  });
}

/* ---------------------------------------------------------------- lecture image */

/** Upload on the web; inside the Android app, the phone's own picker (copied on a worker). */
function pickerButton(targetId, kind = 'image') {
  if (window.ALLEN_NATIVE) return `<button class="btn btn-ghost" type="button" data-native-pick="${kind}" data-target="${targetId}">${svgIcon('upload', 'icon icon-sm')} ${kind === 'image' ? 'Pick image' : 'Pick PDF'}</button>`;
  return `<label class="btn btn-ghost file-btn">${svgIcon('upload', 'icon icon-sm')} Upload<input type="file" accept="${kind === 'image' ? 'image/png,image/jpeg,image/webp,image/gif' : 'application/pdf'}" data-target="${targetId}" /></label>`;
}

/** Changes only the picture of a lecture. Everything else about the lecture stays as it is. */
function openLectureImage(lecture) {
  const form = openSheet({
    title: 'Lecture image',
    subtitle: lecture.title,
    submitLabel: 'Save image',
    body: `
      <div class="preview-box preview-large" id="thumb-preview">${
        lecture.thumbnail ? `<img src="${esc(lecture.thumbnail)}" alt="" /> Image attached` : 'No thumbnail — the app shows the subject icon instead.'
      }</div>
      <div class="field">
        <label for="f-thumb-url">Picture</label>
        <div class="upload-row">
          <input class="input" id="f-thumb-url" name="thumbnail" value="${esc(lecture.thumbnail || '')}" placeholder="/uploads/… or https://…" maxlength="500" />
          ${pickerButton('f-thumb-url')}
          <button class="btn btn-ghost" type="button" data-clear="f-thumb-url">Clear</button>
        </div>
        <div class="hint">${window.ALLEN_NATIVE ? 'Pick a picture from this phone' : 'Upload a PNG, JPG, WebP or GIF up to 14 MB'}, paste a web address, or choose one of the app’s pictures below. Clear it to show the subject icon.</div>
      </div>
      <div class="cover-row" role="group" aria-label="Pictures from the app">${window.AllenCatalog.coverArt.map(([url, name]) => `<button type="button" data-cover="${esc(url)}" title="${esc(name)}"><img src="${esc(url)}" alt="${esc(name)}" /></button>`).join('')}</div>`,
    onSubmit: async (data) => {
      await api(`/api/admin/lectures/${lecture.id}`, { method: 'PUT', body: JSON.stringify({ thumbnail: String(data.get('thumbnail') || '').trim() }) });
      await markLectureEdited(lecture.id);
      await reload();
      toast('Lecture image updated');
    },
  });
  form.querySelectorAll('[data-cover]').forEach((btn) => btn.addEventListener('click', () => {
    const input = form.querySelector('#f-thumb-url');
    input.value = btn.dataset.cover;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }));
}

/* ---------------------------------------------------------------- lecture form */

function openLectureForm(lecture, preset = {}) {
  if (!state.data.subjects.length) {
    toast('Add a subject first', 'error');
    return openSubjectForm(null);
  }
  const isEdit = Boolean(lecture);
  const model =
    lecture || {
      title: '',
      subjectId: state.data.subjects[0].id,
      chapterId: '',
      faculty: '',
      description: '',
      sourceType: 'none',
      sourceUrl: '',
      thumbnail: '',
      notesUrl: '',
      durationMin: 0,
      free: false,
      published: true,
      scheduledAt: '',
      order: state.data.lectures.length + 1,
      ...preset,
    };

  const body = `
    <div class="field">
      <label for="f-title">Lecture title</label>
      <input class="input" id="f-title" name="title" value="${esc(model.title)}" placeholder="Units, Dimensions & Error Analysis" maxlength="180" required />
    </div>
    <div class="field-row">
      <div class="field">
        <label for="f-subject">Subject</label>
        <select class="select" id="f-subject" name="subjectId" required>
          ${state.data.subjects.map((s) => `<option value="${esc(s.id)}" ${model.subjectId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="f-chapter">Chapter</label>
        <select class="select" id="f-chapter" name="chapterId">
          <option value="">No chapter</option>
        </select>
      </div>
    </div>
    <div class="field-row">
      <div class="field">
        <label for="f-faculty">Faculty</label>
        <input class="input" id="f-faculty" name="faculty" value="${esc(model.faculty)}" placeholder="Dr. A. Sharma" maxlength="80" />
      </div>
      <div class="field">
        <label for="f-duration">Duration (minutes)</label>
        <input class="input" id="f-duration" name="durationMin" type="number" min="0" step="1" value="${esc(model.durationMin || 0)}" />
      </div>
    </div>

    <div class="field">
      <label for="f-class-type">Class type in planner</label>
      <select class="select" name="classType" id="f-class-type">
        ${[['offline','Offline class'],['recorded','Recorded class'],['live','Live class']].map(([type,label])=>`<option value="${type}" ${model.classType===type?'selected':''}>${label}</option>`).join('')}
      </select>
    </div>
    <div class="field">
      <label for="f-source-type">Lecture format</label>
      <select class="select" id="f-source-type" name="sourceType">
        ${['youtube', 'mp4', 'hls', 'pdf', 'link', 'none']
          .map((t) => `<option value="${t}" ${model.sourceType === t ? 'selected' : ''}>${STATUS_LABEL[t]}</option>`)
          .join('')}
      </select>
    </div>
    <div class="field">
      <label for="f-source-url">Lecture link</label>
      <div class="upload-row">
        <input class="input" id="f-source-url" name="sourceUrl" value="${esc(model.sourceUrl)}" placeholder="https://youtu.be/… or /uploads/lecture.mp4" />
        ${window.ALLEN_NATIVE ? '' : `<label class="btn btn-ghost file-btn">${svgIcon('upload', 'icon icon-sm')} Upload<input type="file" accept="video/mp4,video/webm,audio/mpeg,audio/mp4,application/pdf" data-target="f-source-url" /></label>`}
      </div>
      <div class="hint" id="source-hint">${esc(sourceHint(model.sourceType))}</div>
      ${
        window.ALLEN_NATIVE
          ? `<div class="upload-row" style="margin-top:9px">
               <button class="btn btn-ghost" type="button" data-native-pick="video" data-target="f-source-url">
                 ${svgIcon('upload', 'icon icon-sm')} Pick a video from this phone
               </button>
             </div>
             <div class="hint">Copied into the app's own storage — works offline, no upload needed.</div>`
          : ''
      }
    </div>

    <div class="field">
      <label for="f-thumb-url">Lecture image (optional)</label>
      <div class="upload-row">
        <input class="input" id="f-thumb-url" name="thumbnail" value="${esc(model.thumbnail)}" placeholder="/uploads/… or https://…" />
        ${pickerButton('f-thumb-url')}
        <button class="btn btn-ghost" type="button" data-clear="f-thumb-url">Clear</button>
      </div>
      <div class="cover-row" role="group" aria-label="Pictures from the app">${window.AllenCatalog.coverArt.map(([url, name]) => `<button type="button" data-cover="${esc(url)}" title="${esc(name)}"><img src="${esc(url)}" alt="${esc(name)}" /></button>`).join('')}</div>
      <div class="preview-box" id="thumb-preview">${
        model.thumbnail ? `<img src="${esc(model.thumbnail)}" alt="" /> Image attached` : 'No thumbnail — the app shows the subject icon instead.'
      }</div>
    </div>

    <div class="field">
      <label for="f-notes-url">Notes / PDF (optional)</label>
      <div class="upload-row">
        <input class="input" id="f-notes-url" name="notesUrl" value="${esc(model.notesUrl)}" placeholder="/uploads/… or https://…" />
        ${pickerButton('f-notes-url', 'pdf')}
        <button class="btn btn-ghost" type="button" data-clear="f-notes-url">Clear</button>
      </div>
    </div>

    <div class="field">
      <label for="f-desc">Description</label>
      <textarea class="textarea" id="f-desc" name="description" maxlength="2000" placeholder="What does this lecture cover?">${esc(model.description)}</textarea>
    </div>

    <div class="field-row-3">
      <div class="field">
        <label for="f-order">Order</label>
        <input class="input" id="f-order" name="order" type="number" value="${esc(model.order || 0)}" min="0" step="1" />
      </div>
      <div class="field">
        <label for="f-schedule">Schedule (optional)</label>
        <input class="input" id="f-schedule" name="scheduledAt" type="datetime-local" value="${esc(toLocalInput(model.scheduledAt))}" />
        <label for="f-ends" style="margin-top:8px">Ends at</label>
        <input class="input" id="f-ends" type="time" />
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
          <button type="button" class="btn btn-ghost btn-sm" data-sched-preset="today">Today</button>
          <button type="button" class="btn btn-ghost btn-sm" data-sched-preset="tomorrow">Tomorrow</button>
          <button type="button" class="btn btn-ghost btn-sm" data-sched-preset="clear">Clear</button>
        </div>
      </div>
      <div class="field">
        <label>Flags</label>
        <div style="display:flex;gap:8px">
          <label class="chip" style="cursor:pointer;gap:6px"><input type="checkbox" id="f-free" ${model.free ? 'checked' : ''} style="margin:0" /> Free</label>
          <label class="chip" style="cursor:pointer;gap:6px"><input type="checkbox" id="f-published" ${model.published !== false ? 'checked' : ''} style="margin:0" /> Published</label>
        </div>
      </div>
    </div>`;

  const form = openSheet({
    title: isEdit ? 'Edit lecture' : 'New lecture',
    subtitle: isEdit ? model.title : 'Publish a lecture to the app instantly',
    body,
    submitLabel: isEdit ? 'Save changes' : 'Publish lecture',
    onSubmit: async (data) => {
      const schedule = data.get('scheduledAt');
      const payload = {
        title: data.get('title'),
        subjectId: data.get('subjectId'),
        chapterId: data.get('chapterId'),
        faculty: data.get('faculty'),
        durationMin: Number(data.get('durationMin') || 0),
        sourceType: data.get('sourceType'),
        classType: data.get('classType'),
        sourceUrl: data.get('sourceUrl'),
        thumbnail: data.get('thumbnail'),
        notesUrl: data.get('notesUrl'),
        description: data.get('description'),
        order: Number(data.get('order') || 0),
        free: document.getElementById('f-free').checked,
        published: document.getElementById('f-published').checked,
        scheduledAt: schedule ? new Date(schedule).toISOString() : '',
      };
      const savedLecture = isEdit
        ? await api(`/api/admin/lectures/${model.id}`, { method: 'PUT', body: JSON.stringify(payload) })
        : await api('/api/admin/lectures', { method: 'POST', body: JSON.stringify(payload) });
      await markLectureEdited(isEdit ? model.id : savedLecture?.lecture?.id);
      await reload();
      toast(isEdit ? 'Lecture updated' : 'Lecture published');
    },
  });

  const subjectSelect = form.querySelector('#f-subject');
  const chapterSelect = form.querySelector('#f-chapter');
  const fillChapters = (selected) => {
    const items = state.data.chapters.filter((c) => c.subjectId === subjectSelect.value);
    chapterSelect.innerHTML = `<option value="">No chapter</option>${items
      .map((c) => `<option value="${esc(c.id)}" ${selected === c.id ? 'selected' : ''}>${esc(c.title)}</option>`)
      .join('')}`;
  };
  fillChapters(model.chapterId);
  subjectSelect.addEventListener('change', () => fillChapters(''));

  const typeSelect = form.querySelector('#f-source-type');
  typeSelect.addEventListener('change', () => {
    const hint = form.querySelector('#source-hint');
    hint.textContent = sourceHint(typeSelect.value);
    const url = form.querySelector('#f-source-url');
    if (typeSelect.value === 'none') url.value = '';
  });

  // Start, end and duration stay in step: changing any one updates the others.
  const starts = form.querySelector('#f-schedule'), ends = form.querySelector('#f-ends'), mins = form.querySelector('#f-duration');
  const showEnd = () => {
    ends.disabled = !starts.value;
    ends.value = starts.value && Number(mins.value) ? toLocalInput(new Date(new Date(starts.value).getTime() + Number(mins.value) * 60000).toISOString()).slice(11) : '';
  };
  ends.addEventListener('change', () => {
    if (!starts.value || !ends.value) return;
    const from = new Date(starts.value), [h, m] = ends.value.split(':').map(Number), n = h * 60 + m - from.getHours() * 60 - from.getMinutes();
    mins.value = n > 0 ? n : n + 1440;
  });
  starts.addEventListener('input', showEnd);
  mins.addEventListener('input', showEnd);
  showEnd();
  form.querySelectorAll('[data-cover]').forEach((btn) => btn.addEventListener('click', () => {
    const input = form.querySelector('#f-thumb-url');
    input.value = btn.dataset.cover;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }));

  form.querySelectorAll('[data-sched-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const schedInput = form.querySelector('#f-schedule');
      const preset = btn.dataset.schedPreset;
      if (preset === 'clear') { schedInput.value = ''; showEnd(); return; }
      const dt = new Date();
      if (preset === 'tomorrow') { dt.setDate(dt.getDate() + 1); dt.setHours(10, 0, 0, 0); }
      else { dt.setHours(dt.getHours() + 1, 0, 0, 0); }
      schedInput.value = toLocalInput(dt.toISOString());
      showEnd();
    });
  });
}

function sourceHint(type) {
  switch (type) {
    case 'youtube':
      return 'Paste a watch, youtu.be or Shorts URL. On Android, videos open in the YouTube app or browser.';
    case 'mp4':
      return 'Direct video file link ending in .mp4 (or an uploaded file URL).';
    case 'hls':
      return 'HLS playlist (.m3u8). Plays in Safari natively; other browsers use the bundled player.';
    case 'pdf':
      return 'PDF link — students open it from the lecture screen.';
    case 'link':
      return 'Any external page (Zoom, Drive, website). Opens in a new tab.';
    default:
      return 'Publish an offline class with its date, faculty and any attached notes.';
  }
}

/* ---------------------------------------------------------------- announcement form */

function openAnnouncementForm(item) {
  const isEdit = Boolean(item);
  const model = item || { title: '', body: '', active: true };
  const body = `
    <div class="field">
      <label for="f-title">Title</label>
      <input class="input" id="f-title" name="title" value="${esc(model.title)}" placeholder="New Physics lecture added" maxlength="140" required />
    </div>
    <div class="field">
      <label for="f-body">Message</label>
      <textarea class="textarea" id="f-body" name="body" maxlength="1200" placeholder="Units & Measurements is now live.">${esc(model.body)}</textarea>
    </div>
    <div class="switch-row">
      <div class="txt"><b>Show on home screen</b><small>Only the newest active announcement is displayed.</small></div>
      <label class="switch"><input type="checkbox" id="f-active" ${model.active !== false ? 'checked' : ''} /><span></span></label>
    </div>`;

  openSheet({
    title: isEdit ? 'Edit announcement' : 'New announcement',
    subtitle: 'A short note on the student home screen',
    body,
    submitLabel: isEdit ? 'Save changes' : 'Post',
    onSubmit: async (data) => {
      const payload = {
        title: data.get('title'),
        body: data.get('body'),
        active: document.getElementById('f-active').checked,
      };
      if (isEdit) await api(`/api/admin/announcements/${model.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/api/admin/announcements', { method: 'POST', body: JSON.stringify(payload) });
      await reload();
      toast(isEdit ? 'Announcement updated' : 'Announcement posted');
    },
  });
}

/* ---------------------------------------------------------------- data + actions */

async function reload() {
  state.data = await api('/api/admin/data');
  renderShell();
}

document.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-act]');
  if (!target) return;
  const act = target.dataset.act;
  const kind = target.dataset.kind;
  const id = target.dataset.id;
  const field = target.dataset.field;

  if (act === 'tab') {
    state.tab = target.dataset.tab;
    renderShell();
    window.scrollTo({ top: 0 });
    return;
  }

  if (act === 'logout' && window.AllenCloud?.enabled) {
    if (state.unsaved.size && !confirm('Sign out without saving your changes?')) return;
    target.disabled = true;
    state.unsaved.clear();
    await window.AllenCloud.signOut();
    location.replace('/'); // a fresh page, so nothing of this account stays in memory
    return;
  }
  if (act === 'sync-now') {
    await window.AllenCloud.sync();
    if (!state.unsaved.size && !modalHost.firstElementChild) await reload();
    toast(window.AllenCloud.status().text);
    return;
  }
  if (act === 'pick-image') {
    target.disabled = true;
    const picked = await window.__pickNativeFile('image', '');
    target.disabled = false;
    if (picked?.url) await setLectureImage(id, picked.url, 'Lecture image updated').catch((err) => toast(err.message, 'error'));
    else if (picked?.error) toast(picked.error, 'error');
    return;
  }
  if (act === 'clear-image') { await setLectureImage(id, '', 'Lecture image removed').catch((err) => toast(err.message, 'error')); return; }
  if (act === 'pin-off') {
    try { await api('/api/admin/pin', { method: 'POST', body: JSON.stringify({ pin: '' }) }); window.AllenCloud.setPin(''); await reload(); toast('PIN turned off'); } catch (err) { toast(err.message, 'error'); }
    return;
  }

  if (act === 'logout') {
    await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
    renderLogin('Signed out.');
    return;
  }

  if (act === 'view-json') {
    try {state.data=await api('/api/admin/data');viewBackup();}
    catch(err){toast(err.message,'error');}
    return;
  }
  if (act === 'export-json') {
    try {await exportBackup();} catch(err) {toast(err.message,'error');}
    return;
  }
  if (act === 'import-json') {
    if (state.data.account) { state.tab = 'setup'; window.AdminSetup.open('import'); renderShell(); window.scrollTo(0, 0); return; }
    openImportBackup();
    return;
  }
  if (act === 'reset-data') {
    const tgt = target.dataset.target;
    const msg = {
      progress: 'Clear watch progress for all students?',
      doubts: 'Delete all student doubts permanently?',
      feedback: 'Clear all student ratings?',
      demo: window.AllenCatalog.isBlank(state.data.settings.workspace) ? 'Empty this library? Subjects, chapters, lectures, tests, timetable and notices are removed on all your devices. Your name, email and class are kept.' : 'Replace subjects, chapters, lectures, announcements and Student App layout with the starter demo? Your admin password, access code and Allie API key will be kept.',
    }[tgt];
    if (!msg || !confirm(msg)) return;
    try {
      await api('/api/admin/reset', { method: 'POST', body: JSON.stringify({ target: tgt }) });
      await reload();
      toast(tgt === 'demo' ? (window.AllenCatalog.isBlank(state.data.settings.workspace) ? 'Library emptied' : 'Starter demo catalog restored') : 'Cleared');
    } catch (err) {
      toast(err.message, 'error');
    }
    return;
  }
  if (act === 'move') {
    const dir = target.dataset.dir === 'up' ? -1 : 1;
    try {
      if (kind === 'subject') {
        const ids = state.data.subjects.map((s) => s.id);
        const idx = ids.indexOf(id);
        const swap = idx + dir;
        if (idx < 0 || swap < 0 || swap >= ids.length) return;
        [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
        await api('/api/admin/reorder', { method: 'POST', body: JSON.stringify({ kind: 'subjects', ids }) });
      } else if (kind === 'chapter') {
        const ch = chapterById(id);
        if (!ch) return;
        const siblings = state.data.chapters.filter((c) => c.subjectId === ch.subjectId).sort((a, b) => (a.order || 0) - (b.order || 0)).map((c) => c.id);
        const idx = siblings.indexOf(id);
        const swap = idx + dir;
        if (idx < 0 || swap < 0 || swap >= siblings.length) return;
        [siblings[idx], siblings[swap]] = [siblings[swap], siblings[idx]];
        await api('/api/admin/reorder', { method: 'POST', body: JSON.stringify({ kind: 'chapters', ids: siblings }) });
      }
      await reload();
    } catch (err) {
      toast(err.message, 'error');
    }
    return;
  }
  if (act === 'dup') {
    try {
      if (kind === 'subject') {
        const s = subjectById(id);
        if (!s) return;
        await api('/api/admin/subjects', { method: 'POST', body: JSON.stringify({ name: `${s.name} (Copy)`, icon: s.icon, color: s.color, description: s.description, visible: s.visible }) });
        await reload();
        toast('Subject duplicated');
      } else if (kind === 'lecture') {
        const l = state.data.lectures.find((x) => x.id === id);
        if (!l) return;
        await api('/api/admin/lectures', { method: 'POST', body: JSON.stringify({ ...l, title: `${l.title} (Copy)` }) });
        await reload();
        toast('Lecture duplicated');
      }
    } catch (err) {
      toast(err.message, 'error');
    }
    return;
  }
  if (act === 'bulk-lectures') {
    const ids = [...document.querySelectorAll('[data-lecture-row]')].map((el) => el.dataset.lectureRow).filter(Boolean);
    if (!ids.length) return;
    const bulk = target.dataset.bulk;
    const payload = bulk === 'shift-plus' ? { ids, action: 'shift-days', days: 1 }
      : bulk === 'shift-minus' ? { ids, action: 'shift-days', days: -1 }
      : { ids, action: bulk };
    try {
      const res = await api('/api/admin/lectures/bulk', { method: 'POST', body: JSON.stringify(payload) });
      await reload();
      toast(`Updated ${res.affected} lecture${res.affected === 1 ? '' : 's'}`);
    } catch (err) {
      toast(err.message, 'error');
    }
    return;
  }

  if (act === 'copy-code') {
    const code = state.data.settings.accessCode;
    try {
      await navigator.clipboard.writeText(code);
      toast('Access code copied');
    } catch {
      toast(`Access code: ${code}`);
    }
    return;
  }

  if (act === 'add') {
    if (kind === 'subject') openSubjectForm(null);
    if (kind === 'chapter') openChapterForm(null, target.dataset.subject);
    if (kind === 'lecture') openLectureForm(null);
    if (kind === 'announcement') openAnnouncementForm(null);
    return;
  }

  if (act === 'image') {
    const item = state.data.lectures.find((l) => l.id === id);
    if (!item) return toast('Item not found', 'error');
    return openLectureImage(item);
  }

  if (act === 'edit') {
    const item =
      kind === 'subject'
        ? subjectById(id)
        : kind === 'chapter'
        ? chapterById(id)
        : kind === 'lecture'
        ? state.data.lectures.find((l) => l.id === id)
        : state.data.announcements.find((a) => a.id === id);
    if (!item) return toast('Item not found', 'error');
    if (kind === 'subject') openSubjectForm(item);
    if (kind === 'chapter') openChapterForm(item);
    if (kind === 'lecture') openLectureForm(item);
    if (kind === 'announcement') openAnnouncementForm(item);
    return;
  }

  if (act === 'toggle') {
    try {
      if (kind === 'subject') {
        const s = subjectById(id);
        await api(`/api/admin/subjects/${id}`, { method: 'PUT', body: JSON.stringify({ visible: !s.visible }) });
        toast(s.visible ? 'Subject hidden from app' : 'Subject is now visible');
      } else if (kind === 'lecture') {
        const l = state.data.lectures.find((x) => x.id === id);
        await api(`/api/admin/lectures/${id}`, { method: 'PUT', body: JSON.stringify({ published: !l.published }) });
        await markLectureEdited(id);
        toast(l.published ? 'Lecture unpublished' : 'Lecture published');
      } else if (kind === 'announcement') {
        const a = state.data.announcements.find((x) => x.id === id);
        await api(`/api/admin/announcements/${id}`, { method: 'PUT', body: JSON.stringify({ active: !a.active }) });
        toast(a.active ? 'Announcement hidden' : 'Announcement active');
      }
      await reload();
    } catch (err) {
      toast(err.message, 'error');
    }
    return;
  }

  if (act === 'del') {
    const labels = { subject: 'subject (and all its chapters and lectures)', chapter: 'chapter (and its lectures)', lecture: 'lecture', announcement: 'announcement' };
    if (!confirm(`Delete this ${labels[kind] || 'item'}? This cannot be undone.`)) return;
    try {
      const path = { subject: 'subjects', chapter: 'chapters', lecture: 'lectures', announcement: 'announcements' }[kind];
      await api(`/api/admin/${path}/${id}`, { method: 'DELETE' });
      await reload();
      toast('Deleted');
    } catch (err) {
      toast(err.message, 'error');
    }
  }
});

/* filters + forms that live on the page (not in a sheet) */
document.addEventListener('input', (event) => {
  if (event.target.id === 'lecture-search') {
    state.lectureFilter.q = event.target.value;
    const content = document.getElementById('content');
    content.innerHTML = viewLectures();
    const input = document.getElementById('lecture-search');
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
});

document.addEventListener('change', async (event) => {
  const card = event.target.closest?.('input[data-lecture-image]'), picture = card?.files?.[0];
  if (picture) {
    const label = card.closest('.file-btn');
    label.classList.add('busy');
    try {
      if (!/^image\/(png|jpeg|webp|gif)$/.test(picture.type)) throw new Error('Choose a PNG, JPG, WebP or GIF picture.');
      await setLectureImage(card.dataset.lectureImage, await uploadFile(picture), 'Lecture image updated');
    } catch (err) { toast(err.message, 'error'); label.classList.remove('busy'); card.value = ''; }
    return;
  }
  if (event.target.id === 'filter-subject') {
    state.lectureFilter.subject = event.target.value;
    document.getElementById('content').innerHTML = viewLectures();
  }
  if (event.target.id === 'filter-status') {
    state.lectureFilter.status = event.target.value;
    document.getElementById('content').innerHTML = viewLectures();
  }
});

document.addEventListener('submit', async (event) => {
  if (event.target.id === 'settings-form') {
    event.preventDefault();
    try {
      await api('/api/admin/settings', {
        method: 'POST',
        body: JSON.stringify({
          appName: document.getElementById('set-name').value,
          tagline: document.getElementById('set-tagline').value,
          support: document.getElementById('set-support').value,
          ...(state.data.account ? {} : { accessCode: document.getElementById('set-code').value, requireCode: document.getElementById('set-require').checked }),
        }),
      });
      await reload();
      toast('Settings saved');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  if (['account-form', 'pin-form', 'account-password-form'].includes(event.target.id) && state.data?.account) {
    event.preventDefault();
    const value = (id) => document.getElementById(id).value.trim();
    try {
      if (event.target.id === 'account-form') {
        if (window.AllenAccount.isDefaultCode(value('acc-code')) && !state.data.account.isDefault) throw new Error('ALNC-2026 is reserved for the default account.');
        await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ accessCode: value('acc-code') }) });
        await reload(); toast('Account code saved');
      } else if (event.target.id === 'pin-form') {
        const saved = await api('/api/admin/pin', { method: 'POST', body: JSON.stringify({ pin: value('pin-new') }) });
        window.AllenCloud.setPin(saved.pin); await reload(); toast('PIN saved');
      } else {
        if (value('acc-pass').length < 8) throw new Error('Use at least 8 characters.');
        await window.AllenCloud.changePassword(value('acc-pass')); event.target.reset(); toast('Password updated');
      }
    } catch (err) { toast(err.message, 'error'); }
    return;
  }

  if (event.target.id === 'password-form') {
    event.preventDefault();
    try {
      await api('/api/admin/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: document.getElementById('pw-current').value,
          newPassword: document.getElementById('pw-new').value,
        }),
      });
      await reload();
      toast('Password updated');
    } catch (err) {
      toast(err.message, 'error');
    }
  }
});

boot();
