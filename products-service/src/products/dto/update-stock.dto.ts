import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';
import { MAX_UNSIGNED_INT } from './create-product.dto.js';

/** Body of PATCH /products/stock (D1, D13, A2). */
export class UpdateStockDto {
  @ApiProperty({
    description: 'Id of the product to update.',
    example: 1,
    minimum: 1,
    maximum: MAX_UNSIGNED_INT,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_UNSIGNED_INT)
  id: number;

  @ApiProperty({
    description: 'The new stock (replaces the current value).',
    example: 25,
    minimum: 0,
    maximum: MAX_UNSIGNED_INT,
  })
  @IsInt()
  @Min(0)
  @Max(MAX_UNSIGNED_INT)
  stock: number;

  @ApiPropertyOptional({
    description:
      'Optional compare-and-set: the stock you last read. If the product now has a different stock, nothing changes and the answer is 409.',
    example: 10,
    minimum: 0,
    maximum: MAX_UNSIGNED_INT,
  })
  // May be left out, but not sent as null (@IsOptional would let null through).
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(MAX_UNSIGNED_INT)
  expectedStock?: number;
}
