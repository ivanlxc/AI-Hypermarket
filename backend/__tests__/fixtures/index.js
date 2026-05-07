/**
 * Typed fixtures for tests.
 *
 * Each `make*` function returns a sensible default object that callers can
 * partially override via the `overrides` argument.
 *
 * These replace the ad-hoc helpers previously embedded in individual test files.
 */

const { faker } = require('@faker-js/faker');

// Use a deterministic seed in CI for reproducible tests; comment out for chaos.
// faker.seed(42);

const CATEGORIES = [
  'Fruits & Vegetables',
  'Dairy & Eggs',
  'Meat & Seafood',
  'Bakery',
  'Beverages',
  'Snacks & Candy',
  'Frozen Foods',
  'Canned & Packaged',
  'Personal Care',
  'Household',
  'Baby & Kids',
  'Organic & Health',
  'International Foods',
];

const DIETARY_TAGS = [
  'organic', 'vegan', 'vegetarian', 'gluten-free',
  'dairy-free', 'kosher', 'halal', 'low-sodium', 'sugar-free',
];

const FESTIVALS = [
  'christmas', 'thanksgiving', 'lunar-new-year', 'diwali',
  'eid', 'easter', 'halloween',
];

let productCounter = 0;
function makeProduct(overrides = {}) {
  productCounter += 1;
  const id = overrides.id || `prod_${String(productCounter).padStart(5, '0')}`;
  const category = overrides.category || faker.helpers.arrayElement(CATEGORIES);
  const price = overrides.price ?? Number(faker.commerce.price({ min: 1, max: 50, dec: 2 }));
  return {
    id,
    name: faker.commerce.productName(),
    description: faker.commerce.productDescription(),
    category,
    price,
    rating: Number(faker.number.float({ min: 3.0, max: 5.0, multipleOf: 0.1 }).toFixed(1)),
    reviewCount: faker.number.int({ min: 0, max: 5000 }),
    featured: faker.datatype.boolean({ probability: 0.1 }),
    tags: faker.helpers.arrayElements(DIETARY_TAGS, faker.number.int({ min: 0, max: 3 })),
    festivalTags: faker.helpers.arrayElements(FESTIVALS, faker.number.int({ min: 0, max: 2 })),
    aisle: `${faker.number.int({ min: 1, max: 20 })}`,
    section: faker.helpers.arrayElement(['A', 'B', 'C', 'D']),
    shelf: faker.number.int({ min: 1, max: 6 }),
    stock: faker.number.int({ min: 0, max: 500 }),
    brand: faker.company.name(),
    weight: `${faker.number.int({ min: 100, max: 2000 })}g`,
    ...overrides,
  };
}

let userCounter = 0;
function makeUser(overrides = {}) {
  userCounter += 1;
  const id = overrides.id || `user_${String(userCounter).padStart(5, '0')}`;
  return {
    id,
    email: faker.internet.email().toLowerCase(),
    name: faker.person.fullName(),
    phone: faker.phone.number(),
    age_range: faker.helpers.arrayElement(['18-24', '25-34', '35-44', '45-54', '55+']),
    preferred_language: faker.helpers.arrayElement(['en', 'es', 'zh', 'fr']),
    cultural_interests: faker.helpers.arrayElements(['western', 'asian', 'latin', 'middle-eastern'], 1),
    dietary_preferences: faker.helpers.arrayElements(DIETARY_TAGS, faker.number.int({ min: 0, max: 3 })),
    loyalty_tier: faker.helpers.arrayElement(['bronze', 'silver', 'gold', 'platinum']),
    loyalty_points: faker.number.int({ min: 0, max: 10000 }),
    role: 'customer',
    ...overrides,
  };
}

function makeInventory(overrides = {}) {
  return {
    product_id: overrides.product_id || `prod_${faker.string.alphanumeric(5)}`,
    stock: 100,
    reserved: 0,
    low_stock_threshold: 10,
    ...overrides,
  };
}

let orderCounter = 0;
function makeOrder(overrides = {}) {
  orderCounter += 1;
  const id = overrides.id || `ord_${String(orderCounter).padStart(5, '0')}`;
  const subtotal = overrides.subtotal ?? Number(faker.commerce.price({ min: 10, max: 300, dec: 2 }));
  const discount = overrides.discount ?? 0;
  return {
    id,
    user_id: overrides.user_id || `user_${faker.string.alphanumeric(5)}`,
    status: 'Processing',
    subtotal,
    discount,
    total: subtotal - discount,
    loyalty_points_earned: Math.floor(subtotal),
    shipping_address: faker.location.streetAddress(),
    payment_method: 'credit_card',
    ...overrides,
  };
}

function makeCart(overrides = {}) {
  return {
    user_id: overrides.user_id || `user_${faker.string.alphanumeric(5)}`,
    items: overrides.items || [
      { product_id: `prod_${faker.string.alphanumeric(5)}`, quantity: 1 },
    ],
    ...overrides,
  };
}

module.exports = {
  makeProduct,
  makeUser,
  makeInventory,
  makeOrder,
  makeCart,
  CATEGORIES,
  DIETARY_TAGS,
  FESTIVALS,
};
