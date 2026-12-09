import type { Migration } from '../migrator.js';
import { createProducts } from './2026120801-create-products.js';

/**
 * Every migration, oldest first. Listed explicitly instead of found by a
 * filesystem glob, so the same list runs from `src` (Vitest) and `dist` (D10).
 * Add new migrations at the end; never rename or reorder applied ones.
 */
export const migrations: readonly Migration[] = [createProducts];
