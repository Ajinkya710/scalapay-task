import type { ConfigService } from '@nestjs/config';
import type { SequelizeModuleOptions } from '@nestjs/sequelize';

/**
 * Sequelize options built from environment variables: DB_* normally, DB_TEST_*
 * when NODE_ENV=test (Vitest sets it), matching the two services in docker-compose.yml.
 * Credentials have no defaults: a missing or empty value stops the app at startup,
 * and so does a root username. The app connects as its dedicated user only.
 */
export function createSequelizeOptions(
  config: ConfigService,
): SequelizeModuleOptions {
  const prefix = config.get<string>('NODE_ENV') === 'test' ? 'DB_TEST_' : 'DB_';
  const optional = (name: string) => config.get<string>(prefix + name);
  const required = (name: string): string => {
    const value = optional(name);
    if (!value) {
      throw new Error(`Environment variable ${prefix}${name} is required`);
    }
    return value;
  };

  const username = required('USERNAME');
  if (username.toLowerCase() === 'root') {
    throw new Error(
      `${prefix}USERNAME must be the dedicated app user, not root`,
    );
  }

  return {
    dialect: 'mysql',
    host: required('HOST'),
    port: Number(optional('PORT') || '3306'),
    username,
    password: required('PASSWORD'),
    database: required('NAME'),
    // Always TLS. MySQL 8's default login (caching_sha2_password) needs a secure
    // connection whenever its login cache is cold, e.g. right after a restart.
    // The certificate is verified unless *_SSL_VERIFY=false (local self-signed certs only).
    dialectOptions: {
      ssl: { rejectUnauthorized: optional('SSL_VERIFY') !== 'false' },
    },
    // Models registered with SequelizeModule.forFeature() are added automatically.
    autoLoadModels: true,
    // Schema changes go through migrations only (src/database/migrations).
    // `false` must be explicit: @nestjs/sequelize runs sync() when it is undefined.
    synchronize: false,
    logging: false,
  };
}
