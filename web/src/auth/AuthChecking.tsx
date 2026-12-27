/** حالت انتظار بررسی نشست؛ نه محتوای محافظت‌شده نشان می‌دهد و نه قبل از پاسخ سرور ریدایرکت می‌کند. */
export function AuthChecking() {
  return (
    <section className="auth-page" aria-labelledby="auth-checking-title" aria-busy="true">
      <div className="container">
        <div className="auth-card auth-checking" role="status">
          <span className="loading-dot" aria-hidden="true"></span>
          <h1 className="section-title" id="auth-checking-title">
            در حال بررسی حساب…
          </h1>
          <p className="muted-text">یک لحظه صبر کن؛ داریم نشستت را بررسی می‌کنیم.</p>
        </div>
      </div>
    </section>
  );
}
