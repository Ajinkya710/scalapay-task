import { Sequelize } from 'sequelize-typescript';
import { Product } from '../models/product.model.js';
import { ProductResponseDto } from './product-response.dto.js';

// U-RESP: mapping a real (unsaved) Product instance to the API shape (D5, D8).
// Building a real instance also checks the model's attributes are readable
// (class fields instead of `declare` would shadow Sequelize's getters).
const createdAt = new Date('2026-12-08T10:00:00.000Z');
const updatedAt = new Date('2026-12-08T10:05:00.000Z');
const deletedAt = new Date('2026-12-08T11:00:00.000Z');

let sequelize: Sequelize;

beforeAll(() => {
  // No connection is opened: models are only registered.
  sequelize = new Sequelize({
    dialect: 'mysql',
    models: [Product],
    logging: false,
  });
});

afterAll(async () => {
  await sequelize.close();
});

const product = () =>
  Product.build({
    id: 42,
    productToken: 'SKU-001',
    name: 'Mug',
    price: '12.50',
    stock: 10,
    createdAt,
    updatedAt,
    deletedAt,
  });

describe('ProductResponseDto.fromModel (U-RESP)', () => {
  it('U-RESP-01 returns exactly the public fields, never deletedAt', () => {
    const dto = ProductResponseDto.fromModel(product());
    expect(Object.keys(dto).sort()).toEqual([
      'createdAt',
      'id',
      'name',
      'price',
      'productToken',
      'stock',
      'updatedAt',
    ]);
    expect(dto).toEqual({
      id: 42,
      productToken: 'SKU-001',
      name: 'Mug',
      price: '12.50',
      stock: 10,
      createdAt: '2026-12-08T10:00:00.000Z',
      updatedAt: '2026-12-08T10:05:00.000Z',
    });
  });

  it('U-RESP-02 keeps price as the exact string from MySQL', () => {
    const { price } = ProductResponseDto.fromModel(product());
    expect(typeof price).toBe('string');
    expect(price).toBe('12.50');
  });

  it('U-RESP-03 returns dates as ISO 8601 strings', () => {
    const dto = ProductResponseDto.fromModel(product());
    expect(dto.createdAt).toBe(createdAt.toISOString());
    expect(dto.updatedAt).toBe(updatedAt.toISOString());
  });
});
