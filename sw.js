/*
 * 서비스 워커: 인터넷이 끊겨도 화면 틀이 열리도록 파일을 기기에 보관합니다.
 * 인터넷이 되면 항상 새 파일을 먼저 받아 오므로, 수정 사항은 바로 반영됩니다.
 * 구글 시트 요청은 건드리지 않습니다.
 */
var CACHE = 'uid-shell-v1';
var SHELL = ['./', 'assets/app.css', 'assets/themes.css', 'assets/app.js', 'assets/config.js', 'assets/places.js', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).catch(function () {}));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        return hit || (req.mode === 'navigate' ? caches.match('./') : Response.error());
      });
    })
  );
});
