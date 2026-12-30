/* Pure result rules shared by the editor, sync adapters, and regression tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AllenResults = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const number = v => { const n = typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
  const copy = v => JSON.parse(JSON.stringify(v));
  const time = v => Date.parse(v || '') || 0;

  function cleanEvidence(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const bins = new Map();
    for (const row of (Array.isArray(raw.buckets) ? raw.buckets : []).slice(0, 200000)) {
      const score = number(row.score), count = number(row.count);
      if (score === null || !Number.isSafeInteger(count) || count < 1) continue;
      bins.set(score, (bins.get(score) || 0) + count);
    }
    const buckets = [...bins].map(([score, count]) => ({ score, count })).sort((a, b) => b.score - a.score);
    const observed = buckets.reduce((n, b) => n + b.count, 0);
    const total = number(raw.total);
    return {
      label: String(raw.label || 'Test Rank').slice(0, 40),
      testId: String(raw.testId || '').slice(0, 100),
      total: total && Number.isSafeInteger(total) && total > 0 ? total : observed,
      complete: raw.complete === true && observed > 0 && observed === total,
      includesSelf: raw.includesSelf === true,
      originalScore: number(raw.originalScore),
      source: ['allen', 'imported'].includes(raw.source) ? raw.source : 'imported',
      fetchedAt: String(raw.fetchedAt || '').slice(0, 40),
      buckets,
    };
  }

  function calculate(score, input) {
    const value = number(score), e = cleanEvidence(input);
    const missing = reason => ({ available: false, reason, rank: null, percentile: null });
    if (value === null) return missing('Enter valid marks.');
    if (!e || !e.buckets.length) return missing('No score distribution is available for this test.');
    if (!e.complete) return missing('The API supplied only part of this cohort. An accurate rank cannot be calculated.');
    if (e.includesSelf && e.originalScore === null) return missing('Your original score is needed to replace your entry without counting you twice.');
    const peers = e.buckets.map(b => ({ ...b }));
    if (e.includesSelf) {
      const own = peers.find(b => b.score === e.originalScore);
      if (!own || own.count < 1) return missing('Your original score is absent from the supplied cohort.');
      own.count -= 1;
    }
    const total = e.total + (e.includesSelf ? 0 : 1);
    const above = peers.reduce((n, b) => n + (b.score > value ? b.count : 0), 0);
    const tied = peers.reduce((n, b) => n + (b.score === value ? b.count : 0), 0);
    return {
      available: true,
      rank: above + 1,
      rankEnd: above + tied + 1,
      total,
      percentile: Number((100 * (total - above) / total).toFixed(7)),
      tied: tied + 1,
      basis: 'complete-cohort',
      source: e.source,
      label: e.label,
      note: tied ? `Positions ${above + 1}-${above + tied + 1} share these marks. Official tie-break rules may change the final order.` : 'Position calculated from the complete supplied cohort; not an official reissued result.',
    };
  }

  function apply(test, supplied) {
    if (test.rankingMode !== 'cohort') return test;
    const allEvidence = Array.isArray(supplied) ? supplied : test.rankEvidence || [];
    const evidence = allEvidence.filter(e => !e.testId || e.testId === (test.sourceId || test.id));
    const results = evidence.map(e => ({ e, result: calculate(test.score, e) }));
    const valid = results.filter(x => x.result.available);
    if (!valid.length) {
      test.ranks = [];
      test.rankStatus = 'calculating';
      test.rankMessage = 'Rank unavailable for these marks';
      test.rankNote = results[0]?.result.reason || (allEvidence.length && !evidence.length ? 'The supplied cohort belongs to a different test. Your marks are saved.' : 'A complete score distribution for this test is needed. Your marks are saved.');
      test.ranking = { available: false, reason: test.rankNote };
      return test;
    }
    test.ranks = valid.map(({ e, result: r }) => ({
      label: e.label, rank: r.rank, total: r.total, percentile: String(r.percentile),
      rankEnd: r.rankEnd, basis: 'cohort',
    }));
    test.rankStatus = 'published';
    test.rankMessage = '';
    test.rankNote = valid[0].result.note;
    test.ranking = valid[0].result;
    const you = test.leaderboard?.find(row => row.isYou);
    if (you) { you.score = test.score; you.rank = test.ranks[0].rank; }
    return test;
  }

  function markEdited(test, at = new Date().toISOString()) {
    test.localEdited = true;
    // Editing a known copy must stay possible even if another device's clock was ahead.
    test.editedAt = new Date(Math.max(time(at) || Date.now(), time(test.editedAt) + 1, time(test.syncResetAt) + 1)).toISOString();
    test.editRevision = (Number(test.editRevision) || 0) + 1;
    return test;
  }

  // A stale API copy must never defeat a manual override during a Supabase conflict.
  function protectedWinner(base, local, remote) {
    if (!local || !remote || local.id !== remote.id || !('score' in local) || !('score' in remote)) return null;
    if (!(local.sourceId || remote.sourceId || local.localEdited || remote.localEdited)) return null;
    const lp = local.localEdited === true, rp = remote.localEdited === true;
    if (lp !== rp) {
      const edited = lp ? local : remote, other = lp ? remote : local;
      if (time(other.syncResetAt) > time(edited.editedAt)) return copy(other);
      return copy(edited);
    }
    if (lp && rp && local.editedAt !== remote.editedAt) {
      return copy(time(local.editedAt) >= time(remote.editedAt) ? local : remote);
    }
    return null;
  }

  return { number, cleanEvidence, calculate, apply, markEdited, protectedWinner };
});