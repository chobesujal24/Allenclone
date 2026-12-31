'use strict';
/* Browser and bundled WebView share the same data, playback and navigation
 * contract. native.js supplies the synchronous SQLite KV and API adapters. */
(function () {
  const state = {
    session: null, content: null, ui: null, theme: 'dark', course: 0, tab: 0,
    day: new Date(), month: null, progress: {}, install: null, page: '',
  };
  const view = document.getElementById('view');
  const sheet = document.getElementById('sheet');
  const native = !!window.ALLEN_NATIVE;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);
  /* Owner-editable text and artwork. *Stars* in a sentence mark the part to emphasise. */
  // The built-in privacy text describes a library that never leaves the device. With an account it does.
  const accountPrivacy = 'Your library, watch progress, practice history, saved notes, leaves, mood check-ins and doubts are saved in your account and on the devices where you sign in, so they can follow you. Other users cannot see them. The person who runs this app can open its database.\n\nWhen you ask Allie, your question and any photo are sent to the AI provider chosen in Admin → Allie AI.';
  const label = key => state.ui?.labels?.[key] || (key === 'legal.privacy' && state.session?.account ? accountPrivacy : window.AllenCatalog.labelText[key]) || '';
  const rich = (text, tag='b') => esc(text).replace(/\*([^*]+)\*/g, `<${tag}>$1</${tag}>`);
  const picture = name => state.ui?.images?.[name] || `/assets/art/${name}.webp`;
  const icon = (id, cls='') => {
    const dir = id.startsWith('ui-') ? 'ui' : 'extra';
    return `<i class="ico ${cls}" aria-hidden="true" style="--icon:url('/assets/${dir}/${id}.svg')"></i>`;
  };
  const POSTERS = {'/assets/img/motion.svg':'/assets/art/physics-track.webp','/assets/img/polynomial.svg':'/assets/art/maths-graph.webp'};
  function resource(raw) {
    let url = String(raw || '').trim();
    url = POSTERS[url] || url;
    return /^(?:https?:\/\/|\/(?:uploads|assets)\/)[^\s<>"\\]+$/i.test(url) ? url : '';
  }
  function subjectMark(subject) {
    const art = subject?.icon || 'general';
    if (resource(art)) return `<img class="subject-mark photo" src="${esc(art)}" alt="" />`;
    const slug = /^[a-z0-9-]+$/.test(art) ? art : 'general';
    return `<i aria-hidden="true" class="ico subject-mark" style="--icon:url('/assets/subjects/${slug}.svg')"></i>`;
  }
  function toast(message) {
    const element = document.getElementById('toast');
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toast.timeout);
    toast.timeout = setTimeout(() => element.classList.remove('show'), 2400);
  }
  window.appToast = toast;
  function openSheet(title, markup) {
    sheet.innerHTML = `<header><h2 id="sheet-title">${esc(title)}</h2><button type="button" class="icon-button" aria-label="Close" data-action="close">${icon('ui-close')}</button></header>${markup}`;
    if (!sheet.open) {
      if (sheet.showModal) sheet.showModal(); else sheet.setAttribute('open','');
    }
    document.body.classList.add('sheet-open');
  }
  function closeSheet() {
    if (sheet.open && sheet.close) sheet.close(); else sheet.removeAttribute('open');
    document.body.classList.remove('sheet-open');
  }
  sheet.addEventListener('close', () => document.body.classList.remove('sheet-open'));
  sheet.addEventListener('click', e => {
    if (e.target !== sheet) return;
    const rect = sheet.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) closeSheet();
  });

  const memory = new Map();
  function get(key) {
    try { return native ? window.__nativeKV.get(key) : localStorage.getItem(key); }
    catch { return memory.get(key) || null; }
  }
  function put(key, value) {
    try {
      if (native) window.__nativeKV.set(key, value); else localStorage.setItem(key, value);
    } catch {
      memory.set(key, value);
      toast('Device storage is not available. Changes may not persist.');
    }
  }
  // An account keeps its own lists on this device even if two people share a name or one changes theirs.
  const identity = () => state.session?.account?.id || state.session?.student?.name || 'guest';
  const scoped = key => `allenc.${key}.${identity()}`;
  function load(key, fallback) {
    try { return JSON.parse(get(scoped(key)) || 'null') ?? fallback; } catch { return fallback; }
  }
  function store(key,value) { put(scoped(key),JSON.stringify(value)); window.AllenCloud?.touch(key); }
  function device() {
    let id = get('allenc.device');
    if (!id) {
      const bytes = crypto.getRandomValues(new Uint8Array(18));
      id = Array.from(bytes, n => n.toString(16).padStart(2,'0')).join('');
      put('allenc.device',id);
    }
    return id;
  }
  async function api(path, options={}) {
    const cloud = window.AllenCloud;
    if (native) { const answer = await window.__nativeRequest(path, options); cloud?.wrote(path, options, answer); return answer; }
    const headers = { 'Content-Type':'application/json', ...cloud?.headers() };
    if (path === '/api/progress' || path.startsWith('/api/doubts') || path === '/api/feedback') headers['X-Study-Device'] = device();
    const response = await fetch(path,{ credentials:'same-origin', cache:'no-store', headers, ...options });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error || 'Unable to load data.'), {status:response.status});
    cloud?.wrote(path, options, data);
    return data;
  }
  const post = (path, body) => api(path, {method:'POST', body:JSON.stringify(body)});
  function applyTheme(value, save=false) {
    state.theme = value === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = state.theme;
    if (save) put('allenc.theme', state.theme);
    const light = state.theme === 'light';
    const surface = state.page === 'class';
    const meta = document.querySelector('meta[name="theme-color"]');
    // The Allie tab's blue runs up behind the status bar.
    const top = state.page === 'doubts' ? (light ? '#58b9ff' : '#1a98e7') : '';
    if (meta) meta.content = top || (light ? (surface ? '#ffffff' : '#f6f7f9') : (surface ? '#212121' : '#0f0f0f'));
    // One atomic native update (theme + surface + status-bar tint) so Android never commits a
    // half-applied state; older shells fall back to the two separate calls.
    if (native && window.AllenNative.setChromeState) window.AllenNative.setChromeState(light, surface, top);
    else {
      if (native && window.AllenNative.setChrome) window.AllenNative.setChrome(light, surface);
      if (native && top && window.AllenNative.setTopColor) window.AllenNative.setTopColor(top);
    }
    document.querySelectorAll('[data-action="theme"]').forEach(button => button.setAttribute('aria-checked',String(!light)));
  }
  const course = () => state.ui.courses[state.course] || state.ui.courses[0];
  const subjects = () => state.content.subjects.filter(s => !course().subjects.length || course().subjects.includes(s.id));
  const subjectOf = l => state.content.subjects.find(s => s.id === l.subjectId);
  const subjectName = l => subjectOf(l)?.name || 'Subject';
  function lectures() {
    const allowed = new Set(subjects().map(s => s.id));
    return state.content.lectures.filter(l => allowed.has(l.subjectId));
  }
  const lecture = id => state.content.lectures.find(l => l.id === id);
  function profile() {
    const ui = state.ui;
    return { name:state.session.student?.name || ui.name || 'Student', phone:ui.phone, email:ui.email,
      batch:`Class ${course().grade.replace(/(st|nd|rd|th)$/i,'')} | ${course().exam}` };
  }
  const pad = n => String(n).padStart(2,'0');
  const dayKey = date => `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;
  const shift = (date, days) => new Date(date.getFullYear(),date.getMonth(),date.getDate()+days,12);
  const monday = date => shift(date, -((date.getDay()+6)%7));
  function when(l) {
    if (!l?.scheduledAt) return null;
    const date = new Date(l.scheduledAt);
    return Number.isFinite(date.getTime()) ? date : null;
  }
  function scheduled(date, sorted=true) {
    const rows = lectures().filter(l => when(l) && dayKey(when(l)) === dayKey(date));
    return rows.sort(sorted ? (a,b) => when(a) - when(b) : (a,b) => a.order - b.order);
  }
  function time(date, padded) {
    let h = date.getHours() % 12 || 12;
    return `${padded ? pad(h) : h}:${pad(date.getMinutes())} ${date.getHours()<12?'AM':'PM'}`;
  }
  function range(l, padded=false) {
    const start = when(l);
    if (!start) return l.durationMin ? `${l.durationMin} min` : '';
    const end = new Date(start.getTime()+60000*l.durationMin);
    return time(start,padded) + (l.durationMin ? ` - ${time(end,padded)}` : '');
  }

  /* A native update commits to SQLite inside the bridge call, including on
     pagehide. Per-profile local snapshots are the retry queue on the web. */
  const watched = id => !!state.progress[id]?.watched;
  const sync = entries => api('/api/progress',{method:'POST',body:JSON.stringify({ entries }), keepalive:true});
  function progress(id, percent, seconds, complete) {
    const entry = {lectureId:id, percent:complete ? 100 : Math.min(99,Math.max(0,Math.round(percent || 0))), seconds:Math.max(0,Math.floor(seconds || 0)), watched:!!complete, updatedAt:new Date().toISOString()};
    state.progress[id] = entry;
    state.progress.__last = id;
    store('progress',state.progress);
    sync([entry]).catch(() => { /* resync the newer snapshot on next open */ });
  }
  async function hydrateProgress() {
    const history = load('progress',{});
    const entries = {};
    const valid = new Set(state.content.lectures.map(l => l.id));
    if (history.__last) entries.__last = history.__last;
    for (const [id,old] of Object.entries(history)) {
      if (old && valid.has(id)) entries[id] = {...old,lectureId:id,updatedAt:old.updatedAt || old.at || ''};
    }
    const remote = (await api('/api/progress').catch(() => ({progress:[]}))).progress || [];
    const pending = new Set(Object.keys(entries).filter(id => valid.has(id)));
    for (const row of remote) {
      if (!valid.has(row.lectureId)) continue;
      const local = entries[row.lectureId];
      if (!local || String(local.updatedAt) <= String(row.updatedAt)) {
        entries[row.lectureId] = row;
        pending.delete(row.lectureId);
      }
    }
    if (pending.size) {
      const rows = Array.from(pending,id => entries[id]);
      for (let i=0;i<rows.length;i+=100) sync(rows.slice(i,i+100)).catch(() => {});
    }
    state.progress = {...history,...entries};
    store('progress',state.progress);
  }
  function youtubeId(raw) {
    try {
      const url = new URL(raw);
      const host = url.hostname.replace(/^(www\.|m\.)/,'');
      if (!['youtu.be','youtube.com','youtube-nocookie.com'].includes(host)) return '';
      const id = host === 'youtu.be' ? url.pathname.slice(1) : url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : '';
    } catch { return ''; }
  }
  function link(url,label,kind='ic_arrow_diagonal_top_right') {
    const href = resource(url);
    return href ? `<a class="link-row" href="${esc(href)}" target="_blank" rel="noopener" data-open>${icon(kind)}<span>${esc(label)}</span>${icon('ic_chevron_left','next')}</a>` : '';
  }
  function external(href) {
    if (!native || !resource(href)) return false;
    window.AllenNative.openExternal(new URL(href,location.href).href);
    return true;
  }
  function download(payload) {
    const src = URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
    const a = document.createElement('a');
    a.href = src; a.download = `allen-backup-${dayKey(new Date())}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(src), 2000);
  }
  const markButton = id => `<button type="button" class="primary mark" data-action="mark" data-id="${esc(id)}" aria-pressed="${watched(id)}">${icon('ui-check')}<span>${watched(id) ? 'Completed' : 'Mark complete'}</span></button>`;
  function media(l) {
    const url = resource(l.sourceUrl);
    const notes = resource(l.notesUrl);
    const type = l.sourceType;
    const poster = resource(l.thumbnail);
    const id = type==='youtube' ? youtubeId(url) : '';
    let player = '', files = '';
    if (url && (type === 'mp4' || type==='hls')) {
      player = `<video controls playsinline preload="metadata" id="player-video" class="player" data-id="${esc(l.id)}" ${poster ? `poster="${esc(poster)}"` : ''}></video><p id="player-error" hidden>Playback unavailable. ${link(url,'Open video instead')}</p>`;
    } else if (id && !native) {
      player = `<iframe class="player" title="${esc(l.title)}" src="https://www.youtube-nocookie.com/embed/${id}?playsinline=1" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    }
    if (url && (type === 'link' || type === 'youtube')) files += link(url,type==='youtube'?'Watch on YouTube':'Open lecture');
    if (url && type === 'pdf' && url !== notes) files += link(url,'Lecture PDF','ic_pdf');
    if (notes) files += link(notes,'Class notes','ic_pdf');
    if (!player && !files && !l.description) return '';
    const checkpoint = state.progress[l.id]?.percent || 0;
    return `<section class="body-block resources">${player ? `<h2>Recording</h2>${player}` : ''}
      ${player ? `<progress max="100" value="${checkpoint}" aria-label="Watch progress"></progress>` : ''}
      ${l.description ? `<p class="copy">${esc(l.description)}</p>` : ''}
      ${files ? `<div class="note-row">${files}</div>` : ''}
      ${markButton(l.id)}</section>`;
  }
  let playerCleanup = null, hlsLoad;
  function loadHls() {
    if (!hlsLoad) hlsLoad = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src='/js/hls.js'; script.onload=() => resolve(window.Hls);
      script.onerror=() => {hlsLoad=null; reject(new Error('No HLS support'));};
      document.head.append(script);
    });
    return hlsLoad;
  }
  function disposePlayer() { if (playerCleanup) playerCleanup(); playerCleanup=null; }
  function bindPlayer() {
    const el = document.getElementById('player-video');
    if (!el) return;
    const l = lecture(el.dataset.id), id = l.id;
    const bar = view.querySelector('progress');
    const err = document.getElementById('player-error');
    let stream, disposed=false, active=false, lastTime=-1;
    const fail = () => { if (!disposed) err.hidden=false; };
    function commit(end=false, force=false) {
      if (disposed || !active || !Number.isFinite(el.duration) || el.duration<=0) return;
      const position = Math.floor(el.currentTime);
      if (!force && Math.abs(lastTime - position) < 5) return;
      if (!end && position === lastTime) return;
      lastTime=position;
      const done = end || watched(id);
      progress(id,100*el.currentTime/el.duration,position,done);
      bar.value=state.progress[id].percent;
      if (end) view.querySelector('.mark').outerHTML=markButton(id);
    }
    el.addEventListener('loadedmetadata',()=>{
      const saved = state.progress[id];
      if (!saved?.watched && saved?.seconds && saved.seconds < el.duration-1) el.currentTime=saved.seconds;
    });
    el.addEventListener('play',()=>{active=true;err.hidden=true;});
    el.addEventListener('timeupdate',()=>commit());
    el.addEventListener('pause',()=>commit(false,true));
    el.addEventListener('ended',()=>commit(true,true));
    el.addEventListener('error',fail);
    const flush = () => commit(false,true);
    document.addEventListener('visibilitychange',flush);
    window.addEventListener('pagehide',flush);
    playerCleanup = () => {
      flush(); disposed=true; document.removeEventListener('visibilitychange',flush); window.removeEventListener('pagehide',flush);
      if (stream) stream.destroy();
      if (!el.paused) el.pause();
      el.removeAttribute('src');
    };
    if (l.sourceType === 'hls' && !el.canPlayType('application/vnd.apple.mpegurl')) {
      loadHls().then(Hls => {
        if (disposed) return;
        if (!Hls?.isSupported()) return fail();
        stream = new Hls(); state.hls = stream; stream.loadSource(l.sourceUrl); stream.attachMedia(el);
        stream.on(Hls.Events.ERROR, (_event,data)=>{ if (data.fatal) fail(); });
      }).catch(fail);
    } else el.src=resource(l.sourceUrl);
  }
  function toggleMark(button) {
    const id = button.dataset.id;
    if (!lecture(id)) return;
    progress(id,0,0,!watched(id));
    button.outerHTML = markButton(id);
    const bar = view.querySelector('progress');
    if (bar) bar.value=state.progress[id].percent;
  }
  function gate(message='') {
    const needCode = state.session?.requireCode !== false;
    view.classList.remove('has-nav');
    view.innerHTML = `<section class="gate"><form id="gate-form">
      <img alt="" width="66" height="66" src="/assets/img/allen-round.png"/>
      <h1>${esc(state.session?.appName || 'ALLEN')}</h1><p>${esc(state.session?.tagline || 'Sign in to your course')}</p>
      <label>Your name<input class="input" name="name" autocomplete="name" maxlength="60" required></label>
      ${needCode?'<label>Access code<input class="input" name="code" placeholder="Code from your mentor" maxlength="40" required></label>':''}
      <p role="alert" class="error">${esc(message)}</p><button class="primary" type="submit">Continue</button>
      <a class="admin-link" href="/admin">Admin Panel</a></form></section>`;
    view.querySelector('form').onsubmit=async event=>{
      event.preventDefault();
      const form=event.target, btn=form.querySelector('button');
      btn.disabled=true;
      try {
        await post('/api/session',Object.fromEntries(new FormData(form)));
        put('allenc.signedOut','');
        await window.StudyApp.boot();
      } catch (e) { form.querySelector('.error').textContent=e.message; btn.disabled=false; }
    };
  }
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();state.install=e;});
  if (!native && 'serviceWorker' in navigator) {
    window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
  }
  applyTheme(get('allenc.theme'));
  window.StudyApp = {state, view, sheet, native, esc, label, rich, picture, icon, resource, subjectMark, toast, openSheet, closeSheet, get, put, load, store, api, post,
    applyTheme, course, subjects, subjectOf, subjectName, lectures, lecture, profile, dayKey, shift, monday, when, scheduled, range, watched, hydrateProgress,
    external, link, download, media, bindPlayer, disposePlayer, toggleMark, gate};
})();
