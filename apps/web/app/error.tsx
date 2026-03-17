'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-dark-bg-elevated">
      <div className="dark-card-static rounded-2xl p-8 max-w-md text-center">
        <div className="knob w-16 h-16 mx-auto mb-4">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#14B8A6" strokeWidth="1.5">
            <path d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h2 className="text-lg font-semibold text-dark-text mb-2">
          Algo deu errado
        </h2>
        <p className="text-sm text-dark-text-secondary mb-6">
          {error.message || 'Ocorreu um erro inesperado. Tente novamente.'}
        </p>
        <button
          onClick={reset}
          className="btn-dark-primary px-6 py-2.5 rounded-xl text-sm font-medium"
        >
          Tentar novamente
        </button>
      </div>
    </div>
  );
}
