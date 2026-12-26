'use strict';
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
const apk = path.resolve(process.argv[2] || path.join(root,'apk','ALLEN-1.2-debug.apk'));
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
      case 'appInfo':return JSON.stringify({versionName:'1.2.0'});
      case 'dbInfo':return JSON.stringify({file:'allenc.db'});
    }
    return '{"ok":true}';
  }catch(error){errors.push(error.message);return JSON.stringify({error:error.message});}
}
async function run() {
  fs.mkdirSync(out,{recursive:true});
  execFileSync('unzip',['-qq',apk,'assets/*','-d',temp]);
  const www=path.join(temp,'assets','www');
  db.exec(fs.readFileSync(path.join(temp,'assets/schema.sql'),'utf8'));
  browser=await chromium.launch({headless:true});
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
    const bridge={isNative:()=> '1', setChrome:(light,surface)=>{window.chromeStyle={light,surface};}};
    for(const method of ['sqlQuery','sqlExec','sqlBatch','hasAdminPassword','setAdminPassword','checkAdminPassword','dbInfo','appInfo']) {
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
  async function shot(name,selector) {
    await page.waitForSelector(selector);await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(210);
    const check=await page.evaluate(()=>({
      width:document.documentElement.scrollWidth,
      bars:document.querySelectorAll('.page-head').length,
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
  for (const alias of ['admin','admin.html']) {
    await page.goto(start+alias);await page.fill('#password','allen2026');await page.tap('#login-form button');await page.waitForSelector('.sidebar');
    await page.tap('#native-back-to-app');await page.waitForSelector('.qa-grid');
    console.log('PASS: APK admin sign in and return via /'+alias);
  }
  assert.deepEqual(errors,[]);
}
run().catch(err=>{console.error(err,errors);process.exitCode=1;}).finally(async()=>{
  await browser?.close(); db.close();fs.rmSync(temp,{recursive:true,force:true});
});
