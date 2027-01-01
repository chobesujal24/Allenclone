/* Allie AI doubts, Pop Quiz results, connection status, rating, account and
 * player sheets. Copy follows the ALLEN 6.27.2 string tables (in_class_allie_*,
 * pop_quiz_*, connection_*, delete_account_*, playback_speed/quality). */
'use strict';
(function (app) {
  const {state, view, esc, icon, toast, openSheet, closeSheet, api, post, subjects, course, profile} = app;
  const base = app.tools;
  let poll = null, pending = null;
  const draft = {text: '', subjectId: '', language: 'English', anonymous: false, image: ''};
  const filter = {status: 'all', subject: ''};
  const QUICK = ['Explain in simpler words', 'Give me an example', 'Show the formula used', 'Explain step by step'];
  const RULES = [['ic_question', 'Only academic doubts are allowed'], ['ic_info_circle_outlined', 'Misuse of this feature will lead to strict action'], ['ic_lock', 'Chat is private between you & your teacher'], ['ic_tick_circle', 'Ask one doubt at once']];
  const STATUS_CLASS = {thinking: 'wait', answered: 'ok', sent: 'wait', replied: 'info', resolved: 'done', closed: 'done'};
  const page = (title, body, back = '#/home', extra = '') => `${app.header(title, back, extra)}<section class="body-block tool-page allie-page">${body}</section>`;

  /* ------------------------------------------------------------ helpers */
  function ago(iso) {
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return '';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
    return new Date(t).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
  }
  // Models often answer in TeX; ALLEN renders maths, so show readable symbols.
  const SYM = {times:'×',cdot:'·',div:'÷',pm:'±',approx:'≈',neq:'≠',ne:'≠',leq:'≤',geq:'≥',le:'≤',ge:'≥',Rightarrow:'⇒',rightarrow:'→',to:'→',infty:'∞',angle:'∠',triangle:'△',parallel:'∥',perp:'⊥',therefore:'∴',because:'∵',equiv:'≡',sim:'∼',in:'∈',cup:'∪',cap:'∩',sum:'Σ',int:'∫',partial:'∂',dots:'…',ldots:'…',cdots:'…',implies:'⇒',iff:'⇔',leftrightarrow:'↔',rightleftharpoons:'⇌',circ:'°',degree:'°',quad:' ',qquad:' ',left:'',right:'',vec:'',hat:'',bar:'',displaystyle:'',
    alpha:'α',beta:'β',gamma:'γ',delta:'δ',Delta:'Δ',theta:'θ',lambda:'λ',mu:'μ',pi:'π',sigma:'σ',Sigma:'Σ',omega:'ω',Omega:'Ω',rho:'ρ',phi:'φ',epsilon:'ε',tau:'τ',eta:'η',nu:'ν'};
  const tex = s => s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)').replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
    .replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^{}]*)\}/g, '$1').replace(/\\([a-zA-Z]+)/g, (m, w) => SYM[w] ?? w)
    .replace(/\\[,;! ]/g, ' ').replace(/[{}]/g, '').replace(/[ \t]+/g, ' ').trim();
  const plainMath = t => String(t).replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g, (m, a, b, c, d) => tex(a || b || c || d));
  /** Escapes first, then applies a tiny, safe subset of markdown. */
  function rich(text) {
    const lines = esc(plainMath(text)).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      // *italic*, but never a multiplication sign: the stars must hug a word.
      .replace(/(^|[\s(])\*(?![\s*])([^*\n]*[^\s*])\*(?=[\s).,;:!?]|$)/gm, '$1<em>$2</em>').split('\n');
    let html = '', list = '';
    for (const line of lines) {
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { if (list) { html += `</${list}>`; list = ''; } html += '<hr>'; continue; }
      const m = /^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
      if (m) {
        const tag = m[1] ? 'ol' : 'ul';
        if (list !== tag) { if (list) html += `</${list}>`; html += tag === 'ol' ? `<ol start="${Number(m[1]) || 1}">` : '<ul>'; list = tag; }
        html += `<li>${m[2]}</li>`;
      } else {
        if (list) { html += `</${list}>`; list = ''; }
        html += line.trim() ? `<p>${line}</p>` : '';
      }
    }
    return html + (list ? `</${list}>` : '');
  }
  function statusPill(status, label) {
    return `<span class="doubt-status ${STATUS_CLASS[status] || ''}">${esc(status === 'sent' && state.session?.account ? 'Saved' : label || status)}</span>`;
  }
  function playLotties() {
    view.querySelectorAll('[data-lottie]:not([data-ready])').forEach(el => {
      el.dataset.ready = '1';
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      app.loadLottie().then(l => {
        if (!el.isConnected) return;
        const anim = l.loadAnimation({container: el, renderer: 'svg', loop: true, autoplay: true, path: `/assets/lottie/${el.dataset.lottie}.json`});
        // Hide the still fallback only once there is something to show.
        anim.addEventListener('DOMLoaded', () => el.classList.add('playing'));
      }).catch(() => {});
    });
  }
  const routeId = () => (location.hash.split('/')[2] || '').split('?')[0];
  function stopPoll() { clearInterval(poll); poll = null; }
  const config = () => state.content?.allie || {enabled: true, followUps: 5, teacher: 'Teacher', languages: ['English', 'Hinglish', 'Hindi']};

  /* --------------------------------------------------- Your doubts list */
  let listCache = null;
  // Answer style, as in ALLEN's sheet: Detailed, Guided or Short.
  const MODES = [['detailed', 'Detailed', 'In-depth Explanation', 'ic_detailed_mode'], ['guided', 'Guided', 'Step by Step Guidance', ''], ['short', 'Short', 'Key Summary', 'ic_short_mode']];
  const GUIDED_ICON = '<svg class="guided-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 5H9a3.5 3.5 0 0 0 0 7h6a3.5 3.5 0 0 1 0 7H7"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="12" cy="12" r="1.6"/></svg>';
  let answerMode = app.load('allie-mode', 'detailed');
  if (!MODES.some(m => m[0] === answerMode)) answerMode = 'detailed';
  const modeIcon = m => m[3] ? icon(m[3]) : GUIDED_ICON;
  const modeLabel = () => { const m = MODES.find(x => x[0] === answerMode); return `${modeIcon(m)}${m[1]}`; };
  // When the Allie tab was entered: the intro and mascot loop resume from here.
  let enteredAt = 0;
  let moduleBannerDismissed = false;

  function allieLandingScreen() {
    const cfg = config();
    if (!cfg.enabled) return page('Allie', `<div class="empty-box allie-empty">${icon('ic_doubt_v2_selected')}<h2>Doubts are disabled</h2><p>Doubts disabled by teacher</p></div>`);
    const count = listCache ? listCache.length : 0;
    const allowImg = cfg.allowImages !== false;
    const heroTitle = cfg.heroTitle && cfg.heroTitle !== 'Ask your doubt' ? cfg.heroTitle : 'How can Allie help you today?';
    const heroSub = cfg.heroSubtitle && cfg.heroSubtitle !== 'Explain your question clearly so we can give a better answer' ? cfg.heroSubtitle : 'Clear doubts & simplify concepts';
    if (!view.querySelector(':scope > .page .allie-home')) enteredAt = performance.now();
    const t = (performance.now() - enteredAt) / 1000;
    const intro = !app.calm() && t < 5.1;
    return `<section class="allie-home ${cfg.morph === false ? 'calm-allie' : ''}" style="--t:${t.toFixed(2)}s"><header><h1>${esc(cfg.title || 'Allie')}</h1><button class="allie-hist ${intro ? 'intro open' : app.calm() ? 'open' : ''}" data-go="#/my-doubts" aria-label="My Doubts">${icon('ic_history')}<span>My Doubts</span></button></header>
      <div class="allie-mid">${app.mascot('live', '', t % 23.5)}<h2>${esc(heroTitle)}</h2><p>${esc(heroSub)}</p></div>
      ${cfg.moduleTip === false || moduleBannerDismissed || app.load('module-tip', false) ? '' : `<div class="module-tip" id="module-banner"><span><b>${esc(cfg.moduleTipTitle || 'Module solutions are back!')}</b>${esc(cfg.moduleTipText || 'Type your code and get instant solutions.')}</span><button data-action="allie-dismiss-module" aria-label="Dismiss">${icon('ui-close')}</button></div>`}
      ${composer('allie-quick', cfg.placeholder || 'Type, scan or speak your doubt', allowImg, true)}
      ${cfg.moduleSearch === false ? '' : `<p class="or">OR</p><button class="module-go" data-action="allie-module-lookup">${icon('ic_search_normal')}Search Module Solutions</button>`}</section>`;
  }
  /** "My Doubts" reveals at 1.8 s, holds, folds into its clock at 4.8 s (motion.css)
      and opens again while the student is typing. */
  function foldHistory() {
    const pill = view.querySelector('.allie-hist'), clock = pill?.querySelector('.ico'), text = view.querySelector('#allie-quick-text');
    if (!pill) return;
    const size = () => pill.style.setProperty('--fold', `${pill.offsetWidth - pill.offsetHeight / 2 - clock.offsetLeft - clock.offsetWidth / 2}px`);
    // Swap from the finished keyframes to the resting state without a second fold.
    const settle = open => {
      pill.style.transition = 'none';
      pill.classList.remove('intro');
      pill.classList.toggle('open', open);
      void pill.offsetWidth;
      pill.style.transition = '';
    };
    size();
    document.fonts?.ready?.then(() => { if (pill.isConnected) size(); });
    pill.addEventListener('animationend', event => { if (event.animationName === 'histIntro') settle(document.activeElement === text); });
    if (app.calm()) setTimeout(() => { if (pill.isConnected) pill.classList.toggle('open', document.activeElement === text); }, 2200);
    text?.addEventListener('focus', () => { size(); pill.classList.remove('intro'); pill.classList.add('open'); });
    text?.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== text && !text.value.trim()) pill.classList.remove('open'); }, 120));
  }
  /** One input card for the landing screen and the chat. */
  function composer(id, hint, camera, mode) {
    return `<form class="ask-card" id="${id}-form">${draft.image ? `<figure><img src="${esc(draft.image)}" alt="Attached photo"><button type="button" data-action="ask-remove-image" aria-label="Remove photo">${icon('ui-close')}</button></figure>` : ''}
      <textarea id="${id}-text" rows="1" maxlength="1500" placeholder="${esc(hint)}" aria-label="${esc(hint)}">${esc(draft.text)}</textarea>
      <div>${camera ? `<label class="cam" aria-label="Add a photo of your doubt" tabindex="0">${icon('ic_camera_filled')}<input type="file" id="${id}-image" accept="image/png,image/jpeg,image/webp" hidden></label>` : ''}
      ${mode ? `<button type="button" class="mode" data-action="allie-mode-sheet" aria-haspopup="dialog">${modeLabel()}</button>` : ''}
      <button type="button" class="mic" data-action="allie-voice" aria-label="Speak your doubt">${icon('ic_mic')}</button><button type="submit" class="go ${draft.text.trim() || draft.image ? 'ready' : ''}" aria-label="Send">${icon('ic_send_filled')}</button></div></form>`;
  }
  function bindComposer(id, send) {
    const form = view.querySelector(`#${id}-form`); if (!form) return;
    const ta = form.querySelector('textarea'), file = form.querySelector('input[type=file]');
    const fit = () => { draft.text = ta.value; form.querySelector('.go').classList.toggle('ready', !!(ta.value.trim() || draft.image)); ta.style.height = 'auto'; if (ta.scrollHeight) ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; };
    ta.addEventListener('input', fit); fit();
    if (file) file.addEventListener('change', async () => { if (!file.files[0]) return; try { draft.image = await shrink(file.files[0]); app.render(); } catch (e) { toast(e.message); } });
    form.onsubmit = e => { e.preventDefault(); send(ta.value.trim()); };
  }

  const SOLVED = ['resolved', 'closed'];
  const when = iso => {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'}).toLowerCase()
      : d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
  };
  const tone = name => /math/i.test(name) ? 'maths' : /phys/i.test(name) ? 'physics' : /chem/i.test(name) ? 'chemistry' : /bio|bot|zoo/i.test(name) ? 'biology' : 'general';
  function doubtsScreen() {
    const cfg = config();
    if (!cfg.enabled) return page('My Doubts', `<div class="empty-box allie-empty">${icon('ic_doubt_v2_selected')}<h2>Doubts are disabled</h2><p>Doubts disabled by teacher</p></div>`, '#/doubts');
    if (filter.status !== 'resolved') filter.status = 'open';
    const rows = (listCache || []).filter(d => (filter.status === 'resolved') === SOLVED.includes(d.status) && (!filter.subject || d.subjectId === filter.subject));
    const tab = (id, label) => `<button class="md-chip ${filter.status === id ? 'on' : ''}" data-action="doubt-filter" data-status="${id}" aria-pressed="${filter.status === id}">${label}</button>`;
    return page('My doubts', `
      <div class="md-filters" role="toolbar" aria-label="Filter doubts">
        <button class="md-chip" data-action="doubt-subject-filter"><b>${filter.subject ? 2 : 1}</b>Filter <svg class="md-sliders" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h9M18 7h3M3 17h3M12 17h9"/><circle cx="15" cy="7" r="3"/><circle cx="9" cy="17" r="3"/></svg></button>${tab('open', 'Open')}${tab('resolved', 'Resolved')}</div>
      <div id="doubt-list">${listCache === null ? '<div class="doubt-skeleton"></div><div class="doubt-skeleton"></div>' : rows.length ? rows.map(card).join('')
        : `<div class="empty-box allie-empty">${icon('ic_doubt_v2_selected')}<h2>No ${filter.status} doubts</h2><p>${listCache.length ? 'No doubts match this filter.' : 'Ask your first doubt to get started.'}</p><button class="secondary" data-go="#/buddy">${icon('ui-search')} Search my library instead</button></div>`}</div>
      <button class="md-new" data-go="#/ask">${icon('ic_plus')} New doubt</button>`, '#/doubts');
  }
  function card(d, i) {
    const note = ['sent', 'replied', 'closed', 'thinking'].includes(d.status) ? statusPill(d.status, d.statusLabel) : '';
    return `<button class="doubt-card ${tone(d.subject || '')}" data-go="#/doubt/${esc(d.id)}" style="--i:${Math.min(i, 8)}">
      <span class="doubt-card-top"><small><i></i>${esc(d.subject || 'General')}</small><time>${esc(when(d.createdAt || d.updatedAt))}</time></span>
      <b>${esc(d.text || d.title)}</b>
      ${d.image ? `<span class="doubt-attach">${icon('ic_document')} Photo attached</span>` : ''}${note}</button>`;
  }
  // Kept in memory for speed, so it has to go when another account signs in on this device.
  app.resetDoubts = () => { listCache = null; current = null; };
  app.refreshDoubts = () => refreshList();
  async function refreshList() {
    try {
      const data = await api('/api/doubts');
      listCache = data.doubts || [];
      if (data.config && state.content) state.content.allie = data.config;
    } catch (e) {
      listCache = listCache || [];
      toast(e.message);
    }
    if (state.page === 'my-doubts') {
      const el = view.querySelector('#doubt-list');
      if (el) {
        const tmp = document.createElement('div'); tmp.innerHTML = doubtsScreen();
        const next = tmp.querySelector('#doubt-list');
        // Only swap when something changed, so the cards don't animate twice.
        if (next.innerHTML !== el.innerHTML) el.replaceWith(next);
      }
    }
  }

  /* ------------------------------------------------------- Ask a doubt */
  const RULE_ICONS = ['ic_question', 'ic_info_circle_outlined', 'ic_lock', 'ic_tick_circle'];
  function askScreen() {
    const cfg = config();
    if (!cfg.enabled) return doubtsScreen();
    if (!draft.langChosen && cfg.defaultLanguage) draft.language = cfg.defaultLanguage;
    const list = subjects();
    const langs = (cfg.languages || ['English']).map(l => `<option ${draft.language === l ? 'selected' : ''}>${esc(l)}</option>`).join('');
    const rules = Array.isArray(cfg.rules) ? cfg.rules : RULES.map(([, t]) => t);
    const allowImg = cfg.allowImages !== false;
    const allowAnon = cfg.allowAnonymous !== false;
    if (!allowImg) draft.image = '';
    if (!allowAnon) draft.anonymous = false;
    return page(cfg.heroTitle || 'Ask your doubt', `
      ${rules.length ? `<ul class="allie-rules">${rules.map((t, i) => `<li>${icon(RULE_ICONS[i % RULE_ICONS.length])}<span>${esc(t)}</span></li>`).join('')}</ul>` : ''}
      <form id="ask-form" class="ask-form">
        <fieldset class="chip-row subject-chips"><legend>Doubt Type</legend>
          <button type="button" class="chip ${!draft.subjectId ? 'on' : ''}" data-action="ask-subject" data-id="">General</button>
          ${list.map(s => `<button type="button" class="chip ${draft.subjectId === s.id ? 'on' : ''}" data-action="ask-subject" data-id="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</fieldset>
        <label class="ask-box"><span class="sr-only">Your doubt</span><textarea name="text" id="ask-text" rows="6" maxlength="1500" placeholder="Type here">${esc(draft.text)}</textarea>
          <small class="counter" id="ask-count">${draft.text.length}/1500</small></label>
        ${allowImg ? `<div class="ask-attach">${draft.image ? `<figure class="ask-preview"><img src="${esc(draft.image)}" alt="Attached doubt image"/><button type="button" class="icon-button" data-action="ask-remove-image" aria-label="Remove photo">${icon('ui-close')}</button></figure>`
          : `<label class="attach-btn">${icon('ic_plus')}<span>Add a photo</span><small>Fit doubt within frame</small><input type="file" id="ask-image" accept="image/png,image/jpeg,image/webp" capture="environment" hidden></label>`}</div>` : ''}
        <label class="ask-line">Allie response language :<select name="language" id="ask-language">${langs}</select></label>
        ${allowAnon ? `<button type="button" class="ask-line switch-line" role="switch" aria-checked="${draft.anonymous}" data-action="ask-anon"><span>Ask your doubt anonymously</span><span class="mini-switch"></span></button>` : ''}
        <p role="alert" class="error" id="ask-error"></p>
        <button class="primary" type="submit" id="ask-submit">Submit</button>
      </form>`, '#/doubts');
  }
  function shrink(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('Attach a PNG, JPG or WEBP photo of your doubt.'));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Image capture failed'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Image capture failed'));
        img.onload = () => {
          const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  async function submitDoubt(form) {
    const err = form.querySelector('#ask-error'), btn = form.querySelector('#ask-submit');
    draft.text = form.querySelector('#ask-text').value.trim();
    draft.language = form.querySelector('#ask-language').value;
    if (!draft.text && !draft.image) { err.textContent = 'Explain your question clearly so we can give a better answer'; return; }
    btn.disabled = true; err.textContent = '';
    const body = {text: draft.text, subjectId: draft.subjectId, language: draft.language, anonymous: draft.anonymous, image: draft.image, course: profile().batch};
    pending = {text: draft.text, image: draft.image, subject: subjects().find(s => s.id === draft.subjectId)?.name || ''};
    app.go('#/doubt/new');
    try {
      const {doubt} = await post('/api/doubts', body);
      Object.assign(draft, {text: '', image: '', subjectId: ''});
      pending = null; listCache = null;
      current = doubt;
      history.replaceState(history.state, '', `#/doubt/${doubt.id}`);
      app.render();
    } catch (e) {
      pending = null;
      history.replaceState(history.state, '', '#/ask');
      app.render();
      const el = view.querySelector('#ask-error');
      if (el) el.textContent = e.message;
      else toast(e.message);
    }
  }

  /* ------------------------------------------------------ Conversation */
  let current = null;
  function bubble(m, d) {
    if (m.role === 'system') {
      const glyph = m.kind === 'resolved' ? 'ic_tick_circle' : m.kind === 'check-failed' ? 'ic_info_circle_outlined' : m.kind === 'closed' ? 'ic_lock' : 'ic_send_filled';
      return `<div class="msg-system ${esc(m.kind || '')}">${icon(glyph)}<span>${esc(m.kind === 'sent' && state.session?.account ? 'Saved in your doubts' : m.text)}</span></div>`;
    }
    const mine = m.role === 'student';
    const who = mine ? (d.anonymous ? 'You (anonymous)' : 'You') : m.role === 'teacher' ? `${m.name || config().teacher} · Teacher` : 'Allie';
    const votes = app.load('allie-votes', {});
    const voted = m.id ? votes[m.id] || '' : '';
    const img = m.image ? `<a class="msg-image" href="${esc(m.image)}" target="_blank" rel="noopener" aria-label="View full image"><img src="${esc(m.image)}" alt="Attached doubt image"/></a>` : '';
    if (mine) return `<article class="msg mine">${img}${m.text ? `<p>${esc(m.text).replace(/\n/g, '<br>')}</p>` : ''}</article>`;
    return `<article class="msg ${m.role}"><header>${m.role === 'teacher' ? `<i class="t-av">${icon('ic_teacher_profile_placeholder')}</i><span>${esc(who)}</span>` : '<img src="/assets/art/allie-avatar.png" alt="Allie">'}${m.source === 'library' ? '<span>From your library</span>' : ''}<button data-action="allie-tts" aria-label="Read aloud">${icon('ic_volume_high')}</button></header>
      ${img}<div class="msg-text">${rich(m.text)}</div>${m.role === 'allie' && m.id ? `<footer>${['up', 'down'].map(v => `<button class="${voted === v ? 'on' : ''}" aria-pressed="${voted === v}" data-action="allie-vote" data-mid="${esc(m.id)}" data-vote="${v}" aria-label="${v === 'up' ? 'Helpful' : 'Not helpful'}">${icon(`ic_thumbs${v}${voted === v ? '_selected' : ''}`)}</button>`).join('')}</footer>` : ''}</article>`;
  }
  function thinking() {
    return `<div class="msg think" role="status" aria-label="Allie is working on your doubt"><div class="thinking-anim" data-lottie="in_class_allie_thinking"></div>
      <div class="think-still"><img src="/assets/art/allie-avatar.png" alt=""><span>Receiving your doubt...</span></div></div>`;
  }
  /** The input stays in place, dimmed, until the answer arrives. */
  const waitingFoot = () => `<div class="wait-foot" inert aria-hidden="true">${composer('wait', 'Type here', config().allowImages !== false)}</div>`;
  const chatPage = (inner, menu = '', bottom = '') => `<div class="chat"><header class="chat-bar"><button class="icon-button" data-back="#/doubts" aria-label="Back">${icon('ui-back')}</button><h1>Allie</h1>${menu}</header><div class="chat-body">${inner}</div>${bottom ? `<div class="chat-foot">${bottom}</div>` : ''}</div>`;
  const longDate = iso => new Date(iso || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  function conversationScreen(id) {
    const gone = `${app.empty('This doubt is not available.')}<button class="secondary" data-go="#/doubts">Ask Allie</button>`;
    if (id === 'new') return pending ? chatPage(`<p class="day">${longDate()}</p>${bubble({role: 'student', text: pending.text, image: pending.image}, {})}${thinking()}`, '', waitingFoot()) : chatPage(gone);
    const d = current && current.id === id ? current : null;
    if (!d) return chatPage('<div class="msg think"><div class="think-still"><img src="/assets/art/allie-avatar.png" alt=""><span>Opening your doubt...</span></div></div>', '', waitingFoot());
    const cfg = config(), last = d.messages.filter(m => m.role !== 'system').slice(-1)[0];
    const open = d.status === 'answered' || d.status === 'sent', left = Math.max(0, cfg.followUps - (d.followUps || 0));
    const chips = [];
    if (d.status === 'answered' && last?.role === 'allie') chips.push(`<button class="good" data-action="doubt-resolve" data-id="${esc(d.id)}">Got it</button>`, `<button data-action="doubt-escalate" data-id="${esc(d.id)}">Ask teacher</button>`);
    if (d.status === 'answered' && left) (Array.isArray(cfg.quickReplies) ? cfg.quickReplies : QUICK).forEach(q => chips.push(`<button data-action="doubt-quick" data-text="${esc(q)}">${esc(q)}</button>`));
    const note = { sent: state.session?.account ? ['Saved in your doubts', 'Nobody is notified. Show it to your teacher, or answer it in Admin → Allie AI.'] : ['Sent to your teacher', 'Teacher will reply in a few minutes. Stay tuned and keep learning!'], replied: ['Teacher replied', 'Your teacher has answered this doubt. Start a new doubt to ask more.'], resolved: ['Doubt Resolved', 'Have another question?'], closed: ['This doubt is closed', 'Have another question?'] }[d.status];
    const foot = open && left ? `${composer('reply', 'Ask followups here', cfg.allowImages !== false)}<p class="fine">${left <= 2 ? `${left} follow-up${left === 1 ? '' : 's'} left · ` : ''}${esc(config().footnote || 'Allie is AI and can make mistakes')}</p>`
      : `${open ? '<p class="fine">You’ve reached the follow-up limit for this doubt.</p>' : ''}<button class="secondary" data-go="#/doubts">New doubt</button>`;
    return chatPage(`<p class="day">${longDate(d.createdAt)}</p><div id="convo">${d.messages.filter(m => m.kind !== 'sent' && m.kind !== 'resolved' && m.kind !== 'closed').map(m => bubble(m, d)).join('')}<div id="convo-pending"></div></div>
      ${note ? `<div class="chat-note"><b>${note[0]}</b><p>${note[1]}</p></div>` : ''}${chips.length ? `<div class="chat-chips">${chips.join('')}</div>` : ''}`,
      `<button class="icon-button" data-action="doubt-menu" data-id="${esc(d.id)}" data-resolvable="${['answered', 'sent', 'replied'].includes(d.status) ? 1 : 0}" aria-label="More options">${icon('ic_three_dots_filed')}</button>`, foot);
  }
  async function loadDoubt(id) {
    try {
      const {doubt} = await api(`/api/doubts/${encodeURIComponent(id)}`);
      const changed = !current || current.id !== doubt.id || current.updatedAt !== doubt.updatedAt;
      current = doubt;
      // Re-drawing mid-slide would cut the push animation, so let it land first.
      const sliding = view.querySelector(':scope > .page')?.getAnimations?.() || [];
      await Promise.all(sliding.map(animation => animation.finished.catch(() => {})));
      if (changed && state.page === 'doubt' && routeId() === id) app.render();
    } catch (e) {
      if (state.page === 'doubt') view.querySelector('.chat-body').innerHTML = `${app.empty(e.message)}<button class="secondary" data-go="#/doubts">Ask Allie</button>`;
    }
  }
  /** Animates just the answer that arrived and brings its first line into view. */
  function revealAnswer() {
    const last = [...view.querySelectorAll('.msg.allie, .msg.teacher')].pop();
    if (!last) return;
    last.classList.add('fresh');
    view.querySelector('.chat-foot')?.classList.add('fresh-foot');
    last.scrollIntoView({block: 'start', behavior: app.calm() ? 'auto' : 'smooth'});
  }
  async function sendReply(text) {
    const d = current;
    if (!d) return;
    if (!text.trim() && !draft.image) return toast('Type your message first.');
    if (view.querySelector('#convo-pending')?.children.length) return;
    const image = draft.image, typed = draft.text;
    const box = view.querySelector('#convo-pending'), form = view.querySelector('#reply-form'), field = form?.querySelector('textarea');
    // The message moves into the chat at once; the emptied input waits, dimmed.
    const wait = on => { view.querySelector('.chat')?.classList.toggle('busy', on); if (form) { form.inert = on; form.classList.toggle('busy', on); } };
    wait(true);
    if (field) { field.value = ''; field.style.height = 'auto'; }
    draft.text = '';
    if (box) box.innerHTML = bubble({role: 'student', text, image}, d) + (d.status === 'sent' ? '' : thinking());
    playLotties();
    view.querySelector('#convo-pending')?.scrollIntoView({block: 'end', behavior: 'smooth'});
    try {
      const {doubt} = await post(`/api/doubts/${encodeURIComponent(d.id)}/messages`, {text, image});
      Object.assign(draft, {text: '', image: ''}); listCache = null;
      if (state.page !== 'doubt' || routeId() !== d.id) return toast('Allie answered your doubt');
      current = doubt; app.render();
      revealAnswer();
    } catch (e) {
      if (state.page !== 'doubt' || routeId() !== d.id) return toast(e.message);
      if (box) box.innerHTML = `<div class="msg-system check-failed">${icon('ic_info_circle_outlined')}<span>${esc(e.message)}</span></div>`;
      wait(false);
      draft.text = typed;
      if (field) { field.value = typed; field.dispatchEvent(new Event('input')); }
      box?.scrollIntoView({block: 'end', behavior: 'smooth'});
    }
  }
  async function act(id, verb) {
    try {
      const {doubt} = await post(`/api/doubts/${encodeURIComponent(id)}/${verb}`, {});
      current = doubt; listCache = null; closeSheet(); app.render();
      if (verb === 'resolve') toast('Doubt Resolved');
    } catch (e) {
      toast(verb === 'resolve' ? 'Couldn’t mark this doubt as resolved. Please try again.' : e.message);
    }
  }

  /* ------------------------------------------------ Pop Quiz result */
  // Two short tones made on the device, so no sound file has to load.
  let audio = null;
  function sound(name) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      (name === 'success' ? [660, 880] : [330, 247]).forEach((pitch, i) => {
        const tone = audio.createOscillator(), level = audio.createGain(), at = audio.currentTime + i * 0.11;
        tone.frequency.value = pitch;
        level.gain.setValueAtTime(0.0001, at);
        level.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
        level.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);
        tone.connect(level).connect(audio.destination);
        tone.start(at); tone.stop(at + 0.26);
      });
    } catch { /* audio unavailable */ }
  }
  /** Bottom sheet shown after a practice answer, as in ALLEN's pop quiz. */
  app.popQuiz = function ({correct, reason, score, answered, last}) {
    sound(correct ? 'success' : 'error');
    const title = correct ? 'Amazing work!' : 'That\u2019s incorrect';
    const sub = correct ? `${score}/${answered} correct in this round` : reason ? 'View solution to learn why' : 'You\u2019ll master it as you continue';
    openSheet(title, `<div class="pop-result ${correct ? 'ok' : 'bad'}"><span class="pop-icon" aria-hidden="true">${icon(correct ? 'ic_tick_circle' : 'ui-close')}</span><p>${esc(sub)}</p></div>
      ${!correct && reason ? `<details class="panel pop-solution"><summary>View Solution</summary><p>${esc(reason)}</p></details>` : ''}
      <button class="primary" data-action="pop-next">${last ? 'Continue Learning' : 'Next Question'}</button>`);
    sheetEl().classList.add('pop-sheet', correct ? 'ok' : 'bad');
  };
  const sheetEl = () => document.getElementById('sheet');
  sheetEl().addEventListener('close', () => sheetEl().classList.remove('pop-sheet', 'ok', 'bad'));

  /* --------------------------------------------- connection status */
  function banner(online) {
    let el = document.getElementById('net-banner');
    if (!el) { el = document.createElement('div'); el.id = 'net-banner'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    clearTimeout(banner.t);
    el.className = online ? 'show online' : 'show offline';
    el.innerHTML = online ? `${icon('ic_tick_circle')}<span><b>Connected Again</b><small>Welcome Back</small></span>`
      : `<span class="net-spin" aria-hidden="true"></span><span><b>Connection lost!</b><small>Trying to connect back to the internet</small></span>`;
    if (online) banner.t = setTimeout(() => { el.className = ''; }, 2600);
  }
  window.addEventListener('offline', () => banner(false));
  window.addEventListener('online', () => banner(true));

  /* ------------------------------------------- rating + delete account */
  function ratingSheet() {
    const name = state.content.settings.appName || 'ALLEN';
    openSheet('Rate your experience', `<form id="rate-form" class="rate-form"><p class="copy">How would you rate your overall ${esc(name)} app experience?</p>
      <div class="stars" role="radiogroup" aria-label="Rating">${['One', 'Two', 'Three', 'Four', 'Five'].map((w, i) => `<button type="button" class="star" role="radio" aria-checked="false" aria-label="Rating ${w} Star" data-action="rate-star" data-value="${i + 1}">${icon('ic_star')}</button>`).join('')}</div>
      <label>Tell us more (optional)<textarea name="comment" rows="3" maxlength="600"></textarea></label>
      <input type="hidden" name="rating" value="0"><p role="alert" class="error"></p><button class="primary" type="submit">Submit</button></form>`);
    const form = document.getElementById('rate-form');
    form.onsubmit = async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      if (!Number(data.rating)) { form.querySelector('.error').textContent = 'Tap a star to rate.'; return; }
      try { await post('/api/feedback', {rating: Number(data.rating), comment: data.comment}); closeSheet(); toast('Thanks for your feedback!'); }
      catch (err) { form.querySelector('.error').textContent = err.message; }
    };
  }
  function deleteSheet() {
    openSheet('Delete Account', `<p class="copy">Are you sure you want to delete your profile on this device? Saved notes, practice history, leaves and doubt access for <b>${esc(profile().name)}</b> will be removed.</p>
      <p class="copy muted">Your course library stays available to other students. Contact support if you also want your doubts removed.</p>
      <button class="danger" data-action="confirm-delete-account">Delete Account</button><button class="secondary" data-action="close">Cancel</button>`);
  }
  async function deleteAccount() {
    const who = state.session?.student?.name || 'guest';
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('allenc.') && k.endsWith('.' + who)) keys.push(k); }
      keys.forEach(k => localStorage.removeItem(k));
      if (!app.native) localStorage.removeItem('allenc.device');
    } catch { /* storage blocked */ }
    try { await api('/api/session', {method: 'DELETE'}); } catch { /* already signed out */ }
    app.put('allenc.signedOut', 'yes'); app.put('allenc.lastProfile', '');
    closeSheet(); listCache = null; current = null;
    history.replaceState(null, '', '#/home'); state.content = null;
    toast('Your profile was deleted from this device');
    await app.boot();
  }

  /* ------------------------------------------------ player sheets */
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  function speedSheet() {
    const v = document.getElementById('player-video'); if (!v) return;
    openSheet('Playback Speed', `<div class="option-list">${SPEEDS.map(s => `<button class="option ${v.playbackRate === s ? 'on' : ''}" data-action="set-speed" data-value="${s}" aria-pressed="${v.playbackRate === s}"><span>${s === 1 ? 'Normal' : s + 'x'}</span>${v.playbackRate === s ? icon('ic_check') : ''}</button>`).join('')}</div>`);
  }
  function qualitySheet() {
    const hls = state.hls, levels = hls?.levels || [];
    const mode = hls ? (hls.autoLevelEnabled ? 'auto' : hls.currentLevel === 0 ? 'saver' : 'high') : 'auto';
    const rows = [['auto', 'Auto', 'Adjusts to your network'], ['saver', 'Data saver', levels.length ? `${levels[0].height || 'Lowest'}p` : 'Lowest available'], ['high', 'High quality', levels.length ? `${levels[levels.length - 1].height || 'Highest'}p` : 'Highest available']];
    openSheet('Video Quality', `<p class="copy">Quality for current video</p><div class="option-list">${rows.map(([id, label, sub]) => `<button class="option ${mode === id ? 'on' : ''}" data-action="set-quality" data-value="${id}" ${!levels.length && id !== 'auto' ? 'disabled' : ''}><span>${label}<small>${esc(sub)}</small></span>${mode === id ? icon('ic_check') : ''}</button>`).join('')}</div>
      ${levels.length ? '' : '<p class="copy muted">This recording has a single quality.</p>'}`);
  }
  function playerTools() {
    const v = document.getElementById('player-video');
    if (!v || v.dataset.tools) return;
    v.dataset.tools = '1';
    const bar = document.createElement('div');
    bar.className = 'player-tools';
    bar.innerHTML = `<button class="chip" data-action="speed-sheet" id="speed-chip">${icon('ic_thunder_filled')}<span>Speed · ${v.playbackRate === 1 ? 'Normal' : v.playbackRate + 'x'}</span></button><button class="chip" data-action="quality-sheet">${icon('ic_slider_horizontal')}<span>Quality</span></button>`;
    v.insertAdjacentElement('afterend', bar);
    let hold = null, before = 1;
    const boostOn = () => { before = v.playbackRate; v.playbackRate = 2; v.classList.add('boost'); toast('Playing at 2x speed'); };
    v.addEventListener('pointerdown', () => { if (!v.paused) hold = setTimeout(boostOn, 550); });
    const off = () => { clearTimeout(hold); if (v.classList.contains('boost')) { v.playbackRate = before; v.classList.remove('boost'); } };
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => v.addEventListener(ev, off));
    v.addEventListener('ratechange', () => { const c = document.getElementById('speed-chip'); if (c && !v.classList.contains('boost')) c.querySelector('span').textContent = `Speed · ${v.playbackRate === 1 ? 'Normal' : v.playbackRate + 'x'}`; });
  }

  function closeMenu() {
    view.querySelectorAll('.chat-menu, .chat-veil').forEach(el => el.remove());
    view.querySelector('[data-action="doubt-menu"]')?.setAttribute('aria-expanded', 'false');
  }
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
  const sheetBox = document.getElementById('sheet');
  sheetBox.addEventListener('close', () => sheetBox.classList.remove('mode-sheet'));

  /* -------------------------------------------------- tool wiring */
  app.tools = {
    ...base,
    screen(id, key, params) {
      if (id === 'doubts') return allieLandingScreen();
      if (id === 'my-doubts') return doubtsScreen();
      if (id === 'ask') return askScreen();
      if (id === 'doubt') return conversationScreen(key);
      return base.screen(id, key, params);
    },
    bind() {
      base.bind();
      const route = state.page;
      // My Doubts re-checks on every visit, so a teacher's reply shows up.
      if (route === 'my-doubts' || (route === 'doubts' && listCache === null)) refreshList();
      if (route === 'doubts') foldHistory();
      if (route === 'doubts') app.playMascot(view.querySelector('.allie-live'));
      if (route === 'doubts') bindComposer('allie-quick', async raw => {
        if (!raw && !draft.image) return toast('Type, scan or speak your doubt');
        if (pending) return;
        const image = draft.image;
        pending = { text: raw, image };
        Object.assign(draft, { text: '', image: '' });
        app.go('#/doubt/new');
        try {
          const { doubt } = await post('/api/doubts', { text: raw, image, mode: answerMode, subjectId: '', language: config().defaultLanguage || 'English', course: profile().batch });
          pending = null; listCache = null; current = doubt;
          if (state.page !== 'doubt') return toast('Allie answered your doubt');
          history.replaceState(history.state, '', `#/doubt/${doubt.id}`); app.render(); revealAnswer();
        } catch (e) {
          pending = null; Object.assign(draft, { text: raw, image });
          if (state.page === 'doubt') { history.replaceState(history.state, '', '#/doubts'); app.render(); }
          toast(e.message);
        }
      });
      if (route === 'doubt') {
        const id = routeId();
        if (id !== 'new') loadDoubt(id);
        if (current && current.id === id && current.status === 'sent') poll = setInterval(() => loadDoubt(id), 15000);
        bindComposer('reply', sendReply);
        playLotties();
        if (current && current.id === id) view.querySelector('#convo')?.lastElementChild?.scrollIntoView({block: 'end'});
      }
      if (route === 'ask') {
        const form = view.querySelector('#ask-form');
        const ta = form?.querySelector('#ask-text');
        if (ta) ta.addEventListener('input', () => { draft.text = ta.value; view.querySelector('#ask-count').textContent = `${ta.value.length}/1500`; });
        form?.querySelector('#ask-language')?.addEventListener('change', e => { draft.language = e.target.value; draft.langChosen = true; });
        const file = form?.querySelector('#ask-image');
        if (file) file.addEventListener('change', async () => {
          const f = file.files[0]; if (!f) return;
          try { draft.image = await shrink(f); app.render(); } catch (e) { toast(e.message); }
        });
        if (form) form.onsubmit = e => { e.preventDefault(); submitDoubt(form); };
      }
      if (route === 'class') playerTools();
      playLotties();
    },
    dispose() { base.dispose(); stopPoll(); if (window.speechSynthesis) window.speechSynthesis.cancel(); },
    reset() { base.reset(); listCache = null; current = null; },
    async handle(action, btn) {
      switch (action) {
        case 'doubt-filter': filter.status = btn.dataset.status; app.render(); return;
        case 'doubt-subject-filter':
          openSheet('Filter by subject', `<div class="option-list"><button class="option ${!filter.subject ? 'on' : ''}" data-action="doubt-subject" data-id=""><span>All subjects</span></button>${subjects().map(s => `<button class="option ${filter.subject === s.id ? 'on' : ''}" data-action="doubt-subject" data-id="${esc(s.id)}"><span>${esc(s.name)}</span>${filter.subject === s.id ? icon('ic_check') : ''}</button>`).join('')}</div>`);
          return;
        case 'doubt-subject': filter.subject = btn.dataset.id; closeSheet(); app.render(); return;
        case 'ask-subject': draft.subjectId = btn.dataset.id; draft.text = view.querySelector('#ask-text')?.value || draft.text;
          view.querySelectorAll('[data-action="ask-subject"]').forEach(b => b.classList.toggle('on', b === btn)); return;
        case 'ask-anon': draft.anonymous = !draft.anonymous; btn.setAttribute('aria-checked', String(draft.anonymous)); return;
        case 'ask-remove-image': draft.image = ''; draft.text = view.querySelector('#ask-text')?.value || draft.text; app.render(); return;
        case 'doubt-quick': return sendReply(btn.dataset.text);
        case 'doubt-resolve': return act(btn.dataset.id, 'resolve');
        case 'doubt-escalate': return act(btn.dataset.id, 'escalate');
        case 'allie-dismiss-module':
          moduleBannerDismissed = true; app.store('module-tip', true); view.querySelector('#module-banner')?.remove(); return;
        case 'allie-mode-sheet':
          openSheet('Answer style', `<div class="mode-list">${MODES.map((m, i) => `<button class="mode-row ${answerMode === m[0] ? 'on' : ''}" style="--i:${i}" data-action="allie-set-mode" data-mode="${m[0]}" aria-pressed="${answerMode === m[0]}">${modeIcon(m)}<span><b>${m[1]}</b><small>${m[2]}</small></span><em>${icon('ic_check')}</em></button>`).join('')}</div>`);
          document.getElementById('sheet').classList.add('mode-sheet');
          return;
        case 'allie-set-mode': {
          answerMode = btn.dataset.mode; app.store('allie-mode', answerMode);
          btn.parentElement.querySelectorAll('.mode-row').forEach(row => { row.classList.toggle('on', row === btn); row.setAttribute('aria-pressed', String(row === btn)); });
          const pill = view.querySelector('.ask-card .mode');
          if (pill) { pill.innerHTML = modeLabel(); pill.classList.add('swapped'); }
          setTimeout(closeSheet, app.calm() ? 0 : 220);
          return;
        }
        case 'allie-voice': {
          const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
          if (!SR) { toast('Voice input is not supported on this device'); return; }
          if (!app.permission('microphone')) { toast('Turn on Microphone in Settings first'); return; }
          const rec = new SR(); rec.lang = 'en-IN';
          rec.onresult = ev => {
            const spoken = ev.results[0]?.[0]?.transcript || '';
            const box = btn.closest('form')?.querySelector('textarea');
            if (spoken && box) { box.value = (box.value ? box.value + ' ' : '') + spoken; box.dispatchEvent(new Event('input')); }
          };
          rec.onend = () => btn.classList.remove('listening');
          btn.classList.add('listening');
          rec.onerror = () => toast('Could not capture voice');
          rec.start(); toast('Listening…'); return;
        }
        case 'allie-module-lookup': {
          openSheet('Search Module Solutions', `<form id="mod-lookup-form" class="rate-form"><p class="copy">Enter a module code, chapter name or topic keyword to find instant solutions in your library.</p>
            <input name="code" class="input" placeholder="e.g. PHY-11-01, Kinematics, Mole Concept…" maxlength="80" required/>
            <button class="primary" type="submit">Find Solution</button></form><div id="mod-lookup-out" style="margin-top:1rem;display:grid;gap:.8rem"></div>`);
          document.getElementById('mod-lookup-form').onsubmit = e => {
            e.preventDefault();
            const q = String(new FormData(e.target).get('code') || '').trim().toLowerCase();
            const mods = (state.ui?.modules || []).filter(m => m.code.toLowerCase() === q || [m.code, m.title].join(' ').toLowerCase().includes(q)).slice(0, 6);
            const qs = (state.ui?.questions || []).filter(x => [x.prompt, x.reason, x.exam].join(' ').toLowerCase().includes(q));
            const lecs = (state.content?.lectures || []).filter(l => [l.title, l.description, l.faculty].join(' ').toLowerCase().includes(q));
            const out = document.getElementById('mod-lookup-out');
            out.innerHTML = (mods.length || qs.length || lecs.length)
              ? `${mods.map(m => `<div class="panel"><small>${esc(m.code)}</small><b>${esc(m.title || 'Module solution')}</b>${m.answer ? `<div class="copy">${rich(m.answer)}</div>` : ''}${m.url ? app.link(m.url, 'Open solution', 'ic_pdf') : ''}</div>`).join('')}${qs.slice(0, 4).map(x => `<div class="panel"><b>${esc(x.prompt)}</b><p style="color:#22c55e;margin-top:.4rem">Solution: ${esc(x.options[0])}</p><p style="color:var(--muted)">${esc(x.reason)}</p></div>`).join('')}
                 ${lecs.slice(0, 4).map(l => `<button class="option" data-go="#/class/${esc(l.id)}"><span>${esc(l.title)}<small>Open lecture</small></span></button>`).join('')}`
              : '<p class="copy muted">No exact module match found. Ask Allie directly on the main screen!</p>';
          };
          return;
        }
        case 'allie-tts': {
          const synth = window.speechSynthesis;
          if (!synth) return toast('Reading aloud isn’t available on this device');
          const was = btn.classList.contains('on'); synth.cancel();
          view.querySelectorAll('[data-action="allie-tts"].on').forEach(b => b.classList.remove('on'));
          if (was) return;
          const u = new SpeechSynthesisUtterance(btn.closest('.msg').querySelector('.msg-text').textContent);
          u.onend = u.onerror = () => btn.classList.remove('on');
          btn.classList.add('on'); synth.speak(u); return;
        }
        case 'allie-vote': {
          const votes = app.load('allie-votes', {});
          votes[btn.dataset.mid] = votes[btn.dataset.mid] === btn.dataset.vote ? '' : btn.dataset.vote;
          app.store('allie-votes', votes);
          btn.parentElement.querySelectorAll('[data-action="allie-vote"]').forEach(b => {
            const on = votes[b.dataset.mid] === b.dataset.vote;
            b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
            b.innerHTML = icon(`ic_thumbs${b.dataset.vote}${on ? '_selected' : ''}`);
          });
          if (votes[btn.dataset.mid]) toast(votes[btn.dataset.mid] === 'up' ? 'Marked helpful' : votes[btn.dataset.mid] === 'down' ? 'Thanks for the feedback' : 'Feedback cleared');
          return;
        }
        case 'doubt-menu': {
          const bar = btn.closest('.chat-bar');
          if (bar.querySelector('.chat-menu')) return closeMenu();
          // "Got it" already resolves answered doubts; the menu covers the other states.
          const canRes = btn.dataset.resolvable === '1' && !view.querySelector('.chat-chips .good');
          bar.insertAdjacentHTML('beforeend', `<div class="chat-veil" data-action="doubt-menu-close"></div><div class="chat-menu" role="menu">
            <button role="menuitem" data-go="#/my-doubts">${icon('ic_history')}My Doubts</button>
            <button role="menuitem" data-go="#/report-an-issue">${icon('ic_warning_filled')}Report an issue</button>
            ${canRes ? `<button role="menuitem" data-action="doubt-resolve-ask" data-id="${esc(btn.dataset.id)}">${icon('ic_tick_circle')}Resolve doubt</button>` : ''}</div>`);
          btn.setAttribute('aria-expanded', 'true');
          return;
        }
        case 'doubt-menu-close': return closeMenu();
        case 'doubt-resolve-ask':
          closeMenu();
          openSheet('Resolve doubt', `<p class="copy">Are you sure you want resolve your doubt?</p><button class="primary" data-action="doubt-resolve" data-id="${esc(btn.dataset.id)}">Resolve</button><button class="secondary" data-action="close">Cancel</button>`);
          return;
        case 'pop-next': closeSheet(); return base.handle('next-question', btn);
        case 'rate-app': return ratingSheet();
        case 'rate-star': {
          const value = Number(btn.dataset.value), form = btn.closest('form');
          form.querySelector('[name="rating"]').value = String(value);
          form.querySelectorAll('.star').forEach((s, i) => { s.classList.toggle('on', i < value); s.setAttribute('aria-checked', String(i + 1 === value)); });
          return;
        }
        case 'delete-account': return deleteSheet();
        case 'confirm-delete-account': return deleteAccount();
        case 'speed-sheet': return speedSheet();
        case 'set-speed': { const v = document.getElementById('player-video'); if (v) v.playbackRate = Number(btn.dataset.value); closeSheet(); return; }
        case 'quality-sheet': return qualitySheet();
        case 'set-quality': {
          const hls = state.hls; const mode = btn.dataset.value;
          if (hls) hls.currentLevel = mode === 'auto' ? -1 : mode === 'saver' ? 0 : hls.levels.length - 1;
          closeSheet(); toast(mode === 'auto' ? 'Quality: Auto' : mode === 'saver' ? 'Quality: Data saver' : 'Quality: High quality'); return;
        }
        default: return base.handle(action, btn);
      }
    },
  };
})(window.StudyApp);
