import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createAccountContext,
  getSessionCookie,
  getSessionToken,
  getSetCookie,
  registerUser,
  TEST_ORIGIN,
  TEST_PASSWORD,
  type AccountContext,
} from './account-helpers.js';

let context: AccountContext | undefined;

afterEach(async () => {
  await context?.close();
  context = undefined;
});

const INVALID_CREDENTIALS = {
  error: { code: 'INVALID_CREDENTIALS', message: 'ایمیل یا رمز عبور نادرست است.' },
};

const UNAUTHENTICATED = {
  error: { code: 'UNAUTHENTICATED', message: 'برای ادامه باید وارد حساب خود شوید.' },
};

describe('POST /api/auth/register', () => {
  it('حساب و نمایه را می‌سازد، خودکار وارد می‌کند و فقط هش رمز و هش توکن را ذخیره می‌کند', async () => {
    context = createAccountContext();
    const response = await registerUser(context, {
      email: '  Seller@Example.COM ',
      businessName: '  استودیو برگ  ',
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      user: { email: 'seller@example.com' },
      profile: { businessName: 'استودیو برگ', phone: null, businessEmail: null, address: null },
    });

    const setCookie = getSetCookie(response);
    expect(setCookie).toContain('berg_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).toContain('Max-Age=1209600');
    expect(setCookie).not.toContain('Secure');

    const token = getSessionToken(response);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(response.body).not.toContain(TEST_PASSWORD);
    expect(response.body).not.toContain(token);
    expect(response.body).not.toContain('password');
    expect(response.body).not.toContain('token');

    const userRow = context.db
      .prepare('SELECT id, email, password_hash FROM users')
      .get() as { id: number; email: string; password_hash: string };
    expect(userRow.email).toBe('seller@example.com');
    expect(userRow.password_hash).toMatch(
      /^scrypt\$32768\$8\$1\$[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*$/,
    );
    expect(userRow.password_hash).not.toContain(TEST_PASSWORD);
    expect(userRow.password_hash.split('$')).toHaveLength(6);

    const sessionRow = context.db
      .prepare('SELECT token_hash, user_id, created_at, expires_at FROM sessions')
      .get() as { token_hash: string; user_id: number; created_at: string; expires_at: string };
    expect(sessionRow.user_id).toBe(userRow.id);
    expect(sessionRow.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(sessionRow.token_hash).not.toBe(token);
    expect(sessionRow.token_hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(JSON.stringify(sessionRow)).not.toContain(token);
    expect(Date.parse(sessionRow.expires_at) - Date.parse(sessionRow.created_at)).toBe(
      14 * 24 * 60 * 60 * 1000,
    );

    const profileRow = context.db
      .prepare('SELECT user_id, business_name, phone, business_email, address FROM seller_profiles')
      .get() as {
      user_id: number;
      business_name: string;
      phone: string | null;
      business_email: string | null;
      address: string | null;
    };
    expect(profileRow).toEqual({
      user_id: userRow.id,
      business_name: 'استودیو برگ',
      phone: null,
      business_email: null,
      address: null,
    });
  });

  it('در production کوکی Secure می‌گیرد', async () => {
    context = createAccountContext({ secureCookies: true });
    const response = await registerUser(context);

    expect(response.statusCode).toBe(201);
    const setCookie = getSetCookie(response);
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
  });

  it('ایمیل تکراری (بدون حساسیت به حروف) 409 امن می‌گیرد و رکورد اضافه نمی‌سازد', async () => {
    context = createAccountContext();
    expect((await registerUser(context)).statusCode).toBe(201);

    const duplicate = await registerUser(context, {
      email: '  SELLER@example.com ',
      businessName: 'کسب‌وکار دوم',
    });

    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toEqual({
      error: { code: 'CONFLICT', message: 'این ایمیل قبلاً ثبت شده است.' },
    });
    expect(duplicate.headers['set-cookie']).toBeUndefined();
    expect(duplicate.body).not.toContain('scrypt');
    expect(duplicate.body).not.toContain('token');

    const users = context.db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    const profiles = context.db
      .prepare('SELECT COUNT(*) AS count FROM seller_profiles')
      .get() as { count: number };
    const sessions = context.db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as {
      count: number;
    };
    expect(users.count).toBe(1);
    expect(profiles.count).toBe(1);
    expect(sessions.count).toBe(1);
  });

  it.each([
    ['بدنهٔ خالی', {}, ['email', 'password', 'businessName']],
    ['ایمیل نامعتبر', { email: 'not-an-email', password: TEST_PASSWORD, businessName: 'برگ' }, ['email']],
    ['ایمیل بیش از ۲۵۴ کاراکتر', { email: `${'a'.repeat(250)}@b.co`, password: TEST_PASSWORD, businessName: 'برگ' }, ['email']],
    ['رمز کوتاه', { email: 'a@example.com', password: '123456789', businessName: 'برگ' }, ['password']],
    ['رمز بیش از ۱۲۸ کاراکتر', { email: 'a@example.com', password: 'x'.repeat(129), businessName: 'برگ' }, ['password']],
    ['نام کسب‌وکار خالی', { email: 'a@example.com', password: TEST_PASSWORD, businessName: '   ' }, ['businessName']],
    ['نام کسب‌وکار بیش از ۱۲۰ کاراکتر', { email: 'a@example.com', password: TEST_PASSWORD, businessName: 'ن'.repeat(121) }, ['businessName']],
    ['نوع فیلدها نامعتبر', { email: 12, password: null, businessName: ['برگ'] }, ['email', 'password', 'businessName']],
  ])('%s را با 400 و خطای فیلد رد می‌کند', async (_label, payload, expectedFields) => {
    context = createAccountContext();
    const response = await context.inject({ method: 'POST', url: '/api/auth/register', payload });

    expect(response.statusCode).toBe(400);
    const body = response.json() as { error: { code: string; message: string; fields: Record<string, string> } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(body.error.fields).sort()).toEqual([...expectedFields].sort());
    for (const message of Object.values(body.error.fields)) {
      expect(typeof message).toBe('string');
      expect(message.length).toBeGreaterThan(0);
    }
    const users = context.db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    expect(users.count).toBe(0);
  });

  it('بدنهٔ غیرشیء (آرایه) را رد می‌کند', async () => {
    context = createAccountContext();
    const response = await context.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: [],
    });
    expect(response.statusCode).toBe(400);
    expect((response.json() as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/auth/login', () => {
  it('با ایمیل نرمال‌شده وارد می‌کند، نشست قبلی همان مرورگر را باطل و نشست تازه می‌سازد', async () => {
    context = createAccountContext();
    const registered = await registerUser(context);
    const firstCookie = getSessionCookie(registered);
    const firstToken = getSessionToken(registered);

    const login = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { cookie: firstCookie },
      payload: { email: '  SELLER@Example.com ', password: TEST_PASSWORD },
    });

    expect(login.statusCode).toBe(200);
    expect(login.json()).toEqual({
      user: { email: 'seller@example.com' },
      profile: { businessName: 'استودیو برگ', phone: null, businessEmail: null, address: null },
    });
    const secondCookie = getSessionCookie(login);
    const secondToken = getSessionToken(login);
    expect(secondToken).not.toBe(firstToken);
    expect(login.body).not.toContain(secondToken);
    expect(login.body).not.toContain('scrypt');

    // نشست قدیمی همان مرورگر دیگر کار نمی‌کند.
    const oldSession = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: firstCookie },
    });
    expect(oldSession.statusCode).toBe(401);
    expect(oldSession.json()).toEqual(UNAUTHENTICATED);

    const sessions = context.db.prepare('SELECT token_hash FROM sessions').all() as Array<{
      token_hash: string;
    }>;
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.token_hash).toBe(createHash('sha256').update(secondToken).digest('hex'));

    const me = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: secondCookie },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe('seller@example.com');
  });

  it('ایمیل ناشناس و رمز غلط پاسخ کاملاً یکسان می‌گیرند', async () => {
    context = createAccountContext();
    await registerUser(context);

    const wrongPassword = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'seller@example.com', password: 'wrong-password-123' },
    });
    const unknownEmail = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'nobody@example.com', password: TEST_PASSWORD },
    });

    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownEmail.statusCode).toBe(401);
    expect(wrongPassword.body).toBe(unknownEmail.body);
    expect(wrongPassword.json()).toEqual(INVALID_CREDENTIALS);
    expect(wrongPassword.headers['set-cookie']).toBeUndefined();
    expect(unknownEmail.headers['set-cookie']).toBeUndefined();
  });

  it('ورودی نامعتبر ورود را با 400 و خطای فیلد رد می‌کند', async () => {
    context = createAccountContext();
    const response = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'bad', password: '' },
    });
    expect(response.statusCode).toBe(400);
    const error = (response.json() as { error: { code: string; fields: Record<string, string> } }).error;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(error.fields).sort()).toEqual(['email', 'password']);
  });
});

describe('نشست، خروج و انقضا', () => {
  it('بدون کوکی، کوکی نامعتبر و کوکی جعلی به /api/auth/me دسترسی نمی‌دهد', async () => {
    context = createAccountContext();

    const noCookie = await context.inject({ method: 'GET', url: '/api/auth/me' });
    expect(noCookie.statusCode).toBe(401);
    expect(noCookie.json()).toEqual(UNAUTHENTICATED);

    const garbage = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: 'berg_session=not-a-real-token' },
    });
    expect(garbage.statusCode).toBe(401);
    expect(garbage.json()).toEqual(UNAUTHENTICATED);

    const fake = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: `berg_session=${'A'.repeat(43)}` },
    });
    expect(fake.statusCode).toBe(401);
    expect(fake.json()).toEqual(UNAUTHENTICATED);
  });

  it('خروج نشست فعلی را از دیتابیس حذف می‌کند، کوکی را پاک می‌کند و توکن دیگر کار نمی‌کند', async () => {
    context = createAccountContext();
    const registered = await registerUser(context);
    const cookie = getSessionCookie(registered);

    const logout = await context.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });

    expect(logout.statusCode).toBe(204);
    expect(logout.body).toBe('');
    const cleared = getSetCookie(logout);
    expect(cleared).toContain('berg_session=;');
    expect(cleared).toContain('Max-Age=0');
    expect(cleared).toContain('HttpOnly');
    expect(cleared).toContain('SameSite=Lax');
    expect(cleared).toContain('Path=/');

    const sessions = context.db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as {
      count: number;
    };
    expect(sessions.count).toBe(0);

    const afterLogout = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(afterLogout.statusCode).toBe(401);
    expect(afterLogout.json()).toEqual(UNAUTHENTICATED);
  });

  it('خروج بدون نشست هم بی‌خطر است و کوکی را پاک می‌کند', async () => {
    context = createAccountContext();
    const logout = await context.inject({ method: 'POST', url: '/api/auth/logout' });
    expect(logout.statusCode).toBe(204);
    expect(getSetCookie(logout)).toContain('Max-Age=0');
  });

  it('نشست بعد از ۱۴ روز منقضی است و در اولین دسترسی از دیتابیس پاک می‌شود', async () => {
    const start = Date.UTC(2026, 11, 26, 10, 0, 0);
    let current = new Date(start);
    context = createAccountContext({ now: () => current });

    const registered = await registerUser(context);
    const cookie = getSessionCookie(registered);

    current = new Date(start + 14 * 24 * 60 * 60 * 1000 - 1);
    const stillValid = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(stillValid.statusCode).toBe(200);

    current = new Date(start + 14 * 24 * 60 * 60 * 1000);
    const expired = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(expired.statusCode).toBe(401);
    expect(expired.json()).toEqual(UNAUTHENTICATED);

    const sessions = context.db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as {
      count: number;
    };
    expect(sessions.count).toBe(0);
  });
});

describe('محدودیت نرخ ورود', () => {
  it('بعد از ۱۰ شکست برای یک IP+ایمیل قفل می‌کند، Retry-After می‌دهد و ورود موفق سطل همان ترکیب را پاک می‌کند', async () => {
    const start = Date.UTC(2026, 11, 26, 10, 0, 0);
    let current = new Date(start);
    context = createAccountContext({ now: () => current });
    await registerUser(context);

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const failed = await context.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'seller@example.com', password: 'wrong-password-123' },
      });
      expect(failed.statusCode).toBe(401);
    }

    // حتی با رمز درست، تا پایان پنجره اجازهٔ ورود نیست.
    const blocked = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'SELLER@example.com', password: TEST_PASSWORD },
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'تلاش‌های ناموفق ورود زیاد بوده است؛ کمی بعد دوباره تلاش کنید.',
      },
    });
    expect(blocked.headers['retry-after']).toBe('900');
    expect(blocked.headers['set-cookie']).toBeUndefined();
    expect(blocked.body).not.toContain('scrypt');

    // سطل ترکیب دیگر از همان IP دست‌نخورده است و ۴۰۱ معمولی می‌گیرد.
    const otherEmail = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'another@example.com', password: 'wrong-password-123' },
    });
    expect(otherEmail.statusCode).toBe(401);

    // ۱۴ دقیقه بعد هنوز قفل است و Retry-After درست باقی‌ماندهٔ پنجره را می‌دهد.
    current = new Date(start + 14 * 60 * 1000);
    const stillBlocked = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'seller@example.com', password: TEST_PASSWORD },
    });
    expect(stillBlocked.statusCode).toBe(429);
    expect(stillBlocked.headers['retry-after']).toBe('60');

    // بعد از پایان پنجرهٔ ۱۵ دقیقه‌ای، ورود درست انجام می‌شود.
    current = new Date(start + 15 * 60 * 1000 + 1000);
    const unlocked = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'seller@example.com', password: TEST_PASSWORD },
    });
    expect(unlocked.statusCode).toBe(200);
    expect(getSessionCookie(unlocked)).toContain('berg_session=');
  }, 30_000);

  it('ورود موفق شمارندهٔ همان IP+ایمیل را صفر می‌کند', async () => {
    context = createAccountContext();
    await registerUser(context);

    for (let attempt = 1; attempt <= 9; attempt += 1) {
      const failed = await context.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'seller@example.com', password: 'wrong-password-123' },
      });
      expect(failed.statusCode).toBe(401);
    }

    const success = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'seller@example.com', password: TEST_PASSWORD },
    });
    expect(success.statusCode).toBe(200);

    // اگر سطل صفر نشده بود، این تلاش یازدهمی باید ۴۲۹ می‌گرفت.
    const nextFailure = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'seller@example.com', password: 'wrong-password-123' },
    });
    expect(nextFailure.statusCode).toBe(401);

    const nextSuccess = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'seller@example.com', password: TEST_PASSWORD },
    });
    expect(nextSuccess.statusCode).toBe(200);
  }, 30_000);

  it('سقف ۵۰ شکست برای هر IP حتی با ایمیل‌های متفاوت اعمال می‌شود', async () => {
    context = createAccountContext();
    await registerUser(context);

    for (let emailIndex = 0; emailIndex < 5; emailIndex += 1) {
      for (let attempt = 1; attempt <= 10; attempt += 1) {
        const failed = await context.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { email: `nobody${emailIndex}@example.com`, password: 'wrong-password-123' },
        });
        expect(failed.statusCode).toBe(401);
      }
    }

    // پنجاه شکست از این IP ثبت شده؛ حالا یک ایمیل تازه هم نباید تلاش کند.
    const blockedNewEmail = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'nobody-new@example.com', password: 'wrong-password-123' },
    });
    expect(blockedNewEmail.statusCode).toBe(429);
    expect(blockedNewEmail.headers['retry-after']).toMatch(/^\d+$/);
    expect(Number(blockedNewEmail.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(blockedNewEmail.headers['retry-after'])).toBeLessThanOrEqual(900);

    // حساب واقعی از همان IP هم تا پایان پنجره قفل است.
    const blockedRealUser = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'seller@example.com', password: TEST_PASSWORD },
    });
    expect(blockedRealUser.statusCode).toBe(429);
    expect(blockedRealUser.headers['set-cookie']).toBeUndefined();
  }, 60_000);
});

describe('Origin در ورود و ثبت‌نام', () => {
  it('ثبت‌نام با Referer معتبرِ مجاز انجام می‌شود', async () => {
    context = createAccountContext();
    const response = await context.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { referer: `${TEST_ORIGIN}/register` },
      payload: { email: 'via-referer@example.com', password: TEST_PASSWORD, businessName: 'برگ' },
    });
    expect(response.statusCode).toBe(201);
  });
});
