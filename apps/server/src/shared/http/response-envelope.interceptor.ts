import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import type { RequestWithCorrelation } from './correlation-id.middleware.js';

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta: {
    requestId: string;
    timestamp: string;
  };
}

@Injectable()
export class ResponseEnvelopeInterceptor<T>
  implements NestInterceptor<T, SuccessEnvelope<T> | T>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>
  ): Observable<SuccessEnvelope<T> | T> {
    const req = context.switchToHttp().getRequest<RequestWithCorrelation>();
    const requestId = req.correlationId ?? 'unknown';

    return next.handle().pipe(
      map((payload) => {
        if (
          payload !== null &&
          typeof payload === 'object' &&
          'success' in payload &&
          'meta' in payload
        ) {
          return payload;
        }
        return {
          success: true,
          data: payload,
          meta: {
            requestId,
            timestamp: new Date().toISOString()
          }
        };
      })
    );
  }
}
