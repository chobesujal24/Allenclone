'use strict';
/* Admin → Allie AI: provider configuration, connection test, the teacher
 * doubt inbox and student ratings. Uses the panel's own api/toast/esc. */
(function () {
  const PRESETS = [
    ['', 'Choose a preset…', '', '', null],
    ['groq-qwen', 'Groq · Qwen 3.8 27B (vision + reasoning, fast)', 'https://api.groq.com/openai/v1', 'qwen/qwen3.8-27b', { maxTokens: 3500, temperature: 0.7, reasoningEffort: 'auto', enableTools: true }],
    ['groq-oss', 'Groq · GPT-OSS 120B (reasoning)', 'https://api.groq.com/openai/v1', 'openai/gpt-oss-120b', { maxTokens: 3500, temperature: 0.7, reasoningEffort: 'auto', enableTools: true }],
    ['groq', 'Groq · GPT-OSS 20B (fastest, no vision)', 'https://api.groq.com/openai/v1', 'openai/gpt-oss-20b', { maxTokens: 3500, temperature: 0.7, reasoningEffort: 'auto', enableTools: true }],
    ['openai', 'OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini', null],
    ['openrouter', 'OpenRouter · Gemma 4 31B (free, vision)', 'https://openrouter.ai/api/v1', 'google/gemma-4-31b-it:free', null],
    ['gemini', 'Google Gemini 3.6 Flash (vision)', 'https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-3.6-flash', null],
    ['ollama', 'Ollama on this computer', 'http://localhost:11434/v1', 'llama3.1', null],
  ];
  const EFFORTS = [
    ['auto', 'Auto (Short → low, Detailed/Guided → medium)'],
    ['none', 'Off (none — fastest dialogue)'],
    ['low', 'Low reasoning'],
    ['medium', 'Medium reasoning (recommended)'],
    ['high', 'High reasoning (hardest PCM problems)'],
  ];
  const SIGHT = [['auto', 'Auto'], ['yes', 'Can read photos'], ['no', 'Text only']];
  const MAX_FALLBACKS = 5;
  const STATUS = { thinking: 'Submitted', answered: 'Answered by Allie', sent: 'Waiting for teacher', replied: 'Teacher replied', resolved: 'Resolved', closed: 'Closed' };
  const local = { config: null, providers: {}, doubts: [], feedback: [], requests: [], filter: 'sent', open: '', modules: [], modDirty: false, routes: [], health: [] };

  function when(iso) {
    const d = new Date(iso);
    return Number.isFinite(d.getTime()) ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  }

  window.AdminAllie = async function (content, kit) {
    const { api, toast, esc } = kit, F = window.AdminForm;
    if (!local.modDirty) local.modules = F.clone(window.AllenCatalog.read(kit.data.settings.workspace).modules);
    content.innerHTML = '<div class="card"><div class="card-body"><span class="spinner"></span> Loading Allie AI…</div></div>';
    try {
      const [cfg, inbox] = await Promise.all([api('/api/admin/allie'), api('/api/admin/doubts')]);
      useConfig(cfg); local.providers = cfg.providers || {};
      local.doubts = inbox.doubts || []; local.feedback = inbox.feedback || []; local.requests = inbox.requests || [];
    } catch (e) {
      content.innerHTML = `<div class="card"><div class="card-body">${esc(e.message)}</div></div>`;
      return;
    }
    render();

    function useConfig(answer) {
      local.config = answer.config; local.health = answer.routes || [];
      local.routes = (answer.config.fallbacks || []).map(r => ({ ...r, addKeys: '', removeKeys: [] }));
    }
    function options(list, value) { return list.map(([v, l]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join(''); }
    /** Saved keys as removable chips, plus a box for new ones. */
    function keysField(r, id) {
      const hints = r.keyHints || [], gone = r.removeKeys || [];
      return `<div class="field allie-keys"><label for="${id}">API keys</label>
        ${hints.length ? `<div class="key-chips">${hints.map((h, i) => { const ref = `${i}:${h}`, off = gone.includes(ref); return `<button class="key-chip ${off ? 'gone' : ''}" type="button" data-key="${esc(ref)}" aria-pressed="${off}" title="${off ? 'Keep this key' : 'Remove this key when you save'}"><span>${esc(h)}</span><i aria-hidden="true">${off ? 'Undo' : 'Remove'}</i></button>`; }).join('')}</div>` : ''}
        <textarea class="textarea mono key-input" id="${id}" data-f="addKeys" rows="2" maxlength="4200" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${hints.length ? 'Add another key' : 'Paste a key'}">${esc(r.addKeys || '')}</textarea>
        <span class="hint">One key per line. Several keys take turns, and a limited key rests while the others answer. Keys stay in this installation’s database: students, backups and cloud sync never get them.</span></div>`;
    }
    function pill(id) {
      const h = local.health.find(x => x.id === id);
      if (!h) return '<span class="route-pill">Not saved</span>';
      if (!h.enabled) return '<span class="route-pill">Off</span>';
      if (!h.keys.length) return '<span class="route-pill bad">No key</span>';
      const resting = h.keys.filter(k => k.state !== 'ready');
      if (!resting.length) return `<span class="route-pill ok">Ready</span>`;
      return `<span class="route-pill ${resting.length === h.keys.length ? 'bad' : 'wait'}">${resting.length === h.keys.length ? `${esc(resting[0].why)} · ${span(Math.min(...resting.map(k => k.retryInSec)))}` : `${h.keys.length - resting.length} of ${h.keys.length} keys ready`}</span>`;
    }
    function span(sec) { return sec < 60 ? `${sec} s` : sec < 3600 ? `${Math.ceil(sec / 60)} min` : `${(sec / 3600).toFixed(1)} h`; }
    function routesBlock() {
      return `<div class="route-head"><div><b>Fallback routes</b><span class="hint">Used in this order when the provider above is limited, down or rejects its key.</span></div>
          <button class="btn btn-ghost btn-sm" type="button" data-route="add" ${local.routes.length >= MAX_FALLBACKS ? 'disabled' : ''}>Add fallback</button></div>
        <div class="route-row"><b>Primary</b><span class="mono">${esc(local.config.provider === 'library' ? 'Offline library' : local.config.model || local.providers[local.config.provider]?.model || '')}</span>${pill('primary')}</div>
        ${local.routes.map((r, i) => `<details class="route-card" data-n="${i}" ${r.open ? 'open' : ''}><summary class="route-row"><b>Fallback ${i + 1}</b><span class="mono">${esc(r.provider === 'free' ? 'Free AI wrapper' : r.model || 'New route')}</span>${pill(r.id)}</summary>
          <div class="route-body">
            <div class="field"><label for="route-${i}-preset">Preset</label><select class="select" id="route-${i}-preset" data-route-preset><option value="">Choose a preset…</option>${PRESETS.slice(1).map(p => `<option value="${p[0]}">${esc(p[1])}</option>`).join('')}<option value="free">Free AI wrapper (no key, text only)</option></select></div>
            ${r.provider === 'free' ? '' : `<div class="field-row"><div class="field"><label for="route-${i}-url">API base URL</label><input class="input mono" id="route-${i}-url" data-f="baseUrl" value="${esc(r.baseUrl)}" maxlength="300" placeholder="https://…/v1"/></div>
              <div class="field"><label for="route-${i}-model">Model</label><input class="input mono" id="route-${i}-model" data-f="model" value="${esc(r.model)}" maxlength="120"/></div></div>
            <div class="field-row"><div class="field"><label for="route-${i}-effort">Reasoning effort</label><select class="select" id="route-${i}-effort" data-f="reasoningEffort">${options(EFFORTS, r.reasoningEffort || 'auto')}</select></div>
              <div class="field"><label for="route-${i}-sight">Photos</label><select class="select" id="route-${i}-sight" data-f="vision">${options(SIGHT, r.vision || 'auto')}</select></div></div>
            ${keysField(r, `route-${i}-keys`)}`}
            <div class="row-tools"><label class="check-option"><input type="checkbox" data-f="enabled" ${r.enabled !== false ? 'checked' : ''}/> Use this route</label><span class="spacer"></span>
              <button class="btn btn-ghost btn-sm" type="button" data-route="up" ${i ? '' : 'disabled'}>Move up</button><button class="btn btn-danger btn-sm" type="button" data-route="del">Remove</button></div>
          </div></details>`).join('')}`;
    }
    /** Copies what is typed in the cards into local.routes, so redrawing never loses it. */
    function readRoutes() {
      content.querySelectorAll('.route-card').forEach(card => {
        const r = local.routes[Number(card.dataset.n)]; r.open = card.open;
        card.querySelectorAll('[data-f]').forEach(f => { r[f.dataset.f] = f.type === 'checkbox' ? f.checked : f.value.trim(); });
      });
    }
    const drawRoutes = () => { content.querySelector('#allie-routes').innerHTML = routesBlock(); };
    const tried = list => (list || []).map(a => `<li><b>${esc(a.label)}</b> <span class="mono">${esc(a.model)} ${esc(a.keyHint)}</span> ${esc(a.why)}${a.restSec ? `, resting ${span(a.restSec)}` : ''}</li>`).join('');
    async function refreshHealth() {
      try { local.health = (await api('/api/admin/allie')).routes || []; readRoutes(); drawRoutes(); } catch { /* the result above is what matters */ }
    }

    function providerCard(id, title, text) {
      const on = local.config.provider === id;
      return `<label class="check-option allie-provider ${on ? 'selected' : ''}"><input type="radio" name="provider" value="${id}" ${on ? 'checked' : ''}/>
        <span><b>${esc(title)}</b><small class="muted">${esc(text)}</small></span></label>`;
    }
    function configCard() {
      const c = local.config;
      return `<div class="card" style="margin-bottom:18px"><div class="card-head"><h2>AI provider</h2><span class="spacer"></span>
          <label class="switch-row" style="gap:10px"><span class="txt">Allie doubts ${c.enabled ? 'on' : 'off'}</span><span class="switch"><input type="checkbox" id="allie-enabled" ${c.enabled ? 'checked' : ''}/><span></span></span></label></div>
        <form class="card-body" id="allie-form" style="display:grid;gap:16px">
          <div class="allie-providers">
            ${providerCard('free', 'Free AI wrapper', 'Pollinations OpenAI-compatible endpoint. No key needed; shared free tier, may be slow or rate limited.')}
            ${providerCard('custom', 'Your API key', 'Any OpenAI-compatible /chat/completions API: OpenAI, Groq, OpenRouter, Gemini, Ollama, LM Studio…')}
            ${providerCard('library', 'Offline library', 'No AI calls. Allie points students to matching lectures and the teacher answers.')}
          </div>
          <div id="custom-fields" ${c.provider === 'custom' ? '' : 'hidden'} style="display:grid;gap:16px">
            <div class="field"><label for="allie-preset">Preset</label><select class="select" id="allie-preset">${PRESETS.map(p => `<option value="${p[0]}" data-url="${esc(p[2])}" data-model="${esc(p[3])}">${esc(p[1])}</option>`).join('')}</select></div>
            <div class="field-row">
              <div class="field"><label for="allie-url">API base URL</label><input class="input mono" id="allie-url" value="${esc(c.baseUrl)}" placeholder="https://api.openai.com/v1" maxlength="300"/></div>
              <div class="field"><label for="allie-model">Model</label><input class="input mono" id="allie-model" value="${esc(c.model)}" placeholder="gpt-4o-mini" maxlength="120" list="allie-models"/><datalist id="allie-models"></datalist><button class="btn btn-ghost btn-sm" type="button" id="allie-list" style="margin-top:8px">Load models from this API</button></div>
            </div>
            ${keysField(c, 'allie-key')}
            <div class="field-row">
              <div class="field"><label for="allie-reasoning">Reasoning effort (Groq Qwen / GPT-OSS · GPT-OSS uses Low instead of Off)</label><select class="select" id="allie-reasoning">${EFFORTS.map(([v, l]) => `<option value="${v}" ${(c.reasoningEffort || 'auto') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
              <div class="field" style="justify-content:flex-end"><label class="check-option"><input type="checkbox" id="allie-tools" ${c.enableTools !== false ? 'checked' : ''}/> Enable Allie tools (math/physics calculator, library, tests &amp; schedule)</label></div>
            </div>
          </div>
          <div id="free-fields" ${c.provider === 'free' ? '' : 'hidden'} class="field"><label for="allie-free-model">Free model (optional)</label><input class="input mono" id="allie-free-model" value="${esc(c.provider === 'free' ? c.model : '')}" placeholder="openai" maxlength="120"/></div>
          <div id="allie-routes" class="route-list" ${c.provider === 'library' ? 'hidden' : ''}>${routesBlock()}</div>
          <div class="field-row-3">
            <div class="field"><label for="allie-teacher">Teacher name shown to students</label><input class="input" id="allie-teacher" value="${esc(c.teacher)}" maxlength="40"/></div>
            <div class="field"><label for="allie-follow">Follow-ups per doubt</label><input class="input" id="allie-follow" type="number" min="0" max="50" value="${esc(c.followUps)}"/></div>
            <div class="field"><label for="allie-temp">Creativity (0–1.5)</label><input class="input" id="allie-temp" type="number" min="0" max="1.5" step="0.1" value="${esc(c.temperature)}"/></div>
          </div>
          <div class="field-row">
            <div class="field"><label for="allie-tokens">Longest answer (tokens)</label><input class="input" id="allie-tokens" type="number" min="100" max="8000" value="${esc(c.maxTokens)}"/></div>
            <div class="field"><label for="allie-timeout">Give up after (seconds)</label><input class="input" id="allie-timeout" type="number" min="5" max="120" value="${esc(c.timeout)}"/></div>
          </div>
          <label class="check-option"><input type="checkbox" id="allie-fallback" ${c.libraryFallback ? 'checked' : ''}/> If the AI fails, suggest matching lectures</label>
          <div class="field"><label for="allie-base">Main system prompt (optional)</label><textarea class="textarea" id="allie-base" rows="3" maxlength="4000" placeholder="You are Allie, the friendly AI doubt-solving tutor inside the ALLEN study app.">${esc(c.basePrompt)}</textarea><span class="hint">Replaces Allie’s introduction. The academic-only and answer format rules still apply.</span></div>
          <div class="field"><label for="allie-prompt">Extra instructions for Allie</label><textarea class="textarea" id="allie-prompt" maxlength="2000" placeholder="e.g. Prefer NCERT terminology. Mention the chapter name.">${esc(c.prompt)}</textarea></div>
          <hr style="border:0;border-top:1px solid rgba(127,127,127,.2);margin:4px 0" />
          <div class="field-row-3">
            <div class="field"><label for="allie-title">Screen name</label><input class="input" id="allie-title" value="${esc(c.title)}" maxlength="24"/></div>
            <div class="field"><label for="allie-place">Question box text</label><input class="input" id="allie-place" value="${esc(c.placeholder)}" maxlength="60"/></div>
            <div class="field"><label for="allie-foot">Note under the chat</label><input class="input" id="allie-foot" value="${esc(c.footnote)}" maxlength="80"/></div>
          </div>
          <div class="field-row">
            <div class="field"><label for="allie-tip-title">Module banner heading</label><input class="input" id="allie-tip-title" value="${esc(c.moduleTipTitle)}" maxlength="60"/></div>
            <div class="field"><label for="allie-tip-text">Module banner text</label><input class="input" id="allie-tip-text" value="${esc(c.moduleTipText)}" maxlength="120"/></div>
          </div>
          <div class="check-list">
            <label class="check-option"><input type="checkbox" id="allie-tip" ${c.moduleTip ? 'checked' : ''}/> Show module banner</label>
            <label class="check-option"><input type="checkbox" id="allie-modules" ${c.moduleSearch ? 'checked' : ''}/> Show Search Module Solutions</label>
            <label class="check-option"><input type="checkbox" id="allie-morph" ${c.morph ? 'checked' : ''}/> Animate Allie (headphones, voice wave, halo)</label>
          </div>
          <div class="field-row-3">
            <div class="field"><label for="allie-hero-title">Doubts hero title</label><input class="input" id="allie-hero-title" value="${esc(c.heroTitle || 'Ask your doubt')}" maxlength="60"/></div>
            <div class="field"><label for="allie-hero-sub">Doubts hero subtitle</label><input class="input" id="allie-hero-sub" value="${esc(c.heroSubtitle || 'Explain your question clearly so we can give a better answer')}" maxlength="160"/></div>
            <div class="field"><label for="allie-lang">Default response language</label><select class="select" id="allie-lang">${['English', 'Hinglish', 'Hindi'].map(l => `<option ${c.defaultLanguage === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          </div>
          <div class="check-list">
            <label class="check-option"><input type="checkbox" id="allie-allow-images" ${c.allowImages !== false ? 'checked' : ''}/> Allow photo attachments</label>
            <label class="check-option"><input type="checkbox" id="allie-allow-anon" ${c.allowAnonymous !== false ? 'checked' : ''}/> Allow anonymous doubts</label>
          </div>
          <div class="field-row">
            <div class="field"><label for="allie-quick">Quick-reply chips (one per line, up to 8)</label><textarea class="textarea" id="allie-quick" rows="4" maxlength="700">${esc((c.quickReplies || []).join('\n'))}</textarea></div>
            <div class="field"><label for="allie-rules">Doubt guidelines (one per line, up to 8)</label><textarea class="textarea" id="allie-rules" rows="4" maxlength="1200">${esc((c.rules || []).join('\n'))}</textarea></div>
          </div>
          <div class="toolbar" style="gap:10px;flex-wrap:wrap"><button class="btn btn-primary" type="submit">Save Allie settings</button>
            <button class="btn btn-ghost" type="button" id="allie-test">Test connection</button>
            <button class="btn btn-ghost" type="button" id="allie-check">Check every route</button><span class="spacer"></span></div>
          <div id="allie-test-out" class="notice" hidden></div>
        </form></div>`;
    }
    function modulesCard() {
      return `<div class="card" style="margin-bottom:18px"><div class="card-head"><h2>Module solutions</h2><span class="spacer"></span><button class="btn btn-ghost btn-sm" type="button" data-mod="add">Add solution</button></div><div class="card-body form-stack" id="modules">
        <p class="page-note">Students find these by code from Search Module Solutions.</p>
        ${local.modules.map((m, i) => `<div class="line-card"><div class="field-row">${F.text('Module code', `${i}.code`, m.code, { max: 40, ph: 'PHY-11-01' })}${F.text('Title', `${i}.title`, m.title, { max: 120 })}</div>${F.area('Solution', `${i}.answer`, m.answer, { rows: 3, max: 2000 })}${F.file('Solution file (optional)', `${i}.url`, m.url, { accept: 'pdf' })}<div class="row-tools"><button class="btn btn-danger btn-sm" type="button" data-mod="del" data-n="${i}">Remove</button></div></div>`).join('')}
        ${local.modules.length ? '<div><button class="btn btn-primary" type="button" data-mod="save">Save module solutions</button></div>' : ''}</div></div>`;
    }
    function inboxCard() {
      const counts = {};
      local.doubts.forEach(d => { counts[d.status] = (counts[d.status] || 0) + 1; });
      const tabs = [['sent', 'Waiting'], ['answered', 'Answered by Allie'], ['replied', 'Teacher replied'], ['resolved', 'Resolved'], ['closed', 'Closed'], ['all', 'All']];
      const rows = local.doubts.filter(d => local.filter === 'all' || d.status === local.filter);
      return `<div class="card" style="margin-bottom:18px"><div class="card-head"><h2>Doubt inbox</h2><span class="spacer"></span><button class="btn btn-ghost btn-sm" data-allie="refresh">Refresh</button></div>
        <div class="card-body" style="display:grid;gap:12px">
          <div class="allie-tabs">${tabs.map(([id, label]) => `<button class="btn btn-sm ${local.filter === id ? 'btn-primary' : 'btn-ghost'}" data-allie="filter" data-id="${id}">${label}${id !== 'all' && counts[id] ? ` · ${counts[id]}` : id === 'all' ? ` · ${local.doubts.length}` : ''}</button>`).join('')}</div>
          ${rows.length ? rows.map(item).join('') : `<div class="empty-state"><h3>No doubts here</h3><p>Students ask from the centre button in the app. Doubts Allie can’t settle arrive under Waiting.</p></div>`}
        </div></div>`;
    }
    function item(d) {
      const s = d.summary || {};
      const open = local.open === d.id;
      return `<div class="allie-doubt ${open ? 'open' : ''}">
        <button class="allie-doubt-head" data-allie="open" data-id="${esc(d.id)}"><span><b>${esc(s.title || 'Doubt')}</b>
          <small class="muted">${esc(d.name || 'Student')} · ${esc(d.subject || 'General')} · ${esc(d.language || 'English')} · ${when(d.updatedAt)}</small></span>
          <span class="chip">${esc(STATUS[d.status] || d.status)}</span></button>
        ${open ? `<div class="allie-thread">${(d.messages || []).map(m => m.role === 'system'
          ? `<div class="allie-sys">${esc(m.text)}</div>`
          : `<div class="allie-msg ${m.role}"><small>${m.role === 'student' ? esc(d.name || 'Student') : m.role === 'teacher' ? esc(m.name || 'Teacher') + ' (you)' : 'Allie'} · ${when(m.at)}</small>
              ${m.image ? `<a href="${esc(m.image)}" target="_blank" rel="noopener"><img src="${esc(m.image)}" alt="Doubt photo"/></a>` : ''}<p>${esc(m.text)}</p></div>`).join('')}
          ${d.lastError ? `<div class="allie-sys">Last AI error: ${esc(d.lastError)}</div>` : ''}
          ${d.status === 'closed' ? '' : `<form class="allie-reply" data-id="${esc(d.id)}"><textarea class="textarea" name="text" maxlength="3000" placeholder="Reply as teacher…" required></textarea>
            <div class="toolbar" style="gap:8px"><button class="btn btn-primary btn-sm" type="submit">Send reply</button><button class="btn btn-ghost btn-sm" type="button" data-allie="close" data-id="${esc(d.id)}">Close doubt</button>
            <span class="spacer"></span><button class="btn btn-danger btn-sm" type="button" data-allie="delete" data-id="${esc(d.id)}">Delete</button></div></form>`}
          ${d.status === 'closed' ? `<div class="toolbar"><span class="spacer"></span><button class="btn btn-danger btn-sm" type="button" data-allie="delete" data-id="${esc(d.id)}">Delete</button></div>` : ''}</div>` : ''}
      </div>`;
    }
    function requestCard() {
      return `<div class="card" style="margin-bottom:18px"><div class="card-head"><h2>Wellbeing requests</h2><span class="spacer"></span><span class="chip">${local.requests.length}</span></div>
        <div class="card-body" style="display:grid;gap:10px">${local.requests.length ? local.requests.map(r => `<div class="allie-msg"><small>${r.kind === 'friend' ? 'Help a friend' : 'Counsellor call'} · ${esc(r.name)} · ${when(r.createdAt)}</small><p>${esc([r.who && 'About: ' + r.who, r.slot && 'Preferred: ' + r.slot, r.note].filter(Boolean).join('\n'))}</p><button class="btn btn-ghost btn-sm" type="button" data-allie="del-req" data-id="${esc(r.id)}">Mark handled</button></div>`).join('')
          : '<p class="muted">Counsellor calls and anonymous “Help a friend” notes from the Break tab arrive here.</p>'}</div></div>`;
    }
    function feedbackCard() {
      const list = local.feedback;
      const avg = list.length ? (list.reduce((n, f) => n + Number(f.rating || 0), 0) / list.length).toFixed(1) : '–';
      return `<div class="card"><div class="card-head"><h2>Ratings &amp; feedback</h2><span class="spacer"></span><span class="chip">★ ${avg} · ${list.length}</span></div>
        <div class="card-body" style="display:grid;gap:10px">${list.length ? list.slice(0, 50).map(f => `<div class="allie-msg" style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px"><div><small>${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)} · ${esc(f.name)} · ${when(f.createdAt)}</small>${f.comment ? `<p>${esc(f.comment)}</p>` : ''}</div><button class="btn btn-ghost btn-sm" type="button" data-allie="del-fb" data-id="${esc(f.id)}">Remove</button></div>`).join('')
          : '<p class="muted">Students rate the app from Profile → Rate the app.</p>'}</div></div>`;
    }
    function render() {
      content.innerHTML = `<div class="allie-admin">${configCard()}${inboxCard()}${modulesCard()}${requestCard()}${feedbackCard()}</div>`;
      bind();
    }
    function draft() {
      const q = id => content.querySelector(id);
      const lines = id => q(id).value.split('\n').map(s => s.trim()).filter(Boolean);
      const provider = content.querySelector('input[name="provider"]:checked')?.value || 'free';
      const body = {
        enabled: q('#allie-enabled').checked, provider,
        teacher: q('#allie-teacher').value, followUps: Number(q('#allie-follow').value),
        temperature: Number(q('#allie-temp').value), prompt: q('#allie-prompt').value,
        heroTitle: q('#allie-hero-title').value, heroSubtitle: q('#allie-hero-sub').value,
        defaultLanguage: q('#allie-lang').value,
        allowImages: q('#allie-allow-images').checked,
        allowAnonymous: q('#allie-allow-anon').checked,
        quickReplies: lines('#allie-quick'),
        rules: lines('#allie-rules'),
        maxTokens: Number(q('#allie-tokens').value), timeout: Number(q('#allie-timeout').value), libraryFallback: q('#allie-fallback').checked, basePrompt: q('#allie-base').value,
        title: q('#allie-title').value, placeholder: q('#allie-place').value, footnote: q('#allie-foot').value,
        moduleTip: q('#allie-tip').checked, moduleTipTitle: q('#allie-tip-title').value, moduleTipText: q('#allie-tip-text').value,
        moduleSearch: q('#allie-modules').checked, morph: q('#allie-morph').checked,
      };
      if (provider === 'custom') {
        body.baseUrl = q('#allie-url').value.trim(); body.model = q('#allie-model').value.trim();
        body.addKeys = q('#allie-key').value; body.removeKeys = local.config.removeKeys || [];
        body.reasoningEffort = q('#allie-reasoning')?.value || 'auto';
        body.enableTools = q('#allie-tools') ? q('#allie-tools').checked : true;
      }
      if (provider === 'free') body.model = q('#allie-free-model').value.trim();
      readRoutes();
      body.fallbacks = local.routes.map(({ id, provider, baseUrl, model, reasoningEffort, vision, enabled, addKeys, removeKeys }) => ({ id, provider, baseUrl, model, reasoningEffort, vision, enabled, addKeys, removeKeys }));
      return body;
    }
    function bind() {
      const form = content.querySelector('#allie-form');
      form.addEventListener('change', e => {
        if (e.target.name === 'provider') {
          content.querySelectorAll('.allie-provider').forEach(l => l.classList.toggle('selected', l.contains(e.target)));
          content.querySelector('#custom-fields').hidden = e.target.value !== 'custom';
          content.querySelector('#free-fields').hidden = e.target.value !== 'free';
          content.querySelector('#allie-routes').hidden = e.target.value === 'library';
        }
        if (e.target.matches('[data-route-preset]') && e.target.value) {
          readRoutes();
          const r = local.routes[Number(e.target.closest('.route-card').dataset.n)], preset = PRESETS.find(p => p[0] === e.target.value);
          if (preset) Object.assign(r, { provider: 'custom', baseUrl: preset[2], model: preset[3], reasoningEffort: 'auto', vision: 'auto' });
          else Object.assign(r, { provider: 'free', baseUrl: '', model: '', addKeys: '' });
          drawRoutes();
        }
        if (e.target.id === 'allie-preset' && e.target.value) {
          const preset = PRESETS.find(p => p[0] === e.target.value);
          if (preset) {
            content.querySelector('#allie-url').value = preset[2];
            content.querySelector('#allie-model').value = preset[3];
            if (preset[4]) {
              if (preset[4].maxTokens) content.querySelector('#allie-tokens').value = preset[4].maxTokens;
              if (preset[4].temperature !== undefined) content.querySelector('#allie-temp').value = preset[4].temperature;
              if (preset[4].reasoningEffort && content.querySelector('#allie-reasoning')) content.querySelector('#allie-reasoning').value = preset[4].reasoningEffort;
              if (preset[4].enableTools !== undefined && content.querySelector('#allie-tools')) content.querySelector('#allie-tools').checked = preset[4].enableTools;
            }
          }
        }
      });
      form.addEventListener('click', e => {
        const key = e.target.closest('[data-key]'), act = e.target.closest('[data-route]');
        if (key) {
          const card = key.closest('.route-card'); readRoutes();
          const r = card ? local.routes[Number(card.dataset.n)] : local.config, ref = key.dataset.key, list = r.removeKeys || [];
          r.removeKeys = list.includes(ref) ? list.filter(x => x !== ref) : [...list, ref];
          if (card) return drawRoutes();
          const off = r.removeKeys.includes(ref); key.classList.toggle('gone', off); key.setAttribute('aria-pressed', off); key.querySelector('i').textContent = off ? 'Undo' : 'Remove';
        }
        if (act) {
          readRoutes();
          const n = Number(act.closest('.route-card')?.dataset.n);
          if (act.dataset.route === 'add') local.routes.push({ id: `r${Date.now().toString(36)}`, provider: 'custom', baseUrl: '', model: '', reasoningEffort: 'auto', vision: 'auto', enabled: true, keyHints: [], addKeys: '', removeKeys: [], open: true });
          if (act.dataset.route === 'del') local.routes.splice(n, 1);
          if (act.dataset.route === 'up') local.routes.splice(n - 1, 0, ...local.routes.splice(n, 1));
          drawRoutes();
          if (act.dataset.route === 'add') content.querySelector('.route-card:last-child [data-route-preset]')?.focus();
        }
      });
      content.querySelector('#allie-check').addEventListener('click', async e => {
        const out = content.querySelector('#allie-test-out'), btn = e.currentTarget;
        btn.disabled = true; out.hidden = false; out.textContent = 'Asking every key one short question…';
        try {
          const r = await api('/api/admin/allie/test', { method: 'POST', body: JSON.stringify({ draft: draft(), check: 'routes' }) });
          out.innerHTML = !r.routes ? `<div><strong>Offline library</strong><p>This mode has no AI routes to check.</p></div>` : `<div><strong>Route status</strong><ul class="route-report">${r.routes.map(x => x.keys.length ? x.keys.map(k => `<li><span class="route-pill ${k.ok ? 'ok' : 'bad'}">${k.ok ? `${(k.ms / 1000).toFixed(1)} s` : esc(k.why)}</span><b>${esc(x.label)}</b> <span class="mono">${esc(x.model)} ${esc(k.hint)}</span>${k.ok ? '' : `<small>${esc(k.error)}</small>`}</li>`).join('') : `<li><span class="route-pill bad">No key</span><b>${esc(x.label)}</b> <span class="mono">${esc(x.model)}</span></li>`).join('')}</ul></div>`;
        } catch (err) { out.textContent = err.message; }
        btn.disabled = false; refreshHealth();
      });
      content.querySelector('#allie-enabled').addEventListener('change', async e => {
        try { const r = await api('/api/admin/allie', { method: 'POST', body: JSON.stringify({ enabled: e.target.checked }) }); useConfig(r); toast(r.config.enabled ? 'Allie doubts are on' : 'Allie doubts are off'); render(); }
        catch (err) { toast(err.message, 'error'); }
      });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        try { const r = await api('/api/admin/allie', { method: 'POST', body: JSON.stringify(draft()) }); useConfig(r); toast('Allie settings saved'); render(); }
        catch (err) { toast(err.message, 'error'); }
      });
      const modules = content.querySelector('#modules'), changed = () => { local.modDirty = true; kit.unsaved(true); };
      kit.uploads(modules);
      F.bind(modules, () => local.modules, changed);
      content.querySelectorAll('[data-mod]').forEach(b => b.addEventListener('click', async () => {
        if (b.dataset.mod === 'add') { local.modules.unshift({ code: '', title: '', answer: '', url: '' }); changed(); return render(); }
        if (b.dataset.mod === 'del') { local.modules.splice(Number(b.dataset.n), 1); changed(); return local.modules.length ? render() : saveModules(); }
        return saveModules();
      }));
      async function saveModules() {
        const bad = local.modules.find(m => !m.code.trim() || !(m.answer.trim() || m.url));
        if (bad) return toast('Each module needs a code and a solution or file.', 'error');
        try { local.modDirty = false; await kit.saveWorkspace({ modules: local.modules }, 'Module solutions saved'); }
        catch (err) { local.modDirty = true; toast(err.message, 'error'); }
      }
      content.querySelector('#allie-list').addEventListener('click', async e => {
        const btn = e.currentTarget, out = content.querySelector('#allie-test-out');
        btn.disabled = true; out.hidden = false; out.textContent = 'Loading models…';
        try {
          const r = await api('/api/admin/allie/models', { method: 'POST', body: JSON.stringify({ draft: draft() }) });
          if (r.ok) content.querySelector('#allie-models').innerHTML = r.models.map(m => `<option value="${esc(m)}"></option>`).join('');
          out.innerHTML = r.ok ? `<div><strong>${r.models.length} models available</strong><p>Clear the Model box and tap it to choose one.</p></div>` : `<div><strong>Couldn’t load models</strong><p>${esc(r.error)}</p></div>`;
        } catch (err) { out.textContent = err.message; }
        btn.disabled = false;
      });
      content.querySelector('#allie-test').addEventListener('click', async e => {
        const out = content.querySelector('#allie-test-out'), btn = e.currentTarget;
        btn.disabled = true; out.hidden = false; out.textContent = 'Asking Allie…';
        try {
          const r = await api('/api/admin/allie/test', { method: 'POST', body: JSON.stringify({ draft: draft() }) });
          const path = tried([...(r.skipped || []), ...(r.attempts || [])]);
          out.innerHTML = r.ok ? `<div><strong>Connected · ${r.route ? `${esc(r.route.label)} · ` : ''}${esc(r.model || '')} · ${(r.ms / 1000).toFixed(1)} s</strong><p>${esc(r.text)}</p>${path ? `<small>Not used:</small><ul class="route-report">${path}</ul>` : ''}</div>` : `<div><strong>Test failed</strong><p>${esc(r.error)}</p>${path ? `<ul class="route-report">${path}</ul>` : ''}</div>`;
        } catch (err) { out.textContent = err.message; }
        btn.disabled = false; refreshHealth();
      });
      content.querySelectorAll('.allie-reply').forEach(f => f.addEventListener('submit', async e => {
        e.preventDefault();
        const text = new FormData(f).get('text');
        try { await api(`/api/admin/doubts/${encodeURIComponent(f.dataset.id)}/reply`, { method: 'POST', body: JSON.stringify({ text }) }); toast('Reply sent to the student'); await reload(); }
        catch (err) { toast(err.message, 'error'); }
      }));
    }
    async function reload() {
      const inbox = await api('/api/admin/doubts');
      local.doubts = inbox.doubts || []; local.feedback = inbox.feedback || []; local.requests = inbox.requests || [];
      render();
    }
    content.onclick = async e => {
      const btn = e.target.closest('[data-allie]');
      if (!btn) return;
      const id = btn.dataset.id;
      try {
        switch (btn.dataset.allie) {
          case 'filter': local.filter = id; render(); break;
          case 'open': local.open = local.open === id ? '' : id; render(); break;
          case 'refresh': await reload(); toast('Inbox updated'); break;
          case 'close': await api(`/api/admin/doubts/${encodeURIComponent(id)}/close`, { method: 'POST', body: '{}' }); toast('Doubt closed'); await reload(); break;
          case 'delete':
            if (!confirm('Delete this doubt permanently?')) return;
            await api(`/api/admin/doubts/${encodeURIComponent(id)}`, { method: 'DELETE' }); local.open = ''; toast('Doubt deleted'); await reload(); break;
          case 'del-req':
            await api(`/api/admin/requests/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('Marked as handled'); await reload(); break;
          case 'del-fb':
            await api(`/api/admin/feedback/${encodeURIComponent(id)}`, { method: 'DELETE' }); toast('Rating removed'); await reload(); break;
        }
      } catch (err) { toast(err.message, 'error'); }
    };
  };
})();
