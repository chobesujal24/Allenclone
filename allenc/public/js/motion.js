/* Allie's artwork, loading skeletons and the push/pop slide between screens.
   Everything moves with transform and opacity (see motion.css). */
'use strict';
(function (app) {
  const { view } = app;
  const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------- Allie
     Coordinates follow the 260 x 170 crops of the reference capture. */
  document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="al-body" gradientUnits="userSpaceOnUse" x1="73" x2="187" y1="0" y2="0"><stop stop-color="#bf8afa"/><stop offset=".12" stop-color="#b59bf6"/><stop offset=".25" stop-color="#a9c0ef"/><stop offset=".5" stop-color="#9cc5f5"/><stop offset=".75" stop-color="#86e0e8"/><stop offset=".9" stop-color="#73f0ef"/><stop offset="1" stop-color="#6bf8f5"/></linearGradient>
    <linearGradient id="al-shade" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="34" y2="132"><stop stop-color="#a9b8ff" stop-opacity=".15"/><stop offset=".17" stop-color="#d0f6ee" stop-opacity=".26"/><stop offset=".36" stop-color="#d0f6ee" stop-opacity="0"/><stop offset=".57" stop-color="#2f95c0" stop-opacity="0"/><stop offset=".76" stop-color="#2f9ac0" stop-opacity=".38"/><stop offset=".9" stop-color="#4bbfd0" stop-opacity=".34"/><stop offset="1" stop-color="#45d8c8" stop-opacity=".36"/></linearGradient>
    <radialGradient id="al-core" gradientUnits="userSpaceOnUse" cx="130" cy="80.5" r="47"><stop offset=".47" stop-color="#fff"/><stop offset=".6" stop-color="#fff" stop-opacity=".88"/><stop offset=".7" stop-color="#fff" stop-opacity=".58"/><stop offset=".81" stop-color="#fff" stop-opacity=".24"/><stop offset=".95" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <linearGradient id="al-body-h" href="#al-body" gradientUnits="objectBoundingBox" x1="-.32" x2="1.12"/><linearGradient id="al-shade-h" href="#al-shade" gradientUnits="objectBoundingBox" y1="0" y2="1"/><radialGradient id="al-core-h" href="#al-core" gradientUnits="objectBoundingBox" cx=".5" cy=".47" r=".6"/>
    <linearGradient id="al-arms" gradientUnits="userSpaceOnUse" x1="62" x2="198" y1="0" y2="0"><stop stop-color="#5f5da8"/><stop offset=".2" stop-color="#5b78b2"/><stop offset=".4" stop-color="#52c8cf"/><stop offset=".56" stop-color="#53d8d2"/><stop offset=".8" stop-color="#45b3b4"/><stop offset="1" stop-color="#3f9ca4"/></linearGradient>
    <linearGradient id="al-rope-day" gradientUnits="userSpaceOnUse" x1="62" x2="198" y1="0" y2="0"><stop stop-color="#0fa87c"/><stop offset=".5" stop-color="#5a78e6"/><stop offset="1" stop-color="#9a5cf0"/></linearGradient>
    <linearGradient id="al-rope" gradientUnits="userSpaceOnUse" x1="62" x2="198" y1="0" y2="0"><stop stop-color="#3fe0ac"/><stop offset=".5" stop-color="#8fa6f2"/><stop offset="1" stop-color="#c194ff"/></linearGradient>
    <radialGradient id="al-bloom"><stop offset=".56" stop-color="#8fc6b6" stop-opacity="0"/><stop offset=".68" stop-color="#8fc6b6" stop-opacity=".5"/><stop offset=".8" stop-color="#93cbb9" stop-opacity=".78"/><stop offset=".88" stop-color="#8bc4b2" stop-opacity=".6"/><stop offset="1" stop-color="#7fbaab" stop-opacity="0"/></radialGradient><radialGradient id="al-bloom-core"><stop offset=".6" stop-color="#fff"/><stop offset=".7" stop-color="#fcfdfe" stop-opacity=".86"/><stop offset=".79" stop-color="#f1f6f8" stop-opacity=".54"/><stop offset=".88" stop-color="#e6f0f0" stop-opacity=".24"/><stop offset="1" stop-color="#e6f0f0" stop-opacity="0"/></radialGradient>
    <radialGradient id="al-puff-p"><stop stop-color="#9a78e6" stop-opacity=".85"/><stop offset=".5" stop-color="#8568d2" stop-opacity=".42"/><stop offset="1" stop-color="#7d62c8" stop-opacity="0"/></radialGradient>
    <radialGradient id="al-puff-t"><stop stop-color="#52d8ca" stop-opacity=".82"/><stop offset=".5" stop-color="#44bfb3" stop-opacity=".4"/><stop offset="1" stop-color="#3fb5aa" stop-opacity="0"/></radialGradient>
    <linearGradient id="al-line" gradientUnits="userSpaceOnUse" x1="55" x2="205" y1="0" y2="0"><stop stop-color="#c084ff"/><stop offset=".5" stop-color="#93c5ff"/><stop offset="1" stop-color="#5ef7ec"/></linearGradient>
    <linearGradient id="al-arc"><stop stop-color="#34d3a0"/><stop offset="1" stop-color="#b48bff"/></linearGradient>
    <radialGradient id="al-glow"><stop stop-color="#4f86f5"/><stop offset=".3" stop-color="#4557dc" stop-opacity=".9"/><stop offset=".62" stop-color="#3a37ae" stop-opacity=".55"/><stop offset="1" stop-color="#35309c" stop-opacity="0"/></radialGradient>
    <radialGradient id="al-star"><stop stop-color="#7df6fb"/><stop offset=".45" stop-color="#5cc9f5" stop-opacity=".85"/><stop offset="1" stop-color="#5a8cf5" stop-opacity="0"/></radialGradient>
    <radialGradient id="al-swirl"><stop stop-color="#62e6f5"/><stop offset=".22" stop-color="#6d8cf3"/><stop offset=".5" stop-color="#9a6cf0"/><stop offset="1" stop-color="#c58bf7"/></radialGradient></defs></svg>`);

  const DIAMOND = 'M130 34C139 34 147 38 154 45L180 67C190 76 190 90 180 98L154 121C147 128 139 132 130 132C121 132 113 128 106 121L80 98C70 90 70 76 80 67L106 45C113 38 121 34 130 34Z';
  const smile = '<path d="M121.500 89.500c4.500 5.700 12.500 5.700 17 0" class="al-ink" stroke-width="2.600"/>';
  const open = '<g fill="#1d3a94"><ellipse cx="115.500" cy="75" rx="4.600" ry="6.500"/><ellipse cx="144.500" cy="75" rx="4.600" ry="6.500"/></g><g fill="#fff"><circle cx="117" cy="72.300" r="1.700"/><circle cx="146" cy="72.300" r="1.700"/></g>';
  const shut = '<path d="M110.500 74.500c2.800 3.200 7.200 3.200 10 0M139.500 74.500c2.800 3.200 7.200 3.200 10 0" class="al-ink" stroke-width="1.700"/>';
  const body = ['al-body', 'al-shade', 'al-core'].map(fill => `<path d="${DIAMOND}" fill="url(#${fill})"/>`).join('');
  const spark = (x, y, r) => `<path class="al-spark" transform="translate(${x} ${y}) scale(${r})" d="M0-1C.12-.3.3-.12 1 0 .3.12.12.3 0 1-.12.3-.3.12-1 0-.3-.12-.12-.3 0-1Z"/>`;
  // Narrower closed eyes, used while she listens and skips.
  const doze = '<path d="M111.400 74.500c2.300 2.700 5.900 2.700 8.200 0M140.400 74.500c2.300 2.700 5.900 2.700 8.200 0" class="al-ink" stroke-width="2"/>';
  const HEAD = 'M130 44C142 44 150 50 157 57.5C163 64 164.7 72 164.7 83C164.7 94 162.5 101 157 108.5C151 117 142 123 130 123C118 123 109 117 103 108.5C97.5 101 95.3 94 95.3 83C95.3 72 97 64 103 57.5C110 50 118 44 130 44Z';
  const CUP_L = 'M68.5 44.3C71 43.8 74 44.6 77 45.600L88.500 49.600C79 59 74 76 74.200 106.600L57.500 100.600C51.500 98.400 50 94 50.200 88C50.600 74 55 60.500 61.500 50.500C63.500 47 65.500 44.800 68.500 44.300Z';
  const SLAB = 'M60 44H91.400V112L58 102C52 100 49.500 95 49 84C48.600 72 49 60 52.500 50C54 46 56.500 44 60 44Z';
  const LEAF = 'M122 64C140 62.800 150 67.500 160 69.500C172 72 184 76 193.500 80.300C196.500 82 196.500 86 193.500 89L186.500 95.500C184 98 180 99.500 175 100C150 104.800 112 104.800 86 100C78 98.600 74 97.600 71.500 95L65.600 88C63.400 85.400 63.400 82.600 66 81C78 76 92 70.500 104 67.600C111 65.600 116 64.400 122 64Z';

  /* Skipping rope. Her arms are one soft outline, traced with the hands up (rope
     overhead) and level; hands down (rope under her feet) is the first one mirrored.
     Right-hand half only, as cubic segments from the crown to the feet. */
  const UP = [[130, 36.9], [141, 36.9], [146, 45], [156.7, 52.6], [168, 60.5], [176, 61.5], [190, 62.4], [196, 62.8], [197.5, 67], [197, 73.5], [196, 90], [178, 104], [165.5, 114.4], [152, 125], [142, 129.6], [130, 129.6]];
  const LEVEL = [[130, 36.9], [141, 36.9], [148, 42], [156.7, 48.6], [168, 57.5], [176, 62], [187, 67.3], [196, 71.6], [199, 78], [197.7, 86.5], [196, 96], [183, 102.5], [165.5, 114.9], [153, 123.5], [142, 129.4], [130, 129.4]];
  const DOWN = UP.map(([x, y]) => [x, 166.5 - y]).reverse();
  const r1 = v => Math.round(v * 10) / 10;
  /** lift: 1 hands up, 0 level, -1 hands down. */
  function arms(lift) {
    const to = lift < 0 ? DOWN : UP, k = Math.abs(lift);
    const half = LEVEL.map(([x, y], i) => [r1(x + (to[i][0] - x) * k), r1(y + (to[i][1] - y) * k)]);
    const back = half.slice(0, -1).reverse().map(([x, y]) => [r1(260 - x), y]);
    return `M${half[0].join(' ')}C${half.slice(1).concat(back).map(q => q.join(' ')).join(' ')}Z`;
  }
  /** Rope between the hands. turn: 1 overhead, 0 edge-on, -1 under the feet. */
  function rope(lift, turn, hop) {
    const x = r1(63 + 3.5 * Math.abs(lift)), y = 83 - 19.6 * lift + 4 * (1 - Math.abs(lift)) - hop, tip = r1(y - 42 * turn), bend = r1(y - 27.4 * turn);
    return `M${x} ${r1(y)}C${r1(x + 21.5)} ${bend} 108 ${tip} 130 ${tip}S${r1(238.5 - x)} ${bend} ${r1(260 - x)} ${r1(y)}`;
  }

  /** 'still' is the smiling diamond. 'live' is the Allie tab's 23.5 s loop, traced from the
      reference frames: vortex, sleepy bloom, diamond, headphones, voice ribbons, skipping
      rope. CSS runs the timeline (motion.css) and playMascot() draws the two parts CSS
      cannot morph. `at` is the seconds already played, so a re-render resumes the loop. */
  const puff = (angle, r, rx, ry, tone, o) => `<ellipse cx="130" cy="${83 - r}" rx="${rx}" ry="${ry}" fill="url(#al-puff-${tone})" opacity="${o}" transform="rotate(${angle} 130 83)"/>`;
  const face = (at, k) => `<g transform="translate(${r1(130 - 130 * k)} ${r1(at - 83 * k)}) scale(${k})">${doze}${smile}</g>`;
  const dust = [[119.5, 64.4, 1], [173.4, 63.4, 1.1], [160.6, 70.7, .9], [143.5, 94.3, 2.2], [150.8, 97.5, 1.1], [115, 103.6, 1.2], [128.8, 59.5, 2.4], [132.2, 105.5, 2], [101.8, 104, 1]];
  const live = (cls, at) => `<svg class="allie-live ${cls}" style="--at:${(-at).toFixed(2)}s" viewBox="0 0 260 170" aria-hidden="true">
      <g class="al-vortex"><g class="al-spin"><circle cx="130" cy="83" r="27" fill="url(#al-glow)"/><g transform="rotate(25 130 83)"><ellipse class="al-blob" cx="130" cy="83" rx="13" ry="10.300" fill="#918ef7"/></g><circle cx="130" cy="83" r="10" fill="url(#al-star)"/>
        <g transform="translate(130 83)" fill="none" stroke-linecap="round"><path d="M-59.300-40.200Q-51.700-50.600-39.200-52.500M59.300 40.200Q51.700 50.600 39.200 52.500" stroke="#17a56e" stroke-width="6.900"/>
          <g class="al-thin" stroke-width="1"><path d="M-16.200-27.900Q15.500-28.100 30.400-3.900M16.200 27.900Q-15.500 28.100-30.400 3.900M23 55.400Q51 51.500 61.300 24" stroke="#9689d6"/><path d="M4.400-51Q30.800-43.100 47.500-23.500M-58.800 4.900Q-48.500 30.500-26.500 44.100M-57.800-28.900L-45.600-43.600" stroke="#46a5a2"/>
            <g stroke="none"><circle cx="-54.900" cy="-55.400" r="1.600" fill="#dcbcff"/><circle cx="51.500" cy="-25.500" r="1.600" fill="#c08cf5"/><circle cx="71" cy="41.200" r="1.300" fill="#dcbcff"/><circle cx="5.400" cy="60.800" r="3.700" fill="#5a4fe0"/></g></g></g></g>
        <path class="al-flare" d="M82.700 52C103 66.500 112 64 128 62.600C150 62 153 78 157 89.500C161 100 168 104.500 176 112.500C158 102 148 102.500 132 103.400C110 104 107 88 103 76.500C99 66 91 60.500 82.700 52Z" fill="url(#al-swirl)"/></g>
      <g class="al-float">
        <g class="al-discs"><circle class="al-pulse" cx="130" cy="83.500" r="57" fill="#28306f"/><circle cx="130" cy="83.500" r="57" fill="#28306f" opacity=".78"/><circle cx="130" cy="83.500" r="45.500" fill="#3b38a8" opacity=".9"/></g>
        <g class="al-aura"><g class="al-swirling">${[[-62, 't', .34], [-40, 'p', .8], [-18, 'p', .5], [8, 't', .2], [36, 't', .55], [60, 't', .4], [96, 'p', .22], [124, 't', .42], [148, 't', .75], [171, 't', .4], [200, 'p', .3], [226, 't', .6], [250, 't', .4]].map(([a, tone, o], i) => puff(a, 53 + i % 3 * 2.5, 25, 13, tone, o)).join('')}</g>
          ${spark(111.4, 33, 3.4)}${spark(144.2, 34, 1.4)}${spark(168.7, 23.7, 2.8)}${spark(65.3, 116.8, 1.7)}${spark(115.8, 139.4, 2.9)}${spark(167.3, 147.2, 2.6)}${spark(193.5, 98.2, 3)}</g>
        <g class="al-diamond">${body}<path class="al-solid" d="${DIAMOND}" fill="url(#al-line)"/><g class="al-face"><g class="al-open">${open}</g><g class="al-shut">${shut}</g>${smile}</g><g class="al-ooh">${doze}<ellipse cx="130" cy="93" rx="1.900" ry="1.500" fill="#1d3a94"/></g></g>
        <g class="al-phones al-bob"><path class="al-band" d="M90.500 58C96 42 112 34 130 34C148 34 164 42 169.500 58" stroke="url(#al-arc)" stroke-width="1.900" stroke-linecap="round" fill="none"/>
          ${['', ' transform="matrix(-1 0 0 1 260 0)"'].map(flip => `<g${flip}><g class="al-cup" fill="#c084fa"><path d="${CUP_L}"/><path class="al-slab" d="${SLAB}"/></g></g>`).join('')}
          <g class="al-head"><path d="${HEAD}" fill="url(#al-body-h)"/><path d="${HEAD}" fill="url(#al-shade-h)"/><path d="${HEAD}" fill="url(#al-core-h)"/><g class="al-nod">${face(83.5, .77)}</g></g></g>
        <path class="al-leaf" d="${LEAF}" fill="url(#al-line)"/>
        <g class="al-orb"><circle cx="130" cy="82" r="54" fill="url(#al-bloom)"/><circle cx="130" cy="78" r="43" fill="url(#al-bloom-core)"/><g class="al-sleepy" fill="#1d3a94"><path d="M109 75.600h10.200v.9a5.100 5.100 0 0 1-10.200 0Z"/><path d="M140.800 75.600h10.200v.9a5.100 5.100 0 0 1-10.200 0Z"/><path d="M124.600 93.200q5.400 2.400 10.800 0" class="al-ink" stroke-width="2.300"/></g></g>
      </g>
      <g class="al-skip"><path class="al-rope back" d="${rope(1, 1, 0)}"/>
        <g class="al-hop"><path class="al-arms" d="${arms(1)}" fill="url(#al-arms)"/><g transform="translate(26 16.600) scale(.8)"><path d="${DIAMOND}" fill="url(#al-body)"/><path d="${DIAMOND}" fill="url(#al-shade)"/><path d="${DIAMOND}" fill="#57d8cd" opacity=".2"/><path d="${DIAMOND}" fill="url(#al-core)"/></g><g class="al-look">${face(87, .86)}</g></g>
        <path class="al-rope front" d="${rope(1, 1, 0)}" opacity="0"/></g>
      <g class="al-wave" fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="al-r2" d="M69 83.700H193" stroke="#5ff3ea" stroke-width="1.800"/><path class="al-r3" d="M69 83.700H193" stroke="#b77cf6" stroke-width="1.800"/><path class="al-r1" d="M57.500 83.700H202.500" stroke="url(#al-line)" stroke-width="4.300"/><g class="al-dust">${dust.map(q => spark(...q)).join('')}</g></g></svg>`;
  app.mascot = (kind, cls = '', at = 0) => kind !== 'live'
    ? `<svg class="allie-face ${cls}" viewBox="64 26 132 114" aria-hidden="true">${body}<g class="al-open">${open}</g><g class="al-shut">${shut}</g>${smile}</svg>`
    : live(cls, at);

  /* One jump per turn: she lands as the rope passes overhead and is highest as it goes
     under her feet. It drops in front of her and comes up behind, so there are two ropes,
     one on each side of the body. Measured: 11 units high, 42 units of rope. */
  const TURN = .9, FIRST = 18.67, LAST = FIRST + 4 * TURN;
  const ease = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  function drawSkip(q, t) {
    const angle = (t - FIRST) / TURN * 2 * Math.PI, turn = Math.cos(angle), jumping = t >= FIRST && t <= LAST;
    const lift = jumping ? turn : t < FIRST ? ease(18.02, 18.6, t) : 1;
    const hop = jumping ? 11 * Math.abs(Math.sin(angle / 2)) : 0;
    const land = jumping ? Math.max(0, turn) ** 8 : t < FIRST ? ease(18.45, FIRST, t) : 1 - ease(LAST, LAST + .15, t);
    const wide = 1 + .035 * land, tall = 1 - .045 * land;
    q('.al-hop').setAttribute('transform', `translate(${r1(130 - 130 * wide)} ${(129.5 - 129.5 * tall - hop).toFixed(2)}) scale(${wide.toFixed(3)} ${tall.toFixed(3)})`);
    q('.al-look').setAttribute('transform', `translate(0 ${r1(-.5 * hop)})`);
    q('.al-arms').setAttribute('d', arms(lift));
    q('.al-arms').setAttribute('opacity', (.55 + .45 * ease(18.2, 18.95, t) * (1 - ease(22.05, 22.35, t))).toFixed(2));
    const line = rope(lift, turn, hop), front = Math.sin(angle) > 0;
    const seen = ease(18.38, 18.85, t) * (1 - ease(22, 22.24, t));
    for (const [cls, on] of [['.back', !front], ['.front', front]]) {
      const el = q('.al-rope' + cls);
      if (on) el.setAttribute('d', line);
      el.setAttribute('opacity', on ? seen.toFixed(2) : 0);
    }
  }
  /* Voice: a thick ribbon with two thin ones woven around it, in three bursts of speech. */
  const BURSTS = [[13.72, 15.2, 1], [15.3, 16.5, 1.12], [16.58, 17.4, .8]];
  function drawVoice(q, t) {
    const loud = BURSTS.reduce((v, [a, b, k]) => v + k * ease(a, a + .24, t) * (1 - ease(b - .28, b, t)), 0) * (.86 + .14 * Math.sin(t * 9));
    const ribbon = (cls, from, to, size, length, speed, phase) => {
      let d = '';
      for (let x = from; x <= to; x += 3) {
        const k = Math.min(1, Math.max(0, (x - 66) / 130)), swell = Math.sin(Math.PI * k) ** .8 * (.42 + .58 * k);
        d += `${d ? 'L' : 'M'}${x} ${r1(83.7 + loud * swell * size * Math.sin(x / length * 6.283 - t * speed + phase))}`;
      }
      q(cls).setAttribute('d', d);
    };
    ribbon('.al-r1', 57, 203, 6.2, 44, 7.5, 2.1);
    ribbon('.al-r2', 66, 197, 11.5, 60, -5.6, .4);
    ribbon('.al-r3', 66, 197, 10.5, 50, 6.4, 4.6);
  }
  /** Draws the ribbons and the rope on the CSS clock, and idles in every other phase. */
  app.playMascot = svg => {
    const lead = svg?.querySelector('.al-diamond');
    if (!lead?.getAnimations || calm()) return;
    const cache = {}, q = sel => cache[sel] || (cache[sel] = svg.querySelector(sel));
    const tick = () => {
      if (!svg.isConnected || svg.closest('.leaving')) return;
      const run = lead.getAnimations()[0];
      if (!run) return;
      const t = ((run.currentTime - run.effect.getTiming().delay) / 1000) % 23.5;
      if (t > 13.55 && t < 17.55) { drawVoice(q, t); requestAnimationFrame(tick); }
      else if (t > 17.6 && t < 22.95) { drawSkip(q, t); requestAnimationFrame(tick); }
      else setTimeout(tick, 60);
    };
    tick();
  };

  /* ------------------------------- WHAT'S NEW bolt with moving speed lines */
  app.boltIcon = () => '<svg class="wn-bolt" viewBox="0 0 34 34" aria-hidden="true"><path d="M5 5h3"/><path d="M1 17h4"/><path d="M3 29h4"/><g><path d="m13 16 10-13q3-2 3 1v11h5q2 0 1 3L22 31q-3 2-3-1V19h-5q-3 0-1-3Z"/></g></svg>';

  /* --------------------------------------------------------- skeletons */
  const bone = (w, h, extra = '') => `<i style="width:${w};height:${h};${extra}"></i>`;
  const bones = {
    home: () => `${bone('46%', '2.6rem', 'justify-self:center;margin-top:1.4rem')}${bone('54%', '2.4rem')}<div class="bone-row four">${bone('100%', '7rem').repeat(4)}</div><div class="bone-row four">${bone('100%', '7rem').repeat(3)}</div>${bone('100%', '19rem')}${bone('34%', '2.4rem')}<div class="bone-row two">${bone('100%', '20rem').repeat(2)}</div>`,
    list: () => `${bone('100%', '4rem')}${`<b>${bone('42%', '2.2rem')}${bone('86%', '5.200rem', 'margin-left:auto')}</b><span>${bone('3.400rem', '3.400rem', 'border-radius:50%')}${bone('76%', '3.400rem')}</span>`.repeat(3)}`,
  };
  app.skeleton = (kind = 'list') => `<div class="bones" role="status" aria-label="Loading">${(bones[kind] || bones.list)()}</div>`;

  /* ----------------------------------------------------------- slides */
  /** Call before the next screen is drawn. The function it returns puts the old
      screen back on top of (pop) or under (push) the new one while they slide. */
  app.leave = kind => {
    view.querySelectorAll('.leaving').forEach(el => el.remove());
    const old = view.querySelector('.page'), slide = kind === 'anim-push' || kind === 'anim-pop';
    if (!old || !slide || calm() || window.innerWidth >= 560) return () => {};
    const ghost = document.createElement('div'), sheet = document.createElement('div'), bar = view.querySelector('.nav');
    // The outgoing copy has animations switched off, so first freeze what is on
    // screen (mascot phase, banner scene, My Doubts pill) into inline styles.
    old.getAnimations?.({ subtree: true }).forEach(animation => { try { animation.commitStyles(); } catch { /* pseudo-element */ } });
    ghost.className = `leaving ${kind}`;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    old.className = 'page';
    sheet.style.transform = `translateY(${-(window.scrollY || 0)}px)`;
    sheet.append(old);
    ghost.append(sheet);
    if (bar) ghost.append(bar);
    return () => {
      view.append(ghost);
      const done = () => ghost.remove();
      ghost.addEventListener('animationend', event => { if (event.target === ghost) done(); });
      setTimeout(done, 420);
    };
  };
  app.calm = calm;

  /* ------------------------------------------- lottie + navigation icons */
  let lottieLib = null;
  app.loadLottie = () => lottieLib || (lottieLib = new Promise((resolve, reject) => {
    if (window.lottie) return resolve(window.lottie);
    const tag = document.createElement('script');
    tag.src = '/js/vendor/lottie.min.js';
    tag.onload = () => resolve(window.lottie);
    tag.onerror = () => { lottieLib = null; reject(new Error('lottie')); };
    document.head.appendChild(tag);
  }));
  // Official ALLEN selected-tab animations; the static icon stays until one is ready.
  const NAV_ART = { home: 'allen_selected_dark', 'study-home': 'study_selected_dark', tests: 'test_selected_dark', break: 'break_selected_dark' };
  const art = new Map(), ready = new Map();
  let playing = null, pendingPlay = 0;
  const load = name => {
    if (!art.has(name)) art.set(name, Promise.all([app.loadLottie(), fetch(`/assets/lottie/${name}.json`).then(r => { if (!r.ok) throw new Error(name); return r.text(); })])
      .then(([, text]) => { ready.set(name, text); return text; }).catch(error => { art.delete(name); throw error; }));
    return art.get(name);
  };
  function mount(button, name, animate) {
    const host = document.createElement('span');
    host.className = 'nav-lottie';
    host.setAttribute('aria-hidden', 'true');
    button.appendChild(host);
    const anim = window.lottie.loadAnimation({ container: host, renderer: 'svg', loop: false, autoplay: false, animationData: JSON.parse(ready.get(name)) });
    const rest = () => anim.goToAndStop(anim.totalFrames - 1, true);
    const show = () => { if (!host.isConnected) return; button.classList.add('has-lottie'); if (animate) anim.goToAndPlay(0, true); };
    if (!animate) { rest(); button.classList.add('has-lottie'); }
    else show();
    playing = anim;
  }
  /** Call after each render. Plays once when the tab changes, then holds the last frame. */
  app.playNav = (nav, animate) => {
    playing?.destroy(); playing = null;
    const ticket = ++pendingPlay;
    if (!nav || calm() || typeof fetch !== 'function') return;
    const button = nav.querySelector('.nav-btn.active, .nav-center.active');
    if (!button) return;
    const center = button.classList.contains('nav-center');
    const page = (button.dataset.go || '').slice(2);
    const allie = `doubt_selected_v2_${document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'}`;
    const name = center ? allie : NAV_ART[page];
    // Allie's art is fetched ahead of the first tap, and plays the moment her tab is chosen.
    if (!center) load(allie).catch(() => {});
    if (!name) return;
    const go = () => mount(button, name, animate);
    if (ready.has(name)) return go();
    load(name).then(() => { if (ticket === pendingPlay && button.isConnected) go(); }).catch(() => {});
  };
})(window.StudyApp);
