/**
 * Heuristic product augmentation.
 *
 * Fills in fields that aren't in the OFF API:
 *   - aisle / section / shelf (in-store location)
 *   - festivalTags (lunar-new-year, christmas, etc.) — keyword matched
 *   - description fallback when ingredients_text was empty
 *
 * Aisles are deterministic per category for a coherent store layout
 * (a real hypermarket groups bakery in one aisle, dairy in another).
 */

// Each category gets a stable aisle number range.
const CATEGORY_AISLES = {
  'Fruits & Vegetables': 1,
  'Dairy & Eggs': 2,
  'Meat & Seafood': 3,
  'Bakery': 4,
  'Beverages': 5,
  'Snacks & Candy': 6,
  'Frozen Foods': 7,
  'Canned & Packaged': 8,
  'Personal Care': 9,
  'Household': 10,
  'Baby & Kids': 11,
  'Organic & Health': 12,
  'International Foods': 13,
};

const SECTIONS = ['A', 'B', 'C', 'D'];

const FESTIVAL_KEYWORDS = {
  'christmas': ['christmas', 'xmas', 'holiday', 'mince pie', 'eggnog', 'gingerbread', 'mulled', 'advent'],
  'thanksgiving': ['thanksgiving', 'turkey', 'pumpkin pie', 'cranberry sauce', 'stuffing'],
  'lunar-new-year': ['lunar new year', 'chinese new year', 'mooncake', 'spring festival', 'tangyuan', 'nian gao'],
  'diwali': ['diwali', 'mithai', 'jalebi', 'gulab jamun', 'rasgulla'],
  'eid': ['eid', 'ramadan', 'iftar', 'baklava'],
  'easter': ['easter', 'paschal', 'hot cross bun', 'easter egg'],
  'halloween': ['halloween', 'spooky', 'pumpkin', 'candy corn'],
};

const CATEGORY_DESCRIPTIONS = {
  'Fruits & Vegetables': 'Fresh produce, sourced for quality and flavor.',
  'Dairy & Eggs': 'Cold-stored dairy products, refreshed daily.',
  'Meat & Seafood': 'Premium quality, butcher-cut and seafood-counter fresh.',
  'Bakery': 'Baked in-store or sourced from local artisan bakeries.',
  'Beverages': 'A wide selection of drinks for every occasion.',
  'Snacks & Candy': 'Snacks and treats for every craving.',
  'Frozen Foods': 'Convenient frozen meals and ingredients.',
  'Canned & Packaged': 'Pantry essentials with long shelf life.',
  'Personal Care': 'Self-care products for daily use.',
  'Household': 'Everyday household and cleaning supplies.',
  'Baby & Kids': 'Carefully selected products for little ones.',
  'Organic & Health': 'Certified organic and health-focused options.',
  'International Foods': 'Authentic flavors from around the world.',
};

function assignAisle(category) {
  return String(CATEGORY_AISLES[category] || 14);
}

function pickSection(name) {
  // Stable section based on name hash (so re-runs produce same layout)
  if (!name) return 'A';
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h + name.charCodeAt(i)) % 4;
  return SECTIONS[h];
}

function pickShelf(name) {
  if (!name) return 1;
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h + name.charCodeAt(i)) % 6;
  return h + 1;
}

function inferFestivalTags(name = '', category = '') {
  const haystack = `${name} ${category}`.toLowerCase();
  const tags = new Set();
  for (const [festival, keywords] of Object.entries(FESTIVAL_KEYWORDS)) {
    if (keywords.some((kw) => haystack.includes(kw))) {
      tags.add(festival);
    }
  }
  return Array.from(tags);
}

function defaultDescription(category) {
  return CATEGORY_DESCRIPTIONS[category] || 'Quality product available in store.';
}

function augment(product) {
  const aisle = product.aisle || assignAisle(product.category);
  const section = product.section || pickSection(product.name);
  const shelf = product.shelf || pickShelf(product.name);
  const inferredFestivals = inferFestivalTags(product.name, product.category);
  const festivalTags = Array.from(new Set([...(product.festivalTags || []), ...inferredFestivals]));
  const description =
    product.description && product.description.length > 0
      ? product.description
      : defaultDescription(product.category);
  return {
    ...product,
    aisle,
    section,
    shelf,
    festivalTags,
    description,
  };
}

module.exports = {
  CATEGORY_AISLES,
  FESTIVAL_KEYWORDS,
  assignAisle,
  pickSection,
  pickShelf,
  inferFestivalTags,
  defaultDescription,
  augment,
};
