import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { PASSWORD_RECOVERY_NOTICE, validateLoginInput } from '../../../shared/account';
import { AuthChecking } from '../auth/AuthChecking';
import { useAuth } from '../auth/AuthContext';
import { describedBy, FormField } from '../components/FormField';
import { ApiRequestError } from '../lib/authApi';

type LocationState = { from?: unknown } | null;

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

function toPersianNumber(value: number): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

function resolveRedirectTarget(from: unknown): string {
  if (
    typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    !from.startsWith('/login') &&
    !from.startsWith('/register')
  ) {
    return from;
  }
  return '/app';
}

export function LoginPage() {
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = resolveRedirectTarget((location.state as LocationState)?.from);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'loading') {
    return <AuthChecking />;
  }

  if (status === 'authenticated') {
    return <Navigate to={redirectTarget} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = validateLoginInput({ email, password });
    if (!parsed.ok) {
      setFieldErrors(parsed.fields);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      await login(parsed.value);
      navigate(redirectTarget, { replace: true });
    } catch (error) {
      if (error instanceof ApiRequestError) {
        if (error.code === 'RATE_LIMITED') {
          const waitMinutes =
            error.retryAfterSeconds && error.retryAfterSeconds > 0
              ? Math.max(1, Math.ceil(error.retryAfterSeconds / 60))
              : 15;
          setFormError(
            `تلاش‌های ناموفق ورود زیاد بوده است. حدود ${toPersianNumber(waitMinutes)} دقیقهٔ دیگر دوباره تلاش کن.`,
          );
        } else if (error.status === 401) {
          // سرور برای ایمیل ناشناس و رمز اشتباه همین یک پیام را می‌دهد.
          setFormError('ایمیل یا رمز عبور نادرست است.');
        } else {
          if (Object.keys(error.fields).length > 0) {
            setFieldErrors(error.fields);
          }
          setFormError(error.message);
        }
      } else {
        setFormError('خطای غیرمنتظره‌ای رخ داد. دوباره تلاش کن.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-page" aria-labelledby="login-title">
      <div className="container auth-grid">
        <div className="auth-intro">
          <p className="eyebrow">ورود به برگ</p>
          <h1 className="section-title" id="login-title">
            خوش برگشتی؛ بریم سراغ کارت.
          </h1>
          <p className="hero-lead">
            با ایمیل و رمز عبورت وارد شو تا نمایهٔ فروشنده‌ات را ببینی و ویرایش کنی.
          </p>
          <p className="auth-notice">{PASSWORD_RECOVERY_NOTICE}</p>
        </div>

        <div className="auth-card">
          <h2 className="card-title">ورود به حساب</h2>

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <FormField id="login-email" label="ایمیل" error={fieldErrors.email}>
              <input
                id="login-email"
                name="email"
                className="text-input"
                type="email"
                dir="ltr"
                inputMode="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={fieldErrors.email ? true : undefined}
                aria-describedby={describedBy('login-email', fieldErrors.email)}
              />
            </FormField>

            <FormField id="login-password" label="رمز عبور" error={fieldErrors.password}>
              <input
                id="login-password"
                name="password"
                className="text-input"
                type="password"
                dir="ltr"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={fieldErrors.password ? true : undefined}
                aria-describedby={describedBy('login-password', fieldErrors.password)}
              />
            </FormField>

            {formError ? (
              <p className="form-alert" role="alert">
                {formError}
              </p>
            ) : null}

            <button className="button button-primary button-block" type="submit" disabled={submitting}>
              {submitting ? 'در حال ورود…' : 'ورود به حساب'}
            </button>
          </form>

          <p className="auth-switch">
            هنوز حساب نداری؟{' '}
            <Link className="text-link" to="/register">
              ساخت حساب تازه
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
