export interface UploadResult {
  fileKey: string;
  fileUrl: string;
  sizeBytes: number;
  mimeType: string;
  originalFilename: string;
}

export interface IStorageService {
  uploadFile(file: Express.Multer.File, pathPrefix?: string): Promise<UploadResult>;
  getFile(fileKey: string): Promise<Buffer>;
  deleteFile(fileKey: string): Promise<void>;
  getFilePath(fileKey: string): string;
}

export const STORAGE_SERVICE = 'STORAGE_SERVICE';

