import type { ConfigService } from '@nestjs/config';
import { createSequelizeOptions } from './database.config.js';

const configFrom = (env: Record<string, string | undefined>) =>
  ({ get: (key: string) => env[key] }) as unknown as ConfigService;

const env = {
  DB_HOST: '127.0.0.1',
  DB_PORT: '3306',
  DB_NAME: 'ecommerce',
  DB_USERNAME: 'ecommerce_app',
  DB_PASSWORD: 'app-secret',
  DB_SYNCHRONIZE: 'true',
  DB_TEST_HOST: '127.0.0.1',
  DB_TEST_PORT: '3307',
  DB_TEST_NAME: 'ecommerce_test',
  DB_TEST_USERNAME: 'ecommerce_test_app',
  DB_TEST_PASSWORD: 'test-secret',
  DB_TEST_SYNCHRONIZE: 'true',
};

describe('createSequelizeOptions', () => {
  // U-CFG-01 (changed per A4: schema changes only through migrations, never synchronize)
  it('uses the DB_* variables outside tests', () => {
    expect(
      createSequelizeOptions(configFrom({ ...env, NODE_ENV: 'development' })),
    ).toMatchObject({
      dialect: 'mysql',
      host: '127.0.0.1',
      port: 3306,
      database: 'ecommerce',
      username: 'ecommerce_app',
      password: 'app-secret',
      synchronize: false,
    });
  });

  // U-CFG-02 (A4). `false` must be explicit: @nestjs/sequelize runs sync()
  // when `synchronize` is undefined.
  it.each(['development', 'test'])(
    'never enables synchronize, even with *_SYNCHRONIZE=true (NODE_ENV=%s)',
    (nodeEnv) => {
      const options = createSequelizeOptions(
        configFrom({ ...env, NODE_ENV: nodeEnv }),
      );
      expect(options.synchronize).toBe(false);
    },
  );

  it('uses the DB_TEST_* variables when NODE_ENV=test', () => {
    expect(
      createSequelizeOptions(configFrom({ ...env, NODE_ENV: 'test' })),
    ).toMatchObject({
      port: 3307,
      database: 'ecommerce_test',
      username: 'ecommerce_test_app',
      password: 'test-secret',
    });
  });

  it('defaults the port to 3306 and TLS to verified', () => {
    expect(
      createSequelizeOptions(configFrom({ ...env, DB_PORT: undefined })),
    ).toMatchObject({
      port: 3306,
      dialectOptions: { ssl: { rejectUnauthorized: true } },
    });
  });

  it.each([
    ['DB_SSL_VERIFY', undefined],
    ['DB_TEST_SSL_VERIFY', 'test'],
  ])('skips certificate verification only when %s=false', (key, nodeEnv) => {
    expect(
      createSequelizeOptions(
        configFrom({ ...env, NODE_ENV: nodeEnv, [key]: 'false' }),
      ),
    ).toMatchObject({
      dialectOptions: { ssl: { rejectUnauthorized: false } },
    });
  });

  it.each([
    ['DB_USERNAME', 'root', undefined],
    ['DB_USERNAME', 'ROOT', undefined],
    ['DB_TEST_USERNAME', 'root', 'test'],
  ])('refuses %s=%s', (key, username, nodeEnv) => {
    expect(() =>
      createSequelizeOptions(
        configFrom({ ...env, NODE_ENV: nodeEnv, [key]: username }),
      ),
    ).toThrow(`${key} must be the dedicated app user, not root`);
  });

  it.each(['DB_HOST', 'DB_NAME', 'DB_USERNAME', 'DB_PASSWORD'])(
    'throws when %s is missing or empty',
    (key) => {
      for (const value of [undefined, '']) {
        expect(() =>
          createSequelizeOptions(configFrom({ ...env, [key]: value })),
        ).toThrow(`${key} is required`);
      }
    },
  );

  it('throws when DB_TEST_PASSWORD is missing under NODE_ENV=test', () => {
    expect(() =>
      createSequelizeOptions(
        configFrom({ ...env, NODE_ENV: 'test', DB_TEST_PASSWORD: '' }),
      ),
    ).toThrow('DB_TEST_PASSWORD is required');
  });
});
