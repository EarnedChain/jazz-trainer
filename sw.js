// Service worker: offline app shell + data. YouTube, Apple Music previews and every other cross-origin request always go to the network (never cached).
const VERSION = 'jt-v13';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/music.js', 'js/audio.js', 'js/keyboard.js', 'js/srs.js', 'js/ui.js', 'js/importers.js', 'js/yt.js', 'js/apple.js', 'js/titles.js', 'js/feedback.js', 'js/distractors.js', 'js/pool.js',
  'js/view-chords.js', 'js/view-scales.js', 'js/view-standards.js', 'js/view-stats.js',
  'data/jazz1460.json', 'data/standards-pd.json', 'data/clips.json', 'data/apple.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon-maskable-512.png',
  'audio/piano/C2.mp3', 'audio/piano/Ds2.mp3', 'audio/piano/Fs2.mp3', 'audio/piano/A2.mp3', 'audio/piano/C3.mp3', 'audio/piano/Ds3.mp3', 'audio/piano/Fs3.mp3', 'audio/piano/A3.mp3', 'audio/piano/C4.mp3', 'audio/piano/Ds4.mp3', 'audio/piano/Fs4.mp3', 'audio/piano/A4.mp3', 'audio/piano/C5.mp3', 'audio/piano/Ds5.mp3', 'audio/piano/Fs5.mp3', 'audio/piano/A5.mp3', 'audio/piano/C6.mp3',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // YouTube etc: network only
  // stale-while-revalidate
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
