import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
  ArrayMinSize,
  IsNotEmpty,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { RagExecutionMode } from '@knowly/shared';
import { WorkspaceAuthGuard, Workspace, WorkspaceContext } from '../auth/auth.guard';
import { UserLLMConfigDto } from '../rag/rag.dto';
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

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsIn(['standard', 'agent'])
  mode?: RagExecutionMode = 'standard';

  @IsOptional()
  @ValidateNested()
  @Type(() => UserLLMConfigDto)
  llmConfig?: UserLLMConfigDto;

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
    summary: 'Run & persist RAG evaluation suite — Context Recall, Citation Accuracy, Groundedness',
  })
  async run(@Body() dto: RunEvaluationDto, @Workspace() workspace: WorkspaceContext) {
    return this.evaluation.runSuite(dto, workspace.organizationId, workspace.userId);
  }

  @Get('runs')
  @ApiOperation({ summary: 'List persisted evaluation runs for the workspace' })
  @ApiQuery({ name: 'knowledgeBaseId', required: false })
  async listRuns(
    @Workspace() workspace: WorkspaceContext,
    @Query('knowledgeBaseId') knowledgeBaseId?: string,
  ) {
    return this.evaluation.listRuns(workspace.organizationId, knowledgeBaseId);
  }

  @Get('runs/:id')
  @ApiOperation({ summary: 'Get a persisted evaluation run by ID' })
  async getRun(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.evaluation.getRunById(id, workspace.organizationId);
  }
}

