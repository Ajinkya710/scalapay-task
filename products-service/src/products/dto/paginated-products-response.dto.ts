import { ApiProperty } from '@nestjs/swagger';
import { ProductResponseDto } from './product-response.dto.js';

export class PaginationMetaDto {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({
    description: 'Products that are not deleted.',
    example: 12,
  })
  totalItems: number;

  @ApiProperty({
    description: '0 when there are no products.',
    example: 2,
  })
  totalPages: number;
}

/** One page of products, ordered by id; totals from the same snapshot (D16). */
export class PaginatedProductsResponseDto {
  @ApiProperty({ type: [ProductResponseDto] })
  data: ProductResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
