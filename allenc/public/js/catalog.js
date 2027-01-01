/* One editable settings document on Node, Android and Next. The keys also
   identify illustrations and destinations; label or order changes never break a tool. */
(function (global) {
  'use strict';
  const Result = typeof module !== 'undefined' && module.exports ? require('./result-core.js') : global.AllenResults;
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
    { q: 'How do I ask a doubt?', a: 'Tap Allie in the middle of the bottom bar, then type, scan or speak your question. If the answer does not help, send the doubt to your teacher from the same chat.' },
    { q: 'What works without internet?', a: 'Saved notes, practice, flashcards, your schedule and your results stay on this device. Allie, linked videos and remote PDFs need a connection.' },
    { q: 'Why does a rank say it is being calculated?', a: 'Marks can come out before ranks. The rank appears on the same result screen once it has been published.' },
    { q: 'Why is a recording missing?', a: 'Offline classes show the recording only after it is attached to the class by the course owner.' },
  ];

  /* How to use ALLEN app: ring icon, themed backdrop and the slides of each story.
     `card` picks the screen drawn inside the phone; an uploaded image replaces it. */
  const story = (id, title, color, target, slides) => ({ id, title, color, target, visible: true, image: '', slides: slides.map(([head, text, card]) => ({ title: head, text, card, image: '' })) });
  const storyCards = ['assigned', 'question', 'planner', 'progress', 'leaderboard', 'mistake', 'flash', 'chat', 'teacher', 'tests', 'rank', 'gain', 'mentor', 'mood', 'timer', 'chapters', 'video', 'notes'];
  const defaultHowToUse = [
    story('homework', 'Homework', '#640A3C', '#/planner', [['Get Homework Daily', 'Teachers share homework after class to help you learn better.', 'assigned'], ['Module Questions', 'Solve questions from ALLEN modules for best results', 'question'], ['Stay On Schedule', 'Open Study Planner to see every class and what to revise next.', 'planner']]),
    story('practice', 'Custom Practice', '#3C0A78', '#/practice', [['Build Your Own Practice', 'Pick a subject and start a set that suits you.', 'question'], ['Hit Your Weekly Target', 'Solve questions every week and watch your accuracy grow.', 'progress'], ['Climb the Leaderboard', 'Compare your practice with your centre and your batch.', 'leaderboard']]),
    story('improvement', 'Improvement Book', '#064A3C', '#/improvement', [['Every Mistake, One Place', 'Questions you miss are collected here automatically.', 'mistake'], ['Retry Until It Sticks', 'Answer a missed question correctly once to resolve it.', 'question'], ['Walk In Prepared', 'Go through your Improvement Book before every test.', 'progress']]),
    story('flashcards', 'Flash Cards', '#6B3206', '#/flashcards', [['Revise In Five Minutes', 'Quick cards for formulas and key concepts.', 'flash'], ['Recall, Then Flip', 'Say the answer in your head before you turn the card.', 'flash'], ['Repeat The Tough Ones', 'Cards you miss go to your Improvement Book.', 'mistake']]),
    story('doubts', 'Doubts', '#1F4D14', '#/doubts', [['Ask Allie Anytime', 'Type, scan or speak your doubt.', 'chat'], ['Step-By-Step Answers', 'Turn on Detailed to see the full solution.', 'chat'], ['Need A Teacher?', 'Send any doubt to your teacher with one tap.', 'teacher']]),
    story('tests', 'Tests', '#0B2A6B', '#/tests', [['Every Test In One List', 'See upcoming, past and missed tests together.', 'tests'], ['Know Your Rank', 'Open a result for marks, ranks and subject reports.', 'rank'], ['Find Easy Marks', 'See which questions to fix first after each test.', 'gain']]),
    story('break', 'Break', '#5C3A02', '#/break', [['Talk To Your Mentor', 'Get help with planning, tests and routine.', 'mentor'], ['Check In With Yourself', 'A quick, private mood check whenever you need it.', 'mood'], ['Take A Real Break', 'Short breaks help you remember more.', 'timer']]),
    story('library', 'Library', '#2E1266', '#/library', [['All Your Chapters', 'Browse every subject and chapter in your course.', 'chapters'], ['Watch At Your Pace', 'Videos resume from where you stopped.', 'video'], ['Save Your Notes', 'Keep important notes on this device for later.', 'notes']]),
  ];

  /* Every fixed sentence on the student screens. Owners override them one by one. */
  const labelDefs = [
    ['Study tab', 'study.search', 'Search chapters, videos & more'], ['Study tab', 'study.ongoing', 'Ongoing Topics'], ['Study tab', 'study.browse', 'Browse'],
    ['Study tab', 'study.continue', 'Continue learning'], ['Study tab', 'study.videos', 'VIDEOS'], ['Study tab', 'study.practice', 'Practice More'], ['Study tab', 'study.revise', 'Revise Now'],
    ['Tests tab', 'tests.title', 'Your tests'], ['Tests tab', 'tests.all', 'View all'], ['Tests tab', 'tests.upcoming', 'Upcoming'], ['Tests tab', 'tests.past', 'Past Tests'], ['Tests tab', 'tests.missed', 'Missed Tests'],
    ['Tests tab', 'tests.strip', 'Results are out'], ['Tests tab', 'tests.waiting', 'Result awaited'], ['Tests tab', 'tests.syllabus', 'View Syllabus'], ['Tests tab', 'tests.upcomingStrip', 'UPCOMING TEST'], ['Tests tab', 'tests.again', 'Re-attempt'], ['Tests tab', 'tests.result', 'View Result'],
    ['Tests tab', 'tests.missedTag', 'MISSED TEST'], ['Tests tab', 'tests.noneUpcoming', 'You have no upcoming tests'], ['Tests tab', 'tests.nonePast', 'You have no past tests'], ['Tests tab', 'tests.noneMissed', 'You have no missed tests'], ['Tests tab', 'tests.noneNote', 'Tests will appear once admin schedules them'],
    ['Tests tab', 'tests.report', 'Test Performance Report'], ['Tests tab', 'tests.reportSub', 'Based on your recent tests'], ['Tests tab', 'tests.reportFoot', 'See where you’re gaining marks and *topics to improve*'],
    ['Tests tab', 'tests.mock', '*Mock* Test zone'], ['Tests tab', 'tests.improvement', 'Improvement Book'], ['Tests tab', 'tests.pyq', 'PYQ Solutions'],
    ['Missed test', 'missed.title', 'Looks like you missed this test'], ['Missed test', 'missed.text', 'Students who take the test regularly see up to *20% improvement* in score'], ['Missed test', 'missed.button', 'Answer key'],
    ['Test result', 'result.average', 'Class average'], ['Test result', 'result.solution', 'View test solution'], ['Test result', 'result.summary', 'Marks Summary'], ['Test result', 'result.answered', 'You’ve answered {n}% questions correctly'],
    ['Test result', 'result.correct', 'Correct'], ['Test result', 'result.incorrect', 'Incorrect'], ['Test result', 'result.unattempted', 'Unattempted'], ['Test result', 'result.improve', 'Where can you improve?'],
    ['Test result', 'result.easy', 'Most students answer these Q.s correctly, allows you to earn quick marks.'], ['Test result', 'result.medium', 'Don’t miss out, attempting these will significantly boost your score.'], ['Test result', 'result.hard', 'Solving these Q.s will set you apart from other students'],
    ['Test result', 'result.leaderboard', 'Leaderboard'], ['Test result', 'result.low', 'Low scoring topics'], ['Test result', 'result.lowNote', 'Topics where you scored < 40% and have subject weightage > 5%'], ['Test result', 'result.remaining', 'Remaining topics in the test'],
    ['Rank and result status', 'rank.calculating', 'Rank is being calculated'], ['Rank and result status', 'rank.calculatingNote', 'Your rank will appear here once every paper has been checked.'],
    ['Rank and result status', 'result.pending', 'Your result is being prepared'], ['Rank and result status', 'result.pendingNote', 'Your marks will appear here once your paper has been checked.'],
    ['Custom Practice', 'practice.subtitle', 'Your progress'], ['Custom Practice', 'practice.total', 'TOTAL PRACTICED'], ['Custom Practice', 'practice.subjects', 'SUBJECT-WISE ACCURACY'], ['Custom Practice', 'practice.weekly', 'Weekly Progress'], ['Custom Practice', 'practice.weeks', 'Last 6 weeks'],
    ['Custom Practice', 'practice.left', 'left to complete this week’s target'], ['Custom Practice', 'practice.done', 'This week’s target is complete'], ['Custom Practice', 'practice.board', 'Leaderboard'], ['Custom Practice', 'practice.refresh', 'Ranks update every 1 hr'],
    ['Custom Practice', 'practice.refreshInfo', 'You earn one point for every question you answer in practice. Questions you answer now are added straight away.'], ['Custom Practice', 'practice.cta', 'Keep going, practice more'], ['Custom Practice', 'practice.live', 'students practiced in last 30 minutes'],
    ['Break tab', 'break.title', 'Guidance and Support'], ['Break tab', 'break.mentors', 'Talk to your mentors'], ['Break tab', 'break.recharge', 'Recharge and reset'], ['Break tab', 'break.rechargeNote', 'Take a moment for yourself. Your well being matters'],
    ['Break tab', 'break.survey', 'Mental health survey'], ['Break tab', 'break.surveyNote', 'Quick & anonymous'], ['Break tab', 'break.help', 'Professional help'], ['Break tab', 'break.helpNote', 'Schedule a call with counsellor'],
    ['Break tab', 'break.friend', 'Help a friend'], ['Break tab', 'break.friendNote', 'Provide anonymous support.'], ['Break tab', 'break.history', 'Past mental health related activities'],
    ['Home', 'home.how', 'How to use ALLEN app'], ['Home', 'home.newKicker', 'INTRODUCING'], ['Home', 'home.newTitle', 'New ALLIE'], ['Home', 'home.newButton', 'Try it now'],
    ['Legal pages', 'legal.terms', 'This is a private study library run by your course owner. Lessons, tests and notes are for enrolled students only. Keep your access code to yourself.\n\nThe ALLEN name and artwork belong to their owners. This app is not an official ALLEN service.', 1],
    ['Legal pages', 'legal.privacy', 'Watch progress and doubts are stored in this installation’s database. Saved notes, practice history, leaves, mood check-ins and detail edits stay on this device.\n\nWhen you ask Allie, your question and any photo are sent to the AI provider the course owner has chosen. Counsellor requests are sent to the course owner with your name; “Help a friend” notes are sent without it.', 1],
  ];
  const labelText = Object.fromEntries(labelDefs.map(([, key, text]) => [key, text]));

  /* Artwork the owner can replace. Names match /assets/art/<name>.webp unless noted. */
  const artwork = [
    ['avatar', 'Student photo', 'Your Profile'], ['mentor', 'Mentor photo', 'Break tab'], ['missed', 'Missed test', 'Missed test screen'], ['no-tests', 'No tests', 'Your tests, empty'],
    ['refer-students', 'Referral, students', 'Home banner'], ['refer-gift', 'Referral, gift', 'Home banner'], ['climber', 'Result, climber', 'Test result'],
    ['mood', 'Mental health survey', 'Break tab'], ['counsellor', 'Professional help', 'Break tab'], ['friend', 'Help a friend', 'Break tab'],
    ['book-chemistry', 'Chemistry book', 'Study tab'], ['book-maths', 'Maths book', 'Study tab'], ['book-physics', 'Physics book', 'Study tab'],
    ['how-homework', 'Story ring, Homework', 'Home'], ['how-practice', 'Story ring, Custom Practice', 'Home'], ['how-improvement', 'Story ring, Improvement Book', 'Home'], ['how-flashcards', 'Story ring, Flash Cards', 'Home'], ['how-doubts', 'Story ring, Doubts', 'Home'],
    ['medal-1', 'Gold medal', 'Leaderboards'], ['medal-2', 'Silver medal', 'Leaderboards'], ['medal-3', 'Bronze medal', 'Leaderboards'],
    ['notice-announcement', 'Announcement icon', 'Noticeboard'], ['notice-general', 'General icon', 'Noticeboard'], ['exam', 'Exam emblem', 'PYQ Solutions'], ['set-square', 'Improvement Book, Maths', 'Tests tab'], ['mock-tests', 'Mock Tests tile', 'Study tab'],
  ];
  const coverArt = [['/assets/art/physics-track.webp', 'Physics track'], ['/assets/art/maths-graph.webp', 'Maths graph'], ['/assets/art/chemistry-atom.webp', 'Chemistry atom'], ['/assets/art/functions.webp', 'Functions'], ['/assets/art/pblock.webp', 'P-Block']];

  const defaultTimetable = [
    { subjectId: 'sub_physics', title: 'OFFLINE PHYSICS CLASS', faculty: 'Neeraj Kumar', start: '08:00', end: '09:30', classType: 'offline', thumbnail: '/assets/art/physics-track.webp' },
    { subjectId: 'sub_maths', title: 'OFFLINE MATH CLASS', faculty: 'Shitesh Srivastava', start: '09:45', end: '11:15', classType: 'live', thumbnail: '/assets/art/maths-graph.webp' },
    { subjectId: 'sub_chemistry', title: 'OFFLINE CHEMISTRY CLASS', faculty: 'Daya Shankar Chaudhary', start: '11:30', end: '13:00', classType: 'recorded', thumbnail: '/assets/art/chemistry-atom.webp' },
  ];
  // Starting numbers are added to what the student really answers on the device.
  const defaultPractice = { base: [{ subjectId: 'sub_chemistry', correct: 4, incorrect: 3 }], weeks: [0, 0, 0, 0, 0], weekDone: 0, campus: 'PIONEER HEIGHTS CAMPUS', rankStatus: 'published', entries: [], showLive: true, liveCount: 1110 };
  const defaultImprovement = { title: 'Straight Line', resolved: 0, total: 5 };
  const defaultSections = { report: true, mock: true, improvement: true, pyq: true };
  const defaultExams = ['JEE MAINS', 'JEE ADVANCED', 'BITSAT'];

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

  // PYQ zone opens a paper as its file. These are the official papers on the exam bodies' own sites,
  // and each address was fetched and checked to be a PDF (or the page) when it was added. A paper
  // with no file says so in the app; the owner adds more in Admin → Tests → PYQ files.
  const defaultPyqFiles = [
    ...[2026, 2025, 2023, 2022].flatMap(year => [1, 2].flatMap(n => ['English', 'Hindi'].map(lang => ({ paper: `JEE Advance ${year}`, title: `Paper ${n} · ${lang}`, kind: 'paper', url: `https://jeeadv.ac.in/past_qps/${year}_${n}_${lang}.pdf` })))),
    { paper: 'JEE Mains 2025', title: 'NTA question papers, every shift', kind: 'link', url: 'https://jeemain.nta.nic.in/question-papers-2025/' },
  ].map((f, i) => ({ id: `pyq_${i + 1}`, ...f }));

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

  // Sample questions for a new library. None is taken from an exam paper, so none carries an exam
  // label. They used to, which put them in PYQ zone as if they were previous-year questions; copies
  // saved with those labels lose them when the settings are read.
  const retiredTags = { q1: 'JEE Mains 2025', q2: 'JEE Mains 2024', q3: 'JEE Mains 2025', q4: 'JEE Mains 2023', q5: 'JEE Advance 2025', q6: 'JEE Mains 2024' };
  const questions = [
    ['sub_physics', 'The slope of a velocity–time graph gives which quantity?', 'Acceleration', 'Distance', 'Momentum', 'Speed', 'Acceleration is the change in velocity per unit time.', ''],
    ['sub_physics', 'At which angle is the range of a projectile greatest on level ground?', '45°', '30°', '60°', '90°', 'Range is proportional to sin(2θ). Its maximum is reached at 2θ = 90°.', ''],
    ['sub_chemistry', 'What is the maximum number of electrons in the n = 3 shell?', '18', '6', '8', '9', 'The maximum population of a shell is 2n².', ''],
    ['sub_maths', 'Which expression equals sin² θ + cos² θ?', '1', '0', 'tan θ', '2', 'This is the Pythagorean identity on the unit circle.', ''],
    ['sub_maths', 'What is the slope of y = x² at x = 3?', '6', '9', '2', '3', 'Differentiate y to get 2x, then substitute x = 3.', ''],
    ['sub_chemistry', 'Which element has the greatest electronegativity?', 'Fluorine', 'Oxygen', 'Chlorine', 'Nitrogen', 'Fluorine has a Pauling electronegativity of 3.98.', ''],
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
    homeTestTab: 'upcoming', testSections: defaultSections, mockExams: defaultExams, improvementCard: defaultImprovement,
    allenMarks: { lectures: {} }, allenEvidence: {},
    practiceBoard: defaultPractice, timetable: defaultTimetable, modules: [], labels: {}, images: {},
    pyqPapers: defaultPyqPapers, pyqFiles: defaultPyqFiles,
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

  /* What a new account starts with: the app's own texts and shortcuts, and nothing personal.
     A document marked `blank` falls back to these, so a missing or cleared field can never bring
     the default account's name, batches, tests, mentor or notices into someone else's account. */
  const blankDefaults = {
    ...defaults, blank: true,
    name: '', phone: '', email: '',
    ongoingTopics: [], completedChapters: [], testsCatalog: [], mockExams: [], improvementCard: { title: '', resolved: 0, total: 0 },
    practiceBoard: { base: [], weeks: [0, 0, 0, 0, 0], weekDone: 0, campus: '', rankStatus: 'published', entries: [], showLive: false, liveCount: 0 },
    timetable: [], pyqPapers: [], pyqFiles: [], notices: [], questions: [],
    personalDetails: { gender: '', bloodGroup: '', dob: '', parentName: '', parentPhone: '', batches: [] },
    wellbeing: { mentorName: '', mentorRole: 'Your Personal Mentor', mentorPhone: '', mentorNote: '' },
    courses: [{ grade: '11th', exam: 'JEE Main', mode: 'Classroom', subjects: [] }],
  };
  // Same three slots as the blueprint day, without anyone's faculty names.
  const blankTimetable = defaultTimetable.map(s => ({ ...s, faculty: '', classType: 'offline' }));
  const isBlank = doc => { if (typeof doc === 'string') { try { doc = JSON.parse(doc); } catch { return false; } } return !!doc && doc.blank === true; };

  /** An ALLEN test id, or nothing when it could not be one. */
  const testKey = v => /^[\w-]{3,80}$/.test(v || '') ? String(v) : '';
  const clean = (text, n = 100) => typeof text === 'string' ? text.trim().slice(0, n) : '';
  const bool = (v, fallback = true) => v === undefined ? fallback : (v === true || v === 1 || v === '1' || v === 'true');
  const num = (v, d = 0, lo = -99999, hi = 99999) => { const n = v === null || v === undefined || (typeof v === 'string' && !v.trim()) ? NaN : Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  const whole = (v, d = 0, lo = 0, hi = 99999) => Math.round(num(v, d, lo, hi));
  const link = (v, n = 500) => (/^(https?:\/\/|\/(uploads|assets)\/)[^\s"'<>\\]+$/i.test(v || '') ? clean(v, n) : '');
  const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
  const clock = (v, d = '') => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || '') ? v : d);
  const RANK_STATES = ['published', 'calculating', 'hidden'];

  /* Test dates are stored as YYYY-MM-DD; the two printed forms follow the app: 27 Dec / 27th Dec,2026. */
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const two = n => String(n).padStart(2, '0');
  const ordinal = d => (d % 100 > 10 && d % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][d % 10] || 'th');
  const dates = {
    iso(text) {
      const t = clean(text, 40);
      if (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(t)) return t;
      const m = /(\d{1,2})(?:st|nd|rd|th)?[\s,-]+([A-Za-z]{3})[A-Za-z]*[\s,.-]*(\d{4})/.exec(t);
      const at = m ? MONTHS.findIndex(x => x.toLowerCase() === m[2].toLowerCase()) : -1;
      return at >= 0 && Number(m[1]) >= 1 && Number(m[1]) <= 31 ? `${m[3]}-${two(at + 1)}-${two(Number(m[1]))}` : '';
    },
    label(iso) { const [, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; },
    full(iso) { const [y, m, d] = iso.split('-').map(Number); return `${d}${ordinal(d)} ${MONTHS[m - 1]},${y}`; },
  };
  /** The formula behind every percentile on the reference result: rank 212 of 219 is 3.65. */
  const percentile = (rank, total) => (rank > 0 && total > 0 && rank <= total ? ((total - rank + 1) / total * 100).toFixed(2) : '');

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

  /** An absent value uses the default; an empty one is what the owner chose. */
  const given = (value, n, fallback) => (value === undefined || value === null ? fallback : clean(value, n));
  function cleanPersonal(raw, base) {
    const p = raw && typeof raw === 'object' ? raw : {};
    const batches = Array.isArray(p.batches)
      ? p.batches.slice(0, 12).map(b => ({
        program: clean(b?.program, 140) || clean(b?.batchName, 60) || 'My batch',
        tag: clean(b?.tag, 24) || 'Regular',
        timing: clean(b?.timing, 40) || 'Morning',
        batchName: clean(b?.batchName, 60),
        validTill: clean(b?.validTill, 32),
        formId: clean(b?.formId, 40),
      }))
      : base.batches.map(b => ({ ...b }));
    return {
      gender: given(p.gender, 20, base.gender),
      bloodGroup: given(p.bloodGroup, 10, base.bloodGroup),
      dob: given(p.dob, 24, base.dob),
      parentName: given(p.parentName, 80, base.parentName),
      parentPhone: given(p.parentPhone, 30, base.parentPhone),
      batches,
    };
  }

  function cleanWellbeing(raw, base) {
    const w = raw && typeof raw === 'object' ? raw : {};
    return {
      mentorName: given(w.mentorName, 80, base.mentorName),
      mentorRole: given(w.mentorRole, 60, base.mentorRole),
      mentorPhone: clean(w.mentorPhone, 30),
      mentorNote: given(w.mentorNote, 260, base.mentorNote),
    };
  }

  function cleanNotices(raw, base) {
    if (!Array.isArray(raw)) return base.map(n => ({ ...n, attachments: n.attachments.map(a => ({ ...a })) }));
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

  const cleanTopic = t => ({ name: clean(t?.name, 90), scored: num(t?.scored), max: num(t?.max, 0, 0), correct: whole(t?.correct), incorrect: whole(t?.incorrect), unattempted: whole(t?.unattempted), subtopics: list(t?.subtopics, 20).map(v => clean(v, 90)).filter(Boolean) });
  const cleanTopics = rows => list(rows, 30).map(cleanTopic).filter(t => t.name);
  const cleanRanks = rows => list(rows, 10).map(r => ({ label: clean(r?.label, 32) || 'Rank', rank: whole(r?.rank), total: whole(r?.total), percentile: clean(String(r?.percentile ?? ''), 12), ...(r?.pending ? { pending: true } : {}), ...(r?.rankEnd ? { rankEnd: whole(r.rankEnd) } : {}), ...(r?.basis ? { basis: clean(r.basis, 20) } : {}) }));
  function cleanSubjectReport(s, i) {
    const name = clean(s?.name, 24) || clean(s?.label, 24).toUpperCase() || `SUBJECT ${i + 1}`;
    return {
      id: clean(s?.id, 40) || name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, label: clean(s?.label, 24) || name, theme: ['teal', 'purple', 'indigo', 'green'].includes(s?.theme) ? s.theme : 'indigo',
      score: num(s?.score), maxScore: whole(s?.maxScore, 100, 1), classAvg: num(s?.classAvg), rank: whole(s?.rank), total: whole(s?.total), percentile: clean(String(s?.percentile ?? ''), 8), accuracy: whole(s?.accuracy, 0, 0, 100),
      correct: whole(s?.correct), correctMarks: num(s?.correctMarks), incorrect: whole(s?.incorrect), incorrectMarks: num(s?.incorrectMarks), unattempted: whole(s?.unattempted),
      improvements: list(s?.improvements, 6).map(g => ({ gain: num(g?.gain), count: whole(g?.count), level: clean(g?.level, 16) || 'Easy' })),
      lowTopics: cleanTopics(s?.lowTopics), remainingTopics: cleanTopics(s?.remainingTopics),
      ...(Array.isArray(s?.ranks) && s.ranks.length ? { ranks: cleanRanks(s.ranks) } : {}), ...(link(s?.solutionUrl) ? { solutionUrl: link(s.solutionUrl) } : {}),
    };
  }
  function cleanMarks(raw) {
    const lectures = {};
    const src = raw && typeof raw === 'object' ? raw.lectures || {} : {};
    for (const [id, mark] of Object.entries(src).slice(0, 800)) {
      const key = clean(id, 60).replace(/[^\w-]/g, '');
      if (!key || !mark || typeof mark !== 'object') continue;
      lectures[key] = { localEdited: mark.localEdited === true, sourceId: clean(mark.sourceId, 80) };
    }
    return { lectures };
  }
  function cleanTests(raw, base) {
    if (!Array.isArray(raw)) raw = JSON.parse(JSON.stringify(base));
    const seen = new Set();
    return raw.slice(0, 120).map((t, i) => {
      let id = clean(t?.id, 50).replace(/[^\w-]/g, '') || `test_${i + 1}`;
      while (seen.has(id)) id = `${id.slice(0, 44)}_${i + 1}`;
      seen.add(id);
      const date = dates.iso(t?.date) || dates.iso(t?.fullDate);
      const dateLabel = clean(t?.dateLabel, 24) || (date ? dates.label(date) : '');
      return {
        id, title: clean(t?.title, 80) || 'MINOR TEST', date, time: clock(t?.time),
        dateLabel, fullDate: clean(t?.fullDate, 40) || (date ? dates.full(date) : dateLabel),
        durationMin: whole(t?.durationMin, 180, 5, 600), mode: clean(t?.mode, 20) || 'Offline', paperType: clean(t?.paperType, 32) || 'Main Test',
        status: ['upcoming', 'attempted', 'missed'].includes(t?.status) ? t.status : 'attempted', visible: bool(t?.visible, true),
        resultsOut: bool(t?.resultsOut, true), stripText: clean(t?.stripText, 48),
        rankStatus: RANK_STATES.includes(t?.rankStatus) ? t.rankStatus : 'published', rankMessage: clean(t?.rankMessage, 120),
        subtitle: clean(t?.subtitle, 80), testWindow: clean(t?.testWindow, 60), syllabusId: testKey(t?.syllabusId),
        syllabus: clean(t?.syllabus, 1500), solutionUrl: link(t?.solutionUrl), answerKeyUrl: link(t?.answerKeyUrl),
        score: num(t?.score), maxScore: whole(t?.maxScore, 300, 1), classAvg: num(t?.classAvg), accuracy: whole(t?.accuracy, 0, 0, 100),
        summary: { correct: whole(t?.summary?.correct), correctMarks: num(t?.summary?.correctMarks), incorrect: whole(t?.summary?.incorrect), incorrectMarks: num(t?.summary?.incorrectMarks), unattempted: whole(t?.summary?.unattempted) },
        ranks: cleanRanks(t?.ranks), subjects: list(t?.subjects, 8).map(cleanSubjectReport),
        leaderboard: list(t?.leaderboard, 50).map(r => ({ rank: whole(r?.rank), name: clean(r?.name, 60) || 'Student', score: num(r?.score), ...(r?.medal ? { medal: clean(r.medal, 10) } : {}), ...(r?.isYou ? { isYou: true } : {}) })),
        ...(t?.sourceId ? { sourceId: clean(t.sourceId, 80) } : {}),
        ...(t?.localEdited === true ? { localEdited: true } : t?.sourceId ? { localEdited: false } : {}),
        ...(t?.dateChecked === true ? { dateChecked: true } : {}),
        ...(t?.editedAt ? { editedAt: clean(t.editedAt, 40) } : {}),
        ...(t?.syncResetAt ? { syncResetAt: clean(t.syncResetAt, 40) } : {}),
        ...(t?.editRevision ? { editRevision: whole(t.editRevision) } : {}),
        ...(t?.rankingMode ? { rankingMode: ['cohort', 'official', 'manual'].includes(t.rankingMode) ? t.rankingMode : 'manual' } : {}),
        ...(t?.rankNote ? { rankNote: clean(t.rankNote, 400) } : {}),
        ...(Array.isArray(t?.rankEvidence) && Result ? { rankEvidence: t.rankEvidence.slice(0, 8).map(Result.cleanEvidence).filter(Boolean) } : {}),
        ...(t?.allenSnapshot && typeof t.allenSnapshot === 'object' ? {
          allenSnapshot: {
            title: clean(t.allenSnapshot.title, 80), date: dates.iso(t.allenSnapshot.date) || '',
            status: ['upcoming', 'attempted', 'missed'].includes(t.allenSnapshot.status) ? t.allenSnapshot.status : 'upcoming',
            score: num(t.allenSnapshot.score), maxScore: whole(t.allenSnapshot.maxScore, 300, 1),
            durationMin: whole(t.allenSnapshot.durationMin, 180, 5, 600), mode: clean(t.allenSnapshot.mode, 20) || 'Online',
            ranks: cleanRanks(t.allenSnapshot.ranks), subjects: list(t.allenSnapshot.subjects, 8).map(cleanSubjectReport),
            resultsOut: t.allenSnapshot.resultsOut === true, sourceId: clean(t.allenSnapshot.sourceId, 80),
          },
        } : {}),
      };
    });
  }
  function cleanStories(raw) {
    if (!Array.isArray(raw)) return JSON.parse(JSON.stringify(defaultHowToUse));
    return raw.slice(0, 16).map((h, i) => {
      const base = defaultHowToUse.find(d => d.id === h?.id) || {};
      const slides = Array.isArray(h?.slides) && h.slides.length ? h.slides : base.slides || [{ title: clean(h?.title, 40), text: clean(h?.summary, 160), card: 'assigned' }];
      return {
        id: clean(h?.id, 30).replace(/[^\w-]/g, '') || `story_${i + 1}`, title: clean(h?.title, 32) || base.title || 'Story',
        color: Array.isArray(h?.slides) && /^#[0-9a-f]{6}$/i.test(h?.color) ? h.color : base.color || '#0B2A6B', target: /^#\/[a-z-]+/.test(h?.target || '') ? clean(h.target, 80) : base.target || '#/home', visible: bool(h?.visible, true), image: link(h?.image),
        slides: slides.slice(0, 8).map(s => ({ title: clean(s?.title, 48), text: clean(s?.text, 160), card: storyCards.includes(s?.card) ? s.card : 'assigned', image: link(s?.image) })).filter(s => s.title || s.image),
      };
    }).filter(h => h.slides.length);
  }
  function cleanPractice(raw, base) {
    const p = raw && typeof raw === 'object' ? raw : base;
    const weeks = list(p.weeks, 5).map(v => whole(v)); while (weeks.length < 5) weeks.unshift(0);
    return {
      base: list(p.base, 12).map(b => ({ subjectId: clean(b?.subjectId, 60), correct: whole(b?.correct), incorrect: whole(b?.incorrect) })).filter(b => b.subjectId),
      weeks, weekDone: whole(p.weekDone), campus: clean(p.campus, 60), rankStatus: RANK_STATES.includes(p.rankStatus) ? p.rankStatus : 'published',
      entries: list(p.entries, 100).map((e, i) => ({ id: clean(e?.id, 40) || `lb_${i + 1}`, name: clean(e?.name, 60), campus: clean(e?.campus, 60), group: ['centre', 'batch', 'both'].includes(e?.group) ? e.group : 'both', week: whole(e?.week), last: whole(e?.last) })).filter(e => e.name),
      showLive: bool(p.showLive, true), liveCount: whole(p.liveCount, 0),
    };
  }
  const cleanTimetable = (raw, base) => (Array.isArray(raw) ? raw : base).slice(0, 12).map(s => ({
    subjectId: clean(s?.subjectId, 60), title: clean(s?.title, 160), faculty: clean(s?.faculty, 80), start: clock(s?.start, '08:00'), end: clock(s?.end, '09:30'),
    classType: ['offline', 'live', 'recorded'].includes(s?.classType) ? s.classType : 'offline', thumbnail: link(s?.thumbnail),
  })).filter(s => s.title && s.subjectId);
  function cleanLabels(raw) {
    const out = {};
    for (const [, key, text, long] of labelDefs) { const v = clean(raw?.[key], long ? 4000 : 200); if (v && v !== text) out[key] = v; }
    return out;
  }
  function cleanImages(raw) {
    const out = {};
    for (const [name] of artwork) { const v = link(raw?.[name]); if (v) out[name] = v; }
    return out;
  }

  function read(input) {
    if (typeof input === 'string') {
      try { input = JSON.parse(input); } catch { input = {}; }
    }
    const blank = isBlank(input), base = blank ? blankDefaults : defaults;
    const x = { ...base, ...(input && typeof input === 'object' ? input : {}) };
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
      : base.ongoingTopics.map(o => ({ ...o }));
    const pyqPapers = Array.isArray(input?.pyqPapers)
      ? input.pyqPapers.map(p => clean(p, 48)).filter(Boolean).slice(0, 20)
      : base.pyqPapers.slice();
    const pyqFiles = (Array.isArray(input?.pyqFiles) ? input.pyqFiles : base.pyqFiles).slice(0, 120).map((f, i) => ({
      id: clean(f?.id, 40) || `pyq_${i + 1}`, paper: clean(f?.paper, 48), title: clean(f?.title, 80),
      kind: ['paper', 'key', 'link'].includes(f?.kind) ? f.kind : 'paper', url: link(f?.url),
    })).filter(f => f.paper && (f.title || f.url));
    return {
      ...(blank ? { blank: true } : {}), ...(x.onboarding === 'new' ? { onboarding: 'new' } : {}),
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
      howToUse: cleanStories(input?.howToUse),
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
      testsCatalog: cleanTests(input?.testsCatalog, base.testsCatalog),
      allenMarks: cleanMarks(x.allenMarks),
      allenEvidence: Object.fromEntries(Object.entries(x.allenEvidence || {}).slice(0, 120).map(([id, rows]) => [clean(id, 100), Array.isArray(rows) && Result ? rows.slice(0, 8).map(Result.cleanEvidence).filter(Boolean) : []])),
      homeTestTab: ['upcoming', 'past', 'missed'].includes(x.homeTestTab) ? x.homeTestTab : 'upcoming',
      testSections: Object.fromEntries(Object.keys(defaultSections).map(k => [k, bool(x.testSections?.[k], true)])),
      mockExams: Array.isArray(x.mockExams) ? x.mockExams.map(v => clean(v, 24)).filter(Boolean).slice(0, 9) : base.mockExams.slice(),
      improvementCard: { title: clean(x.improvementCard?.title, 60), resolved: whole(x.improvementCard?.resolved), total: whole(x.improvementCard?.total) },
      practiceBoard: cleanPractice(input?.practiceBoard, base.practiceBoard),
      timetable: cleanTimetable(input?.timetable, base.timetable),
      modules: list(x.modules, 500).map(m => ({ code: clean(m?.code, 40), title: clean(m?.title, 120), answer: clean(m?.answer, 2000), url: link(m?.url) })).filter(m => m.code && (m.answer || m.url)),
      labels: cleanLabels(x.labels),
      images: cleanImages(x.images),
      pyqPapers, pyqFiles,
      notices: cleanNotices(input?.notices, base.notices),
      personalDetails: cleanPersonal(input?.personalDetails, base.personalDetails),
      wellbeing: cleanWellbeing(input?.wellbeing, base.wellbeing),
      courses: courses.length ? courses : base.courses,
      tools: readOrdered(x.tools, defaults.tools, (item, base) => ({
        id: base.id,
        title: (item && clean(item.title, 32)) || base.title,
        visible: item ? item.visible !== false : base.visible,
        badge: item ? !!item.badge : base.badge,
      })),
      questions: (Array.isArray(x.questions) ? x.questions : []).slice(0, 500).map(q => ({
        id: clean(q?.id, 64), subjectId: clean(q?.subjectId, 60), prompt: clean(q?.prompt, 600),
        reason: clean(q?.reason, 600), exam: retiredTags[q?.id] === q?.exam && questions.some(s => s.id === q.id && s.prompt === q.prompt) ? '' : clean(q?.exam, 64),
        options: Array.isArray(q?.options) ? q.options.slice(0, 4).map(v => clean(v, 240)).filter(Boolean) : [],
      })).filter(q => q.id && q.subjectId && q.prompt && q.options.length >= 2),
    };
  }
  /** Saves only the keys an editor sends; everything else in the document stays as it was. */
  function merge(current, patch) {
    if (typeof patch === 'string') { try { patch = JSON.parse(patch); } catch { patch = {}; } }
    return adopt(current, { ...read(current), ...(patch && typeof patch === 'object' ? patch : {}) });
  }
  function mergeImported(current, patch) {
    const before = read(current), incoming = typeof patch === 'string' ? JSON.parse(patch) : { ...patch };
    if (Array.isArray(incoming.testsCatalog)) {
      const protectedRows = new Map(before.testsCatalog.filter(t => t.localEdited).map(t => [t.id, t]));
      incoming.testsCatalog = incoming.testsCatalog.map(t => protectedRows.get(t.id) || before.testsCatalog.find(x => x.localEdited && x.sourceId && x.sourceId === t.sourceId) || t);
      for (const t of protectedRows.values()) if (!incoming.testsCatalog.some(x => x.id === t.id)) incoming.testsCatalog.push(t);
    }
    if (incoming.allenMarks) {
      const marks = { ...before.allenMarks.lectures, ...incoming.allenMarks.lectures };
      for (const [id, row] of Object.entries(before.allenMarks.lectures)) if (row.localEdited) marks[id] = row;
      incoming.allenMarks = { lectures: marks };
    }
    return merge(current, incoming);
  }
  /** Reads a document that came from elsewhere (an import, an editor). Whether a library is a clean
      account or the default one is decided by the library it goes into, never by the file. */
  function adopt(current, incoming) {
    if (typeof incoming === 'string') { try { incoming = JSON.parse(incoming); } catch { incoming = {}; } }
    const { blank, ...doc } = incoming && typeof incoming === 'object' ? incoming : {};
    return read(isBlank(current) ? { ...doc, blank: true } : doc);
  }
  /** What students receive: hidden tests stay out, and so do marks or ranks the owner has not released. */
  function publish(raw) {
    const doc = read(raw);
    delete doc.allenMarks;
    delete doc.allenEvidence;
    const cleanForStudent = t => {
      // The one thing the student screen needs from a sync: which syllabus to open. Text the owner wrote wins.
      const copy = { ...t, syllabusId: t.localEdited && t.syllabus ? '' : testKey(t.sourceId) || t.syllabusId };
      // Internal sync/edit/rank-calculation details never reach student screens (no rank notes either).
      for (const key of ['sourceId', 'localEdited', 'editedAt', 'allenSnapshot', 'rankEvidence', 'rankingMode', 'syncResetAt', 'editRevision', 'rankNote', 'ranking', 'dateChecked']) delete copy[key];
      return copy;
    };
    const noRank = s => ({ ...s, rank: 0, total: 0, percentile: '', ...(s.ranks ? { ranks: [] } : {}) });
    const nowDate = new Date();
    const todayIso = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
    const farFutureMs = nowDate.getTime() + 150 * 86400000;
    doc.testsCatalog = doc.testsCatalog.filter(t => t.visible).map(t => {
      const s = cleanForStudent(t);
      // Never leave an unedited past-dated (or old +1yr rollover) synced test stuck under Upcoming.
      if (t.sourceId && !t.localEdited && s.status === 'upcoming' && s.date) {
        const ms = Date.parse(`${s.date}T12:00:00Z`);
        if (Number.isFinite(ms) && ms > farFutureMs && !t.dateChecked) {
          // Older builds rolled yearless labels (e.g. "31 Oct") a full year ahead: 2027-10-31 -> 2026-10-31.
          s.date = `${Number(s.date.slice(0, 4)) - 1}${s.date.slice(4)}`;
          s.dateLabel = dates.label(s.date); s.fullDate = dates.full(s.date);
          s.status = 'attempted';
        } else if (s.date < todayIso) s.status = 'attempted';
      }
      if (s.status !== 'attempted' || s.resultsOut === false) return { ...s, score: 0, classAvg: 0, accuracy: 0, summary: { correct: 0, correctMarks: 0, incorrect: 0, incorrectMarks: 0, unattempted: 0 }, ranks: [], subjects: [], leaderboard: [] };
      return s.rankStatus === 'published' ? s : { ...s, ranks: s.ranks.map(r => ({ label: r.label, rank: 0, total: 0, percentile: '' })), subjects: s.subjects.map(noRank), leaderboard: [] };
    });
    doc.howToUse = doc.howToUse.filter(h => h.visible);
    return JSON.stringify(doc);
  }
  const catalog = { read, merge, mergeImported, adopt, publish, isBlank, defaults, blankDefaults, blankTimetable, toolArt, profileMeta, dates, percentile, labelDefs, labelText, artwork, coverArt, storyCards };
  if (typeof module !== 'undefined' && module.exports) module.exports = catalog;
  else global.AllenCatalog = catalog;
})(globalThis);
