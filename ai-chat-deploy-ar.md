# تشغيل ai-chat على Supabase (خطوات النشر)

الملف ده بيشرح إزاي تشغّل الـ edge function `ai-chat` وانت بتستخدمها من التطبيق.
السر (`APP_WEBHOOK_SECRET`) بيفضل على السيرفر بس — المتصفح مايشوفهوش أبداً.

---

## 1) خلي n8n متاح من الإنترنت (ngrok)

الـ edge function شغالة على السحابة، فمش شايفة `http://localhost:5678`.
لازم n8n يكون له رابط عام. الـ ngrok container اللي عندك هو الطريق:

```bash
# جوه كونتينر ngrok: وجّه الترافيك على بورت n8n
ngrok http 5678
```

هتلاقي رابط زي:

```
Forwarding  https://a1b2-c3d4.ngrok-free.app -> http://localhost:5678
```

خد الجزء الأول بس بدون أي مسار:

```
CORE_CHAT_URL=https://a1b2-c3d4.ngrok-free.app
```

المسار `/webhook/ai-core-chat` الـ function بتضيفه لوحدها.

> **مهم:** رابط ngrok المجاني بيتغير كل مرة الكونتينر يعيد التشغيل. لو اتغير،
> حدّث السر (خطوة 2) وأعد النشر مش لازم — بس السر الجديد كفاية. ولو عندك
> دومين ثابت على ngrok استخدمه وارتاح من الحكاية دي.

جرّب إن n8n شغال من بره قبل أي حاجة:

```bash
curl -i https://a1b2-c3d4.ngrok-free.app/healthz
```

---

## 2) حط السر والمتغيرات على Supabase

```bash
# السر المشترك بين الـ edge function وn8n (نفس القيمة اللي الـ workflow بيتحقق بيها)
supabase secrets set APP_WEBHOOK_SECRET="ضع-سر-طويل-عشوائي-هنا"

# عنوان n8n العام (بدون /webhook وبدون / في الآخر)
supabase secrets set CORE_CHAT_URL="https://a1b2-c3d4.ngrok-free.app"
```

اختياري — مهلة انتظار رد n8n بالمللي ثانية (الافتراضي 60000):

```bash
supabase secrets set AI_CHAT_TIMEOUT_MS=60000
```

تأكد إنهم اتسجلوا (المفاتيح تظهر، القيم لأ):

```bash
supabase secrets list
```

لتوليد سر قوي:

```bash
openssl rand -hex 32
```

---

## 3) انشر الـ function

```bash
supabase functions deploy ai-chat
```

سيب التحقق من الـ JWT شغال (ده الافتراضي). لو ناوي تشتغل محلي:

```bash
supabase functions serve ai-chat --env-file ./supabase/.env.local
```

بعد النشر افتح رابط الـ function في المتصفح (GET) — هيرجع لك حالة المتغيرات
من غير ما يكشف قيمها:

```json
{ "ok": true, "function": "ai-chat", "env": { "url": true, "secret": true, "public": true, "core_chat_url": true, "webhook_secret": true }, "timeout_ms": 60000 }
```

لو أي واحد `false`، يبقى السر ناقص — رجع لخطوة 2.

---

## 4) اختبر بـ curl

### أ) المنصة نفسها مباشرة (بتتأكد من n8n والتوقيع)

```bash
export CORE_CHAT_URL="https://a1b2-c3d4.ngrok-free.app"
export APP_WEBHOOK_SECRET="نفس-السر"
export UID_TEST="00000000-0000-0000-0000-000000000000"   # أي uuid للتجربة

RID=$(uuidgen | tr 'A-Z' 'a-z')
MSG="اختبار من الطرفية"

SIG=$(printf '%s' "$RID.$UID_TEST.$MSG" \
  | openssl dgst -sha256 -hmac "$APP_WEBHOOK_SECRET" -hex | awk '{print $NF}')

curl -sS -X POST "$CORE_CHAT_URL/webhook/ai-core-chat" \
  -H "Content-Type: application/json" \
  -H "x-internal-token: $APP_WEBHOOK_SECRET" \
  -H "x-app-signature: $SIG" \
  -H "ngrok-skip-browser-warning: true" \
  -d "{\"channel\":\"app\",\"user_id\":\"$UID_TEST\",\"conversation_id\":null,\"message\":\"$MSG\",\"request_id\":\"$RID\",\"locale\":\"ar\"}"
```

لو رجع `{"ok":true, ... "text": "..."}` يبقى n8n والتوقيع تمام.
لو رجع HTML بدل JSON يبقى ngrok لسه بيحط صفحة التحذير أو المسار غلط.

### ب) الـ edge function (اللي التطبيق بيستخدمها)

محتاج توكن مستخدم حقيقي — خده من التطبيق بعد تسجيل الدخول
(`supabase.auth.getSession()` ثم `session.access_token`):

```bash
export SUPABASE_URL="https://xxxx.supabase.co"
export PUBLISHABLE_KEY="sb_publishable_..."
export USER_ACCESS_TOKEN="eyJhbGciOi..."

curl -sS -X POST "$SUPABASE_URL/functions/v1/ai-chat" \
  -H "Authorization: Bearer $USER_ACCESS_TOKEN" \
  -H "apikey: $PUBLISHABLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"message":"ازيك، عرّفني بنفسك","locale":"ar"}'
```

الرد المتوقع:

```json
{ "ok": true, "conversation_id": "…", "message_id": "…", "provider": "…", "model": "…", "text": "…", "usage": { }, "fallback_used": false }
```

ابعت تاني بنفس `conversation_id` للتأكد إن المحادثة بتكمل:

```bash
curl -sS -X POST "$SUPABASE_URL/functions/v1/ai-chat" \
  -H "Authorization: Bearer $USER_ACCESS_TOKEN" \
  -H "apikey: $PUBLISHABLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"message":"كمل كلامك","conversation_id":"الصق-الـ-uuid-هنا","locale":"ar"}'
```

### ج) اختبارات الفشل (لازم كلها ترجع JSON واضح)

| الحالة | اللي تعمله | الرد المتوقع |
|---|---|---|
| بدون توكن | احذف هيدر Authorization | `401` و`error_type: "auth"` |
| رسالة فاضية | `{"message":"   "}` | `400` و`error_type: "validation"` |
| n8n مقفول | وقّف ngrok | `502` و`error_type: "network"` |
| n8n بطيء | `AI_CHAT_TIMEOUT_MS=5000` | `504` و`error_type: "timeout"` |
| سر غلط | غيّر `APP_WEBHOOK_SECRET` | خطأ من المنصة بيوضح رفض التوقيع |

---

## 5) استخدامه في التطبيق

```js
import { createClient } from "@supabase/supabase-js";
import { askAi, resetConversation } from "./ai-chat-client.js";

const supabase = createClient(SUPABASE_URL, PUBLISHABLE_KEY);
const reply = await askAi(supabase, "ازيك يا رفيقي؟");
console.log(reply.text);          // نص الرد
console.log(reply.conversationId); // محفوظ في localStorage تلقائياً لكل مستخدم

// لما المستخدم يطلب "محادثة جديدة"
resetConversation(user.id);
```

---

## ملاحظات مهمة

- **السر في مكان واحد:** `APP_WEBHOOK_SECRET` موجود في n8n وفي Supabase secrets بس.
  ممنوع يوصل للتطبيق أو لأي ملف بيتحمّل في المتصفح.
- **الهوية من الجلسة:** الـ function بتاخد `user_id` من التوكن المتحقق منه، مش من الـ body.
- **مسار واحد:** `CORE_CHAT_URL` هو أصل الرابط بس، والـ function بتضيف `/webhook/ai-core-chat`.
- **https إجباري:** الـ function بترفض أي `CORE_CHAT_URL` بـ `http` (ما عدا localhost للتجربة المحلية)
  لأن التوكن بيسافر في هيدر.
- **رابط ngrok متغير:** كل ما الكونتينر يعيد التشغيل، حدّث `CORE_CHAT_URL`.
- **الردود الفاشلة:** كل خطأ بيرجع بنفس الشكل `{ok:false, error, error_type, http_status, request_id}`
  و`request_id` بيسهل تتبعه في لوجز n8n.
