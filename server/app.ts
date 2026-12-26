import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import type { HealthErrorResponse, HealthResponse } from '../shared/api.js';

export type BuildAppOptions = {
  db: DatabaseSync;
  logger?: boolean;
  /** اگر مسیر build فرانت داده شود و index.html داشته باشد، همان سرو می‌شود. */
  webRoot?: string | null;
};

const UNAVAILABLE_BODY: HealthErrorResponse = {
  status: 'unavailable',
  error: {
    code: 'SERVICE_UNAVAILABLE',
    message: 'سرویس موقتاً در دسترس نیست.',
  },
};

export function buildApp({ db, logger = false, webRoot = null }: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger,
    bodyLimit: 64 * 1024,
  });

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    );
    return payload;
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

  const hasBuiltWebApp = Boolean(webRoot && existsSync(join(webRoot, 'index.html')));

  if (webRoot && hasBuiltWebApp) {
    app.register(fastifyStatic, {
      root: webRoot,
      prefix: '/',
      index: ['index.html'],
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const pathname = request.url.split('?')[0] ?? '/';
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
