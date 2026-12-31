/* Accounts in the student app: Sign In / Create Account, first setup, sync status and
   pull to refresh. Does nothing when supabase-config.js is empty: app.js then shows its own
   access-code screen and the app stays on this device's library. */
'use strict';
(function (app) {
  const cloud = window.AllenCloud, core = window.AllenAccount;
  if (!cloud?.enabled) return;
  const { state, view, sheet, native, esc, icon, toast, openSheet, closeSheet, put, api, post } = app;
  document.documentElement.classList.add('has-accounts');
  const adminPage = native ? '/admin.html' : '/admin';
  let shown = false; // the screen fades in once, not on every tap
  const form = { tab: 'in', login: '', email: '', name: '', course: core.CLASSES[0].id, waiting: '' };

  /* -------------------------------------------------------------- sign in */
  const field = (label, name, value, attrs) => `<label>${label}<input class="input" name="${name}" value="${esc(value)}" ${attrs}></label>`;
  const secret = (attrs, hint = '') => `<label>Password<span class="acct-pass"><input class="input" type="password" name="password" ${attrs}><button type="button" data-acct="peek" aria-label="Show password">Show</button></span>${hint ? `<small>${hint}</small>` : ''}</label>`;
  const signIn = () => `${field('Email or access code', 'login', form.login, 'autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="120" placeholder="you@example.com" required')}
      <div class="acct-more" ${needsEmail() ? '' : 'hidden'}>${field('Email of this account', 'email', form.email, 'type="email" autocomplete="email" autocapitalize="none" maxlength="120"')}<small>Needed once on this device. After that the code works by itself.</small></div>
      ${secret('autocomplete="current-password" required')}
      <p role="alert" class="error"></p><button class="primary" type="submit">Sign In</button>
      <button type="button" class="acct-code" data-acct="code">Sign in with code <b>${core.DEFAULT_CODE}</b></button>`;
  const create = () => `${field('Full name', 'name', form.name, 'autocomplete="name" maxlength="60" required')}
      ${field('Email', 'email', form.email, 'type="email" autocomplete="email" autocapitalize="none" maxlength="120" required')}
      ${secret('autocomplete="new-password" minlength="8" required', 'At least 8 characters.')}
      <label>Class and exam<span class="acct-select"><select class="input" name="course">${core.CLASSES.map(c => `<option value="${esc(c.id)}" ${c.id === form.course ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>${icon('ic_chevron_down')}</span></label>
      <p role="alert" class="error"></p><button class="primary" type="submit">Create Account</button>
      <p class="acct-note">You get your own empty library. Nobody else can see it.</p>`;
  const confirm = () => `<div class="acct-sent">${icon('ic_message')}<h2>Check your email</h2><p>We sent a link to <b>${esc(form.waiting)}</b>. Open it, then come back and sign in.</p></div>
      <p role="alert" class="error"></p><button class="primary" type="submit">I’ve confirmed, sign in</button><button type="button" class="acct-code" data-acct="resend">Send the email again</button>`;
  const needsEmail = () => { const v = form.login.trim(); return Boolean(v) && !v.includes('@') && core.isDefaultCode(v) && !cloud.emailFor(v); };

  const flowInfo = (isCreate) => isCreate
    ? `<div class="acct-flow">
        <p class="acct-flow-title">How your account works</p>
        <ol>
          <li><b>Step 1 — Supabase account (required).</b> Saves your private library across devices and unlocks your own Admin Panel.</li>
          <li><b>Step 2 — ALLEN Sync (optional).</b> After signing in, open <b>Admin → ALLEN Sync</b> if you want to import classes, tests &amp; notices.</li>
        </ol>
      </div>`
    : `<div class="acct-flow acct-flow--compact">
        <p><b>New here?</b> Tap <b>Create Account</b> above. <b>Supabase</b> is required and keeps your account. <b>ALLEN Sync</b> is optional later in <b>Admin → ALLEN Sync</b>.</p>
      </div>`;
  function gate(message = '') {
    view.classList.remove('has-nav');
    state.page = 'gate';
    document.documentElement.dataset.page = 'gate';
    view.innerHTML = `<section class="gate acct ${shown ? 'still' : ''}"><form id="account-form" novalidate>
      <img alt="" width="66" height="66" src="/assets/img/allen-round.png"/><h1 class="login-wordmark"><img src="/assets/ui/allen-wordmark.svg" alt="ALLEN" width="90" height="24"></h1><p>${esc(state.session?.tagline || 'Learn. Practice. Succeed.')}</p>
      ${form.waiting ? '' : `<div class="acct-tabs" role="tablist" style="--i:${form.tab === 'in' ? 0 : 1}"><button type="button" role="tab" data-acct="in" aria-selected="${form.tab === 'in'}">Sign In</button><button type="button" role="tab" data-acct="up" aria-selected="${form.tab === 'up'}">Create Account</button></div>`}
      ${form.waiting ? confirm() : form.tab === 'in' ? signIn() : create()}${form.waiting ? '' : flowInfo(form.tab === 'up')}</form></section>`;
    shown = true;
    const box = view.querySelector('form'), error = box.querySelector('.error');
    error.textContent = message;
    const keep = () => { for (const [k, v] of new FormData(box)) if (k in form) form[k] = String(v); };
    box.addEventListener('input', () => { keep(); const more = box.querySelector('.acct-more'); if (more) more.hidden = !needsEmail(); });
    box.addEventListener('click', event => {
      const act = event.target.closest('[data-acct]')?.dataset.acct;
      if (!act) return;
      if (act === 'in' || act === 'up') { keep(); if (act === form.tab) return; form.tab = act; gate(); }
      if (act === 'peek') { const input = box.querySelector('[name=password]'), hidden = input.type === 'password'; input.type = hidden ? 'text' : 'password'; event.target.textContent = hidden ? 'Hide' : 'Show'; event.target.setAttribute('aria-label', hidden ? 'Hide password' : 'Show password'); }
      if (act === 'code') { form.login = core.DEFAULT_CODE; gate(); (needsEmail() ? view.querySelector('[name=email]') : view.querySelector('[name=password]')).focus(); }
      if (act === 'resend') cloud.resend(form.waiting).then(() => { error.textContent = ''; toast('Email sent'); }, e => { error.textContent = e.message; });
    });
    box.onsubmit = async event => {
      event.preventDefault();
      keep();
      if (form.waiting) { form.login = form.waiting; form.waiting = ''; form.tab = 'in'; return gate(); }
      const password = box.querySelector('[name=password]').value, button = box.querySelector('[type=submit]'), label = button.textContent;
      error.textContent = '';
      const bad = [...box.querySelectorAll('input')].find(i => !i.closest('[hidden]') && !i.checkValidity());
      if (bad) { error.textContent = bad.name === 'password' && bad.value ? 'Use at least 8 characters for the password.' : bad.validity.typeMismatch ? 'Enter a valid email address.' : 'Fill in every box.'; bad.focus(); return; }
      button.disabled = true; button.textContent = form.tab === 'in' ? 'Signing in…' : 'Creating your account…';
      try {
        let done;
        if (form.tab === 'in') done = await cloud.signIn({ login: form.login, email: form.email, password });
        else {
          const { grade, exam } = core.CLASSES.find(c => c.id === form.course);
          done = await cloud.signUp({ name: form.name.trim(), email: form.email.trim(), password, grade, exam });
          if (done.confirm) { form.waiting = form.email.trim(); return gate(); }
        }
        put('allenc.signedOut', '');
        window.AllenSync?.hydrateFromCloud?.();
        await app.boot();
        if (done.unclaimed) return unclaimed();
        offerSetup();
      } catch (problem) {
        button.disabled = false; button.textContent = label;
        const more = box.querySelector('.acct-more');
        if (problem.code === 'needs_email' && more) { more.hidden = false; box.querySelector('[name=email]').focus(); }
        error.textContent = problem.message;
      }
    };
  }
  app.gate = gate;

  /* The person signed in with ALNC-2026, but Supabase has not been told that it is theirs. */
  function unclaimed() {
    openSheet('ALNC-2026 is not linked yet', `<p class="copy">You are signed in, but this account does not own the ALNC-2026 library yet. In Supabase → SQL Editor, run this once, then pull down to refresh:</p>
      <pre class="acct-sql">select public.claim_default_account('${esc(cloud.user?.email || '')}');</pre><button class="secondary" data-action="close">OK</button>`);
  }

  /* ---------------------------------------------------------- first setup */
  const choice = (action, glyph, title, text) => `<button class="setup-choice" data-action="${action}">${icon(glyph)}<span><b>${title}</b><small>${text}</small></span>${icon('ic_chevron_left', 'next')}</button>`;
  const choices = () => `${choice('setup-fill', 'ic_linear_note', 'Quick fill', 'Batch, mentor, timetable and tests in one form')}${choice('setup-import', 'ic_document', 'Import JSON', 'Fill everything from one file')}`;
  const isNew = () => state.ui?.onboarding === 'new' && state.session?.admin !== false;
  function offerSetup() {
    if (!isNew()) return;
    put(`allenc.setup-seen.${cloud.user.id}`, '1');
    openSheet(`Welcome, ${(state.ui.name || 'student').split(' ')[0]}`, `<p class="copy">Your library is empty. Set it up in a minute, or do it later from Admin → Setup / Import.</p><div class="setup-choices">${choices()}</div><button class="secondary" data-action="close">Not now</button>`);
  }
  app.setupCard = () => (isNew() ? `<section class="setup-card"><header><h2>Set up your library</h2><button class="icon-button" data-action="setup-hide" aria-label="Hide setup">${icon('ui-close')}</button></header><div class="setup-choices">${choices()}</div></section>` : '');

  /* ------------------------------------------------------------- account info
     Student screens never show sync status, sync dots, lock icons or ALLEN state.
     All sync controls live exclusively inside the Admin Panel. */
  app.accountRows = () => {
    const me = state.session?.account || {};
    return `<h2>Account</h2><div class="set-row plain"><span>Signed in as<small>${esc(me.email || '')}</small></span></div>${me.code ? `<div class="set-row plain"><span>Account code<small>${esc(me.code)}</small></span></div>` : ''}`;
  };

  /* Everyone runs their own library, so there is no course owner to pass a request on to. These
     sheets must never suggest that someone was told: they say who to call instead. */
  function support(title, text) {
    const w = state.ui.wellbeing, number = String(w.mentorPhone || '').replace(/[^+\d]/g, '');
    openSheet(title, `<p class="copy">${text}</p>${number ? `<a class="primary" href="tel:${esc(number)}">Call ${esc(w.mentorName || 'your mentor')}</a>` : '<button class="primary" data-action="setup-fill">Add your mentor’s number</button>'}
      <p class="copy support-line">Tele-MANAS has trained counsellors on 14416, free and open 24 hours in India.</p><a class="secondary" href="tel:14416">Call 14416</a>`);
  }

  /* ------------------------------------------------------------- actions */
  const next = app.tools.handle;
  app.tools.handle = async function (action, button) {
    switch (action) {
      case 'setup-fill': return location.assign(`${adminPage}?setup=fill`);
      case 'setup-import': return location.assign(`${adminPage}?setup=import`);
      case 'setup-hide': await post('/api/admin/settings', { workspace: { onboarding: '' } }); return app.refresh({ force: true });
      case 'wb-help': return support('Professional help', 'This app can’t arrange a call for you. Talk to someone directly: your mentor, a parent or a teacher you trust.');
      case 'wb-friend': return support('Help a friend', 'Tell an adult who can step in: a parent, a teacher or your mentor. If your friend may be in danger, do it now.');
      case 'logout-all-yes': closeSheet(); await cloud.signOut({ everywhere: true }); return leave();
      case 'delete-account': return openSheet('Delete Account', `<form id="delete-form"><p class="copy">This deletes your account and everything in it: library, tests, progress, doubts and files. Your other devices are signed out. It cannot be undone.</p><label>Type DELETE to confirm<input class="input" name="sure" autocomplete="off" autocapitalize="characters" required></label><p role="alert" class="error"></p><button class="danger" type="submit">Delete Account</button><button type="button" class="secondary" data-action="close">Cancel</button></form>`);
      default: return next(action, button);
    }
  };
  document.addEventListener('submit', async event => {
    if (event.target.id !== 'delete-form') return;
    event.preventDefault();
    const error = event.target.querySelector('.error'), button = event.target.querySelector('.danger');
    if (new FormData(event.target).get('sure').trim().toUpperCase() !== 'DELETE') { error.textContent = 'Type DELETE to confirm.'; return; }
    button.disabled = true;
    try { await cloud.deleteAccount(); closeSheet(); await leave(); toast('Your account was deleted'); }
    catch (problem) { error.textContent = problem.message; button.disabled = false; }
  });
  function leave() {
    put('allenc.signedOut', 'yes'); put('allenc.lastProfile', '');
    form.tab = 'in'; form.login = ''; form.waiting = ''; shown = false;
    app.tools.reset(); app.resetDoubts();
    history.replaceState(null, '', '#/home');
    Object.assign(state, { content: null, progress: {}, course: 0, tab: 0 });
    return app.boot();
  }
  app.leaveAccount = async () => { await cloud.signOut(); await leave(); };

  cloud.on((type, detail) => {
    if (type === 'change') { window.AllenSync?.hydrateFromCloud?.(); app.refresh(detail).catch(() => {}); }
    if (type === 'signedout') leave().then(() => { const error = view.querySelector('.error'); if (error) error.textContent = detail.message; });
  });

  /* ------------------------------------------------------ pull to refresh */
  // A solid blue disc with a white arrow drops over WHAT'S NEW while the page stays put: the
  // drag is taken from the browser (no stretch, no reload) and only the disc moves.
  const pull = document.createElement('div');
  pull.className = 'pull'; pull.setAttribute('aria-hidden', 'true');
  pull.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M19 12a7 7 0 1 1-7-7"/><path class="tip" d="M12 1.9l4 3.1-4 3.1z" fill="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';
  document.body.append(pull);
  const RELEASE = 60; // letting go past this refreshes
  let from = null, distance = 0;
  const place = y => {
    const look = pull.style;
    look.setProperty('--y', `${y}px`); look.setProperty('--turn', `${y * 4}deg`);
    look.setProperty('--s', Math.min(1, 0.6 + y / 100).toFixed(3)); look.setProperty('--o', Math.min(1, y / 36).toFixed(3));
    pull.classList.toggle('on', y > 4);
  };
  window.addEventListener('touchstart', event => {
    distance = 0;
    from = state.content && !(window.scrollY > 0) && event.touches.length === 1 && !pull.classList.contains('busy') && !sheet.open && !document.querySelector('.story') && !event.target.closest('input,textarea,select,.hscroll,.sched-scroll,.week-strip,#wn-drawer,video') ? event.touches[0] : null;
    if (from) from = { x: from.clientX, y: from.clientY };
  }, { passive: true });
  // Not passive: only a listener that is allowed to cancel the move can stop the page stretching.
  // It cancels nothing but a downward pull that started at the very top.
  window.addEventListener('touchmove', event => {
    if (!from) return;
    const dx = Math.abs(event.touches[0].clientX - from.x), dy = event.touches[0].clientY - from.y;
    if (window.scrollY > 0 || (dx > dy && distance < 8)) { from = null; return place(0); }
    if (dy > 0 && event.cancelable) event.preventDefault();
    const next = Math.max(0, Math.min(90, dy * 0.45));
    if (next >= RELEASE && distance < RELEASE) app.haptic?.('threshold'); // once, as it passes the release point
    distance = next; place(distance);
  }, { passive: false });
  window.addEventListener('touchend', async () => {
    if (!from) return;
    from = null;
    if (distance < RELEASE) return place(0);
    app.haptic?.('confirm');
    pull.classList.add('busy'); place(RELEASE);
    try {
      await Promise.all([
        cloud.sync({ quiet: true }).catch(() => {}),
        window.AllenSync?.auto?.('pull')?.catch?.(() => {}),
      ]);
      await app.refresh({ force: true });
    } finally { pull.classList.remove('busy'); place(0); }
  });
  window.addEventListener('touchcancel', () => { if (from) { from = null; place(0); } });
})(window.StudyApp);
