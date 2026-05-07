/**
 * Tests for the synthetic product generator (fallback when OFF API is sparse).
 */

const synth = require('../../src/scripts/generateSyntheticProducts');

describe('generateSyntheticProducts', () => {
  describe('generateProduct()', () => {
    it('returns a valid product for a known category', () => {
      const p = synth.generateProduct('Bakery');
      expect(p).toMatchObject({
        id: expect.stringMatching(/^prod_syn_/),
        name: expect.any(String),
        category: 'Bakery',
        brand: expect.any(String),
        price: expect.any(Number),
      });
      expect(p.name.length).toBeGreaterThan(5);
      expect(p.price).toBeGreaterThan(0);
    });

    it('returns null for an unknown category', () => {
      expect(synth.generateProduct('Nonexistent Category')).toBeNull();
    });

    it('produces varied names across multiple calls', () => {
      const names = Array.from({ length: 30 }, () => synth.generateProduct('Beverages').name);
      const unique = new Set(names);
      expect(unique.size).toBeGreaterThan(10);
    });
  });

  describe('generateBatch()', () => {
    it('returns the requested count of products', () => {
      const batch = synth.generateBatch('Snacks & Candy', 100);
      expect(batch.length).toBe(100);
    });

    it('all products have correct category', () => {
      const batch = synth.generateBatch('Frozen Foods', 20);
      for (const p of batch) {
        expect(p.category).toBe('Frozen Foods');
      }
    });
  });

  describe('CATEGORY_TEMPLATES', () => {
    it('covers all 13 standard categories', () => {
      expect(Object.keys(synth.CATEGORY_TEMPLATES).length).toBe(13);
    });

    it('every template has items, brands, tagsPool', () => {
      for (const [category, tpl] of Object.entries(synth.CATEGORY_TEMPLATES)) {
        expect(tpl.items.length).toBeGreaterThan(5);
        expect(tpl.brands.length).toBeGreaterThan(3);
        expect(Array.isArray(tpl.tagsPool)).toBe(true);
      }
    });
  });
});
