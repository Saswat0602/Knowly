import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from '@aws-sdk/client-s3';
import * as crypto from 'crypto';
import { IStorageService, UploadResult } from './storage.interface';

/**
 * S3/MinIO-compatible object storage driver for uploaded knowledge base documents.
 */
@Injectable()
export class S3StorageService implements IStorageService, OnModuleInit {
  private readonly logger = new Logger(S3StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly endpointUrl: string;

  constructor() {
    const endpoint = process.env.STORAGE_ENDPOINT || 'localhost';
    const port = process.env.STORAGE_PORT || '9000';
    const useSsl = process.env.STORAGE_USE_SSL === 'true';
    const protocol = useSsl ? 'https' : 'http';
    this.endpointUrl = `${protocol}://${endpoint}:${port}`;
    this.bucket = process.env.STORAGE_BUCKET || 'knowly-documents';

    this.client = new S3Client({
      endpoint: this.endpointUrl,
      region: process.env.STORAGE_REGION || 'us-east-1',
      credentials: {
        accessKeyId: process.env.STORAGE_ACCESS_KEY || 'minioadmin',
        secretAccessKey: process.env.STORAGE_SECRET_KEY || 'minioadmin',
      },
      forcePathStyle: true,
    });
  }

  async onModuleInit() {
    if (process.env.STORAGE_DRIVER === 's3') {
      await this.ensureBucket();
    }
  }

  private async ensureBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      this.logger.log(`🪣 Connected to S3/MinIO bucket "${this.bucket}" at ${this.endpointUrl}`);
    } catch {
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        this.logger.log(`🪣 Created S3/MinIO bucket "${this.bucket}" at ${this.endpointUrl}`);
      } catch (err) {
        this.logger.warn(
          `Could not verify/create S3 bucket "${this.bucket}": ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }

  async uploadFile(file: Express.Multer.File, pathPrefix = 'general'): Promise<UploadResult> {
    const uniqueId = crypto.randomUUID();
    const sanitizedOriginal = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    const fileKey = `${pathPrefix}/${uniqueId}-${sanitizedOriginal}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: fileKey,
        Body: file.buffer,
        ContentType: file.mimetype,
      }),
    );

    this.logger.log(`Uploaded to S3/MinIO: ${fileKey} (${file.size} bytes)`);

    return {
      fileKey,
      fileUrl: `${this.endpointUrl}/${this.bucket}/${fileKey}`,
      sizeBytes: file.size,
      mimeType: file.mimetype,
      originalFilename: file.originalname,
    };
  }

  async getFile(fileKey: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: fileKey,
      }),
    );
    if (!response.Body) {
      throw new Error(`Empty response body for S3 key: ${fileKey}`);
    }
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async deleteFile(fileKey: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: fileKey,
        }),
      );
      this.logger.log(`Deleted from S3/MinIO: ${fileKey}`);
    } catch (err) {
      this.logger.warn(`Could not delete S3 key ${fileKey}: ${err}`);
    }
  }

  getFilePath(fileKey: string): string {
    return `${this.endpointUrl}/${this.bucket}/${fileKey}`;
  }
}
