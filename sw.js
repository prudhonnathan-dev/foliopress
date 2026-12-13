/**
 * FolioPress — Service Worker (Stratégie Cache-First pour l'App Shell)
 * Permet l'installation PWA sur tablette BOOX et le fonctionnement 100 % hors-ligne.
 */

const CACHE_NAME = 'foliopress-shell-v3';

// Fichiers locaux de l'interface (chemins relatifs compatibles GitHub Pages sous-dossier)
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
  './css/tokens.css',
  './css/layout.css',
  './css/reader.css',
  './css/views.css',
  './css/print.css',
  './js/app.js',
  './js/state.js',
  './js/db.js',
  './js/tokenizer.js',
  './js/paginator.js',
  './js/readability.js',
  './js/translator.js',
  './js/exporter.js',
  './js/samples.js',
  './js/ui/library.js',
  './js/ui/reader.js',
  './js/ui/importer.js',
  './js/ui/vocabulary.js',
  './js/ui/settings.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(
        APP_SHELL_ASSETS.map((url) => new Request(url, { cache: 'reload' }))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Ne jamais intercepter les méthodes non-GET (ex. POST Gemini / OpenAI)
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Ne pas mettre en cache les requêtes externes (APIs de traduction, flux RSS, proxy CORS)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Stratégie Cache-First avec mise à jour silencieuse en cas d'absence du cache
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(() => {
          // Secours sur index.html pour les navigations hors-ligne
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Ressource indisponible hors connexion.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        });
    })
  );
});
