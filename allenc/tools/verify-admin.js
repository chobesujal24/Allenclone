'use strict';
process.env.TZ ||= 'Asia/Kolkata'; // classes follow Indian time
/* Edits the app through the owner panel, then checks the student app shows the change.
 * Works against any host:  PREVIEW_BASE=http://localhost:3000 node tools/verify-admin.js [shots dir]
 * Set ADMIN_WIDTH=390 to use the panel at phone size.
 * It changes and restores data, so use a test database. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), os = require('os'), net = require('net'), crypto = require('crypto');
const { spawn } = require('child_process');
// Without PREVIEW_BASE it starts its own server.js on a free port with a throwaway database.
let BASE = process.env.PREVIEW_BASE || '', PASSWORD = process.env.ADMIN_PASSWORD || 'allen2026', server = null, scratch = '';
const OUT = process.argv[2] || '';
async function selfHost() {
  if (BASE) return;
  const port = await new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-admin-')); PASSWORD = crypto.randomBytes(12).toString('hex'); BASE = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '', HOST: '127.0.0.1', PORT: String(port), ALLENC_ADMIN_PASSWORD: PASSWORD, ALLENC_DB: path.join(scratch, 'library.db'), SESSION_SECRET: crypto.randomBytes(32).toString('hex') } });
  for (let i = 0; i < 80; i++) { if (await fetch(BASE + '/api/health').then(r => r.ok, () => false)) return; await new Promise(r => setTimeout(r, 100)); }
  throw new Error('server.js did not start');
}
let pass = 0; const bad = [];
const ok = (name, value, extra) => { if (value) { pass += 1; console.log('  PASS  ' + name); } else { bad.push(name); console.log('  FAIL  ' + name, extra === undefined ? '' : JSON.stringify(extra)); } };
if (OUT) fs.mkdirSync(OUT, { recursive: true });
(async () => {
  await selfHost();
  const browser = await chromium.launch({ channel: process.env.CHANNEL || undefined }), errors = [];
  const open = async viewport => {
    const c = await browser.newContext({ viewport, serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', locale: 'en-IN', deviceScaleFactor: 2 }), p = await c.newPage();
    p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
    p.on('response', r => { if (r.status() >= 400 && r.status() !== 401) errors.push(`${r.status()} ${r.url()}`); });
    return p;
  };
  const a = await open({ width: Number(process.env.ADMIN_WIDTH || 1280), height: 900 }), s = await open({ width: 390, height: 844 });
  const shot = (p, name) => OUT && p.screenshot({ path: `${OUT}/${name}.png` });
  const student = async (hash, wait = 700) => { await s.goto(`${BASE}/?r=${Math.random()}${hash}`); await s.waitForSelector('.page,.gate form'); if (await s.$('.gate form')) { await s.fill('[name=name]', 'Sujal Chobe'); if (await s.$('[name=code]')) await s.fill('[name=code]', 'ALNC-2026'); await s.click('.gate [type=submit]'); await s.waitForSelector('.page'); } await s.waitForTimeout(wait); return s.evaluate(() => document.querySelector('#view').innerText); };
  const api = (p, url) => p.evaluate(u => fetch(u).then(r => r.json()), url);
  const catalog = async () => JSON.parse((await api(s, '/api/content')).settings.workspace);
  const tab = async id => { await a.click(`.side-btn[data-tab=${id}]`); await a.waitForTimeout(250); };
  const act = async (sel, wait = 200) => { await a.locator(sel).first().click(); await a.waitForTimeout(wait); };
  const save = async () => { await a.click('.save-bar [data-do=save]'); await a.locator('.save-bar.on').waitFor({ state: 'hidden' }); await a.waitForTimeout(250); };
  const field = (label, scope = '.mod') => a.locator(`${scope} .field`).filter({ has: a.locator(`label:text-is("${label}")`) }).locator('input,select,textarea').first();

  await a.goto(`${BASE}/admin`); await a.fill('#password', PASSWORD); await a.click('[type=submit]'); await a.waitForSelector('.sidebar');
  await student('#/home');
  const original = await catalog();

  console.log('Tests and ranks');
  await tab('tests');
  ok('all existing tests are listed', await a.locator('.test-row').count() === original.testsCatalog.length);
  const done = a.locator('.test-row').filter({ hasText: '30 Nov' });
  ok('30 Nov keeps its marks and rank', await done.locator('input[data-p$=".score"]').inputValue() === '2' && await done.locator('input[data-p$="ranks.0.rank"]').inputValue() === '212');
  await done.locator('[data-do=open]').click(); await act('[data-do=pane][data-id=ranks]');
  await act('input[name=rank-status][value=calculating]'); ok('preview shows the message', (await a.textContent('#preview')).includes('Rank is being calculated'));
  await shot(a, 'admin-rank'); await save();
  let text = await student('#/test-result/test_minor_nov30'); await shot(s, 'rank-calculating');
  ok('student sees only "Rank is being calculated"', text.includes('Rank is being calculated') && !/\b212\b|Percentile|Rank 183/.test(text), text.slice(0, 400));
  ok('marks are still shown', text.includes('2') && text.includes('300') && text.includes('Class average : 40'));
  const sent = (await catalog()).testsCatalog.find(t => t.id === 'test_minor_nov30');
  ok('hidden ranks are not sent to the student', sent.ranks.every(r => !r.rank) && sent.subjects.every(x => !x.rank) && !sent.leaderboard.length);
  await act('input[name=rank-status][value=published]');
  await field('Rank').fill('180'); ok('percentile is worked out', await field('Percentile').inputValue() === '18.26', await field('Percentile').inputValue());
  await act('[data-do=pane][data-id=subjects]'); await field('Correct').fill('10');
  ok('marks and accuracy follow the counts', await field('Marks scored').inputValue() === '33' && await field('Answered correctly (%)').inputValue() === '30', [await field('Marks scored').inputValue(), await field('Answered correctly (%)').inputValue()]);
  await save(); text = await student('#/test-result/test_minor_nov30');
  ok('student sees the new total and rank', text.includes('34') && text.includes('180'), text.slice(0, 300));
  await act('[data-do=pane][data-id=basics]'); await field('Date').fill('2026-12-13');
  ok('printed dates follow the date', await field('Date on the card').inputValue() === '13 Dec' && await field('Date on the result').inputValue() === '13th Dec,2026');
  await a.locator('.switch-row').filter({ hasText: 'Results are out' }).locator('input').uncheck(); await save();
  text = await student('#/test-result/test_minor_nov30'); await shot(s, 'result-pending'); ok('unreleased result hides the marks', text.includes('Your result is being prepared') && !text.includes('300'));
  await act('[data-do=back]'); await act('[data-do=several]'); await a.fill('#n-lines', '27 Sep 2026, 45/300, 160/219\n13 Sep 2026, 62/300, pending\n30 Aug 2026, missed'); await act('#sheet-submit', 900);
  ok('three tests added at once', await a.locator('.test-row').count() === original.testsCatalog.length + 3, await a.locator('.test-row').count());
  await act('[data-do=add]'); await a.selectOption('#n-status', 'upcoming'); await a.fill('#n-date', '2027-01-10'); await act('#sheet-submit', 900);
  text = await student('#/home'); ok('upcoming test appears on Home', text.includes('10 Jan'));

  console.log('Schedule');
  await tab('schedule'); await a.locator('[data-do=jump]').evaluate(el => { el.value = '2027-01-04'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await act('[data-do=fill]'); await a.fill('#to', '2027-01-06'); await act('#sheet-submit', 1200); await shot(a, 'admin-schedule');
  ok('timetable fills the day', await a.locator('.slot-item').count() === 3);
  text = await student('#/planner?date=2027-01-05'); await shot(s, 'planner');
  ok('planner shows the blueprint slots', ['08:00 AM - 09:30 AM', '09:45 AM - 11:15 AM', '11:30 AM - 01:00 PM', 'OFFLINE PHYSICS CLASS'].every(x => text.includes(x)), text);
  await s.click('.slot-card >> nth=1'); await s.waitForTimeout(600); ok('class shows the blueprint faculty', (await s.textContent('#view')).includes('Shitesh Srivastava'));
  await act('.slot-item [data-act=edit]'); await a.fill('#f-ends', '10:00'); await a.locator('#f-ends').dispatchEvent('change'); ok('end time sets the duration', await a.inputValue('#f-duration') === '120'); await a.fill('#f-faculty', 'New Teacher'); await act('#sheet-submit', 900);
  ok('edited class is saved', (await a.textContent('.mod')).includes('New Teacher') && (await a.textContent('.mod')).includes('10:00 AM'));
  for (const day of ['2027-01-04', '2027-01-05', '2027-01-06']) { await a.locator('[data-do=jump]').evaluate((el, d) => { el.value = d; el.dispatchEvent(new Event('change', { bubbles: true })); }, day); await act('[data-do=clear]', 700); }
  ok('days can be cleared', await a.locator('.slot-item').count() === 0);

  console.log('Practice, stories, text and images');
  await tab('practice'); await a.locator('input[data-p="practiceBoard.liveCount"]').fill('2222'); await a.locator('input[data-p="practiceBoard.weekDone"]').fill('12');
  await act('[data-do=add-entry]'); await a.locator('input[data-p="practiceBoard.entries.0.name"]').fill('Riya Patil'); await a.locator('input[data-p="practiceBoard.entries.0.week"]').fill('40'); await save();
  text = await student('#/practice', 1300); await shot(s, 'practice');
  ok('practice screen uses the new numbers', text.includes('2222') && text.includes('38 Qs.') && text.includes('Riya Patil'), text);
  await a.selectOption('select[data-p="practiceBoard.rankStatus"]', 'calculating'); await save(); text = await student('#/practice', 1000); ok('practice rank can be set to calculating', text.includes('Rank is being calculated') && !text.includes('Riya Patil'));
  await act('[data-do=pane][data-id=stories]'); await act('.story-card summary'); await a.locator('input[data-p="howToUse.0.slides.0.title"]').fill('Homework at 6 PM'); await save();
  await student('#/home'); await s.locator('[data-action=htu-open]').first().click(); await s.waitForTimeout(900); ok('story shows the edited slide', (await s.textContent('.story')).includes('Homework at 6 PM')); await shot(s, 'story');
  await tab('design'); await a.fill('#find-text', 'missed this'); await a.locator('[data-find]:not([hidden]) input').first().fill('You were away for this test'); await save();
  text = await student('#/test-missed/test_minor_dec27'); ok('text edit reaches the student', text.includes('You were away for this test'));
  const png = path.join(os.tmpdir(), 'allen-upload.png'); fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  await act('[data-do=pane][data-id=images]'); await a.locator('.art').filter({ hasText: 'Mentor photo' }).locator('input[type=file]').setInputFiles(png); for (let i = 0; i < 40 && !/^\/uploads\//.test(await a.inputValue('[data-p="images.mentor"]')); i += 1) await a.waitForTimeout(100); await save();
  await student('#/break'); ok('uploaded photo is used', await s.locator('.face img').evaluate(el => el.naturalWidth) === 1);
  await a.locator('.art').filter({ hasText: 'Mentor photo' }).locator('[data-clear]').click(); await save(); await student('#/break'); ok('clearing brings the original back', await s.locator('.face svg').count() === 1);
  await act('[data-do=pane][data-id=files]', 700); const unused = a.locator('[data-do=clear-files]'); ok('unused upload is listed', await unused.count() === 1); await unused.click(); await a.waitForTimeout(900); ok('unused uploads can be cleared', await a.locator('[data-do=clear-files]').count() === 0);

  console.log('Allie AI');
  await tab('allie'); await a.waitForSelector('#allie-form'); await a.fill('#allie-place', 'Ask me anything in Physics'); await a.fill('#allie-tokens', '1500'); await a.fill('#allie-timeout', '30'); await a.click('#allie-form [type=submit]'); await a.waitForTimeout(700);
  const cfg = (await api(a, '/api/admin/allie')).config; ok('AI limits are saved', cfg.maxTokens === 1500 && cfg.timeout === 30);
  await act('[data-mod=add]'); await a.locator('#modules [data-p="0.code"]').fill('PHY-11-01'); await a.locator('#modules [data-p="0.title"]').fill('Units and Dimensions'); await a.locator('#modules [data-p="0.answer"]').fill('Use dimensional analysis.'); await act('[data-mod=save]', 900);
  await student('#/doubts'); ok('question box text changed', await s.getAttribute('#allie-quick-text', 'placeholder') === 'Ask me anything in Physics');
  await s.click('.module-go'); await s.fill('[name=code]', 'phy-11-01'); await s.click('#mod-lookup-form [type=submit]'); ok('module code finds its solution', (await s.textContent('#mod-lookup-out')).includes('Use dimensional analysis.'));

  // Put everything back, using the same endpoint the panel uses.
  const doc = JSON.parse((await api(a, '/api/admin/data')).settings.workspace), base = require('../public/js/catalog.js').defaults, keep = {};
  for (const k of ['testsCatalog', 'practiceBoard', 'howToUse', 'labels', 'images', 'modules', 'timetable']) keep[k] = JSON.parse(JSON.stringify(k === 'testsCatalog' ? base.testsCatalog : original[k] ?? base[k]));
  await a.evaluate(w => fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace: w }) }), keep);
  await a.evaluate(() => fetch('/api/admin/allie', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ placeholder: '', maxTokens: 900, timeout: 45 }) }));
  await student('#/home'); ok('other settings were never touched', JSON.stringify(doc.tools) === JSON.stringify(original.tools) && JSON.stringify((await catalog()).testsCatalog) === JSON.stringify(original.testsCatalog));
  ok('no page errors or failed requests', !errors.length, errors);
  console.log(`\n${pass} passed, ${bad.length} failed`); if (bad.length) { console.log('failed: ' + bad.join(' | ')); process.exitCode = 1; }
  await browser.close();
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => {
  if (server) server.kill();
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
  if (process.exitCode) setTimeout(() => process.exit(process.exitCode), 500).unref();
});
