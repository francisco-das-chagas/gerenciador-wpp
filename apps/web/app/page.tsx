/**
 * Página inicial — redireciona baseado no estado de autenticação e onboarding.
 *
 * Fluxo:
 * - Não autenticado → /login
 * - Autenticado + primeiro acesso (sem onboarding_completed) → /onboarding
 * - Autenticado + onboarding completo → /dashboard
 */
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../lib/auth/auth-context';

export default function HomePage() {
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      if (!isAuthenticated) {
        router.replace('/login');
        return;
      }
      const onboardingDone = typeof window !== 'undefined'
        ? localStorage.getItem('onboarding_completed') === 'true'
        : false;
      router.replace(onboardingDone ? '/dashboard' : '/onboarding');
    }
  }, [loading, isAuthenticated, router]);

  return (
    <div className="flex items-center justify-center min-h-screen bg-dark-bg">
      <div className="w-8 h-8 border-4 border-teal-400 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}
