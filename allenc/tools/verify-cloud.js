'use strict';
/* Accounts, first setup and sync in a real browser, at 390×844 in both themes.
 *
 *   npm install --no-save playwright && npx playwright install chromium
 *   node tools/verify-cloud.js
 *
 * It starts server.js and an in-memory Supabase (tests/mock-supabase.js) by itself and leaves your
 * library alone. To use a real test project instead, set VERIFY_SUPABASE_URL, VERIFY_SUPABASE_KEY,
 * VERIFY_OWNER_EMAIL and VERIFY_OWNER_PASSWORD; it creates new accounts there, so do not point it at
 * a project people use. SCREEN_DIR saves screenshots. */
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const APP = path.join(__dirname, '..'), shots = process.env.SCREEN_DIR ? path.resolve(process.env.SCREEN_DIR) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const SUJAL = /Sujal|Chobe|student\.11@|3224|CSJN|1000000001|Neeraj|Shitesh|Daya Shankar|PIONEER|NURTURE/i;
let pass = 0; const fails = [];
const check = (name, ok, extra) => { if (ok) { pass += 1; console.log('  PASS  ' + name); } else { fails.push(name); console.log('  FAIL  ' + name + (extra === undefined ? '' : ' -> ' + JSON.stringify(extra).slice(0, 400))); } };
const freePort = () => new Promise((done) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });

(async () => {
  const real = process.env.VERIFY_SUPABASE_URL, owner = { email: process.env.VERIFY_OWNER_EMAIL || 'sujal@mail.test', password: process.env.VERIFY_OWNER_PASSWORD || 'sujal-pass-1' };
  const mock = real ? null : await require('../tests/mock-supabase')();
  if (mock) { mock.sql.addUser(owner.email, owner.password); mock.sql.claim(owner.email); }
  const cloudUrl = real || mock.url, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-verify-')), port = await freePort(), site = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: APP, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ALLENC_DB: path.join(dir, 'a.db'), SESSION_SECRET: 'verify', SUPABASE_URL: cloudUrl, SUPABASE_PUBLISHABLE_KEY: process.env.VERIFY_SUPABASE_KEY || mock.key, ALLENC_OWNER_EMAIL: '' } });
  for (let i = 0; i < 80; i += 1) { if (await fetch(`${site}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => { setTimeout(r, 100); }); }
  const browser = await chromium.launch({ channel: process.env.CHANNEL || undefined });
  const problems = [];
  /** A device of its own: separate storage, cookies and cache. */
  async function device(theme, name) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await context.addInitScript((t) => { try { if (!localStorage.getItem('allenc.theme')) localStorage.setItem('allenc.theme', t); } catch { /* not ready */ } }, theme);
    const page = await context.newPage();
    // Poll with CDP evaluation: waitForFunction uses eval, which the shipped CSP correctly forbids.
    page.waitForCondition = async (predicate, arg = null, options = {}) => {
      const deadline = Date.now() + (options.timeout || 15000);
      while (Date.now() < deadline) {
        try { if (await page.evaluate(predicate, arg)) return; } catch { /* wait for replacement DOM */ }
        await page.waitForTimeout(80);
      }
      throw new Error('Timed out waiting for browser condition: ' + String(predicate));
    };

    page.on('console', (m) => { if (m.type() === 'error' && !page.expectErrors) problems.push(`${name}: ${m.text()} ${m.location().url}`); });
    page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
    page.on('response', (r) => { if (r.status() === 404 && !page.expectErrors) problems.push(`${name}: 404 ${r.url()}`); });
    page.on('dialog', (d) => d.accept());
    page.look = async (label) => {
      const wide = await page.evaluate(() => { const w = document.documentElement.clientWidth; return document.documentElement.scrollWidth > w + 1 ? [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 2 && getComputedStyle(e).position !== 'fixed').slice(0, 3).map((e) => `${e.tagName}.${e.className}`) : null; });
      check(`${theme}: ${label} fits the screen`, !wide, wide);
      if (shots) await page.screenshot({ path: path.join(shots, `${theme}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`) });
    };
    page.go = async (hash) => { await page.evaluate((h) => { window.StudyApp.closeSheet(); location.hash = h; }, hash); await page.waitForTimeout(420); };
    page.synced = () => page.waitForCondition(() => window.AllenCloud.status().state === 'synced', null, { timeout: 15000 });
    page.saved = async () => { await page.evaluate(() => window.AllenCloud.sync()); await page.evaluate(() => window.AllenCloud.filesDone()); };
    return page;
  }
  const signIn = async (page, login, password, email) => {
    await page.fill('[name=login]', login);
    if (email && await page.isVisible('[name=email]')) await page.fill('[name=email]', email);
    await page.fill('[name=password]', password); await page.click('#account-form [type=submit]'); await page.waitForSelector('.qa-grid', { timeout: 20000 });
  };

  for (const theme of ['dark', 'light']) {
    console.log(`\n${theme} mode, 390×844`);
    const one = await device(theme, `${theme} phone`);
    await one.goto(site); await one.waitForSelector('#account-form'); await one.waitForTimeout(700);
    check(`${theme}: the login screen uses the chosen theme`, await one.evaluate(() => document.documentElement.dataset.theme) === theme);
    await one.look('sign in');
    await one.click('[data-acct=code]'); await one.look('sign in with code');
    one.expectErrors = true;
    await one.fill('[name=email]', owner.email); await one.fill('[name=password]', 'not-the-password'); await one.click('#account-form [type=submit]'); await one.waitForCondition(() => document.querySelector('.gate .error').textContent);
    check(`${theme}: ALNC-2026 refuses a wrong password`, /incorrect/i.test(await one.textContent('.gate .error')));
    one.expectErrors = false;
    await one.fill('[name=password]', owner.password); await one.click('#account-form [type=submit]'); await one.waitForSelector('.qa-grid', { timeout: 20000 });
    check(`${theme}: ALNC-2026 opens Home with the whole library`, await one.evaluate(() => { const s = window.StudyApp.state; return s.ui.name === 'Sujal Chobe' && s.ui.testsCatalog.length === 5 && s.content.chapters.length === 60; }));
    await one.waitForTimeout(600); await one.look('sujal home');
    await one.go('#/profile'); check(`${theme}: Profile shows Sujal Chobe and no sync status`, /Sujal Chobe/.test(await one.textContent('#view')) && await one.locator('[data-sync]').count() === 0); await one.look('sujal profile');
    await one.go('#/personal-details'); check(`${theme}: his batches are there`, /CSJN-36-CSJNS-MMB-1/.test(await one.textContent('#view')));
    await one.go('#/settings'); await one.look('settings with account');
    await one.click('[data-action=admin]'); await one.waitForSelector('.sidebar');
    check(`${theme}: Admin Panel opens without a second password`, await one.locator('#login-form').count() === 0); await one.waitForTimeout(400); await one.look('admin overview');
    await one.click('.side-btn[data-act=logout]'); await one.waitForSelector('#account-form');
    check(`${theme}: signing out returns to the login screen with nothing left of Sujal`, !SUJAL.test(await one.textContent('body')));

    const email = `riya.${theme}.${Date.now()}@mail.test`, password = 'riya-pass-1';
    await one.click('[data-acct=up]'); await one.waitForTimeout(300); await one.look('create account');
    await one.click('#account-form [type=submit]'); check(`${theme}: an empty form is explained`, /every box/.test(await one.textContent('.gate .error')));
    await one.fill('[name=name]', 'Riya Sen'); await one.fill('[name=email]', email); await one.fill('[name=password]', password); await one.selectOption('[name=course]', { label: '12th · MHT-CET' });
    await one.click('#account-form [type=submit]'); await one.waitForSelector('.qa-grid', { timeout: 20000 }); await one.waitForTimeout(500);
    check(`${theme}: a new account is greeted with the two ways to set up`, /Quick fill/.test(await one.textContent('#sheet')) && /Import JSON/.test(await one.textContent('#sheet'))); await one.look('welcome');
    await one.click('#sheet .secondary'); await one.waitForTimeout(300); await one.look('new home');
    let leak = '';
    for (const page of ['home', 'study', 'tests', 'break', 'profile', 'personal-details', 'noticeboard', 'practice', 'your-tests', 'pyq', 'planner', 'doubts', 'settings']) { await one.go(`#/${page}`); if (SUJAL.test(await one.textContent('body'))) leak += `${page} `; if (['study', 'tests', 'break', 'personal-details', 'practice', 'noticeboard'].includes(page)) await one.look(`new ${page}`); }
    check(`${theme}: 13 screens of the new account show nothing of Sujal`, leak === '', leak);

    await one.go('#/home'); await one.click('.setup-card [data-action=setup-import]'); await one.waitForSelector('.setup'); await one.waitForTimeout(300); await one.look('setup import');
    const [download] = await Promise.all([one.waitForEvent('download'), one.click('[data-do=sample]')]), file = path.join(dir, `${theme}.json`);
    const template = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    check(`${theme}: the sample template downloads and documents itself`, download.suggestedFilename() === 'allenclone-template.json' && template._readme.length > 3 && !SUJAL.test(JSON.stringify(template)));
    template.settings.workspace.personalDetails.batches[0].batchName = 'RIYA-BATCH-7'; template.settings.workspace.name = 'Riya Sen'; fs.writeFileSync(file, JSON.stringify(template));
    await one.setInputFiles('#setup-file', file); await one.waitForSelector('.import-report'); check(`${theme}: the file is summarised first`, /Ready to import/.test(await one.textContent('.import-report'))); await one.look('import summary');
    await one.click('[data-do=import]'); await one.waitForSelector('.import-report.done', { timeout: 15000 }); check(`${theme}: Import JSON says what it brought in`, /3 subjects/.test(await one.textContent('.import-report.done'))); await one.waitForTimeout(300); await one.look('import done');

    await one.click('.seg-tabs [data-id=fill]'); await one.fill('[data-p="phone"]', '+91 90000 12345'); await one.fill('[data-p="mentor.mentorName"]', 'Asha Rao');
    await one.click('[data-do=add-test]'); await one.fill('[data-p="tests.2.title"]', 'MAJOR TEST'); await one.selectOption('[data-p="tests.2.status"]', 'attempted'); await one.fill('[data-p="tests.2.score"]', '210'); await one.fill('[data-p="tests.2.rank"]', '4'); await one.fill('[data-p="tests.2.total"]', '90');
    await one.evaluate(() => window.scrollTo(0, 0)); await one.waitForTimeout(200); await one.look('quick fill top');
    await one.locator('[data-p="timetable.0.start"]').scrollIntoViewIfNeeded(); await one.look('quick fill timetable');
    await one.click('.save-bar [data-do=save]'); await one.waitForSelector('.import-report.done'); check(`${theme}: Quick fill saves in one go`, /3 tests/.test(await one.textContent('.import-report.done')), await one.textContent('.import-report.done'));

    await one.click('.side-btn[data-tab=tests]'); await one.waitForSelector('.test-row'); await one.locator('.test-row').first().locator('[data-p$=".title"], [data-p$=".date"]').first().waitFor();
    await one.locator('.test-row', { hasText: 'MAJOR TEST' }).locator('[data-p$=".score"]').fill('222'); await one.click('.save-bar [data-do=save]'); await one.waitForCondition(() => /saved/i.test(document.getElementById('toast').textContent));
    await one.click('.side-btn[data-tab=schedule]'); await one.waitForSelector('.week-days'); await one.look('admin schedule');
    await one.click('[data-p="table.0.faculty"]'); await one.fill('[data-p="table.0.faculty"]', 'Dr. Meera Joshi'); await one.click('.save-bar [data-do=save]'); await one.waitForCondition(() => /Timetable saved/.test(document.getElementById('toast').textContent));
    await one.click('.side-btn[data-tab=lectures]'); await one.waitForSelector('[data-lecture-row]');
    const card = one.locator('[data-lecture-row]').first(), id = await card.getAttribute('data-lecture-row');
    check(`${theme}: every lecture card has its own Upload image button`, await one.locator('.image-tools input[type=file]').count() === await one.locator('[data-lecture-row]').count());
    await one.fill('#lecture-search', 'motion in a straight'); await one.waitForTimeout(200); await one.look('admin lecture cards');
    const target = await one.locator('[data-lecture-row]').first().getAttribute('data-lecture-row');
    await one.locator('[data-lecture-image]').first().setInputFiles(path.join(APP, 'public/assets/img/icon-192.png')); await one.waitForCondition(() => /image updated/i.test(document.getElementById('toast').textContent));
    const picture = await one.locator(`[data-lecture-row="${target}"] .thumb-mini img`).getAttribute('src');
    check(`${theme}: one tap uploads and saves the picture`, /^\/uploads\/.+\.png$/.test(picture) && await one.evaluate((u) => fetch(u).then((r) => r.ok), picture), [id, picture]); await one.waitForTimeout(300); await one.look('admin lecture card with image');
    await one.click('.side-btn[data-tab=settings]'); await one.waitForSelector('#pin-form'); await one.look('admin account settings');
    await one.saved();

    const two = await device(theme, `${theme} second device`);
    await two.goto(site); await two.waitForSelector('#account-form'); await signIn(two, email, password); await two.saved(); await two.waitForTimeout(400);
    const seen = () => two.evaluate((t) => { const s = window.StudyApp.state, u = s.ui; return { name: u.name, phone: u.phone, mentor: u.wellbeing.mentorName, batch: u.personalDetails.batches[0]?.batchName, major: u.testsCatalog.find((x) => x.title === 'MAJOR TEST')?.score, teacher: u.timetable[0]?.faculty, image: s.content.lectures.find((l) => l.id === t)?.thumbnail, code: s.session.account.code }; }, target);
    const good = (x) => x.name === 'Riya Sen' && x.phone === '+91 90000 12345' && x.mentor === 'Asha Rao' && x.batch === 'RIYA-BATCH-7' && x.major === 222 && x.teacher === 'Dr. Meera Joshi' && x.image === picture;
    const first = await seen(); check(`${theme}: a second device shows every edit`, good(first), first);
    check(`${theme}: the picture opens there too`, await two.evaluate((u) => fetch(u).then((r) => r.ok), picture));
    await two.reload(); await two.waitForSelector('.qa-grid'); check(`${theme}: and still does after a reload`, good(await seen())); await two.waitForTimeout(500); await two.look('second device home');
    // A finger pulls Home down on the second device after an edit on the first.
    await one.evaluate(async () => { await fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json', ...window.AllenCloud.headers() }, body: JSON.stringify({ workspace: { goal: 66 } }) }); await window.AllenCloud.sync(); });
    await two.evaluate(() => window.scrollTo(0, 0));
    const finger = await two.context().newCDPSession(two), touch = (type, y) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 60, y }] });
    await touch('touchStart', 330); for (let y = 350; y <= 560; y += 15) { await touch('touchMove', y); await two.waitForTimeout(12); } await touch('touchEnd');
    await two.waitForCondition(() => /66Qs/.test(document.querySelector('.hero')?.textContent), null, { timeout: 8000 }).catch(() => {});
    check(`${theme}: pulling down brings in the other device’s edit`, /Practice 66Qs/.test(await two.textContent('.hero')), await two.textContent('.hero'));
    await two.go('#/break'); await two.look('second device break'); await two.click('[data-action=wb-help]'); await two.waitForTimeout(350); check(`${theme}: Professional help offers real numbers`, await two.locator('#sheet a[href^="tel:"]').count() === 2); await two.look('professional help'); await two.evaluate(() => window.StudyApp.closeSheet()); await two.go('#/tests'); await two.look('second device tests');

    two.expectErrors = true; await two.context().route(`${cloudUrl}/**`, (route) => route.abort());
    await two.evaluate(() => window.StudyApp.post('/api/admin/settings', { workspace: { goal: 88 } })); await two.evaluate(() => window.AllenCloud.sync()); await two.go('#/profile');
    check(`${theme}: offline edits are saved with a clear status`, await two.evaluate(() => window.AllenCloud.status().text === 'Offline — saved locally, will sync when online') && await two.evaluate(() => window.StudyApp.api('/api/content').then((c) => JSON.parse(c.settings.workspace).goal)) === 88); await two.look('offline status');
    await two.context().unroute(`${cloudUrl}/**`); two.expectErrors = false; await two.saved(); await one.saved();
    check(`${theme}: and arrive on the first device once online`, await one.evaluate(() => fetch('/api/content', { headers: window.AllenCloud.headers() }).then((r) => r.json()).then((c) => JSON.parse(c.settings.workspace).goal)) === 88);
    await one.context().close(); await two.context().close();
  }
  check('no console errors and no 404s', !problems.length, problems.slice(0, 6));
  console.log(`\n${pass} passed, ${fails.length} failed`); if (fails.length) console.log('failed: ' + fails.join('\n        '));
  await browser.close(); server.kill(); if (mock) await mock.close(); fs.rmSync(dir, { recursive: true, force: true });
  process.exit(fails.length ? 1 : 0);
})().catch((error) => { console.error('crashed:', error); process.exit(1); });
