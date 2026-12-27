import { Link } from 'react-router';

const capabilities = [
  {
    title: 'پیش‌فاکتور فارسی',
    description: 'راست‌به‌چپ، مرتب و آمادهٔ ارائه به مشتری.',
  },
  {
    title: 'جمع‌های مطمئن',
    description: 'محاسبهٔ نهایی فقط روی سرور انجام می‌شود؛ نه با فرمول‌های دستی.',
  },
  {
    title: 'لینک و چاپ',
    description: 'لینک فقط‌خواندنی برای وضعیت ارسال‌شده یا پرداخت‌شده، و چاپ تمیز A4.',
  },
];

export function HomePage() {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="container hero-grid">
        <div className="hero-copy">
          <p className="eyebrow">پیش‌فاکتورساز فارسی برای فریلنسرها</p>

          <h1 id="hero-title">
            پیش‌فاکتور تمیز،
            <br />{' '}
            <span className="accent-text">بدون جمع‌های دستی.</span>
          </h1>

          <p className="hero-lead">
            برگ کمک می‌کند پیش‌فاکتور را در چند دقیقه بسازی، جمع‌هایش را به ماشین بسپاری و
            وضعیتش را یک جا نگه داری.
          </p>

          <p className="scope-note">
            حساب کاربری و نمایهٔ فروشنده آماده است؛ فرم‌های ساخت پیش‌فاکتور در گام بعد اضافه
            می‌شوند. برگ پیش‌فاکتور است، نه فاکتور رسمی مالیاتی.
          </p>

          <div className="hero-actions">
            <Link className="button button-primary" to="/register">
              ساخت حساب
            </Link>
            <Link className="button button-secondary" to="/login">
              ورود به حساب
            </Link>
          </div>
        </div>

        <aside className="overview-card" aria-labelledby="overview-title">
          <div className="paper-illustration" aria-hidden="true">
            <div className="paper-sheet">
              <div className="paper-head">
                <span className="paper-leaf"></span>
                <span className="paper-title-bar"></span>
              </div>
              <span className="paper-line paper-line--wide"></span>
              <span className="paper-line"></span>
              <span className="paper-line paper-line--short"></span>
              <div className="paper-rows">
                <span></span>
                <span></span>
                <span></span>
              </div>
              <div className="paper-total-bar">
                <span></span>
                <span></span>
              </div>
            </div>
          </div>

          <div className="overview-content">
            <p className="card-kicker">برگ در یک نگاه</p>
            <h2 id="overview-title">از پیش‌فاکتور خام تا برگ آمادهٔ ارائه</h2>

            <ul className="capability-list">
              {capabilities.map((capability) => (
                <li key={capability.title}>
                  <span className="capability-dot" aria-hidden="true"></span>
                  <div>
                    <strong>{capability.title}</strong>
                    <span>{capability.description}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </section>
  );
}
