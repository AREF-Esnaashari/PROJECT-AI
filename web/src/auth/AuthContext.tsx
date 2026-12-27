import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  AccountUser,
  LoginInput,
  ProfilePatch,
  RegisterInput,
  SellerProfile,
} from '../../../shared/account';
import {
  fetchCurrentAccount,
  loginAccount,
  logoutAccount,
  registerAccount,
  updateProfile as updateProfileRequest,
} from '../lib/authApi';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export type AuthContextValue = {
  status: AuthStatus;
  user: AccountUser | null;
  profile: SellerProfile | null;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (patch: ProfilePatch) => Promise<SellerProfile | null>;
  markUnauthenticated: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AccountUser | null>(null);
  const [profile, setProfile] = useState<SellerProfile | null>(null);

  const markUnauthenticated = useCallback(() => {
    setUser(null);
    setProfile(null);
    setStatus('unauthenticated');
  }, []);

  // در شروع، نشست فعلی از سرور پرسیده می‌شود؛ تا رسیدن پاسخ وضعیت «loading» می‌ماند.
  useEffect(() => {
    let cancelled = false;

    fetchCurrentAccount()
      .then((payload) => {
        if (cancelled) {
          return;
        }
        setUser(payload.user);
        setProfile(payload.profile);
        setStatus('authenticated');
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
          setProfile(null);
          setStatus('unauthenticated');
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const payload = await loginAccount(input);
    setUser(payload.user);
    setProfile(payload.profile);
    setStatus('authenticated');
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const payload = await registerAccount(input);
    setUser(payload.user);
    setProfile(payload.profile);
    setStatus('authenticated');
  }, []);

  const logout = useCallback(async () => {
    await logoutAccount();
    setUser(null);
    setProfile(null);
    setStatus('unauthenticated');
  }, []);

  const updateProfile = useCallback(async (patch: ProfilePatch) => {
    const payload = await updateProfileRequest(patch);
    setProfile(payload.profile);
    return payload.profile;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      profile,
      login,
      register,
      logout,
      updateProfile,
      markUnauthenticated,
    }),
    [status, user, profile, login, register, logout, updateProfile, markUnauthenticated],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth فقط داخل AuthProvider قابل استفاده است.');
  }
  return value;
}
