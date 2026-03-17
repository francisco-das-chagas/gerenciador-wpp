/**
 * Filtro global de exceções HTTP.
 *
 * Captura QUALQUER exceção e retorna no formato padronizado:
 * {
 *   data: null,
 *   meta: { timestamp, path },
 *   errors: [{ code, message, details? }]
 * }
 *
 * IMPORTANTE: Nunca expõe stack traces ou detalhes internos em produção.
 */
import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

interface ErrorResponse {
  code: string;
  message: string;
  details?: unknown;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorResponse: ErrorResponse = {
      code: 'INTERNAL_ERROR',
      message: 'Erro interno do servidor',
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        errorResponse = {
          code: this.statusToCode(status),
          message: exceptionResponse,
        };
      } else if (typeof exceptionResponse === 'object') {
        const resp = exceptionResponse as Record<string, unknown>;
        // NestJS ValidationPipe retorna message como array de strings
        const rawMessage = resp['message'];
        const message = Array.isArray(rawMessage)
          ? rawMessage.join('; ')
          : (rawMessage as string) ?? 'Erro desconhecido';
        errorResponse = {
          code: (resp['code'] as string) ?? this.statusToCode(status),
          message,
          details: resp['details'] ?? undefined,
        };
      }
    } else {
      // Erro inesperado — loga mas NÃO expõe detalhes (regra #7)
      this.logger.error(
        `Erro não tratado: ${exception instanceof Error ? exception.message : 'Desconhecido'}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(status).json({
      data: null,
      meta: {
        timestamp: new Date().toISOString(),
        path: request.url,
      },
      errors: [errorResponse],
    });
  }

  /** Converte status HTTP em código legível */
  private statusToCode(status: number): string {
    const codeMap: Record<number, string> = {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      422: 'UNPROCESSABLE_ENTITY',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_ERROR',
    };
    return codeMap[status] ?? 'UNKNOWN_ERROR';
  }
}
