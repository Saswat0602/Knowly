import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger, RequestMethod } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  const port = process.env.API_PORT ? parseInt(process.env.API_PORT, 10) : 4000;
  const corsOrigin = process.env.API_CORS_ORIGIN || 'http://localhost:3000';

  // API Prefix (keep /metrics at root for Prometheus scraping)
  app.setGlobalPrefix('api/v1', {
    exclude: [{ path: 'metrics', method: RequestMethod.GET }],
  });

  // CORS
  app.enableCors({
    origin: [corsOrigin, 'http://localhost:3000'],
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Swagger Documentation
  const config = new DocumentBuilder()
    .setTitle('Knowly AI Knowledge Platform API')
    .setDescription('Enterprise multi-tenant RAG, Document Ingestion, and AI Workflows API')
    .setVersion('1.0')
    .addTag('Health')
    .addTag('Knowledge Bases')
    .addTag('Documents')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  await app.listen(port);
  logger.log(`🚀 API Service running on: http://localhost:${port}/api/v1`);
  logger.log(`📖 Swagger API Docs available at: http://localhost:${port}/docs`);
}

bootstrap().catch((err) => {
  console.error('Fatal startup error in API application:', err);
  process.exit(1);
});

