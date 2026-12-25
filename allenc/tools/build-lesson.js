'use strict';
// Rebuild the self-contained sample recording and handout with Playwright and
// ffmpeg. This script is not part of the served app or Android installation.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const src=path.resolve(__dirname,'../public/assets');
const out=path.join(src,'lessons');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'units-'));
const pages = [
  ['Units and dimensions','speed = distance / time','Units describe the scale of a measurement. Dimensions describe its physical nature.','m / s'],
  ['Base quantities','mass · length · time','For mechanics, begin with the kilogram, metre and second. Their dimensions are M, L and T.','M  L  T'],
  ['Velocity and acceleration','a = change in velocity / time','Velocity is length per time. Divide by time again to get acceleration: metres per second squared.','L T⁻²'],
  ['Derive a new unit','force = mass × acceleration','One newton accelerates one kilogram at one metre per second squared.','M L T⁻²'],
  ['Check an equation','s = ut + ½ at²','Both terms on the right have dimension L. A dimensional check catches missing powers of time.','L = L'],
  ['Measurement uncertainty','relative error = 0.2 / 20','If the measured length is 20.0 ± 0.2 cm, multiply the relative error by 100 to find the percentage error.','1%'],
];
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({viewport:{width:960,height:540}});
    const html=path.join(tmp,'slides.html');
    fs.writeFileSync(html,`<!doctype html><meta charset="utf-8"><title>Physics · Units and dimensions</title><style>
      @font-face{font-family:J;src:url('${pathToFileURL(path.join(src,'fonts/plusjakartasansbold.ttf'))}');font-weight:700}
      @font-face{font-family:J;src:url('${pathToFileURL(path.join(src,'fonts/plusjakartasansregular.ttf'))}')}
      @page{size:960px 540px;margin:0}*{box-sizing:border-box;margin:0}
      body{font:24px/1.5 J,sans-serif;color:white}
      section{width:960px;height:540px;position:relative;padding:62px 60px;break-after:page;background:radial-gradient(ellipse at top right,#17625b,#0d272a 65%);overflow:hidden}
      section:before{position:absolute;content:'';inset:0;background-image:linear-gradient(#7edcca11 1px,transparent 1px),linear-gradient(90deg,#7edcca11 1px,transparent 1px);background-size:44px 44px;transform:skew(-12deg) scale(1.2)}
      article{position:relative;max-width:540px}header{font-size:17px;letter-spacing:2px;font-weight:700;color:#66eace}h1{margin:36px 0 22px;line-height:1.13;font-size:48px}p{font-size:25px;color:#c3d7d9}
      footer{position:absolute;left:60px;bottom:52px;color:#78f2e6;font-weight:700;font-size:25px}figure{position:absolute;right:60px;top:140px;width:250px;height:250px;display:grid;place-items:center;border-radius:50%;background:radial-gradient(circle at 85% 30%,#76eac5,#008a64);border:2px solid #93f0d8;font-size:42px;font-weight:700;box-shadow:0 0 0 17px #55d8a826,0 0 0 34px #55d8a811}
      .bar{position:absolute;bottom:0;left:0;height:9px;background:#53e1b2}
    </style>`+pages.map(([topic,line,text,symbol],i)=>`<section><article><header>PHYSICS &nbsp; / &nbsp; CLASS 11 &nbsp; / &nbsp; 0${i+1} OF 06</header><h1>${topic}</h1><p>${text}</p></article><figure>${symbol}</figure><footer>${line}</footer><div class="bar" style="width:${(i+1)/pages.length*100}%"></div></section>`).join(''));
    await page.goto(pathToFileURL(html).href);await page.evaluate(()=>document.fonts.ready);
    for(let i=0;i<pages.length;i++) await page.locator('section').nth(i).screenshot({path:path.join(tmp,`${i}.png`)});
    await page.pdf({path:path.join(out,'units.pdf'),printBackground:true,preferCSSPageSize:true});
    fs.copyFileSync(path.join(tmp,'0.png'),path.join(out,'units.png'));
    execFileSync('ffmpeg',['-loglevel','error','-y','-framerate','1/7','-i',path.join(tmp,'%d.png'),'-vf','fps=12','-pix_fmt','yuv420p','-vcodec','libx264','-profile:v','main','-crf','19','-movflags','+faststart',path.join(out,'units.mp4')]);
  } finally {await browser.close();fs.rmSync(tmp,{recursive:true,force:true});}
})();
