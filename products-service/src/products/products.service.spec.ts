import { ConflictException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import {
  ConnectionRefusedError,
  Transaction,
  UniqueConstraintError,
} from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Product } from './models/product.model.js';
import { ProductsService } from './products.service.js';

// U-SVC: service logic with the Product model and Sequelize mocked.
const createdAt = new Date('2026-12-08T10:00:00.000Z');
const updatedAt = new Date('2026-12-08T10:05:00.000Z');
const reloadedAt = new Date('2026-12-08T10:10:00.000Z');

const storedRow = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  productToken: 'SKU-001',
  name: 'Mug',
  price: '12.50',
  stock: 10,
  createdAt,
  updatedAt,
  deletedAt: null,
  ...overrides,
});

const iso = (row: ReturnType<typeof storedRow>) => ({
  id: row.id,
  productToken: row.productToken,
  name: row.name,
  price: row.price,
  stock: row.stock,
  createdAt: (row.createdAt as Date).toISOString(),
  updatedAt: (row.updatedAt as Date).toISOString(),
});

/** A loaded instance whose update()/reload() behave like Sequelize's. */
function loadedInstance(stock: number) {
  const instance = {
    ...storedRow({ id: 42, stock }),
    // Same parameters as Sequelize's update(values, options) / reload(options),
    // so tests can check which transaction each call used.
    update: vi.fn((values: { stock: number }, _options?: object) => {
      Object.assign(instance, values);
      return Promise.resolve(instance);
    }),
    reload: vi.fn((_options?: object) => {
      instance.updatedAt = reloadedAt;
      return Promise.resolve(instance);
    }),
  };
  return instance;
}

async function setup() {
  const transaction = { id: 'tx-1', LOCK: Transaction.LOCK };
  const productModel = {
    create: vi.fn(),
    findByPk: vi.fn(),
    findAndCountAll: vi.fn(),
    update: vi.fn(),
    destroy: vi.fn(),
  };
  // Supports both sequelize.transaction(callback) and (options, callback).
  const sequelize = {
    transaction: vi.fn((first: unknown, second?: unknown) => {
      const callback = (typeof first === 'function' ? first : second) as (
        t: unknown,
      ) => unknown;
      return Promise.resolve(callback(transaction));
    }),
  };
  const moduleRef = await Test.createTestingModule({
    providers: [
      ProductsService,
      { provide: getModelToken(Product), useValue: productModel },
      { provide: Sequelize, useValue: sequelize },
    ],
  }).compile();
  return {
    service: moduleRef.get(ProductsService),
    productModel,
    sequelize,
    transaction,
  };
}

const dto = { productToken: 'SKU-001', name: 'Mug', price: '12.5', stock: 10 };

describe('ProductsService (U-SVC)', () => {
  describe('create', () => {
    it('U-SVC-01 inserts the 4 fields, then returns the row as re-read by id', async () => {
      const { service, productModel } = await setup();
      productModel.create.mockResolvedValue({ id: 7 });
      productModel.findByPk.mockResolvedValue(storedRow());

      const result = await service.create(dto);

      expect(productModel.create).toHaveBeenCalledTimes(1);
      expect(productModel.create.mock.calls[0][0]).toEqual(dto);
      expect(productModel.findByPk.mock.calls[0][0]).toBe(7);
      // "12.50" (stored) rather than "12.5" (sent) proves the re-read.
      expect(result).toEqual(iso(storedRow()));
    });

    it('U-SVC-02 maps a unique violation to 409 naming the token', async () => {
      const { service, productModel } = await setup();
      productModel.create.mockRejectedValue(
        new UniqueConstraintError({ fields: { productToken: 'SKU-001' } }),
      );

      const attempt = service.create(dto);
      await expect(attempt).rejects.toBeInstanceOf(ConflictException);
      await expect(attempt).rejects.toThrow(
        "productToken 'SKU-001' already exists",
      );
      expect(productModel.findByPk).not.toHaveBeenCalled();
    });

    it('U-SVC-03 rethrows other errors unchanged', async () => {
      const { service, productModel } = await setup();
      const failure = new ConnectionRefusedError(new Error('ECONNREFUSED'));
      productModel.create.mockRejectedValue(failure);

      await expect(service.create(dto)).rejects.toBe(failure);
    });
  });

  describe('findAll', () => {
    it('U-SVC-04 pages by offset, ordered by id', async () => {
      const { service, productModel } = await setup();
      const rows = [storedRow({ id: 11 }), storedRow({ id: 12 })];
      productModel.findAndCountAll.mockResolvedValue({ rows, count: 12 });

      const result = await service.findAll({ page: 3, limit: 5 });

      expect(productModel.findAndCountAll).toHaveBeenCalledWith(
        expect.objectContaining({
          limit: 5,
          offset: 10,
          order: [['id', 'ASC']],
        }),
      );
      expect(result).toEqual({
        data: rows.map(iso),
        meta: { page: 3, limit: 5, totalItems: 12, totalPages: 3 },
      });
    });

    it.each([
      [12, 10, 2],
      [10, 10, 1],
      [0, 10, 0],
    ])(
      'U-SVC-05 %i items with limit %i gives %i pages',
      async (count, limit, totalPages) => {
        const { service, productModel } = await setup();
        productModel.findAndCountAll.mockResolvedValue({ rows: [], count });

        const result = await service.findAll({ page: 1, limit });

        expect(result.meta).toEqual({
          page: 1,
          limit,
          totalItems: count,
          totalPages,
        });
      },
    );

    it('U-SVC-06 reads count and rows in one REPEATABLE READ transaction (D16)', async () => {
      const { service, productModel, sequelize, transaction } = await setup();
      productModel.findAndCountAll.mockResolvedValue({ rows: [], count: 0 });

      await service.findAll({ page: 1, limit: 10 });

      expect(sequelize.transaction).toHaveBeenCalledTimes(1);
      expect(sequelize.transaction.mock.calls[0][0]).toMatchObject({
        isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ,
      });
      expect(productModel.findAndCountAll).toHaveBeenCalledWith(
        expect.objectContaining({ transaction }),
      );
    });
  });

  describe('updateStock', () => {
    it('U-SVC-07 throws 404 when no active product has the id', async () => {
      const { service, productModel } = await setup();
      productModel.findByPk.mockResolvedValue(null);

      const attempt = service.updateStock({ id: 42, stock: 5 });
      await expect(attempt).rejects.toBeInstanceOf(NotFoundException);
      await expect(attempt).rejects.toThrow('Product 42 not found');
      expect(productModel.update).not.toHaveBeenCalled();
    });

    it('U-SVC-08 throws 409 when expectedStock differs, without updating (D13)', async () => {
      const { service, productModel } = await setup();
      const instance = loadedInstance(5);
      productModel.findByPk.mockResolvedValue(instance);

      const attempt = service.updateStock({
        id: 42,
        stock: 7,
        expectedStock: 10,
      });
      await expect(attempt).rejects.toBeInstanceOf(ConflictException);
      await expect(attempt).rejects.toThrow(
        'Stock changed: expected 10, found 5',
      );
      expect(instance.update).not.toHaveBeenCalled();
      expect(productModel.update).not.toHaveBeenCalled();
    });

    it.each([
      ['matches', 10],
      ['is absent', undefined],
    ])(
      'U-SVC-09 updates and returns the re-read row when expectedStock %s',
      async (_case, expectedStock) => {
        const { service, productModel } = await setup();
        const instance = loadedInstance(10);
        productModel.findByPk.mockResolvedValue(instance);

        const result = await service.updateStock({
          id: 42,
          stock: 25,
          ...(expectedStock === undefined ? {} : { expectedStock }),
        });

        expect(instance.update).toHaveBeenCalledTimes(1);
        expect(instance.update.mock.calls[0][0]).toEqual({ stock: 25 });
        expect(instance.reload).toHaveBeenCalledTimes(1);
        expect(result).toMatchObject({
          id: 42,
          stock: 25,
          updatedAt: reloadedAt.toISOString(),
        });
      },
    );

    it('U-SVC-10 locks the row FOR UPDATE and does everything in that transaction (D13)', async () => {
      const { service, productModel, sequelize, transaction } = await setup();
      const instance = loadedInstance(10);
      productModel.findByPk.mockResolvedValue(instance);

      await service.updateStock({ id: 42, stock: 25 });

      expect(sequelize.transaction).toHaveBeenCalledTimes(1);
      const [id, options] = productModel.findByPk.mock.calls[0];
      expect(id).toBe(42);
      expect(options).toMatchObject({ transaction });
      expect([true, Transaction.LOCK.UPDATE]).toContain(options.lock);
      expect(instance.update.mock.calls[0][1]).toMatchObject({ transaction });
      expect(instance.reload.mock.calls[0][0]).toMatchObject({ transaction });
    });
  });

  describe('remove', () => {
    it('U-SVC-11 throws 404 when nothing was deleted', async () => {
      const { service, productModel } = await setup();
      productModel.destroy.mockResolvedValue(0);

      const attempt = service.remove(42);
      await expect(attempt).rejects.toBeInstanceOf(NotFoundException);
      await expect(attempt).rejects.toThrow('Product 42 not found');
      expect(productModel.destroy).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 42 } }),
      );
    });

    it('U-SVC-12 resolves with nothing when one product was deleted', async () => {
      const { service, productModel } = await setup();
      productModel.destroy.mockResolvedValue(1);

      await expect(service.remove(42)).resolves.toBeUndefined();
    });
  });
});
