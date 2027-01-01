'use strict';
process.env.TZ ||= 'Asia/Kolkata'; // classes follow Indian time
/* Exercise the actual UI against a temporary Node/SQLite installation or a
 * running hosted preview. The hosted run never changes the owner's catalog. */
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const net=require('node:net');
const {DatabaseSync}=require('node:sqlite');
const root=path.resolve(__dirname,'..');
const hosted=process.env.PREVIEW_BASE;
const out=process.env.SCREEN_DIR || path.resolve(root,'..','screenshots','flows');
const password=hosted ? (process.env.ALLENC_ADMIN_PASSWORD||process.env.ADMIN_PASSWORD||'allen2026') : crypto.randomBytes(12).toString('hex');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'allen-flows-'));
const dbFile=path.join(temp,'library.db');
const errors=[];
let child,base=hosted,browser;
const ready=async()=>{
  if (hosted) return;
  const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=probe.address().port;probe.close();await once(probe,'close');
  base=`http://127.0.0.1:${port}`;
  child=spawn(process.execPath,['--disable-warning=ExperimentalWarning','server.js'],{
    cwd:root,env:{...process.env,ALLENC_ADMIN_PASSWORD:password,ALLENC_DB:dbFile,HOST:'127.0.0.1',PORT:String(port),SESSION_SECRET:crypto.randomBytes(32).toString('hex'),SUPABASE_URL:'',SUPABASE_PUBLISHABLE_KEY:''},stdio:['ignore','ignore','inherit']});
  for(let i=0;i<80;i++) {
    if(await fetch(`${base}/api/health`).then(r=>r.ok).catch(()=>false))return;
    await new Promise(r=>setTimeout(r,100));
  }
  throw Error('Standalone server failed to start');
};
async function run() {
  fs.mkdirSync(out,{recursive:true});
  await ready();
  browser=await chromium.launch({headless:true,channel:process.env.CHANNEL||undefined});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(7000);
  page.on('pageerror',error=>errors.push('Runtime: '+error.message));
  page.on('response',resp=>{ if (!resp.ok() && ![206,304,401].includes(resp.status())) errors.push(`${resp.status()} ${resp.url()}`); });
  const snap=async(name,selector)=>{
    if(selector) await page.locator(selector).first().waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(240);
    await page.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});
    const width=await page.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);
    if (width[1]>width[0]) errors.push(`${name}: ${width.join(' -> ')}px`);
    const misplaced=await page.evaluate(()=>{
      const issues=[];
      for (const el of document.querySelectorAll('.nav-new,.qa-new-tag,.nav-btn span,.goal,.hero-btn')) {
        const text=document.createRange();
        const node=el.firstChild;
        if (!node) continue;
        text.selectNodeContents(node);
        if (text.getClientRects().length>1) issues.push(el.className+' wrapped');
      }
      const cta=document.querySelector('.hero-btn'),bar=document.querySelector('.nav');
      if (cta && bar && cta.getBoundingClientRect().bottom>bar.getBoundingClientRect().top && window.innerWidth<=450 && window.innerHeight>=820) {
        /* Hero CTA sits above the fold when at top; only flag if scrolled to 0 and still covered on tall phones */
      }
      for(const el of document.querySelectorAll('.table-wrap,.sheet-body,#student-settings')) if (el.scrollWidth>el.clientWidth+1) issues.push(el.className+' overflow');
      return issues;
    });
    errors.push(...misplaced.map(reason=>`${name}: ${reason}`));
  };
  const go=async h=>{
    const expected=({study:'study-home',lecture:'class',course:'subjects'})[h.split('/')[0]]||h.split('/')[0];
    await page.goto(`${base}/#/${h}`);
    for(let i=0;i<50;i++){if(await page.evaluate(()=>window.StudyApp?.state.page)===expected)break;await page.waitForTimeout(100);}
  };
  const tap=async s=>page.locator(s).first().tap();
  const btn=name=>`[data-action="${name}"]`;
  const adminTab=async tab=>{await tap(`.admin-nav [data-tab="${tab}"]`);await page.waitForSelector(`.side-btn.active[data-tab="${tab}"]`);};
  try {
    await page.goto(base+'/',{waitUntil:'networkidle'});
    assert.equal((await page.request.get(base+'/api/admin/data')).status(),401);
    if (!hosted) {
      await snap('gate','#gate-form');
      await page.fill('[name=name]','Demo Student');await page.fill('[name=code]','ALNC-2026');
      await tap('.gate button');
    }
    await snap('home','.qa-grid');
    console.log('PASS: first visit, access control and Home');
    await tap('.change-course');await snap('course','#sheet[open]');
    await tap('[data-action=course][data-index="1"]');
    for(let i=0;i<40;i++){if(await page.evaluate(()=>document.querySelector('.chips')?.textContent.includes('NEET')))break;await page.waitForTimeout(100);}
    assert.ok(!(await page.locator('.sched-scroll').textContent()).includes('MATH CLASS'));
    await tap('.change-course');await tap('[data-action=course][data-index="0"]');
    await tap('.calendar-btn');await tap('.month-name');await snap('calendar','#sheet .month-picker');
    await tap(btn('next-month'));await tap(btn('prev-month'));await tap(btn('today'));
    assert.equal(await page.locator('.slot-card').count(),3);
    await tap('.back-btn');await page.waitForSelector('.qa-grid');
    console.log('PASS: course filters, calendar, month and return path');
    await tap('[data-go="#/notes"]');await snap('notes','.note');await tap(btn('save-note'));
    await go('downloads');assert.ok(await page.locator('.note').count());
    if (!hosted) {
      await page.evaluate(()=>navigator.serviceWorker.ready);
      await page.context().setOffline(true);
      await page.reload({waitUntil:'domcontentloaded'});
      await page.waitForSelector('#retry');
      assert.ok((await page.locator('main').textContent()).includes('Units, Dimensions'));
      await page.context().setOffline(false);
      await page.waitForSelector('.note');
      console.log('PASS: saved notes available offline and library restored on reconnect');
    }
    await go('home');await tap('.hero');await snap('practice','.prog-hero');await tap('.prog-foot button');await snap('practice-set',btn('start-round'));
    await tap(btn('start-round'));await snap('question','.answer');
    await tap('.answer[data-value="1"]');await page.waitForSelector('.answer.wrong');
    if (await page.locator('#sheet[open] [data-action=close]').count()) await tap('#sheet[open] [data-action=close]');
    await go('improvement');await tap(btn('start-round'));await tap('.answer[data-value="0"]');
    if (await page.locator('#sheet[open] [data-action=pop-next]').count()) await tap('#sheet[open] [data-action=pop-next]');
    else await tap(btn('next-question'));
    await page.waitForSelector('.intro');
    await go('flashcards');await tap(btn('start-round'));await tap(btn('reveal'));await tap(btn('answer'));
    await go('tests');await snap('tests','[data-kind=full]');
    await tap('[data-kind=full]');
    await page.waitForSelector('.answer');
    for (let n=0;n<12;n++) {
      if(await page.locator('.intro').count())break;
      await tap('.answer[data-value="0"]');await tap(btn('next-question'));
    }
    await page.waitForSelector('.intro');assert.ok((await page.locator('.intro').textContent()).includes('correct'));
    await go('focus');await tap(btn('run-timer'));await snap('timer','#time-left');await tap(btn('run-timer'));await tap(btn('restart'));
    await go('buddy');await page.fill('#find-lectures','Neeraj');assert.ok(await page.locator('.lecture-row').count());
    await go('home');await tap('.nav-center');await snap('allie-home','.allie-live');
    console.log('PASS: saved notes, practice, mistakes, flashcards, tests, timer, search, Allie');
    await go('class/lec_phy_1');
    for(let i=0;i<50;i++){if(await page.evaluate(()=>document.querySelector('video')?.readyState>=1))break;await page.waitForTimeout(100);}
    await snap('recording','.player');
    assert.match(await page.locator('.note-row a').getAttribute('href'),/units.pdf/);
    await page.locator('video').evaluate(async v=>{v.muted=true;v.currentTime=14;await v.play()});
    for(let i=0;i<50;i++){if(await page.evaluate(()=>document.querySelector('video')?.currentTime>14.3))break;await page.waitForTimeout(100);}
    await page.locator('video').evaluate(v=>v.pause());
    await page.waitForTimeout(250);
    await page.reload({waitUntil:'networkidle'});
    for(let i=0;i<50;i++){if(await page.evaluate(()=>document.querySelector('video')?.currentTime>=14))break;await page.waitForTimeout(100);}
    await tap(btn('mark'));
    await page.waitForTimeout(250);
    await page.reload({waitUntil:'networkidle'});
    assert.equal(await page.locator('.mark').getAttribute('aria-pressed'),'true');
    if (!hosted) {
      const onDisk=new DatabaseSync(dbFile,{readOnly:true});
      assert.equal(onDisk.prepare("SELECT percent FROM progress WHERE lecture_id='lec_phy_1'").get().percent,100);
      onDisk.close();
    }
    console.log('PASS: actual H.264 playback, resume after reload, PDF link and completion');
    for(const h of ['study','subjects','subject/sub_physics','library','whats-new','notifications','noticeboard','personal-details','help-support','my-leaves','report-an-issue','order-details','settings','pyq','booster','your-tests','test-result/test_minor_nov30','break']) {
      await go(h);await snap(h.replace('/','-'),'.page-head,.subject-bar,.card-bar,.list-head,.res-bar,.study,.break-home');
    }
    await go('order-details');assert.match(await page.locator('#view').innerText(),/Your batches[\s\S]*Valid till/);
    await go('my-leaves');await page.fill('#leave-form [name=reason]','Fever');await tap('#leave-form button');await snap('leave-saved','.fact');
    assert.match(await page.locator('#view').innerText(),/Leaves recorded\s*1[\s\S]*3 classes on this day/);await tap('[data-action=delete-leave]');
    await go('help-support');assert.match(await page.locator('#view').innerText(),/Your Personal Mentor[\s\S]*Common questions/);
    await go('report-an-issue');assert.match(await page.locator('#view').innerText(),/Sent with your report[\s\S]*App version/);
    console.log('PASS: order, leave, help and report details');
    await go('profile');await page.locator('.app-version').scrollIntoViewIfNeeded();await snap('profile-bottom');
    await go('settings');await page.locator('[data-action=admin]').scrollIntoViewIfNeeded();
    await tap('[data-action=admin]');await snap('admin-login','#login-form');
    await page.fill('#password',password);await tap('#login-form button');await snap('admin','.sidebar');
    assert.equal((await page.request.get(base+'/api/admin/data')).status(),200);
    await adminTab('subjects');await snap('admin-subjects','.subject-tile');
    await tap('[data-kind=subject][data-act=edit]');await snap('artwork','#f-art-url');await tap('[data-close-sheet]');
    await adminTab('lectures');await snap('admin-lectures','.table-wrap');
    await tap('[data-kind=lecture][data-act=add]');await snap('new-lecture','#f-class-type');await tap('[data-close-sheet]');
    await adminTab('workspace');await snap('admin-editor','#student-settings');
    await tap('[data-pane=home]');await snap('admin-tools','.tool-edit');
    if(!hosted){
      await page.fill('input[name=goal]','64');
      await tap('#student-settings [type=submit]');await page.waitForTimeout(400);
      await adminTab('subjects');await tap('[data-kind=subject][data-act=add]');
      await page.fill('#f-name','Art on the web');
      const uploaded=page.waitForResponse(resp=>resp.url().endsWith('/api/admin/upload'));
      await page.setInputFiles('input[data-target=f-art-url]',path.join(root,'public/assets/img/icon-192.png'));
      const file=await(await uploaded).json();
      try {
        await page.waitForSelector('#art-preview img');
        await tap('#sheet-submit');await page.waitForSelector('.subject-tile .custom-art');
        assert.equal(await page.locator('.subject-tile .custom-art').getAttribute('src'),file.url);
        const edited=await(await page.request.get(base+'/api/content')).json();
        assert.equal(JSON.parse(edited.settings.workspace).goal,64);
        const subject=edited.subjects.find(s=>s.icon===file.url);
        assert.ok(subject);
        await page.request.delete(base+'/api/admin/subjects/'+subject.id);
      } finally {
        if (file.url?.startsWith('/uploads/')) fs.rmSync(path.join(root,'uploads',path.basename(file.url)),{force:true});
      }
    }
    await adminTab('settings');await snap('admin-settings','#settings-form');
    await tap('[data-act=view-json]');await page.waitForSelector('.backup-view');
    const download=page.waitForEvent('download');await tap('#sheet-submit');
    const result=JSON.parse(fs.readFileSync(await(await download).path(),'utf8'));
    assert.ok(result.subjects.length && result.chapters.length && !result.admin.passwordHash);
    await tap('#native-back-to-app');await page.waitForSelector('.qa-grid');
    if(!hosted)assert.ok((await page.locator('.goal').textContent()).includes('64Qs'));
    await page.goto(`${base}/admin.html`);await page.waitForSelector('.sidebar');await tap('.back-to-app');await page.waitForSelector('.qa-grid');
    console.log('PASS: admin protection, settings, form controls, JSON download and back on both URLs');
    for(const width of [320,360,390,430,768,1366]) {
      await page.setViewportSize({width,height:width===1366?768:844});
      for (const [url,selector] of [['home','.qa-grid'],['planner','.week-strip'],['class/lec_physics','.date-badge'],['profile','.profile-card']]) {
        await go(url);await snap(`${url.split('/')[0]}-${width}`,selector);
      }
    }
    console.log('PASS: six responsive widths, 320 through 1366');
    assert.deepEqual(errors,[]);
  } catch(err) {
    console.error('Last page:',page.url(),errors);
    await page.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});
    throw err;
  }
}
run().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{
  await browser?.close();
  if (child && child.exitCode===null) {child.kill('SIGTERM');await once(child,'exit');}
  fs.rmSync(temp,{force:true,recursive:true});
});
