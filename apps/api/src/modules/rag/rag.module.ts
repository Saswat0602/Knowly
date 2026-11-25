import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RagController } from './rag.controller';
import { RagService } from './rag.service';
import { VectorStoreService } from './vector-store.service';

@Module({
  imports: [PrismaModule],
  controllers: [RagController],
  providers: [RagService, VectorStoreService],
  exports: [RagService, VectorStoreService],
})
export class RagModule {}

