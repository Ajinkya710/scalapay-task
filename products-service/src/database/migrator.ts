import type { QueryInterface, Sequelize } from 'sequelize';
import { SequelizeStorage, Umzug, type RunnableMigration } from 'umzug';
import { migrations } from './migrations/index.js';

/** A migration receives Sequelize's QueryInterface as its context. */
export type Migration = RunnableMigration<QueryInterface>;

/**
 * The project's migrator (D10): runs `migrations/index.ts` in order and records
 * the applied ones in the `SequelizeMeta` table. Used by the `db:migrate`
 * scripts, the startup check (D14) and the e2e setup.
 */
export function createMigrator(sequelize: Sequelize) {
  return new Umzug<QueryInterface>({
    migrations: [...migrations],
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    // Silent: callers report what was applied (see migrate.ts).
    logger: undefined,
  });
}
