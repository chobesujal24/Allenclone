'use strict';
/* Admin → Allie AI: provider configuration, connection test, the teacher
 * doubt inbox and student ratings. Uses the panel's own api/toast/esc. */
(function () {
  const PRESETS = [
    ['', 'Choose a preset…', '', ''],
    ['openai', 'OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini'],
    ['groq', 'Groq (free tier)', 'https://api.groq.com/openai/v1', 'llama-3.3-70b-versatile'],
    ['openrouter', 'OpenRouter (free models)', 'https://openrouter.ai/api/v1', 'meta-llama/llama-3.3-70b-instruct:free'],
    ['gemini', 'Google Gemini (free tier)', 'https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-2.0-flash'],
    ['deepseek', 'DeepSeek', 'https://api.deepseek.com/v1', 'deepseek-chat'],
    ['together', 'Together AI', 'https://api.together.xyz/v1', 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo'],
    ['mistral', 'Mistral AI', 'https://api.mistral.ai/v1', 'mistral-small-latest'],
    ['fireworks', 'Fireworks AI', 'https://api.fireworks.ai/inference/v1', 'accounts/fireworks/models/llama-v3p3-70b-instruct'],
    ['ollama', 'Ollama on this computer', 'http://localhost:11434/v1', 'llama3.1'],
    ['lmstudio', 'LM Studio (local)', 'http://localhost:1234/v1', 'local-model'],
  ];
  const STATUS = { thinking: 'Submitted', answered: 'Answered by Allie', sent: 'Waiting for teacher', replied: 'Teacher replied', resolved: 'Resolved', closed: 'Closed' };
  const local = { config: null, providers: {}, doubts: [], feedback: [], requests: [], filter: 'sent', open: '' };

  function when(iso) {
    const d = new Date(iso);
    return Number.isFinite(d.getTime()) ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  }

  window.AdminAllie = async function (content, kit) {
    const { api, toast, esc } = kit;
    content.innerHTML = '<div class="card"><div class="card-body"><span class="spinner"></span> Loading Allie AI…</div></div>';
    try {
      const [cfg, inbox] = await Promise.all([api('/api/admin/allie'), api('/api/admin/doubts')]);
      local.config = cfg.config; local.providers = cfg.providers || {};
      local.doubts = inbox.doubts || []; local.feedback = inbox.feedback || []; local.requests = inbox.requests || [];
    } catch (e) {
      content.innerHTML = `<div class="card"><div class="card-body">${esc(e.message)}</div></div>`;
      return;
    }
    render();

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
              <div class="field"><label for="allie-model">Model</label><input class="input mono" id="allie-model" value="${esc(c.model)}" placeholder="gpt-4o-mini" maxlength="120"/></div>
            </div>
            <div class="field"><label for="allie-headers">Extra request headers (JSON, optional)</label><textarea class="textarea mono" id="allie-headers" rows="2" maxlength="800" placeholder='{"HTTP-Referer":"https://your-site.example"}'>${esc(c.extraHeaders || '')}</textarea>
              <span class="hint">Some providers need extra headers. They are stored with the key and never sent to students.</span></div>
            <div class="field"><label for="allie-key">API key</label>
              <div class="upload-row" style="gap:8px">
                <input class="input mono" id="allie-key" type="password" autocomplete="off" placeholder="${c.hasKey ? `Saved ${esc(c.keyHint)} · leave blank to keep` : 'sk-…'}" maxlength="400" style="flex:1"/>
                <button class="btn btn-ghost btn-sm" type="button" id="allie-key-toggle">Show</button>
              </div>
              <span class="hint">Stored only in this installation’s database. It is never sent to students or included in backups.</span>
              ${c.hasKey ? '<label class="check-option" style="margin-top:8px"><input type="checkbox" id="allie-clear"/> Remove the saved key</label>' : ''}</div>
          </div>
          <div id="free-fields" ${c.provider === 'free' ? '' : 'hidden'} class="field-row">
            <div class="field"><label for="allie-free-url">Free wrapper endpoint (optional)</label><input class="input mono" id="allie-free-url" value="${esc(c.provider === 'free' ? c.baseUrl : '')}" placeholder="https://text.pollinations.ai/openai" maxlength="300"/></div>
            <div class="field"><label for="allie-free-model">Free model (optional)</label><input class="input mono" id="allie-free-model" value="${esc(c.provider === 'free' ? c.model : '')}" placeholder="openai" maxlength="120"/></div>
          </div>
          <div class="field-row-3">
            <div class="field"><label for="allie-teacher">Teacher name shown to students</label><input class="input" id="allie-teacher" value="${esc(c.teacher)}" maxlength="40"/></div>
            <div class="field"><label for="allie-follow">Follow-ups per doubt</label><input class="input" id="allie-follow" type="number" min="0" max="50" value="${esc(c.followUps)}"/></div>
            <div class="field"><label for="allie-temp">Creativity (0–1.5)</label><input class="input" id="allie-temp" type="number" min="0" max="1.5" step="0.1" value="${esc(c.temperature)}"/></div>
          </div>
          <div class="field-row-3">
            <div class="field"><label for="allie-timeout">Wait time per answer (seconds)</label><input class="input" id="allie-timeout" type="number" min="5" max="180" value="${esc(c.timeoutSec ?? 45)}"/></div>
            <div class="field"><label for="allie-tokens">Longest answer (tokens)</label><input class="input" id="allie-tokens" type="number" min="100" max="4000" step="50" value="${esc(c.maxTokens ?? 900)}"/></div>
            <div class="field"><label for="allie-test-q">Practice question for the test</label><input class="input" id="allie-test-q" maxlength="400" placeholder="In one sentence, what is Newton’s second law?"/></div>
          </div>
          <div class="field"><label for="allie-prompt">Extra instructions for Allie</label><textarea class="textarea" id="allie-prompt" maxlength="2000" placeholder="e.g. Prefer NCERT terminology. Mention the chapter name.">${esc(c.prompt)}</textarea></div>
          <hr style="border:0;border-top:1px solid rgba(127,127,127,.2);margin:4px 0" />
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
            <button class="btn btn-ghost" type="button" id="allie-test">Test connection</button><span class="spacer"></span></div>
          <div id="allie-test-out" class="notice" hidden></div>
        </form></div>`;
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
      content.innerHTML = `<div class="allie-admin">${configCard()}${inboxCard()}${requestCard()}${feedbackCard()}</div>`;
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
        timeoutSec: Number(q('#allie-timeout').value), maxTokens: Number(q('#allie-tokens').value), extraHeaders: q('#custom-fields').hidden ? undefined : q('#allie-headers').value,
        heroTitle: q('#allie-hero-title').value, heroSubtitle: q('#allie-hero-sub').value,
        defaultLanguage: q('#allie-lang').value,
        allowImages: q('#allie-allow-images').checked,
        allowAnonymous: q('#allie-allow-anon').checked,
        quickReplies: lines('#allie-quick'),
        rules: lines('#allie-rules'),
      };
      if (provider === 'custom') {
        const rawHdr = q('#allie-headers').value.trim();
        if (rawHdr) {
          let parsed;
          try { parsed = JSON.parse(rawHdr); } catch { throw new Error('Extra request headers must be valid JSON (e.g. {"X-Title":"ALLEN"}).'); }
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Extra request headers must be a JSON object.');
        }
        body.baseUrl = q('#allie-url').value.trim();
        body.model = q('#allie-model').value.trim();
        body.apiKey = q('#allie-key').value.trim();
        body.clearKey = !!q('#allie-clear')?.checked;
      }
      if (provider === 'free') {
        body.baseUrl = q('#allie-free-url').value.trim();
        body.model = q('#allie-free-model').value.trim();
      }
      return body;
    }
    function bind() {
      const form = content.querySelector('#allie-form');
      form.addEventListener('change', e => {
        if (e.target.name === 'provider') {
          content.querySelectorAll('.allie-provider').forEach(l => l.classList.toggle('selected', l.contains(e.target)));
          content.querySelector('#custom-fields').hidden = e.target.value !== 'custom';
          content.querySelector('#free-fields').hidden = e.target.value !== 'free';
        }
        if (e.target.id === 'allie-preset' && e.target.value) {
          const opt = e.target.selectedOptions[0];
          content.querySelector('#allie-url').value = opt.dataset.url;
          content.querySelector('#allie-model').value = opt.dataset.model;
        }
      });
      content.querySelector('#allie-key-toggle')?.addEventListener('click', e => {
        const inp = content.querySelector('#allie-key');
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        e.currentTarget.textContent = show ? 'Hide' : 'Show';
      });
      content.querySelector('#allie-enabled').addEventListener('change', async e => {
        try { const r = await api('/api/admin/allie', { method: 'POST', body: JSON.stringify({ enabled: e.target.checked }) }); local.config = r.config; toast(r.config.enabled ? 'Allie doubts are on' : 'Allie doubts are off'); render(); }
        catch (err) { toast(err.message, 'error'); }
      });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        try { const r = await api('/api/admin/allie', { method: 'POST', body: JSON.stringify(draft()) }); local.config = r.config; toast('Allie settings saved'); render(); }
        catch (err) { toast(err.message, 'error'); }
      });
      content.querySelector('#allie-test').addEventListener('click', async e => {
        const out = content.querySelector('#allie-test-out'), btn = e.currentTarget;
        btn.disabled = true; out.hidden = false; out.textContent = 'Asking Allie…';
        try {
          const r = await api('/api/admin/allie/test', { method: 'POST', body: JSON.stringify({ draft: draft(), question: content.querySelector('#allie-test-q').value }) });
          out.innerHTML = r.ok ? `<div><strong>Connected · ${esc(r.model || '')} · ${(r.ms / 1000).toFixed(1)} s</strong><p>${esc(r.text)}</p></div>` : `<div><strong>Test failed</strong><p>${esc(r.error)}</p></div>`;
        } catch (err) { out.textContent = err.message; }
        btn.disabled = false;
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
