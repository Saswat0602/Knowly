import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RagModule } from '../rag/rag.module';
import { McpClientModule } from './mcp-client.module';
import { McpServerService } from './mcp-server.service';
import { McpServerController } from './mcp-server.controller';
import { McpConnectionsController } from './mcp-connections.controller';

@Module({
  imports: [PrismaModule, RagModule, McpClientModule],
  controllers: [McpConnectionsController, McpServerController],
  providers: [McpServerService],
  exports: [McpServerService, McpClientModule],
})
export class McpModule {}
