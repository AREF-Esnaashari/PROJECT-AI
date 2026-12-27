import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_LIMITS,
  isValidEmail,
  LOGIN_RATE_LIMIT,
  normalizeEmail,
  PASSWORD_RECOVERY_NOTICE,
  SESSION_MAX_AGE_SECONDS,
  validateLoginInput,
  validateProfilePatch,
  validateRegisterInput,
} from './account.js';

describe('قواعد مشترک حساب کاربری', () => {
  it('ثابت‌های معماری را مطابق docs/architecture.md نگه می‌دارد', () => {
    expect(ACCOUNT_LIMITS).toEqual({
      emailMaxLength: 254,
      passwordMinLength: 10,
      passwordMaxLength: 128,
      businessNameMaxLength: 120,
      phoneMaxLength: 30,
      businessEmailMaxLength: 254,
      addressMaxLength: 500,
    });
    expect(SESSION_MAX_AGE_SECONDS).toBe(1_209_600);
    expect(LOGIN_RATE_LIMIT).toEqual({
      windowMs: 15 * 60 * 1000,
      maxFailuresPerIpAndEmail: 10,
      maxFailuresPerIp: 50,
    });
    expect(PASSWORD_RECOVERY_NOTICE).toContain('بازیابی رمز عبور');
    expect(PASSWORD_RECOVERY_NOTICE).toContain('تأیید ایمیل');
  });

  it('ایمیل را trim و lowercase می‌کند و قالب‌های معتبر و نامعتبر را تشخیص می‌دهد', () => {
    expect(normalizeEmail('  Seller@Example.COM ')).toBe('seller@example.com');

    for (const valid of [
      'a@example.com',
      'first.last+tag@sub.example.co',
      'USER_1@Example-Domain.org',
      'a@b.co',
    ]) {
      expect(isValidEmail(valid), valid).toBe(true);
    }

    for (const invalid of [
      '',
      'plainaddress',
      '@example.com',
      'user@',
      'user@localhost',
      'user@@example.com',
      'user@example',
      'user name@example.com',
      'user@exam ple.com',
      '.user@example.com',
      'user.@example.com',
      'us..er@example.com',
      'user@.example.com',
      'user@example..com',
      `${'a'.repeat(250)}@b.co`,
      `${'a'.repeat(65)}@example.com`,
    ]) {
      expect(isValidEmail(invalid), invalid).toBe(false);
    }
  });

  it('اعتبارسنجی ثبت‌نام مقدارهای نرمال‌شده را برمی‌گرداند و مرزها را رعایت می‌کند', () => {
    const ok = validateRegisterInput({
      email: '  Owner@Example.COM ',
      password: 'correct-horse-battery',
      businessName: '  استودیو برگ  ',
    });
    expect(ok).toEqual({
      ok: true,
      value: {
        email: 'owner@example.com',
        password: 'correct-horse-battery',
        businessName: 'استودیو برگ',
      },
    });

    // رمز trim نمی‌شود.
    const spacedPassword = validateRegisterInput({
      email: 'owner@example.com',
      password: '  ten chars  ',
      businessName: 'برگ',
    });
    expect(spacedPassword.ok && spacedPassword.value.password).toBe('  ten chars  ');

    const boundary = validateRegisterInput({
      email: 'a@b.co',
      password: 'p'.repeat(128),
      businessName: 'ن'.repeat(120),
    });
    expect(boundary.ok).toBe(true);

    const bad = validateRegisterInput({ email: 'bad', password: 'short', businessName: '  ' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(Object.keys(bad.fields).sort()).toEqual(['businessName', 'email', 'password']);
    }

    const tooLong = validateRegisterInput({
      email: `${'a'.repeat(250)}@b.co`,
      password: 'p'.repeat(129),
      businessName: 'ن'.repeat(121),
    });
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) {
      expect(Object.keys(tooLong.fields).sort()).toEqual(['businessName', 'email', 'password']);
    }
  });

  it('اعتبارسنجی ورود حداقل طول رمز را تحمیل نمی‌کند ولی خالی و بیش از حد را رد می‌کند', () => {
    expect(validateLoginInput({ email: ' A@Example.com ', password: 'short' })).toEqual({
      ok: true,
      value: { email: 'a@example.com', password: 'short' },
    });
    expect(validateLoginInput({ email: 'a@example.com', password: '' }).ok).toBe(false);
    expect(validateLoginInput({ email: 'a@example.com', password: 'p'.repeat(129) }).ok).toBe(false);
    expect(validateLoginInput(null).ok).toBe(false);
  });

  it('پچ نمایه فیلدهای اختیاری خالی/null را پاک می‌کند و نامعتبرها را با کلید فیلد رد می‌کند', () => {
    expect(
      validateProfilePatch({
        businessName: '  استودیو برگ ',
        phone: '   ',
        businessEmail: ' BIZ@Example.com ',
        address: null,
        unknownField: 'ignored',
      }),
    ).toEqual({
      ok: true,
      value: {
        businessName: 'استودیو برگ',
        phone: null,
        businessEmail: 'biz@example.com',
        address: null,
      },
    });

    expect(validateProfilePatch({})).toEqual({ ok: true, value: {} });
    expect(validateProfilePatch(null)).toEqual({ ok: false, fields: {} });
    expect(validateProfilePatch([])).toEqual({ ok: false, fields: {} });

    const bad = validateProfilePatch({
      businessName: '',
      phone: '1'.repeat(31),
      businessEmail: 'not-an-email',
      address: 'ن'.repeat(501),
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(Object.keys(bad.fields).sort()).toEqual([
        'address',
        'businessEmail',
        'businessName',
        'phone',
      ]);
    }

    const wrongTypes = validateProfilePatch({
      businessName: 1,
      phone: {},
      businessEmail: 5,
      address: [],
    });
    expect(wrongTypes.ok).toBe(false);
    if (!wrongTypes.ok) {
      expect(Object.keys(wrongTypes.fields).sort()).toEqual([
        'address',
        'businessEmail',
        'businessName',
        'phone',
      ]);
    }

    const boundary = validateProfilePatch({
      businessName: 'ن'.repeat(120),
      phone: '1'.repeat(30),
      businessEmail: `${'a'.repeat(60)}@${'b'.repeat(60)}.com`,
      address: 'ن'.repeat(500),
    });
    expect(boundary.ok).toBe(true);
  });
});
