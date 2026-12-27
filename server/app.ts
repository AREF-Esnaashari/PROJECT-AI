import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import type { HealthErrorResponse, HealthResponse } from '../shared/api.js';
import { registerAccountRoutes, errorBody } from './auth/routes.js';
import type { RateLimitOptions } from './auth/rate-limit.js';
import { DEFAULT_ALLOWED_ORIGINS } from './config.js';

export type BuildAppOptions = {
  db: DatabaseSync;
  logger?: boolean;
  /** اگر مسیر build فرانت داده شود و index.html داشته باشد، همان سرو می‌شود. */
  webRoot?: string | null;
  /** مبدأهای مجاز مرورگر برای درخواست‌های تغییردهنده؛ مبدأ خود سرور هم خودکار مجاز است. */
  allowedOrigins?: string[];
  /** در production روشن می‌شود تا کوکی نشست پرچم Secure بگیرد. */
  secureCookies?: boolean;
  /** ساعت قابل‌تزریق برای تست انقضا و پنجرهٔ محدودیت نرخ. */
  now?: () => Date;
  rateLimit?: Partial<RateLimitOptions>;
};

const UNAVAILABLE_BODY: HealthErrorResponse = {
  status: 'unavailable',
  error: {
    code: 'SERVICE_UNAVAILABLE',
    message: 'سرویس موقتاً در دسترس نیست.',
  },
};

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function getPathname(url: string): string {
  return url.split('?')[0] ?? '/';
}

function isApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}

export function buildApp({
  db,
  logger = false,
  webRoot = null,
  allowedOrigins = DEFAULT_ALLOWED_ORIGINS,
  secureCookies = false,
  now = () => new Date(),
  rateLimit,
}: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger,
    bodyLimit: 64 * 1024,
  });

  // فقط JSON پذیرفته می‌شود؛ پارسر پیش‌فرض text/plain حذف می‌شود تا درخواست غیر JSON به 415 بخورد.
  app.removeContentTypeParser('text/plain');

  const configuredOrigins = new Set<string>();
  for (const origin of allowedOrigins) {
    const normalized = normalizeOrigin(origin);
    if (normalized) {
      configuredOrigins.add(normalized);
    }
  }

  // بررسی Origin/Referer برای همهٔ درخواست‌های تغییردهندهٔ /api، حتی ورود و ثبت‌نام.
  app.addHook('onRequest', async (request, reply) => {
    const method = request.method.toUpperCase();
    const pathname = getPathname(request.url);
    if (!MUTATING_METHODS.has(method) || !isApiPath(pathname)) {
      return;
    }

    const originHeader = request.headers.origin;
    let candidateOrigin: string | null = null;

    if (typeof originHeader === 'string' && originHeader.trim() !== '') {
      candidateOrigin = normalizeOrigin(originHeader.trim());
    } else {
      const refererHeader = request.headers.referer;
      if (typeof refererHeader === 'string' && refererHeader.trim() !== '') {
        try {
          const refererUrl = new URL(refererHeader.trim());
          if (refererUrl.protocol === 'http:' || refererUrl.protocol === 'https:') {
            candidateOrigin = refererUrl.origin;
          }
        } catch {
          candidateOrigin = null;
        }
      }
    }

    const allowed = new Set(configuredOrigins);
    const host = request.headers.host;
    if (typeof host === 'string' && host.trim() !== '') {
      const selfOrigin = normalizeOrigin(`${request.protocol}://${host.trim()}`);
      if (selfOrigin) {
        allowed.add(selfOrigin);
      }
    }

    if (!candidateOrigin || !allowed.has(candidateOrigin)) {
      return reply.code(403).send(errorBody('CSRF_REJECTED', 'مبدأ درخواست معتبر نیست.'));
    }
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    );
    if (isApiPath(getPathname(request.url))) {
      reply.header('Cache-Control', 'no-store');
    }
    return payload;
  });

  app.setErrorHandler((error, request, reply) => {
    const fastifyError = error as { statusCode?: unknown; code?: unknown };
    const statusCode = typeof fastifyError.statusCode === 'number' ? fastifyError.statusCode : 500;
    const errorCode = fastifyError.code;

    if (statusCode === 413) {
      return reply.code(413).send(errorBody('PAYLOAD_TOO_LARGE', 'حجم درخواست بیش از حد مجاز است.'));
    }
    if (statusCode === 415) {
      return reply
        .code(415)
        .send(errorBody('UNSUPPORTED_MEDIA_TYPE', 'نوع محتوای درخواست پشتیبانی نمی‌شود.'));
    }
    if (
      statusCode === 400 &&
      (errorCode === 'FST_ERR_CTP_EMPTY_JSON_BODY' ||
        errorCode === 'FST_ERR_CTP_INVALID_JSON_BODY' ||
        errorCode === 'FST_ERR_CTP_INVALID_CONTENT_LENGTH')
    ) {
      return reply.code(400).send(errorBody('VALIDATION_ERROR', 'بدنهٔ درخواست JSON معتبر نیست.'));
    }
    if (statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send(errorBody('VALIDATION_ERROR', 'ورودی‌ها معتبر نیستند.'));
    }

    request.log.error({ err: error }, 'unexpected error');
    return reply.code(500).send(errorBody('INTERNAL_ERROR', 'خطای غیرمنتظره‌ای رخ داد.'));
  });

  app.get('/api/health', async (_request, reply) => {
    try {
      const row = db
        .prepare("SELECT value FROM app_meta WHERE key = 'schema_version'")
        .get() as { value?: unknown } | undefined;

      if (!row || typeof row.value !== 'string') {
        return reply.code(503).send(UNAVAILABLE_BODY);
      }

      const body: HealthResponse = {
        status: 'ok',
        database: 'ok',
        schemaVersion: row.value,
      };
      return reply.code(200).send(body);
    } catch (error) {
      app.log.error({ err: error }, 'health check failed');
      return reply.code(503).send(UNAVAILABLE_BODY);
    }
  });

  registerAccountRoutes(app, { db, secureCookies, now, rateLimit });

  const hasBuiltWebApp = Boolean(webRoot && existsSync(join(webRoot, 'index.html')));

  if (webRoot && hasBuiltWebApp) {
    app.register(fastifyStatic, {
      root: webRoot,
      prefix: '/',
      index: ['index.html'],
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const pathname = getPathname(request.url);
    const isApiRequest = pathname.startsWith('/api/');
    const acceptsHtml = request.headers.accept?.includes('text/html') ?? false;
    const looksLikeFile = /\.[a-z0-9]+$/i.test(pathname);
    const wantsWebPage =
      request.method === 'GET' && !isApiRequest && acceptsHtml && !looksLikeFile;

    if (webRoot && wantsWebPage && existsSync(join(webRoot, 'index.html'))) {
      return reply.type('text/html; charset=utf-8').sendFile('index.html');
    }

    return reply.code(404).send({
      error: {
        code: 'NOT_FOUND',
        message: 'مسیر مورد نظر پیدا نشد.',
      },
    });
  });

  return app;
}
