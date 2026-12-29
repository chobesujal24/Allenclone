/* Form kit for the owner panel. Every input carries data-p="path.to.value": typing updates the
   draft in place, and sync() writes calculated values back without disturbing the field in use. */
'use strict';
window.AdminForm = (function () {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const get = (o, path) => path.split('.').reduce((v, k) => (v === null || v === undefined ? v : v[k]), o);
  const set = (o, path, value) => { const keys = path.split('.'), last = keys.pop(); keys.reduce((v, k) => v[k], o)[last] = value; };
  const clone = v => JSON.parse(JSON.stringify(v));
  const uid = prefix => `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  const idOf = path => `p-${path.replace(/[^\w]+/g, '-')}`;
  const print = (v, kind) => (kind === 'list' ? (v || []).join(', ') : kind === 'lines' ? (v || []).join('\n') : v ?? '');
  const read = el => {
    const kind = el.dataset.k;
    if (el.type === 'checkbox') return el.checked;
    if (kind === 'num') { const n = Number(el.value); return el.value.trim() === '' || !Number.isFinite(n) ? 0 : n; }
    if (kind === 'list') return el.value.split(',').map(v => v.trim()).filter(Boolean);
    if (kind === 'lines') return el.value.split('\n').map(v => v.trim()).filter(Boolean);
    return el.value;
  };

  const field = (label, path, control, hint) => `<div class="field"><label for="${idOf(path)}">${esc(label)}</label>${control}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  const attrs = (path, o) => `id="${idOf(path)}" data-p="${esc(path)}"${o.kind ? ` data-k="${o.kind}"` : ''}${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.max && o.kind !== 'num' ? ` maxlength="${o.max}"` : ''}`;
  const text = (label, path, value, o = {}) => field(label, path, `<input class="input" type="${o.type || 'text'}" ${attrs(path, o)} value="${esc(print(value, o.kind))}"/>`, o.hint);
  const number = (label, path, value, o = {}) => field(label, path, `<input class="input" type="number" inputmode="decimal" ${attrs(path, { ...o, kind: 'num' })} step="${o.step || 'any'}"${o.min !== undefined ? ` min="${o.min}"` : ''}${o.max !== undefined ? ` max="${o.max}"` : ''} value="${esc(value ?? 0)}"/>`, o.hint);
  const area = (label, path, value, o = {}) => field(label, path, `<textarea class="textarea" rows="${o.rows || 3}" ${attrs(path, o)}>${esc(print(value, o.kind))}</textarea>`, o.hint);
  const select = (label, path, value, options, o = {}) => field(label, path, `<select class="select" ${attrs(path, o)}>${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`, o.hint);
  const toggle = (label, path, value, note = '') => `<label class="switch-row"><span class="txt"><b>${esc(label)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span><span class="switch"><input type="checkbox" data-p="${esc(path)}" ${value ? 'checked' : ''} aria-label="${esc(label)}"/><span></span></span></label>`;
  /** Address box with upload and clear. On Android the button opens the phone's own picker. */
  const file = (label, path, value, o = {}) => {
    const id = idOf(path), image = o.accept !== 'pdf', types = image ? 'image/png,image/jpeg,image/webp,image/gif' : 'application/pdf,image/png,image/jpeg';
    const pick = window.ALLEN_NATIVE ? `<button type="button" class="btn btn-ghost" data-native-pick="${image ? 'image' : 'pdf'}" data-target="${id}">Choose</button>` : `<label class="btn btn-ghost file-btn">Upload<input type="file" accept="${types}" data-target="${id}"/></label>`;
    return field(label, path, `<div class="upload-row">${image ? `<span class="pic" data-pic="${esc(path)}">${value ? `<img src="${esc(value)}" alt=""/>` : ''}</span>` : ''}<input class="input" ${attrs(path, { ph: '/uploads/… or https://…', max: 500, ...o, kind: '' })} value="${esc(value || '')}"/>${pick}<button type="button" class="btn btn-ghost" data-clear="${id}">Clear</button></div>`, o.hint);
  };

  function bind(root, model, changed) {
    root.addEventListener('input', event => {
      const el = event.target.closest('[data-p]');
      if (!el) return;
      const was = get(model(), el.dataset.p);
      set(model(), el.dataset.p, read(el));
      const pic = root.querySelector(`[data-pic="${el.dataset.p}"]`);
      if (pic) pic.innerHTML = /^(https?:\/\/|\/(uploads|assets)\/)/.test(el.value) ? `<img src="${esc(el.value)}" alt=""/>` : '';
      changed(el.dataset.p, el, was);
    });
    root.addEventListener('click', event => {
      const target = event.target.closest('[data-clear]'), input = target && root.querySelector(`#${target.dataset.clear}`);
      if (!input) return;
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  function sync(root, model) {
    root.querySelectorAll('[data-p]').forEach(el => {
      if (el === document.activeElement) return;
      const value = get(model, el.dataset.p);
      if (el.type === 'checkbox') { el.checked = Boolean(value); return; }
      const next = String(print(value, el.dataset.k));
      if (el.value !== next) el.value = next;
    });
  }
  const saveBar = (dirty, label) => `<div class="save-bar ${dirty ? 'on' : ''}" id="save-bar"><span>${dirty ? 'You have unsaved changes' : 'Everything is saved'}</span><button type="button" class="btn btn-ghost" data-do="discard" ${dirty ? '' : 'disabled'}>Discard</button><button type="button" class="btn btn-primary" data-do="save" ${dirty ? '' : 'disabled'}>${esc(label)}</button></div>`;
  function markDirty(root) {
    const bar = root.querySelector('#save-bar');
    if (!bar || bar.classList.contains('on')) return;
    bar.classList.add('on');
    bar.querySelector('span').textContent = 'You have unsaved changes';
    bar.querySelectorAll('button').forEach(b => { b.disabled = false; });
  }
  const move = (list, i, by) => { const j = i + by; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; };
  /** Hands a JSON file to the browser, or to the clipboard inside the Android app. */
  async function download(name, value) {
    const body = JSON.stringify(value, null, 2);
    if (window.ALLEN_NATIVE) {
      if (typeof window.AllenNative.saveDocument === 'function') { const kept = JSON.parse(window.AllenNative.saveDocument(name, body) || '{}'); if (!kept.error) return 'Choose where to save the file'; }
      await navigator.clipboard.writeText(body); return 'Copied to the clipboard';
    }
    const url = URL.createObjectURL(new Blob([body], { type: 'application/json' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return `Saved ${name}`;
  }
  return { esc, get, set, clone, uid, text, number, area, select, toggle, file, bind, sync, saveBar, markDirty, move, download };
})();
