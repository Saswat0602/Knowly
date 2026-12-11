import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { McpClientService } from './mcp-client.service';

@Module({
  imports: [PrismaModule],
  providers: [McpClientService],
  exports: [McpClientService],
})
export class McpClientModule {}

