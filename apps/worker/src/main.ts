import * as dotenv from 'dotenv';
dotenv.config({ path: '../../.env' });
dotenv.config();

import { createDocumentIngestionWorker } from './processors/ingestion.processor';
import { createConnectorSyncWorker } from './processors/connector-sync.processor';

async function bootstrap() {
  console.log('----------------------------------------------------');
  console.log('🤖 Knowly Background Worker initializing...');
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log('----------------------------------------------------');

  const redisConfig = {
    host: process.env.REDIS_HOST || 'localhost',
    port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  };

  const ingestionWorker = createDocumentIngestionWorker(redisConfig);
  const connectorWorker = createConnectorSyncWorker(redisConfig);

  console.log('✅ Document Ingestion & Connector Sync Workers listening on BullMQ queues.');

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}. Gracefully closing workers...`);
    await Promise.all([ingestionWorker.close(), connectorWorker.close()]);
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Fatal error starting background worker:', err);
  process.exit(1);
});
