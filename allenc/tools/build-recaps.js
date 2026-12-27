'use strict';
// Short, silent sample recaps for Maths and Chemistry (Playwright + ffmpeg). Not part of the served app.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),os=require('os');
const {pathToFileURL}=require('url'),{execFileSync}=require('child_process');
const src=path.resolve(__dirname,'../public/assets'),out=path.join(src,'lessons');
const sets={functions:['MATHS','#0f766e','#0b2b2c',[
  ['What is a function?','f : A → B','Every element of the domain A is paired with exactly one element of the codomain B.'],
  ['One-one functions','f(a) = f(b)  ⇒  a = b','Different inputs always give different outputs. Test it by assuming two equal outputs.'],
  ['Onto functions','range = codomain','Each element of B is the image of at least one element of A.'],
  ['Many-one example','f(x) = x²','On the real numbers f(2) = f(−2) = 4, so the function is many-one and not onto.'],
  ['Bijections','one-one and onto','A bijection has an inverse. Restrict x² to x ≥ 0 and its inverse is √x.']]],
 backbonding:['CHEMISTRY','#7c3a83','#2a1230',[
  ['What is back bonding?','filled 2p → vacant 2p','A lone pair on one atom is donated into an empty orbital of its neighbour.'],
  ['BF₃','2p – 2p overlap','Fluorine donates to boron. The B–F bond is shorter than a single bond.'],
  ['Lewis acid strength','BF₃ < BCl₃ < BBr₃ < BI₃','2p–2p overlap is best in BF₃, so its boron is the least electron deficient.'],
  ['Trisilylamine','N(SiH₃)₃ is planar','Delocalising the nitrogen lone pair onto silicon flattens the molecule.'],
  ['Remember','small atoms overlap best','Back bonding weakens as the size mismatch between the orbitals grows.']]]};
(async()=>{const b=await chromium.launch();for(const [name,[sub,c1,c2,pages]] of Object.entries(sets)){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'r-')),p=await b.newPage({viewport:{width:960,height:540}}),html=path.join(tmp,'s.html');
  const font=w=>pathToFileURL(path.join(src,`fonts/plusjakartasans${w}.ttf`));
  fs.writeFileSync(html,`<!doctype html><meta charset=utf-8><style>@font-face{font-family:J;src:url('${font('bold')}');font-weight:700}@font-face{font-family:J;src:url('${font('regular')}')}*{box-sizing:border-box;margin:0}body{font:26px/1.5 J,sans-serif;color:#fff}section{width:960px;height:540px;padding:64px 70px;position:relative;background:radial-gradient(ellipse at top right,${c1},${c2} 70%)}small{letter-spacing:3px;font-size:17px;font-weight:700;opacity:.75}h1{font-size:52px;line-height:1.15;margin:30px 0 26px}b{display:inline-block;font-size:34px;padding:12px 26px;border-radius:16px;background:#ffffff22;margin-bottom:26px}p{max-width:700px;opacity:.88}</style>`+
   pages.map(([h,f,t],i)=>`<section><small>${sub} · CLASS 11 · ${i+1} OF ${pages.length}</small><h1>${h}</h1><b>${f}</b><p>${t}</p></section>`).join(''));
  await p.goto(pathToFileURL(html).href);await p.evaluate(()=>document.fonts.ready);
  for(let i=0;i<pages.length;i++)await p.locator('section').nth(i).screenshot({path:path.join(tmp,`${i}.png`)});
  execFileSync('ffmpeg',['-loglevel','error','-y','-framerate','1/12','-i',path.join(tmp,'%d.png'),'-vf','fps=12','-pix_fmt','yuv420p','-vcodec','libx264','-crf','22','-movflags','+faststart',path.join(out,name+'.mp4')]);fs.rmSync(tmp,{recursive:true});}
 await b.close();})();
