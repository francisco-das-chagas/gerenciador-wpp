/**
 * Utilitário para extração segura de mensagens de erro de API responses (Axios-like).
 * Evita casts inseguros e deep optional chaining frágil.
 */

interface APIErrorShape {
  response?: {
    data?: {
      message?: string;
      errors?: Array<{ message?: string }>;
    };
  };
  message?: string;
}

/**
 * Extrai mensagem amigável de um erro de API (Axios).
 * Prioriza: response.data.message → response.data.errors[0].message → err.message → fallback.
 */
export function extractErrorMessage(err: unknown, fallback = 'Erro inesperado'): string {
  if (err instanceof Error && !('response' in err)) {
    return err.message;
  }

  const apiErr = err as APIErrorShape;

  const dataMsg = apiErr?.response?.data?.message;
  if (dataMsg && typeof dataMsg === 'string') return dataMsg;

  const firstError = apiErr?.response?.data?.errors?.[0]?.message;
  if (firstError && typeof firstError === 'string') return firstError;

  if (apiErr?.message && typeof apiErr.message === 'string') return apiErr.message;

  return fallback;
}
