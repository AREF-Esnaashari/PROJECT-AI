// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { routes } from './router';

function renderApp() {
  const router = createMemoryRouter(routes, { initialEntries: ['/'] });
  return render(<RouterProvider router={router} />);
}

describe('پوستهٔ فارسی و RTL برگ', () => {
  it('پوسته را با عنوان محصول، پیام ارزش و جهت راست‌به‌چپ رندر می‌کند', () => {
    const { container } = renderApp();

    const shell = container.querySelector('.app-shell');
    expect(shell).toHaveAttribute('lang', 'fa');
    expect(shell).toHaveAttribute('dir', 'rtl');

    expect(screen.getByRole('link', { name: 'برگ — صفحهٔ اصلی' })).toBeInTheDocument();
    expect(screen.getByText('برگ')).toBeVisible();
    expect(
      screen.getByRole('heading', { level: 1, name: /پیش‌فاکتور تمیز، بدون جمع‌های دستی/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/جمع‌هایش را به ماشین بسپاری/)).toBeInTheDocument();
    expect(screen.getByText(/برگ پیش‌فاکتور است، نه فاکتور رسمی مالیاتی/)).toBeInTheDocument();

    expect(screen.queryByText(/درصد|تومان|ریال/)).not.toBeInTheDocument();
  });

  it('لینک پرش به محتوا و مقصد اصلی آن را دارد', () => {
    renderApp();

    const skipLink = screen.getByRole('link', { name: 'رفتن به محتوای اصلی' });
    expect(skipLink).toHaveAttribute('href', '#main-content');
    expect(document.getElementById('main-content')).toBeInTheDocument();
  });

  it('سند پایهٔ HTML فارسی، RTL و بدون منبع خارجی است', () => {
    const html = readFileSync(resolve(process.cwd(), 'web/index.html'), 'utf8');

    expect(html).toContain('lang="fa"');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('<title>برگ | پیش‌فاکتورساز فارسی</title>');
    expect(html).not.toMatch(/https?:\/\//i);
  });
});
