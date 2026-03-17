import { IsArray, IsUUID } from 'class-validator';

export class ManageMembersDto {
  @IsArray()
  @IsUUID('4', { each: true })
  userIds: string[];
}
