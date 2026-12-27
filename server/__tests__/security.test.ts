import { afterEach, describe, expect, it } from 'vitest';
import {
  createAccountContext,
  getSessionCookie,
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

const CSRF_BODY = {
  error: { code: 'CSRF_REJECTED', message: 'مبدأ درخواست معتبر نیست.' },
};

describe('بررسی Origin برای درخواست‌های تغییردهنده', () => {
  it('درخواست بدون Origin و Referer را حتی برای ورود و ثبت‌نام با 403 رد می‌کند', async () => {
    context = createAccountContext();

    const register = await context.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'no-origin@example.com', password: TEST_PASSWORD, businessName: 'برگ' },
    });
    expect(register.statusCode).toBe(403);
    expect(register.json()).toEqual(CSRF_BODY);

    const login = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'no-origin@example.com', password: TEST_PASSWORD },
    });
    expect(login.statusCode).toBe(403);
    expect(login.json()).toEqual(CSRF_BODY);
    expect(login.headers['set-cookie']).toBeUndefined();

    const users = context.db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    expect(users.count).toBe(0);
  });

  it('برای PATCH نمایه و خروج هم بدون Origin پاسخ 403 می‌دهد و اولویت با CSRF است نه احراز هویت', async () => {
    context = createAccountContext();
    const registered = await registerUser(context);
    const cookie = getSessionCookie(registered);

    const patchNoOrigin = await context.app.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { businessName: 'تغییر' },
    });
    expect(patchNoOrigin.statusCode).toBe(403);
    expect(patchNoOrigin.json()).toEqual(CSRF_BODY);

    const logoutNoOrigin = await context.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });
    expect(logoutNoOrigin.statusCode).toBe(403);
    expect(logoutNoOrigin.headers['set-cookie']).toBeUndefined();

    // نشست و نمایه دست‌نخورده مانده‌اند.
    const me = await context.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().profile.businessName).toBe('استودیو برگ');
  });

  it.each([
    ['مبدأ بیگانه', 'http://evil.example'],
    ['مبدأ با پورت دیگر', 'http://localhost:5173.evil.example'],
    ['مبدأ با پروتکل دیگر', 'https://localhost:5173'],
    ['مبدأ خالی (null)', 'null'],
    ['مبدأ نامعتبر', 'not a url'],
  ])('%s را با 403 رد می‌کند', async (_label, origin) => {
    context = createAccountContext();
    const response = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin },
      payload: { email: 'seller@example.com', password: TEST_PASSWORD },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual(CSRF_BODY);
  });

  it('Origin مجاز پیکربندی‌شده و مبدأ خود سرور را می‌پذیرد', async () => {
    context = createAccountContext({ allowedOrigins: ['https://berg.example', TEST_ORIGIN] });

    const configured = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin: 'https://berg.example' },
      payload: { email: 'nobody@example.com', password: 'wrong-password-123' },
    });
    // از CSRF گذشت و به اعتبارسنجی/ورود رسید (۴۰۱ نه ۴۰۳).
    expect(configured.statusCode).toBe(401);

    const selfOrigin = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' },
      payload: { email: 'nobody@example.com', password: 'wrong-password-123' },
    });
    expect(selfOrigin.statusCode).toBe(401);

    const wrongSelf = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:9999' },
      payload: { email: 'nobody@example.com', password: 'wrong-password-123' },
    });
    expect(wrongSelf.statusCode).toBe(403);
  });

  it('Referer معتبر جای Origin را می‌گیرد و Referer بیگانه رد می‌شود', async () => {
    context = createAccountContext();

    const valid = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { referer: `${TEST_ORIGIN}/login?next=%2Fapp` },
      payload: { email: 'nobody@example.com', password: 'wrong-password-123' },
    });
    expect(valid.statusCode).toBe(401);

    const invalid = await context.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { referer: 'http://evil.example/login' },
      payload: { email: 'nobody@example.com', password: 'wrong-password-123' },
    });
    expect(invalid.statusCode).toBe(403);
    expect(invalid.json()).toEqual(CSRF_BODY);
  });

  it('درخواست GET برای بررسی Origin اجباری ندارد', async () => {
    context = createAccountContext();
    const response = await context.app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHENTICATED');
  });
});

describe('قرارداد بدنه، نوع محتوا و سقف حجم', () => {
  it('Content-Type غیر JSON را با 415 رد می‌کند', async () => {
    context = createAccountContext();

    const textPlain = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'content-type': 'text/plain' },
      payload: '{"email":"seller@example.com","password":"x"}',
    });
    expect(textPlain.statusCode).toBe(415);
    expect(textPlain.json().error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    const form = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'email=seller@example.com&password=x',
    });
    expect(form.statusCode).toBe(415);
    expect(form.json().error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('JSON خراب را با 400 VALIDATION_ERROR و بدون جزئیات داخلی رد می‌کند', async () => {
    context = createAccountContext();
    const response = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{"email": "seller@example.com", ',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'بدنهٔ درخواست JSON معتبر نیست.' },
    });
    expect(response.body).not.toContain('Unexpected');
    expect(response.body).not.toContain('JSON at position');
  });

  it('Content-Type با charset را می‌پذیرد', async () => {
    context = createAccountContext();
    const response = await context.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      payload: JSON.stringify({ email: 'nobody@example.com', password: 'wrong-password-123' }),
    });
    expect(response.statusCode).toBe(401);
  });

  it('بدنهٔ بزرگ‌تر از ۶۴ کیلوبایت را با 413 رد می‌کند و داده‌ای ذخیره نمی‌شود', async () => {
    context = createAccountContext();
    const response = await context.inject({
      method: 'POST',
      url: '/api/auth/register',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({
        email: 'big@example.com',
        password: TEST_PASSWORD,
        businessName: 'ب'.repeat(70 * 1024),
      }),
    });
    expect(response.statusCode).toBe(413);
    expect(response.json()).toEqual({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'حجم درخواست بیش از حد مجاز است.' },
    });
    expect(response.body).not.toContain('SQLITE');
    const users = context.db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
    expect(users.count).toBe(0);
  });
});

describe('سرآیندهای امنیتی پاسخ‌های حساب', () => {
  it('پاسخ‌های API هدرهای امنیتی و Cache-Control: no-store دارند', async () => {
    context = createAccountContext();
    const registered = await registerUser(context);

    for (const response of [registered]) {
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(response.headers['content-security-policy']).toContain("default-src 'self'");
      expect(response.headers['cache-control']).toBe('no-store');
    }

    const failed = await context.app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(failed.headers['cache-control']).toBe('no-store');
  });
});
