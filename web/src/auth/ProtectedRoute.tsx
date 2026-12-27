import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { AuthChecking } from './AuthChecking';
import { useAuth } from './AuthContext';

/**
 * مسیر محافظت‌شده:
 * - تا وقتی وضعیت نشست «loading» است فقط حالت انتظار نشان داده می‌شود (نه محتوای حساب، نه ریدایرکت زودهنگام).
 * - بدون نشست، کاربر با حفظ مسیر مقصد به /login هدایت می‌شود.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <AuthChecking />;
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <>{children}</>;
}
