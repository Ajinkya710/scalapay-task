import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Transaction, UniqueConstraintError } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { ListProductsQueryDto } from './dto/list-products-query.dto.js';
import type { PaginatedProductsResponseDto } from './dto/paginated-products-response.dto.js';
import { ProductResponseDto } from './dto/product-response.dto.js';
import type { UpdateStockDto } from './dto/update-stock.dto.js';
import { Product } from './models/product.model.js';

@Injectable()
export class ProductsService {
  constructor(
    @InjectModel(Product) private readonly productModel: typeof Product,
    private readonly sequelize: Sequelize,
  ) {}

  /**
   * Inserts the product, then returns it as MySQL stored it: price with 2
   * decimals, timestamps in whole seconds (E1). Insert and re-read share one
   * transaction, so the re-read always finds the new row.
   * The unique index decides duplicates, case-insensitively and including
   * deleted products (D6, D7): no check-then-insert race.
   */
  async create(dto: CreateProductDto): Promise<ProductResponseDto> {
    try {
      return await this.sequelize.transaction(async (transaction) => {
        const { id } = await this.productModel.create(
          {
            productToken: dto.productToken,
            name: dto.name,
            price: dto.price,
            stock: dto.stock,
          },
          { transaction },
        );
        const stored = await this.productModel.findByPk(id, { transaction });
        if (!stored) {
          throw new Error(`Product ${id} not found right after its insert`);
        }
        return ProductResponseDto.fromModel(stored);
      });
    } catch (error) {
      // productToken is the only unique column the API writes.
      if (error instanceof UniqueConstraintError) {
        throw new ConflictException(
          `productToken '${dto.productToken}' already exists`,
        );
      }
      throw error;
    }
  }

  /**
   * One page of products that are not deleted, by ascending id (A5). The count
   * and the page are read in one REPEATABLE READ transaction, so `meta` always
   * describes the same snapshot as `data` (D16).
   */
  async findAll({
    page,
    limit,
  }: ListProductsQueryDto): Promise<PaginatedProductsResponseDto> {
    const { rows, count } = await this.sequelize.transaction(
      { isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ },
      (transaction) =>
        this.productModel.findAndCountAll({
          limit,
          offset: (page - 1) * limit,
          order: [['id', 'ASC']],
          transaction,
        }),
    );
    return {
      data: rows.map((product) => ProductResponseDto.fromModel(product)),
      meta: {
        page,
        limit,
        totalItems: count,
        totalPages: Math.ceil(count / limit),
      },
    };
  }

  /**
   * Sets the stock of a product that is not deleted (A2), in one transaction
   * holding the row lock (D13): SELECT ... FOR UPDATE, compare `expectedStock`
   * when given, update, re-read. The lock makes concurrent PATCHes and a
   * concurrent DELETE wait, so a PATCH never edits or returns a deleted product.
   */
  async updateStock({
    id,
    stock,
    expectedStock,
  }: UpdateStockDto): Promise<ProductResponseDto> {
    return this.sequelize.transaction(async (transaction) => {
      const product = await this.productModel.findByPk(id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!product) {
        throw new NotFoundException(`Product ${id} not found`);
      }
      if (expectedStock !== undefined && product.stock !== expectedStock) {
        throw new ConflictException(
          `Stock changed: expected ${expectedStock}, found ${product.stock}`,
        );
      }
      await product.update({ stock }, { transaction });
      // Re-read so updatedAt is returned as stored (whole seconds), like GET.
      await product.reload({ transaction });
      return ProductResponseDto.fromModel(product);
    });
  }

  /**
   * Soft delete (D3): sets deletedAt; the row and its token stay (D7).
   * A single `UPDATE ... WHERE id = ? AND deletedAt IS NULL`: when it matches
   * nothing, the product never existed or was already deleted → 404 (D15).
   * Of two concurrent deletes, exactly one matches.
   */
  async remove(id: number): Promise<void> {
    const deleted = await this.productModel.destroy({ where: { id } });
    if (deleted === 0) {
      throw new NotFoundException(`Product ${id} not found`);
    }
  }
}
