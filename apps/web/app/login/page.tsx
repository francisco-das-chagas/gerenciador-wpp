/**
 * /login — Página de login Atlas Chat · Dark Premium Theme.
 */
'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../lib/auth/auth-context';
import { ApiError } from '../../lib/api';

export default function LoginPage() {
  const { login, isAuthenticated, loading } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && isAuthenticated) {
      router.replace('/chat');
    }
  }, [loading, isAuthenticated, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    setError('');
    setSubmitting(true);

    try {
      await login({ email, password });
      router.push('/chat');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.errors[0]?.message ?? 'Erro ao fazer login');
      } else {
        setError('Erro de conexão. Verifique sua internet.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-dark-bg">
        <div className="w-8 h-8 border-3 border-teal-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (isAuthenticated) return null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-dark-bg px-4">
      {/* Subtle background texture */}
      <div className="fixed inset-0 pointer-events-none opacity-30"
           style={{ backgroundImage: 'radial-gradient(circle at 30% 20%, rgba(255, 255, 255, 0.02) 0%, transparent 50%), radial-gradient(circle at 70% 80%, rgba(20, 184, 166, 0.04) 0%, transparent 50%)' }} />

      <div className="w-full max-w-md relative z-10">
        {/* Logo / Header */}
        <div className="text-center mb-8">
          <div
            className="w-20 h-20 mx-auto mb-5 rounded-2xl overflow-hidden"
            style={{
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.20), 0 2px 6px rgba(255, 255, 255, 0.06)',
            }}
          >
            <img
              src="/logo-atlas-chat.jpg"
              alt="Atlas Chat"
              className="w-full h-full object-contain"
            />
          </div>
          <h1 className="text-2xl font-bold tracking-wide">
            <span className="text-dark-text">ATLAS</span>{' '}
            <span className="text-teal-400">CHAT</span>
          </h1>
          <p className="text-sm text-dark-text-secondary mt-1.5">
            Entre na sua conta para continuar
          </p>
        </div>

        {/* Form — Bento card */}
        <form
          onSubmit={handleSubmit}
          className="dark-card-static p-7 space-y-5"
        >
          {/* Erro global */}
          {error && (
            <div className="px-4 py-3 rounded-xl"
                 style={{ background: 'rgba(20, 184, 166, 0.06)', border: '1px solid rgba(20, 184, 166, 0.12)' }}>
              <p className="text-sm text-teal-400">{error}</p>
            </div>
          )}

          {/* E-mail */}
          <div>
            <label htmlFor="email" className="block text-xs font-semibold text-dark-text uppercase tracking-wider mb-1.5">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              autoFocus
              placeholder="seu@email.com"
              className="input-dark"
            />
          </div>

          {/* Senha */}
          <div>
            <label htmlFor="password" className="block text-xs font-semibold text-dark-text uppercase tracking-wider mb-1.5">
              Senha
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              placeholder="••••••••"
              className="input-dark"
            />
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={submitting || !email || !password}
            className="btn-dark-primary w-full disabled:opacity-40 disabled:cursor-not-allowed disabled:transform-none"
          >
            {submitting ? 'Entrando...' : 'Entrar'}
          </button>
        </form>

        {/* Link para registro */}
        <p className="text-center mt-6 text-sm text-dark-text-secondary">
          Não tem conta?{' '}
          <Link href="/register" className="text-teal-400 hover:text-teal-300 font-medium transition-colors">
            Criar conta
          </Link>
        </p>
      </div>
    </div>
  );
}
