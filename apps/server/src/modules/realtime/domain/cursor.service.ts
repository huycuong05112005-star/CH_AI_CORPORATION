import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable
} from '@nestjs/common';
import { EnvService } from '../../../bootstrap/env.service.js';

export const CURSOR_FORMAT_VERSION = 1;

export interface DecodedCursor {
  version: number;
  organizationId: string;
  sequence: number;
}

export class StaleCursorException extends HttpException {
  constructor(minRetainedSequence: number) {
    super(
      {
        code: 'STALE_CURSOR',
        message: `Synchronization cursor expired before retained event history (minRetainedSequence=${minRetainedSequence}). Full client resynchronization required.`,
        minRetainedSequence
      },
      HttpStatus.GONE
    );
  }
}

@Injectable()
export class CursorService {
  constructor(private readonly envService: EnvService) {}

  private getSigningKey(): string {
    return (
      this.envService.env.SSE_CURSOR_HMAC_SECRET ??
      this.envService.env.JWT_ACCESS_SECRET ??
      'dev_only_fallback_secret_must_be_overridden_in_env_32chars'
    );
  }

  encode(organizationId: string, sequence: number): string {
    const safeSeq = Math.max(0, Math.floor(sequence));
    const payloadObj = {
      v: CURSOR_FORMAT_VERSION,
      org: organizationId,
      seq: safeSeq
    };
    const encodedPayload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
    const body = `v${CURSOR_FORMAT_VERSION}.${encodedPayload}`;
    const sig = createHmac('sha256', this.getSigningKey()).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  decodeAndVerify(rawCursor: string, authenticatedOrganizationId: string): DecodedCursor {
    const parts = rawCursor.trim().split('.');
    if (parts.length !== 3) {
      throw new BadRequestException({
        code: 'INVALID_CURSOR',
        message: 'Malformed synchronization cursor format.'
      });
    }

    const [versionTag, encodedPayload, signature] = parts;
    if (!versionTag || !encodedPayload || !signature) {
      throw new BadRequestException({
        code: 'INVALID_CURSOR',
        message: 'Incomplete synchronization cursor.'
      });
    }

    if (versionTag !== `v${CURSOR_FORMAT_VERSION}`) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_CURSOR_VERSION',
        message: `Unsupported synchronization cursor version "${versionTag}".`
      });
    }

    const body = `${versionTag}.${encodedPayload}`;
    const expectedSig = createHmac('sha256', this.getSigningKey()).update(body).digest('base64url');
    const sigBuf = Buffer.from(signature, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');

    if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
      throw new BadRequestException({
        code: 'INVALID_CURSOR_SIGNATURE',
        message: 'Synchronization cursor failed integrity verification.'
      });
    }

    let parsed: { v?: unknown; org?: unknown; seq?: unknown };
    try {
      const jsonText = Buffer.from(encodedPayload, 'base64url').toString('utf8');
      parsed = JSON.parse(jsonText) as { v?: unknown; org?: unknown; seq?: unknown };
    } catch {
      throw new BadRequestException({
        code: 'INVALID_CURSOR',
        message: 'Unable to parse synchronization cursor payload.'
      });
    }

    if (
      parsed.v !== CURSOR_FORMAT_VERSION ||
      typeof parsed.org !== 'string' ||
      typeof parsed.seq !== 'number' ||
      !Number.isInteger(parsed.seq) ||
      parsed.seq < 0
    ) {
      throw new BadRequestException({
        code: 'INVALID_CURSOR',
        message: 'Invalid synchronization cursor claims.'
      });
    }

    if (parsed.org !== authenticatedOrganizationId) {
      throw new ForbiddenException({
        code: 'CROSS_ORGANIZATION_CURSOR',
        message: 'Cursor does not belong to the authenticated organization.'
      });
    }

    return {
      version: parsed.v,
      organizationId: parsed.org,
      sequence: parsed.seq
    };
  }
}
