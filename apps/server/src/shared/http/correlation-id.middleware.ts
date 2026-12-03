import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import { CORRELATION_ID_HEADER } from '@ch/observability';

export interface RequestWithCorrelation extends IncomingMessage {
  correlationId?: string;
}

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: RequestWithCorrelation, res: ServerResponse, next: () => void): void {
    const incoming = req.headers[CORRELATION_ID_HEADER];
    const headerValue = Array.isArray(incoming) ? incoming[0] : incoming;
    const correlationId =
      typeof headerValue === 'string' && /^[a-zA-Z0-9._-]{8,128}$/.test(headerValue)
        ? headerValue
        : randomUUID();

    req.correlationId = correlationId;
    res.setHeader(CORRELATION_ID_HEADER, correlationId);
    next();
  }
}
