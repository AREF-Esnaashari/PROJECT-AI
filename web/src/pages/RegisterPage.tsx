import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import {
  ACCOUNT_LIMITS,
  PASSWORD_RECOVERY_NOTICE,
  validateRegisterInput,
} from '../../../shared/account';
import { AuthChecking } from '../auth/AuthChecking';
import { useAuth } from '../auth/AuthContext';
import { describedBy, FormField } from '../components/FormField';
import { ApiRequestError } from '../lib/authApi';

const BUSINESS_NAME_HINT = 'همین نام در سربرگ پیش‌فاکتورها می‌آید؛ بعداً هم قابل ویرایش است.';
const PASSWORD_HINT = `حداقل ${ACCOUNT_LIMITS.passwordMinLength} کاراکتر.`;

export function RegisterPage() {
  const { status, register } = useAuth();
  const navigate = useNavigate();

  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<{ message: string; showLoginLink: boolean } | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);

  if (status === 'loading') {
    return <AuthChecking />;
  }

  if (status === 'authenticated') {
    return <Navigate to="/app" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = validateRegisterInput({ businessName, email, password });
    if (!parsed.ok) {
      setFieldErrors(parsed.fields);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      await register(parsed.value);
      navigate('/app', { replace: true });
    } catch (error) {
      if (error instanceof ApiRequestError) {
        if (error.code === 'CONFLICT') {
          setFormError({
            message: 'این ایمیل قبلاً ثبت شده است. اگر حساب داری وارد شو.',
            showLoginLink: true,
          });
        } else {
          if (Object.keys(error.fields).length > 0) {
            setFieldErrors(error.fields);
          }
          setFormError({ message: error.message, showLoginLink: false });
        }
      } else {
        setFormError({ message: 'خطای غیرمنتظره‌ای رخ داد. دوباره تلاش کن.', showLoginLink: false });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-page" aria-labelledby="register-title">
      <div className="container auth-grid">
        <div className="auth-intro">
          <p className="eyebrow">ساخت حساب در برگ</p>
          <h1 className="section-title" id="register-title">
            حسابت را بساز و کار را شروع کن.
          </h1>
          <p className="hero-lead">
            با ایمیل و رمز عبور ثبت‌نام کن؛ همین حالا وارد حسابت می‌شوی و نمایهٔ فروشنده‌ات را
            کامل می‌کنی.
          </p>
          <p className="auth-notice">{PASSWORD_RECOVERY_NOTICE}</p>
        </div>

        <div className="auth-card">
          <h2 className="card-title">ثبت‌نام</h2>

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <FormField
              id="register-business-name"
              label="نام کسب‌وکار یا فریلنسر"
              error={fieldErrors.businessName}
              hint={BUSINESS_NAME_HINT}
            >
              <input
                id="register-business-name"
                name="businessName"
                className="text-input"
                type="text"
                autoComplete="organization"
                maxLength={ACCOUNT_LIMITS.businessNameMaxLength}
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                aria-invalid={fieldErrors.businessName ? true : undefined}
                aria-describedby={describedBy(
                  'register-business-name',
                  fieldErrors.businessName,
                  BUSINESS_NAME_HINT,
                )}
              />
            </FormField>

            <FormField id="register-email" label="ایمیل" error={fieldErrors.email}>
              <input
                id="register-email"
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
                aria-describedby={describedBy('register-email', fieldErrors.email)}
              />
            </FormField>

            <FormField
              id="register-password"
              label="رمز عبور"
              error={fieldErrors.password}
              hint={PASSWORD_HINT}
            >
              <input
                id="register-password"
                name="password"
                className="text-input"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={fieldErrors.password ? true : undefined}
                aria-describedby={describedBy(
                  'register-password',
                  fieldErrors.password,
                  PASSWORD_HINT,
                )}
              />
            </FormField>

            {formError ? (
              <p className="form-alert" role="alert">
                {formError.message}
                {formError.showLoginLink ? (
                  <>
                    {' '}
                    <Link className="text-link" to="/login">
                      رفتن به صفحهٔ ورود
                    </Link>
                  </>
                ) : null}
              </p>
            ) : null}

            <button className="button button-primary button-block" type="submit" disabled={submitting}>
              {submitting ? 'در حال ساخت حساب…' : 'ساخت حساب و ورود'}
            </button>
          </form>

          <p className="auth-switch">
            قبلاً حساب داری؟{' '}
            <Link className="text-link" to="/login">
              وارد شو
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
