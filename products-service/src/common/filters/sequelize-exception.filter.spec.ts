import type { ArgumentsHost } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import {
  ConnectionAcquireTimeoutError,
  ConnectionError,
  ConnectionRefusedError,
  DatabaseError,
  HostNotReachableError,
  TimeoutError,
} from 'sequelize';
import { SequelizeExceptionFilter } from './sequelize-exception.filter.js';

// U-FLT: database errors → HTTP (A6, E1), in Nest's default body shape (D4).
function fakeResponse() {
  const response = { status: vi.fn(), json: vi.fn() };
  response.status.mockReturnValue(response);
  response.json.mockReturnValue(response);
  return response;
}

function hostFor(response: ReturnType<typeof fakeResponse>) {
  return {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ method: 'GET', url: '/products' }),
    }),
  } as unknown as ArgumentsHost;
}

const sqlError = (message: string, sql: string) =>
  Object.assign(new Error(message), { sql });

const unavailable = {
  statusCode: 503,
  message: 'Service temporarily unavailable',
  error: 'Service Unavailable',
};

let logError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SequelizeExceptionFilter (U-FLT)', () => {
  it.each([
    [
      'ConnectionRefusedError',
      () =>
        new ConnectionRefusedError(
          new Error('connect ECONNREFUSED 127.0.0.1:3307'),
        ),
    ],
    [
      'ConnectionError',
      () =>
        new ConnectionError(
          new Error('Connection lost: The server closed the connection.'),
        ),
    ],
    [
      'ConnectionAcquireTimeoutError',
      () => new ConnectionAcquireTimeoutError(new Error('Operation timeout')),
    ],
    [
      'HostNotReachableError',
      () => new HostNotReachableError(new Error('connect EHOSTUNREACH')),
    ],
  ])('U-FLT-01 %s → 503', (_name, makeError) => {
    const response = fakeResponse();
    new SequelizeExceptionFilter().catch(makeError(), hostFor(response));

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(unavailable);
  });

  it('U-FLT-02 lock-wait TimeoutError → 503', () => {
    const response = fakeResponse();
    const error = new TimeoutError(
      sqlError(
        'Lock wait timeout exceeded; try restarting transaction',
        'SELECT * FROM `products` WHERE `id` = 1 FOR UPDATE',
      ),
    );
    new SequelizeExceptionFilter().catch(error, hostFor(response));

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(unavailable);
  });

  it('U-FLT-03 other DatabaseError → generic 500, no SQL in the body, logged', () => {
    const response = fakeResponse();
    const error = new DatabaseError(
      sqlError(
        "Unknown column 'secret_column' in 'field list'",
        'INSERT INTO `products` (`secret_column`) VALUES (1)',
      ),
    );
    new SequelizeExceptionFilter().catch(error, hostFor(response));

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: 500,
      message: 'Internal server error',
    });
    const body = JSON.stringify(response.json.mock.calls[0][0]);
    expect(body).not.toContain('secret_column');
    expect(body).not.toContain('INSERT INTO');
    expect(logError).toHaveBeenCalled();
  });
});
