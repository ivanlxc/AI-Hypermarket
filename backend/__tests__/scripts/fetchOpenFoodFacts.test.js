/**
 * Unit tests for the Open Food Facts API client.
 *
 * The fetcher's job is to:
 *   1. Query OFF's category-search endpoint
 *   2. Normalize each raw product into our schema (id, name, category, etc.)
 *   3. Filter out products with missing critical fields (no name, no category)
 *
 * HTTP is fully mocked here — no real API calls during tests.
 */

const fetcher = require('../../src/scripts/fetchOpenFoodFacts');

describe('fetchOpenFoodFacts', () => {
  describe('normalizeOffProduct()', () => {
    it('converts a raw OFF product into our schema', () => {
      const raw = {
        code: '3017620422003',
        product_name: 'Nutella Hazelnut Spread',
        brands: 'Nutella, Ferrero',
        categories: 'Sweet spreads, Hazelnut spreads',
        quantity: '400 g',
        nutriments: { 'energy-kcal_100g': 539, 'sugars_100g': 56.3, 'proteins_100g': 6.3 },
        image_url: 'https://example.com/nutella.png',
        ingredients_text: 'Sugar, palm oil, hazelnuts...',
        labels_tags: ['en:no-gluten', 'en:organic'],
      };
      const normalized = fetcher.normalizeOffProduct(raw, 'Snacks & Candy');
      expect(normalized).toMatchObject({
        id: expect.stringMatching(/^prod_/),
        name: 'Nutella Hazelnut Spread',
        category: 'Snacks & Candy',
        brand: 'Nutella',
        weight: '400 g',
        barcode: '3017620422003',
        price: expect.any(Number),
      });
      expect(normalized.price).toBeGreaterThan(0);
      expect(normalized.tags).toContain('gluten-free');
      expect(normalized.tags).toContain('organic');
      expect(normalized.images).toEqual(['https://example.com/nutella.png']);
      expect(normalized.nutritionFacts).toMatchObject({
        calories: 539,
        sugars: 56.3,
        protein: 6.3,
      });
    });

    it('returns null when product_name is missing', () => {
      expect(fetcher.normalizeOffProduct({ code: '123' }, 'Snacks & Candy')).toBeNull();
    });

    it('returns null when name is empty string', () => {
      expect(fetcher.normalizeOffProduct({ product_name: '' }, 'Snacks & Candy')).toBeNull();
    });

    it('uses first brand from comma-separated list', () => {
      const result = fetcher.normalizeOffProduct(
        { product_name: 'Test', brands: 'BrandA, BrandB' },
        'Bakery'
      );
      expect(result.brand).toBe('BrandA');
    });

    it('handles missing labels gracefully', () => {
      const result = fetcher.normalizeOffProduct(
        { product_name: 'Plain Bread' },
        'Bakery'
      );
      expect(result.tags).toEqual([]);
    });

    it('infers vegan/vegetarian/halal/kosher tags from labels', () => {
      const result = fetcher.normalizeOffProduct(
        {
          product_name: 'Coconut Yogurt',
          labels_tags: ['en:vegan', 'en:gluten-free', 'en:kosher'],
        },
        'Dairy & Eggs'
      );
      expect(result.tags).toEqual(expect.arrayContaining(['vegan', 'gluten-free', 'kosher']));
    });
  });

  describe('parsePrice()', () => {
    it('generates a sensible price based on category', () => {
      const price = fetcher.parsePrice('Beverages');
      expect(price).toBeGreaterThan(0);
      expect(price).toBeLessThan(100);
    });

    it('produces consistent currency formatting (2 decimal places)', () => {
      const price = fetcher.parsePrice('Snacks & Candy');
      expect(Number(price.toFixed(2))).toBe(price);
    });
  });

  describe('fetchByCategory()', () => {
    it('queries OFF API and returns normalized products', async () => {
      const mockClient = {
        get: jest.fn().mockResolvedValue({
          data: {
            products: [
              {
                code: '111',
                product_name: 'Apple',
                brands: 'Fresh',
                quantity: '1 kg',
              },
              {
                code: '222',
                product_name: 'Banana',
                brands: 'Tropical',
                quantity: '500 g',
              },
            ],
            count: 2,
          },
        }),
      };

      const products = await fetcher.fetchByCategory(mockClient, 'fresh-fruits', 'Fruits & Vegetables', 100);
      expect(mockClient.get).toHaveBeenCalledTimes(1);
      expect(products).toHaveLength(2);
      expect(products[0]).toMatchObject({ name: 'Apple', category: 'Fruits & Vegetables' });
      expect(products[1]).toMatchObject({ name: 'Banana', category: 'Fruits & Vegetables' });
    });

    it('filters out invalid products', async () => {
      const mockClient = {
        get: jest.fn().mockResolvedValue({
          data: {
            products: [
              { code: '111', product_name: 'Valid' },
              { code: '222', product_name: '' }, // invalid
              { code: '333' }, // missing name
              { code: '444', product_name: 'Also valid' },
            ],
            count: 4,
          },
        }),
      };

      const products = await fetcher.fetchByCategory(mockClient, 'snacks', 'Snacks & Candy', 100);
      expect(products).toHaveLength(2);
      expect(products.map((p) => p.name).sort()).toEqual(['Also valid', 'Valid']);
    });

    it('handles API errors gracefully (returns empty array)', async () => {
      const mockClient = {
        get: jest.fn().mockRejectedValue(new Error('Network error')),
      };
      const products = await fetcher.fetchByCategory(mockClient, 'beverages', 'Beverages', 100);
      expect(products).toEqual([]);
    });

    it('handles paginated requests when limit > 100', async () => {
      const mockClient = {
        get: jest
          .fn()
          .mockResolvedValueOnce({
            data: {
              products: Array.from({ length: 100 }, (_, i) => ({
                code: `p${i}`,
                product_name: `Product ${i}`,
              })),
              count: 250,
            },
          })
          .mockResolvedValueOnce({
            data: {
              products: Array.from({ length: 50 }, (_, i) => ({
                code: `p2${i}`,
                product_name: `Product 2-${i}`,
              })),
              count: 250,
            },
          }),
      };

      const products = await fetcher.fetchByCategory(mockClient, 'cat', 'Beverages', 150);
      expect(mockClient.get).toHaveBeenCalledTimes(2);
      expect(products.length).toBe(150);
    });
  });

  describe('CATEGORY_QUERIES', () => {
    it('exports a mapping for all 13 target categories', () => {
      expect(Object.keys(fetcher.CATEGORY_QUERIES).length).toBeGreaterThanOrEqual(13);
      expect(fetcher.CATEGORY_QUERIES['Fruits & Vegetables']).toBeDefined();
      expect(fetcher.CATEGORY_QUERIES['Beverages']).toBeDefined();
    });
  });
});
