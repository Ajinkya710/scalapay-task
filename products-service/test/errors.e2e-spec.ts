import { ConnectionRefusedError, DatabaseError, TimeoutError } from 'sequelize';
import {
  aProduct,
  createTestApp,
  truncateProducts,
  type ProductJson,
  type TestApp,
} from './helpers/test-app.js';

// E-X: cross-cutting behaviour over real HTTP (A3, A6, E1, documentation).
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

afterEach(() => {
  vi.restoreAllMocks();
});

const sqlError = (message: string, sql: string) =>
  Object.assign(new Error(message), { sql });

const unavailable = {
  statusCode: 503,
  message: 'Service temporarily unavailable',
  error: 'Service Unavailable',
};

describe('database failures', () => {
  it('E-X-01 connection refused → 503', async () => {
    vi.spyOn(t.sequelize.connectionManager, 'getConnection').mockRejectedValue(
      new ConnectionRefusedError(
        new Error('connect ECONNREFUSED 127.0.0.1:3307'),
      ),
    );

    const res = await t.http().get('/products');

    expect(res.status).toBe(503);
    expect(res.body).toEqual(unavailable);
  });

  it('E-X-02 lock-wait timeout → 503', async () => {
    const created = await t.http().post('/products').send(aProduct());
    expect(created.status).toBe(201);
    const product = created.body as ProductJson;

    vi.spyOn(t.sequelize, 'query').mockRejectedValue(
      new TimeoutError(
        sqlError(
          'Lock wait timeout exceeded; try restarting transaction',
          'SELECT * FROM `products` WHERE `id` = 1 FOR UPDATE',
        ),
      ),
    );

    const res = await t
      .http()
      .patch('/products/stock')
      .send({ id: product.id, stock: 1 });

    expect(res.status).toBe(503);
    expect(res.body).toEqual(unavailable);
  });

  it('E-X-03 other database error → generic 500 without SQL', async () => {
    vi.spyOn(t.sequelize, 'query').mockRejectedValue(
      new DatabaseError(
        sqlError(
          "Unknown column 'secret_column' in 'field list'",
          'INSERT INTO `products` (`secret_column`) VALUES (1)',
        ),
      ),
    );

    const res = await t.http().post('/products').send(aProduct());

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      statusCode: 500,
      message: 'Internal server error',
    });
    expect(res.text).not.toContain('secret_column');
    expect(res.text).not.toContain('INSERT INTO');
  });
});

describe('routes and documentation', () => {
  it('E-X-04 the scaffold route GET / is gone (A3)', async () => {
    const res = await t.http().get('/');
    expect(res.status).toBe(404);
  });

  it('E-X-05 the OpenAPI document lists the 4 operations and their status codes', async () => {
    const res = await t.http().get('/docs-json');
    expect(res.status).toBe(200);
    const doc = res.body as {
      paths: Record<string, Record<string, any>>;
      components: {
        schemas: Record<string, { properties?: object; required?: string[] }>;
      };
    };
    const codes = (path: string, method: string) =>
      Object.keys(doc.paths[path]?.[method]?.responses ?? {}).sort();

    expect(codes('/products', 'post')).toEqual(['201', '400', '409']);
    expect(codes('/products', 'get')).toEqual(['200', '400']);
    expect(codes('/products/stock', 'patch')).toEqual([
      '200',
      '400',
      '404',
      '409',
    ]);
    expect(codes('/products/{id}', 'delete')).toEqual(['204', '400', '404']);

    const ref: string =
      doc.paths['/products/stock'].patch.requestBody.content['application/json']
        .schema.$ref;
    const schema = doc.components.schemas[ref.split('/').pop() as string];
    expect(Object.keys(schema.properties ?? {})).toEqual(
      expect.arrayContaining(['id', 'stock', 'expectedStock']),
    );
    expect(schema.required).toEqual(expect.arrayContaining(['id', 'stock']));
    expect(schema.required).not.toContain('expectedStock');
  });
});
