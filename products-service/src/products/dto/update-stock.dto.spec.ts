import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateStockDto } from './update-stock.dto.js';

// U-DTO-U: UpdateStockDto rules (D1, D13, A2, E1).
const valid = { id: 1, stock: 5 };
type Field = 'id' | 'stock' | 'expectedStock';

const MISSING = Symbol('missing');

function bodyWith(field: Field, value: unknown): Record<string, unknown> {
  const body: Record<string, unknown> = { ...valid };
  if (value === MISSING) delete body[field];
  else body[field] = value;
  return body;
}

async function errorsFor(body: Record<string, unknown>) {
  return validate(plainToInstance(UpdateStockDto, body));
}

describe('UpdateStockDto (U-DTO-U)', () => {
  it.each([
    { id: 1, stock: 0 },
    { id: 4294967295, stock: 4294967295 },
    { id: 1, stock: 5, expectedStock: 0 },
    { id: 1, stock: 5, expectedStock: 10 },
  ])('accepts %j', async (body) => {
    expect(await errorsFor(body)).toEqual([]);
  });

  const invalid: Record<Field, unknown[]> = {
    stock: [1.5, -1, '5', 'abc', 4294967296, null, MISSING],
    id: ['42', 0, -1, 1.5, 4294967296, null, MISSING],
    // Absent is valid (optional), but an explicit null is not.
    expectedStock: [null, -1, 1.5, '10', 4294967296],
  };
  const cases = (Object.keys(invalid) as Field[]).flatMap((field) =>
    invalid[field].map(
      (value) =>
        [
          `${field} = ${value === MISSING ? 'missing' : JSON.stringify(value)}`,
          field,
          value,
        ] as const,
    ),
  );

  it.each(cases)(
    'rejects %s with exactly one error, on the field',
    async (_label, field, value) => {
      const errors = await errorsFor(bodyWith(field, value));
      expect(errors.map((error) => error.property)).toEqual([field]);
    },
  );
});
