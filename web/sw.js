// Service worker : met l'application en cache pour fonctionner sans réseau.
// Incrémenter CACHE à chaque déploiement pour forcer la mise à jour.
const CACHE = 'audit-eaje-v7';
const ASSETS = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/db.js', 'js/photos.js', 'js/util.js', 'js/stats.js', 'js/report.js', 'js/protocoles.js', 'js/quiz.js', 'js/grille.js', 'js/editeur.js', 'js/biblio.js',
  'vendor/pdfmake/pdfmake.min.js', 'vendor/pdfmake/vfs_fonts.js',
  'data/grille-cnaf-v1.json', 'data/liste-criteres-v1.json',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache d'abord pour les fichiers de l'app ; réseau pour le reste (futurs appels IA).
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request))
  );
});
