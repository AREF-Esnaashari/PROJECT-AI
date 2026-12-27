# گزارش گام ۲ — حساب کاربری، نشست امن و نمایهٔ فروشنده (ایـشو #4)

- **برنچ:** `feat/issue-4-auth-profile` از `main` (`e0070d7`)
- **دامنه:** فقط ایـشو #4 به‌اضافهٔ دو اصلاح ریویو گام ۱ (توضیح `NODE_ENV` در `.env.example` و وضعیت README). گام ۳ شروع نشده و پیش‌فاکتور/اشتراک/چاپ دست نخورده‌اند.
- **نتیجه:** پیاده‌سازی و تست کامل شد؛ PR باز و merge‌نشده است.

## چی ساخته شد

### دیتابیس و مهاجرت
- `server/migrations/002_auth_profile.sql`: جدول‌های `users`، `sessions` و `seller_profiles` با `STRICT`، ایندکس‌های `idx_sessions_expires_at` و `idx_sessions_user_id`، قید یکتای `email COLLATE NOCASE` و `ON DELETE CASCADE`؛ `app_meta.schema_version` به `'2'` می‌رسد.
- `GET /api/health` و تست‌ها بعد از مهاجرت `schemaVersion: "2"` برمی‌گردانند.

### بک‌اند
- `server/auth/password.ts`: هش `scrypt` با `N=32768, r=8, p=1`، نمک تصادفی ۱۶ بایتی، قالب `scrypt$N$r$p$salt$hash` و مقایسه با `timingSafeEqual`.
- `server/auth/tokens.ts`: توکن نشست ۲۵۶ بیتی (base64url) که فقط هش SHA-256 آن (hex) در `sessions.token_hash` ذخیره می‌شود.
- `server/auth/cookies.ts`: کوکی `berg_session` با `HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600` و پرچم `Secure` فقط وقتی `NODE_ENV=production` باشد.
- `server/auth/rate-limit.ts`: محدودیت نرخ ورود با پنجرهٔ ثابت ۱۵ دقیقه‌ای؛ ۱۰ شکست برای هر IP+ایمیل و ۵۰ شکست برای هر IP؛ پاسخ `429 RATE_LIMITED` با سرآیند `Retry-After` (ثانیه). فقط تلاش ناموفق شمرده می‌شود؛ ورود موفق سطل IP+ایمیل را صفر می‌کند و سطل IP را دست نمی‌زند.
- `server/auth/routes.ts`:
  - `POST /api/auth/register` با `{ email, password, businessName }` → `201` و `{ user: { email }, profile }`؛ ساخت کاربر، نمایه و نشست در یک تراکنش؛ ثبت‌نام خودکار وارد می‌کند؛ ایمیل تکراری → `409 CONFLICT` با پیام «این ایمیل قبلاً ثبت شده است.».
  - `POST /api/auth/login` → `200` با همان شکل پاسخ و کوکی تازه؛ ایمیل ناشناس و رمز اشتباه هر دو `401 INVALID_CREDENTIALS` با بدنهٔ کاملاً یکسان (برای ایمیل ناشناس هم یک `scrypt` ساختگی اجرا می‌شود).
  - `POST /api/auth/logout` → `204` بدون بدنه، حذف ردیف نشست فعلی و پاک‌کردن کوکی با `Max-Age=0`.
  - `GET /api/auth/me` → `200` با `{ user: { email }, profile }` یا `401 UNAUTHENTICATED`.
  - `GET /api/profile` و `PATCH /api/profile` (نیازمند نشست) → `{ profile }` با فقط چهار فیلد `businessName, phone, businessEmail, address`؛ شناسهٔ داخلی، ایمیل حساب، هش رمز و توکن هیچ‌جای پاسخ‌ها نیستند.
- `shared/account.ts`: قواعد و اعتبارسنجی مشترک سرور و فرانت (ایمیل ≤ ۲۵۴ و trim+lowercase، رمز ۱۰ تا ۱۲۸ کاراکتر بدون trim، نام کسب‌وکار الزامی ۱ تا ۱۲۰، تلفن اختیاری ≤ ۳۰، ایمیل تجاری اختیاری ≤ ۲۵۴ با lowercase، نشانی اختیاری ≤ ۵۰۰؛ فیلد اختیاری خالی/`null` پاک می‌شود؛ فیلد ناشناس در PATCH نادیده گرفته می‌شود).
- `server/app.ts`:
  - بررسی `Origin` (و در نبودش `Referer`) برای همهٔ درخواست‌های تغییردهندهٔ `/api/` روی هوک `onRequest` و قبل از پارس بدنه و احراز هویت → `403 CSRF_REJECTED`؛ مبدأهای مجاز پیش‌فرض `http://localhost:5173` و `http://127.0.0.1:5173` هستند و مبدأ خود سرور از `request.protocol` + `Host` همیشه مجاز است.
  - فقط `application/json` برای بدنه‌های `POST/PUT/PATCH` (پارسر `text/plain` حذف شد) → در غیر این صورت `415 UNSUPPORTED_MEDIA_TYPE`.
  - سقف بدنه ۶۴ کیلوبایت → `413 PAYLOAD_TOO_LARGE`.
  - JSON خراب → `400 VALIDATION_ERROR` بدون لو دادن جزئیات پارسر؛ خطاهای ناشناخته → `500 INTERNAL_ERROR` بدون پیام داخلی.
  - سرآیندهای امنیتی و `Cache-Control: no-store` روی پاسخ‌های `/api/`.
- `server/config.ts` و `server/index.ts`: `DEFAULT_ALLOWED_ORIGINS`، `allowedOrigins`، `secureCookies` (بر اساس `NODE_ENV === 'production'`)، `now` و `rateLimit` به `buildApp` اضافه شدند.

### فرانت‌اند
- `web/src/lib/authApi.ts`: کلاینت fetch با `credentials: 'same-origin'` و خطای یکنواخت `ApiRequestError` (کد، پیام، خطاهای فیلد، `Retry-After`)؛ هیچ توکنی در JS یا `localStorage` نگه داشته نمی‌شود.
- `web/src/auth/AuthContext.tsx`: وضعیت `loading | authenticated | unauthenticated`؛ در شروع `GET /api/auth/me` صدا زده می‌شود.
- `web/src/auth/ProtectedRoute.tsx` و `AuthChecking.tsx`: تا وقتی نشست در حال بررسی است فقط حالت «در حال بررسی حساب…» نشان داده می‌شود؛ نه محتوای حساب لو می‌رود و نه ریدایرکت زودهنگام رخ می‌دهد. بدون نشست، کاربر با حفظ مقصد به `/login` می‌رود.
- `web/src/pages/RegisterPage.tsx` (`/register`) و `LoginPage.tsx` (`/login`): اعتبارسنجی سمت کلاینت با قواعد مشترک، پیام خطای یکسان برای اعتبارنامهٔ نادرست، پیام محدودیت نرخ با مدت انتظار به رقم فارسی، پیام روشن و لینک ورود برای ایمیل تکراری، و متن صریح «در MVP بازیابی رمز عبور و تأیید ایمیل وجود ندارد» در هر دو صفحه.
- `web/src/pages/AccountPage.tsx` (`/app`): نمایش نام نمایشی و ایمیل حساب، خروج از حساب، و فرم ویرایش نمایه با پیام موفقیت/خطا؛ خطای `401` در ذخیرهٔ نمایه کاربر را به `/login` برمی‌گرداند.
- `web/src/pages/HomePage.tsx`: دکمه‌های «ساخت حساب» و «ورود به حساب» و به‌روزرسانی متن وضعیت؛ متن‌های قبلی صفحهٔ اصلی حفظ شده‌اند.
- `web/src/styles/account.css` (ایمپورت در `main.tsx`) و `web/src/components/FormField.tsx`.

### اصلاحات ریویو گام ۱
- `.env.example`: توضیح `NODE_ENV` اصلاح شد؛ فقط `production` پرچم `Secure` کوکی نشست را فعال می‌کند و سرو فایل‌های build به آن وابسته نیست.
- `README.md`: وضعیت به «گام ۱ مرج شد / گام ۲ در حال انجام و در انتظار ریویو» تغییر کرد و بخش کوتاه حساب کاربری و نمایه اضافه شد.
- `docs/architecture.md`: وضعیت، مهاجرت `002`، `schema_version = 2`، قرارداد پیاده‌سازی‌شدهٔ گام ۲ و فهرست تست‌های پوشش‌داده‌شده به‌روز شد.

### زیرساخت تست
- `vitest.config.ts`: پوشه‌های `**/.tmp/**`، `**/dist/**` و `**/node_modules/**` از کشف تست کنار گذاشته شدند تا worktree موقت آرف زیر `web/.tmp/aref-issue-9` وارد اجرای تست‌های برنچ ما نشود.

## اصلاح ریویو: CSP و فونت‌های Vazirmatn

در Chrome واقعی (headless) CSP خطای `Loading the font 'data:font/woff2;...' violates ... font-src 'self'` می‌داد؛ چون Vite زیرمجموعه‌های کوچک فونت (از جمله چهار `latin-ext`) را داخل CSS بیلد به `data:` تبدیل می‌کرد و CSP سخت‌گیرانهٔ `font-src 'self'` آن را می‌بست.

- در `vite.config.ts` مقدار `build.assetsInlineLimit: 0` گذاشته شد؛ CSP در `server/app.ts` دست نخورد و همان `font-src 'self'` است.
- حالا هر ۱۶ فایل `woff2` (۴ وزن × ۴ زیرمجموعهٔ `arabic`, `latin`, `latin-ext`, `extra`) به‌صورت فایل جدا در `dist/web/assets/` ساخته می‌شوند و CSS بیلد هیچ `data:` ندارد (حجم CSS از ۴۲٫۸۵ kB به ۲۱٫۳۷ kB رسید).
- تست رگرسیون در `server/__tests__/static.test.ts` اضافه شد که `assetsInlineLimit === 0` و `outDir === '../dist/web'` را در کانفیگ Vite چک می‌کند.
- smoke یک بررسی جدید هم دارد: CSS بیلد بدون `data:` است و هر ۱۶ فایل `woff2` با `200` و `Content-Type` فونت سرو می‌شوند.

## تست‌ها، build و smoke

### `npm test` (اجرای نهایی)
```
 Test Files  9 passed (9)
      Tests  90 passed (90)
   Duration  9.89s
```
| فایل | نتیجه |
|---|---|
| `shared/account.test.ts` | ۵/۵ |
| `server/__tests__/auth.test.ts` | ۲۳/۲۳ |
| `server/__tests__/health.test.ts` | ۴/۴ |
| `server/__tests__/migrations.test.ts` | ۲/۲ |
| `server/__tests__/profile.test.ts` | ۲۰/۲۰ |
| `server/__tests__/security.test.ts` | ۱۵/۱۵ |
| `server/__tests__/static.test.ts` | ۳/۳ |
| `web/src/app/account.test.tsx` | ۱۵/۱۵ |
| `web/src/app/App.test.tsx` | ۳/۳ |

- تست‌های سرور: ثبت‌نام (از جمله ایمیل تکراری و نرمال‌سازی)، ورود درست/غلط با بدنهٔ یکسان، پرچم‌های کوکی در توسعه و production، خروج و بی‌اعتبارشدن نشست، انقضا، `me`، محدودیت نرخ ۱۰تایی و ۵۰تایی و `Retry-After`، CSRF با `Origin`/`Referer`/مبدأ خود سرور، `415`، `413`، JSON خراب، سرآیندهای امنیتی، CRUD نمایه، مرزها، فیلد ناشناس و جداسازی دو کاربر، و نبود رمز/توکن/هش در پاسخ‌ها.
- تست‌های کامپوننت (jsdom با `fetch` ماک‌شده): پیام محدودیت بازیابی رمز، اعتبارسنجی کلاینت، ثبت‌نام موفق و تکراری، ورود ناموفق/موفق/در حال ارسال، پیام `429` با رقم فارسی، حالت بارگذاری مسیر `/app` بدون لو رفتن محتوا یا ریدایرکت زودهنگام، ریدایرکت کاربر بدون نشست، بازگشت بعد از ورود، ویرایش نمایه، خطای سرور، خروج موفق/ناموفق و عدم دسترسی دوباره به `/app`.

### `npm run typecheck`
موفق (بدون خطا).

### `npm run build`
موفق؛ `dist/server` ساخته شد و `vite build` با ۱۱۱ ماژول و ۱۶ فایل `woff2` جدا تمام شد: `dist/web/assets/index-BrrZrtBU.js` (۳۳۷٫۸۴ kB)، `index-DColROaI.css` (۲۱٫۳۷ kB).

### smoke امنیتی/جریان روی سرور buildشده
اسکریپت موقت `.tmp/smoke-step2.mjs` سرور واقعی `dist/server/index.js` را با دیتابیس SQLite موقت اجرا کرد و ۱۴ بررسی زیر پاس شد (خروجی نهایی):

```
PASS  health 200 با schemaVersion=2 روی سرور buildشده
PASS  صفحه‌های /register و /login و /app با SPA fallback و assets و CSP سرو شدند
PASS  CSS بیلد بدون data: و 16 فایل woff2 با 200 سرو شدند
PASS  GET /api/auth/me بدون کوکی → 401 UNAUTHENTICATED
PASS  ثبت‌نام بدون Origin و با Origin بیگانه → 403 CSRF_REJECTED
PASS  Content-Type غیر JSON → 415 و بدنهٔ بیش از ۶۴KB → 413
PASS  ثبت‌نام → 201، ورود خودکار، کوکی HttpOnly/SameSite=Lax/Path=/ در حالت توسعه بدون Secure
PASS  دیتابیس: رمز فقط scrypt$32768$8$1$...، نشست فقط SHA-256 توکن؛ نه رمز خام نه توکن خام
PASS  GET/PATCH نمایه با نشست → 200؛ Origin بیگانه → 403؛ بدون نشست → 401
PASS  خروج → 204، کوکی پاک، ردیف نشست حذف و توکن قدیمی دیگر 401 می‌گیرد
PASS  ورود با رمز غلط و ایمیل ناشناس → بدنهٔ کاملاً یکسان 401
PASS  ورود درست → 200 و نشست تازه؛ me با کوکی تازه → 200 با نمایهٔ ذخیره‌شده
PASS  محدودیت نرخ: پس از ۱۰ شکست، ورود یازدهم‌هم → 429 با Retry-After=900
PASS  NODE_ENV=production روی سرور buildشده: کوکی نشست Secure + HttpOnly + SameSite=Lax

SMOKE SUMMARY: 14 checks passed
```

- دیتابیس موقت، اسکریپت smoke و سرورهای آزمایشی بعد از اجرا پاک/متوقف شدند.

### بررسی در Chrome واقعی (headless + CDP)
`chrome.exe` نسخهٔ `Chrome/159.0.8154.113` با `--headless=new --remote-debugging-port` روی سرور buildشده اجرا شد و جریان کامل با DOM واقعی طی شد: `/` ← `/register` ← ثبت‌نام (هدایت به `/app`) ← ویرایش و ذخیرهٔ نمایه ← رفرش `/app` ← خروج (هدایت به `/login`) ← `/app` بدون نشست (هدایت به `/login`) ← ورود ناموفق (پیام یکسان) ← ورود موفق (هدایت به `/app`).

- **CSP violations: 0** (هم `Log.entryAdded` و هم `Runtime.consoleAPICalled` بررسی شد؛ هیچ پیام `violates`/`Refused to load`/`font-src` ثبت نشد).
- **فونت‌ها:** ۸ فایل `woff2` (زیرمجموعه‌های `arabic` و `latin` برای وزن‌های ۴۰۰/۵۰۰/۷۰۰/۸۰۰) با درخواست شبکه‌ای واقعی `200`/`304` و `Content-Type: font/woff2` بارگذاری شدند؛ هیچ درخواست `data:` وجود ندارد. `CSS.getPlatformFontsForNode` روی `h1` همهٔ صفحه‌ها نشان داد فونت واقعیِ رندرشده `Vazirmatn` با `isCustomFont: true` است.
- **بدون استثنای JS:** `exceptions: 0`، `loading failures: 0`، `console calls: 0`.
- تنها خطاهای شبکه: `404 /favicon.ico` (از قبل در اسکلت هست و به این تسک مربوط نیست) و `401`های عمدی `/api/auth/me` بدون نشست و `/api/auth/login` با رمز غلط.

## چیزهایی که بررسی نشد
- ابزار مرورگر OpenBot و Computer Use همچنان در دسترس نبودند (`401` / `ECONNREFUSED`)؛ به‌جای آن‌ها Chrome واقعی headless با CDP استفاده شد (بالا). ظاهر بصری با اسکرین‌شات بررسی نشد، ولی جریان DOM، فونت رندرشده و کنسول/شبکه در مرورگر واقعی پاس شدند.

## تأیید عدم دست‌خوردگی کار آرف
- `web/src/lib/format.ts` و `web/src/lib/format.test.ts` در برنچ ما وجود ندارند و در `git status` هم نیستند؛ هیچ‌کدام ساخته یا تغییر داده نشدند.
- worktree آرف (`web/.tmp/aref-issue-9` روی برنچ `feat/issue-9-format-fa`، کامیت `aa0a7af`) فقط خوانده شد و هیچ تغییری در آن داده نشد.
- فایل `STOP` در ریشهٔ مخزن و `D:\Ai project` وجود ندارد.
