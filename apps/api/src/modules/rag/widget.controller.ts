import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Res,
  HttpCode,
  HttpStatus,
  NotFoundException,
  UseGuards,
  Logger,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  IsString,
  MinLength,
  MaxLength,
  IsOptional,
  IsInt,
  Min,
  Max,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { UserRole, type PublicWidgetInfoDTO } from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RagService } from './rag.service';
import { ConversationTurnDto, RagQueryDto } from './rag.dto';

export class WidgetQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1500)
  query!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(8)
  topK?: number = 5;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConversationTurnDto)
  history?: ConversationTurnDto[];
}

/**
 * Unauthenticated read-only RAG widget endpoints strictly scoped by publicShareToken.
 */
@ApiTags('Public Widget')
@UseGuards(ThrottlerGuard)
@Controller('widget')
export class WidgetController {
  private readonly logger = new Logger(WidgetController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ragService: RagService,
  ) {}

  private async resolveSharedKnowledgeBase(shareToken: string) {
    const cleanToken = shareToken?.trim();
    if (!cleanToken) {
      throw new NotFoundException('Shared widget not found');
    }

    const kb = await this.prisma.knowledgeBase.findFirst({
      where: { publicShareToken: cleanToken },
      select: {
        id: true,
        name: true,
        description: true,
        organizationId: true,
        _count: { select: { documents: true } },
      },
    });

    if (!kb) {
      throw new NotFoundException('Shared widget token is invalid or has been revoked');
    }
    return kb;
  }

  @Get(':shareToken')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @ApiOperation({ summary: 'Get public metadata for a shared Knowledge Base widget' })
  async getPublicInfo(@Param('shareToken') shareToken: string): Promise<PublicWidgetInfoDTO> {
    const kb = await this.resolveSharedKnowledgeBase(shareToken);
    return {
      knowledgeBaseId: kb.id,
      name: kb.name,
      description: kb.description ?? undefined,
      documentCount: kb._count.documents,
    };
  }

  @Post(':shareToken/query/stream')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stream read-only grounded answers for a shared Knowledge Base widget' })
  async streamWidgetQuery(
    @Param('shareToken') shareToken: string,
    @Body() dto: WidgetQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const kb = await this.resolveSharedKnowledgeBase(shareToken);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    const ragDto: RagQueryDto = {
      knowledgeBaseId: kb.id,
      query: dto.query,
      topK: dto.topK ?? 5,
      minScore: 0,
      enableHybrid: true,
      enableReranking: true,
      enableQueryRewrite: Boolean(dto.history && dto.history.length > 0),
      persistConversation: false,
      history: dto.history?.slice(-6),
    };

    try {
      for await (const event of this.ragService.streamQuery(
        ragDto,
        kb.organizationId,
        undefined,
        UserRole.VIEWER,
      )) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Widget stream failed';
      this.logger.error(`Error in streamWidgetQuery: ${message}`);
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
    } finally {
      res.end();
    }
  }
}

