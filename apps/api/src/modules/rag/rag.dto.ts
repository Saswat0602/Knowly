import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsUUID,
  IsOptional,
  IsInt,
  IsNumber,
  IsBoolean,
  Min,
  Max,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class RagQueryDto {
  @ApiProperty({
    description: 'Knowledge base ID to search within',
    example: '5171f793-4dde-44df-89ee-351704275439',
  })
  @IsUUID('4', { message: 'knowledgeBaseId must be a valid UUID' })
  knowledgeBaseId!: string;

  @ApiProperty({
    description: 'Natural language question or query',
    example: 'How does Knowly handle ChromaDB and pgvector?',
  })
  @IsString()
  @MinLength(1, { message: 'Query cannot be empty' })
  query!: string;

  @ApiPropertyOptional({
    description: 'Number of top relevant chunks to retrieve',
    default: 5,
    minimum: 1,
    maximum: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  topK?: number = 5;

  @ApiPropertyOptional({
    description: 'Minimum similarity score threshold (0.0 to 1.0)',
    default: 0.0,
    minimum: 0,
    maximum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1)
  minScore?: number = 0.0;

  @ApiPropertyOptional({
    description: 'Whether to stream tokens via SSE',
    default: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  stream?: boolean = false;
}

