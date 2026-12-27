import { afterEach, describe, expect, it } from 'vitest';
import {
  createAccountContext,
  getSessionCookie,
  registerUser,
  TEST_PASSWORD,
  type AccountContext,
} from './account-helpers.js';

let context: AccountContext | undefined;

afterEach(async () => {
  await context?.close();
  context = undefined;
});

const UNAUTHENTICATED = {
  error: { code: 'UNAUTHENTICATED', message: 'برای ادامه باید وارد حساب خود شوید.' },
};

async function setupTwoUsers(): Promise<{
  context: AccountContext;
  cookieA: string;
  cookieB: string;
}> {
  const ctx = createAccountContext();
  const a = await registerUser(ctx, {
    email: 'seller.a@example.com',
    businessName: 'استودیو الف',
  });
  const b = await registerUser(ctx, {
    email: 'seller.b@example.com',
    businessName: 'استودیو ب',
  });
  return { context: ctx, cookieA: getSessionCookie(a), cookieB: getSessionCookie(b) };
}

describe('دسترسی به نمایه بدون نشست', () => {
  it('GET و PATCH نمایه بدون ورود 401 می‌گیرند', async () => {
    context = createAccountContext();

    const get = await context.inject({ method: 'GET', url: '/api/profile' });
    expect(get.statusCode).toBe(401);
    expect(get.json()).toEqual(UNAUTHENTICATED);

    const patch = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      payload: { businessName: 'نفوذی' },
    });
    expect(patch.statusCode).toBe(401);
    expect(patch.json()).toEqual(UNAUTHENTICATED);
  });
});

describe('GET/PATCH /api/profile', () => {
  it('نمایه را می‌خواند و همهٔ فیلدها را trim و ایمیل تجاری را lowercase ذخیره می‌کند', async () => {
    context = createAccountContext();
    const registered = await registerUser(context, { email: 'owner@example.com' });
    const cookie = getSessionCookie(registered);

    const patch = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: {
        businessName: '  استودیو برگ  ',
        phone: '  0912 123 4567  ',
        businessEmail: '  Biz@Example.COM ',
        address: '  تهران، خیابان اول  ',
      },
    });

    expect(patch.statusCode).toBe(200);
    const expectedProfile = {
      businessName: 'استودیو برگ',
      phone: '0912 123 4567',
      businessEmail: 'biz@example.com',
      address: 'تهران، خیابان اول',
    };
    expect(patch.json()).toEqual({ profile: expectedProfile });
    expect(patch.body).not.toContain('owner@example.com');
    expect(patch.body).not.toContain('password');

    const get = await context.inject({
      method: 'GET',
      url: '/api/profile',
      headers: { cookie },
    });
    expect(get.statusCode).toBe(200);
    expect(get.json()).toEqual({ profile: expectedProfile });

    const me = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({
      user: { email: 'owner@example.com' },
      profile: expectedProfile,
    });

    const row = context.db
      .prepare('SELECT business_name, phone, business_email, address FROM seller_profiles')
      .get() as Record<string, unknown>;
    expect(row).toEqual({
      business_name: 'استودیو برگ',
      phone: '0912 123 4567',
      business_email: 'biz@example.com',
      address: 'تهران، خیابان اول',
    });
  });

  it('PATCH جزئی فقط فیلدهای فرستاده‌شده را عوض می‌کند و مقدار خالی/null فیلد اختیاری را پاک می‌کند', async () => {
    context = createAccountContext();
    const registered = await registerUser(context);
    const cookie = getSessionCookie(registered);

    const first = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: {
        phone: '021-22223333',
        businessEmail: 'hello@biz.example',
        address: 'اصفهان',
      },
    });
    expect(first.statusCode).toBe(200);

    const second = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: { phone: '   ' },
    });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual({
      profile: {
        businessName: 'استودیو برگ',
        phone: null,
        businessEmail: 'hello@biz.example',
        address: 'اصفهان',
      },
    });

    const third = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: { businessEmail: '', address: null },
    });
    expect(third.statusCode).toBe(200);
    expect(third.json()).toEqual({
      profile: {
        businessName: 'استودیو برگ',
        phone: null,
        businessEmail: null,
        address: null,
      },
    });
  });

  it('فیلدهای ناشناس مثل userId، email حسابی و password_hash را نادیده می‌گیرد و افشا نمی‌کند', async () => {
    context = createAccountContext();
    const registered = await registerUser(context, { email: 'owner@example.com' });
    const cookie = getSessionCookie(registered);
    const before = context.db
      .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
      .get('owner@example.com') as { id: number; email: string; password_hash: string };

    const patch = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: {
        userId: before.id + 999,
        id: 1,
        email: 'attacker@example.com',
        password_hash: 'scrypt$1$1$1$x$y',
        accountEmail: 'x@example.com',
        businessName: 'نام تازه',
      },
    });

    expect(patch.statusCode).toBe(200);
    const body = patch.json();
    expect(body).toEqual({
      profile: {
        businessName: 'نام تازه',
        phone: null,
        businessEmail: null,
        address: null,
      },
    });
    expect(Object.keys(body.profile).sort()).toEqual([
      'address',
      'businessEmail',
      'businessName',
      'phone',
    ]);
    expect(patch.body).not.toContain('owner@example.com');
    expect(patch.body).not.toContain('attacker@example.com');
    expect(patch.body).not.toContain('password');
    expect(patch.body).not.toContain('userId');

    const after = context.db
      .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
      .get('owner@example.com') as { id: number; email: string; password_hash: string };
    expect(after).toEqual(before);

    const profileRow = context.db
      .prepare('SELECT user_id, business_name FROM seller_profiles')
      .get() as { user_id: number; business_name: string };
    expect(profileRow.user_id).toBe(before.id);
    expect(profileRow.business_name).toBe('نام تازه');
  });

  it('هر کاربر فقط نمایهٔ خودش را می‌بیند و ویرایش کاربر دیگر روی او اثری ندارد', async () => {
    const setup = await setupTwoUsers();
    context = setup.context;

    const patchA = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie: setup.cookieA },
      payload: { businessName: 'فقط الف', phone: '111' },
    });
    expect(patchA.statusCode).toBe(200);

    const profileA = await context.inject({
      method: 'GET',
      url: '/api/profile',
      headers: { cookie: setup.cookieA },
    });
    const profileB = await context.inject({
      method: 'GET',
      url: '/api/profile',
      headers: { cookie: setup.cookieB },
    });
    const meA = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: setup.cookieA },
    });
    const meB = await context.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: setup.cookieB },
    });

    expect(profileA.json()).toEqual({
      profile: { businessName: 'فقط الف', phone: '111', businessEmail: null, address: null },
    });
    expect(profileB.json()).toEqual({
      profile: { businessName: 'استودیو ب', phone: null, businessEmail: null, address: null },
    });
    expect(meA.json().user.email).toBe('seller.a@example.com');
    expect(meB.json().user.email).toBe('seller.b@example.com');
    expect(profileB.body).not.toContain('seller.a@example.com');
    expect(profileB.body).not.toContain('seller.b@example.com');
    expect(profileB.body).not.toContain('111');
  });

  it.each([
    ['نام کسب‌وکار خالی', { businessName: '   ' }, 'businessName'],
    ['نام کسب‌وکار null', { businessName: null }, 'businessName'],
    ['نام کسب‌وکار غیرمتنی', { businessName: 123 }, 'businessName'],
    ['نام کسب‌وکار بیش از ۱۲۰ کاراکتر', { businessName: 'ن'.repeat(121) }, 'businessName'],
    ['تلفن بیش از ۳۰ کاراکتر', { phone: '1'.repeat(31) }, 'phone'],
    ['تلفن غیرمتنی', { phone: 12345 }, 'phone'],
    ['ایمیل تجاری نامعتبر', { businessEmail: 'not-an-email' }, 'businessEmail'],
    ['ایمیل تجاری بیش از ۲۵۴ کاراکتر', { businessEmail: `${'a'.repeat(250)}@b.co` }, 'businessEmail'],
    ['ایمیل تجاری غیرمتنی', { businessEmail: 42 }, 'businessEmail'],
    ['نشانی بیش از ۵۰۰ کاراکتر', { address: 'ن'.repeat(501) }, 'address'],
    ['نشانی غیرمتنی', { address: ['تهران'] }, 'address'],
  ])('%s را با 400 و کلید فیلد رد می‌کند و داده‌ای تغییر نمی‌کند', async (_label, payload, field) => {
    context = createAccountContext();
    const registered = await registerUser(context);
    const cookie = getSessionCookie(registered);

    const response = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload,
    });

    expect(response.statusCode).toBe(400);
    const body = response.json() as { error: { code: string; fields: Record<string, string> } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(body.error.fields)).toEqual([field]);
    expect(response.body).not.toContain('SQLITE');

    const row = context.db
      .prepare('SELECT business_name, phone, business_email, address FROM seller_profiles')
      .get() as Record<string, unknown>;
    expect(row).toEqual({
      business_name: 'استودیو برگ',
      phone: null,
      business_email: null,
      address: null,
    });
  });

  it('بدنهٔ غیرشیء یا فیلدهای نامعتبر متعدد را یکجا رد می‌کند', async () => {
    context = createAccountContext();
    const registered = await registerUser(context);
    const cookie = getSessionCookie(registered);

    const arrayBody = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: [],
    });
    expect(arrayBody.statusCode).toBe(400);
    expect(arrayBody.json().error.code).toBe('VALIDATION_ERROR');

    const multiple = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: { businessName: '', phone: '1'.repeat(31), address: 'ن'.repeat(501) },
    });
    expect(multiple.statusCode).toBe(400);
    expect(Object.keys(multiple.json().error.fields).sort()).toEqual([
      'address',
      'businessName',
      'phone',
    ]);
  });

  it('مقادیر مرزی مجاز را می‌پذیرد و PATCH خالی بی‌اثر است', async () => {
    context = createAccountContext();
    const registered = await registerUser(context);
    const cookie = getSessionCookie(registered);

    const boundary = {
      businessName: 'ن'.repeat(120),
      phone: '1'.repeat(30),
      businessEmail: `${'a'.repeat(60)}@${'b'.repeat(60)}.com`,
      address: 'ن'.repeat(500),
    };
    const accepted = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: boundary,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json()).toEqual({ profile: boundary });

    const emptyPatch = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: {},
    });
    expect(emptyPatch.statusCode).toBe(200);
    expect(emptyPatch.json()).toEqual({ profile: boundary });
  });

  it('PATCH با کوکی نشست باطل‌شده یا کاربر حذف‌شده دسترسی نمی‌دهد', async () => {
    context = createAccountContext();
    const registered = await registerUser(context);
    const cookie = getSessionCookie(registered);

    context.db.prepare('DELETE FROM users').run();

    const get = await context.inject({ method: 'GET', url: '/api/profile', headers: { cookie } });
    expect(get.statusCode).toBe(401);
    expect(get.json()).toEqual(UNAUTHENTICATED);

    const patch = await context.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: { cookie },
      payload: { businessName: 'بعد از حذف' },
    });
    expect(patch.statusCode).toBe(401);
    expect(patch.json()).toEqual(UNAUTHENTICATED);
  });

  it('رمز عبور فقط برای ورود است و پاسخ‌های حساب هرگز هش رمز یا توکن نشست را برنمی‌گردانند', async () => {
    context = createAccountContext();
    const registered = await registerUser(context, { email: 'secret@example.com' });
    const cookie = getSessionCookie(registered);
    const token = cookie.slice('berg_session='.length);

    for (const response of [
      registered,
      await context.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'secret@example.com', password: TEST_PASSWORD },
      }),
      await context.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } }),
      await context.inject({ method: 'GET', url: '/api/profile', headers: { cookie } }),
      await context.inject({
        method: 'PATCH',
        url: '/api/profile',
        headers: { cookie },
        payload: { businessName: 'تازه' },
      }),
    ]) {
      expect(response.body).not.toContain(TEST_PASSWORD);
      expect(response.body).not.toContain(token);
      expect(response.body).not.toMatch(/scrypt\$/);
      expect(response.body).not.toContain('password_hash');
      expect(response.body).not.toContain('token_hash');
    }
  });
});
