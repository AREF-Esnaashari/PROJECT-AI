// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from './router';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

function jsonResponse(
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
): Response {
  const lowerHeaders = Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => lowerHeaders[name.toLowerCase()] ?? null },
    json: async () => body,
  } as unknown as Response;
}

function mockFetch(handler: Handler) {
  const mock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init ?? {}),
  );
  vi.stubGlobal('fetch', mock);
  return mock;
}

function calls(mock: ReturnType<typeof vi.fn>, url: string, method = 'GET'): RequestInit[] {
  return mock.mock.calls
    .filter(
      ([input, init]) =>
        String(input) === url && (((init as RequestInit | undefined)?.method ?? 'GET') === method),
    )
    .map(([, init]) => (init as RequestInit | undefined) ?? {});
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

function typeInto(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const ACCOUNT = {
  user: { email: 'seller@example.com' },
  profile: {
    businessName: 'استودیو برگ',
    phone: null,
    businessEmail: null,
    address: null,
  },
};

const UNAUTHENTICATED_BODY = {
  error: { code: 'UNAUTHENTICATED', message: 'برای ادامه باید وارد حساب خود شوید.' },
};

const RECOVERY_NOTICE = /بازیابی رمز عبور و تأیید ایمیل وجود ندارد/;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('فرم ثبت‌نام', () => {
  it('پیام محدودیت بازیابی رمز را نشان می‌دهد و ورودی خالی را قبل از درخواست به سرور اعتبارسنجی می‌کند', async () => {
    const fetchMock = mockFetch((url) => {
      if (url === '/api/auth/me') {
        return jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${url}`);
    });

    renderAt('/register');

    expect(await screen.findByLabelText('ایمیل')).toBeInTheDocument();
    expect(screen.getByText(RECOVERY_NOTICE)).toBeVisible();
    expect(screen.getByLabelText('نام کسب‌وکار یا فریلنسر')).toBeInTheDocument();
    expect(screen.getByLabelText('رمز عبور')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'ساخت حساب و ورود' }));

    expect(await screen.findByText('ایمیل را وارد کنید.')).toBeVisible();
    expect(screen.getByText('رمز عبور را وارد کنید.')).toBeVisible();
    expect(screen.getByText('نام کسب‌وکار یا فریلنسر را وارد کنید.')).toBeVisible();
    expect(screen.getByLabelText('ایمیل')).toHaveAttribute('aria-invalid', 'true');
    expect(calls(fetchMock, '/api/auth/register', 'POST')).toHaveLength(0);
  });

  it('رمز کوتاه و ایمیل نامعتبر را در فرم نشان می‌دهد', async () => {
    const fetchMock = mockFetch((url) => {
      if (url === '/api/auth/me') {
        return jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${url}`);
    });

    renderAt('/register');
    await screen.findByLabelText('ایمیل');

    typeInto('نام کسب‌وکار یا فریلنسر', 'استودیو برگ');
    typeInto('ایمیل', 'not-an-email');
    typeInto('رمز عبور', 'short');
    fireEvent.click(screen.getByRole('button', { name: 'ساخت حساب و ورود' }));

    expect(await screen.findByText('قالب ایمیل معتبر نیست.')).toBeVisible();
    expect(screen.getByText('رمز عبور باید حداقل ۱۰ کاراکتر باشد.')).toBeVisible();
    expect(calls(fetchMock, '/api/auth/register', 'POST')).toHaveLength(0);
  });

  it('ثبت‌نام موفق را انجام می‌دهد، وارد حساب می‌شود و پوستهٔ محافظت‌شده را با نام کسب‌وکار نشان می‌دهد', async () => {
    const fetchMock = mockFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/me' && method === 'GET') {
        return jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      if (url === '/api/auth/register' && method === 'POST') {
        return jsonResponse(201, ACCOUNT);
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    const router = renderAt('/register');
    await screen.findByLabelText('ایمیل');

    typeInto('نام کسب‌وکار یا فریلنسر', 'استودیو برگ');
    typeInto('ایمیل', 'seller@example.com');
    typeInto('رمز عبور', 'correct-horse-battery');
    fireEvent.click(screen.getByRole('button', { name: 'ساخت حساب و ورود' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'سلام، استودیو برگ' }),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe('/app');
    expect(screen.getByText('seller@example.com')).toBeVisible();
    expect(screen.getByLabelText('نام کسب‌وکار یا فریلنسر')).toHaveValue('استودیو برگ');
    expect(screen.getByRole('button', { name: 'خروج از حساب' })).toBeVisible();

    const registerCalls = calls(fetchMock, '/api/auth/register', 'POST');
    expect(registerCalls).toHaveLength(1);
    expect(JSON.parse(String(registerCalls[0]?.body))).toEqual({
      businessName: 'استودیو برگ',
      email: 'seller@example.com',
      password: 'correct-horse-battery',
    });
  });

  it('ایمیل تکراری را با پیام روشن و لینک ورود نشان می‌دهد', async () => {
    mockFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      if (url === '/api/auth/register' && method === 'POST') {
        return jsonResponse(409, {
          error: { code: 'CONFLICT', message: 'این ایمیل قبلاً ثبت شده است.' },
        });
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    const router = renderAt('/register');
    await screen.findByLabelText('ایمیل');

    typeInto('نام کسب‌وکار یا فریلنسر', 'استودیو برگ');
    typeInto('ایمیل', 'seller@example.com');
    typeInto('رمز عبور', 'correct-horse-battery');
    fireEvent.click(screen.getByRole('button', { name: 'ساخت حساب و ورود' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('این ایمیل قبلاً ثبت شده است. اگر حساب داری وارد شو.');
    expect(screen.getByRole('link', { name: 'رفتن به صفحهٔ ورود' })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(router.state.location.pathname).toBe('/register');
  });
});

describe('فرم ورود', () => {
  it('اعتبارنامهٔ نادرست را با پیام یکسان نشان می‌دهد و پیام محدودیت بازیابی رمز را دارد', async () => {
    const fetchMock = mockFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      if (url === '/api/auth/login' && method === 'POST') {
        return jsonResponse(401, {
          error: { code: 'INVALID_CREDENTIALS', message: 'ایمیل یا رمز عبور نادرست است.' },
        });
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    renderAt('/login');
    await screen.findByLabelText('ایمیل');
    expect(screen.getByText(RECOVERY_NOTICE)).toBeVisible();

    typeInto('ایمیل', 'seller@example.com');
    typeInto('رمز عبور', 'wrong-password-123');
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حساب' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('ایمیل یا رمز عبور نادرست است.');
    expect(calls(fetchMock, '/api/auth/login', 'POST')).toHaveLength(1);
  });

  it('در حالت محدودیت نرخ پیام با مدت انتظار نشان می‌دهد', async () => {
    mockFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      if (url === '/api/auth/login' && method === 'POST') {
        return jsonResponse(
          429,
          { error: { code: 'RATE_LIMITED', message: 'تلاش‌های ناموفق ورود زیاد بوده است؛ کمی بعد دوباره تلاش کنید.' } },
          { 'Retry-After': '300' },
        );
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    renderAt('/login');
    await screen.findByLabelText('ایمیل');

    typeInto('ایمیل', 'seller@example.com');
    typeInto('رمز عبور', 'wrong-password-123');
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حساب' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('تلاش‌های ناموفق ورود زیاد بوده است.');
    expect(alert).toHaveTextContent('حدود ۵ دقیقهٔ دیگر دوباره تلاش کن.');
  });

  it('در حین ارسال دکمه را غیرفعال و متن بارگذاری را نشان می‌دهد', async () => {
    let resolveLogin!: (response: Response) => void;
    const pendingLogin = new Promise<Response>((resolve) => {
      resolveLogin = resolve;
    });

    mockFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/me') {
        return jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      if (url === '/api/auth/login' && method === 'POST') {
        return pendingLogin;
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    renderAt('/login');
    await screen.findByLabelText('ایمیل');

    typeInto('ایمیل', 'seller@example.com');
    typeInto('رمز عبور', 'correct-horse-battery');
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حساب' }));

    const pendingButton = await screen.findByRole('button', { name: 'در حال ورود…' });
    expect(pendingButton).toBeDisabled();

    await act(async () => {
      resolveLogin(jsonResponse(200, ACCOUNT));
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'سلام، استودیو برگ' }),
    ).toBeVisible();
  });
});

describe('مسیر محافظت‌شده /app', () => {
  it('در حالت بارگذاری اولیه فقط انتظار نشان می‌دهد؛ نه محتوای حساب را لو می‌دهد و نه زودهنگام ریدایرکت می‌کند', async () => {
    let resolveMe!: (response: Response) => void;
    const pendingMe = new Promise<Response>((resolve) => {
      resolveMe = resolve;
    });

    mockFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/me' && method === 'GET') {
        return pendingMe;
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    const router = renderAt('/app');

    expect(screen.getByText('در حال بررسی حساب…')).toBeVisible();
    expect(screen.queryByRole('heading', { name: /سلام،/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('نام کسب‌وکار یا فریلنسر')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'خروج از حساب' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ورود به حساب' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/app');

    await act(async () => {
      resolveMe(jsonResponse(401, UNAUTHENTICATED_BODY));
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByRole('button', { name: 'ورود به حساب' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: /سلام،/ })).not.toBeInTheDocument();
  });

  it('با نشست معتبر پوستهٔ حساب را نشان می‌دهد و بعد از ورود از صفحهٔ login به /app برمی‌گردد', async () => {
    let authenticated = false;
    const fetchMock = mockFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/me' && method === 'GET') {
        return authenticated
          ? jsonResponse(200, ACCOUNT)
          : jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      if (url === '/api/auth/login' && method === 'POST') {
        authenticated = true;
        return jsonResponse(200, ACCOUNT);
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    const router = renderAt('/app');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));

    await screen.findByLabelText('ایمیل');
    typeInto('ایمیل', 'seller@example.com');
    typeInto('رمز عبور', 'correct-horse-battery');
    fireEvent.click(screen.getByRole('button', { name: 'ورود به حساب' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'سلام، استودیو برگ' }),
    ).toBeVisible();
    await waitFor(() => expect(router.state.location.pathname).toBe('/app'));
    expect(calls(fetchMock, '/api/auth/login', 'POST')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'ورود به حساب' })).not.toBeInTheDocument();
  });

  it('کاربر بدون نشست را به /login هدایت می‌کند و فرم ورود را نشان می‌دهد', async () => {
    mockFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/me' && method === 'GET') {
        return jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    const router = renderAt('/app');

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByRole('heading', { name: 'ورود به حساب' })).toBeVisible();
    expect(screen.queryByLabelText('نام کسب‌وکار یا فریلنسر')).not.toBeInTheDocument();
  });
});

describe('پوستهٔ حساب و ویرایش نمایه', () => {
  function setupAuthenticated(handler: Handler) {
    return mockFetch((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/me' && method === 'GET') {
        return jsonResponse(200, ACCOUNT);
      }
      return handler(url, init);
    });
  }

  it('نمایه را از سرور نشان می‌دهد، ویرایش می‌کند و پیام موفقیت و مقدار نرمال‌شدهٔ سرور را نمایش می‌دهد', async () => {
    const fetchMock = setupAuthenticated((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/profile' && method === 'PATCH') {
        return jsonResponse(200, {
          profile: {
            businessName: 'استودیوی نو',
            phone: '0912 123 4567',
            businessEmail: 'biz@example.com',
            address: 'تهران، خیابان اول',
          },
        });
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    renderAt('/app');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'سلام، استودیو برگ' }),
    ).toBeVisible();
    expect(screen.getByLabelText('نام کسب‌وکار یا فریلنسر')).toHaveValue('استودیو برگ');
    expect(screen.getByLabelText('تلفن')).toHaveValue('');
    expect(screen.getByLabelText('ایمیل تجاری (اختیاری)')).toHaveValue('');

    typeInto('نام کسب‌وکار یا فریلنسر', '  استودیوی نو  ');
    typeInto('تلفن', ' 0912 123 4567 ');
    typeInto('ایمیل تجاری (اختیاری)', 'BIZ@Example.com');
    typeInto('نشانی', ' تهران، خیابان اول ');
    fireEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ نمایه' }));

    expect(await screen.findByText('نمایه ذخیره شد.')).toBeVisible();
    expect(
      screen.getByRole('heading', { level: 1, name: 'سلام، استودیوی نو' }),
    ).toBeVisible();
    expect(screen.getByLabelText('نام کسب‌وکار یا فریلنسر')).toHaveValue('استودیوی نو');
    expect(screen.getByLabelText('تلفن')).toHaveValue('0912 123 4567');
    expect(screen.getByLabelText('ایمیل تجاری (اختیاری)')).toHaveValue('biz@example.com');
    expect(screen.getByLabelText('نشانی')).toHaveValue('تهران، خیابان اول');

    const patchCalls = calls(fetchMock, '/api/profile', 'PATCH');
    expect(patchCalls).toHaveLength(1);
    // فرم همان قواعد مشترک سرور را روی ورودی اجرا و مقدار نرمال‌شده را می‌فرستد.
    expect(JSON.parse(String(patchCalls[0]?.body))).toEqual({
      businessName: 'استودیوی نو',
      phone: '0912 123 4567',
      businessEmail: 'biz@example.com',
      address: 'تهران، خیابان اول',
    });

    // شناسه یا ایمیل حساب در localStorage ذخیره نمی‌شود و توکنی در JS نیست.
    expect(window.localStorage.length).toBe(0);
  });

  it('ورودی نامعتبر نمایه را قبل از درخواست رد می‌کند و خطاهای فیلد را نشان می‌دهد', async () => {
    const fetchMock = setupAuthenticated((url, init) => {
      throw new Error(`درخواست پیش‌بینی‌نشده: ${init.method ?? 'GET'} ${url}`);
    });

    renderAt('/app');
    await screen.findByRole('heading', { level: 1, name: 'سلام، استودیو برگ' });

    typeInto('نام کسب‌وکار یا فریلنسر', '   ');
    typeInto('ایمیل تجاری (اختیاری)', 'not-an-email');
    fireEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ نمایه' }));

    expect(await screen.findByText('نام کسب‌وکار یا فریلنسر را وارد کنید.')).toBeVisible();
    expect(screen.getByText('ایمیل تجاری معتبر نیست.')).toBeVisible();
    expect(screen.getByLabelText('نام کسب‌وکار یا فریلنسر')).toHaveAttribute('aria-invalid', 'true');
    expect(calls(fetchMock, '/api/profile', 'PATCH')).toHaveLength(0);
  });

  it('خطای سرور در ذخیره یا اعتبارسنجی را نشان می‌دهد', async () => {
    setupAuthenticated((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/profile' && method === 'PATCH') {
        return jsonResponse(400, {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'ورودی‌ها معتبر نیستند.',
            fields: { businessName: 'نام کسب‌وکار حداکثر ۱۲۰ کاراکتر است.' },
          },
        });
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    renderAt('/app');
    await screen.findByRole('heading', { level: 1, name: 'سلام، استودیو برگ' });

    fireEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ نمایه' }));

    expect(await screen.findByText('نام کسب‌وکار حداکثر ۱۲۰ کاراکتر است.')).toBeVisible();
    expect(screen.getByText('ورودی‌ها معتبر نیستند.')).toBeVisible();
    expect(screen.queryByText('نمایه ذخیره شد.')).not.toBeInTheDocument();
  });

  it('خروج نشست را می‌بندد، به /login می‌رود و بعد از آن /app دوباره قابل دسترسی نیست', async () => {
    const fetchMock = setupAuthenticated((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/logout' && method === 'POST') {
        return jsonResponse(204);
      }
      if (url === '/api/auth/me' && method === 'GET') {
        return jsonResponse(401, UNAUTHENTICATED_BODY);
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    const router = renderAt('/app');
    await screen.findByRole('heading', { level: 1, name: 'سلام، استودیو برگ' });

    fireEvent.click(screen.getByRole('button', { name: 'خروج از حساب' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByRole('button', { name: 'ورود به حساب' })).toBeVisible();
    expect(calls(fetchMock, '/api/auth/logout', 'POST')).toHaveLength(1);

    // برگشت به مسیر محافظت‌شده دیگر محتوای حساب را نشان نمی‌دهد.
    await act(async () => {
      await router.navigate('/app');
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(screen.queryByRole('heading', { name: /سلام،/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('نام کسب‌وکار یا فریلنسر')).not.toBeInTheDocument();
  });

  it('اگر خروج از سرور خطا بگیرد، کاربر در حساب می‌ماند و پیام خطا می‌بیند', async () => {
    setupAuthenticated((url, init) => {
      const method = init.method ?? 'GET';
      if (url === '/api/auth/logout' && method === 'POST') {
        return jsonResponse(500, {
          error: { code: 'INTERNAL_ERROR', message: 'خطای غیرمنتظره‌ای رخ داد.' },
        });
      }
      throw new Error(`درخواست پیش‌بینی‌نشده: ${method} ${url}`);
    });

    const router = renderAt('/app');
    await screen.findByRole('heading', { level: 1, name: 'سلام، استودیو برگ' });
    fireEvent.click(screen.getByRole('button', { name: 'خروج از حساب' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('خطای غیرمنتظره‌ای رخ داد.');
    expect(router.state.location.pathname).toBe('/app');
    expect(screen.getByRole('heading', { level: 1, name: 'سلام، استودیو برگ' })).toBeVisible();
  });
});
