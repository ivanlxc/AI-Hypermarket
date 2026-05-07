/**
 * Pure unit tests for inventory service.
 *
 * The service operates on plain inventory state objects and returns
 * either updated state or descriptive error results. No DB involved —
 * the repository layer (tested separately) is responsible for persistence.
 *
 * Inventory state shape:
 *   { product_id, stock, reserved, low_stock_threshold }
 *
 * Conceptually: `available = stock - reserved`. Stock is the physical
 * count; reserved is units locked by in-progress checkouts.
 */

const inventory = require('../../src/services/inventory');

const makeState = (overrides = {}) => ({
  product_id: 'prod_001',
  stock: 100,
  reserved: 0,
  low_stock_threshold: 10,
  ...overrides,
});

describe('inventory service', () => {
  describe('availableStock()', () => {
    it('returns stock - reserved', () => {
      expect(inventory.availableStock(makeState({ stock: 100, reserved: 30 }))).toBe(70);
    });

    it('returns 0 when reserved equals stock', () => {
      expect(inventory.availableStock(makeState({ stock: 50, reserved: 50 }))).toBe(0);
    });

    it('never returns negative (clamps to 0 if reserved > stock)', () => {
      expect(inventory.availableStock(makeState({ stock: 5, reserved: 10 }))).toBe(0);
    });
  });

  describe('canFulfill()', () => {
    it('returns true when available >= requested', () => {
      expect(inventory.canFulfill(makeState({ stock: 50, reserved: 10 }), 30)).toBe(true);
    });

    it('returns true when requested exactly matches available', () => {
      expect(inventory.canFulfill(makeState({ stock: 50, reserved: 10 }), 40)).toBe(true);
    });

    it('returns false when available < requested', () => {
      expect(inventory.canFulfill(makeState({ stock: 50, reserved: 10 }), 41)).toBe(false);
    });

    it('returns false for zero or negative quantity (invalid request)', () => {
      expect(inventory.canFulfill(makeState(), 0)).toBe(false);
      expect(inventory.canFulfill(makeState(), -1)).toBe(false);
    });
  });

  describe('reserve()', () => {
    it('increases reserved by the requested quantity', () => {
      const next = inventory.reserve(makeState({ stock: 100, reserved: 5 }), 10);
      expect(next.reserved).toBe(15);
      expect(next.stock).toBe(100); // physical stock unchanged until purchase
    });

    it('throws when requested quantity exceeds available', () => {
      expect(() => inventory.reserve(makeState({ stock: 10, reserved: 5 }), 6)).toThrow(/insufficient/i);
    });

    it('throws when quantity is non-positive', () => {
      expect(() => inventory.reserve(makeState(), 0)).toThrow(/quantity/i);
      expect(() => inventory.reserve(makeState(), -3)).toThrow(/quantity/i);
    });
  });

  describe('release()', () => {
    it('decreases reserved by the released quantity', () => {
      const next = inventory.release(makeState({ stock: 100, reserved: 20 }), 5);
      expect(next.reserved).toBe(15);
      expect(next.stock).toBe(100);
    });

    it('clamps reserved at 0 (never goes negative)', () => {
      const next = inventory.release(makeState({ stock: 100, reserved: 3 }), 10);
      expect(next.reserved).toBe(0);
    });

    it('throws when quantity is non-positive', () => {
      expect(() => inventory.release(makeState(), 0)).toThrow(/quantity/i);
    });
  });

  describe('finalize()', () => {
    it('decrements both stock and reserved on successful purchase', () => {
      const next = inventory.finalize(makeState({ stock: 100, reserved: 20 }), 10);
      expect(next.stock).toBe(90);
      expect(next.reserved).toBe(10);
    });

    it('throws when finalizing more than reserved', () => {
      expect(() =>
        inventory.finalize(makeState({ stock: 100, reserved: 5 }), 10)
      ).toThrow(/reserved/i);
    });

    it('throws when quantity is non-positive', () => {
      expect(() => inventory.finalize(makeState({ reserved: 10 }), 0)).toThrow(/quantity/i);
    });
  });

  describe('isLowStock()', () => {
    it('returns true when available is below threshold', () => {
      expect(inventory.isLowStock(makeState({ stock: 12, reserved: 5, low_stock_threshold: 10 }))).toBe(true);
    });

    it('returns false when available is at or above threshold', () => {
      expect(inventory.isLowStock(makeState({ stock: 20, reserved: 5, low_stock_threshold: 10 }))).toBe(false);
      expect(inventory.isLowStock(makeState({ stock: 15, reserved: 5, low_stock_threshold: 10 }))).toBe(false);
    });
  });

  describe('isOutOfStock()', () => {
    it('returns true when available is 0', () => {
      expect(inventory.isOutOfStock(makeState({ stock: 5, reserved: 5 }))).toBe(true);
      expect(inventory.isOutOfStock(makeState({ stock: 0, reserved: 0 }))).toBe(true);
    });

    it('returns false when at least 1 unit available', () => {
      expect(inventory.isOutOfStock(makeState({ stock: 5, reserved: 4 }))).toBe(false);
    });
  });
});
