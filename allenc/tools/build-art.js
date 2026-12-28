'use strict';
/* Renders the app's vector artwork to public/assets/art at 3-4x its on-screen size, and
 * prepares the painted sources (crop, colour key, resize) when their folder is given.
 *
 *   node tools/build-art.js [folder with physics-track.png, missed.png, ...]
 *
 * Needs playwright and sharp on NODE_PATH. The results are committed, so the app never
 * runs this file. File names stay the same, so saved lectures pick up the new images. */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { chromium } = require('playwright');

const PUBLIC = path.join(__dirname, '..', 'public');
const OUT = path.join(PUBLIC, 'assets', 'art');
const font = (name) => fs.readFileSync(path.join(PUBLIC, 'assets', 'fonts', `plusjakartasans${name}.ttf`)).toString('base64');
const star = (x, y, r, fill) => `<path transform="translate(${x} ${y}) scale(${r})" d="M0-1C.12-.3.3-.12 1 0 .3.12.12.3 0 1-.12.3-.3.12-1 0-.3-.12-.12-.3 0-1Z" fill="${fill}"/>`;
const text = (x, y, size, value, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" font-family="Jakarta" fill="#fff" text-anchor="middle" ${extra}>${value}</text>`;

/* ---------------------------------------------------------------- story rings */
const ring = (bg, blob, body) => `<svg viewBox="0 0 120 120"><defs><linearGradient id="r" x1="1" y1="0" x2="0" y2="1"><stop stop-color="#7cbcec"/><stop offset=".55" stop-color="#3c83bb"/><stop offset="1" stop-color="#154f7d"/></linearGradient><clipPath id="c"><circle cx="60" cy="60" r="53.200"/></clipPath></defs>
  <circle cx="60" cy="60" r="57.500" fill="url(#r)"/><circle cx="60" cy="60" r="54.200" fill="#0d0d10"/>
  <g clip-path="url(#c)"><rect width="120" height="120" fill="${bg}"/><g fill="${blob}"><path d="M70 0c20 8 44 14 56 34-22 8-50-4-64-18z" opacity=".55"/><path d="M-6 46c20-10 46-6 58 10-18 14-44 14-60 6z" opacity=".4"/><path d="M66 74c18-8 44-4 60 8v30c-26 6-52-10-60-38z" opacity=".5"/><path d="M4 92c16-10 40-6 50 10-8 16-34 24-54 16z" opacity=".45"/></g></g>${body}</svg>`;
const tabs = (fill) => `<g fill="${fill}"><rect x="31.500" y="41" width="10" height="4.600" rx="2.300"/><rect x="31.500" y="53.500" width="10" height="4.600" rx="2.300"/><rect x="31.500" y="66" width="10" height="4.600" rx="2.300"/></g>`;

/* ----------------------------------------------------------------------- books */
const book = (top, bottom, edge, motif, label) => `<svg viewBox="0 0 118 146"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset=".32" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient><clipPath id="k"><path d="M8 0H92a20 20 0 0 1 20 20V118a20 20 0 0 1-20 20H2V6A6 6 0 0 1 8 0z"/></clipPath></defs>
  <path d="M8 1H95a22 22 0 0 1 22 22V123a22 22 0 0 1-22 22H8a6 6 0 0 1-6-6V7a6 6 0 0 1 6-6z" fill="${edge}"/><path d="M8 0H94a21 21 0 0 1 21 21V121a21 21 0 0 1-21 21H5a3 3 0 0 1 0-6z" fill="#fff"/>
  <g clip-path="url(#k)"><rect width="118" height="146" fill="url(#g)"/>${motif}<rect width="8" height="146" fill="#000" opacity=".07"/></g>${text(57, 122, 15.5, label, 'font-weight="600"')}</svg>`;

/* ---------------------------------------------------------------------- medals */
const medal = (n, rim, fill, wingL, wingR, extra = '') => {
  const wing = '<path d="M42 46C27 41 12 30 4 14c1 20 11 33 29 39z"/><path d="M40 57C25 55 12 48 4 37c3 17 15 27 31 28z"/><path d="M41 68c-12 2-23 0-31-7 5 14 18 20 34 16z"/>';
  return `<svg viewBox="0 0 136 112"><g fill="${wingL}">${wing}</g><g fill="${wingR}" transform="matrix(-1 0 0 1 136 0)">${wing}</g><circle cx="68" cy="56" r="37" fill="${rim}"/><circle cx="68" cy="56" r="30.500" fill="${fill}"/><path d="M41 42a30.500 30.500 0 0 1 54 0c-14-9-40-9-54 0z" fill="#fff" opacity=".16"/>${text(68, 70, 39, n)}${extra}</svg>`;
};

const dots = [];
for (let r = 0; r < 7; r += 1) {
  for (const x0 of [78, 126]) for (let i = 0; i < 5; i += 1) dots.push(`<circle cx="${x0 + i * 7.4}" cy="${43 + r * 18}" r="2.300"/>`);
  if (r) dots.push(`<rect x="70" y="${33.6 + r * 18}" width="96" height="1.100"/>`);
}
const rungs = Array.from({ length: 9 }, (_, i) => { const t = i / 8, x = 112 + 22 * Math.sin(t * Math.PI) - 14 * t; return `<path d="M${x - 5} ${166 + 88 * t}l13 ${-4 + 8 * t}"/>`; }).join('');

const VECTOR = {
  'how-homework': [345, ring('#5e0838', '#a3155f', `<rect x="43" y="36" width="47" height="58" rx="8" fill="#e5168a"/><rect x="36" y="30" width="47" height="57" rx="7" fill="#f472b6"/>${tabs('#d3187f')}${text(60.5, 64, 16, 'HW')}`)],
  'how-practice': [345, ring('#33006b', '#6a1cc0', `<rect x="37" y="31" width="46" height="57" rx="8" fill="#b97cf0"/>${tabs('#8a3ee0')}<g fill="none" stroke="#fff" stroke-width="3.700"><circle cx="61" cy="59" r="13.500"/><circle cx="61" cy="59" r="6.300"/></g><circle cx="61" cy="59" r="2" fill="#fff"/><path d="M96 62 73 88" stroke="#9a35ee" stroke-width="9.600" stroke-linecap="round"/><path d="m76.500 92-13 6 3.500-14z" fill="#c793f6"/>`)],
  'how-improvement': [345, ring('#0b4a35', '#1b9566', '<rect x="44" y="36" width="46" height="57" rx="9" fill="#18b27b"/><rect x="36" y="29" width="46" height="57" rx="8" fill="#62e6b1"/><path d="m42 68 10-10 8 5.500L73 51" stroke="#fff" stroke-width="5.800" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M64.500 46.500H77V59z" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>')],
  'how-flashcards': [345, ring('#4a2a08', '#8a5418', '<rect x="47" y="39" width="40" height="55" rx="8" fill="#d0640c"/><rect x="38" y="28" width="40" height="55" rx="8" fill="#eda567"/><path d="M60.500 38 48 58h8.500L53 74l14-21h-8.500L63 38z" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>')],
  'how-doubts': [345, ring('#2c5220', '#4f9a3c', `<circle cx="66" cy="66" r="28" fill="#62c455"/><path d="M58 30a28 28 0 1 1-13.500 52.500L30 87l4.500-14.500A28 28 0 0 1 58 30z" fill="#9be292"/>${text(58.5, 72, 38, '?')}`)],
  'book-chemistry': [354, book('#b983e2', '#8417c2', '#7a1bb6', '<g transform="rotate(32 60 60)" fill="#4b0a86" opacity=".28"><rect x="49" y="10" width="26" height="10" rx="5"/><path d="M54 20h16v36c21 8 29 30 21 50-8 18-50 18-58 0-8-20 0-42 21-50z"/></g><circle cx="74" cy="33" r="9" fill="#ef6fb0" opacity=".6"/><circle cx="93" cy="31" r="3" fill="#f3b38f" opacity=".8"/>', 'Chemistry')],
  'book-maths': [354, book('#7fdbe9', '#177e92', '#12687a', `<g fill="none" stroke="#0a6d86" stroke-opacity=".3" stroke-width="15" stroke-linecap="round"><path d="M-4 58c14-11 30-11 98-11"/><path d="M38 52c0 30-10 52-26 68"/><path d="M68 50c-8 34-14 62 7 62"/></g><path d="M92 16v14M85 23h14" stroke="#b9f3fa" stroke-width="4.500" stroke-linecap="round" opacity=".75"/>`, 'Maths')],
  'book-physics': [354, book('#8b80ec', '#4631cd', '#3a26b8', '<g stroke="#2414a8" fill="none" stroke-linecap="round"><path d="M52 34 24 79c-8 14 0 26 9 36" stroke-opacity=".42" stroke-width="20"/><path d="M71 84 50 120" stroke-opacity=".34" stroke-width="20"/></g><path d="M85 22 72 43h9l-5 15 17-23h-9l6-13z" fill="#2414a8" opacity=".48"/>', 'Physics')],
  'medal-1': [272, medal(1, '#f9a51c', '#de7a06', '#f7de22', '#f7de22', star(42, 31, 11, '#fff') + star(93, 87, 10, '#fff8dc'))],
  'medal-2': [272, medal(2, '#bfd91f', '#57a73c', '#a0df12', '#d3e41c')],
  'medal-3': [272, medal(3, '#4f9cf8', '#1b6fe6', '#5d9ef6', '#5d9ef6')],
  'mock-tests': [174, '<svg viewBox="0 0 84 110"><rect x="2" y="14" width="80" height="94" rx="9" fill="#93c7ff"/><path d="M29 14a13 13 0 0 1 26 0h9a6 6 0 0 1 6 6v8H14v-8a6 6 0 0 1 6-6z" fill="#3b8ff5"/><circle cx="42" cy="12.500" r="4" fill="#93c7ff"/><path d="m18 52 7 7 13-14M50 52h15M20 72l14 14M34 72 20 86M50 80h15" stroke="#3b8ff5" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'],
  'set-square': [294, `<svg viewBox="0 0 120 120"><path d="M13 5.500 114 106a7 7 0 0 1-5 12H12a8 8 0 0 1-8-8V9.500a5.300 5.300 0 0 1 9-4zM28 58v34a4 4 0 0 0 4 4h34z" fill="#43b4cc" fill-rule="evenodd"/><g stroke="#c5edf5" stroke-width="3.600" stroke-linecap="round">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="m${26 + i * 11.5} ${30 + i * 11.5} 5-7"/>`).join('')}</g></svg>`],
  'notice-announcement': [255, '<svg viewBox="0 0 128 128"><clipPath id="n"><rect width="128" height="128" rx="14"/></clipPath><g clip-path="url(#n)"><rect width="128" height="128" fill="#7fcdfb"/><path d="M27 104h17v30H27z" fill="#14213a"/><path d="M8 75 60 21l30 82-73 7z" fill="#fff"/><path d="M8 75 60 21l5 12-52 51z" fill="#e4eefc"/><ellipse cx="75" cy="62" rx="15" ry="43.500" transform="rotate(-19 75 62)" fill="#f0476a"/><ellipse cx="76.500" cy="62" rx="12" ry="39" transform="rotate(-19 76.500 62)" fill="#10182e"/><ellipse cx="77" cy="66" rx="11" ry="15.500" transform="rotate(-19 77 66)" fill="#fff"/><path d="m-4 78 15-5 11 38-26 6z" fill="#24365e"/><path d="m-4 86 17-4M-2 94l17-4M0 102l18-4" stroke="#7fa3e0" stroke-width="2"/></g></svg>'],
  'notice-general': [224, '<svg viewBox="0 0 128 128"><clipPath id="n"><rect width="128" height="128" rx="14"/></clipPath><g clip-path="url(#n)"><rect width="128" height="128" fill="#f4d3a6"/><g transform="translate(-6 2) rotate(26 64 64) scale(1.080)"><path d="M40 20a12 12 0 1 1 24 0z" fill="#ea4f5c"/><path d="M8 98c9-11 11-28 13-46 2-21 14-35 33-35s31 14 33 35c2 18 4 35 13 46z" fill="#f0865c"/><path d="M8 98c9-11 11-28 13-46 2-21 14-35 33-35-15 8-21 23-21 41 0 17-5 32-13 40z" fill="#f8ab86" opacity=".75"/><path d="M66 27c9 6 13 15 14 27" stroke="#fff" stroke-width="4.500" fill="none" stroke-linecap="round" opacity=".85"/><ellipse cx="54" cy="98" rx="48" ry="13" fill="#f7cf1d"/><ellipse cx="54" cy="99" rx="39" ry="8.500" fill="#dd4657"/><ellipse cx="57" cy="103" rx="17" ry="14" fill="#fdf3c9"/></g></g></svg>'],
  'no-tests': [420, `<svg viewBox="0 0 210 178"><rect x="44" y="18" width="100" height="130" rx="8" fill="#3a68ad" transform="rotate(-15 94 83)"/><rect x="52" y="13" width="106" height="136" rx="8" fill="#669fe6" transform="rotate(-7 105 81)"/><rect x="61" y="22" width="114" height="150" rx="11" fill="#1d62c8"/><rect x="66" y="27" width="104" height="140" rx="7" fill="#f6f9fd"/><g fill="#23a97b">${dots.join('')}<rect x="117.400" y="30" width="1.200" height="134"/></g><path d="M66 74h50l-6 26-44-4z" fill="#0b1f3a" opacity=".16"/><g transform="translate(116 88) rotate(-47)"><path d="M0 0 21-10v20z" fill="#f8d8ab"/><path d="m0 0 7.500-3.600v7.200z" fill="#22303f"/><path d="M21-10h52v20H21z" fill="#ef8620"/><path d="M21-10h52v7H21z" fill="#fbb44e"/><path d="M73-10h8v20h-8z" fill="#eef3f9"/><path d="M81-10h7a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6h-7z" fill="#2fbd8d"/></g>${star(33, 88, 10, '#f3a13c')}${star(192, 148, 7, '#2f7df0')}</svg>`],
  climber: [426, `<svg viewBox="0 0 142 264"><g fill="#b5813c"><circle cx="86" cy="2" r="12"/><circle cx="106" cy="4" r="13"/><circle cx="130" cy="2" r="15"/></g><ellipse cx="55" cy="42" rx="19" ry="13" fill="#57b947"/><ellipse cx="42" cy="51" rx="13" ry="9" fill="#57b947"/><g stroke="#fbd21f" stroke-width="3.600" stroke-linecap="round"><path d="m9 17 10 5M3 32l12 1M8 46l9-5"/></g><g stroke="#16130f" stroke-width="6.400" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="m47 24-6 18"/><path d="m46 25-13-3-7-9"/><path d="m47 25 11 6 5-8"/><path d="m41 42-13 3 3 13"/><path d="m41 42 10 8-4 11"/></g><circle cx="50" cy="13.500" r="6.200" fill="#16130f"/><path d="M36 68 117 151 4 173z" fill="#cfc90b" stroke="#cfc90b" stroke-width="7" stroke-linejoin="round"/><g stroke="#fff" stroke-width="2.200" fill="none" stroke-linecap="round"><path d="M28 86c10-2 18-10 21-22M36 92c10-3 18-10 22-21"/><path d="m30 86 7 5M37 82l7 6M43 76l7 6M47 69l8 4"/></g><circle cx="86" cy="206" r="42" fill="#fbca1c"/><path d="M-4 258c30-14 74-16 112-4v14H-4z" fill="#57b947"/><g stroke="#fff" stroke-width="2.800" fill="none" stroke-linecap="round"><path d="M108 166c26 26 28 62-8 92"/><path d="M121 161c30 30 30 74-8 100"/>${rungs}</g></svg>`],
  'maths-graph': [1244, `<svg viewBox="0 0 622 346"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#17807a"/><stop offset="1" stop-color="#0f6b66"/></linearGradient><radialGradient id="h" cx=".5" cy="1" r=".62" gradientTransform="matrix(1 0 0 .45 0 .55)"><stop stop-color="#35f0e4" stop-opacity=".85"/><stop offset="1" stop-color="#35f0e4" stop-opacity="0"/></radialGradient></defs><rect width="622" height="346" fill="url(#b)"/><rect width="622" height="346" fill="url(#h)"/><path d="M90 322h442" stroke="#8ffff6" stroke-width="2" opacity=".75"/>
    <g stroke="#f4fbfa" stroke-width="2.200" fill="#f4fbfa"><path d="M160 172h306M242 46v248"/><path d="m466 172-10-5v10zM160 172l10-5v10zM242 46l-5 10h10zM242 294l-5-10h10z" stroke="none"/></g>
    <path d="M265 269c14-66 30-147 50-147 18 0 22 28 30 50 9 26 20 89 42 89 24 0 34-82 44-151" stroke="#e2e84a" stroke-width="3.400" fill="none" stroke-linecap="round"/><g fill="#41f2ef"><circle cx="283.500" cy="172" r="4.600"/><circle cx="345" cy="172" r="4.600"/><circle cx="419" cy="172" r="4.600"/></g>
    <g font-family="'Liberation Serif','Times New Roman',serif" fill="#fff"><text x="272" y="86" font-size="25" font-style="italic">y = a(x - α)(x - β)(x - γ)</text><g font-size="21" font-style="italic"><text x="289" y="194">α</text><text x="329" y="197">β</text><text x="425" y="194">γ</text></g><g font-size="18"><text x="474" y="178">X</text><text x="138" y="178">X’</text><text x="236" y="36">Y</text><text x="234" y="316">Y’</text></g></g></svg>`],
  functions: [1232, `<svg viewBox="0 0 616 346"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#168079"/><stop offset="1" stop-color="#0f625d"/></linearGradient><marker id="a" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8z" fill="#cfe04a"/></marker></defs><rect width="616" height="346" fill="url(#b)"/>
    <g fill="none" stroke="#e9f5f3" stroke-width="2.200"><ellipse cx="220" cy="146" rx="60" ry="88"/><ellipse cx="398" cy="146" rx="60" ry="88"/></g><g stroke="#cfe04a" stroke-width="2.400" fill="none" marker-end="url(#a)"><path d="M240 100h134"/><path d="M240 131h134"/><path d="M240 162h134"/><path d="M240 193h134"/><path d="M254 58c36-30 74-30 108-4"/></g>
    <g font-family="Jakarta" font-size="17" font-weight="600" fill="#f4fbfa" text-anchor="middle"><text x="220" y="46" font-size="19">A</text><text x="398" y="46" font-size="19">B</text><text x="309" y="24" font-style="italic">f(x)</text>${[['−1', '0'], ['0', '1'], ['1', '2'], ['2', '3']].map(([a, b], i) => `<text x="222" y="${106 + i * 31}">${a}</text><text x="394" y="${106 + i * 31}">${b}</text>`).join('')}</g></svg>`],
};

/** Removes a flat backdrop and un-mixes its colour from soft edges, so hair and paper stay clean. */
async function key(file, kind) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  const bg = [data[30 * info.width * 3 + 90], data[30 * info.width * 3 + 91], data[30 * info.width * 3 + 92]];
  const measure = kind === 'green' ? (r, g, b) => g - Math.max(r, b) : (r, g, b) => Math.min(r, b) - g;
  const full = measure(...bg);
  for (let i = 0, o = 0; i < data.length; i += 3, o += 4) {
    const p = [data[i], data[i + 1], data[i + 2]];
    const mix = Math.max(0, Math.min(1, (measure(...p) / full - 0.12) / 0.62));
    const alpha = 1 - mix;
    for (let c = 0; c < 3; c += 1) out[o + c] = alpha > 0.04 ? Math.max(0, Math.min(255, (p[c] - mix * bg[c]) / alpha)) : 0;
    if (kind === 'green') out[o + 1] = Math.min(out[o + 1], Math.max(out[o], out[o + 2]) + 6);
    out[o + 3] = alpha < 0.06 ? 0 : Math.round(alpha * 255);
  }
  // Crop to what is really visible; a few stray keyed pixels must not leave an invisible margin.
  const rows = new Uint32Array(info.height), cols = new Uint32Array(info.width);
  for (let y = 0; y < info.height; y += 1) for (let x = 0; x < info.width; x += 1) if (out[(y * info.width + x) * 4 + 3] > 90) { rows[y] += 1; cols[x] += 1; }
  const first = (list) => list.findIndex((n) => n > 5), last = (list) => list.length - 1 - first([...list].reverse());
  const box = { left: first(cols), top: first(rows) };
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).extract({ ...box, width: last(cols) - box.left + 1, height: last(rows) - box.top + 1 }).png().toBuffer();
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const css = `@font-face{font-family:Jakarta;font-weight:600;src:url(data:font/ttf;base64,${font('semibold')})}@font-face{font-family:Jakarta;font-weight:700;src:url(data:font/ttf;base64,${font('bold')})}body{margin:0;background:none}svg{display:block}`;
  for (const [name, [width, svg]] of Object.entries(VECTOR)) {
    const [, , w, h] = /viewBox="([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)"/.exec(svg).slice(1).map(Number);
    const height = Math.round((width * h) / w);
    await page.setViewportSize({ width, height });
    await page.setContent(`<style>${css}svg{width:${width}px;height:${height}px}</style>${svg}`);
    await page.evaluate(() => document.fonts.ready);
    const png = await page.screenshot({ omitBackground: true });
    await sharp(png).webp({ quality: 90, alphaQuality: 95 }).toFile(path.join(OUT, `${name}.webp`));
    console.log(name, `${width}x${height}`);
  }
  await browser.close();

  const from = process.argv[2];
  if (!from) return;
  const src = (name) => path.join(from, `${name}.png`);
  const crop = (name, box, width) => sharp(src(name)).extract(box).resize({ width }).webp({ quality: 86 }).toFile(path.join(OUT, `${name}.webp`));
  await crop('physics-track', { left: 96, top: 62, width: 1600, height: 890 }, 1080);
  await sharp(src('chemistry-atom')).extract({ left: 150, top: 92, width: 1680, height: 934 }).modulate({ brightness: 1.1, saturation: 0.92 }).resize({ width: 1080 }).webp({ quality: 86 }).toFile(path.join(OUT, 'chemistry-atom.webp'));
  await crop('pblock', { left: 160, top: 60, width: 1728, height: 970 }, 1080);
  await crop('counsellor', { left: 40, top: 60, width: 1940, height: 1091 }, 960);
  await crop('friend', { left: 420, top: 60, width: 1600, height: 900 }, 960);
  await crop('mood', { left: 0, top: 0, width: 1476, height: 1536 }, 480);
  await sharp(await key(src('missed'), 'magenta')).resize({ width: 560 }).webp({ quality: 90 }).toFile(path.join(OUT, 'missed.webp'));
  await sharp(await key(src('refer-students'), 'green')).resize({ width: 900 }).webp({ quality: 88 }).toFile(path.join(OUT, 'refer-students.webp'));
  await sharp(await key(src('gift'), 'green')).resize({ width: 360 }).webp({ quality: 90 }).toFile(path.join(OUT, 'refer-gift.webp'));
  console.log('painted sources prepared');
})().catch((error) => { console.error(error); process.exitCode = 1; });
