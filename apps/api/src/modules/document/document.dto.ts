import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UploadDocumentDto {
  @ApiProperty({ description: 'ID of the Knowledge Base to attach the document to' })
  @IsString()
  @IsNotEmpty()
  knowledgeBaseId!: string;

  @ApiPropertyOptional({ description: 'Custom document title (defaults to original filename)' })
  @IsString()
  @IsOptional()
  title?: string;
}

