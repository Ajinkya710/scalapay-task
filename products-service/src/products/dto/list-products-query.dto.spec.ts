import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListProductsQueryDto } from './list-products-query.dto.js';

// U-DTO-L: pagination query (D2). Query values arrive as strings.
async function check(query: Record<string, unknown>) {
  const dto = plainToInstance(ListProductsQueryDto, query);
  return { dto, errors: await validate(dto) };
}

describe('ListProductsQueryDto (U-DTO-L)', () => {
  it('defaults to page 1, limit 10', async () => {
    const { dto, errors } = await check({});
    expect(errors).toEqual([]);
    expect({ page: dto.page, limit: dto.limit }).toEqual({
      page: 1,
      limit: 10,
    });
  });

  it.each([
    [{ page: '2' }, { page: 2, limit: 10 }],
    [{ limit: '1' }, { page: 1, limit: 1 }],
    [{ limit: '100' }, { page: 1, limit: 100 }],
  ])('accepts %j as %j', async (query, expected) => {
    const { dto, errors } = await check(query);
    expect(errors).toEqual([]);
    expect({ page: dto.page, limit: dto.limit }).toEqual(expected);
  });

  const invalid = {
    limit: ['0', '1000', '101', '-1', '1.5', 'abc', '', ['1', '2']],
    page: ['-1', '0', '1.5', 'abc', '', ['1', '2']],
  };
  const cases = (Object.keys(invalid) as Array<keyof typeof invalid>).flatMap(
    (field) =>
      invalid[field].map(
        (value) => [field, JSON.stringify(value), value] as const,
      ),
  );

  it.each(cases)(
    'rejects %s=%s with exactly one error, on the field',
    async (field, _label, value) => {
      const { errors } = await check({ [field]: value });
      expect(errors.map((error) => error.property)).toEqual([field]);
    },
  );
});
