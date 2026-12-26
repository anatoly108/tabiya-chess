// Keeps the whole app on the phone, so that it opens without the Mac and without the internet.
// The server fills in the version and the files.
const VERSION = '%VERSION%';
const FILES = ['%FILES%'];
const NAME = `tabiya-${VERSION}`;

addEventListener('install', (event) => {
  // All of them or none: with one missing, the version before stays.
  event.waitUntil(caches.open(NAME).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
});

addEventListener('activate', (event) => {
  const old = async () => {
    for (const name of await caches.keys()) if (name !== NAME) await caches.delete(name);
    await clients.claim();
  };
  event.waitUntil(old());
});

// A new version waits until the app says that nobody is in the middle of something.
addEventListener('message', ({ data }) => {
  if (data === 'now') void skipWaiting();
});

addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname, search } = new URL(request.url);
  if (request.method !== 'GET' || origin !== location.origin || pathname.startsWith('/api/') || pathname === '/sw.js') return;
  // With a code in it, it is for connecting a phone, and only the Mac can write that one.
  if (pathname === '/manifest.webmanifest' && search) return;
  const answer = async () => {
    const cache = await caches.open(NAME);
    // Every page of the app is the same file.
    return (await cache.match(request.mode === 'navigate' ? '/' : pathname, { ignoreVary: true })) ?? fetch(request);
  };
  event.respondWith(answer());
});
