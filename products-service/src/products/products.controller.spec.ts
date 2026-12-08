import 'reflect-metadata';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants.js';
import { Test } from '@nestjs/testing';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

// U-CTL: the controller only delegates; status codes come from metadata.
async function setup() {
  const service = {
    create: vi.fn(),
    findAll: vi.fn(),
    updateStock: vi.fn(),
    remove: vi.fn(),
  };
  const moduleRef = await Test.createTestingModule({
    controllers: [ProductsController],
    providers: [{ provide: ProductsService, useValue: service }],
  }).compile();
  return { controller: moduleRef.get(ProductsController), service };
}

describe('ProductsController (U-CTL)', () => {
  it('U-CTL-01 create delegates the DTO and returns the result', async () => {
    const { controller, service } = await setup();
    const dto = {
      productToken: 'SKU-001',
      name: 'Mug',
      price: '12.50',
      stock: 10,
    };
    const result = { id: 1 };
    service.create.mockResolvedValue(result);

    await expect(controller.create(dto)).resolves.toBe(result);
    expect(service.create).toHaveBeenCalledWith(dto);
  });

  it('U-CTL-01 findAll delegates the query and returns the result', async () => {
    const { controller, service } = await setup();
    const query = { page: 2, limit: 5 };
    const result = { data: [], meta: {} };
    service.findAll.mockResolvedValue(result);

    await expect(controller.findAll(query)).resolves.toBe(result);
    expect(service.findAll).toHaveBeenCalledWith(query);
  });

  it('U-CTL-01 updateStock delegates the DTO and returns the result', async () => {
    const { controller, service } = await setup();
    const dto = { id: 42, stock: 25, expectedStock: 10 };
    const result = { id: 42, stock: 25 };
    service.updateStock.mockResolvedValue(result);

    await expect(controller.updateStock(dto)).resolves.toBe(result);
    expect(service.updateStock).toHaveBeenCalledWith(dto);
  });

  it('U-CTL-01 remove delegates the id and returns nothing', async () => {
    const { controller, service } = await setup();
    service.remove.mockResolvedValue(undefined);

    await expect(controller.remove(42)).resolves.toBeUndefined();
    expect(service.remove).toHaveBeenCalledWith(42);
  });

  it('U-CTL-02 status codes: remove 204, updateStock 200, create 201', () => {
    const codeOf = (handler: unknown, fallback: number) =>
      (Reflect.getMetadata(HTTP_CODE_METADATA, handler as object) as
        number | undefined) ?? fallback;
    const proto = ProductsController.prototype;

    expect(codeOf(proto.remove, 200)).toBe(204);
    expect(codeOf(proto.updateStock, 200)).toBe(200); // PATCH default
    expect(codeOf(proto.create, 201)).toBe(201); // POST default
  });
});
