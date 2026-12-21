const CACHE_NAME = 'animora-studio-v1.0.0';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/studio.css',
  './assets/icons/icon-192.svg',
  './assets/icons/icon-512.svg',
  './vendor/three/three.module.min.js',
  './vendor/three/jsm/controls/OrbitControls.js',
  './vendor/three/jsm/loaders/GLTFLoader.js',
  './vendor/three/jsm/exporters/GLTFExporter.js',
  './vendor/three/jsm/utils/SkeletonUtils.js',
  './vendor/three/jsm/utils/BufferGeometryUtils.js',
  './js/app.js',
  './js/core/db.js',
  './js/core/state.js',
  './js/core/utils.js',
  './js/engine/viewport3d.js',
  './js/engine/characterRig.js',
  './js/engine/animationEngine.js',
  './js/engine/environmentBuilder.js',
  './js/engine/cameraRig.js',
  './js/engine/lightingRig.js',
  './js/ai/scriptAnalyzer.js',
  './js/ai/scenePlanner.js',
  './js/ai/aiProviders.js',
  './js/audio/audioStudio.js',
  './js/studio/timeline.js',
  './js/export/segmentedRenderer.js',
  './js/export/exportManager.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(CORE_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    // External optional AI/API requests: network only, never fail offline core
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return response;
      }).catch(() => {
        if (req.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      });
    })
  );
});
