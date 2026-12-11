import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { UserRole } from '@knowly/shared';

function parseRoleArrayInput(value: unknown): UserRole[] | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const rawList = Array.isArray(value)
    ? value
    : typeof value === 'string' && value.trim().startsWith('[')
      ? (JSON.parse(value) as unknown[])
      : String(value).split(',');
  return rawList
    .map((item) => String(item).trim().toUpperCase())
    .filter((role): role is UserRole => Object.values(UserRole).includes(role as UserRole));
}

export class UploadDocumentDto {
  @ApiProperty({ description: 'ID of the Knowledge Base to attach the document to' })
  @IsString()
  @IsNotEmpty()
  knowledgeBaseId!: string;

  @ApiPropertyOptional({ description: 'Custom document title (defaults to original filename)' })
  @IsString()
  @IsOptional()
  title?: string;

  @ApiPropertyOptional({
    description: 'Workspace roles allowed to retrieve chunks from this document',
    enum: UserRole,
    isArray: true,
  })
  @IsOptional()
  @Transform(({ value }) => parseRoleArrayInput(value))
  @IsArray()
  @IsEnum(UserRole, { each: true })
  allowedRoles?: UserRole[];
}

export class UpdateDocumentAclDto {
  @ApiProperty({ enum: UserRole, isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(UserRole, { each: true })
  allowedRoles!: UserRole[];
}

