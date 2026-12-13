/* 只做一件事：让页面本身（HTML）永远走网络，绕过 GitHub Pages 的 10 分钟缓存。
   静态资源（图标、脚本）仍交给浏览器正常缓存，不影响速度。 */
const HTML_CACHE = 'ipa-html-v1';

self.addEventListener('install', e => { e.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode !== 'navigate') return;

  e.respondWith((async () => {
    try {
      const fresh = await fetch(req, { cache: 'no-store' });
      if (fresh && fresh.ok) {
        const c = await caches.open(HTML_CACHE);
        c.put(req, fresh.clone()).catch(() => {});
      }
      return fresh;
    } catch (err) {
      /* 断网时退回上次存下的页面，别给用户看白屏 */
      const c = await caches.open(HTML_CACHE);
      const hit = await c.match(req, { ignoreSearch: true });
      return hit || Response.error();
    }
  })());
});
