import type {
  AuthPayload,
  LoginInput,
  ProfilePatch,
  ProfilePayload,
  RegisterInput,
} from '../../../shared/account';

/**
 * خطای یکنواخت API برگ برای فرم‌ها.
 * توکن نشست فقط در کوکی HttpOnly می‌ماند و هیچ‌جای JS ذخیره نمی‌شود.
 */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly retryAfterSeconds: number | null;

  constructor(
    status: number,
    code: string,
    message: string,
    fields: Record<string, string> = {},
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

type ApiErrorShape = {
  error?: {
    code?: unknown;
    message?: unknown;
    fields?: unknown;
  };
};

function readFields(rawFields: unknown): Record<string, string> {
  const fields: Record<string, string> = {};
  if (typeof rawFields === 'object' && rawFields !== null && !Array.isArray(rawFields)) {
    for (const [key, value] of Object.entries(rawFields as Record<string, unknown>)) {
      if (typeof value === 'string') {
        fields[key] = value;
      }
    }
  }
  return fields;
}

async function request<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  const init: RequestInit = { method, headers, credentials: 'same-origin' };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiRequestError(0, 'NETWORK_ERROR', 'ارتباط با سرور برقرار نشد. دوباره تلاش کن.');
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const errorShape = (data as ApiErrorShape | null)?.error;
    const code = typeof errorShape?.code === 'string' ? errorShape.code : 'UNKNOWN_ERROR';
    const message =
      typeof errorShape?.message === 'string' && errorShape.message.length > 0
        ? errorShape.message
        : 'درخواست ناموفق بود. دوباره تلاش کن.';
    const retryHeader = response.headers?.get?.('Retry-After') ?? null;
    const retryAfterSeconds =
      retryHeader !== null && /^\d+$/.test(retryHeader.trim()) ? Number(retryHeader.trim()) : null;

    throw new ApiRequestError(response.status, code, message, readFields(errorShape?.fields), retryAfterSeconds);
  }

  return data as T;
}

export function fetchCurrentAccount(): Promise<AuthPayload> {
  return request<AuthPayload>('/api/auth/me');
}

export function registerAccount(input: RegisterInput): Promise<AuthPayload> {
  return request<AuthPayload>('/api/auth/register', { method: 'POST', body: input });
}

export function loginAccount(input: LoginInput): Promise<AuthPayload> {
  return request<AuthPayload>('/api/auth/login', { method: 'POST', body: input });
}

export function logoutAccount(): Promise<void> {
  return request<void>('/api/auth/logout', { method: 'POST', body: {} });
}

export function fetchProfile(): Promise<ProfilePayload> {
  return request<ProfilePayload>('/api/profile');
}

export function updateProfile(patch: ProfilePatch): Promise<ProfilePayload> {
  return request<ProfilePayload>('/api/profile', { method: 'PATCH', body: patch });
}
