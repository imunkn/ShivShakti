import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [businessProfile, setBusinessProfile] = useState({
    businessName: 'SHIVSHAKTI ENTERPRISE',
    tagline: 'Construction Material Trading & Supply',
    state: 'Gujarat',
  });

  const loadSettings = useCallback(async () => {
    try {
      const res = await api.get('/settings');
      if (res.data?.data) setBusinessProfile(res.data.data);
    } catch {
      // ignore if unauthenticated or offline
    }
  }, []);

  const checkSession = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      setUser(res.data?.data?.user || null);
      await loadSettings();
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [loadSettings]);

  useEffect(() => {
    checkSession();
    const handleUnauthorized = () => setUser(null);
    window.addEventListener('sse:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('sse:unauthorized', handleUnauthorized);
  }, [checkSession]);

  const login = async (credentials) => {
    const res = await api.post('/auth/login', credentials);
    const { user: loggedInUser, token } = res.data.data;
    if (token) sessionStorage.setItem('sse_session_token', token);
    setUser(loggedInUser);
    await loadSettings();
    return loggedInUser;
  };

  const setupAdmin = async (payload) => {
    const res = await api.post('/auth/setup', payload);
    const { user: createdUser, token } = res.data.data;
    if (token) sessionStorage.setItem('sse_session_token', token);
    setUser(createdUser);
    await loadSettings();
    return createdUser;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore logout error
    }
    sessionStorage.removeItem('sse_session_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        businessProfile,
        refreshSettings: loadSettings,
        login,
        setupAdmin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
