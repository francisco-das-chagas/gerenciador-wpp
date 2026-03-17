import { IsEmail, IsEnum, IsOptional, IsString, MinLength, MaxLength, Matches } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  @Matches(/(?=.*[A-Z])/, { message: 'Senha deve conter ao menos 1 letra maiúscula' })
  @Matches(/(?=.*\d)/, { message: 'Senha deve conter ao menos 1 dígito' })
  password: string;

  @IsEnum(['ADMIN', 'MEMBER', 'VIEWER'], { message: 'Role inválida. Use: ADMIN, MEMBER ou VIEWER' })
  @IsOptional()
  role?: 'ADMIN' | 'MEMBER' | 'VIEWER';
}
