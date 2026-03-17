/**
 * API Client — Wrapper tipado para comunicação com o backend.
 *
 * Centraliza:
 * - Base URL via env
 * - Injeção de Authorization header (JWT)
 * - Tratamento de erros padronizado
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

interface ApiResponse<T> {
  data: T;
  meta: Record<string, unknown>;
  errors: null | Array<{ code: string; message: string }>;
}

class ApiClient {
  private token: string | null = null;

  setToken(token: string) {
    this.token = token;
  }

  clearToken() {
    this.token = null;
  }

  private async request<T>(
    path: string,
    options: RequestInit = {},
  ): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({
        errors: [{ code: 'UNKNOWN', message: response.statusText }],
      }));
      throw new ApiError(response.status, error.errors ?? []);
    }

    // 204 No Content
    if (response.status === 204) {
      return { data: null as T, meta: {}, errors: null };
    }

    return response.json();
  }

  get<T>(path: string) {
    return this.request<T>(path, { method: 'GET' });
  }

  post<T>(path: string, body?: unknown) {
    return this.request<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  patch<T>(path: string, body?: unknown) {
    return this.request<T>(path, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  delete<T>(path: string) {
    return this.request<T>(path, { method: 'DELETE' });
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public errors: Array<{ code: string; message: string }>,
  ) {
    super(errors[0]?.message ?? 'Erro desconhecido');
    this.name = 'ApiError';
  }
}

export const api = new ApiClient();
export default api;
