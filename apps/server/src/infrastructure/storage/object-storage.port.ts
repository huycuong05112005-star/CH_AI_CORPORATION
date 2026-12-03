import type { Readable } from 'node:stream';
import type { StoredObjectMetadata } from '@ch/contracts';

export interface PutObjectInput {
  organizationId: string;
  originalFilename: string;
  mimeType: string;
  buffer: Buffer;
}

export interface StorageHealthResult {
  healthy: boolean;
  driver: 'local' | 's3';
  detail?: string;
}

export const OBJECT_STORAGE_PORT = Symbol('OBJECT_STORAGE_PORT');

export interface ObjectStoragePort {
  putObject(input: PutObjectInput): Promise<StoredObjectMetadata>;
  getObjectStream(objectKey: string): Promise<Readable>;
  headObject(objectKey: string): Promise<StoredObjectMetadata | null>;
  deleteObject(objectKey: string): Promise<void>;
  checkHealth(): Promise<StorageHealthResult>;
}
