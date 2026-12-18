# التزكية والأخلاق (الآداب الشرعية) — Tazkiyah & Akhlaq Studio

تطبيق ويب تقدمي (PWA) عربي تفاعلي هادئ (`dir="rtl"`) لتعلم **علم التزكية وأعمال القلوب والآداب الشرعية والأخلاق الإسلامية** على منهج أهل السنة والجماعة، ضمن مشاريع منظمة **Anubisland**.

## المزايا الرئيسية
- **تصميم هادئ ومريح للعين:** تدرجات لونية متناسقة في الترويسة وشريط التنقل وخلفية التطبيق، مع بطاقات باستيل ناعمة مرمّزة بالألوان ووضع ليلي مريح.
- **الأركان الأربعة للتزكية والأخلاق:**
  1. أعمال القلوب وتزكية النفس
  2. الآداب الشرعية
  3. الأخلاق في التعامل مع الله والناس
  4. التطبيق العملي ومحاسبة النفس
- **مرآة القلب والخلق:** اختيار الحالة القلبية الحالية وعرض الجذر العلمي والدليل من الكتاب والسنة وكلام أهل العلم وخطوة تطبيقية يسيرة مع حفظ تأملات شخصية محلياً.
- **بوصلة المواقف والآداب:** 6 مواقف يومية تفاعلية توضح الاستجابة الراقية والمنزلقات الخفية مع القاعدة الأدبية والمصدر.
- **محاسبة النفس اليومية:** 5 وقفات يومية ودفتر تأملات خاص محفوظ محلياً (`localStorage`).
- **جاهز للتثبيت والعمل دون إنترنت (PWA):** مزود بملف `manifest.json` و`sw.js` وأيقونات `152x152` و`192x192` و`512x512` وشعار الترويسة `header-logo.png`.

## النشر على GitHub Pages
المشروع مبني بالكامل بمسارات نسبية نظيفة (`./`) ويحوي `.nojekyll` ليعمل مباشرة على GitHub Pages دون أي خطوات بناء.

## Hosting

Also served at https://tazkiyah.elwazir.org/ (self-hosted). Deploy with `scripts/deploy_elwazir.sh`.

## Run locally

No build step or dependencies. Serve the folder over HTTP (the app fetches its JSON data and registers a service worker, so `file://` will not work):

```bash
python3 -m http.server 8080
# open http://localhost:8080/
```

## Deploy

Live at https://tazkiyah.elwazir.org/. From an up-to-date `main`, run `scripts/deploy_elwazir.sh` (needs SSH access to the host). When changing cached assets, bump `CACHE_NAME` in `sw.js` and the `?v=` query strings in `index.html`/`sw.js` together.
