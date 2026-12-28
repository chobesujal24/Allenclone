/* Allie's artwork, loading skeletons and the push/pop slide between screens.
   Everything moves with transform and opacity (see motion.css). */
'use strict';
(function (app) {
  const { view } = app;
  const calm = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------- Allie
     Coordinates follow the 260 x 170 crops of the reference capture. */
  document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <linearGradient id="al-body" gradientUnits="userSpaceOnUse" x1="73" x2="187" y1="0" y2="0"><stop stop-color="#c589ff"/><stop offset=".22" stop-color="#b9b6ff"/><stop offset=".5" stop-color="#c6e6ff"/><stop offset=".8" stop-color="#8cf1ee"/><stop offset="1" stop-color="#63fbf4"/></linearGradient>
    <linearGradient id="al-shade" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="34" y2="132"><stop stop-color="#9fb0ff" stop-opacity=".85"/><stop offset=".42" stop-color="#9fb0ff" stop-opacity="0"/><stop offset=".72" stop-color="#6fcbc4" stop-opacity="0"/><stop offset="1" stop-color="#6fcbc4" stop-opacity=".95"/></linearGradient>
    <radialGradient id="al-core" gradientUnits="userSpaceOnUse" cx="129" cy="82" r="48"><stop offset=".48" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="al-round" cx=".48" cy=".48" r=".56"><stop offset=".44" stop-color="#fff"/><stop offset=".76" stop-color="#bfe6f8"/><stop offset="1" stop-color="#78d5cc"/></radialGradient>
    <radialGradient id="al-soft" gradientUnits="userSpaceOnUse" cx="130" cy="76" r="48"><stop offset=".46" stop-color="#fff"/><stop offset=".74" stop-color="#cdeef6" stop-opacity=".85"/><stop offset="1" stop-color="#6fd6cb" stop-opacity="0"/></radialGradient>
    <linearGradient id="al-tint"><stop stop-color="#b49cff" stop-opacity=".8"/><stop offset=".4" stop-color="#b49cff" stop-opacity="0"/></linearGradient>
    <linearGradient id="al-wing"><stop stop-color="#6b62bd"/><stop offset=".42" stop-color="#53b6c4"/><stop offset="1" stop-color="#4fdccb"/></linearGradient>
    <linearGradient id="al-line" gradientUnits="userSpaceOnUse" x1="55" x2="205" y1="0" y2="0"><stop stop-color="#c084ff"/><stop offset=".5" stop-color="#93c5ff"/><stop offset="1" stop-color="#5ef7ec"/></linearGradient>
    <linearGradient id="al-arc"><stop stop-color="#34d3a0"/><stop offset="1" stop-color="#b48bff"/></linearGradient>
    <radialGradient id="al-swirl"><stop stop-color="#6ff3f5"/><stop offset=".3" stop-color="#6d8cf3"/><stop offset="1" stop-color="#b777f3"/></radialGradient></defs></svg>`);

  const DIAMOND = 'M130 34C139 34 147 38 154 45L180 67C190 76 190 90 180 98L154 121C147 128 139 132 130 132C121 132 113 128 106 121L80 98C70 90 70 76 80 67L106 45C113 38 121 34 130 34Z';
  const smile = '<path d="M121.500 89.500c4.500 5.700 12.500 5.700 17 0" class="al-ink" stroke-width="2.600"/>';
  const open = '<g fill="#1d3a94"><ellipse cx="115.500" cy="75" rx="4.600" ry="6.500"/><ellipse cx="144.500" cy="75" rx="4.600" ry="6.500"/></g><g fill="#fff"><circle cx="117" cy="72.300" r="1.700"/><circle cx="146" cy="72.300" r="1.700"/></g>';
  const shut = '<path d="M110.500 74.500c2.800 3.200 7.200 3.200 10 0M139.500 74.500c2.800 3.200 7.200 3.200 10 0" class="al-ink" stroke-width="1.700"/>';
  const body = ['al-body', 'al-shade', 'al-core'].map(fill => `<path d="${DIAMOND}" fill="url(#${fill})"/>`).join('');
  const spark = (x, y, r) => `<path class="al-spark" transform="translate(${x} ${y}) scale(${r})" d="M0-1C.12-.3.3-.12 1 0 .3.12.12.3 0 1-.12.3-.3.12-1 0-.3-.12-.12-.3 0-1Z"/>`;
  const head = 'M131 49C147 49 166 61 166 77V99C166 115 147 127 131 127C115 127 96 115 96 99V77C96 61 115 49 131 49Z';
  const wave = (cls, d, color, width) => `<path class="${cls}" d="${d}" stroke="${color}" stroke-width="${width}"/>`;

  /** 'still' is the smiling diamond; 'live' adds the 18 second idle loop of the Allie tab. */
  app.mascot = (kind, cls = '') => kind !== 'live'
    ? `<svg class="allie-face ${cls}" viewBox="64 26 132 114" aria-hidden="true">${body}${open}${smile}</svg>`
    : `<svg class="allie-live ${cls}" viewBox="0 0 260 170" aria-hidden="true">
      <g class="al-entry"><path d="M93 60C112 70 116 70 131 68C146 68 148 82 150 88C152 98 158 102 168 109C150 102 146 100 131 100C116 100 113 88 112 80C110 72 104 68 93 60Z" fill="url(#al-swirl)"/><g class="al-orbit"><path d="M111 46a42 42 0 0 1 38 6M96 104a42 42 0 0 0 36 22M166 116a42 42 0 0 0 10-38"/></g><g fill="#12a866"><rect x="124" y="54" width="16" height="5" rx="2.500" transform="rotate(16 132 56)"/><rect x="122" y="110" width="16" height="5" rx="2.500" transform="rotate(16 130 112)"/></g></g>
      <g class="al-stage"><g class="al-float">
        <g class="al-diamond"><g class="al-aura"><path d="M70 70a62 62 0 0 1 58-46" stroke="#8b7bff"/><path d="M194 90a64 64 0 0 1-34 50" stroke="#7d74d8"/><path d="M168 146a62 62 0 0 1-64 0" stroke="#43c5b0"/><path d="M150 26a62 62 0 0 1 34 30" stroke="#3aa79c"/></g>${spark(166, 38, 3.4)}${spark(203, 104, 3)}${spark(137, 143, 2.8)}${spark(92, 141, 2)}${spark(89, 36, 2)}${body}<g class="al-open">${open}</g><g class="al-shut">${shut}</g>${smile}</g>
        <g class="al-phones"><circle cx="131" cy="88" r="62" fill="#262b7c" opacity=".42"/><circle cx="131" cy="88" r="51" fill="#3a36a8" opacity=".55"/><g class="al-bob"><path d="M91 66C95 34 167 34 172 68" stroke="url(#al-arc)" stroke-width="1.800" fill="none"/><rect x="77" y="62" width="32" height="49" rx="12" fill="#bd83fb" transform="rotate(5 93 86)"/><rect x="153" y="66" width="32" height="49" rx="12" fill="#bd83fb" transform="rotate(5 169 90)"/><path d="${head}" fill="url(#al-round)"/><path d="${head}" fill="url(#al-tint)"/><g transform="translate(1 11)">${shut}${smile}</g></g></g>
        <g class="al-halo"><path d="M62 100C78 150 184 150 199 98" stroke="url(#al-arc)" stroke-width="1.700" fill="none"/><path d="M130 31C152 31 163 44 175 60C186 74 200 82 200 92C200 102 186 100 169 108C153 117 147 124 130 124C113 124 107 117 91 108C74 100 60 102 60 92C60 82 74 74 85 60C97 44 108 31 130 31Z" fill="url(#al-wing)" opacity=".92"/><path d="M130 34C156 36 176 58 176 77C176 98 154 121 130 121C106 121 84 98 84 77C84 58 104 36 130 34Z" fill="url(#al-soft)"/><g transform="translate(0 -4)">${shut}${smile}</g></g>
      </g>
      <g class="al-wave" fill="none" stroke-linecap="round"><rect x="55" y="86" width="150" height="4" rx="2" fill="url(#al-line)"/>${wave('w1', 'M55 88C75 88 82 88 94 88S110 72 122 88 138 104 150 88 164 76 176 88 192 88 205 88', 'url(#al-line)', 3.4)}${wave('w2', 'M55 88C80 88 84 98 100 88S124 74 136 88 156 101 170 88 190 82 205 88', '#5ff3ea', 1.8)}${wave('w3', 'M55 88C90 88 96 78 112 88S140 100 152 88 176 78 205 88', '#c48bff', 1.8)}<g class="al-dust" fill="#5fdcd0">${[[150, 72], [163, 66], [177, 67], [157, 78], [166, 92], [152, 98], [174, 108], [158, 110], [128, 107], [90, 82]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1"/>`).join('')}</g></g></g></svg>`;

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
})(window.StudyApp);
