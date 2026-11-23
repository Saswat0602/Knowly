import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  
  // API Service
  API_PORT: z.coerce.number().default(4000),
  API_HOST: z.string().default('localhost'),
  API_URL: z.string().url().default('http://localhost:4000'),
  API_CORS_ORIGIN: z.string().default('http://localhost:3000'),

  // Web Frontend
  WEB_PORT: z.coerce.number().default(3000),
  NEXT_PUBLIC_API_URL: z.string().url().default('http://localhost:4000/api/v1'),

  // Worker
  WORKER_PORT: z.coerce.number().default(4001),
  WORKER_CONCURRENCY: z.coerce.number().default(5),

  // Database
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  POSTGRES_USER: z.string().default('postgres'),
  POSTGRES_PASSWORD: z.string().default('postgres'),
  POSTGRES_DB: z.string().default('knowly_db'),
  POSTGRES_PORT: z.coerce.number().default(5432),

  // Redis
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  // Object Storage
  STORAGE_ENDPOINT: z.string().default('localhost'),
  STORAGE_PORT: z.coerce.number().default(9000),
  STORAGE_USE_SSL: z.preprocess((val) => val === 'true' || val === true, z.boolean()).default(false),
  STORAGE_ACCESS_KEY: z.string().default('minioadmin'),
  STORAGE_SECRET_KEY: z.string().default('minioadmin'),
  STORAGE_BUCKET: z.string().default('knowly-documents'),

  // AI Core
  OPENAI_API_KEY: z.string().optional(),
  DEFAULT_CHAT_MODEL: z.string().default('gpt-4o-mini'),
  DEFAULT_EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  EMBEDDING_DIMENSIONS: z.coerce.number().default(1536),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(env: Record<string, unknown> = process.env): EnvConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const formatted = result.error.format();
    throw new Error(`Environment validation error: ${JSON.stringify(formatted, null, 2)}`);
  }
  return result.data;
}

