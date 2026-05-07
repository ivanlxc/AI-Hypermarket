/**
 * Tests for the product augmentation logic.
 *
 * Augmentation fills in fields that aren't present in OFF data:
 *   - aisle / section / shelf (in-store location)
 *   - festivalTags (which festivals does this product fit)
 *   - description fallback when ingredients_text is empty
 *
 * Pure logic — no external dependencies.
 */

const augmenter = require('../../src/scripts/augmentProduct');

describe('augmentProduct', () => {
  describe('assignAisle()', () => {
    it('returns deterministic aisle for the same category', () => {
      expect(augmenter.assignAisle('Bakery')).toEqual(augmenter.assignAisle('Bakery'));
    });

    it('returns different aisles for different categories', () => {
      expect(augmenter.assignAisle('Bakery')).not.toEqual(augmenter.assignAisle('Beverages'));
    });

    it('returns aisle as a string number', () => {
      expect(typeof augmenter.assignAisle('Dairy & Eggs')).toBe('string');
      expect(Number(augmenter.assignAisle('Dairy & Eggs'))).toBeGreaterThan(0);
    });
  });

  describe('inferFestivalTags()', () => {
    it('detects christmas keywords', () => {
      expect(augmenter.inferFestivalTags('Christmas Pudding', 'Bakery')).toContain('christmas');
      expect(augmenter.inferFestivalTags('Holiday Mince Pie', 'Bakery')).toContain('christmas');
    });

    it('detects thanksgiving keywords', () => {
      expect(augmenter.inferFestivalTags('Whole Turkey 12lb', 'Meat & Seafood')).toContain('thanksgiving');
      expect(augmenter.inferFestivalTags('Pumpkin Pie Filling', 'Canned & Packaged')).toContain('thanksgiving');
    });

    it('detects lunar new year items', () => {
      expect(augmenter.inferFestivalTags('Lunar New Year Mooncake', 'Bakery')).toContain('lunar-new-year');
    });

    it('returns empty array for non-festive products', () => {
      expect(augmenter.inferFestivalTags('Plain Bread', 'Bakery')).toEqual([]);
    });
  });

  describe('augment()', () => {
    it('adds aisle, section, shelf', () => {
      const input = {
        id: 'prod_001', name: 'Apple Pie', category: 'Bakery',
        price: 5.99, tags: [], festivalTags: [],
      };
      const result = augmenter.augment(input);
      expect(result.aisle).toBeDefined();
      expect(result.section).toMatch(/^[A-D]$/);
      expect(result.shelf).toBeGreaterThanOrEqual(1);
      expect(result.shelf).toBeLessThanOrEqual(6);
    });

    it('adds festivalTags inferred from name', () => {
      const result = augmenter.augment({
        id: 'p1', name: 'Christmas Cookies', category: 'Bakery',
        tags: [], festivalTags: [],
      });
      expect(result.festivalTags).toContain('christmas');
    });

    it('preserves existing fields untouched', () => {
      const input = {
        id: 'prod_001', name: 'X', category: 'Bakery',
        price: 5.99, tags: ['organic'], festivalTags: ['easter'],
        brand: 'BrandX', barcode: '123',
      };
      const result = augmenter.augment(input);
      expect(result.id).toBe('prod_001');
      expect(result.tags).toEqual(['organic']);
      expect(result.festivalTags).toContain('easter');
      expect(result.brand).toBe('BrandX');
    });

    it('fills in default description when missing', () => {
      const result = augmenter.augment({
        id: 'p1', name: 'Test Product', category: 'Beverages',
        tags: [], festivalTags: [],
      });
      expect(result.description).toBeTruthy();
      expect(result.description.length).toBeGreaterThan(10);
    });
  });
});
