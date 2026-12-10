import { ValidateBy, type ValidationOptions } from 'class-validator';

/** Optional minus, integer part without leading zeros, optional fraction. */
const DECIMAL_STRING = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/;

/** DECIMAL(10,2): at most 8 digits before the point. */
const MAX_INTEGER_DIGITS = 8;

/**
 * What is wrong with a price, or null when it is valid (I9). Checks run in this
 * order and only the first problem is reported, so each invalid price gets one
 * message. Everything is decided on the text: no floating-point value (D5).
 */
export function priceProblem(value: unknown): string | null {
  if (typeof value === 'number') return 'must be a string, not a number';

  const match = typeof value === 'string' ? DECIMAL_STRING.exec(value) : null;
  if (!match) return 'must be a decimal string such as "12.50"';

  const [, sign, integer, fraction = ''] = match;
  if (fraction.length > 2) return 'must have at most 2 decimal places';
  if (sign === '-' || (integer === '0' && /^0*$/.test(fraction))) {
    return 'must be greater than 0';
  }
  if (integer.length > MAX_INTEGER_DIGITS) return 'must be at most 99999999.99';
  return null;
}

/** A DECIMAL(10,2) price above zero, sent as a string (D5, A1). */
export function IsPrice(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isPrice',
      validator: {
        validate: (value: unknown) => priceProblem(value) === null,
        defaultMessage: (args) =>
          `${args?.property ?? 'price'} ${priceProblem(args?.value) ?? 'is invalid'}`,
      },
    },
    options,
  );
}
