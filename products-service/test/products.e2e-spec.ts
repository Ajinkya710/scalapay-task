import {
  aProduct,
  allRows,
  createTestApp,
  expectValidationError,
  findRow,
  insertProducts,
  truncateProducts,
  type ProductBody,
  type ProductJson,
  type TestApp,
} from './helpers/test-app.js';

// E-POST / E-GET / E-PATCH / E-DEL: real HTTP against `ecommerce_test`.
let t: TestApp;

beforeAll(async () => {
  t = await createTestApp();
});

afterAll(async () => {
  await t?.close();
});

beforeEach(async () => {
  await truncateProducts(t.sequelize);
});

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const PUBLIC_KEYS = [
  'createdAt',
  'id',
  'name',
  'price',
  'productToken',
  'stock',
  'updatedAt',
];
const MISSING = Symbol('missing');

const post = (body: unknown) =>
  t
    .http()
    .post('/products')
    .send(body as object);
const list = (query = '') => t.http().get(`/products${query}`);
const patch = (body: unknown) =>
  t
    .http()
    .patch('/products/stock')
    .send(body as object);
const del = (id: number | string) => t.http().delete(`/products/${id}`);

async function created(
  overrides: Partial<ProductBody> = {},
): Promise<ProductJson> {
  const res = await post(aProduct(overrides));
  expect(res.status).toBe(201);
  return res.body as ProductJson;
}

function withField(
  base: object,
  field: string,
  value: unknown,
): Record<string, unknown> {
  const body: Record<string, unknown> = { ...base };
  if (value === MISSING) delete body[field];
  else body[field] = value;
  return body;
}

function label(value: unknown): string {
  if (value === MISSING) return 'missing';
  if (typeof value === 'string' && value.length > 20)
    return `"${value[0]}" x ${value.length}`;
  return JSON.stringify(value);
}

const statuses = (responses: Array<{ status: number }>) =>
  responses.map((r) => r.status).sort((a, b) => a - b);

// ---------------------------------------------------------------------------
describe('POST /products', () => {
  it('E-POST-01 creates a product: 201, exact public shape, row stored', async () => {
    const res = await post({
      productToken: 'SKU-001',
      name: 'Mug',
      price: '12.50',
      stock: 10,
    });

    expect(res.status).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(PUBLIC_KEYS);
    expect(res.body).toMatchObject({
      id: expect.any(Number),
      productToken: 'SKU-001',
      name: 'Mug',
      price: '12.50',
      stock: 10,
    });
    expect(res.body.createdAt).toMatch(ISO);
    expect(res.body.updatedAt).toMatch(ISO);

    const rows = await allRows(t.sequelize);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: res.body.id,
      productToken: 'SKU-001',
      name: 'Mug',
      price: '12.50',
      stock: 10,
      deletedAt: null,
    });
  });

  it.each([
    ['12', '12.00'],
    ['12.5', '12.50'],
  ])('E-POST-02 price "%s" is returned as "%s"', async (sent, returned) => {
    const res = await post(aProduct({ price: sent }));
    expect(res.status).toBe(201);
    expect(res.body.price).toBe(returned);
  });

  it('E-POST-03 the POST response equals the item later returned by GET', async () => {
    const body = await created({ price: '12.5' });
    const res = await list();
    expect(res.body.data).toEqual([body]);
  });

  it('E-POST-04 trims the name', async () => {
    const body = await created({ name: '  Mug  ' });
    expect(body.name).toBe('Mug');
    expect((await findRow(t.sequelize, body.id))?.name).toBe('Mug');
  });

  it('E-POST-05 stores and returns emoji intact (utf8mb4)', async () => {
    const body = await created({ name: 'Tasse ☕ 🫖' });
    expect(body.name).toBe('Tasse ☕ 🫖');
    expect((await findRow(t.sequelize, body.id))?.name).toBe('Tasse ☕ 🫖');
  });

  it.each([
    ['token of 64 chars', { productToken: 'T'.repeat(64) }],
    ['name of 255 chars', { name: 'N'.repeat(255) }],
    ['stock 0', { stock: 0 }],
    ['stock 4294967295', { stock: 4294967295 }],
    ['price "0.01"', { price: '0.01' }],
    ['price "99999999.99"', { price: '99999999.99' }],
  ] as Array<[string, Partial<ProductBody>]>)(
    'E-POST-06 accepts boundary: %s',
    async (_case, overrides) => {
      const body = await created(overrides);
      expect(body).toMatchObject(overrides);
      expect(await findRow(t.sequelize, body.id)).toMatchObject(overrides);
    },
  );

  it('E-POST-07 allows two products with the same name', async () => {
    await created({ name: 'Mug' });
    await created({ name: 'Mug' });
    expect(await allRows(t.sequelize)).toHaveLength(2);
  });

  describe('validation: 400 naming the field, nothing stored', () => {
    const invalid: Record<keyof ProductBody, unknown[]> = {
      // E-POST-10 (owner checklist 1)
      price: [
        '12.505',
        '0',
        '0.00',
        '-1',
        '-0.01',
        '100000000.00',
        '999999999',
        '1e3',
        '+12',
        '.5',
        '12.',
        '012.5',
        ' 12.50',
        '12,50',
        '',
        12.5,
        null,
        MISSING,
      ],
      // E-POST-11 (owner checklist 2)
      stock: [1.5, -1, '5', 'abc', 4294967296, null, true, MISSING],
      // E-POST-12
      productToken: [
        '',
        'A'.repeat(65),
        ' SKU-1',
        'SKU 1',
        'SKU/1',
        'skü',
        123,
        null,
        MISSING,
      ],
      // E-POST-13
      name: [
        '',
        '   ',
        'N'.repeat(256),
        'Mug\u0000',
        'Line\nBreak',
        42,
        null,
        MISSING,
      ],
    };
    const ids: Record<keyof ProductBody, string> = {
      price: 'E-POST-10',
      stock: 'E-POST-11',
      productToken: 'E-POST-12',
      name: 'E-POST-13',
    };
    const cases = (Object.keys(invalid) as Array<keyof ProductBody>).flatMap(
      (field) =>
        invalid[field].map(
          (value) =>
            [`${ids[field]} ${field} = ${label(value)}`, field, value] as const,
        ),
    );

    it.each(cases)('%s', async (_label, field, value) => {
      const res = await post(withField(aProduct(), field, value));
      expectValidationError(res, field);
      expect(await allRows(t.sequelize)).toEqual([]);
    });
  });

  it.each([
    ['id', 99],
    ['createdAt', '2020-01-01T00:00:00.000Z'],
    ['deletedAt', '2020-01-01T00:00:00.000Z'],
    ['foo', 'bar'],
  ])('E-POST-14 rejects the extra field %s', async (field, value) => {
    const res = await post({ ...aProduct(), [field]: value });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain(`property ${field} should not exist`);
    expect(await allRows(t.sequelize)).toEqual([]);
  });

  it.each([
    ['an array', () => t.http().post('/products').send([])],
    [
      'a JSON string',
      () =>
        t
          .http()
          .post('/products')
          .set('Content-Type', 'application/json')
          .send('"text"'),
    ],
    [
      'malformed JSON',
      () =>
        t
          .http()
          .post('/products')
          .set('Content-Type', 'application/json')
          .send('{"name":'),
    ],
    ['empty', () => t.http().post('/products')],
  ])('E-POST-15 rejects a body that is %s', async (_case, send) => {
    const res = await send();
    expect(res.status).toBe(400);
    expect(await allRows(t.sequelize)).toEqual([]);
  });

  it('E-POST-16 rejects a body larger than 100 kB with 413', async () => {
    const res = await post({ ...aProduct(), name: 'x'.repeat(200_000) });
    expect(res.status).toBe(413);
    expect(await allRows(t.sequelize)).toEqual([]);
  });

  it('E-POST-17 reports every invalid field at once', async () => {
    const res = await post(aProduct({ price: '12.505', stock: -1 }));
    expectValidationError(res, 'price');
    expectValidationError(res, 'stock');
  });

  // E-POST-18 (owner's request, 2026-12-10, I9): each kind of invalid price gets
  // exactly one message, and that message says what is wrong with it.
  it.each([
    ['a JSON number', [50.5], 'price must be a string, not a number'],
    [
      'with more than 2 decimal places',
      ['12.505'],
      'price must have at most 2 decimal places',
    ],
    ['zero or negative', ['0.00', '-1.00'], 'price must be greater than 0'],
    [
      'above the maximum',
      ['100000000.00'],
      'price must be at most 99999999.99',
    ],
    [
      'not a decimal string',
      ['abc'],
      'price must be a decimal string such as "12.50"',
    ],
  ] as Array<[string, unknown[], string]>)(
    'E-POST-18 price %s: 400 with exactly one message',
    async (_category, prices, message) => {
      for (const price of prices) {
        const res = await post(withField(aProduct(), 'price', price));
        const sent = `price ${JSON.stringify(price)}`;

        expect(res.status, sent).toBe(400);
        expect(res.body, sent).toEqual({
          statusCode: 400,
          error: 'Bad Request',
          message: [message],
        });
      }
      expect(await allRows(t.sequelize)).toEqual([]);
    },
  );

  describe('conflicts', () => {
    it('E-POST-20 the same token twice: 409, one row', async () => {
      await created({ productToken: 'SKU-001' });
      const res = await post(aProduct({ productToken: 'SKU-001' }));

      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        statusCode: 409,
        message: "productToken 'SKU-001' already exists",
        error: 'Conflict',
      });
      expect(await allRows(t.sequelize)).toHaveLength(1);
    });

    it('E-POST-21 the same token in another case: 409 (D6)', async () => {
      await created({ productToken: 'SKU-001' });
      const res = await post(aProduct({ productToken: 'sku-001' }));

      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        statusCode: 409,
        message: "productToken 'sku-001' already exists",
        error: 'Conflict',
      });
      expect(await allRows(t.sequelize)).toHaveLength(1);
    });

    it("E-POST-22 a deleted product's token stays reserved, in any case (D7)", async () => {
      const first = await created({ productToken: 'SKU-001' });
      expect((await del(first.id)).status).toBe(204);

      expect((await post(aProduct({ productToken: 'SKU-001' }))).status).toBe(
        409,
      );
      expect((await post(aProduct({ productToken: 'sku-001' }))).status).toBe(
        409,
      );

      const rows = await allRows(t.sequelize);
      expect(rows).toHaveLength(1);
      expect(rows[0].deletedAt).not.toBeNull();
    });
  });

  describe('concurrency (owner checklist 3)', () => {
    it('E-POST-30 two simultaneous creates with the same token: one 201, one 409', async () => {
      const body = aProduct({ productToken: 'SKU-RACE' });
      const responses = await Promise.all([post(body), post(body)]);

      expect(statuses(responses)).toEqual([201, 409]);
      expect(await allRows(t.sequelize)).toHaveLength(1);
    });

    it('E-POST-31 ten simultaneous creates, same token in mixed case: one 201, nine 409', async () => {
      const tokens = [
        'SKU-RACE',
        'sku-race',
        'Sku-Race',
        'sKU-rACE',
        'SKU-race',
        'sku-RACE',
        'SkU-RaCe',
        'sKu-rAcE',
        'SKu-RAce',
        'skU-raCE',
      ];
      const responses = await Promise.all(
        tokens.map((productToken) => post(aProduct({ productToken }))),
      );

      expect(statuses(responses)).toEqual([201, ...Array<number>(9).fill(409)]);
      expect(await allRows(t.sequelize)).toHaveLength(1);
    });
  });
});

// ---------------------------------------------------------------------------
describe('GET /products', () => {
  it('E-GET-01 empty table', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [],
      meta: { page: 1, limit: 10, totalItems: 0, totalPages: 0 },
    });
  });

  it('E-GET-02 defaults: first 10 by ascending id', async () => {
    const ids = await insertProducts(t.sequelize, 12);
    const res = await list();

    expect(res.status).toBe(200);
    expect(res.body.data.map((p: ProductJson) => p.id)).toEqual(
      ids.slice(0, 10),
    );
    expect(res.body.meta).toEqual({
      page: 1,
      limit: 10,
      totalItems: 12,
      totalPages: 2,
    });
  });

  it('E-GET-03 page 2 holds the remainder', async () => {
    const ids = await insertProducts(t.sequelize, 12);
    const res = await list('?page=2&limit=10');

    expect(res.body.data.map((p: ProductJson) => p.id)).toEqual(ids.slice(10));
    expect(res.body.meta).toEqual({
      page: 2,
      limit: 10,
      totalItems: 12,
      totalPages: 2,
    });
  });

  it('E-GET-04 page 3 of 5', async () => {
    const ids = await insertProducts(t.sequelize, 12);
    const res = await list('?page=3&limit=5');

    expect(res.body.data.map((p: ProductJson) => p.id)).toEqual(
      ids.slice(10, 12),
    );
    expect(res.body.meta).toEqual({
      page: 3,
      limit: 5,
      totalItems: 12,
      totalPages: 3,
    });
  });

  it('E-GET-05 past the last page: 200, empty data, real totals', async () => {
    await insertProducts(t.sequelize, 12);
    const res = await list('?page=99');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [],
      meta: { page: 99, limit: 10, totalItems: 12, totalPages: 2 },
    });
  });

  it('E-GET-06 limit boundaries 1 and 100 are accepted', async () => {
    const ids = await insertProducts(t.sequelize, 101);

    const one = await list('?limit=1');
    expect(one.status).toBe(200);
    expect(one.body.data.map((p: ProductJson) => p.id)).toEqual([ids[0]]);

    const hundred = await list('?limit=100');
    expect(hundred.status).toBe(200);
    expect(hundred.body.data).toHaveLength(100);
    expect(hundred.body.meta).toEqual({
      page: 1,
      limit: 100,
      totalItems: 101,
      totalPages: 2,
    });
  });

  it('E-GET-07 deleted products are excluded from data and totals', async () => {
    const a = await created();
    const b = await created();
    const c = await created();
    expect((await del(b.id)).status).toBe(204);

    const res = await list();
    expect(res.body.data.map((p: ProductJson) => p.id)).toEqual([a.id, c.id]);
    expect(res.body.meta.totalItems).toBe(2);
  });

  it('E-GET-08 items have the public shape', async () => {
    await created({ price: '7' });
    const [item] = (await list()).body.data as ProductJson[];

    expect(Object.keys(item).sort()).toEqual(PUBLIC_KEYS);
    expect(item.price).toBe('7.00');
    expect(item.createdAt).toMatch(ISO);
  });

  // E-GET-10 / E-GET-11 (owner checklist 5)
  it.each(['0', '1000', '101', '-1', '1.5', 'abc', ''])(
    'E-GET-10 rejects limit=%s',
    async (value) => {
      expectValidationError(await list(`?limit=${value}`), 'limit');
    },
  );

  it.each(['-1', '0', '1.5', 'abc', ''])(
    'E-GET-11 rejects page=%s',
    async (value) => {
      expectValidationError(await list(`?page=${value}`), 'page');
    },
  );

  it('E-GET-12 rejects a repeated page parameter', async () => {
    expectValidationError(await list('?page=1&page=2'), 'page');
  });

  it('E-GET-13 rejects an unknown parameter', async () => {
    const res = await list('?sort=name');
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('property sort should not exist');
  });

  // E-GET-14 / E-GET-15 (I3, approved by the owner on 2026-12-09): page is capped at
  // Number.MAX_SAFE_INTEGER. Above it, the offset (page - 1) * limit is no longer an
  // exact integer and soon prints as a float (1e+21), which MySQL rejects: the client
  // would get a 500 for what is a bad request.
  it('E-GET-14 accepts the largest page, 9007199254740991: 200, empty data, real totals', async () => {
    await insertProducts(t.sequelize, 1);
    const res = await list('?page=9007199254740991');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [],
      meta: {
        page: Number.MAX_SAFE_INTEGER,
        limit: 10,
        totalItems: 1,
        totalPages: 1,
      },
    });
  });

  it.each(['9007199254740992', '99999999999999999999'])(
    'E-GET-15 rejects page=%s with a 400 that names the maximum (not a 500)',
    async (value) => {
      const res = await list(`?page=${value}`);

      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: ['page must not be greater than 9007199254740991'],
      });
    },
  );
});

// ---------------------------------------------------------------------------
describe('PATCH /products/stock', () => {
  it('E-PATCH-01 sets the stock; only stock and updatedAt change', async () => {
    const product = await created({ stock: 10 });
    const res = await patch({ id: product.id, stock: 25 });

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(PUBLIC_KEYS);
    expect(res.body).toMatchObject({
      id: product.id,
      productToken: product.productToken,
      name: product.name,
      price: product.price,
      stock: 25,
      createdAt: product.createdAt,
    });
    expect(Date.parse(res.body.updatedAt)).toBeGreaterThanOrEqual(
      Date.parse(product.updatedAt),
    );

    expect(await findRow(t.sequelize, product.id)).toMatchObject({
      productToken: product.productToken,
      name: product.name,
      price: product.price,
      stock: 25,
      deletedAt: null,
    });
  });

  it('E-PATCH-02 setting the current value again is a 200, not a 404', async () => {
    const product = await created({ stock: 10 });
    const res = await patch({ id: product.id, stock: 10 });
    expect(res.status).toBe(200);
    expect(res.body.stock).toBe(10);
  });

  it.each([0, 4294967295])(
    'E-PATCH-03 accepts boundary stock %i',
    async (stock) => {
      const product = await created();
      const res = await patch({ id: product.id, stock });
      expect(res.status).toBe(200);
      expect((await findRow(t.sequelize, product.id))?.stock).toBe(stock);
    },
  );

  it('E-PATCH-04 updates when expectedStock matches (D13)', async () => {
    const product = await created({ stock: 10 });
    const res = await patch({ id: product.id, stock: 25, expectedStock: 10 });
    expect(res.status).toBe(200);
    expect(res.body.stock).toBe(25);
  });

  it('E-PATCH-05 refuses with 409 when expectedStock differs, stock unchanged (D13)', async () => {
    const product = await created({ stock: 5 });
    const res = await patch({ id: product.id, stock: 7, expectedStock: 10 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      statusCode: 409,
      message: 'Stock changed: expected 10, found 5',
      error: 'Conflict',
    });
    expect((await findRow(t.sequelize, product.id))?.stock).toBe(5);
  });

  it('E-PATCH-06 unknown id: 404', async () => {
    const res = await patch({ id: 999, stock: 1 });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      statusCode: 404,
      message: 'Product 999 not found',
      error: 'Not Found',
    });
  });

  it('E-PATCH-07 soft-deleted product: 404, row untouched', async () => {
    const product = await created({ stock: 10 });
    expect((await del(product.id)).status).toBe(204);
    const before = await findRow(t.sequelize, product.id);

    const res = await patch({ id: product.id, stock: 99 });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      statusCode: 404,
      message: `Product ${product.id} not found`,
      error: 'Not Found',
    });
    expect(await findRow(t.sequelize, product.id)).toEqual(before);
  });

  describe('validation: 400 naming the field, nothing changed', () => {
    const invalid: Record<'stock' | 'id' | 'expectedStock', unknown[]> = {
      // E-PATCH-10 (owner checklist 2)
      stock: [1.5, -1, '5', 'abc', 4294967296, null, MISSING],
      // E-PATCH-11
      id: ['42', 0, -1, 1.5, 4294967296, null, MISSING],
      // E-PATCH-12
      expectedStock: [null, -1, 1.5, '10'],
    };
    const ids = {
      stock: 'E-PATCH-10',
      id: 'E-PATCH-11',
      expectedStock: 'E-PATCH-12',
    };
    const cases = (Object.keys(invalid) as Array<keyof typeof invalid>).flatMap(
      (field) =>
        invalid[field].map(
          (value) =>
            [`${ids[field]} ${field} = ${label(value)}`, field, value] as const,
        ),
    );

    it.each(cases)('%s', async (_label, field, value) => {
      const product = await created({ stock: 10 });
      const before = await findRow(t.sequelize, product.id);

      const res = await patch(
        withField({ id: product.id, stock: 20 }, field, value),
      );

      expectValidationError(res, field);
      expect(await findRow(t.sequelize, product.id)).toEqual(before);
    });
  });

  it.each([
    ['price', '1.00'],
    ['name', 'Renamed'],
    ['productToken', 'SKU-NEW'],
  ])('E-PATCH-13 rejects the extra field %s', async (field, value) => {
    const product = await created({ stock: 10 });
    const before = await findRow(t.sequelize, product.id);

    const res = await patch({ id: product.id, stock: 20, [field]: value });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain(`property ${field} should not exist`);
    expect(await findRow(t.sequelize, product.id)).toEqual(before);
  });

  it('E-PATCH-14 empty body: 400 naming id and stock', async () => {
    const res = await patch({});
    expectValidationError(res, 'id');
    expectValidationError(res, 'stock');
  });

  describe('concurrency', () => {
    it('E-PATCH-20 two simultaneous PATCHes with the same expectedStock: one 200, one 409', async () => {
      const product = await created({ stock: 10 });
      const responses = await Promise.all([
        patch({ id: product.id, stock: 5, expectedStock: 10 }),
        patch({ id: product.id, stock: 7, expectedStock: 10 }),
      ]);

      expect(statuses(responses)).toEqual([200, 409]);
      const winner = responses.find((r) => r.status === 200);
      expect((await findRow(t.sequelize, product.id))?.stock).toBe(
        winner?.body.stock,
      );
    });

    it('E-PATCH-21 two simultaneous PATCHes without expectedStock: both 200, last write wins', async () => {
      const product = await created({ stock: 10 });
      const responses = await Promise.all([
        patch({ id: product.id, stock: 5 }),
        patch({ id: product.id, stock: 7 }),
      ]);

      expect(statuses(responses)).toEqual([200, 200]);
      expect([5, 7]).toContain((await findRow(t.sequelize, product.id))?.stock);
    });

    it('E-PATCH-22 PATCH racing DELETE never edits or describes a deleted product (20 rounds)', async () => {
      for (let round = 0; round < 20; round += 1) {
        const product = await created({ stock: 10 });
        const [patched, deleted] = await Promise.all([
          patch({ id: product.id, stock: 99 }),
          del(product.id),
        ]);

        expect(deleted.status).toBe(204);
        expect([200, 404]).toContain(patched.status);
        const row = await findRow(t.sequelize, product.id);
        expect(row?.deletedAt).not.toBeNull();
        if (patched.status === 200) {
          expect(patched.body.stock).toBe(99);
          expect(row?.stock).toBe(99);
        } else {
          expect(row?.stock).toBe(10);
        }
      }
    });
  });
});

// ---------------------------------------------------------------------------
describe('DELETE /products/:id', () => {
  it('E-DEL-01 soft delete: 204, empty body, row kept with deletedAt (D3)', async () => {
    const product = await created();
    const res = await del(product.id);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    const row = await findRow(t.sequelize, product.id);
    expect(row?.deletedAt).not.toBeNull();
    expect(row).toMatchObject({
      productToken: product.productToken,
      name: product.name,
      price: product.price,
      stock: product.stock,
    });
  });

  it('E-DEL-02 the deleted product disappears from the list', async () => {
    const product = await created();
    await del(product.id);

    const res = await list();
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.totalItems).toBe(0);
  });

  it('E-DEL-03 deleting the same product twice: 204, then 404 (owner checklist 4, D15)', async () => {
    const product = await created();

    expect((await del(product.id)).status).toBe(204);
    const second = await del(product.id);
    expect(second.status).toBe(404);
    expect(second.body).toEqual({
      statusCode: 404,
      message: `Product ${product.id} not found`,
      error: 'Not Found',
    });
  });

  it('E-DEL-04 unknown id: 404', async () => {
    const res = await del(999);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      statusCode: 404,
      message: 'Product 999 not found',
      error: 'Not Found',
    });
  });

  it.each(['abc', '1.5', '0', '-1', '4294967296'])(
    'E-DEL-05 rejects id %s with 400',
    async (id) => {
      const res = await del(id);
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    },
  );

  it('E-DEL-06 two simultaneous deletes: one 204, one 404 (owner checklist 4)', async () => {
    const product = await created();
    const responses = await Promise.all([del(product.id), del(product.id)]);

    expect(statuses(responses)).toEqual([204, 404]);
    expect((await findRow(t.sequelize, product.id))?.deletedAt).not.toBeNull();
  });
});
