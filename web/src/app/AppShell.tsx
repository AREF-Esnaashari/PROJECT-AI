import { Link, Outlet } from 'react-router';

function BergMark() {
  return (
    <svg viewBox="0 0 40 40" role="presentation" focusable="false">
      <path
        d="M31.5 7.5c-10.4 0-17.3 5.7-17.3 14.3 0 2.5.8 4.5 2.1 6 1.5 1.4 3.5 2.2 6 2.2 8.6 0 14.3-7 14.3-17.4 0-2.3-.7-4.1-1.8-5.1Z"
        fill="currentColor"
      />
      <path
        d="M9.5 32.5c3.4-7.3 8.5-12.5 15.5-16"
        fill="none"
        stroke="var(--color-surface)"
        strokeLinecap="round"
        strokeWidth="2.2"
      />
    </svg>
  );
}

export function AppShell() {
  return (
    <div className="app-shell" lang="fa" dir="rtl">
      <a className="skip-link" href="#main-content">
        رفتن به محتوای اصلی
      </a>

      <header className="site-header">
        <div className="container header-row">
          <Link className="brand" to="/" aria-label="برگ — صفحهٔ اصلی">
            <span className="brand-mark" aria-hidden="true">
              <BergMark />
            </span>
            <span className="brand-text">
              <span className="brand-name">برگ</span>
              <span className="brand-sub">پیش‌فاکتورساز فارسی</span>
            </span>
          </Link>

          <span className="stage-pill">نسخهٔ MVP • در حال ساخت</span>
        </div>
      </header>

      <main id="main-content" className="site-main" tabIndex={-1}>
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="container footer-row">
          <p>برگ؛ پیش‌فاکتور تمیز برای فریلنسرها و کسب‌وکارهای کوچک.</p>
          <p>ساخت و تست محلی • بدون انتشار عمومی</p>
        </div>
      </footer>
    </div>
  );
}
