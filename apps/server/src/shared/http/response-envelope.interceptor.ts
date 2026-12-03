import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor
} from '@nestjs/common';
import type { ResponseMeta } from '@ch/contracts';
import { map, type Observable } from 'rxjs';
import type { RequestWithCorrelation } from './correlation-id.middleware.js';

export interface PaginatedPayload<T> {
  __paginated: true;
  items: T[];
  pagination: NonNullable<ResponseMeta['pagination']>;
}

export function paginated<T>(
  items: T[],
  pagination: NonNullable<ResponseMeta['pagination']>
): PaginatedPayload<T> {
  return { __paginated: true, items, pagination };
}

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  meta: ResponseMeta;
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

        if (
          payload !== null &&
          typeof payload === 'object' &&
          '__paginated' in payload &&
          (payload as Record<string, unknown>).__paginated === true
        ) {
          const paged = payload as unknown as PaginatedPayload<unknown>;
          return {
            success: true,
            data: paged.items as unknown as T,
            meta: {
              requestId,
              timestamp: new Date().toISOString(),
              pagination: paged.pagination
            }
          };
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
