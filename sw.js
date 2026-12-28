// Coach Games service worker: keeps the whole app on the phone so it works with no connection.
// EVERY RELEASE BUMPS VERSION (and APP_VERSION in js/version.js to match; a test checks both).
// A new VERSION makes a new cache; the old one is deleted when the new worker takes over.
const VERSION = '2.0.1';
const CACHE = `coach-games-${VERSION}`;

// Every file the app needs, relative to this file. A test (tests/sw.test.mjs) fails when this
// list and the files in site/ do not match, so adding a file means adding it here too.
const FILES = [
  './',
  'index.html',
  'drills.html',
  'licenses.txt',
  'manifest.webmanifest',
  'css/app.css',
  'data/basketball.json',
  'data/football.json',
  'data/lessons-basketball.json',
  'data/lessons-football.json',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'js/answering.js',
  'js/app.js',
  'js/ball.js',
  'js/board.js',
  'js/court.js',
  'js/daily.js',
  'js/dom.js',
  'js/drawit.js',
  'js/drawscreen.js',
  'js/eyes.js',
  'js/eyescreen.js',
  'js/families.js',
  'js/geometry.js',
  'js/glossary.js',
  'js/harder.js',
  'js/labels.js',
  'js/lessons.js',
  'js/lessonscreen.js',
  'js/levels.js',
  'js/order.js',
  'js/progress.js',
  'js/rapid.js',
  'js/review.js',
  'js/scoring.js',
  'js/shuffle.js',
  'js/text.js',
  'js/update.js',
  'js/version.js',
];

self.addEventListener('install', (event) => {
  // A new version takes over by itself. The lesson page reloads when no lesson is open (coach-dynasty, src/main.js).
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('coach-games-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Cache first; anything not cached goes to the network. Only the app's own files are handled.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req))
  );
});
