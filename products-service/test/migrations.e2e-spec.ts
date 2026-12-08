import type { TestingModule } from '@nestjs/testing';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { createMigrator } from '../src/database/migrator.js';
import { compileAppModule, truncateProducts } from './helpers/test-app.js';

// I-MIG: the real migrations against `ecommerce_test` (D10, D14, A1, D6, D7).
let moduleRef: TestingModule;
let sequelize: Sequelize;
let migrator: ReturnType<typeof createMigrator>;

beforeAll(async () => {
  moduleRef = await compileAppModule();
  sequelize = moduleRef.get(Sequelize);
  migrator = createMigrator(sequelize);
  await migrator.up();
});

afterAll(async () => {
  // Leave the database migrated for the other e2e files, even if a test failed.
  await migrator?.up();
  await moduleRef?.close();
});

const select = <T extends object>(sql: string) =>
  sequelize.query<T>(sql, { type: QueryTypes.SELECT });

async function tableExists(): Promise<boolean> {
  const rows = await select<{ n: number }>(
    "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products'",
  );
  return Number(rows[0].n) === 1;
}

async function showCreateTable(): Promise<string> {
  const rows = await select<{ 'Create Table': string }>(
    'SHOW CREATE TABLE `products`',
  );
  return rows[0]['Create Table'];
}

describe('I-MIG-01 products table after migrating up', () => {
  it('has the planned columns, types, nullability and collation', async () => {
    const columns = await select<{
      COLUMN_NAME: string;
      COLUMN_TYPE: string;
      IS_NULLABLE: string;
      EXTRA: string;
      COLLATION_NAME: string | null;
    }>(
      "SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, EXTRA, COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products'",
    );
    const byName = Object.fromEntries(columns.map((c) => [c.COLUMN_NAME, c]));

    expect(Object.keys(byName).sort()).toEqual([
      'createdAt',
      'deletedAt',
      'id',
      'name',
      'price',
      'productToken',
      'stock',
      'updatedAt',
    ]);
    expect(byName.id).toMatchObject({
      COLUMN_TYPE: 'int unsigned',
      IS_NULLABLE: 'NO',
      EXTRA: 'auto_increment',
    });
    expect(byName.productToken).toMatchObject({
      COLUMN_TYPE: 'varchar(64)',
      IS_NULLABLE: 'NO',
      COLLATION_NAME: 'utf8mb4_0900_ai_ci',
    });
    expect(byName.name).toMatchObject({
      COLUMN_TYPE: 'varchar(255)',
      IS_NULLABLE: 'NO',
    });
    expect(byName.price).toMatchObject({
      COLUMN_TYPE: 'decimal(10,2)',
      IS_NULLABLE: 'NO',
    });
    expect(byName.stock).toMatchObject({
      COLUMN_TYPE: 'int unsigned',
      IS_NULLABLE: 'NO',
    });
    expect(byName.createdAt).toMatchObject({
      COLUMN_TYPE: 'datetime',
      IS_NULLABLE: 'NO',
    });
    expect(byName.updatedAt).toMatchObject({
      COLUMN_TYPE: 'datetime',
      IS_NULLABLE: 'NO',
    });
    expect(byName.deletedAt).toMatchObject({
      COLUMN_TYPE: 'datetime',
      IS_NULLABLE: 'YES',
    });
  });

  it('has the primary key, the unique token index and the (deletedAt, id) index', async () => {
    const indexes = await select<{
      INDEX_NAME: string;
      NON_UNIQUE: number;
      cols: string;
    }>(
      "SELECT INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' GROUP BY INDEX_NAME, NON_UNIQUE",
    );
    const normalized = indexes.map((i) => ({
      name: i.INDEX_NAME,
      unique: Number(i.NON_UNIQUE) === 0,
      cols: i.cols,
    }));

    expect(normalized).toContainEqual({
      name: 'PRIMARY',
      unique: true,
      cols: 'id',
    });
    expect(normalized).toContainEqual(
      expect.objectContaining({ unique: true, cols: 'productToken' }),
    );
    expect(normalized).toContainEqual(
      expect.objectContaining({ cols: 'deletedAt,id' }),
    );
  });

  it('has the CHECK (price > 0) constraint', async () => {
    const checks = await select<{ CHECK_CLAUSE: string }>(
      "SELECT cc.CHECK_CLAUSE FROM information_schema.TABLE_CONSTRAINTS tc JOIN information_schema.CHECK_CONSTRAINTS cc ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME WHERE tc.TABLE_SCHEMA = DATABASE() AND tc.TABLE_NAME = 'products' AND tc.CONSTRAINT_TYPE = 'CHECK'",
    );
    expect(checks.map((c) => c.CHECK_CLAUSE)).toContainEqual(
      expect.stringMatching(/`price`\s*>\s*0/),
    );
  });
});

describe('I-MIG-02 MySQL guards (raw SQL, bypassing the API)', () => {
  const insert = (values: string) =>
    sequelize.query(
      `INSERT INTO products (productToken, name, price, stock, createdAt, updatedAt) VALUES ${values}`,
    );

  beforeEach(async () => {
    await truncateProducts(sequelize);
  });

  it.each([
    ['NULL name', "('G1', NULL, '1.00', 1, NOW(), NOW())", 1048],
    ['price 0', "('G2', 'x', '0', 1, NOW(), NOW())", 3819],
    ['price -1', "('G3', 'x', '-1', 1, NOW(), NOW())", 3819],
    [
      'price 100000000.00',
      "('G4', 'x', '100000000.00', 1, NOW(), NOW())",
      1264,
    ],
    ['stock -1', "('G5', 'x', '1.00', -1, NOW(), NOW())", 1264],
  ])('rejects %s (MySQL error %i)', async (_case, values, errno) => {
    await expect(insert(values)).rejects.toMatchObject({ parent: { errno } });
  });

  it('rejects the same token in another case (MySQL error 1062, D6)', async () => {
    await insert("('SKU-001', 'x', '1.00', 1, NOW(), NOW())");
    await expect(
      insert("('sku-001', 'x', '1.00', 1, NOW(), NOW())"),
    ).rejects.toMatchObject({ parent: { errno: 1062 } });
  });

  it('documents: MySQL silently rounds price 12.345 to 12.35 and stock 1.5 to 2 (only the API rejects them)', async () => {
    await insert("('R1', 'x', '12.345', 1.5, NOW(), NOW())");
    const rows = await select<{ price: string; stock: number }>(
      "SELECT price, stock FROM products WHERE productToken = 'R1'",
    );
    expect(rows[0]).toEqual({ price: '12.35', stock: 2 });
  });
});

describe('I-MIG-03 / I-MIG-04 migrating down and up', () => {
  it('I-MIG-03 is reversible: down drops the table, up recreates it identically', async () => {
    await truncateProducts(sequelize);
    const before = await showCreateTable();

    await migrator.down({ to: 0 });
    expect(await tableExists()).toBe(false);

    await migrator.up();
    expect(await showCreateTable()).toBe(before);
  });

  it('I-MIG-04 the app refuses to start with a pending migration, and starts once migrated (D14)', async () => {
    await migrator.down({ to: 0 });

    const pendingRef = await compileAppModule();
    const pendingApp = pendingRef.createNestApplication({ logger: false });
    await expect(pendingApp.init()).rejects.toThrow(
      '2026120801-create-products',
    );
    await pendingApp.close().catch(() => undefined);

    await migrator.up();

    const readyRef = await compileAppModule();
    const readyApp = readyRef.createNestApplication({ logger: false });
    await expect(readyApp.init()).resolves.toBe(readyApp);
    await readyApp.close();
  });
});
