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
  };
  var TEXTS = { title: 24, placeholder: 60, footnote: 80, moduleTipTitle: 60, moduleTipText: 120 };
  var FLAGS = ['libraryFallback', 'moduleTip', 'moduleSearch', 'morph'];
  // Fields added after 1.4, cleaned the same way whether they come from storage or from the form.
  function extras(cfg, from) {
    if (from.maxTokens !== undefined) cfg.maxTokens = Math.round(num(from.maxTokens, 900, 100, 8000));
    if (from.timeout !== undefined) cfg.timeout = Math.round(num(from.timeout, 45, 5, 120));
    if (from.basePrompt !== undefined) cfg.basePrompt = str(from.basePrompt, 4000);
    for (var k in TEXTS) if (from[k] !== undefined) cfg[k] = str(from[k], TEXTS[k]) || DEFAULTS[k];
    FLAGS.forEach(function (f) { if (from[f] !== undefined) cfg[f] = !(from[f] === false || from[f] === 'false' || from[f] === '0' || from[f] === 0); });
    return cfg;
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
    cfg.apiKey = str(cfg.apiKey, 400);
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
  /** Owner-facing view: the key itself never leaves the host. */
  function masked(cfg) {
    var out = {};
    for (var k in cfg) out[k] = Array.isArray(cfg[k]) ? cfg[k].slice() : cfg[k];
    out.apiKey = '';
    out.hasKey = Boolean(cfg.apiKey);
    out.keyHint = cfg.apiKey ? '\u2022\u2022\u2022\u2022' + cfg.apiKey.slice(-4) : '';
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
    if (body.clearKey) cfg.apiKey = '';
    else if (typeof body.apiKey === 'string' && body.apiKey.trim()) cfg.apiKey = str(body.apiKey, 400);
    if (cfg.provider === 'custom' && !cfg.baseUrl) cfg.baseUrl = PROVIDERS.custom.baseUrl;
    return cfg;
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
      'If an image is mentioned but you cannot see it, ask the student to type the question.',
      'Finish with one short line that checks understanding.',
      language === 'Hinglish' ? 'Reply in Hinglish (Hindi written in Roman script mixed with English).'
        : language === 'Hindi' ? 'Reply in Hindi (Devanagari script); keep formulas and units in English.' : 'Reply in English.',
      cfg.prompt || '',
    ];
    if (ctx.library) lines.push('Relevant lectures in the student\u2019s library (mention them when useful):\n' + ctx.library);
    return lines.filter(Boolean).join('\n');
  }
  function history(doubt) {
    return (doubt.messages || []).filter(function (m) { return m.role !== 'system' && m.text; }).slice(-12).map(function (m) {
      if (m.role === 'student') return { role: 'user', content: m.text + (m.image ? '\n[The student attached an image of the question.]' : '') };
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
    return typeof c === 'string' ? c.replace(/<think>[\s\S]*?<\/think>/g, '').trim() : '';
  }
  /** Calls the configured provider. Resolves { text, model, ms } or rejects. */
  function ask(cfg, messages, options) {
    options = options || {};
    var fetchImpl = options.fetch || (typeof fetch !== 'undefined' ? fetch : null);
    if (cfg.provider === 'library') return Promise.reject(new Error('Offline library mode has no AI provider.'));
    if (!fetchImpl) return Promise.reject(new Error('This device cannot reach the AI provider.'));
    if (cfg.provider === 'custom' && !cfg.apiKey && !/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(cfg.baseUrl)) {
      return Promise.reject(new Error('Add an API key for the OpenAI-compatible provider in Admin \u2192 Allie AI.'));
    }
    var started = Date.now();
    var headers = { 'Content-Type': 'application/json' };
    if (cfg.provider === 'custom' && cfg.apiKey) headers.Authorization = 'Bearer ' + cfg.apiKey;
    var body = { model: modelOf(cfg), messages: messages, temperature: cfg.temperature, max_tokens: cfg.maxTokens || 900 };
    if (cfg.provider === 'free') { body.private = true; body.referrer = 'allenc'; }
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, options.timeout || (cfg.timeout || 45) * 1000) : null;
    return fetchImpl(endpoint(cfg), {
      method: 'POST', headers: headers, body: JSON.stringify(body), signal: controller ? controller.signal : undefined,
    }).then(function (res) {
      return res.text().then(function (raw) {
        var data = null;
        try { data = JSON.parse(raw); } catch (e) { data = null; }
        if (!res.ok) {
          var msg = data && data.error ? (data.error.message || data.error) : raw.slice(0, 160);
          throw Object.assign(new Error('AI provider error ' + res.status + (msg ? ': ' + String(msg).slice(0, 200) : '')), { providerStatus: res.status });
        }
        var text = data && data.choices ? contentText(data.choices[0]) : '';
        if (!text && raw && !data) text = raw.trim();
        if (!text) throw new Error('The AI provider returned an empty answer.');
        return { text: text.slice(0, 6000), model: (data && data.model) || body.model, ms: Date.now() - started };
      });
    }, function (err) {
      throw new Error(err && err.name === 'AbortError' ? 'The AI provider took too long to answer.' : 'Could not reach the AI provider (' + (err && err.message || 'network error') + ').');
    }).then(function (result) {
      if (timer) clearTimeout(timer);
      return result;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }
  /** Asks the provider which models the key can use. Resolves an array of model names. */
  function listModels(cfg, options) {
    var fetchImpl = (options && options.fetch) || (typeof fetch !== 'undefined' ? fetch : null);
    if (cfg.provider === 'library') return Promise.resolve([]);
    if (!fetchImpl) return Promise.reject(new Error('This device cannot reach the AI provider.'));
    var url = cfg.provider === 'free' ? 'https://text.pollinations.ai/models' : endpoint(cfg).replace(/\/chat\/completions$/, '/models');
    var headers = cfg.provider === 'custom' && cfg.apiKey ? { Authorization: 'Bearer ' + cfg.apiKey } : {};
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
  function studentView(d) {
    var out = {};
    for (var k in d) if (k !== 'owner') out[k] = d[k];
    out.statusLabel = STATUS[d.status] || d.status;
    return out;
  }
  return {
    PROVIDERS: PROVIDERS, LANGUAGES: LANGUAGES, STATUS: STATUS, COPY: COPY, DEFAULTS: DEFAULTS,
    read: read, masked: masked, publicView: publicView, merge: merge, profane: profane, endpoint: endpoint, modelOf: modelOf,
    systemPrompt: systemPrompt, history: history, libraryMatches: libraryMatches, libraryAnswer: libraryAnswer, ask: ask, listModels: listModels,
    message: message, summary: summary, studentView: studentView,
  };
});
