import { ApiProperty } from '@nestjs/swagger';
import type { ProductAttributes } from '../models/product.model.js';

/** The stored fields the API returns; a Product model instance has them. */
type ProductFields = Omit<ProductAttributes, 'deletedAt'>;

/** A product as the API returns it. `deletedAt` is never exposed (D8). */
export class ProductResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'SKU-001' })
  productToken: string;

  @ApiProperty({ example: 'Mug' })
  name: string;

  @ApiProperty({
    description: 'Decimal string with exactly 2 decimals, as stored (D5).',
    example: '12.50',
  })
  price: string;

  @ApiProperty({ example: 10 })
  stock: number;

  @ApiProperty({ format: 'date-time', example: '2026-12-09T10:00:00.000Z' })
  createdAt: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-09T10:00:00.000Z' })
  updatedAt: string;

  static fromModel(product: ProductFields): ProductResponseDto {
    const dto = new ProductResponseDto();
    dto.id = product.id;
    dto.productToken = product.productToken;
    dto.name = product.name;
    dto.price = product.price;
    dto.stock = product.stock;
    dto.createdAt = product.createdAt.toISOString();
    dto.updatedAt = product.updatedAt.toISOString();
    return dto;
  }
}
