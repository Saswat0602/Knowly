import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RagController } from './rag.controller';
import { RagService } from './rag.service';
import { AgentWorkflowService } from './agent-workflow.service';
import { VectorStoreService } from './vector-store.service';
import { ConversationService } from './conversation.service';

@Module({
  imports: [PrismaModule],
  controllers: [RagController],
  providers: [RagService, AgentWorkflowService, VectorStoreService, ConversationService],
  exports: [RagService, AgentWorkflowService, VectorStoreService, ConversationService],
})
export class RagModule {}

