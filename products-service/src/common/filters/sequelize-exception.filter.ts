import {
  Catch,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { BaseError, ConnectionError, TimeoutError } from 'sequelize';

/**
 * Database errors that reach the HTTP layer (A6, E1), in Nest's default body
 * shape (D4):
 * - transient (connection refused/lost, pool exhausted, lock-wait timeout) → 503,
 *   so clients know a retry may succeed;
 * - anything else → 500 with a generic message. SQL and driver messages are
 *   logged, never sent.
 * Errors the services handle themselves (e.g. duplicate token → 409) never get here.
 */
@Catch(BaseError)
export class SequelizeExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(SequelizeExceptionFilter.name);

  catch(exception: BaseError, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const route = `${request.method} ${request.url}`;

    // ConnectionRefused/HostNotReachable/ConnectionAcquireTimeout... all extend
    // ConnectionError. TimeoutError (lock wait) extends DatabaseError, so it
    // must be checked before the generic case.
    if (
      exception instanceof ConnectionError ||
      exception instanceof TimeoutError
    ) {
      this.logger.warn(`${route}: database unavailable (${exception.name})`);
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'Service temporarily unavailable',
        error: 'Service Unavailable',
      });
      return;
    }

    this.logger.error(
      `${route}: ${exception.name}: ${exception.message}`,
      exception.stack,
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    });
  }
}
