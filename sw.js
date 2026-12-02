const C = "jisr-v2";
const SHARE = "jisr-share";

self.addEventListener("install", e => {
  e.waitUntil(caches.open(C).then(c => c.addAll(["./", "./index.html", "./icon-192.png"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(k => Promise.all(k.filter(x => x !== C && x !== SHARE).map(x => caches.delete(x))))
      .then(() => self.clients.claim())
  );
});

// استقبال المشاركة من أندرويد: نحفظ الملفات مؤقتاً ثم نفتح التطبيق
async function handleShare(request) {
  try {
    const fd = await request.formData();
    const id = Date.now().toString(36);
    const cache = await caches.open(SHARE);
    const files = fd.getAll("files").filter(f => f && typeof f !== "string");
    for (let i = 0; i < files.length; i++) {
      await cache.put(
        `file-${id}-${i}`,
        new Response(files[i], { headers: { "x-name": encodeURIComponent(files[i].name || "file"), "Content-Type": files[i].type || "application/octet-stream" } })
      );
    }
    const parts = [];
    for (const k of ["title", "text", "url"]) {
      const v = fd.get(k);
      if (typeof v === "string" && v.trim() && !parts.some(p => p.includes(v.trim()))) parts.push(v.trim());
    }
    const text = parts.join("\n");
    await cache.put(`meta-${id}`, new Response(JSON.stringify({ n: files.length, text }), { headers: { "Content-Type": "application/json" } }));
    return Response.redirect(new URL("./index.html?share=" + id, self.registration.scope).href, 303);
  } catch (err) {
    return Response.redirect(new URL("./index.html", self.registration.scope).href, 303);
  }
}

self.addEventListener("fetch", e => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method === "POST" && u.origin === location.origin && u.pathname.endsWith("/share-target")) {
    e.respondWith(handleShare(r));
    return;
  }
  if (r.method !== "GET" || u.origin !== location.origin) return; // لا نلمس طلبات Supabase
  // صفحة الفتح بعد المشاركة (index.html?share=...): لا تُحفظ بالذاكرة حتى لا تتراكم نسخ
  if (u.searchParams.has("share")) {
    e.respondWith(fetch(r).catch(() => caches.match("./index.html")));
    return;
  }
  e.respondWith(
    fetch(r)
      .then(res => { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); return res; })
      .catch(() => caches.match(r))
  );
});
