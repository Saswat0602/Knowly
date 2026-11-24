import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import { IStorageService, UploadResult } from './storage.interface';

@Injectable()
export class LocalStorageService implements IStorageService {
  private readonly logger = new Logger(LocalStorageService.name);
  private readonly uploadDir: string;

  constructor() {
    // Default to 'data/uploads' at repository root
    this.uploadDir =
      process.env.STORAGE_LOCAL_DIR ||
      path.resolve(process.cwd(), '../../data/uploads');
    this.init();
  }

  private async init() {
    try {
      await fs.mkdir(this.uploadDir, { recursive: true });
      this.logger.log(`📁 Local storage directory initialized at: ${this.uploadDir}`);
    } catch (err) {
      this.logger.error(`Failed to initialize storage directory: ${err}`);
    }
  }

  async uploadFile(file: Express.Multer.File, pathPrefix = 'general'): Promise<UploadResult> {
    const targetFolder = path.join(this.uploadDir, pathPrefix);
    await fs.mkdir(targetFolder, { recursive: true });

    // Generate safe unique filename
    const uniqueId = crypto.randomUUID();
    const sanitizedOriginal = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
    const filename = `${uniqueId}-${sanitizedOriginal}`;
    const destinationPath = path.join(targetFolder, filename);

    await fs.writeFile(destinationPath, file.buffer);

    const relativeKey = `${pathPrefix}/${filename}`;
    this.logger.log(`Saved file: ${relativeKey} (${file.size} bytes)`);

    return {
      fileKey: relativeKey,
      fileUrl: `/uploads/${relativeKey}`,
      sizeBytes: file.size,
      mimeType: file.mimetype,
      originalFilename: file.originalname,
    };
  }

  async getFile(fileKey: string): Promise<Buffer> {
    const fullPath = this.getFilePath(fileKey);
    return fs.readFile(fullPath);
  }

  async deleteFile(fileKey: string): Promise<void> {
    const fullPath = this.getFilePath(fileKey);
    try {
      await fs.unlink(fullPath);
      this.logger.log(`Deleted file: ${fileKey}`);
    } catch (err) {
      this.logger.warn(`Could not delete file ${fileKey}: ${err}`);
    }
  }

  getFilePath(fileKey: string): string {
    return path.join(this.uploadDir, fileKey);
  }
}

