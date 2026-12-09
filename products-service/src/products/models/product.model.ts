import type { Optional } from 'sequelize';
import {
  Column,
  CreatedAt,
  DataType,
  DeletedAt,
  Model,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';

export interface ProductAttributes {
  id: number;
  productToken: string;
  name: string;
  price: string;
  stock: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

/** The API writes the 4 business fields; MySQL and Sequelize set the rest. */
export type ProductCreationAttributes = Optional<
  ProductAttributes,
  'id' | 'createdAt' | 'updatedAt' | 'deletedAt'
>;

/**
 * The `products` table. The schema itself comes from the migration
 * (src/database/migrations); these definitions only tell Sequelize how to read
 * and write it, and must match it.
 *
 * Attributes are `declare`d: with target ES2023 a plain class field would be
 * initialised on every instance and shadow Sequelize's attribute getters.
 * `price` is a string: mysql2 returns DECIMAL as a string, so it stays exact (D5).
 * `paranoid`: destroy() sets deletedAt and finders skip deleted rows (D3).
 */
@Table({ tableName: 'products', timestamps: true, paranoid: true })
export class Product extends Model<
  ProductAttributes,
  ProductCreationAttributes
> {
  @Column({
    type: DataType.INTEGER.UNSIGNED,
    primaryKey: true,
    autoIncrement: true,
  })
  declare id: number;

  @Column({ type: DataType.STRING(64), allowNull: false, unique: true })
  declare productToken: string;

  @Column({ type: DataType.STRING(255), allowNull: false })
  declare name: string;

  @Column({ type: DataType.DECIMAL(10, 2), allowNull: false })
  declare price: string;

  @Column({ type: DataType.INTEGER.UNSIGNED, allowNull: false })
  declare stock: number;

  @CreatedAt
  declare createdAt: Date;

  @UpdatedAt
  declare updatedAt: Date;

  @DeletedAt
  declare deletedAt: Date | null;
}
