import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalFilesystemStorageAdapter } from '../src/infrastructure/storage/local-filesystem-storage.adapter.js';

describe('LocalFilesystemStorageAdapter', () => {
  let tempRoot: string;
  let adapter: LocalFilesystemStorageAdapter;

  beforeEach(async () => {
    tempRoot = await mkdtemp(path.join(os.tmpdir(), 'ch-ai-storage-'));
    adapter = new LocalFilesystemStorageAdapter(tempRoot, 1024);
  });

  afterEach(async () => {
    await rm(tempRoot, { recursive: true, force: true });
  });

  it('stores, reads metadata, streams, and deletes an object cleanly', async () => {
    const content = Buffer.from('hello ch ai corp', 'utf8');
    const metadata = await adapter.putObject({
      organizationId: 'org-001',
      originalFilename: 'brief.txt',
      mimeType: 'text/plain',
      buffer: content
    });

    expect(metadata.objectKey).toMatch(/^org-001\/.+\.txt$/);
    expect(metadata.sizeBytes).toBe(content.byteLength);

    const head = await adapter.headObject(metadata.objectKey);
    expect(head?.sha256Checksum).toBe(metadata.sha256Checksum);

    const stream = await adapter.getObjectStream(metadata.objectKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    }
    expect(Buffer.concat(chunks).toString('utf8')).toBe('hello ch ai corp');

    await adapter.deleteObject(metadata.objectKey);
    expect(await adapter.headObject(metadata.objectKey)).toBeNull();
  });

  it('blocks directory traversal attempts', async () => {
    await expect(adapter.headObject('../outside/secret.txt')).rejects.toThrow(BadRequestException);
    await expect(adapter.getObjectStream('org-001/../../etc/passwd')).rejects.toThrow(
      BadRequestException
    );
  });

  it('rejects unsupported MIME types and oversized buffers', async () => {
    await expect(
      adapter.putObject({
        organizationId: 'org-001',
        originalFilename: 'malware.exe',
        mimeType: 'application/x-msdownload',
        buffer: Buffer.from('mz')
      })
    ).rejects.toThrow(BadRequestException);

    await expect(
      adapter.putObject({
        organizationId: 'org-001',
        originalFilename: 'huge.txt',
        mimeType: 'text/plain',
        buffer: Buffer.alloc(2048, 'a')
      })
    ).rejects.toThrow(BadRequestException);
  });
});
