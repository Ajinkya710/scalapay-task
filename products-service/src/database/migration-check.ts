import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Sequelize } from 'sequelize-typescript';
import { createMigrator } from './migrator.js';

/**
 * Rejects when any migration has not been applied (D14). The migrator's own
 * failure (e.g. the database is unreachable) propagates unchanged.
 */
export async function assertNoPendingMigrations(migrator: {
  pending(): Promise<Array<{ name: string }>>;
}): Promise<void> {
  const pending = await migrator.pending();
  if (pending.length > 0) {
    const names = pending.map((migration) => migration.name).join(', ');
    throw new Error(
      `Pending database migrations: ${names}. Run "npm run db:migrate" first.`,
    );
  }
}

/** Stops the app at startup while migrations are pending (fail fast, D14). */
@Injectable()
export class PendingMigrationsCheck implements OnApplicationBootstrap {
  constructor(private readonly sequelize: Sequelize) {}

  onApplicationBootstrap(): Promise<void> {
    return assertNoPendingMigrations(createMigrator(this.sequelize));
  }
}
