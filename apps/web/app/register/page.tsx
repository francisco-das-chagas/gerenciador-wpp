/**
 * /register — Página de registro Atlas Chat.
 *
 * Fluxo:
 * 1. Preenche: nome, e-mail, senha, nome da organização
 * 2. Validação client-side (mesmas regras do backend)
 * 3. Chama AuthContext.register()
 * 4. Se sucesso → redireciona para /chat
 * 5. Se erro → exibe mensagem inline
 *
 * Regras de senha (espelhadas do RegisterDto backend):
 * - Mín. 8 caracteres
 * - 1+ maiúscula
 * - 1+ número
 *
 * UI: Dark Premium Theme — Dark Premium
 */
'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth/auth-context';
import { ApiError } from '../../lib/api';

/** Validação de senha client-side (mesma regra do backend) */
function validatePassword(pwd: string): string[] {
  const errors: string[] = [];
  if (pwd.length < 8) errors.push('Mínimo 8 caracteres');
  if (!/[A-Z]/.test(pwd)) errors.push('1 letra maiúscula');
  if (!/\d/.test(pwd)) errors.push('1 número');
  return errors;
}

export default function RegisterPage() {
  const { register, isAuthenticated, loading } = useAuth();
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [pwdErrors, setPwdErrors] = useState<string[]>([]);

  // Redirecionar se já autenticado
  useEffect(() => {
    if (!loading && isAuthenticated) {
      router.replace('/chat');
    }
  }, [loading, isAuthenticated, router]);

  // Validar senha em tempo real
  useEffect(() => {
    if (password) {
      setPwdErrors(validatePassword(password));
    } else {
      setPwdErrors([]);
    }
  }, [password]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    // Validação client-side
    const pwdValidation = validatePassword(password);
    if (pwdValidation.length > 0) {
      setError(`Senha: ${pwdValidation.join(', ')}`);
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      await register({ name, email, password, organizationName });
      router.push('/chat');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.errors[0]?.message ?? 'Erro ao criar conta');
      } else {
        setError('Erro de conexão. Verifique sua internet.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-dark-bg-elevated">
        <div className="w-10 h-10 border-[3px] border-teal-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (isAuthenticated) return null;

  const canSubmit = name.length >= 2 && email && password.length >= 8 && organizationName.length >= 2 && pwdErrors.length === 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-dark-bg-elevated px-4 py-8">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div
            className="w-20 h-20 mx-auto mb-4 rounded-bento flex items-center justify-center"
            style={{
              background: 'linear-gradient(145deg, rgba(30,41,59,0.95) 0%, rgba(30,41,59,0.90) 100%)',
              boxShadow: '0 8px 32px rgba(255,255,255,0.10), 0 2px 8px rgba(255,255,255,0.06), inset 0 1px 0 rgba(30,41,59,0.90)',
            }}
          >
            <img
              src="/logo-atlas-chat.jpg"
              alt="Atlas Chat"
              className="w-14 h-14 object-contain rounded-bento-sm"
            />
          </div>
          <h1 className="text-2xl font-bold text-dark-text">Criar Conta</h1>
          <p className="text-sm text-dark-text-secondary mt-1">
            Configure sua organização e comece a gerenciar
          </p>
        </div>

        {/* Formulário — Bento Card */}
        <form
          onSubmit={handleSubmit}
          className="dark-card p-6 space-y-4"
        >
          {/* Erro global */}
          {error && (
            <div
              className="px-4 py-3 rounded-bento-sm flex items-center gap-2"
              style={{
                background: 'rgba(20,184,166,0.08)',
                border: '1px solid rgba(20,184,166,0.15)',
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#14B8A6" strokeWidth="2" className="flex-shrink-0">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <p className="text-sm text-teal-400">{error}</p>
            </div>
          )}

          {/* Nome */}
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-dark-text mb-1.5">
              Seu nome
            </label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
              autoFocus
              placeholder="João Silva"
              className="input-dark w-full"
            />
          </div>

          {/* E-mail */}
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-dark-text mb-1.5">
              E-mail
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="seu@empresa.com"
              className="input-dark w-full"
            />
          </div>

          {/* Senha */}
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-dark-text mb-1.5">
              Senha
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              placeholder="••••••••"
              className={`input-dark w-full ${password && pwdErrors.length > 0 ? 'ring-1 ring-teal-400/30' : ''}`}
            />
            {/* Indicadores de senha — badges satin */}
            {password && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {[
                  { label: '8+ chars', check: password.length >= 8 },
                  { label: '1 maiúscula', check: /[A-Z]/.test(password) },
                  { label: '1 número', check: /\d/.test(password) },
                ].map(({ label, check }) => (
                  <span
                    key={label}
                    className={`text-xs px-2.5 py-1 rounded-full flex items-center gap-1.5 font-medium transition-all ${
                      check
                        ? 'badge-navy'
                        : 'text-dark-text-secondary'
                    }`}
                    style={!check ? {
                      background: 'rgba(255,255,255,0.04)',
                      boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.06)',
                    } : undefined}
                  >
                    {check ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" opacity="0.4">
                        <circle cx="12" cy="12" r="4" />
                      </svg>
                    )}
                    {label}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Nome da organização */}
          <div>
            <label htmlFor="org" className="block text-sm font-medium text-dark-text mb-1.5">
              Nome da organização
            </label>
            <input
              id="org"
              type="text"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              required
              minLength={2}
              maxLength={100}
              placeholder="Minha Empresa"
              className="input-dark w-full"
            />
            <p className="mt-1.5 text-xs text-dark-text-secondary">
              Será o nome do seu workspace (pode alterar depois)
            </p>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={submitting || !canSubmit}
            className="btn-dark-primary w-full py-2.5 text-sm font-semibold mt-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <svg width="16" height="16" viewBox="0 0 24 24" className="animate-spin" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" strokeOpacity="0.3" />
                  <path d="M12 2a10 10 0 0 1 10 10" />
                </svg>
                Criando conta...
              </span>
            ) : (
              'Criar conta'
            )}
          </button>
        </form>

        {/* Link para login */}
        <p className="text-center mt-6 text-sm text-dark-text-secondary">
          Já tem conta?{' '}
          <a
            href="/login"
            className="text-teal-400 hover:text-teal-400/80 font-semibold transition-colors"
          >
            Entrar
          </a>
        </p>
      </div>
    </div>
  );
}
