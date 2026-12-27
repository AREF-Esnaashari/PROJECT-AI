/**
 * قواعد مشترک حساب کاربری و نمایهٔ فروشنده بین سرور و مرورگر.
 * این فایل خالص است و هیچ import از node، دیتابیس یا React ندارد.
 * مرجع اصلی: docs/architecture.md بخش‌های ۶ و ۷.
 */

export const ACCOUNT_LIMITS = {
  emailMaxLength: 254,
  passwordMinLength: 10,
  passwordMaxLength: 128,
  businessNameMaxLength: 120,
  phoneMaxLength: 30,
  businessEmailMaxLength: 254,
  addressMaxLength: 500,
} as const;

export const SESSION_COOKIE_NAME = 'berg_session';
export const SESSION_TTL_DAYS = 14;
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * SESSION_TTL_DAYS;

export const LOGIN_RATE_LIMIT = {
  windowMs: 15 * 60 * 1000,
  maxFailuresPerIpAndEmail: 10,
  maxFailuresPerIp: 50,
} as const;

export const PASSWORD_RECOVERY_NOTICE =
  'در نسخهٔ MVP بازیابی رمز عبور و تأیید ایمیل وجود ندارد؛ رمز عبور را در جای امن نگه دارید.';

export type AccountUser = {
  email: string;
};

export type SellerProfile = {
  businessName: string;
  phone: string | null;
  businessEmail: string | null;
  address: string | null;
};

export type AuthPayload = {
  user: AccountUser;
  profile: SellerProfile | null;
};

export type ProfilePayload = {
  profile: SellerProfile | null;
};

export type RegisterInput = {
  email: string;
  password: string;
  businessName: string;
};

export type LoginInput = {
  email: string;
  password: string;
};

export type ProfilePatch = {
  businessName?: string;
  phone?: string | null;
  businessEmail?: string | null;
  address?: string | null;
};

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; fields: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** قالب ایمیل: یک @، بخش محلی و دامنهٔ دارای نقطه، بدون فاصله و بدون نقطهٔ ابتدایی/انتهایی/تکراری. */
export function isValidEmail(value: string): boolean {
  if (value.length === 0 || value.length > ACCOUNT_LIMITS.emailMaxLength) {
    return false;
  }
  if (/\s/.test(value)) {
    return false;
  }

  const atIndex = value.indexOf('@');
  if (atIndex <= 0 || atIndex !== value.lastIndexOf('@')) {
    return false;
  }

  const local = value.slice(0, atIndex);
  const domain = value.slice(atIndex + 1);

  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return false;
  }
  if (
    domain.length === 0 ||
    domain.length > 253 ||
    !domain.includes('.') ||
    domain.startsWith('.') ||
    domain.endsWith('.') ||
    domain.includes('..')
  ) {
    return false;
  }

  return /^[a-z0-9\u0080-\uffff-]+(\.[a-z0-9\u0080-\uffff-]+)+$/i.test(domain);
}

function validateEmail(rawEmail: unknown): { value?: string; error?: string } {
  if (typeof rawEmail !== 'string' || rawEmail.trim() === '') {
    return { error: 'ایمیل را وارد کنید.' };
  }
  const email = normalizeEmail(rawEmail);
  if (email.length > ACCOUNT_LIMITS.emailMaxLength) {
    return { error: 'ایمیل حداکثر ۲۵۴ کاراکتر است.' };
  }
  if (!isValidEmail(email)) {
    return { error: 'قالب ایمیل معتبر نیست.' };
  }
  return { value: email };
}

export function validateRegisterInput(input: unknown): ValidationResult<RegisterInput> {
  const fields: Record<string, string> = {};
  const record = isRecord(input) ? input : {};

  const emailResult = validateEmail(record.email);
  if (emailResult.error) {
    fields.email = emailResult.error;
  }

  let password = '';
  if (typeof record.password !== 'string' || record.password.length === 0) {
    fields.password = 'رمز عبور را وارد کنید.';
  } else {
    password = record.password;
    if (password.length < ACCOUNT_LIMITS.passwordMinLength) {
      fields.password = 'رمز عبور باید حداقل ۱۰ کاراکتر باشد.';
    } else if (password.length > ACCOUNT_LIMITS.passwordMaxLength) {
      fields.password = 'رمز عبور حداکثر ۱۲۸ کاراکتر است.';
    }
  }

  let businessName = '';
  if (typeof record.businessName !== 'string' || record.businessName.trim() === '') {
    fields.businessName = 'نام کسب‌وکار یا فریلنسر را وارد کنید.';
  } else {
    businessName = record.businessName.trim();
    if (businessName.length > ACCOUNT_LIMITS.businessNameMaxLength) {
      fields.businessName = 'نام کسب‌وکار حداکثر ۱۲۰ کاراکتر است.';
    }
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields };
  }

  return {
    ok: true,
    value: { email: emailResult.value ?? '', password, businessName },
  };
}

export function validateLoginInput(input: unknown): ValidationResult<LoginInput> {
  const fields: Record<string, string> = {};
  const record = isRecord(input) ? input : {};

  const emailResult = validateEmail(record.email);
  if (emailResult.error) {
    fields.email = emailResult.error;
  }

  let password = '';
  if (typeof record.password !== 'string' || record.password.length === 0) {
    fields.password = 'رمز عبور را وارد کنید.';
  } else if (record.password.length > ACCOUNT_LIMITS.passwordMaxLength) {
    fields.password = 'رمز عبور حداکثر ۱۲۸ کاراکتر است.';
  } else {
    password = record.password;
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields };
  }

  return {
    ok: true,
    value: { email: emailResult.value ?? '', password },
  };
}

function validateOptionalText(
  rawValue: unknown,
  maxLength: number,
  messages: { type: string; tooLong: string },
): { value?: string | null; error?: string } {
  if (rawValue === null) {
    return { value: null };
  }
  if (typeof rawValue !== 'string') {
    return { error: messages.type };
  }
  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return { value: null };
  }
  if (trimmed.length > maxLength) {
    return { error: messages.tooLong };
  }
  return { value: trimmed };
}

export function validateProfilePatch(input: unknown): ValidationResult<ProfilePatch> {
  if (!isRecord(input)) {
    return { ok: false, fields: {} };
  }

  const fields: Record<string, string> = {};
  const patch: ProfilePatch = {};

  if (input.businessName !== undefined) {
    if (typeof input.businessName !== 'string' || input.businessName.trim() === '') {
      fields.businessName = 'نام کسب‌وکار یا فریلنسر را وارد کنید.';
    } else if (input.businessName.trim().length > ACCOUNT_LIMITS.businessNameMaxLength) {
      fields.businessName = 'نام کسب‌وکار حداکثر ۱۲۰ کاراکتر است.';
    } else {
      patch.businessName = input.businessName.trim();
    }
  }

  if (input.phone !== undefined) {
    const result = validateOptionalText(input.phone, ACCOUNT_LIMITS.phoneMaxLength, {
      type: 'تلفن باید متن باشد.',
      tooLong: 'تلفن حداکثر ۳۰ کاراکتر است.',
    });
    if (result.error) {
      fields.phone = result.error;
    } else {
      patch.phone = result.value ?? null;
    }
  }

  if (input.businessEmail !== undefined) {
    const rawValue = input.businessEmail;
    if (rawValue === null) {
      patch.businessEmail = null;
    } else if (typeof rawValue !== 'string') {
      fields.businessEmail = 'ایمیل تجاری باید متن باشد.';
    } else {
      const normalized = rawValue.trim().toLowerCase();
      if (normalized.length === 0) {
        patch.businessEmail = null;
      } else if (normalized.length > ACCOUNT_LIMITS.businessEmailMaxLength) {
        fields.businessEmail = 'ایمیل تجاری حداکثر ۲۵۴ کاراکتر است.';
      } else if (!isValidEmail(normalized)) {
        fields.businessEmail = 'ایمیل تجاری معتبر نیست.';
      } else {
        patch.businessEmail = normalized;
      }
    }
  }

  if (input.address !== undefined) {
    const result = validateOptionalText(input.address, ACCOUNT_LIMITS.addressMaxLength, {
      type: 'نشانی باید متن باشد.',
      tooLong: 'نشانی حداکثر ۵۰۰ کاراکتر است.',
    });
    if (result.error) {
      fields.address = result.error;
    } else {
      patch.address = result.value ?? null;
    }
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields };
  }

  return { ok: true, value: patch };
}
