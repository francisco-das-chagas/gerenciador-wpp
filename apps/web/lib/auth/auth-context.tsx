/**
 * AuthContext — Gerenciamento centralizado de autenticação.
 *
 * Responsabilidades:
 * - Armazena tokens (accessToken + refreshToken) em memória + localStorage
 * - Injeta token no ApiClient automaticamente
 * - Refresh automático antes da expiração
 * - Exposição de estado: user, isAuthenticated, loading
 * - Métodos: login, register, logout, refreshSession
 *
 * SEGURANÇA:
 * - Tokens sensíveis NUNCA expostos via SSR (client-only)
 * - Refresh token rotacionado a cada uso
 * - Logout limpa tokens + redireciona
 */
'use client';

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from 'react';
import { api, ApiError } from '../api';
import { connectSocket, disconnectSocket } from '../socket';

// ── Types ──────────────────────────────────

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  organizationId: string;
}

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // segundos
}

interface LoginCredentials {
  email: string;
  password: string;
}

interface RegisterCredentials {
  name: string;
  email: string;
  password: string;
  organizationName: string;
}

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (credentials: RegisterCredentials) => Promise<void>;
  logout: () => void;
}

// ── Storage keys ──────────────────────────

const STORAGE_KEYS = {
  ACCESS_TOKEN: 'wm_access_token',
  REFRESH_TOKEN: 'wm_refresh_token',
  USER: 'wm_user',
  EXPIRES_AT: 'wm_expires_at',
} as const;

// ── Helpers ──────────────────────────────

function saveToStorage(user: AuthUser, tokens: AuthTokens): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
    localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    localStorage.setItem(
      STORAGE_KEYS.EXPIRES_AT,
      String(Date.now() + tokens.expiresIn * 1000),
    );
  } catch {
    // localStorage indisponível (ex: incognito)
  }
}

function loadFromStorage(): { user: AuthUser | null; accessToken: string | null; refreshToken: string | null; expiresAt: number } {
  try {
    const userStr = localStorage.getItem(STORAGE_KEYS.USER);
    return {
      user: userStr ? (JSON.parse(userStr) as AuthUser) : null,
      accessToken: localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN),
      refreshToken: localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN),
      expiresAt: parseInt(localStorage.getItem(STORAGE_KEYS.EXPIRES_AT) ?? '0', 10),
    };
  } catch {
    return { user: null, accessToken: null, refreshToken: null, expiresAt: 0 };
  }
}

function clearStorage(): void {
  try {
    Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignora
  }
}

// ── Context ──────────────────────────────

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ── Provider ──────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Agendar refresh automático (5min antes da expiração)
  const scheduleRefresh = useCallback((expiresAt: number) => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);

    const msUntilExpiry = expiresAt - Date.now();
    const refreshAt = Math.max(msUntilExpiry - 5 * 60 * 1000, 10_000); // 5min antes, mín 10s

    refreshTimerRef.current = setTimeout(async () => {
      try {
        const stored = loadFromStorage();
        if (!stored.refreshToken) return;

        const res = await api.post<AuthTokens>('/auth/refresh', {
          refreshToken: stored.refreshToken,
        });

        const tokens = res.data;
        const currentUser = stored.user;
        if (currentUser && tokens) {
          api.setToken(tokens.accessToken);
          // Reconectar WebSocket com novo token
          disconnectSocket();
          connectSocket(tokens.accessToken);
          saveToStorage(currentUser, tokens);
          scheduleRefresh(Date.now() + tokens.expiresIn * 1000);
        }
      } catch {
        // Refresh falhou → logout
        disconnectSocket();
        clearStorage();
        api.clearToken();
        setUser(null);
      }
    }, refreshAt);
  }, []);

  // Inicializar — restaurar sessão do localStorage
  useEffect(() => {
    const stored = loadFromStorage();

    if (stored.accessToken && stored.user) {
      // Verificar se token não expirou
      if (stored.expiresAt > Date.now()) {
        api.setToken(stored.accessToken);
        connectSocket(stored.accessToken);
        setUser(stored.user);
        scheduleRefresh(stored.expiresAt);
      } else if (stored.refreshToken) {
        // Token expirado mas refresh disponível → tentar refresh
        (async () => {
          try {
            const res = await api.post<AuthTokens>('/auth/refresh', {
              refreshToken: stored.refreshToken,
            });
            const tokens = res.data;
            if (tokens && stored.user) {
              api.setToken(tokens.accessToken);
              connectSocket(tokens.accessToken);
              saveToStorage(stored.user, tokens);
              setUser(stored.user);
              scheduleRefresh(Date.now() + tokens.expiresIn * 1000);
            }
          } catch {
            clearStorage();
          }
        })();
      } else {
        clearStorage();
      }
    }

    setLoading(false);

    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, [scheduleRefresh]);

  // ── Login ──
  const login = useCallback(
    async (credentials: LoginCredentials) => {
      const res = await api.post<{ user: AuthUser; tokens: AuthTokens }>(
        '/auth/login',
        credentials,
      );

      const { user: authUser, tokens } = res.data;
      api.setToken(tokens.accessToken);
      connectSocket(tokens.accessToken);
      saveToStorage(authUser, tokens);
      setUser(authUser);
      scheduleRefresh(Date.now() + tokens.expiresIn * 1000);
    },
    [scheduleRefresh],
  );

  // ── Register ──
  const register = useCallback(
    async (credentials: RegisterCredentials) => {
      const res = await api.post<{ user: AuthUser; tokens: AuthTokens }>(
        '/auth/register',
        credentials,
      );

      const { user: authUser, tokens } = res.data;
      api.setToken(tokens.accessToken);
      connectSocket(tokens.accessToken);
      saveToStorage(authUser, tokens);
      setUser(authUser);
      scheduleRefresh(Date.now() + tokens.expiresIn * 1000);
    },
    [scheduleRefresh],
  );

  // ── Logout ──
  const logout = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    disconnectSocket();
    clearStorage();
    api.clearToken();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        loading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// ── Hook ──────────────────────────────────

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de <AuthProvider>');
  }
  return context;
}
