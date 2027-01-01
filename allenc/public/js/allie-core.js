/* Allie AI doubt solving: logic shared by server.js (Node) and native.js
 * (Android WebView). Storage stays with each host; this file only builds
 * prompts, talks to the configured provider and shapes doubt records.
 * Status copy matches the in-class Allie strings of ALLEN 6.27.2. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AllieCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PROVIDERS = {
    free: { label: 'Free AI wrapper (Pollinations, no key)', baseUrl: 'https://text.pollinations.ai/openai', model: 'openai', needsKey: false },
    custom: { label: 'OpenAI-compatible API (OpenAI, Groq, OpenRouter, Gemini, Ollama…)', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true },
    library: { label: 'Offline: answer from my library only', baseUrl: '', model: '', needsKey: false },
  };
  var LANGUAGES = ['English', 'Hinglish', 'Hindi'];
  var STATUS = {
    thinking: 'Doubt submitted',
    answered: 'Answered',
    sent: 'Sent to teacher',
    replied: 'Teacher replied',
    resolved: 'Resolved',
    closed: 'Closed',
  };
  var COPY = {
    thinking: 'Allie is looking at your doubt…',
    checkFailed: 'Couldn\u2019t check for an answer.',
    sentToTeacher: 'Sent to your teacher',
    teacherWillReply: 'Teacher will reply in a few minutes. Stay tuned and keep learning!',
    followUpLimit: 'You\u2019ve reached the follow-up limit for this doubt.',
    followUpClosed: 'Your teacher has answered this doubt. Start a new doubt to ask more.',
    replyNotAllowed: 'You can\u2019t reply to this doubt right now.',
    profanity: 'Please rephrase your message without banned words.',
    resolved: 'Doubt Resolved',
    closed: 'This doubt is closed',
    disabled: 'Doubts are disabled',
  };
  var DEFAULT_QUICK = ['Explain in simpler words', 'Give me an example', 'Show the formula used', 'Explain step by step'];
  var DEFAULT_RULES = ['Only academic doubts are allowed', 'Misuse of this feature will lead to strict action', 'Chat is private between you & your teacher', 'Ask one doubt at once'];
  var DEFAULTS = {
    enabled: true, provider: 'free', baseUrl: '', model: '', apiKey: '', prompt: '',
    followUps: 5, teacher: 'Teacher', temperature: 0.4,
    heroTitle: 'Ask your doubt',
    heroSubtitle: 'Explain your question clearly so we can give a better answer',
    allowAnonymous: true, allowImages: true, defaultLanguage: 'English',
    quickReplies: DEFAULT_QUICK, rules: DEFAULT_RULES,
    maxTokens: 900, timeout: 45, libraryFallback: true, basePrompt: '',
    title: 'Allie', placeholder: 'Type, scan or speak your doubt', footnote: 'Allie is AI and can make mistakes',
    moduleTip: true, moduleTipTitle: 'Module solutions are back!', moduleTipText: 'Type your code and get instant solutions.', moduleSearch: true, morph: true,
    enableTools: true, reasoningEffort: 'auto', vision: 'auto', fallbacks: [],
  };
  var TEXTS = { title: 24, placeholder: 60, footnote: 80, moduleTipTitle: 60, moduleTipText: 120 };
  var FLAGS = ['libraryFallback', 'moduleTip', 'moduleSearch', 'morph', 'enableTools'];
  // Fields added after 1.4, cleaned the same way whether they come from storage or from the form.
  function extras(cfg, from) {
    if (from.maxTokens !== undefined) cfg.maxTokens = Math.round(num(from.maxTokens, 900, 100, 8000));
    if (from.timeout !== undefined) cfg.timeout = Math.round(num(from.timeout, 45, 5, 120));
    if (from.basePrompt !== undefined) cfg.basePrompt = str(from.basePrompt, 4000);
    if (from.reasoningEffort !== undefined) cfg.reasoningEffort = REASONING_LEVELS.indexOf(from.reasoningEffort) !== -1 ? from.reasoningEffort : 'auto';
    for (var k in TEXTS) if (from[k] !== undefined) cfg[k] = str(from[k], TEXTS[k]) || DEFAULTS[k];
    FLAGS.forEach(function (f) { if (from[f] !== undefined) cfg[f] = !(from[f] === false || from[f] === 'false' || from[f] === '0' || from[f] === 0); });
    return cfg;
  }
  var REASONING_LEVELS = ['auto', 'none', 'low', 'medium', 'high'];
  var MAX_TOOL_ROUNDS = 4;

  var CONSTANTS = {
    pi: Math.PI, e: Math.E,
    g: 9.8, G: 6.6743e-11, c: 299792458, h: 6.62607015e-34, hbar: 1.054571817e-34,
    kB: 1.380649e-23, NA: 6.02214076e23, R: 8.314462618, qe: 1.602176634e-19,
    eps0: 8.8541878128e-12, mu0: 1.25663706212e-6, me: 9.1093837015e-31, mp: 1.67262192369e-27,
    ke: 8.9875517923e9,
  };
  function factorial(n) {
    if (!isFinite(n) || n < 0 || Math.floor(n) !== n || n > 170) throw new Error('Factorial requires an integer between 0 and 170.');
    var r = 1;
    for (var i = 2; i <= n; i++) r *= i;
    return r;
  }
  function nPr(n, r) {
    if (!isFinite(n) || !isFinite(r) || n < 0 || r < 0 || r > n || Math.floor(n) !== n || Math.floor(r) !== r || n > 170) throw new Error('Invalid nPr arguments.');
    var res = 1;
    for (var i = 0; i < r; i++) res *= (n - i);
    return res;
  }
  function nCr(n, r) {
    if (!isFinite(n) || !isFinite(r) || n < 0 || r < 0 || r > n || Math.floor(n) !== n || Math.floor(r) !== r || n > 170) throw new Error('Invalid nCr arguments.');
    r = Math.min(r, n - r);
    var res = 1;
    for (var i = 1; i <= r; i++) res = (res * (n - r + i)) / i;
    return Math.round(res);
  }
  // Floating-point noise is judged against the size of the numbers involved, never against a fixed
  // limit: h, qe or a photon energy are far below 1e-13 and must survive.
  var EPS = 2.220446049250313e-16;
  function snapTrig(value, arg) { return Math.abs(value) <= EPS * 2 * Math.max(1, Math.abs(arg)) && Math.abs(arg) > 1e-6 ? 0 : value; }
  function sine(x) { return snapTrig(Math.sin(x), x); }
  function cosine(x) { return snapTrig(Math.cos(x), x); }
  function tangent(x) { if (cosine(x) === 0) throw new Error('tan is undefined at this angle.'); return sine(x) / cosine(x); }
  function toRadians(d) { return d * Math.PI / 180; }
  function toDegrees(r) { return r * 180 / Math.PI; }
  function addUp(a, b) { var r = a + b; return Math.abs(r) <= 4 * EPS * Math.max(Math.abs(a), Math.abs(b)) ? 0 : r; }
  // No `rad`: models use it for both directions, which gives a silent wrong answer.
  var MATH_FUNCS = {
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs,
    sin: sine, cos: cosine, tan: tangent,
    asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    deg: toRadians, radians: toRadians, degrees: toDegrees,
    sind: function (d) { return sine(toRadians(d)); },
    cosd: function (d) { return cosine(toRadians(d)); },
    tand: function (d) { return tangent(toRadians(d)); },
    asind: function (x) { return toDegrees(Math.asin(x)); },
    acosd: function (x) { return toDegrees(Math.acos(x)); },
    atand: function (x) { return toDegrees(Math.atan(x)); },
    ln: Math.log, log: function (x, b) { return b === undefined ? Math.log10(x) : Math.log(x) / Math.log(b); },
    log10: Math.log10, log2: Math.log2, exp: Math.exp, pow: Math.pow,
    floor: Math.floor, ceil: Math.ceil, round: Math.round,
    min: Math.min, max: Math.max, fact: factorial, ncr: nCr, npr: nPr,
  };
  function cleanNumber(v) {
    if (!isFinite(v)) return v;
    var rounded = Number(v.toPrecision(12));
    return rounded === 0 ? 0 : rounded;
  }
  /** Safe recursive-descent mathematical expression evaluator (no eval/Function). */
  function evaluateMath(expr, vars) {
    var src = String(expr || '').trim().replace(/\u00d7/g, '*').replace(/\u00f7/g, '/').replace(/\u2212/g, '-').replace(/\*\*/g, '^');
    if (!src || src.length > 400) throw new Error('Expression is empty or too long.');
    var tokens = [], i = 0, len = src.length;
    while (i < len) {
      var ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (/[0-9.]/.test(ch)) {
        var s0 = i;
        while (i < len && /[0-9.]/.test(src[i])) i++;
        if (i < len && (src[i] === 'e' || src[i] === 'E')) {
          var next = src[i + 1];
          if (/[0-9]/.test(next) || ((next === '+' || next === '-') && /[0-9]/.test(src[i + 2]))) {
            i++;
            if (src[i] === '+' || src[i] === '-') i++;
            while (i < len && /[0-9]/.test(src[i])) i++;
          }
        }
        var n = Number(src.slice(s0, i));
        if (!isFinite(n)) throw new Error('Invalid number: ' + src.slice(s0, i));
        tokens.push({ t: 'num', v: n });
        continue;
      }
      if (/[a-zA-Z_]/.test(ch)) {
        var id0 = i;
        while (i < len && /[a-zA-Z0-9_]/.test(src[i])) i++;
        tokens.push({ t: 'id', v: src.slice(id0, i) });
        continue;
      }
      if ('+-*/^%(),!'.indexOf(ch) !== -1) {
        tokens.push({ t: 'op', v: ch });
        i++;
        continue;
      }
      throw new Error('Unsupported symbol: ' + ch);
    }
    var pos = 0;
    function peek() { return tokens[pos]; }
    function take() { return tokens[pos++]; }
    function needsImplicitMul() {
      var nxt = peek();
      return Boolean(nxt && (nxt.t === 'id' || (nxt.t === 'op' && nxt.v === '(')));
    }
    function parseAdd() {
      var left = parseMul();
      while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        var op = take().v, right = parseMul();
        left = addUp(left, op === '+' ? right : -right);
      }
      return left;
    }
    function parseMul() {
      var left = parseUnary();
      while (peek()) {
        if (peek().t === 'op' && (peek().v === '*' || peek().v === '/' || peek().v === '%')) {
          var op = take().v, right = parseUnary();
          if (op === '*') left *= right;
          else if (op === '/') { if (right === 0) throw new Error('Division by zero.'); left /= right; }
          else left %= right;
        } else if (needsImplicitMul()) {
          left *= parseUnary();
        } else break;
      }
      return left;
    }
    function parseUnary() {
      if (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        var op = take().v, val = parseUnary();
        return op === '-' ? -val : val;
      }
      return parsePow();
    }
    function parsePow() {
      var base = parsePostfix();
      if (peek() && peek().t === 'op' && peek().v === '^') {
        take();
        return Math.pow(base, parseUnary());
      }
      return base;
    }
    function parsePostfix() {
      var val = parsePrimary();
      while (peek() && peek().t === 'op' && peek().v === '!') {
        take();
        val = factorial(val);
      }
      return val;
    }
    function parsePrimary() {
      var tok = peek();
      if (!tok) throw new Error('Unexpected end of expression.');
      if (tok.t === 'num') { take(); return tok.v; }
      if (tok.t === 'id') {
        take();
        if (peek() && peek().t === 'op' && peek().v === '(') {
          var fnKey = tok.v.toLowerCase();
          if (!Object.prototype.hasOwnProperty.call(MATH_FUNCS, fnKey)) throw new Error('Unknown function: ' + tok.v + (fnKey === 'rad' ? '. Use radians(x) or degrees(x).' : ''));
          var fn = MATH_FUNCS[fnKey];
          take(); // '('
          var args = [];
          if (!peek() || peek().t !== 'op' || peek().v !== ')') {
            while (true) {
              args.push(parseAdd());
              if (peek() && peek().t === 'op' && peek().v === ',') { take(); continue; }
              break;
            }
          }
          if (!peek() || peek().t !== 'op' || peek().v !== ')') throw new Error('Missing closing parenthesis.');
          take();
          var out = fn.apply(null, args);
          if (!isFinite(out)) throw new Error('Math domain error in ' + tok.v + '.');
          return out;
        }
        if (vars && Object.prototype.hasOwnProperty.call(vars, tok.v)) return Number(vars[tok.v]);
        if (Object.prototype.hasOwnProperty.call(CONSTANTS, tok.v)) return CONSTANTS[tok.v];
        if (tok.v.toLowerCase() === 'pi') return Math.PI; // the others are case-sensitive: C is not c, H is not h
        throw new Error('Unknown symbol: ' + tok.v);
      }
      if (tok.t === 'op' && tok.v === '(') {
        take();
        var inner = parseAdd();
        if (!peek() || peek().t !== 'op' || peek().v !== ')') throw new Error('Missing closing parenthesis.');
        take();
        return inner;
      }
      throw new Error('Unexpected token: ' + tok.v);
    }
    var val = parseAdd();
    if (pos !== tokens.length) throw new Error('Unexpected trailing input near ' + tokens[pos].v);
    if (!isFinite(val)) throw new Error('Result is not finite.');
    return cleanNumber(val);
  }
  function solveQuadratic(a, b, c) {
    a = Number(a); b = Number(b); c = Number(c);
    if (!isFinite(a) || !isFinite(b) || !isFinite(c)) throw new Error('Quadratic coefficients must be finite numbers.');
    if (a === 0) {
      if (b === 0) throw new Error('Not an equation (a = 0 and b = 0).');
      return { type: 'linear', root: cleanNumber(-c / b) };
    }
    var D = cleanNumber(addUp(b * b, -4 * a * c));
    if (D >= 0) {
      // c / q instead of -b + s: keeps the small root exact when b is much larger than a and c.
      var s = Math.sqrt(D), q = -(b + (b < 0 ? -s : s)) / 2;
      var far = q / a, near = q === 0 ? far : c / q;
      return { discriminant: D, nature: D === 0 ? 'real_equal' : 'real_distinct', roots: (b < 0 ? [far, near] : [near, far]).map(cleanNumber) };
    }
    var re = cleanNumber(-b / (2 * a)), im = cleanNumber(Math.sqrt(-D) / Math.abs(2 * a));
    return { discriminant: D, nature: 'complex_conjugate', roots: [re + ' + ' + im + 'i', re + ' - ' + im + 'i'] };
  }
  function integrateSimpson(fnExpr, a, b, steps) {
    a = Number(a); b = Number(b);
    var n = Math.min(400, Math.max(20, Math.round(Number(steps) || 200)));
    if (n % 2 !== 0) n += 1;
    if (!isFinite(a) || !isFinite(b)) throw new Error('Integration bounds must be finite numbers.');
    var h = (b - a) / n, sum = evaluateMath(fnExpr, { x: a }) + evaluateMath(fnExpr, { x: b });
    for (var k = 1; k < n; k++) {
      sum += (k % 2 === 0 ? 2 : 4) * evaluateMath(fnExpr, { x: a + k * h });
    }
    return cleanNumber((h / 3) * sum);
  }

  var TOOL_DEFS = [
    {
      type: 'function',
      function: {
        name: 'calculate_math',
        description: 'Verify exact arithmetic, algebra, trigonometry (sin/cos/tan take radians, use sind(30) or sin(radians(30)) for degrees; log is base 10, ln is natural), physics/chemistry numericals (SI constants, case-sensitive: pi, e = 2.718, g, G, c, h, hbar, kB, NA, R, qe = electron charge, eps0, mu0, me, mp, ke), quadratic roots, or definite integrals.',
        parameters: {
          type: 'object',
          properties: {
            expression: { type: 'string', description: 'Math expression to evaluate, e.g. "(9.8 * 5^2) / 2" or "nCr(10, 3) * sind(30)".' },
            solve_quadratic: { type: 'array', items: { type: 'number' }, description: 'Optional [a, b, c] for a*x^2 + b*x + c = 0.' },
            integrate: {
              type: 'object',
              description: 'Optional definite integral of f(x) from a to b using Simpson rule.',
              properties: { fn: { type: 'string' }, a: { type: 'number' }, b: { type: 'number' } },
              required: ['fn', 'a', 'b'],
            },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'search_library',
        description: 'Search the student study library for lectures, chapters, module solutions (by code or topic), and practice questions.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Topic, chapter name, or module code (e.g. "Rotational Motion", "PHY-11-01").' },
            subject: { type: 'string', description: 'Optional subject filter (Physics, Chemistry, Maths, Biology).' },
          },
          required: ['query'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'get_my_tests',
        description: 'Read the student test catalog: marks, max marks, ranks, percentiles, class average, accuracy, subject breakdown, weak chapters (lowTopics), syllabus, and mistakes count.',
        parameters: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['all', 'upcoming', 'attempted', 'missed'], description: 'Filter tests by status (default "all").' },
            query: { type: 'string', description: 'Optional test title, date (e.g. "30 Nov"), or subject keyword.' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'get_my_schedule',
        description: 'Read the student upcoming class schedule and timetable (dates, start times, subjects, durations, classroom/live mode).',
        parameters: {
          type: 'object',
          properties: {
            days_ahead: { type: 'number', description: 'Number of days ahead from today to include (default 7, max 14).' },
            subject: { type: 'string', description: 'Optional subject filter.' },
          },
        },
      },
    },
  ];

  function parseWorkspace(ctx) {
    if (!ctx) return {};
    if (ctx.workspace && typeof ctx.workspace === 'object') return ctx.workspace;
    var raw = ctx.content && ctx.content.settings && ctx.content.settings.workspace;
    if (raw && typeof raw === 'object') return raw;
    if (typeof raw === 'string' && raw) { try { return JSON.parse(raw) || {}; } catch (e) { return {}; } }
    return {};
  }
  function runLocalTool(name, args, ctx) {
    args = args && typeof args === 'object' ? args : {};
    ctx = ctx || {};
    if (name === 'calculate_math') {
      try {
        var out = {};
        if (args.expression) out.result = evaluateMath(args.expression);
        if (Array.isArray(args.solve_quadratic) && args.solve_quadratic.length === 3) {
          out.quadratic = solveQuadratic(args.solve_quadratic[0], args.solve_quadratic[1], args.solve_quadratic[2]);
        }
        if (args.integrate && args.integrate.fn) {
          var bound = function (v) { return typeof v === 'string' ? evaluateMath(v) : v; };
          var from = bound(args.integrate.a), to = bound(args.integrate.b);
          var fine = integrateSimpson(args.integrate.fn, from, to, 400), rough = integrateSimpson(args.integrate.fn, from, to, 200);
          out.integral = fine;
          if (Math.abs(fine - rough) > 1e-7 * Math.max(1e-300, Math.abs(fine))) out.integral_note = 'Numerical estimate only, about ' + Math.abs(fine - rough).toPrecision(2) + ' uncertain. Confirm analytically.';
        }
        if (!Object.keys(out).length) return { error: 'Provide expression, solve_quadratic, or integrate.' };
        return out;
      } catch (e) {
        return { error: e.message || 'Could not evaluate expression.' };
      }
    }
    var content = ctx.content || {};
    var ws = parseWorkspace(ctx);
    var subjById = {};
    (content.subjects || []).forEach(function (s) { subjById[s.id] = s.name; });
    var chapById = {};
    (content.chapters || []).forEach(function (c) { chapById[c.id] = c.title; });
    if (name === 'search_library') {
      var q = String(args.query || '').trim();
      var subjFilter = String(args.subject || '').trim().toLowerCase();
      var terms = words(q);
      var qLower = q.toLowerCase();
      var matchSubj = function (sName) { return !subjFilter || String(sName || '').toLowerCase().indexOf(subjFilter) !== -1; };
      var scoreText = function (hay) {
        var h = String(hay || '').toLowerCase();
        var sc = qLower && h.indexOf(qLower) !== -1 ? 3 : 0;
        terms.forEach(function (t) { if (h.indexOf(t) !== -1) sc += 1; });
        return sc;
      };
      var lectures = (content.lectures || []).filter(function (l) { return matchSubj(subjById[l.subjectId]); }).map(function (l) {
        return { title: l.title, subject: subjById[l.subjectId] || '', chapter: chapById[l.chapterId] || '', classType: l.classType || '', faculty: l.faculty || '', _s: scoreText([l.title, l.description, chapById[l.chapterId], subjById[l.subjectId]].join(' ')) };
      }).filter(function (x) { return x._s > 0; }).sort(function (a, b) { return b._s - a._s; }).slice(0, 5).map(function (x) { delete x._s; return x; });
      var chapters = (content.chapters || []).filter(function (c) { return matchSubj(subjById[c.subjectId]); }).map(function (c) {
        return { title: c.title, subject: subjById[c.subjectId] || '', description: String(c.description || '').slice(0, 120), _s: scoreText([c.title, c.description, subjById[c.subjectId]].join(' ')) };
      }).filter(function (x) { return x._s > 0; }).sort(function (a, b) { return b._s - a._s; }).slice(0, 5).map(function (x) { delete x._s; return x; });
      var modules = (Array.isArray(ws.modules) ? ws.modules : []).map(function (m) {
        return { code: m.code || '', title: m.title || '', answer: String(m.answer || '').slice(0, 400), _s: scoreText([m.code, m.title, m.answer].join(' ')) };
      }).filter(function (x) { return x._s > 0; }).sort(function (a, b) { return b._s - a._s; }).slice(0, 3).map(function (x) { delete x._s; return x; });
      var questions = (Array.isArray(ws.questions) ? ws.questions : []).filter(function (it) { return matchSubj(subjById[it.subjectId]); }).map(function (it) {
        return { prompt: String(it.prompt || '').slice(0, 220), subject: subjById[it.subjectId] || '', reason: String(it.reason || '').slice(0, 220), _s: scoreText([it.prompt, it.reason, subjById[it.subjectId]].join(' ')) };
      }).filter(function (x) { return x._s > 0; }).sort(function (a, b) { return b._s - a._s; }).slice(0, 3).map(function (x) { delete x._s; return x; });
      return { query: q, lectures: lectures, chapters: chapters, modules: modules, questions: questions };
    }
    if (name === 'get_my_tests') {
      var st = String(args.status || 'all').toLowerCase();
      var tq = String(args.query || '').trim().toLowerCase();
      var rows = (Array.isArray(ws.testsCatalog) ? ws.testsCatalog : []).filter(function (t) {
        if (t.visible === false) return false;
        if (st !== 'all' && t.status !== st) return false;
        if (!tq) return true;
        var hay = [t.title, t.date, t.dateLabel, t.fullDate, t.mode, t.syllabus, (t.subjects || []).map(function (s) { return s.name + ' ' + s.label; }).join(' ')].join(' ').toLowerCase();
        return hay.indexOf(tq) !== -1;
      }).sort(function (a, b) {
        // Newest first; a list of upcoming tests starts with the next one. Undated tests go last.
        var x = String(a.date || ''), y = String(b.date || '');
        if (!x || !y) return x ? -1 : y ? 1 : 0;
        return x === y ? 0 : (x < y ? -1 : 1) * (st === 'upcoming' ? 1 : -1);
      });
      var found = rows.length;
      rows = rows.slice(0, 10).map(function (t) {
        var row = { title: t.title, date: t.date || t.dateLabel || '', dateLabel: t.dateLabel || '', status: t.status, mode: t.mode || '', durationMin: t.durationMin || 180 };
        if (t.syllabus) row.syllabus = String(t.syllabus).slice(0, 320);
        if (t.status === 'attempted' && t.resultsOut === false) row.result = 'not published yet';
        if (t.status === 'attempted' && t.resultsOut !== false) {
          row.score = t.score; row.maxScore = t.maxScore; row.classAvg = t.classAvg; row.accuracy = t.accuracy;
          if (t.summary) row.summary = t.summary;
          // A rank of 0 only means it has not been published.
          var ranked = (Array.isArray(t.ranks) ? t.ranks : []).filter(function (r) { return Number(r.rank) > 0; });
          if (!ranked.length) row.rankStatus = 'not published yet';
          else row.ranks = ranked.slice(0, 4).map(function (r) { return { label: r.label, rank: r.rank, total: r.total, percentile: r.percentile }; });
          if (Array.isArray(t.subjects) && t.subjects.length) {
            row.subjects = t.subjects.map(function (s) {
              return {
                name: s.label || s.name, score: s.score, maxScore: s.maxScore, classAvg: s.classAvg,
                rank: s.rank, total: s.total, percentile: s.percentile, accuracy: s.accuracy,
                correct: s.correct, incorrect: s.incorrect, unattempted: s.unattempted,
                weakChapters: (s.lowTopics || []).slice(0, 5).map(function (tp) { return tp.name + ' (' + tp.scored + '/' + tp.max + ')'; }),
              };
            });
          }
        }
        return row;
      });
      var report = { count: found, tests: rows };
      // The web server does not hold the Improvement Book, so it says nothing instead of "0".
      if (Array.isArray(ctx.mistakes)) report.mistakesSaved = ctx.mistakes.length;
      return report;
    }
    if (name === 'get_my_schedule') {
      var daysAhead = Math.max(1, Math.min(14, Math.round(Number(args.days_ahead) || 7)));
      var sf = String(args.subject || '').trim().toLowerCase();
      // Days and times are the student's, not the server's: a host running in UTC must not
      // announce an 8:00 AM class as 2:30 AM. Without a zone the device's own one is used.
      var zone = ctx.timeZone || undefined;
      var show = function (d, style) { return d.toLocaleString(style.locale, Object.assign({ timeZone: zone }, style.parts)); };
      var dayOf = function (d) { return show(d, { locale: 'en-CA', parts: { year: 'numeric', month: '2-digit', day: '2-digit' } }); };
      var now = new Date(), firstDay = dayOf(now), last = new Date(firstDay + 'T12:00:00Z');
      last.setUTCDate(last.getUTCDate() + daysAhead);
      var lastDay = last.toISOString().slice(0, 10);
      var classes = (content.lectures || []).filter(function (l) {
        if (!l.scheduledAt) return false;
        var at = new Date(l.scheduledAt);
        if (!isFinite(at.getTime())) return false;
        var key = dayOf(at);
        if (key < firstDay || key > lastDay) return false;
        if (sf && String(subjById[l.subjectId] || '').toLowerCase().indexOf(sf) === -1 && String(l.title || '').toLowerCase().indexOf(sf) === -1) return false;
        return true;
      }).sort(function (a, b) { return Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt); });
      var planned = classes.length;
      classes = classes.slice(0, 20).map(function (l) {
        var d = new Date(l.scheduledAt);
        return {
          title: l.title, subject: subjById[l.subjectId] || '', classType: l.classType || 'offline',
          date: show(d, { locale: 'en-GB', parts: { weekday: 'short', day: 'numeric', month: 'short' } }),
          startTime: show(d, { locale: 'en-US', parts: { hour: 'numeric', minute: '2-digit' } }),
          durationMin: l.durationMin || 90, faculty: l.faculty || '',
        };
      });
      return { today: show(now, { locale: 'en-GB', parts: { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } }), daysAhead: daysAhead, count: planned, classes: classes };
    }
    return { error: 'Unknown tool: ' + name };
  }

  function isGroqUrl(url) { return /^https:\/\/api\.groq\.com\//i.test(String(url || '')); }
  function isReasoningModel(model) {
    return /(?:^|\/)(?:qwen3|qwen\/qwen3|gpt-oss|deepseek-r1|muse|o1|o3|o4)/i.test(String(model || ''));
  }
  function resolveEffort(cfg, options) {
    var pref = cfg.reasoningEffort || 'auto';
    if (pref !== 'auto') return pref;
    if (options && (options.concise || options.mode === 'short')) return 'low';
    return 'medium';
  }
  function attachImage(messages, imageData) {
    if (!imageData || !Array.isArray(messages) || !messages.length) return messages;
    var out = messages.slice();
    var idx = out.length - 1;
    while (idx >= 0 && out[idx].role !== 'user') idx--;
    if (idx < 0) {
      out.push({ role: 'user', content: [{ type: 'text', text: 'Please solve the question shown in this image.' }, { type: 'image_url', image_url: { url: imageData } }] });
      return out;
    }
    var target = out[idx];
    var text = typeof target.content === 'string' && target.content.trim() ? target.content : 'Please solve the question shown in this image.';
    out[idx] = { role: 'user', content: [{ type: 'text', text: text }, { type: 'image_url', image_url: { url: imageData } }] };
    return out;
  }
  /** Tool results as JSON that always parses: whole rows are dropped from the end, never half of one. */
  function toolText(out, max) {
    if (typeof out === 'string') return out.slice(0, max);
    var copy = Object.assign({}, out), text = JSON.stringify(copy);
    while (text.length > max) {
      var list = Object.keys(copy).filter(function (k) { return Array.isArray(copy[k]) && copy[k].length; }).sort(function (a, b) { return JSON.stringify(copy[b]).length - JSON.stringify(copy[a]).length; })[0];
      if (!list) return JSON.stringify({ error: 'The result was too long. Ask for something more specific.' });
      copy[list] = copy[list].slice(0, -1);
      copy.omitted = (copy.omitted || 0) + 1;
      text = JSON.stringify(copy);
    }
    return text;
  }
  /** Providers reject tool turns in a request that offers no tools, so what was found becomes plain text. */
  function flattenTools(messages) {
    if (!messages.some(function (m) { return m && m.role === 'tool'; })) return messages;
    var out = [], found = [];
    messages.forEach(function (m) {
      if (m.role === 'tool') found.push((m.name || 'tool') + ': ' + m.content);
      else if (m.tool_calls) { if (m.content) out.push({ role: 'assistant', content: m.content }); }
      else out.push(m);
    });
    return out.concat([{ role: 'user', content: '[Results already looked up for my question]\n' + found.join('\n') + '\n\nNow answer my question.' }]);
  }
  function stripImages(messages) {
    return (messages || []).map(function (m) {
      if (!m || !Array.isArray(m.content)) return m;
      var text = m.content.filter(function (p) { return p && p.type === 'text' && p.text; }).map(function (p) { return p.text; }).join('\n') || 'Please solve the question.';
      return { role: m.role, content: text + '\n[The photo could not be opened by this AI model. If the question is not typed above, ask the student to type it. Do not guess what the photo shows.]' };
    });
  }

  // Small, conservative list: the real app rejects banned words server side.
  var BANNED = ['fuck', 'shit', 'bitch', 'bastard', 'asshole', 'dick', 'chutiya', 'madarchod', 'behenchod', 'bhenchod', 'gandu', 'randi', 'bsdk', 'mc', 'bc'];

  function str(value, max) {
    return typeof value === 'string' ? value.replace(/\u0000/g, '').trim().slice(0, max || 400) : '';
  }
  function num(value, fallback, min, max) {
    var n = Number(value);
    if (!isFinite(n)) n = fallback;
    return Math.max(min, Math.min(max, n));
  }
  function read(raw) {
    var parsed = {};
    if (raw && typeof raw === 'object') parsed = raw;
    else if (typeof raw === 'string' && raw) {
      try { parsed = JSON.parse(raw) || {}; } catch (e) { parsed = {}; }
    }
    var cfg = {};
    for (var k in DEFAULTS) cfg[k] = parsed[k] === undefined ? DEFAULTS[k] : parsed[k];
    cfg.enabled = cfg.enabled !== false && cfg.enabled !== '0' && cfg.enabled !== 'false';
    cfg.provider = PROVIDERS[cfg.provider] ? cfg.provider : 'free';
    cfg.baseUrl = str(cfg.baseUrl, 300);
    cfg.model = str(cfg.model, 120);
    cfg.apiKey = splitKeys(cfg.apiKey).join('\n');
    cfg.vision = VISION.indexOf(cfg.vision) !== -1 ? cfg.vision : 'auto';
    cfg.fallbacks = readFallbacks(parsed.fallbacks);
    cfg.prompt = str(cfg.prompt, 2000);
    cfg.teacher = str(cfg.teacher, 40) || 'Teacher';
    cfg.followUps = Math.round(num(cfg.followUps, 5, 0, 50));
    cfg.temperature = num(cfg.temperature, 0.4, 0, 1.5);
    cfg.heroTitle = str(cfg.heroTitle, 60) || DEFAULTS.heroTitle;
    cfg.heroSubtitle = str(cfg.heroSubtitle, 160) || DEFAULTS.heroSubtitle;
    cfg.allowAnonymous = cfg.allowAnonymous !== false && cfg.allowAnonymous !== '0' && cfg.allowAnonymous !== 'false';
    cfg.allowImages = cfg.allowImages !== false && cfg.allowImages !== '0' && cfg.allowImages !== 'false';
    cfg.defaultLanguage = LANGUAGES.indexOf(cfg.defaultLanguage) !== -1 ? cfg.defaultLanguage : 'English';
    cfg.quickReplies = Array.isArray(parsed.quickReplies)
      ? parsed.quickReplies.map(function (q) { return str(q, 80); }).filter(Boolean).slice(0, 8)
      : DEFAULT_QUICK.slice();
    cfg.rules = Array.isArray(parsed.rules)
      ? parsed.rules.map(function (r) { return str(r, 140); }).filter(Boolean).slice(0, 8)
      : DEFAULT_RULES.slice();
    return extras(cfg, parsed);
  }
  /* ------------------------------------------------ routes and keys
   * The settings Allie always had (provider, baseUrl, model, apiKey…) are the Primary route, so a
   * config saved by any earlier version keeps working as it is. `fallbacks` adds more routes in
   * order. `apiKey` holds one key per line on every route; each (endpoint, model, key) is a slot. */
  var MAX_FALLBACKS = 5, MAX_KEYS = 10, VISION = ['auto', 'yes', 'no'], EFFORT = ['auto', 'none', 'low', 'medium', 'high'];
  function splitKeys(text) {
    var out = [];
    String(text || '').split(/[\s,;]+/).forEach(function (k) { k = k.slice(0, 400); if (k && out.indexOf(k) === -1) out.push(k); });
    return out.slice(0, MAX_KEYS);
  }
  function keyHint(key) { return key ? '\u2022\u2022\u2022\u2022' + String(key).slice(-4) : ''; }
  /** Providers sometimes quote the key, or part of it, in an error. */
  function hideKeys(text, key) {
    if (key && key.length >= 8) text = text.split(key).join(keyHint(key));
    return text.replace(/\b(?:sk-|gsk_|AIza|xai-)[\w*.-]{4,}/g, '[key]');
  }
  function isMask(key) { return /^\u2022/.test(key); }
  function cleanUrl(value) {
    var url = str(value, 300);
    if (url && !/^https?:\/\/[^\s<>"']+$/i.test(url)) throw Object.assign(new Error('The API base URL must start with https:// (or http:// for a local server).'), { status: 400 });
    return url.replace(/\/+$/, '');
  }
  function originOf(url) { var m = /^https?:\/\/[^/?#]+/i.exec(String(url || '')); return m ? m[0].toLowerCase() : ''; }
  /** `apiKey` replaces the saved keys, `addKeys` appends, `removeKeys` takes ["0:\u2022\u2022\u2022\u2022abcd"] (position and
   *  hint, so a stale form never removes another key), `clearKey` removes all. Blank keeps what is saved. */
  function editKeys(saved, body) {
    if (body.clearKey) return '';
    var keys = splitKeys(saved);
    if (Array.isArray(body.removeKeys)) keys = keys.filter(function (k, i) { return body.removeKeys.indexOf(i + ':' + keyHint(k)) === -1; });
    var real = function (text) { return splitKeys(typeof text === 'string' ? text : '').filter(function (k) { return !isMask(k); }); };
    var fresh = real(body.apiKey);
    if (fresh.length) keys = fresh;
    return splitKeys(keys.concat(real(body.addKeys)).join('\n')).join('\n');
  }
  function readFallbacks(list) {
    var ids = {};
    return (Array.isArray(list) ? list : []).filter(function (r) { return r && typeof r === 'object'; }).slice(0, MAX_FALLBACKS).map(function (r, i) {
      var id = str(r.id, 24).replace(/[^\w-]/g, '');
      if (!id || ids[id]) id = 'r' + (i + 1) + Math.random().toString(36).slice(2, 7);
      ids[id] = true;
      return {
        id: id, enabled: r.enabled !== false && r.enabled !== 'false' && r.enabled !== '0', provider: r.provider === 'free' ? 'free' : 'custom',
        baseUrl: str(r.baseUrl, 300).replace(/\/+$/, ''), model: str(r.model, 120),
        reasoningEffort: EFFORT.indexOf(r.reasoningEffort) !== -1 ? r.reasoningEffort : 'auto', vision: VISION.indexOf(r.vision) !== -1 ? r.vision : 'auto',
        apiKey: splitKeys(r.apiKey).join('\n'),
      };
    });
  }
  /** Saved keys follow a route by id, and only while it still points at the same provider. */
  function mergeFallbacks(saved, list) {
    return readFallbacks(list.slice(0, MAX_FALLBACKS).map(function (r) {
      r = r && typeof r === 'object' ? r : {};
      var url = r.provider === 'free' ? '' : cleanUrl(r.baseUrl);
      if (r.provider !== 'free' && (!url || !str(r.model, 120))) throw Object.assign(new Error('Every fallback route needs a base URL and a model.'), { status: 400 });
      var was = saved.filter(function (x) { return x.id === r.id; })[0];
      return Object.assign({}, r, { baseUrl: url, apiKey: editKeys(was && originOf(was.baseUrl) === originOf(url) ? was.apiKey : '', r) });
    }));
  }
  function isLocalUrl(url) { return /^https?:\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/i.test(String(url || '')); }
  /** Can this model read a photo? 'yes', 'no' or 'maybe' for a model this list does not know. */
  function visionOf(route) {
    if (route.provider === 'free') return 'no';
    if (route.vision === 'yes' || route.vision === 'no') return route.vision;
    var m = String(route.model || '').toLowerCase();
    if (/vision|(^|[^a-z])vl([^a-z]|$)|gemini|gemma-?[34]|gpt-4o|gpt-4\.1|gpt-5|claude|pixtral|llama-4|qwen3\.[5-9]/.test(m)) return 'yes';
    if (/gpt-oss|deepseek|llama-?3|mixtral|qwq|qwen-?2\.5|qwen3-|gpt-3\.5/.test(m)) return 'no';
    return 'maybe';
  }
  function routesOf(cfg) {
    if (cfg.provider === 'library') return [];
    var all = [{ id: 'primary', label: 'Primary', enabled: true, provider: cfg.provider, baseUrl: cfg.provider === 'custom' ? cfg.baseUrl || PROVIDERS.custom.baseUrl : '', model: cfg.model, reasoningEffort: cfg.reasoningEffort, vision: cfg.vision, apiKey: cfg.apiKey }]
      .concat((cfg.fallbacks || []).map(function (r, i) { return Object.assign({}, r, { label: 'Fallback ' + (i + 1) }); }));
    return all.map(function (r) { r.model = modelOf(r); r.sees = visionOf(r); r.keys = r.provider === 'custom' ? splitKeys(r.apiKey) : []; return r; });
  }

  /* Slot health: which slots are resting and why. Ids carry a one-way fingerprint, never the key.
   * A browser keeps it for the tab, so moving between the app and Admin does not forget it. */
  var health = {}, turn = {}, HEALTH_KEY = 'allie.health';
  function tabStore() { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch (e) { return null; } }
  (function () { var box = tabStore(); if (!box) return; try { health = JSON.parse(box.getItem(HEALTH_KEY)) || {}; } catch (e) { health = {}; } })();
  function saveHealth() { var box = tabStore(); if (box) { try { box.setItem(HEALTH_KEY, JSON.stringify(health)); } catch (e) { /* full or blocked */ } } }
  function fingerprint(text) {
    var a = 0x811c9dc5, b = 0x1b873593;
    for (var i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0; b = Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) >>> 0; }
    return (a ^ (b >>> 13)).toString(16);
  }
  function restUntil(id) { var h = health[id]; return h && h.until > Date.now() ? h.until : 0; }
  function rest(id, ms, why) {
    Object.keys(health).forEach(function (k) { if (health[k].until <= Date.now()) delete health[k]; });
    if (ms > 0) health[id] = { until: Date.now() + ms, why: why }; else delete health[id];
    saveHealth();
  }
  function resetRouter() { health = {}; turn = {}; saveHealth(); }
  function slotsOf(cfg, rotate) {
    var out = [];
    routesOf(cfg).forEach(function (r) {
      if (!r.enabled) return;
      if (r.provider === 'custom' && !r.keys.length && !isLocalUrl(r.baseUrl)) return;
      var keys = r.keys.length ? r.keys : [''], from = 0, home = (r.baseUrl || r.provider) + '|' + r.model;
      if (rotate && keys.length > 1) { from = (turn[home] || 0) % keys.length; turn[home] = from + 1; }
      keys.slice(from).concat(keys.slice(0, from)).forEach(function (key) {
        out.push({ id: home + '|' + fingerprint(key), route: r.id, label: r.label, model: r.model, sees: r.sees, hint: keyHint(key),
          cfg: Object.assign({}, cfg, { provider: r.provider, baseUrl: r.baseUrl, model: r.model, reasoningEffort: r.reasoningEffort, apiKey: key }) });
      });
    });
    return out;
  }
  /** Owner-facing health of every route and key. Hints only. */
  function routerStatus(cfg) {
    var slots = slotsOf(cfg, false);
    return routesOf(cfg).map(function (r) {
      return { id: r.id, label: r.label, model: r.model, enabled: r.enabled, vision: r.sees,
        keys: slots.filter(function (s) { return s.route === r.id; }).map(function (s) { var until = restUntil(s.id); return { hint: s.hint, state: until ? 'resting' : 'ready', retryInSec: until ? Math.ceil((until - Date.now()) / 1000) : 0, why: until ? health[s.id].why : '' }; }) };
    });
  }
  var SECOND = 1000, MINUTE = 60000, HOUR = 3600000;
  /** "7.66s", "2m59.56s", "120ms", "30" (seconds) or an epoch time -> milliseconds from now. */
  function waitOf(value) {
    var s = String(value === undefined || value === null ? '' : value).trim(), m, total = 0, hit = false, re = /(\d+(?:\.\d+)?)\s*(ms|h|m|s)/g;
    if (!s) return null;
    if (/^\d+(\.\d+)?$/.test(s)) { var n = Number(s); return Math.max(0, n > 1e12 ? n - Date.now() : n > 1e9 ? n * SECOND - Date.now() : n * SECOND); }
    if (/^(\s*\d+(?:\.\d+)?\s*(ms|h|m|s))+$/.test(s)) { while ((m = re.exec(s))) { hit = true; total += Number(m[1]) * { ms: 1, s: SECOND, m: MINUTE, h: HOUR }[m[2]]; } return hit ? total : null; }
    var at = Date.parse(s);
    return isFinite(at) ? Math.max(0, at - Date.now()) : null;
  }
  function hintedWait(headers, raw) {
    var read = function (name) { try { return headers && headers.get ? headers.get(name) : null; } catch (e) { return null; } };
    var direct = waitOf(read('retry-after'));
    if (direct !== null) return direct;
    // Only a limit that is used up matters: the other counter is often minutes away.
    var resets = ['-requests', '-tokens', ''].map(function (k) { return { left: read('x-ratelimit-remaining' + k), wait: waitOf(read('x-ratelimit-reset' + k)) }; }).filter(function (r) { return r.wait !== null; });
    var spent = resets.filter(function (r) { return r.left !== null && Number(r.left) <= 0; });
    if (spent.length || resets.length) return Math.max.apply(null, (spent.length ? spent : resets).map(function (r) { return r.wait; }));
    // Browsers hide headers a provider does not expose, so the message itself is the last source.
    var said = /(?:try again in|retryDelay"?\s*:\s*"?)\s*((?:\d+(?:\.\d+)?\s*(?:ms|h|m|s)\s*)+)/i.exec(String(raw || ''));
    return said ? waitOf(said[1].trim()) : null;
  }
  /** How long a failed slot rests. 0: try another slot now, but this one is not at fault. */
  function restFor(err) {
    var code = err.providerStatus || 0, hint = typeof err.wait === 'number' ? err.wait : null;
    var ms = code === 429 ? (hint === null ? MINUTE : hint) : code === 401 || code === 402 || code === 403 ? 30 * MINUTE : code === 404 ? 5 * MINUTE
      : code >= 498 ? (hint === null ? 30 * SECOND : hint) : code === 408 || err.timedOut ? 20 * SECOND : err.offline ? 10 * SECOND : 0;
    return ms ? Math.min(6 * HOUR, Math.max(SECOND, ms)) : 0;
  }
  function whyOf(err) {
    var code = err.providerStatus || 0;
    return err.imageRejected ? 'No photo support' : code === 429 ? 'Rate limited' : code === 401 || code === 403 ? 'Key rejected' : code === 402 ? 'Out of credit' : code === 404 ? 'Model not found'
      : code >= 498 ? 'Provider error ' + code : err.timedOut || code === 408 ? 'Timed out' : err.offline ? 'Could not connect' : code ? 'Error ' + code : 'No usable answer';
  }
  /** Owner-facing view: the keys themselves never leave the host. */
  function masked(cfg) {
    var out = {};
    for (var k in cfg) out[k] = Array.isArray(cfg[k]) ? cfg[k].slice() : cfg[k];
    out.apiKey = '';
    var keys = splitKeys(cfg.apiKey);
    out.hasKey = keys.length > 0;
    out.keyHint = keyHint(keys[0]);
    out.keyHints = keys.map(keyHint);
    out.fallbacks = (cfg.fallbacks || []).map(function (r) {
      var own = splitKeys(r.apiKey);
      return Object.assign({}, r, { apiKey: '', hasKey: own.length > 0, keyHints: own.map(keyHint) });
    });
    return out;
  }
  /** Student-facing view. */
  function publicView(cfg) {
    return {
      enabled: cfg.enabled, followUps: cfg.followUps, teacher: cfg.teacher, languages: LANGUAGES,
      provider: cfg.provider, offline: cfg.provider === 'library',
      heroTitle: cfg.heroTitle, heroSubtitle: cfg.heroSubtitle,
      allowAnonymous: cfg.allowAnonymous, allowImages: cfg.allowImages, defaultLanguage: cfg.defaultLanguage,
      quickReplies: cfg.quickReplies, rules: cfg.rules, title: cfg.title, placeholder: cfg.placeholder, footnote: cfg.footnote,
      moduleTip: cfg.moduleTip, moduleTipTitle: cfg.moduleTipTitle, moduleTipText: cfg.moduleTipText, moduleSearch: cfg.moduleSearch, morph: cfg.morph,
    };
  }
  function merge(existing, body) {
    var cfg = read(existing);
    body = body || {};
    var isOn = function (v) { return v === true || v === 'true' || v === 1 || v === '1'; };
    if (body.enabled !== undefined) cfg.enabled = isOn(body.enabled);
    if (body.provider !== undefined) {
      if (!PROVIDERS[body.provider]) throw Object.assign(new Error('Choose a supported AI provider.'), { status: 400 });
      cfg.provider = body.provider;
    }
    if (body.baseUrl !== undefined) {
      var url = str(body.baseUrl, 300);
      if (url && !/^https?:\/\/[^\s<>"']+$/i.test(url)) throw Object.assign(new Error('The API base URL must start with https:// (or http:// for a local server).'), { status: 400 });
      cfg.baseUrl = url.replace(/\/+$/, '');
    }
    if (body.model !== undefined) cfg.model = str(body.model, 120);
    if (body.prompt !== undefined) cfg.prompt = str(body.prompt, 2000);
    if (body.teacher !== undefined) cfg.teacher = str(body.teacher, 40) || 'Teacher';
    if (body.followUps !== undefined) cfg.followUps = Math.round(num(body.followUps, 5, 0, 50));
    if (body.temperature !== undefined) cfg.temperature = num(body.temperature, 0.4, 0, 1.5);
    if (body.heroTitle !== undefined) cfg.heroTitle = str(body.heroTitle, 60) || DEFAULTS.heroTitle;
    if (body.heroSubtitle !== undefined) cfg.heroSubtitle = str(body.heroSubtitle, 160) || DEFAULTS.heroSubtitle;
    if (body.allowAnonymous !== undefined) cfg.allowAnonymous = isOn(body.allowAnonymous);
    if (body.allowImages !== undefined) cfg.allowImages = isOn(body.allowImages);
    if (body.defaultLanguage !== undefined && LANGUAGES.indexOf(body.defaultLanguage) !== -1) cfg.defaultLanguage = body.defaultLanguage;
    if (Array.isArray(body.quickReplies)) cfg.quickReplies = body.quickReplies.map(function (q) { return str(q, 80); }).filter(Boolean).slice(0, 8);
    if (Array.isArray(body.rules)) cfg.rules = body.rules.map(function (r) { return str(r, 140); }).filter(Boolean).slice(0, 8);
    extras(cfg, body);
    cfg.apiKey = editKeys(cfg.apiKey, body);
    if (VISION.indexOf(body.vision) !== -1) cfg.vision = body.vision;
    if (Array.isArray(body.fallbacks)) cfg.fallbacks = mergeFallbacks(cfg.fallbacks, body.fallbacks);
    if (cfg.provider === 'custom' && !cfg.baseUrl) cfg.baseUrl = PROVIDERS.custom.baseUrl;
    return cfg;
  }
  /** Allie settings from a backup file. Saved keys stay, but never follow an imported address to another host. */
  function importSettings(existing, incoming) {
    if (typeof incoming === 'string') { try { incoming = JSON.parse(incoming); } catch (e) { incoming = null; } }
    if (!incoming || typeof incoming !== 'object') return null;
    var safe = Object.assign({}, incoming), now = read(existing);
    ['clearKey', 'addKeys', 'removeKeys'].forEach(function (k) { delete safe[k]; });
    if (!splitKeys(safe.apiKey).filter(function (k) { return !isMask(k); }).length) {
      delete safe.apiKey;
      if (safe.baseUrl && originOf(now.baseUrl) !== originOf(safe.baseUrl)) safe.clearKey = true;
    }
    if (Array.isArray(safe.fallbacks)) safe.fallbacks = safe.fallbacks.filter(function (r) { return r && typeof r === 'object' && (r.provider === 'free' || (/^https?:\/\//i.test(r.baseUrl) && r.model)); });
    return merge(existing, safe);
  }
  function profane(text) {
    var words = String(text || '').toLowerCase().split(/[^a-z\u0900-\u097f]+/);
    return words.some(function (w) { return BANNED.indexOf(w) !== -1; });
  }
  function endpoint(cfg) {
    if (cfg.provider === 'free') return PROVIDERS.free.baseUrl;
    var base = (cfg.baseUrl || PROVIDERS.custom.baseUrl).replace(/\/+$/, '');
    return /\/chat\/completions$/.test(base) ? base : base + '/chat/completions';
  }
  function modelOf(cfg) {
    return cfg.model || (PROVIDERS[cfg.provider] || PROVIDERS.free).model;
  }
  function systemPrompt(cfg, ctx) {
    ctx = ctx || {};
    var language = LANGUAGES.indexOf(ctx.language) !== -1 ? ctx.language : 'English';
    var lines = [
      cfg.basePrompt || 'You are Allie, the friendly AI doubt-solving tutor inside the ' + (ctx.appName || 'ALLEN') + ' study app.',
      ctx.course ? 'The student is enrolled in: ' + ctx.course + '.' : '',
      ctx.subject ? 'This doubt is about ' + ctx.subject + '.' : '',
      'Only answer academic questions (school, JEE, NEET, olympiad level). Politely refuse anything else in one sentence.',
      ctx.concise ? 'Answer briefly: the key idea and the result in at most five short lines.'
        : ctx.guided ? 'Guide the student: give one numbered hint or step at a time, ask them to try the next step, and do not reveal the final answer until they have tried.'
          : 'Explain the full reasoning step by step.',
      'Explain like a great teacher. Use short paragraphs, numbered steps and **bold** for key results.',
      'Write maths in plain text (e.g. v = u + a*t, x^2, sqrt(2)); do not use LaTeX.',
      'If an image is attached, read it carefully before solving; if an image is mentioned but you cannot see it, ask the student to type the question.',
      ctx.toolsEnabled ? 'You have local tools (calculate_math, search_library, get_my_tests, get_my_schedule). Use calculate_math to verify non-trivial calculations, and call the study tools when asked about syllabus, modules, tests, marks, weak chapters, or schedule.' : '',
      'Finish with one short line that checks understanding.',
      language === 'Hinglish' ? 'Reply in Hinglish (Hindi written in Roman script mixed with English).'
        : language === 'Hindi' ? 'Reply in Hindi (Devanagari script); keep formulas and units in English.' : 'Reply in English.',
      cfg.prompt || '',
    ];
    if (ctx.library) lines.push('Relevant lectures in the student\u2019s library (mention them when useful):\n' + ctx.library);
    return lines.filter(Boolean).join('\n');
  }
  function history(doubt) {
    return (doubt.messages || []).filter(function (m) { return m.role !== 'system' && (m.text || m.image); }).slice(-12).map(function (m) {
      if (m.role === 'student') {
        var txt = m.text || (m.image ? 'Please solve the question shown in this image.' : '');
        return { role: 'user', content: txt + (m.image && m.text ? '\n[The student attached an image of the question.]' : '') };
      }
      return { role: 'assistant', content: (m.role === 'teacher' ? 'Teacher: ' : '') + m.text };
    });
  }
  var STOP = ['the','and','for','with','why','what','how','does','did','this','that','from','are','was','were','explain','please','into','about','when','which','who','will','can','you','your','its','has','have','had','give','tell','show','use','using','get','not','but','all','any','one','two','come','comes'];
  function words(text) {
    return String(text || '').toLowerCase().split(/[^a-z0-9\u0900-\u097f]+/).filter(function (w) { return w.length > 2 && STOP.indexOf(w) === -1; });
  }
  /** Lectures and chapters from the visible library that match the doubt. */
  function libraryMatches(question, content, limit, subjectId) {
    var terms = words(question);
    if (!terms.length || !content) return [];
    var subjects = {};
    (content.subjects || []).forEach(function (s) { subjects[s.id] = s.name; });
    var chapters = {};
    (content.chapters || []).forEach(function (c) { chapters[c.id] = c.title; });
    var hits = (content.lectures || []).map(function (l) {
      var hay = [l.title, l.description, chapters[l.chapterId], subjects[l.subjectId], l.faculty].join(' ').toLowerCase();
      var score = terms.reduce(function (n, t) { return n + (hay.indexOf(t) !== -1 ? 1 : 0); }, 0);
      return { id: l.id, subjectId: l.subjectId, title: l.title, subject: subjects[l.subjectId] || '', chapter: chapters[l.chapterId] || '', score: score };
    }).filter(function (m) { return m.score > 0; }).sort(function (a, b) { return b.score - a.score; });
    var same = subjectId ? hits.filter(function (h) { return h.subjectId === subjectId; }) : [];
    return (same.length ? same : hits).slice(0, limit || 3);
  }
  function libraryAnswer(question, content, subjectId) {
    var hits = libraryMatches(question, content, 3, subjectId);
    if (!hits.length) {
      return 'I couldn\u2019t find this topic in your library yet. Tap **No, ask teacher** and your teacher will reply here.';
    }
    return 'Here is where your library covers this:\n' + hits.map(function (h, i) {
      return (i + 1) + '. **' + h.title + '**' + (h.subject ? ' \u2014 ' + h.subject : '') + (h.chapter ? ' \u00b7 ' + h.chapter : '');
    }).join('\n') + '\n\nOpen the lecture from Search, or ask your teacher if it is still unclear.';
  }
  function contentText(choice) {
    var c = choice && (choice.message ? choice.message.content : choice.text);
    if (Array.isArray(c)) c = c.map(function (p) { return p && (p.text || ''); }).join('');
    // Also an opening tag that was cut off by the token limit, and a closing tag without its start.
    return typeof c === 'string' ? c.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*<\/think>/, '').replace(/<think>[\s\S]*$/, '').trim() : '';
  }
  /** Calls the configured provider with optional Groq reasoning controls, Vision fallback & local tool loop. */
  /** One slot: one endpoint, model and key. Throws with providerStatus/wait/progress for the router. */
  function askSlot(cfg, messages, options) {
    options = options || {};
    var fetchImpl = options.fetch || (typeof fetch !== 'undefined' ? fetch : null);
    if (!fetchImpl) return Promise.reject(new Error('This device cannot reach the AI provider.'));
    var started = Date.now();
    var url = endpoint(cfg);
    var model = modelOf(cfg);
    var headers = { 'Content-Type': 'application/json' };
    if (cfg.provider === 'custom' && cfg.apiKey) headers.Authorization = 'Bearer ' + cfg.apiKey;
    var groq = cfg.provider === 'custom' && isGroqUrl(url);
    var reasoningOn = cfg.provider === 'custom' && isReasoningModel(model);
    var gptOss = /gpt-oss/i.test(model);
    var effort = resolveEffort(cfg, options);
    if (gptOss && effort === 'none') effort = 'low'; // its reasoning cannot be switched off
    var toolHandler = typeof options.runTool === 'function' ? options.runTool
      : (options.toolContext ? function (n, a) { return runLocalTool(n, a, options.toolContext); } : null);
    var toolsList = Array.isArray(options.tools) ? options.tools : TOOL_DEFS;
    var useTools = cfg.provider === 'custom' && cfg.enableTools !== false && Boolean(toolHandler) && options.tools !== false && toolsList.length > 0;
    var baseMaxTokens = cfg.maxTokens || 900;
    if (reasoningOn && effort !== 'none' && baseMaxTokens < 2400) baseMaxTokens = Math.min(8000, Math.max(baseMaxTokens, 3072));
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, options.timeout || (cfg.timeout || 45) * 1000) : null;

    var state = {
      convo: (messages || []).slice(),
      sendReasoning: reasoningOn && (groq || cfg.reasoningEffort !== 'auto'),
      sendReasoningFormat: groq && reasoningOn && !gptOss, // GPT-OSS rejects reasoning_format
      tokenKey: 'max_tokens', sendTemperature: true,
      sendTools: useTools,
      hasImages: hasPhoto(messages),
      toolLog: (options.toolLog || []).slice(),
    };

    function callOnce(allowTools) {
      var offer = allowTools && state.sendTools;
      var body = { model: model, messages: offer ? state.convo : flattenTools(state.convo) };
      if (state.sendTemperature) body.temperature = cfg.temperature;
      body[state.tokenKey] = baseMaxTokens;
      if (cfg.provider === 'free') { body.private = true; body.referrer = 'allenc'; }
      if (state.sendReasoningFormat) body.reasoning_format = 'parsed';
      if (state.sendReasoning) body.reasoning_effort = effort;
      if (offer) { body.tools = toolsList; body.tool_choice = 'auto'; }
      return fetchImpl(url, {
        method: 'POST', headers: headers, body: JSON.stringify(body), signal: controller ? controller.signal : undefined,
      }).then(function (res) {
        return res.text().then(function (raw) {
          var data = null;
          try { data = JSON.parse(raw); } catch (e) { data = null; }
          if (Array.isArray(data)) data = data[0] || null; // Gemini wraps its errors in a list
          // OpenRouter can report an upstream failure inside a 200.
          var inner = data && data.error && !data.choices ? Number(data.error.code) || 502 : 0;
          if (!res.ok || inner) {
            var msg = data && data.error ? (data.error.message || data.error) : raw.slice(0, 160), code = res.ok ? inner : res.status;
            msg = typeof msg === 'string' ? msg : JSON.stringify(msg);
            if (code === 400 && /api[ _-]?key/i.test(msg)) code = 401; // Gemini answers 400 to a wrong key
            throw Object.assign(new Error('AI provider error ' + code + (msg ? ': ' + hideKeys(msg, cfg.apiKey).slice(0, 200) : '')), { providerStatus: code, providerBody: msg, wait: hintedWait(res.headers, raw) });
          }
          return { data: data, raw: raw, sentModel: body.model };
        });
      }).catch(function (err) {
        if (err && err.providerStatus) throw err;
        var slow = Boolean(err && (err.name === 'AbortError' || err.name === 'TimeoutError'));
        throw Object.assign(new Error(slow ? 'The AI provider took too long to answer.' : 'Could not reach the AI provider (' + (err && err.message || 'network error') + ').'), { timedOut: slow, offline: !slow });
      }).catch(function (err) {
        // Drop only what the provider objected to. The photo goes last: without it the question is lost.
        var code = err && err.providerStatus;
        if ([400, 404, 413, 415, 422].indexOf(code) !== -1) {
          var b = String(err.providerBody || err.message || '').toLowerCase();
          var tools = allowTools && state.sendTools;
          if (state.tokenKey === 'max_tokens' && /max_completion_tokens/.test(b)) { state.tokenKey = 'max_completion_tokens'; return callOnce(allowTools); }
          if (state.sendTemperature && /temperature/.test(b)) { state.sendTemperature = false; return callOnce(allowTools); }
          if (state.sendReasoningFormat && /reasoning_format/.test(b)) { state.sendReasoningFormat = false; return callOnce(allowTools); }
          if (state.sendReasoning && /reason|effort/.test(b)) { state.sendReasoning = false; return callOnce(allowTools); }
          if (tools && /tool|function/.test(b)) { state.sendTools = false; return callOnce(false); }
          if (state.hasImages && /image|vision|multimodal|media|content.{0,40}(string|array)|(string|array).{0,40}content/.test(b)) {
            throw Object.assign(err, { imageRejected: true });
          }
          if (code === 400 || code === 422) {
            if (state.sendReasoning || state.sendReasoningFormat) { state.sendReasoning = false; state.sendReasoningFormat = false; return callOnce(allowTools); }
            if (tools) { state.sendTools = false; return callOnce(false); }
            if (state.hasImages) throw Object.assign(err, { imageRejected: true });
          }
        }
        throw err;
      });
    }

    function step(round) {
      state.round = round;
      var allowTools = state.sendTools && round < MAX_TOOL_ROUNDS;
      return callOnce(allowTools).then(function (resp) {
        var data = resp.data, raw = resp.raw;
        var choice = data && data.choices ? data.choices[0] : null;
        var msg = choice && choice.message ? choice.message : null;
        var calls = allowTools && msg && Array.isArray(msg.tool_calls) && msg.tool_calls.length ? msg.tool_calls.slice(0, 4) : null;
        if (calls && toolHandler) {
          calls = calls.map(function (tc, i) { return tc && tc.id ? tc : Object.assign({ type: 'function' }, tc, { id: 'call_' + round + '_' + i }); });
          // Strip reasoning before pushing assistant tool-call turn back into history.
          var cleanAssistant = { role: 'assistant', content: contentText(choice) || '', tool_calls: calls };
          state.convo = state.convo.concat([cleanAssistant]);
          return Promise.all(calls.map(function (tc) {
            var fnName = tc && tc.function ? tc.function.name : '';
            var parsedArgs = {};
            try { parsedArgs = tc && tc.function && tc.function.arguments ? JSON.parse(tc.function.arguments) : {}; } catch (e) { parsedArgs = {}; }
            state.toolLog.push(fnName);
            return Promise.resolve().then(function () { return toolHandler(fnName, parsedArgs); }).catch(function (e) { return { error: e && e.message ? e.message : 'Tool error' }; }).then(function (out) {
              return { role: 'tool', tool_call_id: tc.id, name: fnName, content: toolText(out, 6000) };
            });
          })).then(function (toolMsgs) {
            state.convo = state.convo.concat(toolMsgs);
            return step(round + 1);
          });
        }
        var text = choice ? contentText(choice) : '';
        if (!text && raw && !data) text = raw.trim();
        if (!text) throw new Error(choice && choice.finish_reason === 'length' ? 'The AI model used its whole token limit before answering. Raise Max tokens or lower Reasoning effort in Admin \u2192 Allie AI.' : 'The AI provider returned an empty answer.');
        var result = { text: text.slice(0, 6000), model: (data && data.model) || resp.sentModel, ms: Date.now() - started };
        if (state.toolLog.length) result.toolCalls = state.toolLog;
        return result;
      });
    }

    return step(Math.min(MAX_TOOL_ROUNDS, options.round || 0)).then(function (result) {
      if (timer) clearTimeout(timer);
      return result;
    }, function (err) {
      if (timer) clearTimeout(timer);
      // Tools that already ran are handed to the next slot instead of being run again.
      err.progress = { convo: state.convo, toolLog: state.toolLog, round: state.round };
      throw err;
    });
  }
  function hasPhoto(messages) { return (messages || []).some(function (m) { return m && Array.isArray(m.content); }); }
  /** Another provider only understands the standard tool-call fields, not one provider's extras. */
  function portable(messages) {
    return messages.map(function (m) {
      return m && m.tool_calls ? Object.assign({}, m, { tool_calls: m.tool_calls.map(function (t) { return { id: t.id, type: 'function', function: { name: t.function && t.function.name, arguments: (t.function && t.function.arguments) || '{}' } }; }) }) : m;
    });
  }
  /** Asks through the routes in order, moving to the next key or route when one fails.
   *  With a photo: models that can see it, then unknown ones, and only then a text-only answer. */
  function ask(cfg, messages, options) {
    options = options || {};
    if (cfg.provider === 'library') return Promise.reject(new Error('Offline library mode has no AI provider.'));
    var all = slotsOf(cfg, true);
    if (!all.length) return Promise.reject(new Error('Add an API key for the OpenAI-compatible provider in Admin \u2192 Allie AI.'));
    var started = Date.now(), each = options.timeout || (cfg.timeout || 45) * 1000, deadline = started + each * 2;
    var ready = all.filter(function (s) { return !restUntil(s.id); });
    var skipped = ready.length === all.length || !ready.length ? [] : all.filter(function (s) { return restUntil(s.id); }).map(function (s) { return { label: s.label, model: s.model, keyHint: s.hint, why: health[s.id].why, restSec: Math.ceil((restUntil(s.id) - Date.now()) / 1000) }; });
    // Everything is resting: the slot that recovers first still gets one try.
    if (!ready.length) ready = [all.slice().sort(function (a, b) { return restUntil(a.id) - restUntil(b.id); })[0]];
    var convo = options.imageData ? attachImage(messages, options.imageData) : (messages || []).slice(), photo = hasPhoto(convo);
    var of = function (sees) { return ready.filter(function (s) { return s.sees === sees; }); };
    var queue = photo ? of('yes').concat(of('maybe')).map(function (s) { return { slot: s }; }).concat(ready.map(function (s) { return { slot: s, blind: true }; })) : ready.map(function (s) { return { slot: s }; });
    var tried = [], failed = {}, toolLog = [], round = 0, last = null;
    function next() {
      var job = queue.shift();
      while (job && failed[job.slot.id]) job = queue.shift();
      var left = deadline - Date.now();
      if (!job || (last && left <= 0)) { last.attempts = tried; return Promise.reject(last); }
      var slot = job.slot;
      return askSlot(slot.cfg, job.blind ? stripImages(convo) : convo, Object.assign({}, options, { timeout: last ? Math.min(each, left) : each, toolLog: toolLog, round: round })).then(function (result) {
        rest(slot.id, 0);
        result.ms = Date.now() - started;
        result.route = { id: slot.route, label: slot.label, model: slot.model, keyHint: slot.hint, photoDropped: Boolean(job.blind) };
        if (tried.length) result.attempts = tried;
        if (skipped.length) result.skipped = skipped;
        return result;
      }, function (err) {
        var ms = err.imageRejected ? 0 : restFor(err);
        if (!err.imageRejected) failed[slot.id] = true; // a model that refused the photo may still answer the text
        if (ms) rest(slot.id, ms, whyOf(err));
        if (err.progress && err.progress.toolLog.length > toolLog.length) { convo = portable(job.blind ? convo.concat(err.progress.convo.slice(convo.length)) : err.progress.convo); toolLog = err.progress.toolLog; round = err.progress.round; }
        tried.push({ label: slot.label, model: slot.model, keyHint: slot.hint, status: err.providerStatus || 0, why: whyOf(err), restSec: Math.ceil(ms / 1000) });
        last = err;
        return next();
      });
    }
    return next();
  }
  /** Admin check: asks every key of every route one tiny question and reports each result. */
  function checkRoutes(cfg, options) {
    var slots = slotsOf(cfg, false), routes = routesOf(cfg).filter(function (r) { return r.enabled; });
    return Promise.all(routes.map(function (r) {
      var mine = slots.filter(function (s) { return s.route === r.id; }), keys = [];
      var run = mine.reduce(function (wait, s) {
        return wait.then(function () {
          var at = Date.now();
          return askSlot(s.cfg, [{ role: 'user', content: 'Reply with the single word OK.' }], Object.assign({ timeout: 20000, mode: 'short' }, options, { tools: false })).then(function () {
            rest(s.id, 0); keys.push({ hint: s.hint, ok: true, ms: Date.now() - at });
          }, function (err) {
            var ms = restFor(err); if (ms) rest(s.id, ms, whyOf(err));
            keys.push({ hint: s.hint, ok: false, why: whyOf(err), error: err.message, retryInSec: Math.ceil(ms / 1000) });
          });
        });
      }, Promise.resolve());
      return run.then(function () { return { id: r.id, label: r.label, model: r.model, vision: r.sees, keys: keys }; });
    }));
  }
  /** Asks the provider which models the key can use. Resolves an array of model names. */
  function listModels(cfg, options) {
    var fetchImpl = (options && options.fetch) || (typeof fetch !== 'undefined' ? fetch : null);
    if (cfg.provider === 'library') return Promise.resolve([]);
    if (!fetchImpl) return Promise.reject(new Error('This device cannot reach the AI provider.'));
    var url = cfg.provider === 'free' ? 'https://text.pollinations.ai/models' : endpoint(cfg).replace(/\/chat\/completions$/, '/models');
    var headers = cfg.provider === 'custom' && cfg.apiKey ? { Authorization: 'Bearer ' + splitKeys(cfg.apiKey)[0] } : {};
    return fetchImpl(url, { headers: headers }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) throw new Error('AI provider error ' + res.status + (data && data.error ? ': ' + String(data.error.message || data.error).slice(0, 200) : ''));
        var rows = Array.isArray(data) ? data : (data && (data.data || data.models)) || [];
        var names = rows.map(function (m) { return typeof m === 'string' ? m : String((m && (m.id || m.name)) || '').replace(/^models\//, ''); }).filter(Boolean);
        if (!names.length) throw new Error('The provider did not return a model list. Type the model name instead.');
        return names.sort().slice(0, 400);
      });
    }, function (err) { throw new Error('Could not reach the AI provider (' + (err && err.message || 'network error') + ').'); });
  }
  function message(role, text, extra) {
    var m = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), role: role, text: text || '', at: new Date().toISOString() };
    if (extra) for (var k in extra) m[k] = extra[k];
    return m;
  }
  function summary(d) {
    var first = (d.messages || []).find(function (m) { return m.role === 'student'; }) || {};
    var last = (d.messages || []).filter(function (m) { return m.role !== 'system'; }).slice(-1)[0] || {};
    return {
      id: d.id, title: (first.text || (first.image ? 'Image doubt' : 'Doubt')).slice(0, 140), subject: d.subject || '', subjectId: d.subjectId || '',
      status: d.status, statusLabel: STATUS[d.status] || d.status, language: d.language, image: first.image || '',
      text: (first.text || '').slice(0, 1500), mode: d.mode || (d.concise ? 'short' : 'detailed'),
      last: (last.text || '').slice(0, 160), lastRole: last.role || '', count: (d.messages || []).length,
      followUps: d.followUps || 0, createdAt: d.createdAt, updatedAt: d.updatedAt, name: d.name || 'Student', anonymous: !!d.anonymous,
    };
  }
  /** Removes host-only fields before a doubt is sent to the student. */
  function ownerView(d) { var out = studentView(d); if (d.lastError) out.lastError = d.lastError; out.summary = summary(d); return out; }
  function studentView(d) {
    var out = {};
    for (var k in d) if (k !== 'owner' && k !== 'lastError') out[k] = d[k]; // provider errors are for the owner
    out.statusLabel = STATUS[d.status] || d.status;
    return out;
  }
  return {
    PROVIDERS: PROVIDERS, LANGUAGES: LANGUAGES, STATUS: STATUS, COPY: COPY, DEFAULTS: DEFAULTS, REASONING_LEVELS: REASONING_LEVELS, TOOL_DEFS: TOOL_DEFS,
    read: read, masked: masked, publicView: publicView, merge: merge, importSettings: importSettings, profane: profane, endpoint: endpoint, modelOf: modelOf,
    systemPrompt: systemPrompt, history: history, attachImage: attachImage, stripImages: stripImages,
    evaluateMath: evaluateMath, solveQuadratic: solveQuadratic, integrateSimpson: integrateSimpson, runLocalTool: runLocalTool,
    libraryMatches: libraryMatches, libraryAnswer: libraryAnswer, ask: ask, listModels: listModels, routerStatus: routerStatus, checkRoutes: checkRoutes, resetRouter: resetRouter, visionOf: visionOf,
    message: message, summary: summary, studentView: studentView, ownerView: ownerView,
  };
});
