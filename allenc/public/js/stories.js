/* "How to use ALLEN app": full-screen stories opened from the rings on Home.
   Slides, colours and pictures come from Admin → Practice & stories. */
'use strict';
(function (app) {
  const { state, esc, icon, label } = app;
  const ACCENT = { homework: '#e6308f', practice: '#a855f7', improvement: '#14c48d', flashcards: '#f59e0b', doubts: '#5fd068', tests: '#3f8cff', break: '#fbbf24', library: '#8f6bff' };
  const BADGE = { homework: 'HW', practice: '◎', improvement: '↗', flashcards: '⚡', doubts: '?', tests: '✓', break: '★', library: '▤' };
  let live = null;

  /* ----------------------------------------------------- phone screens */
  const lines = (...w) => w.map(n => `<i class="ln" style="width:${n}%"></i>`).join('');
  const graph = d => `<svg viewBox="0 0 74 44" aria-hidden="true"><path d="M8 4v34h60" stroke="#3b4453" fill="none"/><path d="${d}" stroke="#2f3a4a" stroke-width="1.700" fill="none"/><text x="1" y="9" font-size="9" fill="#3b4453">ε</text><text x="66" y="43" font-size="9" fill="#3b4453">t</text></svg>`;
  const row = (mark, title, note, end = '') => `<div class="s-row"><u>${mark}</u><span><b>${title}</b><small>${note}</small></span>${end ? `<em>${end}</em>` : ''}</div>`;
  const CARDS = {
    assigned: ['Homework', `<p class="s-tag">Assigned Today</p>${row('HW', 'Kinematics', 'Physics · 12 Qs.', '9 PM')}${row('HW', 'Mole Concept', 'Chemistry · 10 Qs.', '9 PM')}<div class="s-btn">Start homework</div>`],
    question: ['EMI and AC', `<p class="s-q"><span>‹</span><b>Question 3</b><span>›</span></p>${lines(100, 100, 100, 62)}<svg class="s-coil" viewBox="0 0 150 34" aria-hidden="true"><text x="0" y="24" font-size="17" fill="#222">S</text><path d="M14 15h34v7H14z" fill="none" stroke="#2583c5" stroke-width="2"/><path d="M18 8h28m-6-4 7 4-7 4" stroke="#c4161c" stroke-width="2" fill="none"/><text x="52" y="24" font-size="17" fill="#222">N</text><path d="M72 28c0-26 13-26 13-8s-9 9-3-8 15-6 12 6-9 6-3-7 15-5 12 7-9 5-3-7 15-5 12 7-8 6-3-6 15-6 15 16" fill="none" stroke="#2583c5" stroke-width="2"/></svg>
      ${['M8 14c8 2 10 20 22 20s14-24 30-24', 'M8 28c4 12 12 10 16 0s10-14 18-4 14 2 20 2', 'M8 36c10-2 10-26 24-26s14 24 30 26'].map(d => `<div class="s-opt"><i></i>${graph(d)}</div>`).join('')}`],
    planner: ['Study Planner', `<div class="s-days">${['M 21', 'T 22', 'W 23', 'T 24', 'F 25'].map((d, i) => `<span class="${i === 4 ? 'on' : ''}">${d}</span>`).join('')}</div>${row('▶', 'Physics class', '08:00 AM – 09:30 AM')}${row('▶', 'Maths class', '09:45 AM – 11:15 AM')}${row('▶', 'Chemistry class', '11:30 AM – 01:00 PM')}`],
    progress: ['Your progress', `<p class="s-tag">This week</p><div class="s-big">36<small>/ 50 Qs.</small></div><div class="s-bar"><i style="width:72%"></i></div>${row('✓', '57% accuracy', 'Up from last week')}`],
    leaderboard: ['Leaderboard', `<div class="s-tabs"><span class="on">My Centre</span><span>My Batch</span></div>${row('1', 'You', '48 questions this week', '48')}${row('2', 'Student A', '41 questions this week', '41')}${row('3', 'Student B', '37 questions this week', '37')}`],
    mistake: ['Improvement Book', `<p class="s-tag">Saved for review</p>${lines(100, 96, 58)}<div class="s-opt no"><i></i><b>Your answer</b></div><div class="s-opt yes"><i></i><b>Correct answer</b></div><div class="s-btn">Retry question</div>`],
    flash: ['Flash Cards', `<div class="s-flash"><small>FORMULA</small><b>v² = u² + 2as</b><p>Tap to turn the card</p></div><div class="s-two"><span>Review again</span><span class="on">I knew it</span></div>`],
    chat: ['Allie', `<div class="s-me">Why is work zero in uniform circular motion?</div><div class="s-allie">${app.mascot('still')}<p>Force points to the centre and velocity is along the tangent. They are at 90°, so W = F·d·cos 90° = 0.</p></div>`],
    teacher: ['My Doubts', `${row('✓', 'Sent to your teacher', 'Physics doubt')}<div class="s-allie t"><p><b>Teacher</b>Good question. Draw the free body diagram first, then resolve along the incline.</p></div><div class="s-btn">Mark as resolved</div>`],
    tests: ['Your tests', `<div class="s-tabs"><span>Upcoming</span><span class="on">Past Tests</span><span>Missed</span></div><div class="s-strip">Results are out</div>${row('✎', 'MINOR TEST', '180 Min · Offline')}<div class="s-two"><span>Re-attempt</span><span class="on">View Result</span></div>`],
    rank: ['Test result', `<div class="s-ring"><b>212</b><small>/300</small></div><div class="s-two"><span><small>Test Rank</small><b>12</b></span><span><small>Batch Rank</small><b>4</b></span></div><div class="s-btn">View test solution</div>`],
    gain: ['Where can you improve?', `${row('↗', 'Gain 28 Marks', '7 Easy Q. missed')}${row('↗', 'Gain 16 Marks', '4 Medium Q. missed')}${row('↗', 'Gain 12 Marks', '3 Hard Q. missed')}`],
    mentor: ['Guidance and Support', `${row('☺', 'Your Personal Mentor', 'Talk about planning and tests', '✆')}<div class="s-btn">Request a call back</div>`],
    mood: ['Mental health survey', `<p class="s-tag">How are you feeling today?</p><div class="s-mood"><span>😄</span><span class="on">🙂</span><span>😐</span><span>😔</span></div><div class="s-btn">Save check-in</div>`],
    timer: ['Break timer', `<div class="s-ring"><b>05:00</b><small>Rest your eyes</small></div><div class="s-two"><span>10 min</span><span class="on">Start</span></div>`],
    chapters: ['Chemistry', `${row('✓', 'Chemical Bonding', 'Completed')}${row('◷', 'The P-Block Elements', 'Recent topic')}${row('›', 'Atomic Structure', 'Not started')}`],
    video: ['Continue learning', `<div class="s-video"><i></i></div><b class="s-title">Understanding Functions</b><div class="s-bar"><i style="width:66%"></i></div>`],
    notes: ['Downloads', `${row('▤', 'Units and Dimensions', 'Saved note')}${row('▤', 'Chemical Bonding', 'Saved note')}<div class="s-btn">Open PDF</div>`],
  };
  const phone = s => {
    if (s.image) return `<div class="s-photo"><img src="${esc(s.image)}" alt=""></div>`;
    const [title, card] = CARDS[s.card] || CARDS.assigned;
    return `<div class="s-phone"><i class="notch"></i><div class="s-screen"><p>${title}<span>⌄</span></p>${s.card === 'question' ? '<em>Question Type : Single Correct</em>' : lines(46)}<div class="s-ghost">${lines(90, 100, 84, 70)}</div>${s.card === 'question' ? '<div class="s-foot"><span>Mark for Review &amp; Next</span><span>Clear Response</span><span>Save &amp; Next</span></div>' : ''}</div></div>
      <div class="s-pop">${card}</div><svg class="s-arrow ${s.card === 'question' ? 'deep' : ''}" viewBox="0 0 200 190" aria-hidden="true"><path d="M196 74C140 76 84 66 34 46M34 46l34-8M34 46l18 28" /><path d="M196 74c-44 4-66 74-44 92 20 14 40-6 48-22" opacity=".55"/></svg>`;
  };

  /* ------------------------------------------------------------- viewer */
  function show(index) {
    const { story, box } = live, s = story.slides[index];
    if (!s) return index < 0 ? show(0) : close();
    live.index = index;
    box.querySelectorAll('.s-bars i').forEach((el, i) => { el.className = i < index ? 'full' : ''; });
    const bar = box.querySelectorAll('.s-bars i')[index];
    void bar.offsetWidth; // restarts the timer when the same slide is shown again
    bar.className = 'now';
    box.querySelector('.s-stage').innerHTML = phone(s);
    box.querySelector('.s-copy').innerHTML = `<h2>${esc(s.title)}</h2><p>${esc(s.text)}</p>${index === story.slides.length - 1 ? `<button data-story="go">Open ${esc(story.title)}${icon('ic_arrow_right')}</button>` : ''}`;
    fit();
  }
  function fit() {
    if (!live) return;
    const stage = live.box.querySelector('.s-stage'), rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
    if (stage.clientHeight) stage.style.setProperty('--fit', Math.min(1, stage.clientHeight / (55 * rem)));
  }
  function close(target) {
    if (!live) return;
    const { box, back } = live;
    live = null;
    document.removeEventListener('keydown', keys);
    window.removeEventListener('popstate', popped);
    window.removeEventListener('resize', fit);
    document.body.classList.remove('sheet-open');
    box.classList.add('bye');
    setTimeout(() => box.remove(), app.calm() ? 0 : 180);
    back?.focus?.({ preventScroll: true });
    if (history.state?.story) { if (target) history.replaceState({ ...history.state, story: 0 }, ''); else history.back(); }
    if (target) app.go(target);
  }
  function popped() { if (live && !history.state?.story) close(); }
  function keys(event) {
    if (event.key === 'Escape') close();
    if (event.key === 'ArrowRight') show(live.index + 1);
    if (event.key === 'ArrowLeft') show(live.index - 1);
  }
  app.openStory = id => {
    const story = state.ui.howToUse.find(h => h.id === id);
    if (!story || live) return;
    const box = document.createElement('div');
    box.className = 'story';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', story.title);
    box.style.setProperty('--c', story.color);
    box.style.setProperty('--accent', ACCENT[story.id] || '#7db3ff');
    box.innerHTML = `<div class="s-back" aria-hidden="true"><i></i><i></i><i></i><svg viewBox="0 0 100 100"><path d="M50 0c4 34 16 46 50 50-34 4-46 16-50 50-4-34-16-46-50-50 34-4 46-16 50-50z"/></svg></div>
      <div class="s-bars">${story.slides.map(() => '<span><i></i></span>').join('')}</div>
      <header><b>${esc(BADGE[story.id] || story.title.slice(0, 1))}</b><h1>${esc(story.title)}</h1><button data-story="close" aria-label="Close">${icon('ui-close')}</button></header>
      <div class="s-stage"></div><div class="s-copy" aria-live="polite"></div>
      <button class="s-edge left" data-story="prev" aria-label="Previous slide"></button><button class="s-edge right" data-story="next" aria-label="Next slide"></button>`;
    live = { story, box, index: 0, back: document.activeElement };
    document.body.append(box);
    document.body.classList.add('sheet-open');
    history.pushState({ ...history.state, story: 1 }, '');
    window.addEventListener('popstate', popped);
    window.addEventListener('resize', fit);
    document.addEventListener('keydown', keys);

    // Press and hold pauses; a short tap on either side moves between slides.
    let held = 0;
    const hold = () => { held = Date.now(); box.classList.add('hold'); }, release = () => box.classList.remove('hold');
    box.addEventListener('pointerdown', hold);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(name => box.addEventListener(name, release));
    box.addEventListener('contextmenu', event => event.preventDefault());
    box.addEventListener('animationend', event => { if (event.target.classList.contains('now')) show(live.index + 1); });
    box.addEventListener('click', event => {
      const what = event.target.closest('[data-story]')?.dataset.story;
      if (!what || !live) return;
      if (what === 'close') return close();
      if (what === 'go') return close(story.target);
      if (held && Date.now() - held > 280) return;
      show(live.index + (what === 'next' ? 1 : -1));
    });
    show(0);
    box.querySelector('[data-story=close]').focus({ preventScroll: true });
  };
  app.storyTitle = () => label('home.how');
})(window.StudyApp);
