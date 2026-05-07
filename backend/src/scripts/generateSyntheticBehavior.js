/**
 * Generates synthetic users + orders + activity logs for recommendation
 * system testing and AI agent evaluation.
 *
 * Pure data-producing functions (no DB writes here). The seed orchestrator
 * (`seed-synthetic-behavior.js`) calls these and persists the results.
 *
 * Defaults match the Phase 1 plan:
 *   - 500 users
 *   - ~16 orders per user → ~8,000 orders
 *   - ~25 activity events per user → ~12,500 events
 */

const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

const FIRST_NAMES = ['Alex', 'Jamie', 'Taylor', 'Jordan', 'Casey', 'Morgan', 'Riley', 'Avery', 'Skyler', 'Quinn', 'Sam', 'Devon', 'Reese', 'Drew', 'Hayden'];
const LAST_NAMES = ['Chen', 'Johnson', 'Patel', 'Garcia', 'Kim', 'Brown', 'Nguyen', 'Lee', 'Wilson', 'Wang', 'Smith', 'Singh', 'Lopez', 'Yamamoto', 'Andersson'];
const AGE_RANGES = ['18-24', '25-34', '35-44', '45-54', '55+'];
const LANGS = ['English', 'Spanish', 'Chinese', 'Hindi', 'French'];
const CULTURAL = ['Christmas', 'Thanksgiving', 'Diwali', 'Lunar New Year', 'Easter', 'Halloween'];
const DIET_PREFS = ['organic', 'vegan', 'vegetarian', 'gluten-free', 'dairy-free', 'kosher', 'halal', 'low-sodium', 'sugar-free'];
const LOYALTY_TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum'];
const TIER_WEIGHTS = [50, 30, 15, 5]; // Bronze most common
const PAYMENT_METHODS = ['Credit Card', 'PayPal', 'Apple Pay', 'Debit Card'];

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[randInt(0, arr.length - 1)];
}

function pickWeighted(items, weights) {
  const total = weights.reduce((s, w) => s + w, 0);
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function pickSome(arr, min, max) {
  const count = randInt(min, Math.min(max, arr.length));
  const copy = [...arr];
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const idx = randInt(0, copy.length - 1);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

function generateUsers(count) {
  const users = [];
  // Pre-hashed default password (bcryptjs is slow; hash once)
  const hashedPassword = bcrypt.hashSync('password123', 8);

  for (let i = 0; i < count; i += 1) {
    const id = `user_synth_${String(i + 1).padStart(4, '0')}`;
    const firstName = pick(FIRST_NAMES);
    const lastName = pick(LAST_NAMES);
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${i}@hypermarket.test`;
    users.push({
      id,
      email,
      password: hashedPassword,
      name: `${firstName} ${lastName}`,
      phone: `+1-555-${String(randInt(1000, 9999))}`,
      age_range: pick(AGE_RANGES),
      preferred_language: pick(LANGS),
      cultural_interests: pickSome(CULTURAL, 0, 2),
      dietary_preferences: pickSome(DIET_PREFS, 0, 3),
      loyalty_tier: pickWeighted(LOYALTY_TIERS, TIER_WEIGHTS),
      loyalty_points: randInt(0, 5000),
    });
  }
  return users;
}

/**
 * Pick 1-8 products for an order, biased toward the user's dietary preferences.
 * @param {object} userProfile  - { dietary_preferences: string[] }
 * @param {Array}  products     - candidate products [{ id, price, tags, category }]
 */
function pickProductsForOrder(userProfile, products) {
  if (!products || products.length === 0) return [];
  const itemCount = randInt(1, 8);
  const userPrefs = userProfile?.dietary_preferences || [];

  // Score each product by how many user-preferred tags it has
  const scored = products.map((p) => {
    const matchCount = (p.tags || []).filter((t) => userPrefs.includes(t)).length;
    // Heavily bias toward matches: random in [0,1] + matchCount * 1.0
    const score = Math.random() + matchCount * 1.0;
    return { product: p, score };
  });
  scored.sort((a, b) => b.score - a.score);

  // Pick top items but with some randomness — sample from top 30%
  const candidatePool = scored.slice(0, Math.max(itemCount * 3, 10));
  const picked = pickSome(candidatePool, itemCount, itemCount);

  return picked.map((p) => ({
    product_id: p.product.id,
    name: p.product.name || 'Unknown',
    price: p.product.price || 0,
    quantity: randInt(1, 3),
  }));
}

function generateOrdersForUser(user, products, { days = 90, count = 16 } = {}) {
  const orders = [];
  const now = Date.now();
  for (let i = 0; i < count; i += 1) {
    const items = pickProductsForOrder(user, products);
    if (items.length === 0) continue;
    const subtotal = items.reduce((s, it) => s + it.price * it.quantity, 0);
    // Apply random discount 10% of the time
    const discount = Math.random() < 0.1 ? Number((subtotal * 0.1).toFixed(2)) : 0;
    const total = Number((subtotal - discount).toFixed(2));
    const daysAgo = randInt(0, days);
    const created = new Date(now - daysAgo * 24 * 60 * 60 * 1000);

    orders.push({
      id: `ord_${user.id}_${i}_${uuidv4().slice(0, 8)}`,
      user_id: user.id,
      status: daysAgo > 7 ? 'Delivered' : 'Processing',
      subtotal: Number(subtotal.toFixed(2)),
      discount,
      loyalty_points_earned: Math.floor(total),
      total,
      shipping_address: '123 Demo St, Synthetic City',
      payment_method: pick(PAYMENT_METHODS),
      created_at: created.toISOString().slice(0, 10),
      delivered_at: daysAgo > 7 ? new Date(created.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) : null,
      items,
    });
  }
  return orders;
}

function generateActivityForUser(user, products, { days = 90, count = 25 } = {}) {
  const events = [];
  if (!products || products.length === 0) return events;
  const now = Date.now();
  const types = ['view', 'view', 'view', 'cart_add', 'search']; // views most common
  for (let i = 0; i < count; i += 1) {
    const product = pick(products);
    const daysAgo = randInt(0, days);
    const ts = new Date(now - daysAgo * 24 * 60 * 60 * 1000);
    events.push({
      user_id: user.id,
      event: pick(types),
      product_id: product.id,
      category: product.category,
      timestamp: ts,
    });
  }
  return events;
}

function plan({ userCount = 500, ordersPerUser = 16, eventsPerUser = 25 } = {}) {
  return {
    users: userCount,
    totalOrders: userCount * ordersPerUser,
    totalEvents: userCount * eventsPerUser,
  };
}

module.exports = {
  generateUsers,
  pickProductsForOrder,
  generateOrdersForUser,
  generateActivityForUser,
  plan,
  // Exposed for advanced tweaking
  DIET_PREFS,
  LOYALTY_TIERS,
};
