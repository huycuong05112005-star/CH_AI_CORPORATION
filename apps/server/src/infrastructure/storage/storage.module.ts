import { Global, Module } from '@nestjs/common';
import { EnvService } from '../../bootstrap/env.service.js';
import { LocalFilesystemStorageAdapter } from './local-filesystem-storage.adapter.js';
import { OBJECT_STORAGE_PORT } from './object-storage.port.js';

@Global()
@Module({
  providers: [
    {
      provide: OBJECT_STORAGE_PORT,
      inject: [EnvService],
      useFactory: (envService: EnvService): LocalFilesystemStorageAdapter =>
        new LocalFilesystemStorageAdapter(
          envService.env.LOCAL_STORAGE_ROOT,
          envService.env.STORAGE_MAX_FILE_SIZE_BYTES
        )
    }
  ],
  exports: [OBJECT_STORAGE_PORT]
})
export class StorageModule {}
