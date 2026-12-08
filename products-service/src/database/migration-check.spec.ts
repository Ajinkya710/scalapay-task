import { assertNoPendingMigrations } from './migration-check.js';

// U-MIGCHK: the app fails fast at startup when migrations are pending (D14).
const migratorWith = (pending: () => Promise<Array<{ name: string }>>) => ({
  pending,
});

describe('assertNoPendingMigrations', () => {
  it('U-MIGCHK-01 resolves when no migration is pending', async () => {
    await expect(
      assertNoPendingMigrations(migratorWith(() => Promise.resolve([]))),
    ).resolves.toBeUndefined();
  });

  it('U-MIGCHK-02 throws naming the pending migrations and the fix', async () => {
    const check = assertNoPendingMigrations(
      migratorWith(() =>
        Promise.resolve([{ name: '2026120801-create-products' }]),
      ),
    );
    await expect(check).rejects.toThrow('2026120801-create-products');
    await expect(check).rejects.toThrow('Run "npm run db:migrate" first');
  });

  it("U-MIGCHK-03 propagates the migrator's own failure unchanged", async () => {
    const failure = new Error('connect ECONNREFUSED 127.0.0.1:3307');
    await expect(
      assertNoPendingMigrations(migratorWith(() => Promise.reject(failure))),
    ).rejects.toBe(failure);
  });
});
