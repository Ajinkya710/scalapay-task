import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { SequelizeModule } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import { createSequelizeOptions } from './database.config.js';
import { createMigrator } from './migrator.js';

/**
 * Migration CLI, run from the build:
 *   npm run db:migrate        → node dist/database/migrate.js up
 *   npm run db:migrate:undo   → node dist/database/migrate.js down (last one only)
 * Connects with the same settings as the app (createSequelizeOptions: env vars,
 * TLS, never root), without the rest of the app or its startup checks.
 */
@Module({
  imports: [
    // Global, as in AppModule, so SequelizeModule's factory can inject ConfigService.
    ConfigModule.forRoot({ isGlobal: true }),
    SequelizeModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createSequelizeOptions,
    }),
  ],
})
class MigrationModule {}

async function run(command: string | undefined): Promise<void> {
  if (command !== 'up' && command !== 'down') {
    throw new Error('Usage: node dist/database/migrate.js <up|down>');
  }
  const context = await NestFactory.createApplicationContext(MigrationModule, {
    logger: ['error', 'warn'],
  });
  try {
    const migrator = createMigrator(context.get(Sequelize));
    const applied =
      command === 'up' ? await migrator.up() : await migrator.down();
    console.log(
      applied.length === 0
        ? 'Nothing to do.'
        : `${command === 'up' ? 'Applied' : 'Reverted'}: ${applied.map((m) => m.name).join(', ')}`,
    );
  } finally {
    await context.close();
  }
}

try {
  await run(process.argv[2]);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
