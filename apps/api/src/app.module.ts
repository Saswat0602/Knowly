import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './modules/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { StorageModule } from './modules/storage/storage.module';
import { DocumentModule } from './modules/document/document.module';
import { HealthModule } from './modules/health/health.module';
import { KnowledgeBaseModule } from './modules/knowledge-base/knowledge-base.module';
import { QueueModule } from './modules/queue/queue.module';
import { RagModule } from './modules/rag/rag.module';
import { UsageModule } from './modules/usage/usage.module';
import { EvaluationModule } from './modules/evaluation/evaluation.module';
import { McpModule } from './modules/mcp/mcp.module';
import { ConnectorsModule } from './modules/connectors/connectors.module';
import { VaultModule } from './modules/vault/vault.module';
import { AuditModule } from './modules/audit/audit.module';
import { MetricsModule } from './modules/metrics/metrics.module';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { RedisThrottlerStorage } from './common/throttler/redis-throttler.storage';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    ThrottlerModule.forRootAsync({
      useFactory: () => ({
        throttlers: [
          {
            name: 'default',
            ttl: 60000,
            limit: 60,
          },
        ],
        storage: new RedisThrottlerStorage(),
      }),
    }),
    PrismaModule,
    AuthModule,
    StorageModule,
    QueueModule,
    HealthModule,
    KnowledgeBaseModule,
    DocumentModule,
    RagModule,
    UsageModule,
    EvaluationModule,
    McpModule,
    ConnectorsModule,
    VaultModule,
    AuditModule,
    MetricsModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
