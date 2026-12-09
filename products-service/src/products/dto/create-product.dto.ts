import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsString, Length, Matches, Max, Min } from 'class-validator';

/** INT UNSIGNED upper bound: the largest stock (and id) MySQL can store. */
export const MAX_UNSIGNED_INT = 4_294_967_295;

/** 1–64 characters, letters, digits, `-` and `_` (D6). Never trimmed. */
export const PRODUCT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * A DECIMAL(10,2) amount above zero, validated as text so no floating-point
 * value ever exists (D5, A1, E1): up to 8 integer digits without leading zeros,
 * up to 2 decimals, no sign, exponent, spaces or comma; 0 / 0.0 / 0.00 refused.
 */
export const PRICE_PATTERN = /^(?!0(\.0{1,2})?$)(0|[1-9]\d{0,7})(\.\d{1,2})?$/;

/** Printable text only: no control characters (NUL, line breaks, tabs...). */
const NO_CONTROL_CHARACTERS = /^[^\p{Cc}]*$/u;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateProductDto {
  @ApiProperty({
    description:
      'Unique product identifier: 1–64 letters, digits, "-" or "_". Uniqueness ignores case, and a deleted product keeps its token.',
    example: 'SKU-001',
    pattern: PRODUCT_TOKEN_PATTERN.source,
  })
  @IsString()
  @Matches(PRODUCT_TOKEN_PATTERN, {
    message:
      'productToken must be 1-64 characters: letters, digits, "-" or "_"',
  })
  productToken: string;

  @ApiProperty({
    description: 'Display name, 1–255 characters after trimming.',
    example: 'Mug',
    minLength: 1,
    maxLength: 255,
  })
  @Transform(trim)
  @IsString()
  @Length(1, 255)
  @Matches(NO_CONTROL_CHARACTERS, {
    message: 'name must not contain control characters',
  })
  name: string;

  @ApiProperty({
    description:
      'Price as a decimal string: greater than 0, at most 99999999.99, up to 2 decimal places. JSON numbers are refused.',
    example: '12.50',
    pattern: PRICE_PATTERN.source,
  })
  @IsString()
  @Matches(PRICE_PATTERN, {
    message:
      'price must be a decimal string greater than 0 and at most 99999999.99, with up to 2 decimal places (e.g. "12.50")',
  })
  price: string;

  @ApiProperty({
    description: 'Units in stock: an integer from 0 to 4294967295.',
    example: 10,
    minimum: 0,
    maximum: MAX_UNSIGNED_INT,
  })
  @IsInt()
  @Min(0)
  @Max(MAX_UNSIGNED_INT)
  stock: number;
}
