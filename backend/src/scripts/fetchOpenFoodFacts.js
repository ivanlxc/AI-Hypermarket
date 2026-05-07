/**
 * Open Food Facts API client + normalizer.
 *
 * Used by `seed-products-5k.js` to populate the catalog. The HTTP client
 * is dependency-injected so unit tests can mock it.
 *
 * OFF API docs: https://wiki.openfoodfacts.org/API/Read/Search
 *   Endpoint: https://world.openfoodfacts.org/cgi/search.pl
 *   Page size: max 100
 */

const PAGE_SIZE = 100;

let _idCounter = 0;
function generateId() {
  _idCounter += 1;
  return `prod_${String(Date.now()).slice(-6)}${String(_idCounter).padStart(5, '0')}`;
}

/**
 * Maps our 13 categories → OFF search query terms.
 * Each entry is the OFF "categories_tags" filter value.
 */
const CATEGORY_QUERIES = {
  'Fruits & Vegetables': ['fresh-foods', 'fruits', 'vegetables'],
  'Dairy & Eggs': ['dairies', 'eggs', 'cheeses'],
  'Meat & Seafood': ['meats', 'seafoods', 'fishes'],
  'Bakery': ['breads', 'pastries', 'biscuits-and-cakes'],
  'Beverages': ['beverages', 'waters', 'sodas', 'juices'],
  'Snacks & Candy': ['snacks', 'sweet-snacks', 'chocolates', 'candies'],
  'Frozen Foods': ['frozen-foods', 'frozen-meals'],
  'Canned & Packaged': ['canned-foods', 'cereals-and-potatoes', 'pasta', 'rice'],
  'Personal Care': ['cosmetics', 'hygiene'],
  'Household': ['cleaning-products'],
  'Baby & Kids': ['baby-foods', 'baby-formula'],
  'Organic & Health': ['organic-foods', 'health-foods', 'dietary-supplements'],
  'International Foods': ['asian-foods', 'mexican-foods', 'mediterranean-foods'],
};

/**
 * Heuristic price ranges per category (USD).
 * Used to generate realistic prices since OFF doesn't carry US retail prices.
 */
const CATEGORY_PRICE_RANGES = {
  'Fruits & Vegetables': [1.5, 8],
  'Dairy & Eggs': [2, 9],
  'Meat & Seafood': [5, 25],
  'Bakery': [2, 12],
  'Beverages': [1, 15],
  'Snacks & Candy': [1.5, 10],
  'Frozen Foods': [3, 18],
  'Canned & Packaged': [1.5, 12],
  'Personal Care': [3, 30],
  'Household': [2, 25],
  'Baby & Kids': [4, 35],
  'Organic & Health': [3, 40],
  'International Foods': [2, 20],
};

function parsePrice(category) {
  const range = CATEGORY_PRICE_RANGES[category] || [1, 20];
  const [min, max] = range;
  const price = min + Math.random() * (max - min);
  return Number(price.toFixed(2));
}

/**
 * Translate OFF labels (e.g. "en:no-gluten") into our dietary tag taxonomy.
 */
const LABEL_MAP = {
  'en:no-gluten': 'gluten-free',
  'en:gluten-free': 'gluten-free',
  'en:organic': 'organic',
  'en:vegan': 'vegan',
  'en:vegetarian': 'vegetarian',
  'en:no-lactose': 'dairy-free',
  'en:lactose-free': 'dairy-free',
  'en:dairy-free': 'dairy-free',
  'en:kosher': 'kosher',
  'en:halal': 'halal',
  'en:no-sugar': 'sugar-free',
  'en:sugar-free': 'sugar-free',
  'en:low-sodium': 'low-sodium',
};

function inferTags(labelsTags = []) {
  const tags = new Set();
  for (const label of labelsTags) {
    const mapped = LABEL_MAP[label];
    if (mapped) tags.add(mapped);
  }
  return Array.from(tags);
}

function normalizeOffProduct(raw, category) {
  if (!raw || !raw.product_name || raw.product_name.trim() === '') return null;

  const tags = inferTags(raw.labels_tags);
  const brand = raw.brands ? raw.brands.split(',')[0].trim() : '';
  const nutritionFacts = {
    calories: raw.nutriments?.['energy-kcal_100g'],
    protein: raw.nutriments?.['proteins_100g'],
    fat: raw.nutriments?.['fat_100g'],
    carbs: raw.nutriments?.['carbohydrates_100g'],
    fiber: raw.nutriments?.['fiber_100g'],
    sugars: raw.nutriments?.['sugars_100g'],
  };

  return {
    id: generateId(),
    name: raw.product_name.trim(),
    description: raw.ingredients_text?.slice(0, 300) || '',
    category,
    brand,
    weight: raw.quantity || '',
    barcode: raw.code || '',
    price: parsePrice(category),
    rating: Number((3.5 + Math.random() * 1.5).toFixed(1)),
    reviewCount: Math.floor(Math.random() * 2000),
    featured: Math.random() < 0.05,
    tags,
    festivalTags: [],
    images: raw.image_url ? [raw.image_url] : [],
    nutritionFacts,
  };
}

/**
 * Fetch up to `limit` products for a single category.
 * Pages through the OFF API in chunks of 100.
 *
 * Returns an array of normalized products. Errors are logged
 * and produce an empty array (caller decides to retry or skip).
 */
async function fetchByCategory(client, offCategoryTag, ourCategory, limit = PAGE_SIZE) {
  const all = [];
  const pages = Math.ceil(limit / PAGE_SIZE);
  try {
    for (let page = 1; page <= pages; page += 1) {
      const remaining = limit - all.length;
      if (remaining <= 0) break;
      const pageSize = Math.min(PAGE_SIZE, remaining);

      const resp = await client.get('https://world.openfoodfacts.org/cgi/search.pl', {
        params: {
          action: 'process',
          tagtype_0: 'categories',
          tag_contains_0: 'contains',
          tag_0: offCategoryTag,
          page_size: pageSize,
          page,
          json: 1,
          fields:
            'code,product_name,brands,categories,quantity,nutriments,image_url,ingredients_text,labels_tags',
        },
      });
      const rawProducts = resp.data?.products || [];
      if (rawProducts.length === 0) break;

      for (const raw of rawProducts) {
        const normalized = normalizeOffProduct(raw, ourCategory);
        if (normalized) all.push(normalized);
        if (all.length >= limit) break;
      }
      if (rawProducts.length < pageSize) break; // last page
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[OFF] error for category=${offCategoryTag}: ${err.message}`);
    return [];
  }
  return all.slice(0, limit);
}

module.exports = {
  CATEGORY_QUERIES,
  CATEGORY_PRICE_RANGES,
  LABEL_MAP,
  parsePrice,
  inferTags,
  normalizeOffProduct,
  fetchByCategory,
  PAGE_SIZE,
};
