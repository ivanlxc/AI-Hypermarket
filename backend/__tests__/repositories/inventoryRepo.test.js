/**
 * Integration test for inventoryRepo against the test PG database.
 *
 * The repo wraps the inventory table with these contracts:
 *   - upsert: insert or update inventory record
 *   - findByProductId: read by primary key
 *   - atomicallyReserve: WHERE clause guards against race conditions
 *   - atomicallyDecrementStock: finalize a purchase (called inside lock)
 *   - findLowStock: scan for restock alerts
 *
 * Concurrency note: the atomic methods use SQL WHERE constraints to
 * prevent overselling without explicit locks. Phase 6 will add Redis
 * distributed locks on top of these for cross-request safety.
 */

const {
  setupTestDatabases,
  teardownTestDatabases,
  resetTestData,
  getTestPgPool,
} = require('../helpers/db');
const inventoryRepo = require('../../src/repositories/inventoryRepo');

describe('inventoryRepo', () => {
  beforeAll(async () => {
    await setupTestDatabases();
  });

  afterAll(async () => {
    await teardownTestDatabases();
  });

  beforeEach(async () => {
    await resetTestData();
  });

  describe('upsert()', () => {
    it('inserts a new inventory record', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.upsert(pg, {
        product_id: 'prod_001',
        stock: 100,
        reserved: 0,
        low_stock_threshold: 10,
      });
      const row = await inventoryRepo.findByProductId(pg, 'prod_001');
      expect(row).toMatchObject({
        product_id: 'prod_001',
        stock: 100,
        reserved: 0,
        low_stock_threshold: 10,
      });
    });

    it('updates existing record on conflict', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.upsert(pg, { product_id: 'prod_001', stock: 50 });
      await inventoryRepo.upsert(pg, { product_id: 'prod_001', stock: 75 });
      const row = await inventoryRepo.findByProductId(pg, 'prod_001');
      expect(row.stock).toBe(75);
    });

    it('handles bulk upsert', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.bulkUpsert(pg, [
        { product_id: 'prod_001', stock: 10 },
        { product_id: 'prod_002', stock: 20 },
        { product_id: 'prod_003', stock: 30 },
      ]);
      const { rows } = await pg.query('SELECT count(*)::int FROM inventory');
      expect(rows[0].count).toBe(3);
    });
  });

  describe('findByProductId()', () => {
    it('returns null for unknown product', async () => {
      const pg = getTestPgPool();
      const row = await inventoryRepo.findByProductId(pg, 'prod_unknown');
      expect(row).toBeNull();
    });
  });

  describe('atomicallyReserve()', () => {
    it('reserves when sufficient stock', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.upsert(pg, { product_id: 'prod_001', stock: 50, reserved: 0 });
      const ok = await inventoryRepo.atomicallyReserve(pg, 'prod_001', 10);
      expect(ok).toBe(true);
      const row = await inventoryRepo.findByProductId(pg, 'prod_001');
      expect(row.reserved).toBe(10);
      expect(row.stock).toBe(50);
    });

    it('returns false and does NOT update when insufficient', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.upsert(pg, { product_id: 'prod_001', stock: 5, reserved: 0 });
      const ok = await inventoryRepo.atomicallyReserve(pg, 'prod_001', 10);
      expect(ok).toBe(false);
      const row = await inventoryRepo.findByProductId(pg, 'prod_001');
      expect(row.reserved).toBe(0);
    });

    it('prevents overselling under concurrent reservations', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.upsert(pg, { product_id: 'prod_001', stock: 10, reserved: 0 });

      // Fire 20 concurrent reservations for 1 unit each — only 10 should succeed
      const results = await Promise.all(
        Array.from({ length: 20 }, () => inventoryRepo.atomicallyReserve(pg, 'prod_001', 1))
      );
      const successCount = results.filter(Boolean).length;
      expect(successCount).toBe(10);

      const row = await inventoryRepo.findByProductId(pg, 'prod_001');
      expect(row.reserved).toBe(10);
    });
  });

  describe('atomicallyFinalize()', () => {
    it('decrements stock and reserved on successful finalize', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.upsert(pg, { product_id: 'prod_001', stock: 100, reserved: 20 });
      const ok = await inventoryRepo.atomicallyFinalize(pg, 'prod_001', 5);
      expect(ok).toBe(true);
      const row = await inventoryRepo.findByProductId(pg, 'prod_001');
      expect(row.stock).toBe(95);
      expect(row.reserved).toBe(15);
    });

    it('returns false when finalizing more than reserved', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.upsert(pg, { product_id: 'prod_001', stock: 100, reserved: 5 });
      const ok = await inventoryRepo.atomicallyFinalize(pg, 'prod_001', 10);
      expect(ok).toBe(false);
    });
  });

  describe('atomicallyRelease()', () => {
    it('decrements reserved without touching stock', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.upsert(pg, { product_id: 'prod_001', stock: 100, reserved: 20 });
      await inventoryRepo.atomicallyRelease(pg, 'prod_001', 5);
      const row = await inventoryRepo.findByProductId(pg, 'prod_001');
      expect(row.reserved).toBe(15);
      expect(row.stock).toBe(100);
    });

    it('clamps reserved at 0 when releasing more than reserved', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.upsert(pg, { product_id: 'prod_001', stock: 100, reserved: 3 });
      await inventoryRepo.atomicallyRelease(pg, 'prod_001', 10);
      const row = await inventoryRepo.findByProductId(pg, 'prod_001');
      expect(row.reserved).toBe(0);
    });
  });

  describe('findLowStock()', () => {
    it('returns products at or below their threshold', async () => {
      const pg = getTestPgPool();
      await inventoryRepo.bulkUpsert(pg, [
        { product_id: 'prod_low', stock: 5, reserved: 0, low_stock_threshold: 10 },
        { product_id: 'prod_ok', stock: 100, reserved: 0, low_stock_threshold: 10 },
        { product_id: 'prod_critical', stock: 1, reserved: 0, low_stock_threshold: 10 },
      ]);
      const lowStock = await inventoryRepo.findLowStock(pg);
      const ids = lowStock.map((r) => r.product_id).sort();
      expect(ids).toEqual(['prod_critical', 'prod_low']);
    });
  });
});
