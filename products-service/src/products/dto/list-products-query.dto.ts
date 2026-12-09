import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export const MAX_PAGE_SIZE = 100;

/**
 * Query values arrive as strings. Only plain digit strings become numbers;
 * anything else ("abc", "", "1.5", "-1", a repeated parameter) is left as is
 * and fails @IsInt, so it is reported as invalid instead of silently coerced.
 */
const toInteger = ({ value }: { value: unknown }) =>
  typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;

/** `?page=&limit=` for GET /products (D2). */
export class ListProductsQueryDto {
  @ApiPropertyOptional({
    description: `Page number, 1–${Number.MAX_SAFE_INTEGER}.`,
    default: 1,
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    type: Number,
  })
  @Transform(toInteger)
  @IsInt()
  @Min(1)
  // I3: above this, the offset (page - 1) * limit loses precision and soon prints
  // as a float (1e+21) that MySQL rejects, so the client would get a 500.
  @Max(Number.MAX_SAFE_INTEGER)
  page: number = 1;

  @ApiPropertyOptional({
    description: `Items per page, 1–${MAX_PAGE_SIZE}.`,
    default: 10,
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    type: Number,
  })
  @Transform(toInteger)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit: number = 10;
}
