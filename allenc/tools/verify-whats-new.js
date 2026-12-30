/* The Home header in a real browser at 390×844, dark and light:
 *   - WHAT'S NEW folds away on the way down and blooms back on a scroll up, mid-page;
 *   - tapped mid-page, the blue drawer docks above the course row and the page stays put;
 *   - pull to refresh drops the blue disc over WHAT'S NEW while the page does not move;
 *   - haptics fire for the pull, the release and a tab change; Allie's tab plays at once.
 * Every motion is sampled frame by frame, so "smooth" means measured, not eyeballed.
 * Starts its own server and a local stand-in for Supabase on a temporary database.
 *
 *   npm i --no-save playwright && npx playwright install chromium
 *   node tools/verify-whats-new.js          (SCREEN_DIR=shots keeps the screenshots)
 *
 * What a desktop browser cannot show: the Android rubber-band stretch and the phone's
 * vibration motor. Here the checks are that the pull is cancelled and the calls are made.
 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const APP = path.join(__dirname, '..'), shots = process.env.SCREEN_DIR ? path.resolve(process.env.SCREEN_DIR) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
let pass = 0; const fails = [];
const check = (name, ok, extra) => { if (ok) { pass += 1; console.log('  PASS  ' + name); } else { fails.push(name); console.log('  FAIL  ' + name + (extra === undefined ? '' : ' -> ' + JSON.stringify(extra).slice(0, 500))); } };
const freePort = () => new Promise((done) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });
const near = (a, b, by = 1.5) => a !== null && b !== null && Math.abs(a - b) <= by;

/** Runs in the page. __watch samples the header on every frame; __scroll scrolls like a finger. */
const HELPERS = `
window.__buzz = []; navigator.vibrate = (ms) => { window.__buzz.push(ms); return true; };
window.__watch = (ms, run) => new Promise((done) => {
  const q = (s) => document.querySelector(s), top = (e) => (e ? +e.getBoundingClientRect().top.toFixed(2) : null), frames = [], t0 = performance.now();
  const read = () => {
    const pill = q('.home-head .news-wrap .whatsnew'), look = pill && getComputedStyle(pill), drawer = q('#wn-drawer'), body = drawer && /open|opening|closing/.test(drawer.className) ? q('#wn-drawer .wn-body').getBoundingClientRect() : null;
    frames.push({ t: Math.round(performance.now() - t0), y: Math.round(scrollY), course: top(q('.home-head .course')), anchor: top(window.__anchor),
      opacity: look ? +(+look.opacity).toFixed(3) : null, scale: !look ? null : look.transform === 'none' ? 1 : +(+look.transform.slice(7).split(',')[0]).toFixed(3),
      drawerTop: body ? +body.top.toFixed(2) : null, drawerBottom: body ? +body.bottom.toFixed(2) : null, compact: q('.home-head').classList.contains('compact') });
  };
  read(); if (run) run();
  const tick = () => { read(); if (performance.now() - t0 < ms) requestAnimationFrame(tick); else done(frames); };
  requestAnimationFrame(tick);
});
window.__scroll = (to, step) => new Promise((done) => {
  const go = () => { const y = scrollY, d = Math.sign(to - y) * Math.min(step, Math.abs(to - y)); if (!d) return done(scrollY); scrollBy(0, d); if (scrollY === y) return done(scrollY); requestAnimationFrame(go); };
  go();
});
window.__mark = () => { window.__anchor = [...document.querySelectorAll('.page > *')].find((e) => { const r = e.getBoundingClientRect(); return !/home-head|wn/.test(e.className) && r.top > 160 && r.top < 760; }) || null; return Boolean(window.__anchor); };
`;

/** How a value travelled across the sampled frames: where from, where to, and how evenly. */
function glide(frames, key) {
  const v = frames.map((f) => f[key]).filter((n) => n !== null), from = v[0], to = v[v.length - 1], span = Math.abs(to - from), between = new Set();
  let biggest = 0, back = 0;
  for (let i = 1; i < v.length; i += 1) {
    const step = v[i] - v[i - 1];
    biggest = Math.max(biggest, Math.abs(step));
    if (step * (to - from) < -0.5) back += 1;
    if (Math.abs(v[i] - from) > 0.5 && Math.abs(v[i] - to) > 0.5) between.add(v[i]);
  }
  return { from, to, span: +span.toFixed(1), steps: between.size, biggest: +biggest.toFixed(1), back };
}
const smooth = (g) => g.steps >= 5 && g.back === 0 && g.biggest <= g.span * 0.5;
const flips = (frames) => frames.reduce((n, f, i) => n + (i && f.compact !== frames[i - 1].compact ? 1 : 0), 0);

(async () => {
  const owner = { email: 'sujal@mail.test', password: 'sujal-pass-1' };
  const mock = await require('../tests/mock-supabase')();
  mock.sql.addUser(owner.email, owner.password); mock.sql.claim(owner.email);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-wn-')), port = await freePort(), site = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: APP, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ALLENC_DB: path.join(dir, 'a.db'), SESSION_SECRET: 'verify', SUPABASE_URL: mock.url, SUPABASE_PUBLISHABLE_KEY: mock.key, ALLENC_OWNER_EMAIL: '' } });
  for (let i = 0; i < 80; i += 1) { if (await fetch(`${site}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => { setTimeout(r, 100); }); }
  const browser = await chromium.launch();
  console.log(`Chromium ${browser.version()}`);
  const problems = [];

  for (const theme of ['dark', 'light']) {
    console.log(`\n${theme} mode, 390×844`);
    const T = (name) => `${theme}: ${name}`;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: PHONE });
    await context.addInitScript((t) => { try { if (!localStorage.getItem('allenc.theme')) localStorage.setItem('allenc.theme', t); } catch { /* not ready */ } }, theme);
    await context.addInitScript(HELPERS);
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`${theme}: ${m.text()} ${m.location().url}`); });
    page.on('pageerror', (e) => problems.push(`${theme}: ${e.message}`));
    const shot = async (name, clip) => { if (shots) await page.screenshot({ path: path.join(shots, `${theme}-${name}.png`), ...(clip ? { clip } : {}) }); };
    const watch = (ms, run) => page.evaluate(`window.__watch(${ms}, () => { ${run || ''} })`);
    const touch = await context.newCDPSession(page);
    const finger = (type, x, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });

    await page.goto(site); await page.waitForSelector('#account-form'); await page.waitForTimeout(600);
    await page.fill('[name=login]', owner.email); await page.fill('[name=password]', owner.password);
    await page.click('#account-form [type=submit]'); await page.waitForSelector('.qa-grid', { timeout: 20000 });
    await page.waitForTimeout(1200); await page.evaluate(() => window.StudyApp.closeSheet());
    check(T('the chosen theme is in use'), await page.evaluate(() => document.documentElement.dataset.theme) === theme);

    /* ---- at rest, at the top ---- */
    const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    const rest = await page.evaluate(() => {
      const q = (s) => document.querySelector(s), cs = (e) => getComputedStyle(e), pill = q('.whatsnew').getBoundingClientRect();
      return { position: cs(q('.home-head')).position, top: cs(q('.home-head')).top, wrap: cs(q('.news-wrap')).display, fade: getComputedStyle(q('.home-head'), '::after').backgroundImage.includes('gradient'),
        over: [cs(document.documentElement).overscrollBehaviorY, cs(document.body).overscrollBehaviorY, cs(document.documentElement).overscrollBehaviorX, cs(document.body).overscrollBehaviorX],
        tall: document.documentElement.scrollHeight, compact: q('.home-head').classList.contains('compact'), course: q('.home-head .course').getBoundingClientRect().top, pill: [pill.top, pill.height],
        bar: Boolean(q('.statusbar,.status-bar,.os-bar,.fake-status')) };
    });
    check(T('the header is pinned at top:0, with its fade underneath'), rest.position === 'sticky' && rest.top === '0px' && rest.fade, rest);
    check(T('WHAT\'S NEW sits in a grid row and starts open'), rest.wrap === 'grid' && !rest.compact && near(rest.course, 7.5 * rem), rest);
    check(T('html and body have overscroll-behavior: none'), rest.over.every((v) => v === 'none'), rest.over);
    check(T('no fake OS status bar is drawn'), !rest.bar);
    check(T('Home is long enough to scroll'), rest.tall > 844 + 900, rest.tall);
    await shot('01-top');

    /* ---- scroll down: the pill shrinks and fades, the course row glides up ---- */
    let frames = await watch(900, 'window.__scroll(600, 30)');
    let end = frames[frames.length - 1], move = glide(frames, 'course');
    check(T('scrolling down sets .home-head.compact'), end.compact && end.y === 600, end);
    check(T('the course row glides up from 7.5rem to 2rem, frame by frame'), near(move.from, 7.5 * rem) && near(move.to, 2 * rem) && smooth(move), move);
    check(T('the pill shrinks to scale .48 and fades to nothing'), near(end.scale, 0.48, 0.01) && end.opacity === 0 && frames.some((f) => f.opacity > 0.05 && f.opacity < 0.95 && f.scale > 0.5 && f.scale < 0.99), { scale: end.scale, opacity: end.opacity });
    check(T('it folds once, and the scroll position never moves backwards'), flips(frames) === 1 && glide(frames, 'y').back === 0, { flips: flips(frames) });
    console.log(`        collapse: course ${move.from}px → ${move.to}px over ${move.steps} in-between frames, largest step ${move.biggest}px`);
    await shot('02-collapsed-at-600');

    /* ---- scroll up mid-page: it blooms back right there ---- */
    frames = await watch(800, 'window.__scroll(540, 12)');
    end = frames[frames.length - 1]; move = glide(frames, 'course');
    const opened = frames.find((f) => !f.compact);
    check(T('scrolling up at 600 removes .compact'), !end.compact, end);
    check(T('…mid-page, without going anywhere near the top'), end.y === 540 && Math.min(...frames.map((f) => f.y)) === 540, end.y);
    check(T('…within three frames of turning round (12 px a frame here)'), Boolean(opened) && opened.y >= 600 - 36 && opened.y <= 600 - 12, opened && opened.y);
    check(T('the course row glides back down and the pill blooms to full size'), near(move.to, 7.5 * rem) && smooth(move) && end.scale === 1 && end.opacity === 1, move);
    const pillBox = await page.evaluate(() => { const r = document.querySelector('.whatsnew').getBoundingClientRect(); return [r.top, r.bottom, r.width]; });
    check(T('WHAT\'S NEW is on screen and can be tapped at scrollY 540'), pillBox[0] >= 0 && pillBox[1] < 100 && pillBox[2] > 60, pillBox);
    console.log(`        bloom: course ${move.from}px → ${move.to}px over ${move.steps} in-between frames, largest step ${move.biggest}px`);
    await shot('03-bloom-at-540');

    /* ---- tap WHAT'S NEW mid-page: the drawer docks above the course row ---- */
    check(T('(a section of Home is in view to follow)'), await page.evaluate('window.__mark()'));
    frames = await watch(800, 'document.querySelector(".whatsnew").click()');
    end = frames[frames.length - 1]; move = glide(frames, 'course');
    const pushed = glide(frames, 'anchor'), docked = await page.evaluate(() => getComputedStyle(document.querySelector('#wn-drawer')).position);
    check(T('the drawer opens docked (sticky) at the top of the screen'), docked === 'sticky' && near(end.drawerTop, 0) && near(end.drawerBottom, 37.2 * rem), { docked, top: end.drawerTop, bottom: end.drawerBottom });
    check(T('the scroll position does not change at all (no jump to the top)'), frames.every((f) => f.y === 540), [...new Set(frames.map((f) => f.y))]);
    check(T('the course row is pushed down to sit right under the drawer'), near(move.to, 39 * rem) && smooth(move), move);
    check(T('the page under it is pushed down by the same distance, smoothly'), near(pushed.span, move.span) && smooth(pushed), pushed);
    console.log(`        drawer: course ${move.from}px → ${move.to}px, page pushed ${pushed.span}px over ${pushed.steps} in-between frames, largest step ${pushed.biggest}px`);
    await page.waitForTimeout(500); await shot('04-drawer-open-at-540');
    await page.evaluate('window.__scroll(700, 40)'); await page.waitForTimeout(250);
    const whileOpen = await page.evaluate(() => ({ compact: document.querySelector('.home-head').classList.contains('compact'), top: document.querySelector('#wn-drawer .wn-body').getBoundingClientRect().top }));
    check(T('scrolling with the drawer open leaves the header alone (paused)'), !whileOpen.compact && near(whileOpen.top, 0), whileOpen);

    /* ---- × slides it away, back to where the page was ---- */
    await page.evaluate('window.__mark()');
    frames = await watch(700, 'document.querySelector(".wn-close").click()');
    end = frames[frames.length - 1]; move = glide(frames, 'course');
    check(T('× closes the drawer and the scroll position stays'), end.drawerBottom === null && frames.every((f) => f.y === 700), [...new Set(frames.map((f) => f.y))]);
    check(T('the course row and the page glide back up together'), near(move.to, 7.5 * rem) && smooth(move) && smooth(glide(frames, 'anchor')) && end.opacity === 1, move);
    await shot('05-drawer-closed-at-700');

    /* ---- the end of the page ---- */
    await page.evaluate('window.__scroll(99999, 60)'); await page.waitForTimeout(500);
    frames = await watch(500);
    check(T('reaching the end of the page keeps it folded (no flapping)'), frames.every((f) => f.compact), flips(frames));
    await page.evaluate('window.__scroll(scrollY - 40, 10)'); await page.waitForTimeout(450);
    await page.evaluate('document.querySelector(".whatsnew").click()'); await page.waitForTimeout(600);
    await page.evaluate('window.__scroll(99999, 60)'); await page.waitForTimeout(200); await page.evaluate('window.__mark()');
    frames = await watch(700, 'document.querySelector(".wn-close").click()');
    const pulled = frames[0].y - frames[1].y, course = glide(frames, 'course'), under = glide(frames, 'anchor');
    check(T('closing at the very end, where the page gets shorter, still glides'), pulled > 0 && course.back === 0 && under.back === 0 && course.biggest <= course.span * 0.5 && under.biggest <= Math.max(under.span * 0.5, 30), { pulled, course, under });

    /* ---- pull to refresh ---- */
    await page.evaluate('window.__scroll(0, 120)'); await page.waitForTimeout(500);
    await page.evaluate(() => {
      const app = window.StudyApp, real = app.haptic, cloud = window.AllenCloud, sync = cloud.sync;
      window.__kinds = []; app.haptic = (kind) => { window.__kinds.push(kind); return real(kind); };
      window.__moves = []; window.addEventListener('touchmove', (e) => window.__moves.push(e.defaultPrevented));
      cloud.sync = async (...a) => { await new Promise((r) => { setTimeout(r, 1100); }); return sync.apply(cloud, a); };
    });
    const state = () => page.evaluate(() => {
      const q = (s) => document.querySelector(s), disc = q('.pull'), box = disc.getBoundingClientRect(), look = getComputedStyle(disc), pill = q('.whatsnew').getBoundingClientRect(), art = q('.pull svg');
      return { on: disc.classList.contains('on'), busy: disc.classList.contains('busy'), size: [Math.round(box.width), Math.round(box.height)], centre: [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)], colour: look.backgroundColor, ink: look.color, round: look.borderRadius, shadow: look.boxShadow !== 'none', opacity: +look.opacity,
        arrow: art.querySelectorAll('path').length, turn: getComputedStyle(art).transform, spin: getComputedStyle(art).animationName, pill: [Math.round(pill.top), Math.round(pill.bottom)], y: scrollY, head: q('.home-head').getBoundingClientRect().top, page: q('.page').getBoundingClientRect().top,
        kinds: window.__kinds.slice(), moves: window.__moves.slice(), buzz: window.__buzz.length, compact: q('.home-head').classList.contains('compact') };
    });
    const before = await state();
    await finger('touchStart', 195, 330);
    for (let i = 1; i <= 3; i += 1) { await finger('touchMove', 195, 330 + i * 15); await page.waitForTimeout(16); }
    const entering = await state(); await shot('06-pull-entering', { x: 0, y: 0, width: 390, height: 260 });
    for (let i = 4; i <= 12; i += 1) { await finger('touchMove', 195, 330 + i * 15); await page.waitForTimeout(16); }
    const held = await state(); await shot('07-pull-over-whats-new', { x: 0, y: 0, width: 390, height: 260 });
    check(T('pulling down at the top shows the disc: solid #1D74E8, 42×42, round, with a shadow'), held.on && held.colour === 'rgb(29, 116, 232)' && held.size[0] === 42 && held.size[1] === 42 && held.round === '50%' && held.shadow && held.opacity === 1, held);
    check(T('…with a white arrow that turns with the drag'), held.ink === 'rgb(255, 255, 255)' && held.arrow === 2 && held.turn !== 'none' && held.turn !== entering.turn, { ink: held.ink, turn: held.turn });
    check(T('…scaling and fading in on the way'), entering.on && entering.opacity > 0 && entering.opacity < 1 && entering.size[0] < 42, { size: entering.size, opacity: entering.opacity });
    check(T('…centred over WHAT\'S NEW'), near(held.centre[0], 195) && held.centre[1] > held.pill[0] - 8 && held.centre[1] < held.pill[1] + 8, { centre: held.centre, pill: held.pill });
    check(T('the page does not stretch or move: every pull is cancelled'), held.moves.length >= 8 && held.moves.every(Boolean) && held.y === 0 && held.head === before.head && held.page === before.page, { moves: held.moves, y: held.y, head: [before.head, held.head] });
    check(T('haptic("threshold") fires once as the pull passes the release point'), held.kinds.join() === 'threshold' && entering.kinds.length === 0, held.kinds);
    check(T('the header rests during the pull'), !held.compact);
    await finger('touchEnd'); await page.waitForTimeout(350);
    const busy = await state(); await shot('08-refreshing', { x: 0, y: 0, width: 390, height: 260 });
    check(T('letting go fires haptic("confirm") and the disc spins on the pill'), busy.busy && busy.spin === 'pullSpin' && busy.kinds.join() === 'threshold,confirm' && busy.centre[1] > busy.pill[0] && busy.centre[1] < busy.pill[1], { kinds: busy.kinds, spin: busy.spin, centre: busy.centre, pill: busy.pill });
    check(T('a phone browser falls back to navigator.vibrate(10)'), busy.buzz === 2, busy.buzz);
    for (let i = 0; i < 100 && await page.evaluate(() => document.querySelector('.pull').classList.contains('busy')); i += 1) await page.waitForTimeout(150);
    await page.waitForTimeout(400);
    const after = await state();
    check(T('the disc leaves when the sync is done, and Home is still there'), !after.on && !after.busy && after.y === 0 && await page.isVisible('.qa-grid'), after);
    // A drag the other way is ordinary scrolling and must be left to the browser.
    await page.evaluate(() => { window.__moves = []; });
    await finger('touchStart', 195, 600);
    for (let i = 1; i <= 6; i += 1) { await finger('touchMove', 195, 600 - i * 20); await page.waitForTimeout(16); }
    await finger('touchEnd'); await page.waitForTimeout(300);
    const up = await state();
    check(T('scrolling the page with a finger is never cancelled'), up.moves.length > 0 && up.moves.every((m) => m === false) && !up.on, up.moves);

    /* ---- tabs ---- */
    await page.evaluate(() => { scrollTo(0, 0); window.__kinds = []; }); await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('.nav-btn[data-go="#/study-home"]').click()); await page.waitForTimeout(450);
    await page.evaluate(() => document.querySelector('.nav-btn[data-go="#/study-home"]').click()); await page.waitForTimeout(300);
    check(T('a tab change ticks once; tapping the open tab does not'), (await page.evaluate(() => window.__kinds.join())) === 'tick');
    await page.evaluate(() => document.querySelector('.nav-btn[data-go="#/home"]').click()); await page.waitForTimeout(900);
    const allie = await page.evaluate(() => new Promise((done) => {
      const t0 = performance.now(), out = {};
      document.querySelector('.nav-center').click();
      const look = () => {
        const centre = document.querySelector('.nav-center'), face = centre.querySelector('.nav-allie'), since = Math.round(performance.now() - t0);
        if (out.delay === undefined && face) { out.delay = getComputedStyle(face).animationDelay; out.aura = getComputedStyle(centre.querySelector('.nav-aura')).animationDelay; }
        if (out.lottie === undefined && centre.classList.contains('has-lottie')) { out.lottie = since; out.hidden = centre.querySelector('.nav-lottie').style.visibility === 'hidden'; }
        if (since > 900) return done(out);
        requestAnimationFrame(look);
      };
      look();
    }));
    check(T('Allie\'s tab animates the moment it is tapped (no half-second hold)'), allie.delay === '0s' && allie.aura === '0s' && allie.lottie !== undefined && allie.lottie <= 150 && !allie.hidden, allie);
    console.log(`        Allie tab: art playing ${allie.lottie} ms after the tap`);
    await page.waitForTimeout(500); await shot('09-allie-tab');
    // The switch to her tab, frozen part-way: the sky must already reach the top edge, at full strength.
    const sky = [];
    for (const at of [30, 90, 150]) {
      await page.evaluate(() => document.querySelector('.nav-btn[data-go="#/home"]').click()); await page.waitForTimeout(700);
      sky.push(await page.evaluate(async (ms) => {
        document.querySelector('.nav-center').click();
        // The route changes on hashchange, a moment after the tap: wait for her page, then hold it part-way in.
        for (let i = 0; i < 60 && !document.querySelector('.page.anim-tab .allie-home'); i += 1) await new Promise((r) => { setTimeout(r, 4); });
        for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms; }
        const home = document.querySelector('.allie-home'), look = getComputedStyle(document.querySelector('.page'));
        return { at: ms, top: home.getBoundingClientRect().top, opacity: look.opacity, transform: look.transform, rising: getComputedStyle(home.querySelector('.allie-mid')).animationName };
      }, at));
      await shot(`10-allie-switch-${String(at).padStart(3, '0')}ms`, { x: 0, y: 0, width: 390, height: 300 });
      await page.evaluate(() => { for (const a of document.getAnimations()) a.play(); }); await page.waitForTimeout(500);
    }
    check(T('switching to Allie leaves no line at the top: the sky stays put while the content rises'), sky.every((f) => f.top === 0 && f.opacity === '1' && f.transform === 'none' && f.rising === 'pageTab'), sky);
    await shot('11-allie-top', { x: 0, y: 0, width: 390, height: 300 });
    await context.close();
  }

  /* ---- a screen too short to dock the drawer on (a phone on its side) ---- */
  {
    console.log('\nshort screen, 740×360');
    const context = await browser.newContext({ viewport: { width: 740, height: 360 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: PHONE });
    await context.addInitScript(HELPERS);
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`short: ${m.text()} ${m.location().url}`); });
    page.on('pageerror', (e) => problems.push(`short: ${e.message}`));
    await page.goto(site); await page.waitForSelector('#account-form'); await page.waitForTimeout(600);
    await page.fill('[name=login]', owner.email); await page.fill('[name=password]', owner.password);
    await page.click('#account-form [type=submit]'); await page.waitForSelector('.qa-grid', { timeout: 20000 });
    await page.waitForTimeout(1200); await page.evaluate(() => window.StudyApp.closeSheet());
    await page.evaluate('window.__scroll(500, 30)'); await page.waitForTimeout(450);
    const down = await page.evaluate(() => document.querySelector('.home-head').classList.contains('compact'));
    await page.evaluate('window.__scroll(460, 10)'); await page.waitForTimeout(450);
    const back = await page.evaluate(() => ({ open: !document.querySelector('.home-head').classList.contains('compact'), y: scrollY }));
    check('short: the header folds and blooms back here too', down && back.open && back.y === 460, { down, back });
    await page.evaluate('document.querySelector(".whatsnew").click()'); await page.waitForTimeout(700);
    const wide = await page.evaluate(() => { const drawer = document.querySelector('#wn-drawer'), box = drawer.querySelector('.wn-body').getBoundingClientRect(); return { position: getComputedStyle(drawer).position, open: drawer.classList.contains('open'), y: scrollY, top: Math.round(box.top), settled: !/opening|closing/.test(drawer.className) }; });
    check('short: the drawer cannot dock, so the page goes to the top and it opens there', wide.position === 'relative' && wide.open && wide.y === 0 && wide.top === 0 && wide.settled, wide);
    await page.evaluate('document.querySelector(".wn-close").click()'); await page.waitForTimeout(600);
    check('short: × closes it', await page.evaluate(() => !/open|closing/.test(document.querySelector('#wn-drawer').className)));
    await context.close();
  }

  console.log('\nbrowser errors: ' + (problems.length ? problems.join(' | ') : 'none'));
  check('no browser errors', problems.length === 0);
  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) console.log('failed: ' + fails.join(', '));
  await browser.close(); server.kill(); await mock.close(); fs.rmSync(dir, { recursive: true, force: true });
  process.exit(fails.length ? 1 : 0);
})().catch((error) => { console.error('crashed:', error); process.exit(1); });
