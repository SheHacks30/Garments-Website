import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { get, post, refreshSession } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');

  const bootstrap = useCallback(async () => {
    setStatus('loading');
    try {
      const { data } = await get('/auth/me', { retry: false });
      setUser(data.user);
      setStatus('authenticated');
    } catch {
      try {
        const { data } = await refreshSession();
        setUser(data.user);
        setStatus('authenticated');
      } catch {
        setUser(null);
        setStatus('anonymous');
      }
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const login = useCallback(async (email, password, remember = false) => {
    const { data } = await post('/auth/login', { email, password, remember }, { retry: false });
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await post('/auth/logout', undefined, { retry: false });
    } catch {
      // The local session is cleared regardless.
    }
    setUser(null);
    setStatus('anonymous');
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const { data } = await get('/auth/me');
      setUser(data.user);
      return data.user;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      login,
      logout,
      refreshUser,
      has: (permission) => Boolean(user?.permissions?.includes(permission)),
      hasAny: (permissions = []) => permissions.some((permission) => user?.permissions?.includes(permission)),
    }),
    [user, status, login, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
