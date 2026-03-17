/**
 * Interceptor global que padroniza TODAS as respostas da API.
 *
 * Formato padrão:
 * {
 *   data: T,         // payload da resposta
 *   meta: {          // metadados (paginação, timestamp)
 *     timestamp: string,
 *     path: string,
 *   },
 *   errors: null     // null quando sucesso
 * }
 *
 * @example
 * // Controller retorna: { name: "Org X" }
 * // API responde: { data: { name: "Org X" }, meta: {...}, errors: null }
 */
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Request } from 'express';

/** Formato padronizado de resposta da API */
export interface ApiResponse<T> {
  data: T;
  meta: {
    timestamp: string;
    path: string;
    [key: string]: unknown;
  };
  errors: null;
}

@Injectable()
export class ResponseInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T>>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    const request = context.switchToHttp().getRequest<Request>();

    return next.handle().pipe(
      map((data: T) => ({
        data,
        meta: {
          timestamp: new Date().toISOString(),
          path: request.url,
        },
        errors: null,
      })),
    );
  }
}
