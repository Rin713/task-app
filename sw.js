// ネットがないときのために、アプリのファイルを保存しておく
const CACHE = "task-app-v2";
const SDK = "https://www.gstatic.com/firebasejs/10.14.1/";
const FILES = ["./", "index.html", "style.css", "app.js", "manifest.json", "icon-192.png",
  SDK + "firebase-app-compat.js", SDK + "firebase-auth-compat.js", SDK + "firebase-firestore-compat.js"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
});

// まずネットから最新を取り、だめなら保存した分を使う
self.addEventListener("fetch", e => {
  const url = e.request.url;
  if (e.request.method !== "GET" || !(url.startsWith(self.registration.scope) || url.startsWith(SDK))) return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
      }
      return res;
    }).catch(() => caches.match(e.request).then(r => r || Response.error()))
  );
});
