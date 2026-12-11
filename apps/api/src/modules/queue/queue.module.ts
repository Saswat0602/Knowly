import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QueueName } from '@knowly/shared';
import { QueueMonitorController } from './queue-monitor.controller';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      useFactory: () => ({
        connection: {
          host: process.env.REDIS_HOST || 'localhost',
          port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379,
          password: process.env.REDIS_PASSWORD || undefined,
        },
      }),
    }),
    BullModule.registerQueue({
      name: QueueName.DOCUMENT_INGESTION,
    }),
    BullModule.registerQueue({
      name: QueueName.EMBEDDING_GENERATION,
    }),
    BullModule.registerQueue({
      name: QueueName.CONNECTOR_SYNC,
    }),
  ],
  controllers: [QueueMonitorController],
  exports: [BullModule],
})
export class QueueModule {}

