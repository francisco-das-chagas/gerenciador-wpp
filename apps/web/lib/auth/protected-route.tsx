/**
 * ProtectedRoute — Wrapper que redireciona para /login se não autenticado.
 *
 * Uso:
 *   <ProtectedRoute>
 *     <ChatPage />
 *   </ProtectedRoute>
 *
 * Features:
 * - Exibe loading spinner enquanto verifica sessão
 * - Redireciona para /login se não autenticado
 * - Opcionalmente restringe por role mínimo
 */
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from './auth-context';

const ROLE_HIERARCHY: Record<string, number> = {
  VIEWER: 0,
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Role mínimo necessário (default: qualquer autenticado) */
  minRole?: 'VIEWER' | 'MEMBER' | 'ADMIN' | 'OWNER';
}

export default function ProtectedRoute({ children, minRole }: ProtectedRouteProps) {
  const { user, isAuthenticated, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;

    if (!isAuthenticated) {
      router.replace('/login');
      return;
    }

    // Verificar role se especificado
    if (minRole && user) {
      const userLevel = ROLE_HIERARCHY[user.role] ?? 0;
      const requiredLevel = ROLE_HIERARCHY[minRole] ?? 0;
      if (userLevel < requiredLevel) {
        router.replace('/chat'); // Redireciona para home se sem permissão
      }
    }
  }, [loading, isAuthenticated, user, minRole, router]);

  // Loading
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-dark-bg">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-teal-400 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="mt-3 text-sm text-dark-text-secondary">Carregando...</p>
        </div>
      </div>
    );
  }

  // Não autenticado — redirect em andamento
  if (!isAuthenticated) return null;

  // Role insuficiente — redirect em andamento
  if (minRole && user) {
    const userLevel = ROLE_HIERARCHY[user.role] ?? 0;
    const requiredLevel = ROLE_HIERARCHY[minRole] ?? 0;
    if (userLevel < requiredLevel) return null;
  }

  return <>{children}</>;
}
