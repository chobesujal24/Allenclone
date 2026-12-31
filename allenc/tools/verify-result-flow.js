/* Browser integration with real server.js + mocked Supabase and ALLEN contract responses.
 * No live sign-in is simulated or claimed: use a real account to verify the private API. */
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),net=require('net');
const {spawn}=require('child_process');
const {chromium}=require('playwright');
const ROOT=path.join(__dirname,'..');
let pass=0; const failures=[];
const check=(n,v,info)=>{if(v){pass++;console.log('  PASS  '+n)}else{failures.push(n);console.log('  FAIL  '+n,info||'')}};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p))})});
(async()=>{
 const mock=await require('../tests/mock-supabase')(); const email='owner@test.example',password='account-password';
 const uid=mock.sql.addUser(email,password); mock.sql.claim(email);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'allen-browser-')); const port=await freePort(); const site=`http://127.0.0.1:${port}`;
 const server=spawn(process.execPath,['--disable-warning=ExperimentalWarning','server.js'],{cwd:ROOT,stdio:'ignore',env:{...process.env,PORT:String(port),HOST:'127.0.0.1',SUPABASE_URL:mock.url,SUPABASE_PUBLISHABLE_KEY:mock.key,ALLENC_OWNER_EMAIL:'',SESSION_SECRET:'browser-test',ALLENC_DB:path.join(tmp,'a.db')}});
 let browser;
 try{
  for(let i=0;i<80;i++){if(await fetch(site+'/api/health').then(r=>r.ok,()=>false))break;await delay(100)}
  browser=await chromium.launch(); console.log('Chromium '+browser.version());
  for(const theme of ['dark','light']){
   const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
   await context.addInitScript(t=>localStorage.setItem('allenc.theme',t),theme);
   const page=await context.newPage(); const errors=[]; const calls=[];
   page.on('pageerror',e=>errors.push(e.message));
   const shot=async name=>{if(process.env.SCREEN_DIR){fs.mkdirSync(process.env.SCREEN_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.SCREEN_DIR,theme+'-'+name+'.png'),fullPage:false})}};
   const T=n=>theme+': '+n;
   const api=(url,method='GET',body)=>page.evaluate(async({url,method,body})=>{
    const res=await fetch(url,{method,headers:{'Content-Type':'application/json',...window.AllenCloud.headers()},...(body?{body:JSON.stringify(body)}:{})}); const data=await res.json(); if(!res.ok)throw new Error(data.error); return data;
   },{url,method,body});
   await page.route('**/api/admin/allen/request',async route=>{
    const ask=route.request().postDataJSON();const endpoint=new URL(ask.url).pathname;const data=ask.body?JSON.parse(ask.body):{};calls.push({endpoint,body:data,headers:ask.headers});
    let status=200,body={data:[]},headers={};
    if(endpoint.endsWith('sendOtp')){if(data.country_code==='91'&&data.persona_type==='STUDENT'&&data.otp_type==='SHARED_DEFAULT')body={data:{transaction_id:'browser-transaction'}};else{status=400;body={message:'Bad sendOtp payload'}}}
    if(endpoint.endsWith('verifyOtp')){if(data.transaction_id!=='browser-transaction'||data.otp!==123456||data.otp_type!=='SHARED_DEFAULT'){status=401;body={message:'Wrong OTP'}}else{headers={'x-access-token':'browser-access','x-refresh-token':'browser-refresh'};body={data:{session_id:'browser-session'}}}}
    if(endpoint==='/api/v1/tests/student-tests:byCompletionStatus')body={data:{tests:[{testId:'BROWSER-T1',title:'Browser API Test',date:'2027-03-05',status:'completed',score:40,maxMarks:100,rank:4,totalStudents:5,percentile:40,scoreDistribution:{total:5,complete:true,includesSelf:true,originalScore:40,buckets:[100,80,60,40,20].map(score=>({score,count:1}))}}]}};
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({status,headers,body:JSON.stringify(body)})});
   });
   await page.goto(site);await page.waitForSelector('#account-form');await page.waitForTimeout(450);
   const logo=await page.locator('.login-wordmark img').evaluate(i=>({src:i.getAttribute('src'),loaded:i.complete&&i.naturalWidth>0,w:i.clientWidth,h:i.clientHeight}));
   check(T('sign-in uses the authentic ALLEN wordmark without stretching'),logo.src.includes('allen-wordmark')&&logo.loaded&&Math.abs(logo.w/logo.h-54/16)<.2,logo);
   check(T('sign-in keeps Supabase primary and ALLEN optional'),/Supabase/.test(await page.innerText('body'))&&/optional/.test(await page.innerText('body')));
   await page.click('[data-acct=up]');await page.waitForTimeout(150);
   check(T('new-account flow has both steps inside the full-width form'),await page.evaluate(()=>{const f=document.querySelector('#account-form');return f.getBoundingClientRect().width>=300&&f.contains(document.querySelector('.acct-flow'))&&f.innerText.includes('Step 2')}));
   await shot('create-account');
   await page.click('[data-acct=in]');await page.fill('[name=login]',email);await page.fill('[name=password]',password);await page.click('#account-form [type=submit]');await page.waitForSelector('.qa-grid',{timeout:20000});await page.waitForTimeout(700);
   await page.goto(site+'/admin');await page.waitForSelector('.side-btn[data-tab=allen]');await page.click('.side-btn[data-tab=allen]');
   await page.waitForSelector('#allen-connect');await page.fill('#allen-phone','9876543210');await page.click('#allen-connect [type=submit]');await page.waitForSelector('#allen-otp');
   await page.fill('#allen-otp','000000');await page.click('#allen-connect [type=submit]');await page.waitForTimeout(200);
   check(T('invalid OTP is shown in Admin without losing the transaction'),/Wrong OTP/.test(await page.innerText('.connection-error'))&&await page.locator('#allen-otp').count()===1);
   await page.fill('#allen-otp','123456');await page.click('#allen-connect [type=submit]');await page.waitForSelector('[data-connect=disconnect]');
   check(T('valid OTP reaches verify endpoint and connects'),calls.some(c=>c.endpoint.endsWith('verifyOtp')&&c.body.otp===123456&&c.body.transaction_id==='browser-transaction'&&c.body.otp_type==='SHARED_DEFAULT'));
   check(T('password and OTP never enter browser persistence'),await page.evaluate(()=>!Object.keys(localStorage).filter(k=>k.startsWith('allen.auth.')).some(k=>/123456|account-password/.test(localStorage[k]))));
   for(const group of ['schedule','notices','chapters'])await page.locator(`[data-group=${group}]`).uncheck();
   await page.click('[data-connect=run]');await page.waitForTimeout(900);
   check(T('API coverage shows attempted test endpoints'),await page.locator('.connection-coverage code').count()>=2);
   await shot('connection');
   await page.click('.side-btn[data-tab=tests]');await page.waitForTimeout(150);
   const row=page.locator('.test-row').filter({hasText:'Browser API Test'});await row.locator('[data-do=open]').click();await page.waitForTimeout(100);
   if(!await page.getByLabel('Marks scored',{exact:true}).count())await page.click('[data-do=pane][data-id=marks]');
   await page.getByLabel('Marks scored',{exact:true}).fill('90');await page.click('.save-bar [data-do=save]');await page.waitForTimeout(450);
   let data=await api('/api/admin/data');let doc=JSON.parse(data.settings.workspace);let result=doc.testsCatalog.find(t=>t.sourceId==='BROWSER-T1');
   check(T('first user edit is protected and recalculates from full cohort'),result.score===90&&result.localEdited===true&&result.ranks[0].rank===2&&result.ranks[0].percentile==='80',result.ranks);
   await page.getByLabel('Marks scored',{exact:true}).fill('50');await page.click('.save-bar [data-do=save]');await page.waitForTimeout(450);
   data=await api('/api/admin/data');doc=JSON.parse(data.settings.workspace);result=doc.testsCatalog.find(t=>t.sourceId==='BROWSER-T1');
   check(T('second user edit remains allowed and rank changes again'),result.score===50&&result.localEdited===true&&result.ranks[0].rank===4&&result.ranks[0].percentile==='40',result.ranks);
   await page.evaluate(()=>window.AllenCloud.sync());
   const cloudRow=mock.state.workspaces.find(r=>r.owner_id===uid).payload.settings.workspace.testsCatalog.find(t=>t.sourceId==='BROWSER-T1');
   check(T('Supabase workspace stores the latest score and protection flag'),cloudRow.score===50&&cloudRow.localEdited===true,cloudRow);
   await shot('protected-edit');
   await page.click('.side-btn[data-tab=allen]');await page.click('[data-connect=run]');await page.waitForTimeout(650);
   data=await api('/api/admin/data');result=JSON.parse(data.settings.workspace).testsCatalog.find(t=>t.sourceId==='BROWSER-T1');
   check(T('another ALLEN import cannot replace the repeatedly edited test'),result.score===50&&result.ranks[0].rank===4);
   const id=result.id;
   await page.goto(site);await page.waitForSelector('.qa-grid');await page.waitForTimeout(350);
   for(const [label,hash] of [['Home','#/home'],['Study','#/study-home'],['Profile','#/profile'],['Settings','#/settings'],['Tests','#/tests'],['Result','#/test-result/'+id],['Break','#/break']]){
    await page.evaluate(h=>location.hash=h,hash);await page.waitForTimeout(260);
    const text=await page.innerText('#view');
    check(T(label+' has no sync/connection/lock indicators'),!/Synced|Syncing|Saved locally|Edited locally|Reconnect needed|ALLEN Sync|Protected from/i.test(text)&&await page.locator('[data-sync],.sync-row,.sync-chip').count()===0);
    check(T(label+' fits the viewport'),await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
    if(label==='Result'){check(T('student result stays clean with zero internal rank-note text'),!/not an official|cohort/i.test(text)&&await page.locator('.rank-context').count()===0);await shot('result')}
   }
   await page.evaluate(()=>{location.hash='#/home';document.getElementById('toast').textContent='';document.getElementById('toast').classList.remove('show')});await page.waitForTimeout(300);
   const cdp=await context.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:195,y:320}]});for(let i=1;i<=12;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:195,y:320+i*14}]});await page.waitForTimeout(16)}await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(1000);
   check(T('pull-to-refresh is silent and spinner retracts'),await page.evaluate(()=>!document.getElementById('toast').classList.contains('show')&&!document.querySelector('.pull').classList.contains('busy')));
   check(T('no page errors'),errors.length===0,errors);await context.close();
  }
 }finally{if(browser)await browser.close();server.kill();await mock.close();fs.rmSync(tmp,{recursive:true,force:true})}
 console.log(`\n${pass} passed, ${failures.length} failed`);if(failures.length){console.log('failed: '+failures.join(', '));process.exitCode=1}
})().catch(e=>{console.error('browser suite crashed:',e);process.exit(1)});
