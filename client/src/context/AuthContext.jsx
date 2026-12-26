import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api, cachedGet, invalidateClientCache } from '../services/api';

const AuthContext = createContext(null);

function syncFavicon(logoUrl) {
  let link = document.querySelector("link[rel~='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  if (logoUrl) {
    link.href = logoUrl;
  } else {
    link.removeAttribute('href');
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [businessProfile, setBusinessProfile] = useState({
    businessName: 'SHIVSHAKTI ENTERPRISE',
    tagline: 'Construction Material Trading & Supply',
    state: 'Gujarat',
    logo: { url: '', storageType: 'none' },
  });

  useEffect(() => {
    syncFavicon(businessProfile?.logo?.url || '');
  }, [businessProfile?.logo?.url]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await cachedGet('/settings', 30000);
      if (res.data?.data) setBusinessProfile(res.data.data);
    } catch {
      // ignore if unauthenticated or offline
    }
  }, []);

  const updateLogoState = useCallback((logo) => {
    invalidateClientCache('/settings');
    setBusinessProfile((prev) => ({ ...prev, logo: logo || { url: '', storageType: 'none' } }));
  }, []);

  const checkSession = useCallback(async () => {
    try {
      const res = await api.get('/auth/me');
      setUser(res.data?.data?.user || null);
      await loadSettings();
    } catch {
      setUser(null);
      try {
        const pub = await cachedGet('/auth/setup-status', 30000);
        if (pub.data?.data) {
          setBusinessProfile((prev) => ({
            ...prev,
            businessName: pub.data.data.businessName || prev.businessName,
            tagline: pub.data.data.tagline || prev.tagline,
            logo: pub.data.data.logo || prev.logo,
          }));
        }
      } catch {
        // ignore if offline
      }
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
    invalidateClientCache('/settings');
    await loadSettings();
    return loggedInUser;
  };

  const setupAdmin = async (payload) => {
    const res = await api.post('/auth/setup', payload);
    const { user: createdUser, token } = res.data.data;
    if (token) sessionStorage.setItem('sse_session_token', token);
    setUser(createdUser);
    invalidateClientCache('/settings');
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
        updateLogoState,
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
