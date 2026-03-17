/**
 * DTO de Login.
 *
 * Apenas email + senha. Validação mínima aqui
 * (a lógica de autenticação está no service).
 */
import { IsEmail, IsString, IsNotEmpty } from 'class-validator';

export class LoginDto {
  @IsEmail({}, { message: 'E-mail inválido' })
  email!: string;

  @IsString()
  @IsNotEmpty({ message: 'Senha é obrigatória' })
  password!: string;
}
