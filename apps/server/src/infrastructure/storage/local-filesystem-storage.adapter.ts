import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, constants, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { StoredObjectMetadata } from '@ch/contracts';
import type {
  ObjectStoragePort,
  PutObjectInput,
  StorageHealthResult
} from './object-storage.port.js';

const ALLOWED_MIME_TYPES = new Set([
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'
]);

const SAFE_SEGMENT_PATTERN = /^[a-zA-Z0-9._-]+$/;

@Injectable()
export class LocalFilesystemStorageAdapter implements ObjectStoragePort {
  private readonly rootDir: string;

  constructor(
    rootDir: string,
    private readonly maxFileSizeBytes: number
  ) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(objectKey: string): string {
    if (!objectKey || objectKey.includes('\0') || objectKey.startsWith('/')) {
      throw new BadRequestException('Invalid object key');
    }

    const segments = objectKey.split('/');
    if (
      segments.length < 2 ||
      segments.some((seg) => !seg || seg === '.' || seg === '..' || !SAFE_SEGMENT_PATTERN.test(seg))
    ) {
      throw new BadRequestException('Invalid object key segments');
    }

    const resolved = path.resolve(this.rootDir, ...segments);
    const relative = path.relative(this.rootDir, resolved);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new BadRequestException('Path traversal attempt blocked');
    }

    return resolved;
  }

  private sanitizeExtension(filename: string): string {
    const ext = path.extname(path.basename(filename)).toLowerCase();
    return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : '';
  }

  async putObject(input: PutObjectInput): Promise<StoredObjectMetadata> {
    if (!SAFE_SEGMENT_PATTERN.test(input.organizationId)) {
      throw new BadRequestException('Invalid organizationId for storage path');
    }
    if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
      throw new BadRequestException(`Unsupported content type: ${input.mimeType}`);
    }
    if (input.buffer.byteLength === 0) {
      throw new BadRequestException('Empty files are not allowed');
    }
    if (input.buffer.byteLength > this.maxFileSizeBytes) {
      throw new BadRequestException(
        `File exceeds maximum allowed size (${this.maxFileSizeBytes} bytes)`
      );
    }

    const ext = this.sanitizeExtension(input.originalFilename);
    const objectId = randomUUID();
    const objectKey = `${input.organizationId}/${objectId}${ext}`;
    const targetPath = this.resolveSafePath(objectKey);
    const metadataPath = `${targetPath}.meta.json`;

    await mkdir(path.dirname(targetPath), { recursive: true });

    const sha256Checksum = createHash('sha256').update(input.buffer).digest('hex');
    const metadata: StoredObjectMetadata = {
      objectKey,
      originalFilename: path.basename(input.originalFilename),
      mimeType: input.mimeType,
      sizeBytes: input.buffer.byteLength,
      sha256Checksum,
      driver: 'local',
      createdAt: new Date().toISOString()
    };

    await writeFile(targetPath, input.buffer, { flag: 'wx' });
    await writeFile(metadataPath, JSON.stringify(metadata, null, 2), { encoding: 'utf8' });

    return metadata;
  }

  async headObject(objectKey: string): Promise<StoredObjectMetadata | null> {
    const targetPath = this.resolveSafePath(objectKey);
    const metadataPath = `${targetPath}.meta.json`;
    try {
      await stat(targetPath);
      const raw = await readFile(metadataPath, 'utf8');
      return JSON.parse(raw) as StoredObjectMetadata;
    } catch {
      return null;
    }
  }

  async getObjectStream(objectKey: string): Promise<Readable> {
    const targetPath = this.resolveSafePath(objectKey);
    try {
      await access(targetPath, constants.R_OK);
    } catch {
      throw new NotFoundException('Stored object not found');
    }
    return createReadStream(targetPath);
  }

  async deleteObject(objectKey: string): Promise<void> {
    const targetPath = this.resolveSafePath(objectKey);
    const metadataPath = `${targetPath}.meta.json`;
    await rm(targetPath, { force: true });
    await rm(metadataPath, { force: true });
  }

  async checkHealth(): Promise<StorageHealthResult> {
    try {
      await mkdir(this.rootDir, { recursive: true });
      await access(this.rootDir, constants.R_OK | constants.W_OK);
      return {
        healthy: true,
        driver: 'local',
        detail: 'Local filesystem storage writable'
      };
    } catch (error) {
      return {
        healthy: false,
        driver: 'local',
        detail: error instanceof Error ? error.message : 'Storage directory inaccessible'
      };
    }
  }
}
