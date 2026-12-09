import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import { PaginatedProductsResponseDto } from './dto/paginated-products-response.dto.js';
import { ProductResponseDto } from './dto/product-response.dto.js';
import { UpdateStockDto } from './dto/update-stock.dto.js';
import { ProductsService } from './products.service.js';

/** HTTP only: parameters, status codes and one service call per route. */
@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a product' })
  @ApiCreatedResponse({
    description: 'The product as stored',
    type: ProductResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid body: the message lists every invalid field',
  })
  @ApiConflictResponse({
    description:
      'A product with this productToken exists (case-insensitive, deleted products included)',
  })
  create(@Body() dto: CreateProductDto): Promise<ProductResponseDto> {
    return this.productsService.create(dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List products, paginated',
    description:
      'Products that are not deleted, by ascending id. A page past the end returns empty data with the real totals.',
  })
  @ApiOkResponse({ type: PaginatedProductsResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid page or limit, or an unknown query parameter',
  })
  findAll(
    @Query() query: ListProductsQueryDto,
  ): Promise<PaginatedProductsResponseDto> {
    return this.productsService.findAll(query);
  }

  @Patch('stock')
  @ApiOperation({
    summary: 'Set the stock of a product',
    description:
      'The new stock replaces the current one. Send expectedStock to update only if the stock has not changed since you read it.',
  })
  @ApiOkResponse({
    description: 'The updated product',
    type: ProductResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid body' })
  @ApiNotFoundResponse({
    description: 'No product with this id, or it was deleted',
  })
  @ApiConflictResponse({
    description:
      'expectedStock was sent and differs from the current stock; nothing changed',
  })
  updateStock(@Body() dto: UpdateStockDto): Promise<ProductResponseDto> {
    return this.productsService.updateStock(dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a product',
    description:
      'Soft delete: the product disappears from the API, but the row and its productToken are kept.',
  })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'Product id, 1–4294967295',
  })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiBadRequestResponse({ description: 'The id is not a valid product id' })
  @ApiNotFoundResponse({
    description: 'No product with this id, or it was already deleted',
  })
  remove(@Param('id', ParseIdPipe) id: number): Promise<void> {
    return this.productsService.remove(id);
  }
}
