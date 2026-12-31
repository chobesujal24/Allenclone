/* Optional import setup. No ALLEN status is ever rendered on student screens. */
(function () {
  'use strict';
  const PRESETS = [
    { label: 'POST getPage (/home)', method: 'POST', path: '/api/v1/pages/getPage', body: '{"page_url":"/home","page_number":1}' },
    { label: 'POST getPage (/tests)', method: 'POST', path: '/api/v1/pages/getPage', body: '{"page_url":"/tests","page_number":1}' },
    { label: 'GET tests (all)', method: 'GET', path: '/api/v1/tests/student-tests:byCompletionStatus?status=all&mode=all&page_number=1&page_size=25', body: '' },
    { label: 'POST getPage (/explore)', method: 'POST', path: '/api/v1/pages/getPage', body: '{"page_url":"/explore","page_number":1}' },
    { label: 'POST getPage (/calendar)', method: 'POST', path: '/api/v1/pages/getPage', body: '{"page_url":"/calendar","page_number":1}' },
    { label: 'GET profile', method: 'GET', path: '/api/v1/user/profile', body: '' },
  ];
  const ui = { mode: 'otp', transactionId: '', phone: '', country: '+91', busy: false, error: '', response: '', endpoint: '/api/v1/pages/getPage', method: 'POST', inspectBody: '{"page_url":"/home","page_number":1}', diagOpen: false, manualOpen: false };
  const when = value => value ? new Date(value).toLocaleString('en-GB') : 'Not yet';
  window.AdminAllenSync = function (content, kit) {
    const { esc, api } = kit, sync = window.AllenSync;
    sync.bind({ api, cloud: window.AllenCloud });
    const draw = () => {
      const s = sync.status(), cloud = window.AllenCloud;
      const coverage = s.coverage, totalConfigured = Object.values(sync.ENDPOINTS || {}).reduce((n, g) => n + g.length, 0) || 10;
      content.innerHTML = `<div class="connection-page">
        <div class="connection-intro"><span class="connection-kicker">OPTIONAL INTEGRATION</span><h2>Your library. Connected to ALLEN.</h2><p>Import your classes and results. Your manual edits always stay yours.</p></div>
        <div class="connection-account"><span class="connection-check">${cloud?.enabled ? '✓' : 'i'}</span><div><b>Supabase is your main account</b><small>${esc(cloud?.user?.email || 'Account not configured')} · ${esc(cloud?.status?.().text || 'Configure Supabase to use cloud storage')}</small></div><button type="button" class="btn btn-ghost btn-sm" data-connect="cloud" ${cloud?.enabled ? '' : 'disabled'}>Sync library</button></div>
        <section class="card connection-card"><div class="card-head"><h2>${s.connected ? 'ALLEN account' : 'Connect your ALLEN account'}</h2><span class="chip ${s.needsReconnect ? 'warn' : s.connected ? 'ok' : ''}">${s.needsReconnect ? 'Reconnect needed' : s.connected ? 'Connected on this device' : 'Not connected'}</span></div>
        <div class="card-body form-stack">
          ${s.connected ? `<div class="connection-who"><b>${esc(s.who)}</b><small>Last successful import: ${esc(when(s.lastSync))}</small><button type="button" class="btn btn-ghost btn-sm" data-connect="disconnect">Disconnect ALLEN</button></div>` : ''}
          ${!s.connected || s.needsReconnect ? `<div class="seg-tabs" role="tablist"><button type="button" class="${ui.mode === 'otp' ? 'on' : ''}" data-connect="otp" aria-selected="${ui.mode === 'otp'}">Phone + OTP</button><button type="button" class="${ui.mode === 'form' ? 'on' : ''}" data-connect="form" aria-selected="${ui.mode === 'form'}">Form ID + password</button></div>
          <form id="allen-connect" class="form-stack">
          ${ui.mode === 'otp' ? `<div class="connection-phone"><div class="field"><label for="allen-country">Country</label><select class="select" id="allen-country">${['+91', '+971', '+1', '+44'].map(v => `<option ${ui.country === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div class="field"><label for="allen-phone">Mobile number</label><input class="input" id="allen-phone" value="${esc(ui.phone)}" inputmode="tel" placeholder="10-digit mobile number" ${ui.transactionId ? 'readonly' : ''} required></div></div>${ui.transactionId ? `<div class="field"><label for="allen-otp">Verification code</label><input class="input" id="allen-otp" inputmode="numeric" autocomplete="one-time-code" minlength="4" maxlength="8" placeholder="Enter the code from ALLEN" required></div><button type="button" class="connection-text-button" data-connect="change-number">Use a different number</button>` : ''}` : `<div class="field"><label for="allen-form-id">Form ID</label><input class="input" id="allen-form-id" autocomplete="username" required></div><div class="field"><label for="allen-password">ALLEN password</label><input class="input" type="password" id="allen-password" autocomplete="current-password" required></div>`}
          <button class="btn btn-primary" type="submit" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Please wait…' : ui.mode === 'form' ? 'Connect ALLEN' : ui.transactionId ? 'Verify & connect' : 'Send verification code'}</button></form>` : ''}
          ${s.lastError ? `<p class="connection-error">${esc(s.lastError)}</p>` : ''}
          <p class="connection-private">Passwords and OTPs are never saved. Session tokens are backed up privately to your Supabase account (RLS-protected) so APK updates stay signed in, and are always excluded from JSON exports.</p>
        </div></section>
        <section class="card connection-card"><div class="card-head"><h2>Bring into your library</h2></div><div class="card-body form-stack">
          ${[['tests', 'Tests & results', 'Official marks, ranks and any available cohort data.'], ['schedule', 'Schedule & classes', 'Only new or unedited classes. Your notes and images stay.'], ['notices', 'Notices', 'New messages from your ALLEN inbox.'], ['chapters', 'Study chapters', 'New chapters with a matching subject.']].map(([id, title, note]) => `<label class="switch-row"><span class="txt"><b>${title}</b><small>${note}</small></span><span class="switch"><input type="checkbox" data-group="${id}" ${s.toggles[id] ? 'checked' : ''}><span></span></span></label>`).join('')}
          <div class="connection-rule"><b>Protected from sync. Not locked against you.</b><p>Edit a test once, twice, or as often as you want. ALLEN imports cannot replace it. Recalculated positions need a complete cohort, not just marks or a top-10 leaderboard.</p></div>
          <button type="button" class="btn btn-primary" data-connect="run" ${!s.connected || ui.busy ? 'disabled' : ''}>${ui.busy ? 'Importing…' : 'Import now'}</button>
          <small class="connection-muted">${coverage.length ? 'See endpoint-by-endpoint results below.' : 'No authenticated API coverage has been verified on this device.'}</small>
        </div></section>
        <p class="connection-error" role="alert">${esc(ui.error)}</p>
        <details class="connection-details" ${coverage.length ? 'open' : ''}><summary>API coverage <span>${coverage.filter(r => r.ok).length} / ${coverage.length || totalConfigured} responded</span></summary><p>These are runtime results for your account, not a claim that every private ALLEN API is supported.</p><ul class="connection-coverage">${coverage.map(row => `<li><span class="connection-http ${row.ok ? 'ok' : 'bad'}">${row.status || 'Offline'}</span><div><code>${esc(row.path)}</code><small>${row.group ? `[${esc(row.group)}] ` : ''}${esc(row.message)} · ${row.count} rows received${row.mapped !== undefined ? ` · ${row.mapped} parsed` : ''}</small></div></li>`).join('') || '<li>Connect, then import to verify each endpoint.</li>'}</ul></details>
        <details class="connection-details"><summary>Import history</summary><ul class="connection-history">${s.log.map(row => `<li><time>${esc(when(row.at))}</time><span>${esc(row.text)}</span></li>`).join('') || '<li>No imports yet.</li>'}</ul></details>
        <details class="connection-details" id="allen-diag" ${ui.diagOpen ? 'open' : ''}><summary>Advanced & diagnostics</summary><div class="form-stack">
          <form id="allen-inspect" class="form-stack">
            <div class="field"><label>Quick presets</label><div class="toolbar flush">${PRESETS.map((p, i) => `<button type="button" class="btn btn-ghost btn-sm" data-preset="${i}">${esc(p.label)}</button>`).join('')}</div></div>
            <div class="connection-phone"><div class="field"><label for="allen-method">Method</label><select class="select" id="allen-method">${['GET', 'POST'].map(m => `<option ${ui.method === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div><div class="field"><label for="allen-endpoint">Endpoint path</label><input class="input mono" id="allen-endpoint" value="${esc(ui.endpoint)}"></div></div>
            ${ui.method === 'POST' ? `<div class="field"><label for="allen-body">JSON body</label><textarea class="input mono" id="allen-body" rows="2">${esc(ui.inspectBody)}</textarea></div>` : ''}
            <div class="toolbar flush"><button class="btn btn-ghost" type="submit">Inspect response</button>${ui.response ? '<button type="button" class="btn btn-ghost btn-sm" data-connect="copy-response">Copy response</button>' : ''}</div>
          </form>
          ${ui.response ? `<pre class="connection-response">${esc(ui.response)}</pre>` : ''}
          <details id="allen-manual-wrap" ${ui.manualOpen ? 'open' : ''}><summary>Paste token manually</summary><form id="allen-manual" class="form-stack"><p>Fallback for changes to the sign-in API. Only paste tokens from your own ALLEN account.</p>${[['access', 'x-access-token'], ['refresh', 'x-refresh-token'], ['device', 'x-device-id'], ['session', 'sessionId']].map(([id, title]) => `<div class="field"><label for="allen-${id}">${title}</label><input class="input mono" type="password" id="allen-${id}" ${id === 'access' ? 'required' : ''} autocomplete="off"></div>`).join('')}<button class="btn btn-ghost" type="submit">Verify token & connect</button></form></details>
        </div></details>
      </div>`;
    };
    const run = async fn => {
      if (ui.busy) return;
      ui.error = ''; ui.busy = true; draw();
      try { const res = await fn(); if (res?.error) ui.error = res.error; }
      catch (e) { ui.error = e.message; }
      finally { ui.busy = false; draw(); }
    };
    content.onclick = async e => {
      const presetBtn = e.target.closest('[data-preset]');
      if (presetBtn) { const p = PRESETS[Number(presetBtn.dataset.preset)]; if (p) { ui.diagOpen = true; ui.method = p.method; ui.endpoint = p.path; ui.inspectBody = p.body; draw(); } return; }
      const act = e.target.closest('[data-connect]')?.dataset.connect;
      if (!act) return;
      if (['otp', 'form'].includes(act)) { ui.mode = act; ui.transactionId = ''; ui.error = ''; draw(); }
      if (act === 'change-number') { ui.transactionId = ''; draw(); }
      if (act === 'disconnect' && confirm('Disconnect ALLEN? Imported data and your protected edits are kept.')) { sync.disconnect(); draw(); }
      if (act === 'cloud') await run(async () => { await window.AllenCloud?.sync(); });
      if (act === 'copy-response' && ui.response) {
        let copied = false;
        try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(ui.response); copied = true; } } catch {}
        if (!copied) {
          try { const ta = document.createElement('textarea'); ta.value = ui.response; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); copied = document.execCommand('copy'); ta.remove(); } catch {}
        }
        kit.toast?.(copied ? 'Response copied' : 'Select and copy the box below'); return;
      }
      if (act === 'run') await run(async () => { const res = await sync.run(); if (res.added || res.updated) await kit.reload(); if (!res.ok) ui.error = res.summary || res.reason; });
    };
    if (!content.dataset.allenToggleBound) { content.dataset.allenToggleBound = '1'; content.addEventListener('toggle', e => { if (e.target.id === 'allen-diag') ui.diagOpen = e.target.open; if (e.target.id === 'allen-manual-wrap') ui.manualOpen = e.target.open; }, true); }
    content.onchange = e => { if (e.target.dataset.group) sync.setToggles({ [e.target.dataset.group]: e.target.checked }); if (e.target.id === 'allen-method') { ui.diagOpen = true; ui.method = e.target.value; draw(); } };
    content.onsubmit = async e => {
      e.preventDefault();
      const form = e.target;
      const value = id => form.querySelector(id)?.value.trim() || '';
      // Capture every value before redraw; otherwise the OTP/password inputs would be cleared.
      if (form.id === 'allen-connect') {
        const phone = value('#allen-phone'), country = value('#allen-country'), otp = value('#allen-otp');
        const id = value('#allen-form-id'), password = value('#allen-password');
        if (ui.mode === 'otp') { ui.phone = phone; ui.country = country; }
        await run(async () => {
          if (ui.mode === 'form') return sync.signInForm(id, password);
          if (ui.transactionId) { const res = await sync.verifyOtp(ui.transactionId, otp); if (res.ok) ui.transactionId = ''; return res; }
          const sent = await sync.sendOtp(phone, country); if (sent.transactionId) ui.transactionId = sent.transactionId; return sent;
        });
      }
      if (form.id === 'allen-manual') {
        ui.diagOpen = true; ui.manualOpen = true;
        const values = { token: value('#allen-access'), refresh: value('#allen-refresh'), device: value('#allen-device'), session: value('#allen-session') };
        await run(() => sync.connectManually(values));
      }
      if (form.id === 'allen-inspect') {
        ui.diagOpen = true;
        ui.endpoint = value('#allen-endpoint');
        ui.method = value('#allen-method') || 'GET';
        ui.inspectBody = value('#allen-body');
        await run(async () => { const res = await sync.inspect(ui.endpoint, { method: ui.method, body: ui.method === 'POST' ? ui.inspectBody : undefined }); ui.response = `HTTP ${res.status || 0}\n${res.error || res.body || ''}`; return res; });
      }
    };
    draw();
  };
})();