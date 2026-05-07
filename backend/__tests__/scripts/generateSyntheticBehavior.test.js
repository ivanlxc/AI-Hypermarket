/**
 * Tests for the synthetic behavior generator.
 *
 * Focus: distribution shape and realistic patterns.
 * No DB writes in tests — generator is pure data-producing functions.
 */

const gen = require('../../src/scripts/generateSyntheticBehavior');

describe('generateSyntheticBehavior', () => {
  describe('generateUsers()', () => {
    it('produces the requested count', () => {
      const users = gen.generateUsers(50);
      expect(users.length).toBe(50);
    });

    it('users have unique emails', () => {
      const users = gen.generateUsers(100);
      const emails = users.map((u) => u.email);
      const unique = new Set(emails);
      expect(unique.size).toBe(100);
    });

    it('users have varied dietary preferences', () => {
      const users = gen.generateUsers(100);
      const allDiets = users.flatMap((u) => u.dietary_preferences);
      const uniqueDiets = new Set(allDiets);
      expect(uniqueDiets.size).toBeGreaterThan(2); // at least 3 different diet tags appear
    });

    it('users have varied loyalty tiers', () => {
      const users = gen.generateUsers(200);
      const tiers = new Set(users.map((u) => u.loyalty_tier));
      expect(tiers.size).toBeGreaterThanOrEqual(3);
    });
  });

  describe('pickProductsForOrder()', () => {
    const sampleProducts = Array.from({ length: 50 }, (_, i) => ({
      id: `prod_${i}`,
      category: i % 5 === 0 ? 'Bakery' : 'Beverages',
      price: 3 + (i % 10),
      tags: i % 3 === 0 ? ['organic'] : [],
    }));

    it('returns 1-8 products per order', () => {
      const orderItems = gen.pickProductsForOrder({ dietary_preferences: [] }, sampleProducts);
      expect(orderItems.length).toBeGreaterThanOrEqual(1);
      expect(orderItems.length).toBeLessThanOrEqual(8);
    });

    it('biases toward products matching user dietary preferences', () => {
      // Run many trials to detect statistical bias
      let organicHits = 0;
      let totalItems = 0;
      for (let i = 0; i < 200; i += 1) {
        const items = gen.pickProductsForOrder(
          { dietary_preferences: ['organic'] },
          sampleProducts
        );
        for (const item of items) {
          totalItems += 1;
          const product = sampleProducts.find((p) => p.id === item.product_id);
          if (product?.tags?.includes('organic')) organicHits += 1;
        }
      }
      // Without bias: ~33% would be organic. With bias: should be higher.
      const organicRate = organicHits / totalItems;
      expect(organicRate).toBeGreaterThan(0.4);
    });

    it('returns empty array when no products available', () => {
      expect(gen.pickProductsForOrder({}, [])).toEqual([]);
    });
  });

  describe('generateOrdersForUser()', () => {
    const sampleProducts = Array.from({ length: 50 }, (_, i) => ({
      id: `prod_${i}`,
      category: 'Bakery',
      price: 5,
      tags: [],
    }));
    const sampleUser = {
      id: 'user_001',
      dietary_preferences: [],
      loyalty_tier: 'Silver',
    };

    it('generates orders within the requested window (90 days)', () => {
      const orders = gen.generateOrdersForUser(sampleUser, sampleProducts, { days: 90, count: 10 });
      const today = new Date();
      const earliest = new Date(today.getTime() - 90 * 24 * 60 * 60 * 1000);
      for (const o of orders) {
        const d = new Date(o.created_at);
        expect(d.getTime()).toBeGreaterThanOrEqual(earliest.getTime());
        expect(d.getTime()).toBeLessThanOrEqual(today.getTime() + 86400000);
      }
    });

    it('generates the requested number of orders', () => {
      const orders = gen.generateOrdersForUser(sampleUser, sampleProducts, { days: 30, count: 5 });
      expect(orders.length).toBe(5);
    });

    it('order totals match sum of items', () => {
      const orders = gen.generateOrdersForUser(sampleUser, sampleProducts, { days: 30, count: 3 });
      for (const o of orders) {
        const sum = o.items.reduce((s, it) => s + it.price * it.quantity, 0);
        expect(Math.abs(o.subtotal - sum)).toBeLessThan(0.01);
      }
    });
  });

  describe('plan()', () => {
    it('returns counts matching the target scale', () => {
      const p = gen.plan({ userCount: 500, ordersPerUser: 16 });
      expect(p.users).toBe(500);
      expect(p.totalOrders).toBe(8000);
    });
  });
});
