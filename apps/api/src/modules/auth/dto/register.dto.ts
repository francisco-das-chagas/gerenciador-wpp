/**
 * DTO de Registro de Usuário.
 *
 * Validação (class-validator — regra #5):
 * - email: formato válido
 * - password: mínimo 8 chars, pelo menos 1 maiúscula, 1 número
 * - name: obrigatório, 2-100 chars
 * - organizationName: obrigatório (cria org junto)
 */
import {
  IsEmail,
  IsString,
  MinLength,
  MaxLength,
  Matches,
  IsNotEmpty,
} from 'class-validator';

export class RegisterDto {
  /** Nome completo do usuário */
  @IsString()
  @IsNotEmpty({ message: 'Nome é obrigatório' })
  @MinLength(2, { message: 'Nome deve ter no mínimo 2 caracteres' })
  @MaxLength(100, { message: 'Nome deve ter no máximo 100 caracteres' })
  name!: string;

  /** E-mail (será usado como login) */
  @IsEmail({}, { message: 'E-mail inválido' })
  email!: string;

  /**
   * Senha — requisitos mínimos:
   * - 8+ caracteres
   * - Pelo menos 1 letra maiúscula
   * - Pelo menos 1 número
   */
  @IsString()
  @MinLength(8, { message: 'Senha deve ter no mínimo 8 caracteres' })
  @Matches(/(?=.*[A-Z])/, {
    message: 'Senha deve conter pelo menos 1 letra maiúscula',
  })
  @Matches(/(?=.*\d)/, {
    message: 'Senha deve conter pelo menos 1 número',
  })
  password!: string;

  /** Nome da organização (tenant) — criada automaticamente no registro */
  @IsString()
  @IsNotEmpty({ message: 'Nome da organização é obrigatório' })
  @MinLength(2, { message: 'Nome da organização deve ter no mínimo 2 caracteres' })
  @MaxLength(100)
  organizationName!: string;
}
