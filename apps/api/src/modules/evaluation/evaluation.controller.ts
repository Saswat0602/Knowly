import {
  Controller,
  Post,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import {
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
  ArrayMinSize,
  IsNotEmpty,
} from 'class-validator';
import { Type } from 'class-transformer';
import { WorkspaceAuthGuard, Workspace, WorkspaceContext } from '../auth/auth.guard';
import { EvaluationService } from './evaluation.service';

export class TestCaseDto {
  @IsString()
  @IsNotEmpty()
  query!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  expectedAnswerKeywords?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  expectedCitationDocumentIds?: string[];
}

export class RunEvaluationDto {
  @IsUUID('4')
  knowledgeBaseId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TestCaseDto)
  testCases!: TestCaseDto[];
}

@ApiTags('Evaluation')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard)
@Controller('evaluation')
export class EvaluationController {
  constructor(private readonly evaluation: EvaluationService) {}

  @Post('run')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Run RAG evaluation suite — Context Recall, Citation Accuracy, Groundedness',
  })
  async run(@Body() dto: RunEvaluationDto, @Workspace() workspace: WorkspaceContext) {
    return this.evaluation.runSuite(dto, workspace.organizationId, workspace.userId);
  }
}

