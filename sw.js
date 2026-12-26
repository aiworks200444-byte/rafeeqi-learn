/* My companion♥️ — Service Worker للأوف لاين والتحديث التلقائي
   التطبيق يتفتح مرة واحدة بالنت (تسجيل الدخول والربط بالبوت)،
   وفي الفتحة دي بيتحفظ كله على الجهاز. بعدها الأيقونة المثبتة
   تفتحه ويشتغل أوف لاين بالكامل من غير نت خالص: الصفحة نفسها،
   الأيقونات، إعلان لافيرا، الخطوط، ومكتبات QR وتيليجرام اللي
   بتتحمل عند الحاجة. تسجيل الدخول نفسه محفوظ على الجهاز، فمش
   بيطلب دخول تاني أوف لاين ولا أون لاين.

   التحديث من غير حذف الأيقونة ولا إعادة تثبيت:
   - التنقّل network-first مع تجاوز كاش HTTP (no-cache): وانت متصل
     بالنت كل فتحة تجيب أحدث نسخة منشورة وتحفظها مكان القديمة.
   - لو النت علّق أكتر من ٤ ثواني تفتح النسخة المحفوظة على طول،
     ولو وصلت نسخة أحدث في الخلفية بنبلّغ الصفحة فتتحدث لوحدها.
   - من غير نت تفتح آخر نسخة محفوظة، فالتطبيق شغال أوف لاين.
   - ملف الـSW نفسه الصفحة بتسجّله بـupdateViaCache:"none" وبتطلب
     فحص تحديثه عند كل فتحة ورجوع النت، والجديد بيشتغل فورًا
     (skipWaiting + clients.claim) من غير ما يستنى قفل التطبيق.

   ملحوظة نشر مهمة: الملف ده لازم يكون في جذر الموقع جنب index.html
   (يعني على GitHub Pages يتنسخ sw.js في جذر الريبو)، لأن المتصفح
   ما بيخليش Service Worker يتحكم في صفحات بره مجلده. النسخة اللي
   في assets/ دي هي المصدر اللي بيتنسخ منه عند كل نشر — لو اتغيّر
   الملف هنا لازم النسخة اللي في الجذر تتغيّر معاه، وإلا الأجهزة
   المثبتة هتفضل على الـSW القديم (الصفحة نفسها برضه هتتحدث لأن
   التنقّل network-first).

   عند كل نشر فيه تغيير في قائمة الحفظ، غيّر رقم النسخة تحت عشان
   الكاش القديم يتمسح. */
"use strict";

var CACHE = "rafeeqi-offline-v5";
var SCOPE = self.registration.scope;
/* لو الملف اتسجل من assets/ فجذر التطبيق هو اللي فوقه */
var BASE = /\/assets\/$/.test(SCOPE) ? SCOPE.replace(/assets\/$/, "") : SCOPE;

var SHELL = [
  BASE,
  BASE + "index.html",
  BASE + "assets/manifest.webmanifest",
  BASE + "assets/icon-180.png",
  BASE + "assets/icon-192.png",
  BASE + "assets/icon-512.png",
  BASE + "assets/icon-maskable-512.png",
  BASE + "assets/lavera-ad-ar.webp",
  BASE + "assets/lavera-ad-en.webp"
];

/* حاجات من بره الموقع التطبيق بيستخدمها: الخطوط، سكربت تيليجرام،
   ومكتبة QR. بتتحفظ من أول مرة، فالأوف لاين يبقى شكله وأدواته
   زي الأون لاين بالظبط. */
var EXTERNAL = [
  "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Rubik:wght@500;700&display=swap",
  "https://telegram.org/js/telegram-web-app.js",
  "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"
];

function cacheable(res) {
  return res && (res.status === 200 || res.type === "opaque");
}

/* بصمة النسخة من هيدرز السيرفر، عشان نعرف إن اللي وصل في الخلفية
   أحدث من المحفوظ فعلًا قبل ما نبلّغ الصفحة بالتحديث */
function fingerprint(res) {
  if (!res || !res.headers) return "";
  return (res.headers.get("etag") || "") + "|" +
         (res.headers.get("last-modified") || "") + "|" +
         (res.headers.get("content-length") || "");
}

function notifyClients(message) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true })
    .then(function (clients) {
      clients.forEach(function (client) { client.postMessage(message); });
    }).catch(function () { /* مفيش صفحة مفتوحة تبلّغها */ });
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      var jobs = SHELL.map(function (url) {
        /* no-cache: النسخة المحفوظة تبقى أحدث نسخة منشورة، مش نسخة
           قديمة من كاش HTTP بتاع المتصفح */
        return cache.add(new Request(url, { cache: "no-cache" }))
          .catch(function () { /* عنصر ناقص ما يوقفش الباقي */ });
      });
      EXTERNAL.forEach(function (url) {
        jobs.push(
          fetch(url, { mode: "no-cors" }).then(function (res) {
            if (cacheable(res)) return cache.put(url, res);
          }).catch(function () { /* هتتحفظ أول مرة تتطلب بالنت */ })
        );
      });
      return Promise.all(jobs);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* الصفحة تقدر تطلب تفعيل النسخة الجديدة فورًا لو لقت واحدة مستنية */
self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

/* التنقّل: بالنت أحدث نسخة (وتتحفظ)، ومن غير نت أو لو النت علّق
   أكتر من ٤ ثواني تفتح النسخة المحفوظة على طول. لو النت وصل بعد
   ما فتحنا المحفوظة وجاب نسخة أحدث، بنحفظها ونبلّغ الصفحة عشان
   تتحدث لوحدها من غير ما المستخدم يقفل ويفتح ولا يعيد التثبيت. */
function navigation(req, event) {
  return caches.open(CACHE).then(function (cache) {
    var servedFromCache = false;
    var network = fetch(req, { cache: "no-cache" }).then(function (res) {
      if (cacheable(res)) {
        var fresh = fingerprint(res);
        return cache.match(BASE + "index.html").then(function (old) {
          var changed = !old || fingerprint(old) !== fresh;
          return Promise.all([
            cache.put(BASE + "index.html", res.clone()),
            cache.put(BASE, res.clone())
          ]).then(function () {
            if (servedFromCache && changed) {
              return notifyClients({ type: "rafeeqi-update-ready" });
            }
          });
        }).then(function () { return res; });
      }
      return res;
    });
    /* التحديث في الخلفية يكمل حتى لو الصفحة فتحت من الكاش */
    if (event && event.waitUntil) event.waitUntil(network.catch(function () { return null; }));
    var timeout = new Promise(function (resolve) {
      setTimeout(function () { resolve(null); }, 4000);
    });
    return Promise.race([network.catch(function () { return null; }), timeout])
      .then(function (res) {
        if (res) return res;
        servedFromCache = true;
        return cache.match(BASE + "index.html")
          .then(function (hit) { return hit || cache.match(BASE); })
          .then(function (hit) {
            return hit || cache.match(req, { ignoreSearch: true });
          })
          .then(function (hit) { return hit || network; });
      });
  });
}

/* ملفات الموقع والخطوط والمكتبات الخارجية: المحفوظ يتعرض فورًا
   (فالأوف لاين سريع)، والتحديث يتجاب ويتحفظ في الخلفية، فالفتحة
   اللي بعدها تبقى على أحدث نسخة. اللي مش محفوظ أصلًا يتجاب بالنت
   ويتحفظ، كده مكتبات PDF وماسح QR بيشتغلوا أوف لاين بعد أول استخدام. */
function staleWhileRevalidate(req, event) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (hit) {
      var network = fetch(req, { cache: "no-cache" }).then(function (res) {
        if (cacheable(res)) return cache.put(req, res.clone()).then(function () { return res; });
        return res;
      }).catch(function () { return hit; });
      if (event && event.waitUntil) event.waitUntil(network.catch(function () { return null; }));
      return hit || network;
    });
  });
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (!/^https?:$/.test(url.protocol)) return;
  /* طلبات جزئية (Range) بتاعة ملفات PDF ما بتتحفظش في الكاش */
  if (req.headers.get("range")) return;
  /* الصوت والفيديو ما يعدوش على الـSW خالص: اعتراض طلبات MP3
     وكاش ردود 206 بيكسر تشغيل التلاوة على iOS Safari */
  if (req.destination === "audio" || req.destination === "video") return;
  if (/\.(mp3|m4a|aac|wav|ogg|opus|mp4|webm)(\?|$)/i.test(url.pathname)) return;
  if (/mp3quran\.net$|archive\.org$|islamic\.network$/.test(url.hostname)) return;
  /* الترجمة خدمة حية، ما تتحفظش ولا تتعرض قديمة */
  if (url.hostname === "api.mymemory.translated.net") return;
  /* المزامنة وخدمات API حية: ما تتكاشش ولا تتعرض قديمة أبدًا،
     وإلا إضافات البوت/MCP تتأخر أو تختفي */
  if (/\.supabase\.co$/.test(url.hostname)) return;
  if (/^api\./.test(url.hostname)) return;
  if (req.mode === "navigate") {
    event.respondWith(navigation(req, event));
  } else {
    event.respondWith(staleWhileRevalidate(req, event));
  }
});

/* Web Push: إشعارات التلفون الحقيقية حتى والتطبيق مقفول.
   البوت يبعت payload JSON {title, body, target, tag} مشفرًا بمعيار
   Web Push، والمتصفح يفك تشفيره ويسلمه هنا. الضغط يفتح القسم الصح
   عن طريق ?go= اللي التطبيق بيقرأه أصلًا. */
self.addEventListener("push", function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {
    try { data = { body: event.data ? event.data.text() : "" }; } catch (e2) {}
  }
  var title = data.title || "My companion♥️";
  var target = data.target || "home";
  var url = BASE + "?go=" + encodeURIComponent(target);
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: BASE + "assets/icon-192.png",
      badge: BASE + "assets/icon-192.png",
      tag: data.tag || ("rafeeqi-" + target),
      renotify: true,
      dir: "rtl",
      lang: "ar",
      data: { url: url, target: target }
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var url = (event.notification.data && event.notification.data.url) || BASE;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then(function (clients) {
        for (var i = 0; i < clients.length; i++) {
          var client = clients[i];
          if (client.url.indexOf(BASE) === 0 && "focus" in client) {
            if ("navigate" in client) {
              return client.navigate(url).then(function (c) {
                return (c || client).focus();
              }).catch(function () { return client.focus(); });
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(url);
      })
  );
});

/* لو المتصفح بدّل الاشتراك (pushsubscriptionchange) نبلّغ الصفحات
   المفتوحة عشان تعيد الاشتراك وتحدّث صف mc1push؛ ولو مافيش صفحة
   مفتوحة، الفتحة الجاية هتحدّثه لأن التطبيق يفحص الاشتراك عند الفتح. */
self.addEventListener("pushsubscriptionchange", function (event) {
  event.waitUntil(notifyClients({ type: "rafeeqi-push-changed" }));
});
