import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { McpClientModule } from '../mcp/mcp-client.module';
import { VaultModule } from '../vault/vault.module';
import { UsageModule } from '../usage/usage.module';
import { RagController } from './rag.controller';
import { WidgetController } from './widget.controller';
import { RagService } from './rag.service';
import { AgentWorkflowService } from './agent-workflow.service';
import { DeepResearchService } from './deep-research.service';
import { VectorStoreService } from './vector-store.service';
import { ConversationService } from './conversation.service';
import { RagCacheService } from './rag-cache.service';

@Module({
  imports: [PrismaModule, McpClientModule, VaultModule, UsageModule],
  controllers: [RagController, WidgetController],
  providers: [
    RagService,
    AgentWorkflowService,
    DeepResearchService,
    VectorStoreService,
    ConversationService,
    RagCacheService,
  ],
  exports: [
    RagService,
    AgentWorkflowService,
    DeepResearchService,
    VectorStoreService,
    ConversationService,
    RagCacheService,
  ],
})
export class RagModule {}

