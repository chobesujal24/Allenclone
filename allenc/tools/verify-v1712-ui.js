'use strict';
process.env.TZ ||= 'Asia/Kolkata';
/* v1.7.12 checks in a real browser against a private server.js, a scripted ALLEN and a local AI provider:
 *  - Upcoming test cards: strip, Test Window line and full-width View Syllabus on Home and Your tests
 *  - View Syllabus: loading screen, cancel, PDF, text answer, failure, offline and disconnected
 *  - Admin → Allie AI: saved keys, fallback routes, the answering route and the per-key check
 * Usage: CHANNEL=chrome node tools/verify-v1712-ui.js [shots dir] */
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), http = require('http');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), OUT = process.argv[2] || process.env.SCREEN_DIR || '';
let pass = 0; const bad = [];
const ok = (name, value, extra) => { if (value) { pass++; console.log('  PASS  ' + name); } else { bad.push(name); console.log('  FAIL  ' + name, extra === undefined ? '' : JSON.stringify(extra)); } };
const delay = ms => new Promise(r => setTimeout(r, ms));
const day = n => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const PDF = 'https://allen-content.s3.ap-south-1.amazonaws.com/t/syllabus.pdf?X-Amz-Expires=900&X-Amz-Signature=abc';

(async () => {
  const port = await new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-v1712-')), site = `http://127.0.0.1:${port}`;
  const ai = http.createServer(async (q, r) => { for await (const _ of q); const limited = /key-one/.test(q.headers.authorization); r.writeHead(limited ? 429 : 200, { 'Content-Type': 'application/json', 'retry-after': '90' }); r.end(JSON.stringify(limited ? { error: { message: 'Rate limit reached for this key.' } } : { model: 'openai/gpt-oss-120b', choices: [{ message: { content: 'Force equals mass times acceleration.' } }] })); });
  await new Promise(r => ai.listen(0, '127.0.0.1', r)); const AI = `http://127.0.0.1:${ai.address().port}/v1`;
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ALLENC_DB: path.join(tmp, 'library.db'), ALLENC_ADMIN_PASSWORD: 'check-password', SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '', SESSION_SECRET: 'v1712' } });
  let browser;
  try {
    for (let i = 0; i < 80; i++) { if (await fetch(site + '/api/health').then(r => r.ok, () => false)) break; await delay(100); }
    const login = await fetch(site + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'check-password' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const admin = async (url, body) => (await fetch(site + url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
    const ws = JSON.parse((await admin('/api/admin/data')).settings.workspace);
    const test = (id, more) => ({ id, sourceId: id, title: 'MINOR TEST', date: day(12), durationMin: 180, mode: 'Offline', status: 'upcoming', resultsOut: false, visible: true, syllabus: 'Physics: Saved chapter', ...more });
    await admin('/api/admin/settings', { workspace: { testsCatalog: [test('T-PDF', { testWindow: '3:30 PM-4:00 PM', subtitle: 'Test Window 3:30 PM-4:00 PM' }), test('T-TEXT', { title: 'MAJOR TEST', date: day(25), mode: 'Online' }), ...ws.testsCatalog] } });
    browser = await chromium.launch({ channel: process.env.CHANNEL || undefined });
    console.log('Browser ' + browser.version());
    for (const theme of ['dark', 'light']) {
      const T = n => `${theme}: ${n}`;
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Kolkata', locale: 'en-IN', serviceWorkers: 'block' });
      await context.addInitScript(t => localStorage.setItem('allenc.theme', t), theme);
      const page = await context.newPage(), errors = [], calls = []; let mode = 'ok', hold = 0;
      page.on('pageerror', e => errors.push(e.message));
      page.on('response', r => { if (r.status() >= 400 && r.status() !== 401) errors.push(`${r.status()} ${r.url()}`); });
      await context.route('https://allen-content.s3.ap-south-1.amazonaws.com/**', r => r.fulfill({ contentType: 'text/html', body: 'pdf' }));
      await page.route('**/api/admin/allen/request', async r => {
        const q = JSON.parse(r.request().postData()); if (!/syllabus/.test(q.url)) return r.fulfill({ json: { status: 200, body: '{"data":[]}', headers: {} } });
        calls.push(q); await delay(hold);
        const body = /T-TEXT/.test(q.url) ? { data: [{ subject: 'Physics', topics: ['Optics', 'Waves'] }, { subject: 'Maths', chapters: ['Limits'] }] } : { data: { action: { data: { uri: PDF } } } };
        await r.fulfill({ json: mode === 'ok' ? { status: 200, body: JSON.stringify(body), headers: {} } : { status: 500, body: '{"message":"down"}', headers: {} } }).catch(() => {});
      });
      const shot = async name => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, `${theme}-${name}.png`) }); } };
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
      await page.goto(site + '/'); await page.waitForSelector('#gate-form'); await page.fill('[name=name]', 'Sujal Chobe'); if (await page.$('[name=code]')) await page.fill('[name=code]', 'ALNC-2026');
      await page.click('#gate-form [type=submit]'); await page.waitForSelector('.qa-grid');

      const card = page.locator('.test-card.upcoming').first();
      await page.evaluate(() => { location.hash = '#/home'; }); await page.locator('[data-action=home-test-tab][data-tab=upcoming]').first().click(); await card.scrollIntoViewIfNeeded(); await delay(500);
      const facts = el => { const q = s => el.querySelector(s), box = n => n.getBoundingClientRect(), b = q('.syllabus'); return { text: el.innerText.replace(/\s+/g, ' '), strip: q('.strip')?.textContent, stripTop: Math.abs(box(q('.strip')).top - box(el).top) < 2 && box(q('.strip')).width >= box(el).width - 2, wide: box(b).width >= box(el).width * .84, round: parseFloat(getComputedStyle(b).borderTopLeftRadius) >= box(b).height / 2, border: getComputedStyle(b).borderTopColor === getComputedStyle(b).color, last: box(b).bottom <= box(el).bottom && box(b).top > box(q('.test-meta')).bottom, tall: box(b).height }; };
      let f = await card.evaluate(facts);
      ok(T('Home card: strip across the top, title, date, length, mode and Test Window'), f.strip === 'UPCOMING TEST' && f.stripTop && /MINOR TEST/.test(f.text) && /180 Min Offline Test Window 3:30 PM-4:00 PM View Syllabus/.test(f.text), f);
      ok(T('Home card: full-width outlined View Syllabus pill at the bottom'), f.wide && f.round && f.border && f.last && f.tall >= 38, f);
      await shot('home-upcoming');
      await page.evaluate(() => { location.hash = '#/your-tests'; }); await page.waitForSelector('.test-list .test-card.upcoming'); await delay(400);
      f = await page.locator('.test-list .test-card.upcoming').first().evaluate(facts);
      ok(T('Your tests uses the same card'), f.strip === 'UPCOMING TEST' && f.stripTop && f.wide && f.last && await fits(), f);
      ok(T('a card without a window has no empty line'), await page.locator('.test-list .test-card.upcoming').nth(1).locator('.test-window').count() === 0);
      await shot('your-tests');

      const view = id => page.locator(`.test-list [data-action=test-syllabus][data-id=${id}]`), sheet = page.locator('#sheet');
      await view('T-PDF').click();
      ok(T('disconnected: the saved syllabus opens and ALLEN is not asked'), /Saved chapter/.test(await sheet.innerText()) && !calls.length); await sheet.locator('[data-action=close]').click();
      await page.evaluate(() => { for (const [k, v] of [['token', 'tok'], ['sessionId', 'sess-1']]) localStorage.setItem(`allen.auth.local.${k}`, JSON.stringify(v)); });
      ok(T('the page sees the ALLEN connection'), await page.evaluate(() => AllenSync.status().connected));
      hold = 900; const popup = context.waitForEvent('page'); await view('T-PDF').click();
      await page.waitForSelector('.syl-load'); await delay(300); await shot('syllabus-loading');
      const load = await page.locator('.syl-load').evaluate(el => ({ text: el.innerText, full: el.getBoundingClientRect().height >= innerHeight - 1, focus: el.contains(document.activeElement) }));
      ok(T('a loading screen names the test and can be cancelled'), /Opening syllabus/.test(load.text) && /MINOR TEST/.test(load.text) && /Cancel/.test(load.text) && load.full && load.focus, load);
      const tab = await popup; ok(T('the signed PDF opens and the loading screen leaves'), tab.url() === PDF && await page.waitForSelector('.syl-load', { state: 'detached', timeout: 2000 }).then(() => true)); await tab.close();
      ok(T('the request carries the ALLEN session'), calls[0].method === 'POST' && calls[0].headers['x-session-id'] === 'sess-1' && /\/tests\/T-PDF\/syllabus/.test(calls[0].url), calls[0]);
      await page.evaluate(() => { window.__open = window.open; window.open = () => null; }); hold = 0; await view('T-PDF').click(); await sheet.locator('.syl-open').waitFor();
      await delay(450); ok(T('when the browser blocks the new tab, a real link is offered'), await sheet.locator('.syl-open').getAttribute('href') === PDF); await shot('syllabus-link'); await sheet.locator('[data-action=close]').click(); await page.evaluate(() => { window.open = window.__open; });
      await view('T-TEXT').click(); await sheet.locator('h3').first().waitFor();
      ok(T('a text answer is shown in the sheet'), /Physics[\s\S]*Optics, Waves[\s\S]*Maths[\s\S]*Limits/.test(await sheet.innerText())); await sheet.locator('[data-action=close]').click();
      hold = 600; const before = context.pages().length; await view('T-PDF').click(); await page.waitForSelector('.syl-load'); await view('T-PDF').evaluate(b => b.click()); const asked = calls.length; await page.click('.syl-load button'); await delay(900);
      ok(T('cancel stops it: nothing opens later, and a double tap asked once'), context.pages().length === before && !(await page.$('.syl-load')) && calls.length === asked && !(await sheet.evaluate(s => s.open)));
      mode = 'down'; hold = 0; await view('T-PDF').click(); await sheet.locator('.syl-note').waitFor(); await delay(450);
      ok(T('when ALLEN fails, the saved syllabus opens and says so'), /Couldn’t reach ALLEN/.test(await sheet.innerText()) && /Saved chapter/.test(await sheet.innerText())); await shot('syllabus-fallback'); await sheet.locator('[data-action=close]').click(); mode = 'ok';
      const n = calls.length; await context.setOffline(true); await view('T-PDF').click();
      ok(T('offline: the saved syllabus opens at once'), /Saved chapter/.test(await sheet.innerText()) && calls.length === n); await context.setOffline(false);
      ok(T('no script errors or failed files'), !errors.length, errors);
      await context.close();

      // Admin, at desktop and phone width
      const room = await browser.newContext({ viewport: { width: 1180, height: 900 }, serviceWorkers: 'block' });
      await room.addInitScript(t => localStorage.setItem('allenc.theme', t), theme); await room.addCookies([{ name: cookie.split('=')[0], value: cookie.slice(cookie.indexOf('=') + 1), url: site }]);
      const p = await room.newPage(), wrong = []; p.on('pageerror', e => wrong.push(e.message));
      await admin('/api/admin/allie', { provider: 'custom', baseUrl: AI, model: 'qwen/qwen3.8-27b', apiKey: 'key-one-1111', fallbacks: [] });
      const snap = async (name, el) => { if (OUT) await el.screenshot({ path: path.join(OUT, `${theme}-${name}.png`) }); };
      await p.goto(site + '/admin.html'); await p.waitForLoadState('networkidle'); await p.locator('.side-btn[data-tab=allie]').click(); await p.waitForSelector('#allie-form');
      await p.click('[data-route=add]'); const route = p.locator('.route-card').last();
      await route.locator('[data-route-preset]').selectOption('groq-oss');
      ok(T('Admin: a preset fills a new fallback route'), await route.locator('[data-f=model]').inputValue() === 'openai/gpt-oss-120b' && /api\.groq\.com/.test(await route.locator('[data-f=baseUrl]').inputValue()));
      await route.locator('[data-f=baseUrl]').fill(AI); await route.locator('[data-f=addKeys]').fill('key-two-2222\nkey-three-3333');
      await p.click('[data-route=add]'); await p.locator('.route-card').last().locator('[data-route-preset]').selectOption('free');
      ok(T('Admin: adding another route keeps what was typed'), await p.locator('.route-card').first().locator('[data-f=addKeys]').inputValue() === 'key-two-2222\nkey-three-3333');
      await p.locator('.route-card').last().locator('[data-route=del]').click();
      await p.click('#allie-form [type=submit]'); await p.locator('.route-card .key-chip, .route-card').first().waitFor(); await delay(300);
      const saved = (await admin('/api/admin/allie')).config;
      ok(T('Admin: the route and both keys are saved, shown only as hints'), saved.fallbacks.length === 1 && saved.fallbacks[0].keyHints.length === 2 && !/key-(one|two|three)/.test(await p.content()), saved.fallbacks);
      await p.click('#allie-test'); await p.waitForFunction(() => /Connected|failed/.test(document.querySelector('#allie-test-out').textContent)); await delay(300);
      const said = await p.locator('#allie-test-out').innerText();
      ok(T('Admin: the test names the answering route and why the first was skipped'), /Connected · Fallback 1/.test(said) && /Primary/.test(said) && /Rate limited, resting/.test(said), said);
      ok(T('Admin: the route list shows the resting key'), /Rate limited · /.test(await p.locator('.route-row').first().innerText()) && /Ready/.test(await p.locator('.route-card').innerText()));
      await p.click('#allie-check'); await p.waitForSelector('.route-report .route-pill'); await delay(300);
      ok(T('Admin: every key is checked separately'), await p.locator('.route-report li').count() === 3 && await p.locator('.route-report .ok').count() === 2);
      await p.locator('.route-card summary').first().click(); await p.locator('.route-card .key-chip').first().click();
      await snap('admin-routes', p.locator('#allie-form'));
      await p.click('#allie-form [type=submit]'); await delay(500);
      ok(T('Admin: one key can be removed without the other'), (await admin('/api/admin/allie')).config.fallbacks[0].keyHints.join().endsWith('3333') && (await admin('/api/admin/allie')).config.fallbacks[0].keyHints.length === 1);
      await p.setViewportSize({ width: 390, height: 844 }); await delay(300); await p.locator('.route-card').first().evaluate(d => { d.open = true; });
      ok(T('Admin: the routes fit a phone'), await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('#allie-routes *')].every(e => e.getBoundingClientRect().right <= innerWidth + 1)));
      await snap('admin-routes-phone', p.locator('#allie-routes'));
      ok(T('Admin: no script errors'), !wrong.length, wrong); await room.close();
    }
  } catch (e) { bad.push('crashed'); console.error(e); } finally { await browser?.close(); server.kill(); ai.close(); ai.closeAllConnections(); await delay(100); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(`\n${pass} passed, ${bad.length} failed`); process.exitCode = bad.length ? 1 : 0;
})();
