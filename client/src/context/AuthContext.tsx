import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../api';
import type { AuthUser, Site } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  sites: Site[];
  selectedSiteId: number | null;
  setSelectedSiteId: (id: number | null) => void;
  pendingOrdersCount: number;
  refreshPendingCount: () => Promise<void>;
  refreshSites: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthUser>;
  pinLogin: (pin: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sites, setSites] = useState<Site[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<number | null>(null);
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);

  const refreshSites = useCallback(async () => {
    try {
      const meta = await apiRequest<{ sites: Site[] }>('/api/items/meta');
      setSites(meta.sites);
    } catch {
      // ignore
    }
  }, []);

  const refreshPendingCount = useCallback(async () => {
    try {
      const res = await apiRequest<{ counts: Record<string, number> }>('/api/orders?status=pending');
      setPendingOrdersCount(res.counts?.pending || 0);
    } catch {
      setPendingOrdersCount(0);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiRequest<{ user: AuthUser | null }>('/api/auth/me');
        setUser(res.user);
        await refreshSites();
        if (res.user) {
          await refreshPendingCount();
        }
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshSites, refreshPendingCount]);

  const login = async (email: string, password: string): Promise<AuthUser> => {
    const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setUser(res.user);
    await refreshSites();
    await refreshPendingCount();
    return res.user;
  };

  const pinLogin = async (pin: string): Promise<AuthUser> => {
    const res = await apiRequest<{ user: AuthUser }>('/api/auth/pin-login', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
    setUser(res.user);
    await refreshSites();
    await refreshPendingCount();
    return res.user;
  };

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setPendingOrdersCount(0);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sites,
        selectedSiteId,
        setSelectedSiteId,
        pendingOrdersCount,
        refreshPendingCount,
        refreshSites,
        login,
        pinLogin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
