import type { Migration } from '../migrator.js';

/**
 * The `products` table (PLAN.md, "Migration + model").
 * Written as SQL because it relies on MySQL features Sequelize's createTable
 * can't express: an explicit column collation and a CHECK constraint.
 *
 * - productToken: case-insensitive collation set explicitly, not left to the
 *   server default (D6); the UNIQUE index covers soft-deleted rows too (D7).
 * - price: DECIMAL(10,2) and CHECK (price > 0) (A1).
 * - stock: INT UNSIGNED, so the database also refuses negative stock (A2).
 * - (deletedAt, id): serves the list query and its count (E1).
 */
export const createProducts: Migration = {
  name: '2026120801-create-products',
  async up({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
      CREATE TABLE \`products\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`productToken\` VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci NOT NULL,
        \`name\` VARCHAR(255) NOT NULL,
        \`price\` DECIMAL(10,2) NOT NULL,
        \`stock\` INT UNSIGNED NOT NULL,
        \`createdAt\` DATETIME NOT NULL,
        \`updatedAt\` DATETIME NOT NULL,
        \`deletedAt\` DATETIME NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`products_product_token_unique\` (\`productToken\`),
        KEY \`products_deleted_at_id\` (\`deletedAt\`, \`id\`),
        CONSTRAINT \`products_price_positive\` CHECK (\`price\` > 0)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  },
  async down({ context: queryInterface }) {
    await queryInterface.dropTable('products');
  },
};
