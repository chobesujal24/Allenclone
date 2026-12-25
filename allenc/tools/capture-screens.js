'use strict';
// Run against either deployment. The calendar and class are reached by tapping
// real SQLite/API records, not by injecting illustrative data into the page.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const OUT = process.env.SCREEN_DIR || path.resolve(__dirname, '../../screenshots');
const BASE = process.env.PREVIEW_BASE || 'http://127.0.0.1:3000';
const scale = !!process.env.REFERENCE_SCALE;
// 405 x 897 at 8/3 DPR gives the exact reference raster, 1080 x 2392.
const W = scale ? 405 : 390;
const H = scale ? 897 : 844;
const DPR = scale ? 8/3 : 1;
// Landmarks read from the provided screenshots, in physical reference pixels.
// Profiles use safe contact examples; changing content is allowed to reflow.
// The reference photos include the phone's OS status bar. The app itself has
// no simulated status bar; compare app content after removing that 126px
// physical offset. The fixed bottom nav stays anchored to the screen bottom.
const reference = {
  home:{'.whatsnew':[410,36,260,96], '.course':[0,180,1080,106], '.qa-grid':[0,478,1080,566],
    '.hero':[29,1115,1022,480],'.schedule':[0,1672,1080],'.nav':[0,2238,1080,154]},
  planner:{'.page-head':[0,0,1080,168],'.week-strip':[0,288,1080,147],'.slot-card':[38,558,1004,172]},
  'class-detail':{'.page-head':[0,0,1080,168],'.class-card':[0,168,1080,355],'.date-badge':[886,293,156,192]},
  profile:{'.profile-card':[38,212,1004,414],'.theme-card':[38,722,1004,153],'.row':[38,929,1004,141]},
};

(async () => {
  fs.mkdirSync(OUT, {recursive:true});
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage({ viewport:{width:W,height:H},deviceScaleFactor:DPR, isMobile:true, hasTouch:true, colorScheme:'dark',locale:'en-IN' });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400 && r.status()!==401)errors.push(`${r.status()} ${r.url()}`);});
    // Only the capture clock is fixed for reference-scale comparisons, never
    // the app's date or the actual graduation of live classes.
    if (scale) {
      const date=new Date(); date.setHours(11,13,0,0);
      await page.clock.setFixedTime(date);
    }
    async function shot(name,sel) {
      await page.locator(sel).first().waitFor({state:'visible'});
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(260);
      const checks = await page.evaluate(()=>{
        const all=q=>[...document.querySelectorAll(q)];
        const bounds = el=>{const b=el.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(x=>Math.round(x*devicePixelRatio));};
        const selectors=['.whatsnew','.course','.quick h2','.qa-grid','.hero','.schedule','.nav','.page-head','.month-row','.week-strip','.slot-card','.class-card','.date-badge','.profile-card','.theme-card','.row'];
        const blocks=Object.fromEntries(selectors.filter(s=>document.querySelector(s)).map(s=>[s,bounds(document.querySelector(s))]));
        const clipped = all('h1,h2,.qa-label,.nav-btn,.hero-kicker,.goal,.slogan,.row-label,.profile-line,.class-title,.slot-title,.slot-kicker,.chip,.slot-time,.meta-row,.month-name,.theme-card').filter(el=>{
          const b=el.getBoundingClientRect();
          return b.left<-.5 || b.right>document.documentElement.clientWidth+.5 || el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+2;
        }).map(el=>el.className+':'+el.textContent);
        return {width:document.documentElement.scrollWidth, nav:all('.nav').length, bars:all('.page-head').length, status:all('.device:not([hidden])').length,clipped,blocks,theme:document.documentElement.dataset.theme};
      });
      console.log(name,JSON.stringify(checks));
      if (scale && reference[name]) {
        let largest=0;
        for (const [selector, expected] of Object.entries(reference[name])) {
          const actual=checks.blocks[selector];
          const offset=Math.max(...expected.map((n,i)=>Math.abs(n-actual[i])));
          if (offset>4) errors.push(`${name} ${selector}: ${offset}px from reference box`);
          largest=Math.max(largest,offset);
        }
        console.log(name,'largest reference landmark offset:',largest,'px');
      }
      await page.screenshot({path:path.join(OUT,`${name}.png`),animations:'disabled'});
      if(checks.width>W || checks.clipped.length || checks.bars>1 || checks.status!==0 || checks.nav!==Number(name==='home')) errors.push(`${name}: overflow or duplicate chrome`);
      if(checks.theme!==(name.endsWith('light')?'light':'dark'))errors.push(`${name}: unexpected theme`);
    }
    await page.goto(BASE+'/',{waitUntil:'networkidle'});
    await page.locator('.qa-grid,.gate').first().waitFor();
    if (await page.locator('#gate-form').count()) {
      await page.fill('[name=name]','Sujal Chobe');
      if (await page.locator('[name=code]').count()) await page.fill('[name=code]',process.env.STUDENT_CODE || 'ALNC-2026');
      await page.tap('.gate [type=submit]');
    }
    await shot('home','.qa-grid');
    assert.equal(await page.locator('.qa').count(),7);
    assert.equal(await page.locator('.qa-new-tag').count(),2);
    const schedule = page.locator('.schedule');
    assert.equal(await schedule.locator('.sched-card').count(),3);
    await schedule.locator('[data-action=tab-tomorrow]').tap();
    const tomorrow = await page.evaluate(async()=>{
      const d = new Date(); d.setDate(d.getDate()+1);
      return (await (await fetch('/api/content')).json()).lectures.filter(l=>l.scheduledAt && new Date(l.scheduledAt).toDateString() === d.toDateString()).map(l=>`#/class/${l.id}`).sort();
    });
    const shown = await schedule.locator('.sched-card').evaluateAll(els=>els.map(el=>el.dataset.go).sort());
    assert.deepEqual(shown,tomorrow);
    await schedule.locator('[data-action=tab-today]').tap();
    await page.tap('.calendar-btn');
    await shot('planner','.week-strip');
    assert.equal(await page.locator('.week-day').count(),7);
    assert.equal(await page.locator('.week-day.active').count(),1);
    assert.equal(await page.locator('.slot-card').count(),3);
    const date=await page.locator('.week-day.active').getAttribute('aria-label');
    await page.tap('[data-action=week-next]');
    assert.notEqual(await page.locator('.week-day.active').getAttribute('aria-label'),date);
    await page.tap('[data-action=week-prev]');
    assert.equal(await page.locator('.week-day.active').getAttribute('aria-label'),date);
    await page.locator('.slot-card').filter({hasText:'OFFLINE PHYSICS CLASS'}).tap();
    await shot('class-detail','.class-card');
    assert.equal(await page.locator('.player,.note-row').count(),0);
    await page.tap('.back-btn'); await page.waitForSelector('.week-strip');
    await page.tap('.back-btn'); await page.waitForSelector('.course');
    await page.tap('[aria-label=Profile]');
    await shot('profile','.profile-card');
    await page.tap('[data-action=theme]');
    await page.reload({waitUntil:'networkidle'});
    await shot('profile-light','.theme-card');
    await page.tap('[data-action=theme]');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    assert.deepEqual(errors,[]);
    console.log('PASS: mobile navigation, date changes, theme persistence, geometry and all resources');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1;});
