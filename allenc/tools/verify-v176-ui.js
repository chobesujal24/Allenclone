'use strict';
process.env.TZ ||= 'Asia/Kolkata'; // classes follow Indian time
/* v1.7.6 UI parity checks against a private server.js (throwaway database, local library):
 *  - Home Schedule hides an empty "Tomorrow" when "Day after tomorrow" has classes
 *  - Upcoming test cards are compact (no empty gap above View Syllabus)
 *  - Allie paints sky, header, mascot and composer together within 150 ms of the tap
 *  - Student screens carry no sync / lock / rank-note text, no overflow, no errors or 404s
 * Runs at 390x844 in dark and light. Usage: CHANNEL=chrome node tools/verify-v176-ui.js [shots dir] */
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), crypto = require('crypto');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), OUT = process.argv[2] || process.env.SCREEN_DIR || '';
const PASSWORD = crypto.randomBytes(9).toString('hex');
let pass = 0; const bad = [];
const ok = (name, value, extra) => { if (value) { pass++; console.log('  PASS  ' + name); } else { bad.push(name); console.log('  FAIL  ' + name, extra === undefined ? '' : JSON.stringify(extra)); } };
const delay = ms => new Promise(r => setTimeout(r, ms));
const istDay = (offset = 0) => new Date(Date.now() + 5.5 * 3600e3 + offset * 864e5).toISOString().slice(0, 10);
const FORBIDDEN = /Synced|Syncing|Saved locally|Edited locally|Reconnect needed|ALLEN Sync|Protected from|not an official|cohort/i;

(async () => {
  const port = await new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-v176-'));
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ALLENC_DB: path.join(tmp, 'library.db'), ALLENC_ADMIN_PASSWORD: PASSWORD, SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '', SESSION_SECRET: crypto.randomBytes(24).toString('hex') } });
  const site = `http://127.0.0.1:${port}`;
  let browser;
  try {
    for (let i = 0; i < 80; i++) { if (await fetch(site + '/api/health').then(r => r.ok, () => false)) break; await delay(100); }
    const login = await fetch(site + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }) });
    const cookie = login.headers.get('set-cookie')?.split(';')[0];
    const admin = async (url, method = 'GET', body) => { const r = await fetch(site + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) }); const j = await r.json(); if (!r.ok) throw new Error(`${method} ${url}: ${j.error}`); return j; };

    // Scenario: nothing today or tomorrow, two classes the day after tomorrow, one upcoming test.
    const data = await admin('/api/admin/data');
    const window3 = new Set([istDay(0), istDay(1), istDay(2)]);
    for (const l of data.lectures) if (l.scheduledAt && window3.has(new Date(new Date(l.scheduledAt).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10))) await admin('/api/admin/lectures/' + l.id, 'PUT', { published: false });
    const subject = id => data.subjects.find(s => new RegExp(id, 'i').test(s.name)) || data.subjects[0];
    for (const [title, hh, subj] of [['OFFLINE PHYSICS CLASS', '08:00', 'phys'], ['OFFLINE MATH CLASS', '11:30', 'math']]) {
      await admin('/api/admin/lectures', 'POST', { title, subjectId: subject(subj).id, scheduledAt: new Date(`${istDay(2)}T${hh}:00+05:30`).toISOString(), durationMin: 90, classType: 'offline', published: true, sourceType: 'none', faculty: 'Kota Centre' });
    }
    const ws = JSON.parse(data.settings.workspace);
    const upcoming = { ...ws.testsCatalog.find(t => t.status === 'attempted'), id: 'v176_upcoming', title: 'MAJOR TEST · FULL SYLLABUS', date: istDay(20), dateLabel: '', fullDate: '', status: 'upcoming', resultsOut: false, stripText: '', visible: true };
    await admin('/api/admin/settings', 'POST', { workspace: { testsCatalog: [upcoming, ...ws.testsCatalog] } });

    browser = await chromium.launch({ channel: process.env.CHANNEL || undefined });
    console.log('Browser ' + browser.version());
    for (const theme of ['dark', 'light']) {
      const T = n => `${theme}: ${n}`;
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Kolkata', locale: 'en-IN', serviceWorkers: 'block' });
      await context.addInitScript(t => localStorage.setItem('allenc.theme', t), theme);
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push('page: ' + e.message));
      page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
      page.on('response', r => { if (r.status() >= 400 && r.status() !== 401) errors.push(`${r.status()} ${r.url()}`); });
      const shot = async name => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${theme}-${name}.png`) }); } };
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

      await page.goto(site + '/');
      await page.waitForSelector('#gate-form');
      await page.fill('[name=name]', 'Sujal Chobe'); if (await page.$('[name=code]')) await page.fill('[name=code]', 'ALNC-2026');
      await page.click('#gate-form [type=submit]');
      await page.waitForSelector('.qa-grid'); await page.waitForTimeout(500);

      // Home Schedule
      const sched = await page.evaluate(() => ({
        pills: [...document.querySelectorAll('#schedule-body .seg-btn')].map(b => b.textContent.trim()),
        active: document.querySelector('#schedule-body .seg-btn.active')?.textContent.trim(),
        cards: [...document.querySelectorAll('#schedule-body .sched-card .sched-title')].map(c => c.textContent.trim()),
        text: document.querySelector('#schedule-body')?.innerText || '',
      }));
      ok(T('Home Schedule shows only the populated "Day after tomorrow" pill, already selected'), sched.pills.length === 1 && sched.pills[0] === 'Day after tomorrow' && sched.active === 'Day after tomorrow', sched);
      ok(T('the populated day lists its classes instead of "No classes scheduled tomorrow."'), sched.cards.length === 2 && !/No classes scheduled/i.test(sched.text), sched);
      await page.locator('#schedule-body').scrollIntoViewIfNeeded(); await shot('home-schedule');

      // Upcoming test card
      const card = await page.evaluate(() => {
        const el = document.querySelector('.test-card.upcoming'); if (!el) return null;
        const r = el.getBoundingClientRect(), syl = el.querySelector('.syllabus')?.getBoundingClientRect();
        const content = [...el.querySelectorAll('.test-in > *')].filter(n => !n.classList.contains('syllabus') && !n.classList.contains('grow') && n.getBoundingClientRect().height > 0);
        const above = content.filter(n => !syl || n.getBoundingClientRect().bottom <= syl.top + 1).reduce((m, n) => Math.max(m, n.getBoundingClientRect().bottom), r.top);
        const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
        return { height: r.height, minHeight: 12.6 * root, gap: syl ? syl.top - above : -1, grow: [...el.querySelectorAll('.grow')].map(g => getComputedStyle(g).display), align: getComputedStyle(el.closest('.test-scroll')).alignItems };
      });
      ok(T('Upcoming test card is compact: auto height, min-height 12.6rem, .grow hidden, flex-start row'), card && card.height >= card.minHeight - 1 && card.height <= card.minHeight + 90 && card.grow.every(d => d === 'none') && ['flex-start', 'flow-start'].includes(card.align), card); // Chrome 159 serializes flex-start as flow-start
      ok(T('no giant empty gap above View Syllabus'), card && card.gap >= 0 && card.gap <= 28, card);
      await page.locator('.test-card.upcoming').scrollIntoViewIfNeeded(); await shot('upcoming-test');

      // Allie: first painted frame already has sky, header, mascot and composer at full opacity.
      await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
      await page.evaluate(() => {
        // t0 = when the app receives the tap (capture phase), so the budget measures the app's own
        // switch + paint, not the test driver's input dispatch latency (recorded separately).
        window.__allie = []; const armed = performance.now(); let t0 = armed;
        document.addEventListener('click', () => { t0 = performance.now(); window.__tapLatency = t0 - armed; }, { capture: true, once: true });
        const vis = el => { if (!el) return 0; let o = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? o : 0; };
        const tick = () => {
          const home = document.querySelector('.page:not(.leaving) .allie-home');
          if (home) window.__allie.push({ t: performance.now() - t0, sky: /gradient/.test(getComputedStyle(home).backgroundImage) ? vis(home) : 0, header: vis(home.querySelector('header h1')), mascot: vis(home.querySelector('.allie-mid')), composer: vis(home.querySelector('form, .ask-card, .composer')) });
          if (performance.now() - armed < 900) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await page.tap('.nav-center');
      await page.waitForSelector('.allie-home'); await page.waitForTimeout(950);
      const frames = await page.evaluate(() => window.__allie);
      const inputLatency = Math.round(await page.evaluate(() => window.__tapLatency || 0));
      const first = frames[0] && { ...frames[0], t: Math.round(frames[0].t * 10) / 10, inputLatency };
      console.log(`        Allie first frame (${theme}): ${JSON.stringify(first)}`);
      ok(T('Allie appears within 150 ms of the tap'), first && first.t <= 150, first);
      ok(T('Allie sky, header, mascot and composer are all fully painted in that first frame'), first && ['sky', 'header', 'mascot', 'composer'].every(k => first[k] >= 0.99), first);
      ok(T('status-bar colour follows Allie after paint'), await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content) === (theme === 'light' ? '#58b9ff' : '#1a98e7'));
      await shot('allie');
      await page.tap('.nav-btn[data-go="#/home"], .nav [data-go="#/home"]').catch(() => page.evaluate(() => { location.hash = '#/home'; }));
      await page.waitForSelector('.qa-grid');
      ok(T('leaving Allie restores the page status-bar colour at once'), await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content) !== (theme === 'light' ? '#58b9ff' : '#1a98e7'));

      // Clean student screens
      for (const [label, hash] of [['Home', '#/home'], ['Study', '#/study-home'], ['Allie', '#/doubts'], ['Tests', '#/tests'], ['Test Result', '#/test-result/test_minor_nov30'], ['Break', '#/break'], ['Profile', '#/profile'], ['Settings', '#/settings']]) {
        await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(320);
        const text = await page.innerText('#view');
        const marks = await page.locator('.rank-context, [data-sync], .sync-row, .sync-chip, .lock-badge').count();
        ok(T(`${label} is clean (no sync/lock/rank-note text) and fits 390px`), !FORBIDDEN.test(text) && marks === 0 && await fits(), { match: (text.match(FORBIDDEN) || [])[0], marks });
      }
      ok(T('zero console/page errors and zero failed requests'), errors.length === 0, errors);
      await context.close();
    }
  } finally {
    if (browser) await browser.close();
    server.kill(); await delay(150); fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\n${pass} passed, ${bad.length} failed`);
  if (bad.length) { console.log('failed: ' + bad.join(' | ')); process.exitCode = 1; }
})().catch(e => { console.error('crashed:', e); process.exit(1); });
