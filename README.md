# وظيفتي

منصة توظيف عربية. تتضمن الواجهة التجريبية الأصلية في `index.html` وواجهة API مستقلة في `backend/`.

## تشغيل قاعدة البيانات والـ API محلياً

1. ثبّت Node.js 20+ وDocker Compose.
2. من مجلد `backend` انسخ `.env.example` إلى `.env`، وغيّر `JWT_SECRET` إلى سر عشوائي طويل. أضف مفتاح RapidAPI جديداً إلى `RAPIDAPI_KEY`؛ لا تضعه في الواجهة أو ملفات المشروع المتعقبة. في بيئة الإنتاج استخدم HTTPS واضبط `COOKIE_SECURE=true`.
3. شغّل قاعدة البيانات من مجلد المشروع: `docker compose up -d db`.
4. من مجلد `backend`: `npm install` ثم `npm run db:migrate` ثم (اختياري) `npm run db:seed` ثم `npm run dev`.
5. افتح الموقع من `http://localhost:3000` لاستخدام واجهات الخادم. فتح `index.html` مباشرة يعرض الواجهة التجريبية فقط.

## إعداد مدير النظام

لا يوجد حساب إداري أو كلمة مرور افتراضية. لإنشاء أول مدير، أضف `BOOTSTRAP_ADMIN_EMAIL` و`BOOTSTRAP_ADMIN_PASSWORD` إلى `backend/.env` ثم نفّذ `npm run db:seed`. استخدم كلمة مرور قوية، واحذف متغير التهيئة بعد إنشاء الحساب.

## الواجهات

- `GET /api/health`
- `GET /api/jsearch/jobs` (بحث JSearch باستخدام `scraper.config.json`؛ تُستبعد المعرّفات المدرجة في `excludedJobIds`؛ يتطلب `RAPIDAPI_KEY`. لا يعرض الموقع نتائج JSearch في قسم الوظائف.)
- `POST /api/auth/register` بحقول `name,email,password,role` (`jobseeker` أو `employer`)
- `POST /api/auth/login` و`POST /api/auth/logout` و`GET /api/auth/me`
- `GET /api/jobs?q=&city=&category=&limit=&offset=` و`GET /api/jobs/:id`
- `PATCH /api/profile`
- `POST /api/jobs/:id/applications` و`GET /api/applications`
- `POST /api/jobs` و`GET /api/employer/jobs` و`DELETE /api/jobs/:id`
- `GET /api/admin/jobs` و`PATCH /api/admin/jobs/:id/status` و`GET /api/admin/users`

تعيد الخدمة حالات الوظائف بالعربية لعرض الواجهة، وتستخدم حالات ثابتة باللغة الإنجليزية في قاعدة البيانات. الجلسة cookie بخصائص HttpOnly وSameSite=Strict، مع `argon2id` لكلمات المرور، وصلاحيات على الخادم، وفحوص مدخلات، واستعلامات SQL مجهزة. لا يمكن إنشاء حساب مدير من التسجيل العام.

## حدود النسخة الحالية

المجلد المستلم لا يتضمن المخطط المنطقي أو الأمني المشار إليهما. تم اشتقاق نموذج البيانات ونقاط API من الحقول والسلوك الظاهرة في `index.html` و`README.txt`. الواجهة الأصلية ما زالت تستخدم `localStorage` ولم تُربط بعد بهذه الخدمة؛ يلزم تحويل استدعاءاتها إلى API قبل تشغيل الموقع كمنصة مشتركة.

تظهر إعلانات LinkedIn العشرة بوسم «جديد في الموقع»، مع تاريخ نشرها الأصلي (13 أكتوبر 2025) ورابط المصدر؛ لا يعني الوسم أنها نُشرت حديثاً على LinkedIn. أُزيل أرشيف Indeed القديم من الواجهة.

أضيفت ثلاثة إعلانات Parsons في الرياض، رُصدت على careers.sa بتاريخ 1 ديسمبر 2026. روابط التقديم تفتح صفحات الوظائف الرسمية على Workday؛ الرواتب ونوع الدوام غير معلنين في المصدر. تأكد من استمرار توفر كل وظيفة لدى جهة التوظيف قبل التقديم.

فلتر المدن قابل للبحث ويشمل أسماء المدن والتجمعات السكانية الواردة في بيانات تعداد السعودية 2022 للمدن التي يزيد عدد سكانها على 5,000 نسمة، مع بعض صيغ الأسماء الشائعة. [جدول تعداد السعودية الرسمي](https://portal.saudicensus.sa/portal/public/1/15/101461?type=TABLE) و[القائمة المجمعة](https://ar.wikipedia.org/wiki/قائمة_مدن_السعودية).

