import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { createMigrator } from '../../src/database/migrator.js';

/**
 * Shared e2e setup (TEST-PLAN.md, "e2e setup"): the real AppModule against the
 * `ecommerce_test` database (NODE_ENV=test → DB_TEST_*), schema from the real
 * migrations (D10), the same pipes and Swagger as main.ts via configureApp().
 */
export interface TestApp {
  app: INestApplication;
  sequelize: Sequelize;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

/** Compiles AppModule (opens the DB connection) without running lifecycle hooks. */
export function compileAppModule(): Promise<TestingModule> {
  return Test.createTestingModule({ imports: [AppModule] }).compile();
}

export async function createTestApp(): Promise<TestApp> {
  const moduleRef = await compileAppModule();
  const sequelize = moduleRef.get(Sequelize);
  await createMigrator(sequelize).up();

  const app = moduleRef.createNestApplication({ logger: ['error', 'warn'] });
  configureApp(app);
  // Listening up front lets supertest send concurrent requests to one server.
  await app.listen(0, '127.0.0.1');

  return {
    app,
    sequelize,
    http: () => request(app.getHttpServer()),
    close: () => app.close(),
  };
}

export async function truncateProducts(sequelize: Sequelize): Promise<void> {
  await sequelize.query('TRUNCATE TABLE `products`');
}

export interface ProductBody {
  productToken: string;
  name: string;
  price: string;
  stock: number;
}

/** The API's product representation. */
export interface ProductJson extends ProductBody {
  id: number;
  createdAt: string;
  updatedAt: string;
}

/** A row as stored, read directly from MySQL (soft-deleted rows included). */
export interface ProductRow extends ProductBody {
  id: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

let sequence = 0;

/** A valid create body with a token unique within this test run. */
export function aProduct(overrides: Partial<ProductBody> = {}): ProductBody {
  sequence += 1;
  return {
    productToken: `SKU-${String(sequence).padStart(5, '0')}`,
    name: 'Mug',
    price: '12.50',
    stock: 10,
    ...overrides,
  };
}

/**
 * Inserts `count` rows directly (bypassing the API) and returns all ids in
 * ascending order. Names run in reverse so ordering by name would differ from id.
 */
export async function insertProducts(
  sequelize: Sequelize,
  count: number,
): Promise<number[]> {
  const now = new Date();
  await sequelize.getQueryInterface().bulkInsert(
    'products',
    Array.from({ length: count }, (_, index) => ({
      productToken: `BULK-${index + 1}`,
      name: `Product ${String(count - index).padStart(4, '0')}`,
      price: '1.00',
      stock: index,
      createdAt: now,
      updatedAt: now,
    })),
  );
  const rows = await allRows(sequelize);
  return rows.map((row) => row.id);
}

export async function findRow(
  sequelize: Sequelize,
  id: number,
): Promise<ProductRow | undefined> {
  const rows = await sequelize.query<ProductRow>(
    'SELECT * FROM `products` WHERE `id` = ?',
    { replacements: [id], type: QueryTypes.SELECT },
  );
  return rows[0];
}

export function allRows(sequelize: Sequelize): Promise<ProductRow[]> {
  return sequelize.query<ProductRow>('SELECT * FROM `products` ORDER BY `id`', {
    type: QueryTypes.SELECT,
  });
}

/** A 400 from validation whose message list includes one about `field`. */
export function expectValidationError(
  response: { status: number; body: { message?: unknown } },
  field: string,
): void {
  expect(response.status).toBe(400);
  expect(response.body).toMatchObject({
    statusCode: 400,
    error: 'Bad Request',
  });
  expect(response.body.message).toEqual(
    expect.arrayContaining([expect.stringMatching(new RegExp(`^${field}\\b`))]),
  );
}
