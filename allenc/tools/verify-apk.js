'use strict';
process.env.TZ ||= 'Asia/Kolkata'; // classes follow Indian time
/* Exercise the APK's *packaged* UI and SQL with Chromium. The test bridge
 * exists only in a Playwright page route; no HTTP server exposes database
 * commands. Android window/inset and native dialog behavior require a phone. */
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {DatabaseSync} = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright');
const root = path.resolve(__dirname,'..');
const apk = path.resolve(process.argv[2] || path.join(root,'apk','ALLEN-1.7-debug.apk'));
const out = process.env.SCREEN_DIR || path.join(root,'..','screenshots','apk');
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'apk-ui-'));
const db = new DatabaseSync(path.join(temp,'allenc.db'));
const mime = require('../server').MIME;
const errors = [];
let password = null;
let browser;
function transact(cmd, args) {
  try {
    const [sql,raw]=args;
    switch(cmd) {
      case 'sqlQuery': return JSON.stringify({rows:db.prepare(sql).all(...JSON.parse(raw))});
      case 'sqlExec': db.prepare(sql).run(...JSON.parse(raw));break;
      case 'sqlBatch':
        db.exec('BEGIN');
        try {
          for(const [stmt,params] of JSON.parse(sql))db.prepare(stmt).run(...params);
          db.exec('COMMIT');
        } catch(e){db.exec('ROLLBACK');throw e;}
        break;
      case 'hasAdminPassword':return password?'1':'0';
      case 'setAdminPassword':password=sql;db.prepare("INSERT OR REPLACE INTO admin (id,salt,hash) VALUES (1,'test','test')").run();break;
      case 'checkAdminPassword':return password && password===sql?'1':'0';
      case 'appInfo':return JSON.stringify({versionName:'1.7.11',versionCode:20});
      case 'dbInfo':return JSON.stringify({file:'allenc.db',sizeBytes:4096});
      case 'exportBackup':return JSON.stringify({ok:true,path:'/storage/emulated/0/Android/data/com.allenc.study/files/allen-backup.json'});
      case 'saveUpload':return JSON.stringify({ok:true,url:'/uploads/apk-test.mp3',size:16});
    }
    return '{"ok":true}';
  }catch(error){errors.push(error.message);return JSON.stringify({error:error.message});}
}
async function run() {
  fs.mkdirSync(out,{recursive:true});
  execFileSync('unzip',['-qq',apk,'assets/*','-d',temp]);
  const www=path.join(temp,'assets','www');
  db.exec(fs.readFileSync(path.join(temp,'assets/schema.sql'),'utf8'));
  browser=await chromium.launch({headless:true,channel:process.env.CHANNEL||undefined});
  const page = await browser.newPage({viewport:{width:390,height:798}, isMobile:true, hasTouch:true, serviceWorkers:'block'});
  page.setDefaultTimeout(9500);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url());
    if (url.hostname!=='127.0.0.1') {errors.push('Unexpected remote asset '+url.hostname);return route.abort();}
    if (url.pathname==='/__test_bridge') {
      const [cmd,args]=req.postDataJSON();
      return route.fulfill({body:transact(cmd,args),contentType:'text/plain'});
    }
    let relative=url.pathname.slice(1) || 'index.html';
    if(relative==='admin')relative='admin.html';
    assert.ok(!relative.includes('..'));
    const source=path.join(www,relative);
    if(!fs.existsSync(source)) {errors.push('Missing in APK: '+relative);return route.fulfill({status:404,body:''});}
    await route.fulfill({path:source,contentType:mime[path.extname(source)]||'application/octet-stream'});
  });
  await page.addInitScript(()=>{
    window.__permPolicy = { notification: true, camera: true, microphone: true, location: false };
    const bridge={
      isNative:()=> '1',
      setChrome:(light,surface)=>{window.chromeStyle={light,surface,top:''};},
      // The packaged UI must use the single atomic call (theme + surface + status-bar tint).
      setChromeState:(light,surface,top)=>{window.chromeStyle={light,surface,top:top||''};(window.__chromeCalls||(window.__chromeCalls=[])).push(top||'');},
      openExternal:url=>{window.__openedExternal=url;},
      toast:msg=>{window.__lastNativeToast=msg;},
      requestPermission:kind=>{
        setTimeout(()=>{
          if(window.__onNativePermission) window.__onNativePermission(JSON.stringify({kind,granted:Boolean(window.__permPolicy[kind])}));
        },15);
        return '1';
      },
    };
    for(const method of ['sqlQuery','sqlExec','sqlBatch','hasAdminPassword','setAdminPassword','checkAdminPassword','dbInfo','appInfo','exportBackup','saveUpload']) {
      bridge[method]=(...args)=>{
        const req=new XMLHttpRequest();
        req.open('POST','/__test_bridge',false);
        req.setRequestHeader('Content-Type','application/json');
        req.send(JSON.stringify([method,args]));
        return req.responseText;
      };
    }
    window.AllenNative=bridge;
  });
  const start='http://127.0.0.1:47111/';
  /* 1.6: the packaged app opens on the account screen, shows nothing of the default library and
   * asks Supabase for nothing until someone signs in (a remote request would land in `errors`). */
  const shipped=fs.readFileSync(path.join(www,'js/supabase-config.js'),'utf8');
  assert.ok(!/sb_secret_[a-z0-9]{8}|service_role['"]/i.test(shipped),'a secret key must never be packaged');
  if (/url:\s*'https:/.test(shipped)) {
    await page.goto(start);await page.waitForSelector('#account-form');
    assert.equal(await page.locator('.acct-tabs [role=tab]').count(),2);
    assert.ok(!/Sujal|3224/.test(await page.locator('body').innerText()));
    await page.goto(start+'admin');await page.waitForSelector('#login');
    assert.equal(await page.locator('.sidebar').count(),0);
    console.log('PASS: the packaged app asks for an account, in the app and in Admin, before showing anything');
  }
  // Everything below exercises the phone's own library, as with an empty supabase-config.js.
  await page.addInitScript(()=>{window.ALLEN_SUPABASE={url:'',publishableKey:''};});
  async function shot(name,selector) {
    await page.waitForSelector(selector);await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(210);
    const check=await page.evaluate(()=>({
      width:document.documentElement.scrollWidth,
      bars:[...document.querySelectorAll('.page-head')].filter(el=>!el.closest('.leaving')).length, // the old screen is still sliding out
      fakeStatus:document.querySelector('.device') ? document.querySelector('.device').getBoundingClientRect().height : 0,
      surface:window.chromeStyle.surface,
      theme:document.documentElement.dataset.theme,
    }));
    assert.equal(check.width,390);assert.equal(check.fakeStatus,0);assert.equal(check.surface,name==='class-detail');assert.ok(check.bars<=1);
    await page.screenshot({path:path.join(out,name+'.png')});
    console.log('PASS:',name,check);
  }
  await page.goto(start);await page.fill('[name=name]','Sujal Chobe');await page.fill('[name=code]','ALNC-2026');await page.tap('#gate-form button');
  await shot('home','.hero');
  await page.tap('.calendar-btn');await shot('planner','.week-strip');
  await page.locator('.slot-card',{hasText:'OFFLINE PHYSICS CLASS'}).tap();await shot('class-detail','.date-badge');
  await page.goto(start+'#/profile');await shot('profile','.profile-card');
  await page.tap('[data-action=theme]');
  await page.goto(start+'#/class/lec_phy_1');await page.tap('.mark');
  await page.waitForSelector('.mark[aria-pressed=true]');
  await page.goto('http://127.0.0.1:47123/#/class/lec_phy_1');
  await page.waitForSelector('.mark[aria-pressed=true]');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  assert.equal(await page.locator('#gate-form').count(),0);
  console.log('PASS: a new port and origin keep login, progress and theme in SQLite');
  /* Exercise all blueprint categories + native permission bridge from packaged APK assets */
  await page.goto(start+'#/profile');
  await page.tap('[data-action=theme]'); // back to dark mode
  await page.goto(start+'#/home');
  await page.waitForSelector('[data-action=wn-toggle]');
  await page.tap('[data-action=wn-toggle]');
  await page.waitForTimeout(350);
  assert.ok(await page.evaluate(()=>document.querySelector('#wn-drawer')?.classList.contains('open')));
  await page.tap('[data-action=wn-close]');

  await page.goto(start+'#/study');
  await shot('study','.tray');
  assert.equal(await page.locator('.book').count(),3);
  await page.locator('.book').first().tap();
  await shot('subject-chapters','.subject-hero');
  assert.ok((await page.locator('#view').innerText()).includes('21 chapters'));

  await page.goto(start+'#/doubts');
  await shot('allie','.allie-live');
  const allieChrome=await page.evaluate(()=>({top:window.chromeStyle.top,theme:document.documentElement.dataset.theme,atomic:(window.__chromeCalls||[]).length>0}));
  assert.ok(allieChrome.atomic,'the packaged UI uses AllenNative.setChromeState');
  assert.equal(allieChrome.top,allieChrome.theme==='light'?'#58b9ff':'#1a98e7');
  console.log('PASS: Allie tints the native status-bar strip with one atomic chrome update',allieChrome);
  await page.goto(start+'#/tests');
  await shot('tests','.report');
  assert.equal(await page.evaluate(()=>window.chromeStyle.top),'');
  console.log('PASS: leaving Allie clears the status-bar tint immediately (no blue strip over the next screen)');
  await page.goto(start+'#/your-tests');
  await shot('your-tests','.test-list');
  await page.goto(start+'#/test-result/test_minor_nov30');
  await shot('test-result','.res-hero');
  await page.tap('[data-action=res-tab][data-tab=subjects]');
  await page.waitForSelector('.report-card');

  await page.goto(start+'#/break');
  await shot('break','.mentor');
  await page.tap('[data-action=wb-help]');
  await page.fill('#sheet textarea','APK counsellor test');
  await page.tap('#sheet [type=submit]');
  await page.waitForTimeout(250);

  await page.goto(start+'#/personal-details');
  await shot('personal-details','.personal');
  await page.goto(start+'#/noticeboard');
  await shot('noticeboard','.notices');

  await page.goto(start+'#/settings');
  await shot('settings','.settings');
  await page.tap('[data-perm=camera]');
  await page.waitForTimeout(80);
  assert.equal(await page.locator('[data-perm=camera]').getAttribute('aria-checked'),'true');
  await page.tap('[data-perm=location]');
  await page.waitForTimeout(80);
  assert.equal(await page.locator('[data-perm=location]').getAttribute('aria-checked'),'false');
  assert.ok((await page.locator('#sheet').innerText()).includes('Permissions are disabled'));
  await page.tap('#sheet [data-action=close]');
  console.log('PASS: APK blueprint screens + native Android permission bridge verified');

  for (const alias of ['admin','admin.html']) {
    await page.goto(start+alias);await page.fill('#password','allen2026');await page.tap('#login-form button');await page.waitForSelector('.sidebar');
    if (alias === 'admin') {
      await page.tap('[data-tab=allie]');
      await page.waitForSelector('#allie-form');
      assert.ok((await page.locator('#content').innerText()).includes('APK counsellor test'));
      await page.evaluate(async()=>{
        await window.__nativeRequest('/api/admin/allie',{method:'POST',body:JSON.stringify({provider:'library',teacher:'APK Mentor'})});
      });
      const savedAllie = db.prepare("SELECT value FROM settings WHERE key='allie'").get();
      assert.ok(savedAllie && JSON.parse(savedAllie.value).teacher === 'APK Mentor');
    }
    await page.tap('#native-back-to-app');await page.waitForSelector('.qa-grid');
    console.log('PASS: APK admin sign in, SQLite Allie/request check and return via /'+alias);
  }
  assert.deepEqual(errors,[]);
}
run().catch(err=>{console.error(err,errors);process.exitCode=1;}).finally(async()=>{
  await browser?.close(); db.close();fs.rmSync(temp,{recursive:true,force:true});
});
