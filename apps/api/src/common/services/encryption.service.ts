/**
 * Serviço de Criptografia — AES-256-GCM.
 *
 * Usado para encriptar/decriptar tokens da API Meta
 * armazenados no banco (campo accessTokenEnc).
 *
 * AES-256-GCM oferece:
 * - Confidencialidade (criptografia)
 * - Integridade (authentication tag)
 * - Proteção contra tampering
 *
 * Regra #7: NUNCA expor tokens em logs ou código.
 * A ENCRYPTION_KEY vem de variável de ambiente.
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from 'crypto';

/** Algoritmo de criptografia */
const ALGORITHM = 'aes-256-gcm';

/** Tamanho do IV (Initialization Vector) em bytes */
const IV_LENGTH = 16;

/** Tamanho do auth tag em bytes */
const AUTH_TAG_LENGTH = 16;

/** Tamanho da chave derivada em bytes (256 bits) */
const KEY_LENGTH = 32;

@Injectable()
export class EncryptionService {
  private readonly logger = new Logger(EncryptionService.name);
  private readonly derivedKey: Buffer;

  private readonly masterKey: string;

  constructor(private readonly config: ConfigService) {
    const key = this.config.get<string>('ENCRYPTION_KEY');
    const isProd = this.config.get<string>('NODE_ENV') === 'production';

    if (!key || key.length < 32) {
      if (isProd) {
        throw new Error(
          'ENCRYPTION_KEY é obrigatória em produção (mínimo 32 caracteres)',
        );
      }
      this.logger.warn(
        '⚠️  ENCRYPTION_KEY ausente ou curta demais. Use mínimo 32 caracteres.',
      );
    }

    this.masterKey = key ?? 'dev-key-change-me-in-production';
    // derivedKey será gerado por registro com salt aleatório
    // Manter para compatibilidade com dados antigos (salt fixo)
    this.derivedKey = scryptSync(this.masterKey, 'wm-salt-v1', KEY_LENGTH);
  }

  /** Deriva chave com salt específico */
  private deriveKey(salt: Buffer): Buffer {
    return scryptSync(this.masterKey, salt, KEY_LENGTH);
  }

  /**
   * Encripta um texto plano.
   *
   * Formato de saída: salt:iv:authTag:ciphertext (hex-encoded)
   * Salt aleatório por registro para evitar ataques de pré-computação.
   *
   * @param plainText Texto a ser encriptado (ex: token Meta)
   * @returns String encriptada no formato "salt:iv:authTag:ciphertext"
   */
  encrypt(plainText: string): string {
    const salt = randomBytes(16);
    const key = this.deriveKey(salt);
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(plainText, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    // Formato: salt:iv:authTag:ciphertext
    return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
  }

  /**
   * Decripta um texto encriptado.
   *
   * Suporta dois formatos:
   * - Novo (4 partes): "salt:iv:authTag:ciphertext" (salt aleatório por registro)
   * - Legado (3 partes): "iv:authTag:ciphertext" (salt fixo 'wm-salt-v1')
   *
   * @param encryptedText String encriptada
   * @returns Texto plano original
   * @throws Error se o formato for inválido ou a chave for incorreta
   */
  decrypt(encryptedText: string): string {
    const parts = encryptedText.split(':');

    let key: Buffer;
    let ivHex: string;
    let authTagHex: string;
    let ciphertext: string;

    if (parts.length === 4 && parts[0] && parts[1] && parts[2] && parts[3] !== undefined) {
      // Formato novo: salt:iv:authTag:ciphertext
      const salt = Buffer.from(parts[0], 'hex');
      key = this.deriveKey(salt);
      ivHex = parts[1];
      authTagHex = parts[2];
      ciphertext = parts[3];
    } else if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      // Formato legado: iv:authTag:ciphertext (usa derivedKey com salt fixo)
      key = this.derivedKey;
      ivHex = parts[0];
      authTagHex = parts[1];
      ciphertext = parts[2];
    } else {
      throw new Error('Formato de texto encriptado inválido');
    }

    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const decipher = createDecipheriv(ALGORITHM, key, iv);

    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }
}
