'use strict';
/* Owner tools: the test catalogue model, partial saves, rank privacy, bulk classes,
 * uploaded files and AI settings. Runs the real server over HTTP with its own database. */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const assert = require('assert');
const catalog = require('../public/js/catalog.js');
const allie = require('../public/js/allie-core.js');

const APP = path.join(__dirname, '..');
const same = (a, b) => { try { assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b))); return true; } catch { return false; } };
const freePort = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

module.exports = async function runOwnerTools(check) {
  console.log('\nOwner tools (catalogue, ranks, timetable, files, AI settings)');

  /* ---- the test model */
  const doc = catalog.read('');
  const nov = doc.testsCatalog.find((t) => t.id === 'test_minor_nov30');
  check('reference tests keep their marks, ranks and topics', doc.testsCatalog.length === 5 && nov.score === 2 && nov.maxScore === 300 && nov.classAvg === 40 && nov.ranks.length === 5 && nov.subjects.map((s) => s.score).join() === '1,-8,9' && nov.subjects[2].lowTopics[0].name === 'Geometrical Optics');
  check('a date is read from the printed labels', doc.testsCatalog.map((t) => t.date).join() === '2026-12-27,2026-12-06,2026-11-30,2026-11-01,2026-10-11');
  check('printed dates match the app', catalog.dates.label('2026-11-01') === '1 Nov' && catalog.dates.full('2026-11-30') === '30th Nov,2026' && catalog.dates.full('2026-10-22') === '22nd Oct,2026' && catalog.dates.full('2026-10-12') === '12th Oct,2026');
  check('percentile formula reproduces every reference rank', [...nov.ranks, ...nov.subjects].every((r) => catalog.percentile(r.rank, r.total) === r.percentile));
  check('reading a saved document changes nothing', same(catalog.read(JSON.stringify(doc)), doc));
  const v14 = { ...doc, testsCatalog: doc.testsCatalog.map(({ date, time, visible, stripText, rankStatus, rankMessage, answerKeyUrl, ...old }) => old), howToUse: [{ id: 'homework', title: 'Homework', color: '#EC4899', glyph: 'HW', summary: 'Old text', target: '#/planner' }] };
  const up = catalog.read(JSON.stringify(v14));
  check('a 1.4 library upgrades without losing test data', same(up.testsCatalog, doc.testsCatalog) && up.howToUse[0].slides.length === 3);
  const odd = catalog.read({ testsCatalog: [{ id: 'a', score: 'x', maxScore: 0, durationMin: 9999, solutionUrl: 'javascript:alert(1)', rankStatus: 'nope', subjects: [{ name: 'Bio', lowTopics: [{ name: '' }] }] }, { id: 'a' }] }).testsCatalog;
  check('bad values are cleaned and ids stay unique', odd[0].score === 0 && odd[0].maxScore === 1 && odd[0].durationMin === 600 && odd[0].solutionUrl === '' && odd[0].rankStatus === 'published' && odd[0].subjects[0].lowTopics.length === 0 && odd[0].id !== odd[1].id);

  /* ---- what a student receives */
  const set = (extra) => JSON.parse(catalog.publish({ testsCatalog: doc.testsCatalog.map((t) => (t.id === nov.id ? { ...t, ...extra } : t)) })).testsCatalog.find((t) => t.id === nov.id);
  const waiting = set({ rankStatus: 'calculating' });
  check('"being calculated" keeps marks but removes every rank', waiting.score === 2 && waiting.ranks.every((r) => r.rank === 0) && waiting.subjects.every((s) => s.rank === 0 && !s.percentile) && waiting.leaderboard.length === 0);
  const held = set({ resultsOut: false });
  check('an unreleased result carries no marks', held.score === 0 && !held.subjects.length && !held.ranks.length);
  check('a hidden test is not sent at all', set({ visible: false }) === undefined);

  /* ---- AI settings */
  const cfg = allie.merge('', { maxTokens: 99999, timeout: 1, basePrompt: 'You are a strict examiner.', placeholder: '', morph: false });
  check('AI limits are clamped and text falls back', cfg.maxTokens === 8000 && cfg.timeout === 5 && cfg.placeholder === 'Type, scan or speak your doubt' && cfg.morph === false);
  check('custom system prompt replaces the introduction', allie.systemPrompt(cfg, {}).startsWith('You are a strict examiner.'));
  let asked = null;
  const fake = (body, okay = true) => async (url, options) => { asked = { url, headers: options.headers }; return { ok: okay, status: okay ? 200 : 401, json: async () => body, text: async () => JSON.stringify(body) }; };
  const own = allie.merge('', { provider: 'custom', baseUrl: 'https://api.example.com/v1/', apiKey: 'sk-test', model: 'm' });
  const models = await allie.listModels(own, { fetch: fake({ data: [{ id: 'b' }, { id: 'a' }] }) });
  check('model list is read from the owner\u2019s API', models.join() === 'a,b' && asked.url === 'https://api.example.com/v1/models' && asked.headers.Authorization === 'Bearer sk-test');
  const denied = await allie.listModels(own, { fetch: fake({ error: { message: 'bad key' } }, false) }).catch((e) => e.message);
  check('a rejected key is explained', /401.*bad key/.test(denied), denied);

  /* ---- Allie v1.7.10: pure-JS math engine, Groq Qwen reasoning controls, 4 local tools & Vision */
  check('calculate_math evaluates trig degrees, physics constants, nCr, factorial & rejects unsafe code',
    allie.evaluateMath('nCr(6, 2) + sind(30) * 10') === 20
    && allie.evaluateMath('5!') === 120
    && Math.abs(allie.evaluateMath('0.5 * g * 4^2') - 78.4) < 1e-9
    && (() => { try { allie.evaluateMath('process.exit(1)'); return false; } catch { return true; } })());
  const quadR = allie.solveQuadratic(1, -5, 6), quadC = allie.solveQuadratic(1, 0, 4);
  check('quadratic solver & Simpson definite integral work accurately',
    quadR.roots[0] === 3 && quadR.roots[1] === 2 && quadC.nature === 'complex_conjugate'
    && Math.abs(allie.integrateSimpson('x^2', 0, 3) - 9) < 1e-6);

  /* ---- v1.7.11: the faults found while auditing 1.7.10 */
  const fails = (fn) => { try { fn(); return false; } catch { return true; } };
  const near = (a, b) => Math.abs(a / b - 1) < 1e-9;
  check('tiny physics constants are never rounded to zero', near(allie.evaluateMath('h'), 6.62607015e-34) && near(allie.evaluateMath('h*c/(500e-9)'), 3.972891714298e-19) && near(allie.evaluateMath('qe'), 1.602176634e-19));
  check('floating-point noise is still cleaned', allie.evaluateMath('sin(pi)') === 0 && allie.evaluateMath('cosd(90)') === 0 && allie.evaluateMath('0.1+0.2-0.3') === 0 && allie.evaluateMath('sin(radians(30))') === 0.5);
  check('ambiguous or undefined input is refused, not answered wrongly', ['tand(90)', 'tan(pi/2)', 'rad(30)', 'C*2', 'H', 'constructor(5)', 'toString(2)'].every((e) => fails(() => allie.evaluateMath(e))) && allie.evaluateMath('NCR(5,2)') === 10);
  const tinyRoots = allie.solveQuadratic(1, -3e-10, 2e-20).roots, wideRoots = allie.solveQuadratic(1, 1e9, 1).roots;
  check('quadratic roots stay exact for very small and very uneven coefficients', near(tinyRoots[0], 2e-10) && near(tinyRoots[1], 1e-10) && near(wideRoots[0], -1e-9) && near(wideRoots[1], -1e9), [tinyRoots, wideRoots]);
  const tool = (name, args, ctx) => allie.runLocalTool(name, args, ctx);
  check('integral bounds accept pi, and an uncertain estimate says so', Math.abs(tool('calculate_math', { integrate: { fn: 'sin(x)', a: 0, b: 'pi' } }).integral - 2) < 1e-6 && /estimate/.test(tool('calculate_math', { integrate: { fn: 'sqrt(x)', a: 0, b: 1 } }).integral_note || ''));
  const list = tool('get_my_tests', {}, { workspace: { testsCatalog: [
    { title: 'Old', date: '2026-01-05', status: 'attempted', ranks: [{ label: 'Test Rank', rank: 0, total: 0 }] }, { title: 'Undated', status: 'attempted', resultsOut: false }, { title: 'New', date: '2026-12-05', status: 'attempted' }] } });
  check('tests are newest first, an unpublished rank is not rank 0, and unknown mistakes are not "0"', list.tests.map((t) => t.title).join() === 'New,Old,Undated' && !list.tests[1].ranks && list.tests[1].rankStatus === 'not published yet' && list.tests[2].result === 'not published yet' && !('mistakesSaved' in list), list);
  const class8 = new Date(Date.now() + 86400000); class8.setUTCHours(2, 30, 0, 0);
  const ist = tool('get_my_schedule', {}, { timeZone: 'Asia/Kolkata', content: { lectures: [{ title: 'Early', scheduledAt: class8.toISOString() }] } });
  check('class times are read in Indian time even on a UTC server', ist.classes[0]?.startTime === '8:00 AM', ist);
  const reply = (status, body) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
  const say = (content, extra) => reply(200, { choices: [{ message: { content }, ...extra }] });
  const talk = async (cfg, handler, opts) => { const sent = []; const fetch = async (url, o) => { const b = JSON.parse(o.body); sent.push(b); return handler(b, sent.length); }; const out = await allie.ask(allie.merge('', { provider: 'custom', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'k', model: 'm', ...cfg }), [{ role: 'user', content: 'q' }], { fetch, toolContext: {}, ...opts }).catch((e) => ({ error: e.message })); return { out, sent }; };
  let t = await talk({ model: 'openai/gpt-oss-120b', reasoningEffort: 'high' }, () => say('ok'));
  check('GPT-OSS gets its reasoning effort without the unsupported reasoning_format', t.sent.length === 1 && t.sent[0].reasoning_effort === 'high' && !('reasoning_format' in t.sent[0]));
  t = await talk({ model: 'openai/gpt-oss-120b', reasoningEffort: 'none' }, () => say('ok'));
  check('"Off (none)" maps to low on GPT-OSS instead of failing with 400', t.sent.length === 1 && t.sent[0].reasoning_effort === 'low' && !('reasoning_format' in t.sent[0]));
  t = await talk({ model: 'qwen/qwen3.8-27b', reasoningEffort: 'medium' }, (b) => ('reasoning_format' in b ? reply(400, { error: { message: 'Unknown parameter: reasoning_format' } }) : say('ok')));
  check('a 400 naming only reasoning_format keeps reasoning_effort on retry', t.sent.length === 2 && !('reasoning_format' in t.sent[1]) && t.sent[1].reasoning_effort === 'medium' && t.out.text === 'ok');
  t = await talk({}, (b) => (b.tools ? reply(400, { error: { message: 'tool call validation failed: content did not match' } }) : say('ok')), { imageData: 'data:image/png;base64,AA' });
  check('a tool error never costs the student the photo', t.out.text === 'ok' && Array.isArray(t.sent.at(-1).messages[0].content));
  t = await talk({}, (b) => (Array.isArray(b.messages[0].content) ? reply(404, { error: { message: 'No endpoints found that support image input' } }) : say('ok')), { imageData: 'data:image/png;base64,AA' });
  check('a model without vision is told it cannot see the photo', t.out.text === 'ok' && /could not be opened/.test(t.sent.at(-1).messages[0].content));
  t = await talk({}, (b, n) => (n === 1 ? say('', { message: { tool_calls: [{ function: { name: 'calculate_math', arguments: '{"expression":"6*7"}' } }] } }) : n === 2 ? reply(400, { error: { message: 'tool_use_failed' } }) : say('42')));
  check('tools failing half-way keep their results and still answer', t.out.text === '42' && t.sent[1].messages[2].tool_call_id === t.sent[1].messages[1].tool_calls[0].id && !t.sent[2].tools && !t.sent[2].messages.some((m) => m.role === 'tool' || m.tool_calls) && /42/.test(t.sent[2].messages.at(-1).content), t);
  t = await talk({}, (b) => (b.max_tokens ? reply(400, { error: { message: "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens' instead." } }) : say('fine')));
  check('models that need max_completion_tokens work', t.out.text === 'fine' && t.sent.at(-1).max_completion_tokens > 0);
  t = await talk({}, () => say('<think>private reasoning that ran out', { finish_reason: 'length' }));
  check('cut-off reasoning is never shown to the student', /token limit/.test(t.out.error || '') && !/private/.test(JSON.stringify(t.out)), t.out);
  const manyTests = Array.from({ length: 12 }, (_, i) => ({ title: 'T' + i, date: `2026-${String(i + 1).padStart(2, '0')}-01`, status: 'attempted', syllabus: 'x'.repeat(320), subjects: [1, 2, 3].map(() => ({ label: 'Physics', lowTopics: Array(5).fill({ name: 'A long chapter name', scored: 1, max: 9 }) })) }));
  t = await talk({}, (b, n) => (n === 1 ? say('', { message: { tool_calls: [{ id: 'x', function: { name: 'get_my_tests', arguments: '{}' } }] } }) : say('ok')), { toolContext: { workspace: { testsCatalog: manyTests } } });
  const sentTests = JSON.parse(t.sent[1].messages.at(-1).content);
  check('a long tool result loses whole rows, never half of one', sentTests.tests.length >= 3 && sentTests.omitted > 0 && sentTests.tests[0].title === 'T11', sentTests.tests.length);

  const groqCfg = allie.merge('', { provider: 'custom', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk-test', model: 'qwen/qwen3.8-27b', maxTokens: 900, reasoningEffort: 'auto', enableTools: true });
  const toolCtx = {
    content: {
      subjects: [{ id: 'sub_phy', name: 'Physics' }, { id: 'sub_math', name: 'Maths' }],
      chapters: [{ id: 'ch_1', subjectId: 'sub_phy', title: 'Rotational Motion', description: 'Torque and inertia' }],
      lectures: [{ id: 'l_1', subjectId: 'sub_phy', chapterId: 'ch_1', title: 'OFFLINE PHYSICS CLASS', classType: 'offline', scheduledAt: new Date(Date.now() + 86400000).toISOString(), durationMin: 90 }],
    },
    workspace: {
      modules: [{ code: 'PHY-11-01', title: 'Torque sheet', answer: 'tau = I * alpha' }],
      testsCatalog: [{ id: 't1', title: 'MINOR TEST', date: '2026-11-30', dateLabel: '30 Nov', status: 'attempted', resultsOut: true, visible: true, score: 2, maxScore: 300, classAvg: 40, accuracy: 9, ranks: [{ label: 'Test Rank', rank: 212, total: 219, percentile: '3.65' }], subjects: [{ name: 'PHYSICS', label: 'Physics', score: 9, maxScore: 100, lowTopics: [{ name: 'Optics', scored: 0, max: 48 }] }], syllabus: 'Physics: Optics' }],
    },
    mistakes: ['q1', 'q2'],
  };
  const groqCalls = [];
  const groqFetch = async (url, options) => {
    const body = JSON.parse(options.body);
    groqCalls.push(body);
    if (groqCalls.length === 1) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ model: 'qwen/qwen3.8-27b', choices: [{ message: { role: 'assistant', content: '', reasoning: 'internal thought', tool_calls: [
        { id: 'c1', type: 'function', function: { name: 'calculate_math', arguments: JSON.stringify({ expression: '0.5 * g * 10^2' }) } },
        { id: 'c2', type: 'function', function: { name: 'get_my_tests', arguments: JSON.stringify({ status: 'attempted' }) } },
        { id: 'c3', type: 'function', function: { name: 'search_library', arguments: JSON.stringify({ query: 'PHY-11-01' }) } },
        { id: 'c4', type: 'function', function: { name: 'get_my_schedule', arguments: JSON.stringify({ days_ahead: 3 }) } },
      ] } }] }) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({ model: 'qwen/qwen3.8-27b', choices: [{ message: { role: 'assistant', content: 'Verified result is **490 m** and your 30 Nov Physics score was 9/100.' } }] }) };
  };
  const PNG_DATA = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0eQAAAAASUVORK5CYII=';
  const imgHistory = allie.history({ messages: [{ role: 'student', text: '', image: '/uploads/x.png' }] });
  check('image-only doubt stays in conversation history', imgHistory.length === 1 && imgHistory[0].role === 'user');
  const toolRes = await allie.ask(groqCfg, [{ role: 'system', content: allie.systemPrompt(groqCfg, { toolsEnabled: true }) }, ...imgHistory], { fetch: groqFetch, mode: 'detailed', imageData: PNG_DATA, toolContext: toolCtx });
  const toolPayloads = groqCalls[1].messages.filter((m) => m.role === 'tool').map((m) => JSON.parse(m.content));
  check('Groq Qwen sends parsed reasoning_format, medium effort, bumped max_tokens, image_url & executes all 4 tools',
    groqCalls.length === 2
    && groqCalls[0].reasoning_format === 'parsed'
    && groqCalls[0].reasoning_effort === 'medium'
    && groqCalls[0].max_tokens >= 3072
    && Array.isArray(groqCalls[0].messages[1].content) && groqCalls[0].messages[1].content[1].type === 'image_url'
    && toolPayloads[0].result === 490
    && toolPayloads[1].tests[0].score === 2 && toolPayloads[1].mistakesSaved === 2
    && toolPayloads[2].modules[0].code === 'PHY-11-01'
    && toolPayloads[3].classes[0].title === 'OFFLINE PHYSICS CLASS'
    && !groqCalls[1].messages.some((m) => 'reasoning' in m)
    && toolRes.text.includes('490 m'),
    { calls: groqCalls.length, toolPayloads, text: toolRes.text });

  const shortCalls = [];
  await allie.ask(groqCfg, [{ role: 'user', content: 'Define inertia' }], {
    concise: true, mode: 'short',
    fetch: async (_u, o) => { shortCalls.push(JSON.parse(o.body)); return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'Resistance to change in motion.' } }] }) }; },
  });
  check('Short mode automatically lowers Groq reasoning_effort to low', shortCalls[0].reasoning_effort === 'low');

  let fallbackAttempts = 0;
  const fallbackRes = await allie.ask(groqCfg, [{ role: 'user', content: 'Solve photo' }], {
    imageData: PNG_DATA, toolContext: toolCtx,
    fetch: async (_u, o) => {
      fallbackAttempts += 1;
      const b = JSON.parse(o.body);
      if (Array.isArray(b.messages[0].content)) return { ok: false, status: 400, text: async () => JSON.stringify({ error: { message: 'Model does not support image_url' } }) };
      if (b.reasoning_effort) return { ok: false, status: 400, text: async () => JSON.stringify({ error: { message: 'Unsupported reasoning_effort' } }) };
      return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: 'Text fallback succeeded.' } }] }) };
    },
  });
  check('ask() gracefully degrades on 400 for non-vision or non-reasoning models', fallbackAttempts === 3 && fallbackRes.text === 'Text fallback succeeded.');

  /* ---- v1.7.12: fallback routes and several keys */
  {
    const head = (h) => ({ get: (n) => h[n.toLowerCase()] ?? null });
    const no = (status, message, h = {}) => ({ ok: false, status, headers: head(h), text: async () => JSON.stringify({ error: { message } }) });
    const yes = (content, more) => ({ ok: true, status: 200, headers: head({}), text: async () => JSON.stringify({ choices: [{ message: { content }, ...more }] }) });
    const call = (name, args) => yes('', { message: { content: '', tool_calls: [{ id: 'c1', type: 'function', extra_content: { google: 1 }, function: { name, arguments: JSON.stringify(args) } }] } });
    const GROQ = 'https://api.groq.com/openai/v1', OR = 'https://openrouter.ai/api/v1', QWEN = 'qwen/qwen3.8-27b', OSS = 'openai/gpt-oss-120b', K = { a: 'gsk_aaaaaaaaaaaa1111', b: 'gsk_bbbbbbbbbbbb2222', c: 'sk-or-cccccccccc3333', d: 'AIzadddddddddd4444' };
    const two = (more) => allie.merge('', { provider: 'custom', baseUrl: GROQ, model: QWEN, apiKey: `${K.a}\n${K.b}`, fallbacks: [{ id: 'oss', baseUrl: GROQ, model: OSS, addKeys: K.a }, { id: 'or', baseUrl: OR, model: 'google/gemma-4-31b-it:free', addKeys: K.c }], ...more });
    const go = async (cfg, answer, o = {}) => { const sent = []; const fetch = async (url, q) => { const s = { url, key: (q.headers.Authorization || '').slice(7), ...JSON.parse(q.body) }; sent.push(s); return answer(s, sent.length, q); }; const r = await allie.ask(cfg, o.messages || [{ role: 'user', content: 'q' }], { fetch, toolContext: {}, ...o }).catch((e) => e); return { r, sent }; };
    const state = (cfg, i = 0) => allie.routerStatus(cfg)[i].keys.map((k) => k.state);
    const fresh = () => allie.resetRouter();

    fresh();
    let x = await go(allie.merge('', { provider: 'custom', baseUrl: GROQ, apiKey: 'sk-test', model: 'm' }), () => yes('hi'));
    check('a config saved by an earlier version still answers with its one key', x.r.text === 'hi' && x.sent.length === 1 && x.sent[0].key === 'sk-test' && x.sent[0].url === GROQ + '/chat/completions' && !x.r.attempts);

    fresh(); const cfg = two();
    x = await go(cfg, (s) => (s.key === K.a ? no(429, 'Rate limit reached', { 'retry-after': '40' }) : yes('from b')));
    check('a limited key hands over to the next key of the same route', x.r.text === 'from b' && x.sent.length === 2 && x.sent[1].key === K.b && x.r.route.label === 'Primary' && x.r.attempts[0].why === 'Rate limited', x.r);
    check('only that (endpoint, model, key) rests, for as long as the provider asked', state(cfg).join() === 'resting,ready' && state(cfg, 1).join() === 'ready' && Math.abs(allie.routerStatus(cfg)[0].keys[0].retryInSec - 40) <= 1);
    x = await go(cfg, (s) => yes(s.key));
    check('a resting key is skipped without another request', x.sent.length === 1 && x.sent[0].key === K.b && x.r.skipped.length === 1 && x.r.skipped[0].why === 'Rate limited');

    fresh(); const turns = []; for (let i = 0; i < 4; i += 1) turns.push((await go(cfg, () => yes('ok'))).sent[0].key);
    check('healthy keys take turns', turns.join() === [K.a, K.b, K.a, K.b].join());

    for (const [name, answer, why, low, high] of [
      ['401 rejected key', () => no(401, 'Invalid API Key'), 'Key rejected', 1700, 1800], ['403', () => no(403, 'Forbidden'), 'Key rejected', 1700, 1800],
      ['Gemini’s 400 for a wrong key', () => no(400, 'API key not valid. Please pass a valid API key.'), 'Key rejected', 1700, 1800], ['503', () => no(503, 'Service unavailable'), 'Provider error 503', 25, 30],
      ['a dropped connection', () => { throw new TypeError('fetch failed'); }, 'Could not connect', 5, 10], ['an error inside a 200', () => ({ ok: true, status: 200, headers: head({}), text: async () => JSON.stringify({ error: { code: 429, message: 'upstream limited' } }) }), 'Rate limited', 55, 60],
      ['Groq’s token window', () => no(429, 'x', { 'x-ratelimit-reset-requests': '2m59.56s', 'x-ratelimit-remaining-requests': '900', 'x-ratelimit-reset-tokens': '7.66s', 'x-ratelimit-remaining-tokens': '0' }), 'Rate limited', 7, 8],
      ['a daily limit', () => no(429, 'x', { 'x-ratelimit-reset-requests': '2m59.56s', 'x-ratelimit-remaining-requests': '0', 'x-ratelimit-reset-tokens': '1s', 'x-ratelimit-remaining-tokens': '8000' }), 'Rate limited', 178, 180],
      ['OpenRouter’s clock time', () => no(429, 'x', { 'x-ratelimit-reset': String(Date.now() + 90000) }), 'Rate limited', 85, 90],
      ['a wait given only in the message', () => no(429, 'Rate limit reached. Please try again in 1m12.5s. Visit…'), 'Rate limited', 70, 73],
    ]) {
      fresh(); x = await go(cfg, (s) => (s.url.startsWith(OR) ? yes('rescued') : answer()));
      const k = allie.routerStatus(cfg)[0].keys[0];
      check(`${name}: both keys and the second model are tried, then another provider answers`, x.r.text === 'rescued' && x.sent.length === 4 && x.r.route.label === 'Fallback 2' && k.why === why && k.retryInSec >= low && k.retryInSec <= high, [x.r.message || x.r.attempts, k]);
    }
    fresh(); x = await go(cfg, (s, n, q) => (n === 1 ? new Promise((_, no2) => q.signal.addEventListener('abort', () => no2(Object.assign(new Error('aborted'), { name: 'AbortError' })))) : yes('after timeout')), { timeout: 60 });
    check('a provider that hangs is left behind', x.r.text === 'after timeout' && x.r.attempts[0].why === 'Timed out' && state(cfg)[0] === 'resting');

    fresh(); let ran = 0;
    x = await go(cfg, (s, n) => (n === 1 ? call('calculate_math', { expression: '6*7' }) : s.model === QWEN ? no(429, 'limit') : yes('42')), { runTool: () => { ran += 1; return { result: 42 }; } });
    const handed = x.sent.at(-1).messages;
    check('a limit between tool rounds: the next model gets the finished tool result and it is not run again', x.r.text === '42' && ran === 1 && x.r.toolCalls.join() === 'calculate_math' && x.sent.at(-1).model === OSS && handed.at(-1).role === 'tool' && handed.at(-1).tool_call_id === handed.at(-2).tool_calls[0].id && !('extra_content' in handed.at(-2).tool_calls[0]), handed);

    const PHOTO = { imageData: 'data:image/png;base64,AA' }, sees = (s) => s.messages.some((m) => Array.isArray(m.content));
    fresh(); const textFirst = two({ model: OSS, fallbacks: [{ id: 'v', baseUrl: GROQ, model: QWEN, addKeys: K.b }] });
    x = await go(textFirst, () => yes('seen'), PHOTO);
    check('a photo goes straight to the route that can read it', x.sent.length === 1 && x.sent[0].model === QWEN && sees(x.sent[0]) && x.r.route.photoDropped === false);
    fresh(); x = await go(textFirst, (s) => (s.model === QWEN ? no(429, 'limit') : yes('text only')), PHOTO);
    check('without a working vision route the question is still answered, and the model is told the photo is missing', x.r.text === 'text only' && !sees(x.sent.at(-1)) && /could not be opened/.test(JSON.stringify(x.sent.at(-1).messages)) && x.r.route.photoDropped === true);
    fresh(); const unknown = two({ model: 'acme/one', fallbacks: [{ id: 'v', baseUrl: OR, model: 'acme/two', addKeys: K.c }] });
    x = await go(unknown, (s) => (s.model === 'acme/one' ? no(400, 'image input is not supported') : yes('two sees it')), PHOTO);
    check('a model that refuses a photo passes it on instead of answering blind, and is not benched', x.r.text === 'two sees it' && sees(x.sent.at(-1)) && state(unknown).every((v) => v === 'ready'), x.sent.map((s) => [s.model, sees(s)]));

    fresh(); x = await go(cfg, () => no(429, 'limit', { 'retry-after': '90' }));
    check('when every route fails the last reason is reported with the path taken', x.r instanceof Error && x.r.providerStatus === 429 && x.r.attempts.length === 4);
    x = await go(cfg, () => yes('recovered'));
    check('with everything resting, one slot is still tried', x.sent.length === 1 && x.r.text === 'recovered');
    fresh(); x = await go(two({ fallbacks: [{ id: 'f', provider: 'free' }] }), (s) => (/pollinations/.test(s.url) ? yes('free') : no(500, 'down')));
    check('the free wrapper can be the last route and never receives a key', x.r.text === 'free' && x.sent.at(-1).key === '');
    fresh(); x = await go(cfg, (s) => no(401, `Incorrect API key provided: ${s.key}`));
    check('an error that quotes the key is cleaned', !Object.values(K).some((k) => (x.r.message + JSON.stringify(x.r.attempts)).includes(k)), x.r.message);

    const view = allie.masked(cfg), raw = JSON.stringify([view, allie.publicView(cfg), allie.routerStatus(cfg)]);
    check('no view of the settings contains a key; the owner sees only hints', !Object.values(K).some((k) => raw.includes(k)) && view.keyHints.length === 2 && view.fallbacks[1].keyHints[0].endsWith('3333') && !/fallbacks|keyHint/.test(JSON.stringify(allie.publicView(cfg))));
    const sent = (r) => ({ ...r, apiKey: undefined });
    let e = allie.merge(cfg, { fallbacks: [sent(view.fallbacks[1]), sent(view.fallbacks[0])] });
    check('reordering keeps each route’s own keys', e.fallbacks[0].apiKey === K.c && e.fallbacks[1].apiKey === K.a);
    e = allie.merge(cfg, { addKeys: K.d, removeKeys: [`0:${view.keyHints[0]}`, '1:••••nope'] });
    check('keys are added and removed one at a time', e.apiKey === `${K.b}\n${K.d}`, e.apiKey);
    e = allie.merge(cfg, { fallbacks: [{ ...sent(view.fallbacks[1]), baseUrl: 'https://evil.example/v1' }] });
    check('a saved key never follows a route to another provider', e.fallbacks[0].apiKey === '');
    check('the same holds for an imported backup', allie.importSettings(cfg, { provider: 'custom', baseUrl: 'https://evil.example/v1', model: 'm' }).apiKey === '' && allie.importSettings(cfg, view).apiKey === cfg.apiKey && allie.importSettings(cfg, view).fallbacks[1].apiKey === K.c);
    check('an unusable fallback is refused with a reason', fails(() => allie.merge(cfg, { fallbacks: [{ baseUrl: 'ftp://x', model: 'm' }] })) && fails(() => allie.merge(cfg, { fallbacks: [{ baseUrl: GROQ }] })));
    check('a student’s view of a doubt leaves out provider errors', !('lastError' in allie.studentView({ messages: [], lastError: 'x' })) && allie.ownerView({ messages: [], lastError: 'x' }).lastError === 'x');
    fresh(); const report = await allie.checkRoutes(cfg, { fetch: async (u, q) => (q.headers.Authorization.endsWith(K.b) ? no(401, 'bad') : yes('OK')) });
    check('the route check reports every key separately', report.length === 3 && report[0].keys.map((k) => k.ok).join() === 'true,false' && report[0].keys[1].why === 'Key rejected' && report[2].keys[0].ok && !Object.values(K).some((k) => JSON.stringify(report).includes(k)));
    fresh();
  }

  /* ---- real server */
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allen-owner-'));
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: APP, stdio: 'ignore', env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', ALLENC_DB: path.join(dir, 'a.db'), SESSION_SECRET: 'owner-tools', SUPABASE_URL: '' } });
  const base = `http://127.0.0.1:${port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, cookie: res.headers.get('set-cookie'), data: await res.json().catch(() => ({})) };
  };
  try {
    for (let i = 0; i < 50; i += 1) { if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
    check('owner endpoints reject visitors', (await call('GET', '/api/admin/uploads')).status === 401 && (await call('POST', '/api/admin/lectures/bulk', { action: 'create', lectures: [{}] })).status === 401 && (await call('POST', '/api/admin/allie/models', {})).status === 401);
    cookie = (await call('POST', '/api/admin/login', { password: 'allen2026' })).cookie.split(';')[0];
    const read = async () => catalog.read((await call('GET', '/api/admin/data')).data.settings.workspace);

    await call('POST', '/api/admin/settings', { workspace: { goal: 77, navLabels: { home: 'Hub' } } });
    await call('POST', '/api/admin/settings', { workspace: { labels: { 'missed.title': 'You were away' } } });
    const saved = await read();
    check('saving one section leaves the others alone', saved.goal === 77 && saved.navLabels.home === 'Hub' && saved.labels['missed.title'] === 'You were away' && same(saved.testsCatalog, doc.testsCatalog));

    await call('POST', '/api/admin/settings', { workspace: { testsCatalog: saved.testsCatalog.map((t) => (t.id === nov.id ? { ...t, rankStatus: 'calculating', rankMessage: 'Rank after recheck' } : t)) }, requireCode: false });
    const content = (await call('GET', '/api/content')).data;
    const shown = JSON.parse(content.settings.workspace).testsCatalog.find((t) => t.id === nov.id);
    check('student API never exposes a rank that is being calculated', shown.rankMessage === 'Rank after recheck' && !JSON.stringify(shown).includes('212'));
    check('the owner still sees the real rank', (await read()).testsCatalog.find((t) => t.id === nov.id).ranks[0].rank === 212);

    {
      const http = require('http'), log = [];
      const ai = http.createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; const key = (q.headers.authorization || '').slice(7); log.push(key); r.writeHead(key === 'key-one-1111' ? 429 : 200, { 'Content-Type': 'application/json', 'retry-after': '33' }); r.end(JSON.stringify(key === 'key-one-1111' ? { error: { message: 'limit' } } : { model: 'real', choices: [{ message: { content: 'F = ma' } }] })); });
      await new Promise((r) => ai.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${ai.address().port}/v1`;
      const post = await call('POST', '/api/admin/allie', { provider: 'custom', baseUrl: at, model: 'one', apiKey: 'key-one-1111', fallbacks: [{ id: 'f1', baseUrl: at, model: 'two', addKeys: 'key-two-2222' }] });
      const t = (await call('POST', '/api/admin/allie/test', {})).data, got = (await call('GET', '/api/admin/allie')).data;
      check('server: the test shows which route answered and what was tried first', t.ok && t.text === 'F = ma' && t.route.label === 'Fallback 1' && t.attempts[0].label === 'Primary' && log.join() === 'key-one-1111,key-two-2222', t);
      check('server: route status shows the resting key', got.routes[0].keys[0].state === 'resting' && got.routes[0].keys[0].retryInSec <= 33 && got.routes[1].keys[0].state === 'ready', got.routes);
      const all = (await call('POST', '/api/admin/allie/test', { check: 'routes' })).data;
      check('server: every route can be checked', all.routes.map((r) => r.keys[0].ok).join() === 'false,true', all);
      const everywhere = JSON.stringify([post.data, t, got, all, (await call('GET', '/api/admin/data')).data, (await call('GET', '/api/content')).data, (await call('GET', '/api/doubts')).data]);
      check('server: no answer to the owner or a student contains a key', !/key-one-1111|key-two-2222/.test(everywhere));
      await call('POST', '/api/admin/allie', { provider: 'free', fallbacks: [] }); ai.close();
    }

    const row = (time) => ({ title: 'OFFLINE PHYSICS CLASS', subjectId: 'sub_physics', faculty: 'Neeraj Kumar', durationMin: 90, scheduledAt: time, classType: 'offline', sourceType: 'none' });
    const made = await call('POST', '/api/admin/lectures/bulk', { action: 'create', lectures: [row('2027-01-04T02:30:00.000Z'), row('2027-01-05T02:30:00.000Z')] });
    check('a timetable is added in one request', made.status === 201 && made.data.ids.length === 2);
    const count = (await call('GET', '/api/admin/data')).data.lectures.length;
    const broken = await call('POST', '/api/admin/lectures/bulk', { action: 'create', lectures: [row('2027-01-06T02:30:00.000Z'), { title: 'No subject' }] });
    check('one bad class stops the whole batch', broken.status === 400 && (await call('GET', '/api/admin/data')).data.lectures.length === count);

    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const a = (await call('POST', '/api/admin/upload', { dataUrl: png })).data.url, b = (await call('POST', '/api/admin/upload', { dataUrl: png })).data.url;
    await call('POST', '/api/admin/settings', { workspace: { images: { mentor: a } } });
    const listed = (await call('GET', '/api/admin/uploads')).data.files, find = (url) => listed.find((f) => f.url === url);
    check('uploads show where they are used', find(a).used.length === 1 && find(b).used.length === 0);
    check('unsafe file names are refused', (await call('DELETE', '/api/admin/uploads', { names: ['../server.js', '.gitkeep'] })).status === 400);
    await call('DELETE', '/api/admin/uploads', { names: [a, b].map((u) => u.split('/').pop()) });
    check('deleted uploads are gone', (await fetch(base + a)).status === 404 && fs.existsSync(path.join(APP, 'server.js')));
  } finally {
    child.kill();
  }
};

/* Standalone: `node tests/owner-tools.js` runs this suite on its own with a pass/fail summary. */
if (require.main === module) {
  let passed = 0; const failures = [];
  const check = (name, ok, info) => { if (ok) { passed++; console.log('  PASS  ' + name); } else { failures.push(name); console.error('  FAIL  ' + name, info ?? ''); } };
  module.exports(check).then(() => {
    console.log(`\n${passed} passed, ${failures.length} failed`);
    if (!passed) { console.error('no checks ran'); process.exitCode = 1; }
    if (failures.length) { console.log('failed: ' + failures.join(', ')); process.exitCode = 1; }
  }, (error) => { console.error('suite crashed:', error); process.exit(1); });
}
