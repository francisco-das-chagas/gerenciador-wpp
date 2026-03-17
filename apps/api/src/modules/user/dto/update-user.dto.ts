import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class UpdateUserDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @IsOptional()
  name?: string;

  @IsEnum(['ADMIN', 'MEMBER', 'VIEWER'], { message: 'Role inválida. Use: ADMIN, MEMBER ou VIEWER' })
  @IsOptional()
  role?: 'ADMIN' | 'MEMBER' | 'VIEWER';

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
