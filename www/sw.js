const CACHE_NAME = 'vr-smarthub-v7';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/config.js',
  './js/storage.js',
  './js/themes.js',
  './js/clock-weather.js',
  './js/tts.js',
  './js/speech.js',
  './js/groq.js',
  './js/camera.js',
  './js/webrtc-monitor.js',
  './js/alexa-bridge.js',
  './js/alexa-rtc-bridge.js',
  './js/timers.js',
  './js/pin-lock.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url;
  // Never cache external APIs, WebRTC signaling, or webhooks
  if (
    event.request.method !== 'GET' ||
    url.includes('api.groq.com') ||
    url.includes('open-meteo.com') ||
    url.includes('peerjs') ||
    url.includes('voicemonkey') ||
    url.includes('ifttt')
  ) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      return (
        cached ||
        fetch(event.request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        }).catch(() => cached)
      );
    })
  );
});
