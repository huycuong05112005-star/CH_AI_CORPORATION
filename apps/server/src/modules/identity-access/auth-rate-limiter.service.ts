import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ValkeyService } from '../../infrastructure/valkey/valkey.service.js';

interface MemoryBucket {
  count: number;
  expiresAt: number;
}

@Injectable()
export class AuthRateLimiterService {
  private readonly memoryBuckets = new Map<string, MemoryBucket>();

  constructor(private readonly valkeyService: ValkeyService) {}

  async consume(key: string, maxRequests = 15, windowSeconds = 60): Promise<void> {
    const bucketKey = `ratelimit:auth:${key}`;
    const client = this.valkeyService.getClient();

    if (client.status === 'wait') {
      await client.connect().catch(() => undefined);
    }

    if (client.status === 'ready') {
      try {
        const count = await client.incr(bucketKey);
        if (count === 1) {
          await client.expire(bucketKey, windowSeconds);
        }
        if (count > maxRequests) {
          throw new HttpException(
            {
              code: 'TOO_MANY_REQUESTS',
              message: 'Too many authentication attempts. Please try again later.'
            },
            HttpStatus.TOO_MANY_REQUESTS
          );
        }
        return;
      } catch (err) {
        if (err instanceof HttpException) {
          throw err;
        }
        // Fallback to process-local limiter if Valkey is temporarily unavailable
      }
    }

    const now = Date.now();
    const existing = this.memoryBuckets.get(bucketKey);
    if (!existing || existing.expiresAt <= now) {
      this.memoryBuckets.set(bucketKey, {
        count: 1,
        expiresAt: now + windowSeconds * 1000
      });
      return;
    }

    existing.count += 1;
    if (existing.count > maxRequests) {
      throw new HttpException(
        {
          code: 'TOO_MANY_REQUESTS',
          message: 'Too many authentication attempts. Please try again later.'
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }
}
