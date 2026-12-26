/* Starter content for ALLEN — shared by the Node server and the Android app.
 * Loads as a classic script (window.ALLEN_SEED) and as CommonJS. */
(function (root, factory) {
  var data = factory();
  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.ALLEN_SEED = data;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var SUBJECTS = [
    {
      id: 'sub_physics',
      name: 'Physics',
      icon: 'physics',
      color: '#005AA9',
      description: 'Mechanics, electricity, optics and modern physics.',
      order: 1,
    },
    {
      id: 'sub_chemistry',
      name: 'Chemistry',
      icon: 'chemistry',
      color: '#0F9D6B',
      description: 'Physical, organic and inorganic chemistry.',
      order: 2,
    },
    {
      id: 'sub_maths',
      name: 'Maths',
      icon: 'maths',
      color: '#6C4BD8',
      description: 'Algebra, calculus, coordinate geometry and more.',
      order: 3,
    },
    {
      id: 'sub_biology',
      name: 'Biology',
      icon: 'biology',
      color: '#E4457A',
      description: 'Botany, zoology and human physiology.',
      order: 4,
    },
  ];

  var CHAPTERS = [
    { id: 'chap_phy_1', subjectId: 'sub_physics', title: 'Units & Measurements', order: 1 },
    { id: 'chap_phy_2', subjectId: 'sub_physics', title: 'Kinematics', order: 2 },
    { id: 'chap_phy_3', subjectId: 'sub_physics', title: 'Laws of Motion', order: 3 },
    { id: 'chap_chem_1', subjectId: 'sub_chemistry', title: 'Some Basic Concepts', order: 1 },
    { id: 'chap_chem_2', subjectId: 'sub_chemistry', title: 'Atomic Structure', order: 2 },
    { id: 'chap_chem_3', subjectId: 'sub_chemistry', title: 'Chemical Bonding', order: 3 },
    { id: 'chap_math_1', subjectId: 'sub_maths', title: 'Sets & Functions', order: 1 },
    { id: 'chap_math_2', subjectId: 'sub_maths', title: 'Trigonometry', order: 2 },
    { id: 'chap_math_3', subjectId: 'sub_maths', title: 'Differentiation', order: 3 },
    { id: 'chap_bio_1', subjectId: 'sub_biology', title: 'Cell: The Unit of Life', order: 1 },
    { id: 'chap_bio_2', subjectId: 'sub_biology', title: 'Plant Physiology', order: 2 },
    { id: 'chap_bio_3', subjectId: 'sub_biology', title: 'Human Physiology', order: 3 },
  ];

  var LECTURES = [
    {
      id: 'lec_phy_1',
      subjectId: 'sub_physics',
      chapterId: 'chap_phy_1',
      title: 'Units, Dimensions & Error Analysis',
      faculty: 'Dr. A. Sharma',
      description:
        'Review the 42-minute class with this 42-second recap. The PDF covers SI units, dimensional checks, derived quantities and measurement uncertainty.',
      sourceType: 'mp4',
      sourceUrl: '/assets/lessons/units.mp4',
      thumbnail: '/assets/lessons/units.png',
      notesUrl: '/assets/lessons/units.pdf',
      durationMin: 42,
      free: true,
      published: true,
      order: 1,
    },
    {
      id: 'lec_phy_2',
      subjectId: 'sub_physics',
      chapterId: 'chap_phy_2',
      title: 'Projectile Motion — Concepts & Problems',
      faculty: 'Dr. A. Sharma',
      description: 'Range, maximum height, trajectory equation and relative motion in projectiles.',
      sourceType: 'none',
      sourceUrl: '',
      thumbnail: '',
      notesUrl: '',
      durationMin: 38,
      free: false,
      published: true,
      order: 2,
    },
    {
      id: 'lec_chem_1',
      subjectId: 'sub_chemistry',
      chapterId: 'chap_chem_1',
      title: 'Mole Concept Made Simple',
      faculty: 'Ms. R. Iyer',
      description: 'Moles, molar mass, stoichiometry and limiting reagent with practice questions.',
      sourceType: 'none',
      sourceUrl: '',
      thumbnail: '',
      notesUrl: '',
      durationMin: 51,
      free: true,
      published: true,
      order: 1,
    },
    {
      id: 'lec_chem_2',
      subjectId: 'sub_chemistry',
      chapterId: 'chap_chem_2',
      title: 'Atomic Structure — Quantum Numbers',
      faculty: 'Ms. R. Iyer',
      description: 'Bohr model to quantum mechanical model, orbital shapes and electronic configuration.',
      sourceType: 'none',
      sourceUrl: '',
      thumbnail: '',
      notesUrl: '',
      durationMin: 46,
      free: false,
      published: true,
      order: 2,
    },
    {
      id: 'lec_math_1',
      subjectId: 'sub_maths',
      chapterId: 'chap_math_2',
      title: 'Trigonometric Ratios & Identities',
      faculty: 'Mr. K. Verma',
      description: 'From the unit circle to compound angles — every identity you need, derived.',
      sourceType: 'none',
      sourceUrl: '',
      thumbnail: '',
      notesUrl: '',
      durationMin: 44,
      free: true,
      published: true,
      order: 1,
    },
    {
      id: 'lec_math_2',
      subjectId: 'sub_maths',
      chapterId: 'chap_math_3',
      title: 'Differentiation — First Principles to Chain Rule',
      faculty: 'Mr. K. Verma',
      description: 'Limits refresher, derivative rules, implicit differentiation and applications.',
      sourceType: 'none',
      sourceUrl: '',
      thumbnail: '',
      notesUrl: '',
      durationMin: 55,
      free: false,
      published: true,
      order: 2,
    },
    {
      id: 'lec_bio_1',
      subjectId: 'sub_biology',
      chapterId: 'chap_bio_1',
      title: 'Cell Organelles — Structure & Function',
      faculty: 'Dr. S. Nair',
      description: 'Prokaryotic vs eukaryotic cells, every organelle and its role, with diagrams.',
      sourceType: 'none',
      sourceUrl: '',
      thumbnail: '',
      notesUrl: '',
      durationMin: 40,
      free: true,
      published: true,
      order: 1,
    },
    {
      id: 'lec_bio_2',
      subjectId: 'sub_biology',
      chapterId: 'chap_bio_3',
      title: 'Human Heart & Circulation',
      faculty: 'Dr. S. Nair',
      description: 'Cardiac cycle, ECG basics and blood flow through the heart.',
      sourceType: 'none',
      sourceUrl: '',
      thumbnail: '',
      notesUrl: '',
      durationMin: 47,
      free: false,
      published: false,
      order: 2,
    },
  ];

  // Generate local calendar times only when a new database is first seeded.
  // Existing databases are never reset, or shifted to today's date on reload.
  function onDay(days, time) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    const pad = n => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${time}:00`;
  }
  LECTURES[1].scheduledAt = onDay(1, '10:00');
  LECTURES[4].scheduledAt = onDay(1, '11:30');
  LECTURES.push(
    { id: 'lec_maths', subjectId: 'sub_maths', title: 'OFFLINE MATH CLASS',
      faculty: 'Amit Sharma', durationMin: 100, scheduledAt: onDay(0, '09:40'),
      thumbnail: '/assets/img/polynomial.svg', classType: 'live', order: 1 },
    { id: 'lec_physics', subjectId: 'sub_physics', title: 'OFFLINE PHYSICS CLASS',
      faculty: 'Neeraj Kumar', durationMin: 90, scheduledAt: onDay(0, '11:30'),
      thumbnail: '/assets/img/motion.svg', classType: 'offline', order: 2 },
    { id: 'lec_chemistry', subjectId: 'sub_chemistry', title: 'OFFLINE CHEMISTRY CLASS',
      faculty: 'Sanjeev Kumar', durationMin: 90, scheduledAt: onDay(0, '08:00'),
      classType: 'recorded', order: 3 }
  );
  return {
    settings: {
      appName: 'ALLEN',
      tagline: 'Learn. Practice. Succeed.',
      requireCode: true,
      accessCode: 'ALNC-2026',
      support: 'Reach out to your mentor for access or content requests.',
    },
    subjects: SUBJECTS,
    chapters: CHAPTERS,
    lectures: LECTURES.map(item => ({
      chapterId: '', sourceType: 'none', sourceUrl: '', notesUrl: '', free: false, published: true,
      description: '', classType: item.sourceType === 'mp4' ? 'recorded' : 'offline', thumbnail: '', ...item,
    })),
    announcements: [
      {
        id: 'ann_welcome',
        title: 'Welcome to your study app',
        body: 'Open the calendar next to Schedule to see your week. Revision Notes and Topic Booster are now in Quick Actions.',
        active: true,
      },
    ],
  };
});
