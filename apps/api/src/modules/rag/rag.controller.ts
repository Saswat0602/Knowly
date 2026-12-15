import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Query,
  Res,
  HttpCode,
  HttpStatus,
  Logger,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import type { Response } from 'express';
import { RagService } from './rag.service';
import { AgentWorkflowService } from './agent-workflow.service';
import { DeepResearchService } from './deep-research.service';
import { ConversationService } from './conversation.service';
import { RagQueryDto, RagResumeDto } from './rag.dto';
import { WorkspaceAuthGuard, Workspace, WorkspaceContext } from '../auth/auth.guard';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

@ApiTags('RAG')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard, ThrottlerGuard)
@Controller('rag')
export class RagController {
  private readonly logger = new Logger(RagController.name);

  constructor(
    private readonly ragService: RagService,
    private readonly agentWorkflow: AgentWorkflowService,
    private readonly deepResearch: DeepResearchService,
    private readonly conversations: ConversationService,
  ) {}

  @Post('query')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Query Knowledge Base (Standard Hybrid RAG, Agentic CRAG, or Deep Research)',
  })
  @ApiResponse({
    status: 200,
    description: 'Generated answer with strict source citations, optional agent trace, or research report',
  })
  async query(@Body() dto: RagQueryDto, @Workspace() workspace: WorkspaceContext) {
    if (dto.mode === 'deep_research') {
      return this.deepResearch.executeQuery(
        dto,
        workspace.organizationId,
        workspace.userId,
        workspace.role,
      );
    }
    if (dto.mode === 'agent') {
      return this.agentWorkflow.executeQuery(
        dto,
        workspace.organizationId,
        workspace.userId,
        workspace.role,
      );
    }
    return this.ragService.query(dto, workspace.organizationId, workspace.userId, workspace.role);
  }

  private async pipeSseStream(
    res: Response,
    stream: AsyncIterable<unknown>,
    label: string,
  ): Promise<void> {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    try {
      for await (const event of stream) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : `${label} failed`;
      this.logger.error(`Error in ${label}: ${message}`);
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
    } finally {
      res.end();
    }
  }

  @Post('query/stream')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Stream Knowledge Base Query (Server-Sent Events for Standard & Agentic RAG)',
  })
  async queryStream(
    @Body() dto: RagQueryDto,
    @Res() res: Response,
    @Workspace() workspace: WorkspaceContext,
  ) {
    const stream =
      dto.mode === 'deep_research'
        ? this.deepResearch.streamQuery(
            dto,
            workspace.organizationId,
            workspace.userId,
            workspace.role,
          )
        : dto.mode === 'agent'
          ? this.agentWorkflow.streamQuery(
              dto,
              workspace.organizationId,
              workspace.userId,
              workspace.role,
            )
          : this.ragService.streamQuery(
              dto,
              workspace.organizationId,
              workspace.userId,
              workspace.role,
            );

    await this.pipeSseStream(res, stream, 'queryStream');
  }

  @Post('query/resume')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resume an interrupted LangGraph HITL agent run via SSE',
  })
  async resumeQuery(
    @Body() dto: RagResumeDto,
    @Res() res: Response,
    @Workspace() workspace: WorkspaceContext,
  ) {
    const stream = this.agentWorkflow.streamResume(
      dto,
      workspace.organizationId,
      workspace.role,
      workspace.userId,
    );
    await this.pipeSseStream(res, stream, 'resumeQuery');
  }

  @Get('search')
  @ApiOperation({
    summary: 'Raw hybrid/semantic search across Knowledge Base without LLM generation',
  })
  async semanticSearch(
    @Query('knowledgeBaseId') knowledgeBaseId: string,
    @Query('query') query: string,
    @Query('topK') topK = 5,
    @Query('hybrid') hybrid = 'true',
    @Workspace() workspace: WorkspaceContext,
  ) {
    return this.ragService.retrieveChunks(knowledgeBaseId, query, Number(topK), 0.0, {
      enableHybrid: hybrid !== 'false',
      enableReranking: true,
      organizationId: workspace.organizationId,
      callerRole: workspace.role,
    });
  }

  @Get('conversations')
  @ApiOperation({ summary: 'List persisted chat conversations for a knowledge base' })
  async listConversations(
    @Query('knowledgeBaseId') knowledgeBaseId: string,
    @Workspace() workspace: WorkspaceContext,
  ) {
    return this.conversations.listByKnowledgeBase(knowledgeBaseId, workspace.organizationId);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'Get a persisted conversation with full message history' })
  async getConversation(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.conversations.getById(id, workspace.organizationId);
  }

  @Delete('conversations/:id')
  @ApiOperation({ summary: 'Delete a persisted conversation' })
  async deleteConversation(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.conversations.delete(id, workspace.organizationId);
  }
}

