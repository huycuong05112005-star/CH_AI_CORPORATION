import {
  ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger
} from '@nestjs/common';
import type { ProblemDetails } from '@ch/contracts';
import type { RequestWithCorrelation } from './correlation-id.middleware.js';

interface NodeResponseLike {
  status(code: number): NodeResponseLike;
  setHeader?(name: string, value: string): void;
  json(body: unknown): void;
}

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithCorrelation & { url?: string }>();
    const res = ctx.getResponse<NodeResponseLike>();

    const requestId = req.correlationId ?? 'unknown';
    const timestamp = new Date().toISOString();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = 'Internal Server Error';
    let detail = 'An unexpected internal error occurred.';
    let code = 'INTERNAL_SERVER_ERROR';
    let errors: ProblemDetails['errors'];

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'string') {
        detail = response;
        title = exception.name;
      } else if (typeof response === 'object' && response !== null) {
        const obj = response as Record<string, unknown>;
        title = typeof obj.error === 'string' ? obj.error : exception.name;
        detail =
          typeof obj.message === 'string'
            ? obj.message
            : Array.isArray(obj.message)
              ? obj.message.join('; ')
              : exception.message;
        code = typeof obj.code === 'string' ? obj.code : this.statusToCode(status);
        if (Array.isArray(obj.errors)) {
          errors = obj.errors as ProblemDetails['errors'];
        }
      }
    } else if (exception instanceof Error) {
      this.logger.error({ err: exception, requestId }, 'Unhandled server exception');
    }

    const body: ProblemDetails = {
      type: `https://httpstatuses.com/${status}`,
      title,
      status,
      detail,
      instance: req.url,
      code,
      ...(errors ? { errors } : {}),
      requestId,
      timestamp
    };

    res.setHeader?.('Content-Type', 'application/problem+json');
    res.status(status).json(body);
  }

  private statusToCode(status: number): string {
    switch (status) {
      case 400:
        return 'BAD_REQUEST';
      case 401:
        return 'UNAUTHORIZED';
      case 403:
        return 'FORBIDDEN';
      case 404:
        return 'NOT_FOUND';
      case 409:
        return 'CONFLICT';
      case 413:
        return 'PAYLOAD_TOO_LARGE';
      case 429:
        return 'TOO_MANY_REQUESTS';
      case 503:
        return 'SERVICE_UNAVAILABLE';
      default:
        return `HTTP_${status}`;
    }
  }
}
