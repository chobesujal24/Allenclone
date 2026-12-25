/* One editable settings document on both backends. The keys also identify the
   illustrations and destinations; a label change never changes the tool. */
(function (global) {
  'use strict';
  const tools = [
    ['notes', 'Revision Notes'], ['practice', 'Custom Practice'],
    ['improvement', 'Improvement Book'], ['flashcards', 'Flashcards'],
    ['downloads', 'Downloads'], ['booster', 'Topic Booster'], ['pyq', 'PYQ zone'],
  ];
  const questions = [
    ['sub_physics', 'The slope of a velocity–time graph gives which quantity?', 'Acceleration', 'Distance', 'Momentum', 'Speed', 'Acceleration is the change in velocity per unit time.'],
    ['sub_physics', 'At which angle is the range of a projectile greatest on level ground?', '45°', '30°', '60°', '90°', 'Range is proportional to sin(2θ). Its maximum is reached at 2θ = 90°.'],
    ['sub_chemistry', 'What is the maximum number of electrons in the n = 3 shell?', '18', '6', '8', '9', 'The maximum population of a shell is 2n².'],
    ['sub_maths', 'Which expression equals sin² θ + cos² θ?', '1', '0', 'tan θ', '2', 'This is the Pythagorean identity on the unit circle.'],
    ['sub_maths', 'What is the slope of y = x² at x = 3?', '6', '9', '2', '3', 'Differentiate y to get 2x, then substitute x = 3.'],
    ['sub_chemistry', 'Which element has the greatest electronegativity?', 'Fluorine', 'Oxygen', 'Chlorine', 'Nitrogen', 'Fluorine has a Pauling electronegativity of 3.98.'],
    ['sub_biology', 'Which organelle is responsible for most cellular ATP production?', 'Mitochondrion', 'Nucleus', 'Lysosome', 'Golgi apparatus', 'The inner mitochondrial membrane hosts the electron transport chain.'],
  ].map(([subjectId, prompt, answer, b, c, d, reason], i) => ({ id: `q${i + 1}`, subjectId, prompt, options: [answer,b,c,d], reason, exam: '' }));
  const defaults = {
    name: 'Sujal Chobe', phone: '••••••3224', email: 'student.11@example.com',
    order: '', supportEmail: '', focusUrl: '', goal: 50,
    slogan: 'Stay at your peak', cta: 'Hit your target',
    courses: [
      { grade: '11th', exam: 'JEE Main', mode: 'Classroom', subjects: [] },
      { grade: '11th', exam: 'NEET', mode: 'Classroom', subjects: ['sub_physics','sub_chemistry','sub_biology'] },
    ],
    tools: tools.map(([id, title], i) => ({ id, title, badge: i === 0 || i === 5, visible: true })),
    questions,
  };
  const clean = (text, n = 100) => typeof text === 'string' ? text.trim().slice(0, n) : '';
  function read(input) {
    if (typeof input === 'string') {
      try { input = JSON.parse(input); } catch { input = {}; }
    }
    const x = { ...defaults, ...input };
    const courses = (Array.isArray(x.courses) ? x.courses : []).slice(0,30).map(c => ({
      grade: clean(c?.grade, 16), exam: clean(c?.exam, 32), mode: clean(c?.mode, 28),
      subjects: Array.isArray(c?.subjects) ? c.subjects.map(id => clean(id,60)).filter(Boolean) : [],
    })).filter(c => c.grade && c.exam);
    return {
      name: clean(x.name,60), phone: clean(x.phone,30), email: clean(x.email,120), order: clean(x.order,500),
      supportEmail: clean(x.supportEmail,120), focusUrl: /^https:\/\/[^\s]+$/i.test(x.focusUrl) ? clean(x.focusUrl,600) : '',
      goal: Math.max(1, Math.min(999, parseInt(x.goal,10) || 50)),
      slogan: clean(x.slogan,32) || defaults.slogan, cta: clean(x.cta,22) || defaults.cta,
      courses: courses.length ? courses : defaults.courses,
      tools: defaults.tools.map(t => {
        const item = Array.isArray(x.tools) && x.tools.find(v => v?.id === t.id);
        return item ? { id:t.id, title:clean(item.title,32)||t.title, visible:item.visible !== false, badge:!!item.badge } : t;
      }),
      questions: (Array.isArray(x.questions) ? x.questions : []).slice(0,500).map(q => ({
        id: clean(q?.id,64), subjectId: clean(q?.subjectId,60), prompt: clean(q?.prompt,600),
        reason: clean(q?.reason,600), exam: clean(q?.exam,64),
        options: Array.isArray(q?.options) ? q.options.slice(0,4).map(v => clean(v,240)).filter(Boolean) : [],
      })).filter(q => q.id && q.subjectId && q.prompt && q.options.length >= 2),
    };
  }
  const catalog = { read, defaults };
  if (typeof module !== 'undefined' && module.exports) module.exports = catalog;
  else global.AllenCatalog = catalog;
})(globalThis);
