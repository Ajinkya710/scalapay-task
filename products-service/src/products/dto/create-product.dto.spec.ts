import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProductDto } from './create-product.dto.js';

// U-DTO-C: CreateProductDto rules (D5, D6, A1, A2, E1).
const valid = {
  productToken: 'SKU-001',
  name: 'Mug',
  price: '12.50',
  stock: 10,
};
type Field = keyof typeof valid;

const MISSING = Symbol('missing');

function bodyWith(field: Field, value: unknown): Record<string, unknown> {
  const body: Record<string, unknown> = { ...valid };
  if (value === MISSING) delete body[field];
  else body[field] = value;
  return body;
}

function label(value: unknown): string {
  if (value === MISSING) return 'missing';
  if (typeof value === 'string' && value.length > 20) {
    return `"${value[0]}" x ${value.length}`;
  }
  return JSON.stringify(value);
}

async function check(body: Record<string, unknown>) {
  const dto = plainToInstance(CreateProductDto, body);
  return { dto, errors: await validate(dto) };
}

describe('CreateProductDto (U-DTO-C)', () => {
  describe('accepts', () => {
    it.each([
      ['productToken', 'A'.repeat(64)],
      ['productToken', 'A'],
      ['productToken', 'a-b_C9'],
      ['name', 'M'],
      ['name', 'N'.repeat(255)],
      ['name', 'Tasse ☕ 🫖'],
      ['price', '0.01'],
      ['price', '12'],
      ['price', '12.5'],
      ['price', '12.50'],
      ['price', '99999999.99'],
      ['stock', 0],
      ['stock', 4294967295],
    ] as Array<[Field, unknown]>)('%s = %j', async (field, value) => {
      const { errors } = await check(bodyWith(field, value));
      expect(errors).toEqual([]);
    });

    it('trims the name', async () => {
      const { dto, errors } = await check(bodyWith('name', '  Mug  '));
      expect(errors).toEqual([]);
      expect(dto.name).toBe('Mug');
    });
  });

  describe('rejects with exactly one error, on the field', () => {
    const invalid: Record<Field, unknown[]> = {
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
      stock: [1.5, -1, '5', 'abc', 4294967296, null, true, MISSING],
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
    const cases = (Object.keys(invalid) as Field[]).flatMap((field) =>
      invalid[field].map(
        (value) => [`${field} = ${label(value)}`, field, value] as const,
      ),
    );

    it.each(cases)('%s', async (_label, field, value) => {
      const { errors } = await check(bodyWith(field, value));
      expect(errors.map((error) => error.property)).toEqual([field]);
    });
  });
});
