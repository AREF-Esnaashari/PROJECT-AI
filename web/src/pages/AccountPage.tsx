import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ACCOUNT_LIMITS, validateProfilePatch } from '../../../shared/account';
import { useAuth } from '../auth/AuthContext';
import { describedBy, FormField } from '../components/FormField';
import { ApiRequestError } from '../lib/authApi';

const BUSINESS_NAME_HINT = 'الزامی؛ در سربرگ پیش‌فاکتورها نمایش داده می‌شود.';
const PHONE_HINT = 'اختیاری؛ حداکثر ۳۰ کاراکتر.';
const BUSINESS_EMAIL_HINT = 'اختیاری؛ ایمیل تجاری عمومی، جدا از ایمیل ورود.';
const ADDRESS_HINT = 'اختیاری؛ حداکثر ۵۰۰ کاراکتر.';

export function AccountPage() {
  const { user, profile, logout, updateProfile, markUnauthenticated } = useAuth();
  const navigate = useNavigate();

  const [businessName, setBusinessName] = useState(profile?.businessName ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [businessEmail, setBusinessEmail] = useState(profile?.businessEmail ?? '');
  const [address, setAddress] = useState(profile?.address ?? '');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const displayName = profile?.businessName || user?.email || 'کاربر برگ';

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const parsed = validateProfilePatch({ businessName, phone, businessEmail, address });
    if (!parsed.ok) {
      setFieldErrors(parsed.fields);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const saved = await updateProfile(parsed.value);
      if (saved) {
        setBusinessName(saved.businessName);
        setPhone(saved.phone ?? '');
        setBusinessEmail(saved.businessEmail ?? '');
        setAddress(saved.address ?? '');
      }
      setSuccessMessage('نمایه ذخیره شد.');
    } catch (error) {
      if (error instanceof ApiRequestError) {
        if (error.status === 401) {
          markUnauthenticated();
          navigate('/login', { replace: true, state: { from: '/app' } });
          return;
        }
        if (Object.keys(error.fields).length > 0) {
          setFieldErrors(error.fields);
        }
        setFormError(error.message);
      } else {
        setFormError('خطای غیرمنتظره‌ای رخ داد. دوباره تلاش کن.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    setLogoutError(null);
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      setLogoutError(
        error instanceof ApiRequestError
          ? error.message
          : 'خروج ناموفق بود. دوباره تلاش کن.',
      );
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <section className="account-page" aria-labelledby="account-title">
      <div className="container account-grid">
        <div className="account-intro">
          <p className="eyebrow">حساب کاربری</p>
          <h1 className="section-title" id="account-title">
            سلام، {displayName}
          </h1>
          <p className="hero-lead">
            اینجا نمایهٔ تجاری‌ات را کامل کن؛ همین اطلاعات در سربرگ پیش‌فاکتورها می‌آید.
          </p>

          <dl className="account-summary">
            <div>
              <dt>حساب ورود</dt>
              <dd dir="ltr">{user?.email}</dd>
            </div>
            <div>
              <dt>نام نمایشی</dt>
              <dd>{displayName}</dd>
            </div>
          </dl>

          <p className="scope-note">
            ساخت پیش‌فاکتور در گام بعد اضافه می‌شود. فعلاً حساب و نمایه‌ات آماده‌اند و امن نگه
            داشته می‌شوند.
          </p>

          <div className="account-actions">
            <button
              className="button button-secondary"
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
            >
              {loggingOut ? 'در حال خروج…' : 'خروج از حساب'}
            </button>
            {logoutError ? (
              <p className="form-error" role="alert">
                {logoutError}
              </p>
            ) : null}
          </div>
        </div>

        <div className="auth-card account-card">
          <h2 className="card-title" id="profile-form-title">
            نمایهٔ فروشنده
          </h2>
          <p className="muted-text">
            فقط «نام کسب‌وکار یا فریلنسر» الزامی است؛ بقیهٔ فیلدها اختیاری‌اند.
          </p>

          <form
            className="form-stack"
            onSubmit={handleProfileSubmit}
            noValidate
            aria-labelledby="profile-form-title"
          >
            <FormField
              id="profile-business-name"
              label="نام کسب‌وکار یا فریلنسر"
              error={fieldErrors.businessName}
              hint={BUSINESS_NAME_HINT}
            >
              <input
                id="profile-business-name"
                name="businessName"
                className="text-input"
                type="text"
                autoComplete="organization"
                maxLength={ACCOUNT_LIMITS.businessNameMaxLength}
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                aria-invalid={fieldErrors.businessName ? true : undefined}
                aria-describedby={describedBy(
                  'profile-business-name',
                  fieldErrors.businessName,
                  BUSINESS_NAME_HINT,
                )}
              />
            </FormField>

            <FormField id="profile-phone" label="تلفن" error={fieldErrors.phone} hint={PHONE_HINT}>
              <input
                id="profile-phone"
                name="phone"
                className="text-input"
                type="tel"
                dir="ltr"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                aria-invalid={fieldErrors.phone ? true : undefined}
                aria-describedby={describedBy('profile-phone', fieldErrors.phone, PHONE_HINT)}
              />
            </FormField>

            <FormField
              id="profile-business-email"
              label="ایمیل تجاری (اختیاری)"
              error={fieldErrors.businessEmail}
              hint={BUSINESS_EMAIL_HINT}
            >
              <input
                id="profile-business-email"
                name="businessEmail"
                className="text-input"
                type="email"
                dir="ltr"
                inputMode="email"
                autoComplete="off"
                placeholder="biz@example.com"
                value={businessEmail}
                onChange={(event) => setBusinessEmail(event.target.value)}
                aria-invalid={fieldErrors.businessEmail ? true : undefined}
                aria-describedby={describedBy(
                  'profile-business-email',
                  fieldErrors.businessEmail,
                  BUSINESS_EMAIL_HINT,
                )}
              />
            </FormField>

            <FormField
              id="profile-address"
              label="نشانی"
              error={fieldErrors.address}
              hint={ADDRESS_HINT}
            >
              <textarea
                id="profile-address"
                name="address"
                className="text-input text-area"
                rows={3}
                maxLength={ACCOUNT_LIMITS.addressMaxLength}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                aria-invalid={fieldErrors.address ? true : undefined}
                aria-describedby={describedBy('profile-address', fieldErrors.address, ADDRESS_HINT)}
              />
            </FormField>

            {formError ? (
              <p className="form-alert" role="alert">
                {formError}
              </p>
            ) : null}
            {successMessage ? (
              <p className="form-success" role="status">
                {successMessage}
              </p>
            ) : null}

            <button className="button button-primary button-block" type="submit" disabled={saving}>
              {saving ? 'در حال ذخیره…' : 'ذخیرهٔ نمایه'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
