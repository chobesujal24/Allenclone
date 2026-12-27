/* One editable settings document on Node, Android and Next. The keys also
   identify illustrations and destinations; label or order changes never break a tool. */
(function (global) {
  'use strict';
  const tools = [
    ['notes', 'Revision Notes'], ['practice', 'Custom Practice'],
    ['improvement', 'Improvement Book'], ['flashcards', 'Flashcards'],
    ['downloads', 'Downloads'], ['booster', 'Topic Booster'], ['pyq', 'PYQ zone'],
  ];
  const toolArt = Object.fromEntries(tools.map(([id], i) => [id, i]));
  const profileDefs = [
    ['downloads', 'Downloads', 'ic_download', '#/downloads', false],
    ['personal-details', 'Personal details', 'ic_personal_profile', '#/personal-details', false],
    ['noticeboard', 'Noticeboard', 'ic_document', '#/noticeboard', false],
    ['focus', 'Study with ALLEN Focus', 'ic_allen_selected', 'focus', true],
    ['my-leaves', 'My leaves', 'ui-leave', '#/my-leaves', false],
    ['order-details', 'Order details', 'ic_receipt', '#/order-details', false],
    ['refer', 'Refer a Friend', 'ui-gift', 'refer', false],
    ['report-an-issue', 'Report an issue', 'ui-report', '#/report-an-issue', false],
    ['doubts', 'Your doubts', 'ic_doubt_v2_selected', '#/doubts', false],
    ['help-support', 'Help & Support', 'ic_24_support', '#/help-support', false],
    ['rate-app', 'Rate the app', 'ic_star', 'rate-app', false],
    ['settings', 'Settings', 'ic_setting', '#/settings', false],
    ['terms', 'Terms & Condition', 'ic_copyright', '#/terms', false],
    ['privacy', 'Privacy Policy', 'ic_privacy_policy', '#/privacy', false],
  ];
  const profileMeta = Object.fromEntries(profileDefs.map(([id, label, icon, action, external]) => [id, { id, label, icon, action, external }]));

  const defaultFaqs = [
    { q: 'Where are my classes?', a: 'Tap the calendar beside Schedule, then select a day or use the arrows to move between weeks.' },
    { q: 'How do I save a note?', a: 'Open Revision Notes, tap Save note and find it in Downloads. Linked videos and remote PDFs still require a connection.' },
    { q: 'Why is a recording missing?', a: 'Offline classes show the recording only after it is attached to the class by the course owner.' },
  ];

  const defaultHowToUse = [
    { id: 'homework', title: 'Homework', color: '#EC4899', glyph: 'HW', summary: 'Track daily practice sheets, classroom tasks and submission deadlines in one place.', tip: 'Check Study Planner every evening to mark completed lessons.', target: '#/planner' },
    { id: 'practice', title: 'Custom Practice', color: '#A855F7', glyph: '◎', summary: 'Build targeted question sets by subject to hit your weekly practice target.', tip: 'Aim for 50 questions per week to stay at your peak.', target: '#/practice' },
    { id: 'improvement', title: 'Improvement Book', color: '#10B981', glyph: '↗', summary: 'Every missed question is automatically collected here for focused revision.', tip: 'Answer a missed question correctly once to resolve it.', target: '#/improvement' },
    { id: 'flashcards', title: 'Flash Cards', color: '#F59E0B', glyph: '⚡', summary: 'Active-recall formula and concept cards for rapid 5-minute revision before tests.', tip: 'Recall the formula mentally before flipping the card.', target: '#/flashcards' },
    { id: 'doubts', title: 'Doubts', color: '#22C55E', glyph: '?', summary: 'Ask Allie AI by typing, scanning a photo or speaking — or search Module Solutions.', tip: 'Toggle Detailed mode for full step-by-step derivations.', target: '#/doubts' },
    { id: 'tests', title: 'Tests', color: '#3B82F6', glyph: '✓', summary: 'Review Upcoming, Past and Missed tests with deep Overview, Subject and Chapter analytics.', tip: 'Use "Where can you improve?" to pick up easy marks first.', target: '#/tests' },
    { id: 'break', title: 'Break', color: '#F97316', glyph: '★', summary: 'Connect with your personal mentor, take a quick mood check-in or schedule counsellor support.', tip: 'Short breaks keep memory retention sharp during long study blocks.', target: '#/break' },
    { id: 'library', title: 'Library', color: '#8B5CF6', glyph: '▤', summary: 'Browse all subjects, chapters, recorded lectures and saved revision notes.', tip: 'Save important notes for offline reading before exams.', target: '#/library' },
  ];

  const topic = (name, scored, max, correct, incorrect, subtopics) => ({ name, scored, max, correct, incorrect, unattempted: max / 4 - correct - incorrect, subtopics });
  const paper = (id, dateLabel, fullDate, status, rest = {}) => ({
    id, title: 'MINOR TEST', dateLabel, fullDate, durationMin: 180, mode: 'Offline', paperType: 'Main Test', status, resultsOut: true, solutionUrl: '',
    syllabus: 'Physics: Units And Dimensions, Kinematics, Circular Motion • Chemistry: Mole Concept, Atomic Structure, Chemical Bonding • Maths: Sets, Relations And Functions, Straight Line',
    score: 0, maxScore: 300, classAvg: 0, accuracy: 0, summary: { correct: 0, correctMarks: 0, incorrect: 0, incorrectMarks: 0, unattempted: 75 }, ranks: [], subjects: [], leaderboard: [], ...rest,
  });
  const gains = (e, m, h) => [{ gain: e * 4, count: e, level: 'Easy' }, { gain: m * 4, count: m, level: 'Medium' }, { gain: h * 4, count: h, level: 'Hard' }];
  const defaultTests = [
    paper('test_minor_dec27', '27 Dec', '27th Dec,2026', 'missed'),
    paper('test_minor_dec06', '6 Dec', '6th Dec,2026', 'missed'),
    paper('test_minor_nov30', '30 Nov', '30th Nov,2026', 'attempted', {
      syllabus: 'Physics: Geometrical Optics, Electrostatics, Magnetism, Wave Motion • Chemistry: The P-Block Elements, Chemical Bonding, Mole Concept • Maths: Straight Line, Relations And Functions, Continuity',
      score: 2, classAvg: 40, accuracy: 9, summary: { correct: 7, correctMarks: 28, incorrect: 26, incorrectMarks: -26, unattempted: 42 },
      ranks: [['Test Rank', 212, 219, '3.65'], ['Center Rank', 212, 219, '3.65'], ['Test Center Rank', 212, 219, '3.65'], ['Batch Rank', 57, 60, '6.67'], ['Campus Rank', 212, 219, '3.65']].map(([label, rank, total, percentile]) => ({ label, rank, total, percentile })),
      subjects: [
        { id: 'maths', name: 'MATHS', label: 'Maths', theme: 'teal', score: 1, maxScore: 100, classAvg: 14, rank: 183, total: 219, percentile: '16.89', accuracy: 8,
          correct: 2, correctMarks: 8, incorrect: 7, incorrectMarks: -7, unattempted: 16, improvements: gains(5, 4, 3),
          lowTopics: [topic('Straight Line', -1, 40, 1, 5, ['Slope and intercept form', 'Angle between lines', 'Distance of a point']), topic('Relations And Functions', 2, 32, 1, 2, ['Domain and range', 'Types of functions'])],
          remainingTopics: [topic('Continuity', 0, 28, 0, 0, ['One sided limits', 'Removable discontinuity'])] },
        { id: 'chemistry', name: 'CHEMISTRY', label: 'Chemistry', theme: 'purple', score: -8, maxScore: 100, classAvg: 15, rank: 215, total: 219, percentile: '2.28', accuracy: 4,
          correct: 1, correctMarks: 4, incorrect: 12, incorrectMarks: -12, unattempted: 12, improvements: gains(6, 4, 2),
          lowTopics: [topic('The P-Block Elements', -5, 40, 0, 5, ['Group 13 trends', 'Boron compounds']), topic('Chemical Bonding', -1, 36, 1, 5, ['VSEPR geometry', 'Hybridisation'])],
          remainingTopics: [topic('Mole Concept', -2, 24, 0, 2, ['Limiting reagent', 'Concentration terms'])] },
        { id: 'physics', name: 'PHYSICS', label: 'Physics', theme: 'indigo', score: 9, maxScore: 100, classAvg: 11, rank: 119, total: 219, percentile: '46.12', accuracy: 16,
          correct: 4, correctMarks: 16, incorrect: 7, incorrectMarks: -7, unattempted: 14, improvements: gains(7, 4, 3),
          lowTopics: [topic('Geometrical Optics', 0, 48, 1, 4, ['Mirror formula', 'Refraction at curved surfaces', 'Prism']), topic('Electrostatics', 1, 44, 1, 3, ['Coulomb force', 'Gauss law'])],
          remainingTopics: [topic('Magnetism', 4, 4, 1, 0, ['Force on a moving charge']), topic('Wave Motion', 4, 4, 1, 0, ['Standing waves'])] },
      ],
      leaderboard: [{ rank: 1, name: 'Aarav Kulkarni', score: 154, medal: 'gold' }, { rank: 2, name: 'Diya Deshmukh', score: 136, medal: 'silver' }, { rank: 3, name: 'Rohan Joshi', score: 129, medal: 'bronze' }, { rank: 212, name: 'You', score: 2, isYou: true }],
    }),
    paper('test_minor_nov01', '1 Nov', '1st Nov,2026', 'missed'),
    paper('test_minor_oct11', '11 Oct', '11th Oct,2026', 'missed'),
  ];

  const defaultPyqPapers = [
    'JEE Mains 2025', 'JEE Mains 2024', 'JEE Mains 2023', 'JEE Advance 2023', 'JEE Advance 2022', 'JEE Advance 2025', 'JEE Advance 2026',
  ];

  const defaultNotices = [
    { id: 'nt_1', category: 'General', important: true, dateLabel: '28 Feb', title: 'Important Instruction to fill Online JEE(Main)-2027 Application', body: 'Important Instruction to fill Online JEE(Main)-2027 Application form and category certificate verification.', attachments: [{ name: 'JEE-Main-2027-Guide.pdf', url: '' }, { name: 'Document-Checklist.pdf', url: '' }] },
    { id: 'nt_2', category: 'Announcements', important: true, dateLabel: '8 Mar', title: 'MHT CET NURTURE TEST PLAN 2026–27', body: 'MHT CET NURTURE TEST PLAN 2026–27 full syllabus and minor/major test schedule.', attachments: [{ name: 'MHT-CET-NURTURE-2026.pdf', url: '' }] },
    { id: 'nt_3', category: 'Announcements', important: true, dateLabel: '31 Dec', title: 'Notice for information about NSE', body: 'Dear Student/Parent, Notice for information about NSE Registration Extension is now published.', attachments: [{ name: 'NSE-2026-Schedule.pdf', url: '' }] },
    { id: 'nt_4', category: 'Announcements', important: true, dateLabel: '31 Jan', title: 'MHT-CET TEST PAPER 19/07/2026', body: 'Official question paper and answer key for MHT-CET Practice Paper.', attachments: [{ name: 'PCM-QP-19072026.pdf', url: '' }, { name: 'PCM-Answer-Key.pdf', url: '' }] },
    { id: 'nt_5', category: 'Announcements', important: true, dateLabel: '28 Feb', title: 'Competitive Exam Registration Form 2026–27', body: 'Submit your Olympiad and Competitive Exam preference form before the deadline.', attachments: [{ name: 'Competitive-Exam-Form.pdf', url: '' }] },
  ];

  const defaultPersonal = {
    gender: 'MALE',
    bloodGroup: 'A+',
    dob: '01-01-2010',
    parentName: 'Parent name',
    parentPhone: '••••••0000',
    batches: [
      { program: 'JEE MAIN + MHT-CET + XI (SCI.) ENGLISH', tag: 'Mentorship', timing: 'Morning', batchName: 'CSJN-36-CSJNS-MMB-1', validTill: '01-03-2027', formId: '1000000001' },
      { program: 'JEE MAIN + MHT-CET + XI (SCI.) ENGLISH', tag: 'Regular', timing: 'Morning', batchName: 'CSJN-36-CSJNS', validTill: '01-03-2027', formId: '1000000001' },
    ],
  };

  const defaultWellbeing = {
    mentorName: 'Neeraj Kumar',
    mentorRole: 'Your Personal Mentor',
    mentorPhone: '',
    mentorNote: 'Reach out for academic planning, test strategy or study routine support.',
  };

  const defaultOngoing = [
    { title: 'Relations And Functions NCERT', subjectId: 'sub_maths', subject: 'Maths' },
    { title: 'The P-Block Elements ( Group 13–14)', subjectId: 'sub_chemistry', subject: 'Chemistry' },
    { title: 'Elasticity, Heat And Thermodynamics', subjectId: 'sub_physics', subject: 'Physics' },
  ];

  const defaultReferral = {
    headline: 'Got someone to prep with?',
    ribbon: 'Refer them!',
    youWin: '₹1000 amazon voucher',
    theyWin: '10% off on the course fee',
  };

  const defaultTablet = {
    title: 'ALLEN | Learning Tablet',
    subtitle: 'One device. One purpose. Zero distractions.',
    features: ['Expert faculty', 'All-day battery', 'Distraction-free', 'Learn anywhere'],
    cta: 'Get Yours',
    url: '',
  };

  const questions = [
    ['sub_physics', 'The slope of a velocity–time graph gives which quantity?', 'Acceleration', 'Distance', 'Momentum', 'Speed', 'Acceleration is the change in velocity per unit time.', 'JEE Mains 2025'],
    ['sub_physics', 'At which angle is the range of a projectile greatest on level ground?', '45°', '30°', '60°', '90°', 'Range is proportional to sin(2θ). Its maximum is reached at 2θ = 90°.', 'JEE Mains 2024'],
    ['sub_chemistry', 'What is the maximum number of electrons in the n = 3 shell?', '18', '6', '8', '9', 'The maximum population of a shell is 2n².', 'JEE Mains 2025'],
    ['sub_maths', 'Which expression equals sin² θ + cos² θ?', '1', '0', 'tan θ', '2', 'This is the Pythagorean identity on the unit circle.', 'JEE Mains 2023'],
    ['sub_maths', 'What is the slope of y = x² at x = 3?', '6', '9', '2', '3', 'Differentiate y to get 2x, then substitute x = 3.', 'JEE Advance 2025'],
    ['sub_chemistry', 'Which element has the greatest electronegativity?', 'Fluorine', 'Oxygen', 'Chlorine', 'Nitrogen', 'Fluorine has a Pauling electronegativity of 3.98.', 'JEE Mains 2024'],
    ['sub_biology', 'Which organelle is responsible for most cellular ATP production?', 'Mitochondrion', 'Nucleus', 'Lysosome', 'Golgi apparatus', 'The inner mitochondrial membrane hosts the electron transport chain.', ''],
  ].map(([subjectId, prompt, answer, b, c, d, reason, exam], i) => ({ id: `q${i + 1}`, subjectId, prompt, options: [answer, b, c, d], reason, exam }));

  const defaults = {
    name: 'Sujal Chobe', phone: '••••••3224', email: 'student.11@example.com',
    enrolledBadge: 'ENROLLED STUDENT',
    appVersion: '6.27.2',
    order: '', supportEmail: '', focusUrl: '', goal: 50,
    slogan: 'Stay at your peak', cta: 'Hit your target',
    showWhatsNew: true, whatsNewLabel: "WHAT'S NEW",
    quickTitle: 'Quick Actions',
    showHero: true, heroKicker: '',
    showSchedule: true, scheduleTitle: 'Schedule',
    showTestsWidget: true,
    showHowToUse: true,
    showPromoBanners: true,
    showHomeLibrary: false, subjectsTitle: 'My subjects',
    navLabels: { home: 'Home', planner: 'Study', tests: 'Tests', break: 'Break' },
    allieNavBadge: true, allieNavBadgeText: 'NEW', centerTarget: 'doubts',
    profileItems: profileDefs.map(([id, label]) => ({ id, label, visible: id !== 'doubts' && id !== 'rate-app' })),
    showAdminLink: true, showBackupExport: true, showDeleteAccount: true,
    faqs: defaultFaqs,
    referMessage: '',
    leaveNote: 'Keep a personal record on this device. Contact your mentor for approval.',
    focusPresets: [25, 45, 60],
    breakPresets: [5, 10, 15],
    howToUse: defaultHowToUse,
    referral: defaultReferral,
    tabletPromo: defaultTablet,
    ongoingTopics: defaultOngoing,
    completedChapters: ['chap_phy_1', 'chap_phy_4', 'chap_phy_5', 'chap_chem_4', 'chap_chem_5', 'chap_chem_3', 'chap_math_4', 'chap_math_2'],
    testsCatalog: defaultTests,
    pyqPapers: defaultPyqPapers,
    notices: defaultNotices,
    personalDetails: defaultPersonal,
    wellbeing: defaultWellbeing,
    courses: [
      { grade: '11th', exam: 'JEE Main', mode: 'Classroom', subjects: ['sub_physics', 'sub_chemistry', 'sub_maths'] },
      { grade: '11th', exam: 'NEET', mode: 'Classroom', subjects: ['sub_physics', 'sub_chemistry', 'sub_biology'] },
    ],
    tools: tools.map(([id, title], i) => ({ id, title, badge: i === 0 || i === 5, visible: true })),
    questions,
  };

  const clean = (text, n = 100) => typeof text === 'string' ? text.trim().slice(0, n) : '';
  const bool = (v, fallback = true) => v === undefined ? fallback : (v === true || v === 1 || v === '1' || v === 'true');
  const presets = (list, fallback) => {
    if (!Array.isArray(list)) return fallback.slice();
    const nums = list.map(n => Math.max(1, Math.min(240, parseInt(n, 10) || 0))).filter(Boolean).slice(0, 4);
    return nums.length ? nums : fallback.slice();
  };

  function readOrdered(rawList, defs, mapItem) {
    const byId = new Map(defs.map(d => [d.id, d]));
    const seen = new Set();
    const out = [];
    if (Array.isArray(rawList)) {
      for (const item of rawList) {
        const base = item && byId.get(item.id);
        if (!base || seen.has(base.id)) continue;
        seen.add(base.id);
        out.push(mapItem(item, base));
      }
    }
    for (const base of defs) {
      if (!seen.has(base.id)) out.push(mapItem(null, base));
    }
    return out;
  }

  function cleanPersonal(raw) {
    const p = raw && typeof raw === 'object' ? raw : {};
    const batches = Array.isArray(p.batches) && p.batches.length
      ? p.batches.slice(0, 12).map(b => ({
        program: clean(b?.program, 140) || 'JEE MAIN + XI (SCI.)',
        tag: clean(b?.tag, 24) || 'Regular',
        timing: clean(b?.timing, 40) || 'Morning',
        batchName: clean(b?.batchName, 60),
        validTill: clean(b?.validTill, 32),
        formId: clean(b?.formId, 40),
      }))
      : defaultPersonal.batches.map(b => ({ ...b }));
    return {
      gender: clean(p.gender, 20) || defaultPersonal.gender,
      bloodGroup: clean(p.bloodGroup, 10) || defaultPersonal.bloodGroup,
      dob: clean(p.dob, 24) || defaultPersonal.dob,
      parentName: clean(p.parentName, 80) || defaultPersonal.parentName,
      parentPhone: clean(p.parentPhone, 30) || defaultPersonal.parentPhone,
      batches,
    };
  }

  function cleanWellbeing(raw) {
    const w = raw && typeof raw === 'object' ? raw : {};
    return {
      mentorName: clean(w.mentorName, 80) || defaultWellbeing.mentorName,
      mentorRole: clean(w.mentorRole, 60) || defaultWellbeing.mentorRole,
      mentorPhone: clean(w.mentorPhone, 30),
      mentorNote: clean(w.mentorNote, 260) || defaultWellbeing.mentorNote,
    };
  }

  function cleanNotices(raw) {
    if (!Array.isArray(raw)) return defaultNotices.map(n => ({ ...n, attachments: n.attachments.map(a => ({ ...a })) }));
    return raw.slice(0, 60).map((n, i) => ({
      id: clean(n?.id, 40) || `nt_${i + 1}`,
      category: clean(n?.category, 32) || 'Announcements',
      important: bool(n?.important, false),
      dateLabel: clean(n?.dateLabel, 24) || 'Today',
      title: clean(n?.title, 180),
      body: clean(n?.body, 800),
      attachments: Array.isArray(n?.attachments)
        ? n.attachments.slice(0, 6).map(a => ({ name: clean(a?.name, 80), url: clean(a?.url, 500) })).filter(a => a.name)
        : [],
    })).filter(n => n.title);
  }

  function cleanTests(raw) {
    if (!Array.isArray(raw)) return JSON.parse(JSON.stringify(defaultTests));
    return raw.slice(0, 40).map((t, i) => ({
      id: clean(t?.id, 50) || `test_${i + 1}`,
      title: clean(t?.title, 80) || 'MINOR TEST',
      dateLabel: clean(t?.dateLabel, 24) || '27 Dec',
      fullDate: clean(t?.fullDate, 40) || clean(t?.dateLabel, 24) || '27th Dec, 2026',
      durationMin: Math.max(10, Math.min(600, parseInt(t?.durationMin, 10) || 180)),
      mode: clean(t?.mode, 20) || 'Offline',
      paperType: clean(t?.paperType, 32) || 'Main Test',
      status: ['upcoming', 'attempted', 'missed'].includes(t?.status) ? t.status : 'attempted',
      resultsOut: bool(t?.resultsOut, true),
      syllabus: clean(t?.syllabus, 500),
      solutionUrl: /^(https?:\/\/|\/(uploads|assets)\/)/i.test(t?.solutionUrl || '') ? clean(t.solutionUrl, 500) : '',
      score: Number.isFinite(Number(t?.score)) ? Number(t.score) : 0,
      maxScore: Math.max(1, Number.isFinite(Number(t?.maxScore)) ? Number(t.maxScore) : 300),
      classAvg: Number.isFinite(Number(t?.classAvg)) ? Number(t.classAvg) : 0,
      accuracy: Math.max(0, Math.min(100, Number.isFinite(Number(t?.accuracy)) ? Number(t.accuracy) : 0)),
      summary: t?.summary && typeof t.summary === 'object' ? {
        correct: Math.max(0, parseInt(t.summary.correct, 10) || 0),
        correctMarks: Number.isFinite(Number(t.summary.correctMarks)) ? Number(t.summary.correctMarks) : 0,
        incorrect: Math.max(0, parseInt(t.summary.incorrect, 10) || 0),
        incorrectMarks: Number.isFinite(Number(t.summary.incorrectMarks)) ? Number(t.summary.incorrectMarks) : 0,
        unattempted: Math.max(0, parseInt(t.summary.unattempted, 10) || 0),
      } : { correct: 0, correctMarks: 0, incorrect: 0, incorrectMarks: 0, unattempted: 0 },
      ranks: Array.isArray(t?.ranks) ? t.ranks.slice(0, 8) : [],
      subjects: Array.isArray(t?.subjects) ? t.subjects.slice(0, 6) : [],
      leaderboard: Array.isArray(t?.leaderboard) ? t.leaderboard.slice(0, 20) : [],
    }));
  }

  function read(input) {
    if (typeof input === 'string') {
      try { input = JSON.parse(input); } catch { input = {}; }
    }
    const x = { ...defaults, ...(input && typeof input === 'object' ? input : {}) };
    const courses = (Array.isArray(x.courses) ? x.courses : []).slice(0, 30).map(c => ({
      grade: clean(c?.grade, 16), exam: clean(c?.exam, 32), mode: clean(c?.mode, 28),
      subjects: Array.isArray(c?.subjects) ? c.subjects.map(id => clean(id, 60)).filter(Boolean) : [],
    })).filter(c => c.grade && c.exam);
    const navRaw = x.navLabels && typeof x.navLabels === 'object' ? x.navLabels : {};
    const centerTarget = ['doubts', 'ask', 'buddy', 'practice'].includes(x.centerTarget) ? x.centerTarget : 'doubts';
    const faqs = Array.isArray(input?.faqs)
      ? input.faqs.slice(0, 30).map(f => ({ q: clean(f?.q, 160), a: clean(f?.a, 600) })).filter(f => f.q && f.a)
      : defaultFaqs.map(f => ({ ...f }));
    const refRaw = x.referral && typeof x.referral === 'object' ? x.referral : {};
    const tabRaw = x.tabletPromo && typeof x.tabletPromo === 'object' ? x.tabletPromo : {};
    const ongoingTopics = Array.isArray(input?.ongoingTopics)
      ? input.ongoingTopics.slice(0, 12).map(o => ({ title: clean(o?.title, 120), subjectId: clean(o?.subjectId, 60), subject: clean(o?.subject, 40) })).filter(o => o.title)
      : defaultOngoing.map(o => ({ ...o }));
    const pyqPapers = Array.isArray(input?.pyqPapers)
      ? input.pyqPapers.map(p => clean(p, 48)).filter(Boolean).slice(0, 20)
      : defaultPyqPapers.slice();
    return {
      name: clean(x.name, 60), phone: clean(x.phone, 30), email: clean(x.email, 120),
      enrolledBadge: clean(x.enrolledBadge, 32) || defaults.enrolledBadge,
      appVersion: clean(x.appVersion, 16) || defaults.appVersion,
      order: clean(x.order, 500),
      supportEmail: clean(x.supportEmail, 120), focusUrl: /^https:\/\/[^\s]+$/i.test(x.focusUrl) ? clean(x.focusUrl, 600) : '',
      goal: Math.max(1, Math.min(999, parseInt(x.goal, 10) || 50)),
      slogan: clean(x.slogan, 32) || defaults.slogan, cta: clean(x.cta, 22) || defaults.cta,
      showWhatsNew: bool(x.showWhatsNew, true),
      whatsNewLabel: clean(x.whatsNewLabel, 24) || defaults.whatsNewLabel,
      quickTitle: clean(x.quickTitle, 32) || defaults.quickTitle,
      showHero: bool(x.showHero, true),
      heroKicker: clean(x.heroKicker, 32),
      showSchedule: bool(x.showSchedule, true),
      scheduleTitle: clean(x.scheduleTitle, 32) || defaults.scheduleTitle,
      showTestsWidget: bool(x.showTestsWidget, true),
      showHowToUse: bool(x.showHowToUse, true),
      showPromoBanners: bool(x.showPromoBanners, true),
      showHomeLibrary: bool(x.showHomeLibrary, false),
      subjectsTitle: clean(x.subjectsTitle, 32) || defaults.subjectsTitle,
      navLabels: {
        home: clean(navRaw.home, 14) || defaults.navLabels.home,
        planner: clean(navRaw.planner, 14) || defaults.navLabels.planner,
        tests: clean(navRaw.tests, 14) || defaults.navLabels.tests,
        break: clean(navRaw.break, 14) || defaults.navLabels.break,
      },
      allieNavBadge: bool(x.allieNavBadge, true),
      allieNavBadgeText: clean(x.allieNavBadgeText, 8) || defaults.allieNavBadgeText,
      centerTarget,
      profileItems: readOrdered(x.profileItems, defaults.profileItems, (item, base) => ({
        id: base.id,
        label: (item && clean(item.label, 40)) || base.label,
        visible: item ? item.visible !== false : base.visible,
      })),
      showAdminLink: bool(x.showAdminLink, true),
      showBackupExport: bool(x.showBackupExport, true),
      showDeleteAccount: bool(x.showDeleteAccount, true),
      faqs,
      referMessage: clean(x.referMessage, 300),
      leaveNote: clean(x.leaveNote, 240) || defaults.leaveNote,
      focusPresets: presets(x.focusPresets, defaults.focusPresets),
      breakPresets: presets(x.breakPresets, defaults.breakPresets),
      howToUse: readOrdered(x.howToUse, defaultHowToUse, (item, base) => ({
        id: base.id,
        title: (item && clean(item.title, 28)) || base.title,
        color: (item && /^#[0-9a-f]{6}$/i.test(item.color || '') ? item.color : base.color),
        glyph: (item && clean(item.glyph, 4)) || base.glyph,
        summary: (item && clean(item.summary, 240)) || base.summary,
        tip: (item && clean(item.tip, 180)) || base.tip,
        target: (item && /^#\/[a-z0-9/_-]+$/i.test(item.target || '') ? clean(item.target, 60) : base.target),
      })),
      referral: {
        headline: clean(refRaw.headline, 60) || defaultReferral.headline,
        ribbon: clean(refRaw.ribbon, 30) || defaultReferral.ribbon,
        youWin: clean(refRaw.youWin, 60) || defaultReferral.youWin,
        theyWin: clean(refRaw.theyWin, 60) || defaultReferral.theyWin,
      },
      tabletPromo: {
        title: clean(tabRaw.title, 50) || defaultTablet.title,
        subtitle: clean(tabRaw.subtitle, 80) || defaultTablet.subtitle,
        features: Array.isArray(tabRaw.features) && tabRaw.features.length ? tabRaw.features.slice(0, 4).map(f => clean(f, 32)).filter(Boolean) : defaultTablet.features.slice(),
        cta: clean(tabRaw.cta, 24) || defaultTablet.cta,
        url: /^https:\/\/[^\s]+$/i.test(tabRaw.url) ? clean(tabRaw.url, 500) : '',
      },
      ongoingTopics,
      completedChapters: (Array.isArray(x.completedChapters) ? x.completedChapters : []).map(v => clean(v, 60)).filter(Boolean).slice(0, 1000),
      testsCatalog: cleanTests(input?.testsCatalog),
      pyqPapers,
      notices: cleanNotices(input?.notices),
      personalDetails: cleanPersonal(input?.personalDetails),
      wellbeing: cleanWellbeing(input?.wellbeing),
      courses: courses.length ? courses : defaults.courses,
      tools: readOrdered(x.tools, defaults.tools, (item, base) => ({
        id: base.id,
        title: (item && clean(item.title, 32)) || base.title,
        visible: item ? item.visible !== false : base.visible,
        badge: item ? !!item.badge : base.badge,
      })),
      questions: (Array.isArray(x.questions) ? x.questions : []).slice(0, 500).map(q => ({
        id: clean(q?.id, 64), subjectId: clean(q?.subjectId, 60), prompt: clean(q?.prompt, 600),
        reason: clean(q?.reason, 600), exam: clean(q?.exam, 64),
        options: Array.isArray(q?.options) ? q.options.slice(0, 4).map(v => clean(v, 240)).filter(Boolean) : [],
      })).filter(q => q.id && q.subjectId && q.prompt && q.options.length >= 2),
    };
  }
  const catalog = { read, defaults, toolArt, profileMeta };
  if (typeof module !== 'undefined' && module.exports) module.exports = catalog;
  else global.AllenCatalog = catalog;
})(globalThis);
