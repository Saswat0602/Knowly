import { Global, Module } from '@nestjs/common';
import { LocalStorageService } from './local-storage.service';
import { S3StorageService } from './s3-storage.service';
import { STORAGE_SERVICE } from './storage.interface';

@Global()
@Module({
  providers: [
    LocalStorageService,
    S3StorageService,
    {
      provide: STORAGE_SERVICE,
      useFactory: (local: LocalStorageService, s3: S3StorageService) => {
        return process.env.STORAGE_DRIVER === 's3' ? s3 : local;
      },
      inject: [LocalStorageService, S3StorageService],
    },
  ],
  exports: [STORAGE_SERVICE, LocalStorageService, S3StorageService],
})
export class StorageModule {}

