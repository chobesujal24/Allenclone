'use strict';
// Public shell only: never put a signed-in response, admin page or a student
// API response in the Cache API. User-saved notes live in per-profile storage.
const CACHE = 'allenc-shell-29';
const shell = [
  '/', '/css/shell.css', '/css/app.css', '/js/app.js', '/js/seed-data.js', '/js/catalog.js',
  '/js/native.js', '/js/study.js', '/js/shell.js', '/manifest.webmanifest',
  '/css/allie.css', '/css/screens.css', '/css/practice.css', '/css/motion.css', '/js/motion.js', '/js/practice.js', '/js/stories.js', '/js/allie-core.js', '/js/allie.js', '/js/screens.js',
  '/css/account.css', '/js/account-core.js', '/js/supabase-config.js', '/js/cloud.js', '/js/account.js', '/js/allen-sync.js', '/js/allen-adapter.js', '/js/result-core.js',
  ...['regular','medium','semibold','bold'].map(w => `/assets/fonts/plusjakartasans${w}.ttf`),
  ...['allie-avatar.png','missed.webp','refer-students.webp','refer-gift.webp','medal-1.webp','book-chemistry.webp','book-maths.webp','book-physics.webp','physics-track.webp','maths-graph.webp','chemistry-atom.webp','no-tests.webp'].map(f => `/assets/art/${f}`),
  '/js/vendor/lottie.min.js', ...['in_class_allie_thinking','allen_selected_dark','study_selected_dark','test_selected_dark','break_selected_dark','doubt_selected_v2_dark','doubt_selected_v2_light'].map(n => `/assets/lottie/${n}.json`),
  '/assets/img/icon-192.png', '/assets/img/allen-round.png', '/assets/img/actions.svg',
  '/assets/img/practice-target.svg', '/assets/img/squircle.svg',
];
self.addEventListener('install',event => event.waitUntil((async () => {
  await (await caches.open(CACHE)).addAll(shell);
  await self.skipWaiting();
})()));
self.addEventListener('activate',event => event.waitUntil((async () => {
  for (const k of await caches.keys()) if (/^allenc-(shell-|v)/.test(k) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== location.origin || req.method !== 'GET' || req.headers.has('Range')) return;
  if (!shell.includes(url.pathname) && !/^\/(?:assets\/|index\.html$)/.test(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok) await cache.put(req,res.clone()).catch(() => {});
      return res;
    } catch {
      return await cache.match(req) || (req.mode === 'navigate' && await cache.match('/')) || Response.error();
    }
  })());
});
