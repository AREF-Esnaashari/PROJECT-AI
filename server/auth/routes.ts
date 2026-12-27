import type { FastifyInstance, FastifyReply } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import {
  validateLoginInput,
  validateProfilePatch,
  validateRegisterInput,
  type AuthPayload,
  type ProfilePayload,
  type SellerProfile,
} from '../../shared/account.js';
import type { ApiErrorBody } from '../../shared/api.js';
import { hashPassword, verifyPassword } from './password.js';
import { LoginRateLimiter, type RateLimitOptions } from './rate-limit.js';
import {
  authenticateRequest,
  createSessionRecord,
  deleteSessionByToken,
  findProfile,
  isUniqueConstraintError,
  type SessionAuth,
} from './service.js';
import { readSessionToken, serializeClearedSessionCookie, serializeSessionCookie } from './cookies.js';

export type AccountRouteOptions = {
  db: DatabaseSync;
  secureCookies: boolean;
  now: () => Date;
  rateLimit?: Partial<RateLimitOptions>;
};

const INVALID_CREDENTIALS_BODY: ApiErrorBody = {
  error: {
    code: 'INVALID_CREDENTIALS',
    message: 'ایمیل یا رمز عبور نادرست است.',
  },
};

const UNAUTHENTICATED_BODY: ApiErrorBody = {
  error: {
    code: 'UNAUTHENTICATED',
    message: 'برای ادامه باید وارد حساب خود شوید.',
  },
};

export function errorBody(code: string, message: string, fields?: Record<string, string>): ApiErrorBody {
  const error: ApiErrorBody['error'] = { code, message };
  if (fields && Object.keys(fields).length > 0) {
    error.fields = fields;
  }
  return { error };
}

function validationReply(reply: FastifyReply, fields?: Record<string, string>) {
  return reply.code(400).send(errorBody('VALIDATION_ERROR', 'ورودی‌ها معتبر نیستند.', fields));
}

function duplicateEmailReply(reply: FastifyReply) {
  return reply.code(409).send(errorBody('CONFLICT', 'این ایمیل قبلاً ثبت شده است.'));
}

let dummyHashPromise: Promise<string> | null = null;

/** هش ساختگی برای اینکه ورود با ایمیل ناشناس از نظر زمان پاسخ شبیه رمز اشتباه باشد. */
function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(randomBytes(16).toString('base64url'));
  return dummyHashPromise;
}

export function registerAccountRoutes(app: FastifyInstance, options: AccountRouteOptions): void {
  const { db, secureCookies, now } = options;
  const rateLimiter = new LoginRateLimiter(options.rateLimit);

  const requireSession = (cookieHeader: string | undefined): SessionAuth | null =>
    authenticateRequest(db, cookieHeader, now().toISOString());

  // ---------- ثبت‌نام ----------
  app.post('/api/auth/register', async (request, reply) => {
    const parsed = validateRegisterInput(request.body);
    if (!parsed.ok) {
      return validationReply(reply, parsed.fields);
    }

    const { email, password, businessName } = parsed.value;

    const duplicate = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (duplicate) {
      return duplicateEmailReply(reply);
    }

    const passwordHash = await hashPassword(password);
    const current = now();
    const nowIso = current.toISOString();
    const previousCookie = request.headers.cookie;

    let userId: number;
    let token: string;
    try {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = db
          .prepare(
            'INSERT INTO users (email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)',
          )
          .run(email, passwordHash, nowIso, nowIso);
        userId = Number(result.lastInsertRowid);
        db.prepare(
          'INSERT INTO seller_profiles (user_id, business_name, updated_at) VALUES (?, ?, ?)',
        ).run(userId, businessName, nowIso);
        token = createSessionRecord(db, userId, current, previousCookie);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        return duplicateEmailReply(reply);
      }
      throw error;
    }

    reply.header('Set-Cookie', serializeSessionCookie(token, secureCookies));
    const payload: AuthPayload = {
      user: { email },
      profile: { businessName, phone: null, businessEmail: null, address: null },
    };
    return reply.code(201).send(payload);
  });

  // ---------- ورود ----------
  app.post('/api/auth/login', async (request, reply) => {
    const parsed = validateLoginInput(request.body);
    if (!parsed.ok) {
      return validationReply(reply, parsed.fields);
    }

    const { email, password } = parsed.value;
    const current = now();
    const nowMs = current.getTime();
    const ip = request.ip || 'unknown';
    const keys = { ipKey: `ip:${ip}`, pairKey: `pair:${ip}\u0000${email}` };

    const decision = rateLimiter.check(keys, nowMs);
    if (!decision.allowed) {
      reply.header('Retry-After', String(decision.retryAfterSeconds));
      return reply
        .code(429)
        .send(errorBody('RATE_LIMITED', 'تلاش‌های ناموفق ورود زیاد بوده است؛ کمی بعد دوباره تلاش کنید.'));
    }

    const user = db
      .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
      .get(email) as { id: number; email: string; password_hash: string } | undefined;

    // برای ایمیل ناشناس هم scrypt اجرا می‌شود تا زمان پاسخ دو حالت نزدیک باشد.
    const storedHash = user?.password_hash ?? (await getDummyHash());
    const passwordOk = await verifyPassword(password, storedHash);

    if (!user || !passwordOk) {
      rateLimiter.recordFailure(keys, nowMs);
      return reply.code(401).send(INVALID_CREDENTIALS_BODY);
    }

    rateLimiter.resetPair(keys.pairKey);
    const token = createSessionRecord(db, user.id, current, request.headers.cookie);
    reply.header('Set-Cookie', serializeSessionCookie(token, secureCookies));

    const payload: AuthPayload = {
      user: { email: user.email },
      profile: findProfile(db, user.id),
    };
    return reply.code(200).send(payload);
  });

  // ---------- خروج ----------
  app.post('/api/auth/logout', async (request, reply) => {
    const token = readSessionToken(request.headers.cookie);
    if (token) {
      deleteSessionByToken(db, token);
    }
    reply.header('Set-Cookie', serializeClearedSessionCookie(secureCookies));
    return reply.code(204).send();
  });

  // ---------- من ----------
  app.get('/api/auth/me', async (request, reply) => {
    const auth = requireSession(request.headers.cookie);
    if (!auth) {
      return reply.code(401).send(UNAUTHENTICATED_BODY);
    }
    const payload: AuthPayload = {
      user: { email: auth.email },
      profile: findProfile(db, auth.userId),
    };
    return reply.code(200).send(payload);
  });

  // ---------- نمایهٔ فروشنده ----------
  app.get('/api/profile', async (request, reply) => {
    const auth = requireSession(request.headers.cookie);
    if (!auth) {
      return reply.code(401).send(UNAUTHENTICATED_BODY);
    }
    const payload: ProfilePayload = { profile: findProfile(db, auth.userId) };
    return reply.code(200).send(payload);
  });

  app.patch('/api/profile', async (request, reply) => {
    const auth = requireSession(request.headers.cookie);
    if (!auth) {
      return reply.code(401).send(UNAUTHENTICATED_BODY);
    }

    const parsed = validateProfilePatch(request.body);
    if (!parsed.ok) {
      return validationReply(reply, parsed.fields);
    }

    const patch = parsed.value;
    const existing = findProfile(db, auth.userId);

    if (!existing && patch.businessName === undefined) {
      return validationReply(reply, {
        businessName: 'نام کسب‌وکار یا فریلنسر را وارد کنید.',
      });
    }

    const base: SellerProfile = existing ?? {
      businessName: '',
      phone: null,
      businessEmail: null,
      address: null,
    };
    const next: SellerProfile = {
      businessName: patch.businessName ?? base.businessName,
      phone: patch.phone !== undefined ? patch.phone : base.phone,
      businessEmail: patch.businessEmail !== undefined ? patch.businessEmail : base.businessEmail,
      address: patch.address !== undefined ? patch.address : base.address,
    };

    db.prepare(
      `INSERT INTO seller_profiles (user_id, business_name, phone, business_email, address, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         business_name = excluded.business_name,
         phone = excluded.phone,
         business_email = excluded.business_email,
         address = excluded.address,
         updated_at = excluded.updated_at`,
    ).run(
      auth.userId,
      next.businessName,
      next.phone,
      next.businessEmail,
      next.address,
      now().toISOString(),
    );

    const payload: ProfilePayload = { profile: next };
    return reply.code(200).send(payload);
  });
}
