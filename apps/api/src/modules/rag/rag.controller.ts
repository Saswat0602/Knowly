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
import { ConversationService } from './conversation.service';
import { RagQueryDto } from './rag.dto';
import { WorkspaceAuthGuard, Workspace, WorkspaceContext } from '../auth/auth.guard';

@ApiTags('RAG')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard)
@Controller('rag')
export class RagController {
  private readonly logger = new Logger(RagController.name);

  constructor(
    private readonly ragService: RagService,
    private readonly conversations: ConversationService,
  ) {}

  @Post('query')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Query Knowledge Base (Multi-turn Hybrid RAG with citations & groundedness)',
  })
  @ApiResponse({
    status: 200,
    description: 'Generated answer with strict source citations',
  })
  async query(@Body() dto: RagQueryDto, @Workspace() workspace: WorkspaceContext) {
    return this.ragService.query(dto, workspace.organizationId, workspace.userId);
  }

  @Post('query/stream')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Stream Knowledge Base Query (Server-Sent Events)',
  })
  async queryStream(
    @Body() dto: RagQueryDto,
    @Res() res: Response,
    @Workspace() workspace: WorkspaceContext,
  ) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    try {
      for await (const event of this.ragService.streamQuery(
        dto,
        workspace.organizationId,
        workspace.userId,
      )) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Stream failed';
      this.logger.error(`Error in queryStream: ${message}`);
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
    } finally {
      res.end();
    }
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

