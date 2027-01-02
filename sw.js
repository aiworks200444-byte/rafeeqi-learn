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
   الكاش القديم يتمسح.

   نسخة v4: الصوت والفيديو وطلبات Range والمزامنة وخدمات api.*
   بتعدي مباشرة من غير ما الـSW يعترضها أصلًا. اعتراض طلبات
   MP3 الجزئية ومحاولة حفظ ردود 206 كان بيعطّل تشغيل القرآن
   على iOS Safari، وكاش طلبات المزامنة كان ممكن يأخر إضافات
   البوت وMCP. سور القرآن المحفوظة أوفلاين بتتخزن من كود
   التطبيق نفسه في كاش منفصل، والـSW ما بيمسحوش عند التحديث.

   نسخة v6: معالجات Web Push (push/notificationclick/
   pushsubscriptionchange) اتدمجت هنا في مصدر assets/ نفسه،
   فنسخة النشر اللي بتتنسخ لجذر الموقع تبقى كاملة: إشعارات
   التلفون توصل وتظهر والتطبيق مقفول، والضغط عليها يفتح
   القسم الصح. رقم الكاش اترفع عشان الأجهزة المثبتة تنضّف
   الكاش القديم وتاخد النسخة دي عند أول فتحة بالنت.

   نسخة v7: طلبات Firebase Analytics (مكتبات gstatic وgtag
   وأحداث القياس) بتعدي مباشرة من غير ما الـSW يعترضها ولا
   يحفظها في الكاش، فالأحداث توصل زي ما هي، ولو أوفلاين
   المكتبة ما تحملش والتطبيق يكمل عادي من النسخة المحفوظة.

   نسخة v9: طلبات Firebase AI Logic وApp Check وreCAPTCHA
   Enterprise (خيار الردود العامة في الشات) بتعدي مباشرة برضه:
   التوكنات والردود ما ينفعش تتخزن في الكاش ولا تتأخر. */
"use strict";

var CACHE = "rafeeqi-offline-v12";
var QURAN_CACHE = "rafeeqi-quran-audio-v1";
var GUIDE_CACHE = "rafeeqi-guide-video-v1";
var SCOPE = self.registration.scope;
/* لو الملف اتسجل من assets/ فجذر التطبيق هو اللي فوقه */
var BASE = /\/assets\/$/.test(SCOPE) ? SCOPE.replace(/assets\/$/, "") : SCOPE;
/* أيقونة الإشعارات مضمّنة: assets/ مش موجودة على GitHub Pages
   (النشر index.html وsw.js بس) فمسار assets/icon-192.png كان 404. */
var APP_ICON = "data:image/png;base64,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";

/* نسخة v8: ملفات assets/ اتشالت من قائمة الحفظ المسبق — على
   GitHub Pages النشر بيحط index.html وsw.js في الجذر وملفات
   assets/ مش موجودة هناك، فطلبها كان بيرد 404 في الكونسول عند
   كل تثبيت. الصفحة نفسها بتتحفظ هنا، وأي ملف أصول يظهر فعلًا
   على السيرفر ويتطلب من الصفحة بيتحفظ وقتها بـstaleWhileRevalidate
   زي باقي الملفات، فالأوف لاين ما خسرش حاجة كانت شغالة. */
var SHELL = [
  BASE,
  BASE + "index.html"
];

/* حاجات من بره الموقع التطبيق بيستخدمها: الخطوط، سكربت تيليجرام،
   ومكتبات QR وjsQR وPDF. بتتحفظ من أول مرة، فالأوف لاين يبقى
   شكله وأدواته زي الأون لاين بالظبط. ملفات الخطوط نفسها
   وصفحات المصحف اللي اتفتحت بتتحفظ أول ما تتطلب بالنت. */
var EXTERNAL = [
  "https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Rubik:wght@500;700&display=swap",
  "https://telegram.org/js/telegram-web-app.js",
  "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js",
  "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js"
];

function cacheable(res) {
  if (!res || (res.status !== 200 && res.type !== "opaque")) return false;
  var type = "";
  try { type = (res.headers.get("content-type") || "").toLowerCase(); }
  catch (e) { /* رد opaque من غير هيدرز مقروءة */ }
  return type.indexOf("audio/") !== 0 && type.indexOf("video/") !== 0;
}

function hostIs(hostname, domain) {
  return hostname === domain || hostname.endsWith("." + domain);
}

/* طلبات ما ينفعش الـSW يلمسها أصلًا: الصوت والفيديو وRange
   وخدمات المزامنة والـAPI الحية. بنرجع من غير respondWith
   فالمتصفح يتعامل معاها مباشرة زي ما مفيش SW. */
function shouldBypass(req, url) {
  if (req.method !== "GET") return true;
  if (!/^https?:$/.test(url.protocol)) return true;
  if (req.headers.get("range")) return true;
  if (req.destination === "audio" || req.destination === "video")
    return true;
  if (/\.(?:mp3|m4a|wav|ogg|oga|opus|flac|aac|mp4|m4v|webm|mov|mkv)$/i
      .test(url.pathname))
    return true;
  var host = url.hostname.toLowerCase();
  if (host.indexOf("api.") === 0) return true;
  return hostIs(host, "mp3quran.net") ||
    hostIs(host, "archive.org") ||
    hostIs(host, "islamic.network") ||
    hostIs(host, "supabase.co") ||
    host === "firebasevertexai.googleapis.com" ||
    host === "firebaseappcheck.googleapis.com" ||
    (host === "www.google.com" &&
      url.pathname.indexOf("/recaptcha/") === 0) ||
    host === "www.gstatic.com" ||
    hostIs(host, "googletagmanager.com") ||
    hostIs(host, "google-analytics.com") ||
    hostIs(host, "analytics.google.com");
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
        /* كاش سور القرآن المحفوظة أوفلاين ملك التطبيق، ما يتمسحش
           مع تحديث نسخة كاش الصفحة والمكتبات */
        return key === CACHE || key === QURAN_CACHE ||
          key === GUIDE_CACHE ||
          key.indexOf("rafeeqi-quran-") === 0 ||
          key.indexOf("rafeeqi-guide-") === 0
          ? null : caches.delete(key);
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
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (shouldBypass(req, url)) return;
  if (req.mode === "navigate") {
    event.respondWith(navigation(req, event));
  } else {
    event.respondWith(staleWhileRevalidate(req, event));
  }
});

/* Web Push: إشعارات التلفون الحقيقية حتى والتطبيق مقفول.
   البوت يبعت payload JSON {title, body, target, tag, icon?} — icon صورة المرسل لو موجودة (أندرويد/متصفح؛ آيفون بياخد أيقونة التطبيق المثبّت) مشفرًا بمعيار
   Web Push، والمتصفح يفك تشفيره ويسلمه هنا. الضغط يفتح القسم الصح
   عن طريق ?go= اللي التطبيق بيقرأه أصلًا. */
/* شارة الأيقونة مع إشعارات البوت: لو الحمولة فيها عدد (badgeCount/unread)
   نستخدمه زي ما هو (0 يمسح)، ولو مفيش عدد — البوت الحالي ما بيبعتش عدد —
   نحط علامة بس من غير رقم مخترع. الصفحة نفسها بتصحح الرقم من إشعارات
   رفقة غير المقروءة أول ما تتفتح/تتزامن، والضغط على الإشعار يمسحها. */
function applyPushBadge(data) {
  try {
    var raw = data && (data.badgeCount != null ? data.badgeCount : data.unread);
    var p = null;
    if (raw != null && isFinite(Number(raw))) {
      var n = Math.max(0, Number(raw));
      p = n > 0 ? (navigator.setAppBadge && navigator.setAppBadge(n))
        : (navigator.clearAppBadge ? navigator.clearAppBadge()
          : (navigator.setAppBadge && navigator.setAppBadge(0)));
    } else if (navigator.setAppBadge) {
      p = navigator.setAppBadge();
    }
    return Promise.resolve(p).catch(function () {});
  } catch (e) { return Promise.resolve(); }
}
function clearPushBadge() {
  try {
    var p = navigator.clearAppBadge ? navigator.clearAppBadge()
      : (navigator.setAppBadge && navigator.setAppBadge(0));
    return Promise.resolve(p).catch(function () {});
  } catch (e) { return Promise.resolve(); }
}

self.addEventListener("push", function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {
    try { data = { body: event.data ? event.data.text() : "" }; } catch (e2) {}
  }
  var title = data.title || "My companion♥️";
  var target = data.target || "home";
  var url = BASE + "?go=" + encodeURIComponent(target);
  event.waitUntil(Promise.all([applyPushBadge(data),
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: (typeof data.icon === "string" && /^(data:image\/|https:\/\/)/.test(data.icon)) ? data.icon : APP_ICON,
      badge: APP_ICON,
      tag: data.tag || ("rafeeqi-" + target),
      renotify: true,
      requireInteraction: !!data.call,
      vibrate: data.call ? [300, 150, 300, 150, 300] : [80, 40, 80],
      dir: "rtl",
      lang: "ar",
      data: { url: url, target: target }
    })])
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(clearPushBadge());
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
