'use strict';
process.env.TZ ||= 'Asia/Kolkata'; // classes follow Indian time
/* Real-browser checks at 390x844 against a FRESH server, in the dark and the light theme:
 *   1. The floating bar hides while the soft keyboard is open. The keyboard is emulated the way
 *      Android hands it to the WebView (adjustResize): the viewport gets shorter.
 *   2. PYQ zone opens previous-year papers as files, never as a quiz.
 *   3. The owner changes a lecture's picture from the list and attaches a PYQ PDF; students see both.
 * Usage: PREVIEW_BASE=http://localhost:3000 node tools/verify-keyboard-pyq.js [shots dir]
 * The owner part uploads two small files and edits one lecture, so use a test database.
 * READ_ONLY=1 runs only the student part, which changes nothing but its own sign-in. */
const { chromium } = require('playwright'), fs = require('fs'), zlib = require('zlib');
const BASE = process.env.PREVIEW_BASE || 'http://localhost:3000', OUT = process.argv[2] || '', PASSWORD = process.env.ADMIN_PASSWORD || 'allen2026';
const W = 390, H = 844, KEYBOARD = 336;
let pass = 0; const bad = [];
const ok = (name, value, extra) => { if (value) { pass += 1; console.log('  PASS  ' + name); } else { bad.push(name); console.log('  FAIL  ' + name, extra === undefined ? '' : JSON.stringify(extra)); } };
if (OUT) fs.mkdirSync(OUT, { recursive: true });

function png(w, h, rgb) {
  const chunk = (type, data) => { const len = Buffer.alloc(4), body = Buffer.concat([Buffer.from(type), data]), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(zlib.crc32(body)); return Buffer.concat([len, body, sum]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w * 3 }, (_, i) => rgb[i % 3]))]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

(async () => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--font-render-hinting=none'] }), errors = [];
  const watch = p => {
    p.on('pageerror', e => errors.push(e.message)); p.on('dialog', d => d.accept());
    p.on('console', m => { if (m.type() === 'error' && !/status of 401/.test(m.text())) errors.push('console: ' + m.text()); });
    p.on('response', r => { if (r.status() >= 400 && r.status() !== 401) errors.push(`${r.status()} ${r.url()}`); });
    return p;
  };
  const phone = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const s = watch(await phone.newPage()), a = watch(await desk.newPage());
  const shot = (p, name) => (OUT ? p.screenshot({ path: `${OUT}/${name}.png` }) : null);
  const go = async (hash, wait = 450) => { await s.evaluate(h => { location.hash = h; }, hash); await s.waitForTimeout(wait); };
  const enter = async () => { await s.goto(BASE + '/'); await s.waitForSelector('.qa-grid,.gate form'); if (await s.$('.gate form')) { await s.fill('[name=name]', 'Verify Student'); if (await s.$('[name=code]')) await s.fill('[name=code]', process.env.STUDENT_CODE || 'ALNC-2026'); await s.click('.gate button[type=submit]'); await s.waitForSelector('.qa-grid'); } await s.waitForTimeout(500); };
  const theme = async want => { await go('#/profile'); if (await s.evaluate(() => document.documentElement.dataset.theme) !== want) { await s.locator('[data-action=theme]').first().click(); await s.waitForTimeout(300); } return s.evaluate(() => document.documentElement.dataset.theme); };
  const bar = () => s.evaluate(() => { const n = document.querySelector('.nav'); if (!n) return { there: false }; const r = n.querySelector('.nav-pill').getBoundingClientRect(); return { there: true, shown: getComputedStyle(n).display !== 'none' && r.height > 0, bottom: Math.round(r.bottom), flag: document.documentElement.hasAttribute('data-keyboard'), vh: innerHeight }; });
  // The bar slides in when it returns: measure where it rests, not a frame on the way.
  const settled = () => s.evaluate(() => { const n = document.querySelector('.nav'); return n ? Promise.race([Promise.allSettled(n.getAnimations().map(x => x.finished)), new Promise(r => setTimeout(r, 1000))]).then(() => true) : true; });
  const keyboard = async open => { await s.setViewportSize({ width: W, height: open ? H - KEYBOARD : H }); await s.waitForTimeout(250); await settled(); };
  const atBottom = b => b.shown && !b.flag && b.bottom <= H && b.bottom > H - 60;

  await enter();
  for (const mode of ['dark', 'light']) {
    console.log(`Allie with the keyboard (${mode})`);
    ok(`${mode} theme is on`, await theme(mode) === mode);
    await go('#/doubts', 800);
    let b = await bar();
    ok('the bar sits at the bottom before typing', atBottom(b), b);
    await s.locator('#allie-quick-text').tap();
    b = await bar();
    ok('tapping the doubt box hides the bar at once', !b.shown && b.flag, b);
    await keyboard(true); await s.waitForTimeout(900);
    b = await bar();
    ok('the bar is not lifted above the keyboard', !b.shown && b.flag && b.vh === H - KEYBOARD, b);
    await s.keyboard.type('Why is the sky blue?');
    // A phone scrolls the field it is typing in into view; do the same before measuring.
    const seen = await s.evaluate(() => { const form = document.querySelector('#allie-quick-form'); form.scrollIntoView({ block: 'nearest' }); const f = form.getBoundingClientRect(), send = form.querySelector('.go'), g = send.getBoundingClientRect(); return { top: Math.round(f.top), bottom: Math.round(f.bottom), vh: innerHeight, sendOnTop: send.contains(document.elementFromPoint(g.left + g.width / 2, g.top + g.height / 2)), ready: send.classList.contains('ready'), fits: document.documentElement.scrollWidth <= innerWidth }; });
    ok('the doubt box is whole above the keyboard and nothing covers Send', seen.top >= 0 && seen.bottom <= seen.vh && seen.sendOnTop && seen.ready && seen.fits, seen);
    await shot(s, `1-allie-keyboard-${mode}`);
    await keyboard(false);
    b = await bar();
    ok('closing the keyboard with Back brings the bar back while the box keeps focus', atBottom(b) && await s.evaluate(() => document.activeElement.id === 'allie-quick-text'), b);
    await keyboard(true);
    b = await bar();
    ok('opening it again from the focused box hides the bar again', !b.shown && b.flag, b);
    await s.evaluate(() => document.activeElement.blur()); await keyboard(false); await s.waitForTimeout(350);
    b = await bar();
    ok('leaving the box shows the bar at the bottom', atBottom(b), b);
    await s.evaluate(() => { const t = document.querySelector('#allie-quick-text'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); });

    console.log(`PYQ zone (${mode})`);
    await go('#/pyq');
    const rows = await s.locator('.pyq-zone .pyq-row').allInnerTexts();
    ok('PYQ zone lists the papers and starts no quiz', rows.length === 7 && await s.locator('[data-action=start-round]').count() === 0, rows);
    ok('each paper says what it holds', rows.some(r => /JEE Advance 2026/.test(r) && /4 PDFs/.test(r)) && rows.some(r => /JEE Mains 2024/.test(r) && /Not added yet/.test(r)) && rows.some(r => /JEE Mains 2025/.test(r) && /Official page/.test(r)), rows);
    const look = await s.evaluate(() => { const r = document.querySelector('.pyq-row'); return { card: getComputedStyle(r).backgroundColor, ink: getComputedStyle(r.querySelector('b')).color, fits: document.documentElement.scrollWidth <= innerWidth }; });
    ok('rows are cards with readable text and fit the screen', look.card !== 'rgba(0, 0, 0, 0)' && look.card !== look.ink && look.fits, look);
    await shot(s, `2-pyq-zone-${mode}`);
    await s.locator('.pyq-row', { hasText: 'JEE Advance 2026' }).click(); await s.waitForTimeout(450);
    ok('a paper opens its own page with four PDFs', (await s.locator('.page-head').innerText()).includes('JEE Advance 2026') && await s.locator('[data-action=pyq-open]').count() === 4);
    await shot(s, `3-pyq-paper-${mode}`);
    if (mode === 'dark') {
      const asked = [], note = r => asked.push(r.url());
      phone.on('request', note);
      try {
        const [popup] = await Promise.all([phone.waitForEvent('page', { timeout: 8000 }), s.locator('[data-action=pyq-open]').first().click()]);
        await s.waitForTimeout(1500); await popup.close().catch(() => {});
      } catch (error) { asked.push('no new tab: ' + error.message.split('\n')[0]); }
      phone.off('request', note);
      ok('tapping Paper 1 asks for the official PDF', asked.includes('https://jeeadv.ac.in/past_qps/2026_1_English.pdf'), asked.slice(-3));
    }
    await go('#/pyq-paper/1');
    ok('a paper with nothing attached says so', (await s.locator('.pyq-none').innerText()).includes('hasn’t been added yet'));
    await go('#/tests', 650);
    await s.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await s.waitForTimeout(250);
    const clip = await s.evaluate(() => { const tiles = [...document.querySelectorAll('.pyqs button')], last = tiles.at(-1).getBoundingClientRect(), nav = document.querySelector('.nav-pill').getBoundingClientRect(); return { tiles: tiles.length, first: tiles[0].dataset.go, lastBottom: Math.round(last.bottom), navTop: Math.round(nav.top) }; });
    ok('Tests tab tiles open paper pages and clear the floating bar', clip.tiles === 7 && clip.first === '#/pyq-paper/0' && clip.lastBottom <= clip.navTop, clip);
  }

  if (!process.env.READ_ONLY) {
  console.log('Owner: lecture image');
  await a.goto(`${BASE}/admin`); await a.fill('#password', PASSWORD); await a.click('[type=submit]'); await a.waitForSelector('.sidebar');
  await go('#/home', 650);
  const classId = await s.evaluate(() => document.querySelector('.sched-card')?.dataset.go.split('/').pop());
  const lecture = async () => (await s.evaluate(() => fetch('/api/content').then(r => r.json()))).lectures.find(l => l.id === classId);
  const before = await lecture();
  ok('Home shows a scheduled class to work with', Boolean(classId && before), classId);
  await a.click('.side-btn[data-tab=lectures]'); await a.waitForTimeout(350);
  const thumb = a.locator(`button.thumb-btn[data-act=image][data-id="${classId}"]`);
  ok('every lecture row has a change-image button on its thumbnail', await thumb.count() === 1 && await a.locator('button.thumb-btn[data-act=image]').count() >= 3);
  await thumb.click(); await a.waitForSelector('#sheet-form #f-thumb-url');
  ok('it opens the Lecture image sheet', (await a.locator('.sheet h2').innerText()) === 'Lecture image');
  await a.setInputFiles('#sheet-form input[type=file][data-target=f-thumb-url]', { name: 'cover.png', mimeType: 'image/png', buffer: png(320, 200, [214, 60, 90]) });
  await a.waitForFunction(() => /^\/uploads\/.+\.png$/.test(document.querySelector('#f-thumb-url').value));
  const uploaded = await a.inputValue('#f-thumb-url');
  ok('uploading a picture fills the address and the preview', await a.locator('#thumb-preview img').getAttribute('src') === uploaded, uploaded);
  await shot(a, '4-admin-lecture-image');
  await a.click('#sheet-submit'); await a.waitForSelector('#sheet-form', { state: 'detached' }); await a.waitForTimeout(450);
  ok('the list shows the new picture', await thumb.locator('img').getAttribute('src') === uploaded);
  const after = await lecture();
  ok('only the picture changed', after.thumbnail === uploaded && Object.keys(before).filter(k => !['thumbnail', 'updatedAt'].includes(k)).every(k => JSON.stringify(before[k]) === JSON.stringify(after[k])), { before, after });
  await s.reload(); await s.waitForSelector('.qa-grid'); await s.waitForTimeout(700);
  const poster = await s.evaluate(async id => { const img = document.querySelector(`.sched-card[data-go="#/class/${id}"] img.poster`); if (!img) return null; if (!img.complete) await new Promise(r => { img.onload = img.onerror = r; }); return { src: img.getAttribute('src'), width: img.naturalWidth }; }, classId);
  ok('students see the new picture on the class card', poster && poster.src === uploaded && poster.width === 320, poster);
  await s.locator(`.sched-card[data-go="#/class/${classId}"]`).scrollIntoViewIfNeeded(); await shot(s, '5-student-class-card');
  await thumb.click(); await a.waitForSelector('#sheet-form #f-thumb-url'); await a.locator('#sheet-form [data-cover]').first().click();
  const builtIn = await a.inputValue('#f-thumb-url');
  await a.click('#sheet-submit'); await a.waitForSelector('#sheet-form', { state: 'detached' }); await a.waitForTimeout(450);
  ok('one of the app’s own pictures can be chosen instead', builtIn.startsWith('/assets/art/') && (await lecture()).thumbnail === builtIn, builtIn);

  console.log('Owner: PYQ files');
  await a.click('.side-btn[data-tab=tests]'); await a.waitForTimeout(350);
  ok('Tests lists the PYQ files', await a.locator('[data-do=pyq-del]').count() === 17);
  await a.click('[data-do=pyq-add]'); await a.waitForTimeout(300);
  await a.selectOption('[data-p="page.pyqFiles.17.paper"]', 'JEE Mains 2024');
  await a.fill('[data-p="page.pyqFiles.17.title"]', '24 Jan · Shift 1');
  await a.locator('input[type=file][data-target="p-page-pyqFiles-17-url"]').setInputFiles({ name: 'paper.pdf', mimeType: 'application/pdf', buffer: PDF });
  await a.waitForFunction(() => /^\/uploads\/.+\.pdf$/.test(document.querySelector('[data-p="page.pyqFiles.17.url"]').value));
  const pdfUrl = await a.inputValue('[data-p="page.pyqFiles.17.url"]');
  await a.locator('[data-p="page.pyqFiles.17.title"]').scrollIntoViewIfNeeded(); await shot(a, '6-admin-pyq-files');
  await a.click('.save-bar [data-do=save]'); await a.locator('.save-bar.on').waitFor({ state: 'hidden' }); await a.waitForTimeout(300);
  await s.reload(); await s.waitForSelector('.qa-grid'); await go('#/pyq', 650);
  ok('students see the attached paper', (await s.locator('.pyq-row', { hasText: 'JEE Mains 2024' }).innerText()).includes('1 PDF'));
  await s.locator('.pyq-row', { hasText: 'JEE Mains 2024' }).click(); await s.waitForTimeout(450);
  const fileRow = await s.locator('[data-action=pyq-open]').first().innerText();
  ok('the paper page names the file and where it is kept', /24 Jan · Shift 1/.test(fileRow) && /Saved in this app/.test(fileRow), fileRow);
  const served = await s.evaluate(u => fetch(u).then(async r => ({ status: r.status, type: r.headers.get('content-type'), head: new TextDecoder().decode((await r.arrayBuffer()).slice(0, 5)) })), pdfUrl);
  ok('the uploaded PDF is served as a PDF', served.status === 200 && /application\/pdf/.test(served.type) && served.head === '%PDF-', served);

  console.log('Owner: timetable pictures');
  await a.locator('.side-btn', { hasText: 'Schedule' }).first().click(); await a.waitForTimeout(350);
  ok('timetable classes take an uploaded picture', await a.locator('input[type=file][data-target="p-table-0-thumbnail"]').count() === 1 && await a.locator('[data-do=cover][data-n="0"]').count() >= 3);
  ok('each class of the day has an Image button', await a.locator('.slot-item [data-act=image]').count() >= 1);
  await a.locator('[data-do=cover][data-n="1"]').first().click(); await a.waitForTimeout(300);
  ok('a picture can be picked for a timetable class', (await a.inputValue('[data-p="table.1.thumbnail"]')).startsWith('/assets/art/') && await a.locator('.save-bar.on').count() === 1);
  await a.click('.save-bar [data-do=discard]'); await a.waitForTimeout(250);
  }

  ok('no page errors, console errors or failed requests', errors.length === 0, errors.slice(0, 8));
  if (OUT) {
    const names = fs.readdirSync(OUT).filter(f => f.endsWith('.png') && f !== 'sheet.png').sort(), sheet = await desk.newPage();
    await sheet.setViewportSize({ width: 1560, height: 900 });
    await sheet.setContent(`<body style="margin:0;background:#777;display:flex;flex-wrap:wrap;gap:10px;padding:10px;font:12px sans-serif;color:#fff">${names.map(f => `<figure style="margin:0"><img style="height:430px;display:block" src="data:image/png;base64,${fs.readFileSync(`${OUT}/${f}`).toString('base64')}"><figcaption>${f}</figcaption></figure>`).join('')}</body>`);
    await sheet.screenshot({ path: `${OUT}/sheet.png`, fullPage: true });
  }
  await browser.close();
  console.log(`\n${pass} passed, ${bad.length} failed`);
  if (bad.length) { console.log('failed: ' + bad.join(', ')); process.exit(1); }
})().catch(error => { console.error('suite crashed:', error); process.exit(1); });
