/**
 * Validação das variáveis de ambiente.
 *
 * Usa um esquema simples de validação compatível com @nestjs/config.
 * Em produção, o app NÃO inicia se faltar variável obrigatória.
 */

// Interface para tipagem das variáveis de ambiente
export interface EnvironmentVariables {
  NODE_ENV: 'development' | 'production' | 'test';
  API_PORT: number;
  DATABASE_URL: string;
  REDIS_HOST: string;
  REDIS_PORT: number;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  ENCRYPTION_KEY: string;
}

/**
 * Schema de validação simples para variáveis de ambiente.
 * O @nestjs/config aceita objetos com método `validate`.
 */
export const envValidationSchema = {
  validate: (config: Record<string, unknown>): Record<string, unknown> => {
    const requiredInProduction = [
      'DATABASE_URL',
      'JWT_SECRET',
      'ENCRYPTION_KEY',
    ];

    if (config['NODE_ENV'] === 'production') {
      for (const key of requiredInProduction) {
        if (!config[key]) {
          throw new Error(
            `❌ Variável de ambiente obrigatória ausente: ${key}`,
          );
        }
      }
    }

    return config;
  },
};
