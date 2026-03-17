/**
 * Testes unitários — EncryptionService.
 *
 * Verifica:
 * - Encrypt/decrypt roundtrip
 * - Formato de saída (iv:authTag:ciphertext)
 * - Valores diferentes geram outputs diferentes (IV aleatório)
 * - Decrypt com dados inválidos lança exceção
 * - Tampering no ciphertext é detectado (GCM integrity)
 */
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { EncryptionService } from '../services/encryption.service';

describe('EncryptionService', () => {
  let service: EncryptionService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EncryptionService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue('test-encryption-key-min-32-chars!!'),
          },
        },
      ],
    }).compile();

    service = module.get<EncryptionService>(EncryptionService);
  });

  it('deve encriptar e decriptar corretamente (roundtrip)', () => {
    const original = 'EAAGza1234567890abcdef_meta_token';
    const encrypted = service.encrypt(original);
    const decrypted = service.decrypt(encrypted);

    expect(decrypted).toBe(original);
  });

  it('deve produzir formato salt:iv:authTag:ciphertext', () => {
    const encrypted = service.encrypt('test-token');
    const parts = encrypted.split(':');

    expect(parts).toHaveLength(4);
    // Salt = 16 bytes = 32 hex chars
    expect(parts[0]).toHaveLength(32);
    // IV = 16 bytes = 32 hex chars
    expect(parts[1]).toHaveLength(32);
    // Auth tag = 16 bytes = 32 hex chars
    expect(parts[2]).toHaveLength(32);
    // Ciphertext: at least some hex chars
    expect(parts[3]!.length).toBeGreaterThan(0);
  });

  it('deve gerar outputs diferentes para o mesmo input (IV aleatório)', () => {
    const token = 'same-token-value';
    const enc1 = service.encrypt(token);
    const enc2 = service.encrypt(token);

    // Diferentes por causa do IV aleatório
    expect(enc1).not.toBe(enc2);

    // Mas ambos devem decriptar para o mesmo valor
    expect(service.decrypt(enc1)).toBe(token);
    expect(service.decrypt(enc2)).toBe(token);
  });

  it('deve lançar exceção para formato inválido', () => {
    expect(() => service.decrypt('invalid-format')).toThrow(
      'Formato de texto encriptado inválido',
    );
  });

  it('deve lançar exceção para formato com partes insuficientes', () => {
    expect(() => service.decrypt('part1:part2')).toThrow(
      'Formato de texto encriptado inválido',
    );
  });

  it('deve detectar tampering no ciphertext (GCM integrity)', () => {
    const encrypted = service.encrypt('original-token');
    const parts = encrypted.split(':');

    // Alterar o ciphertext (tamper) — novo formato: salt:iv:authTag:ciphertext
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${'ff'.repeat(parts[3]!.length / 2)}`;

    expect(() => service.decrypt(tampered)).toThrow();
  });

  it('deve lidar com strings vazias', () => {
    const encrypted = service.encrypt('');
    const decrypted = service.decrypt(encrypted);
    expect(decrypted).toBe('');
  });

  it('deve lidar com strings longas', () => {
    const longToken = 'A'.repeat(1000);
    const encrypted = service.encrypt(longToken);
    const decrypted = service.decrypt(encrypted);
    expect(decrypted).toBe(longToken);
  });

  it('deve lidar com caracteres especiais e Unicode', () => {
    const special = 'tókén-com-ñ-和-emojis-🔑';
    const encrypted = service.encrypt(special);
    const decrypted = service.decrypt(encrypted);
    expect(decrypted).toBe(special);
  });
});
