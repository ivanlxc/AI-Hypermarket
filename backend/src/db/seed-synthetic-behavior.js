/**
 * Persists 500 synthetic users + 8K orders + 12.5K activity events.
 *
 * Depends on Phase 1.2 having completed (5K+ products in MongoDB).
 *
 * Usage:
 *   npm run seed:synthetic
 *   npm run seed:synthetic -- --users=200 --orders=10
 *   npm run seed:synthetic -- --reset
 */

require('dotenv').config();
const pgPool = require('./postgres');
const { connectMongo, getDb, client: mongoClient } = require('./mongo');
const inventoryRepo = require('../repositories/inventoryRepo');
const {
  generateUsers,
  generateOrdersForUser,
  generateActivityForUser,
} = require('../scripts/generateSyntheticBehavior');

function parseArgs(argv) {
  const args = { users: 500, ordersPerUser: 16, eventsPerUser: 25, reset: false };
  for (const a of argv) {
    if (a.startsWith('--users=')) args.users = parseInt(a.slice(8), 10);
    if (a.startsWith('--orders=')) args.ordersPerUser = parseInt(a.slice(9), 10);
    if (a.startsWith('--events=')) args.eventsPerUser = parseInt(a.slice(9), 10);
    if (a === '--reset') args.reset = true;
  }
  return args;
}

async function fetchProductCatalog() {
  const db = getDb();
  return db
    .collection('products')
    .find({}, { projection: { id: 1, name: 1, price: 1, category: 1, tags: 1, _id: 0 } })
    .toArray();
}

async function insertUsers(users) {
  const values = [];
  const placeholders = users.map((u, i) => {
    const base = i * 11;
    values.push(
      u.id,
      u.email,
      u.password,
      u.name,
      u.phone,
      u.age_range,
      u.preferred_language,
      u.cultural_interests,
      u.dietary_preferences,
      u.loyalty_tier,
      u.loyalty_points
    );
    return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11})`;
  });
  // Insert in batches
  const batchSize = 100;
  let inserted = 0;
  for (let i = 0; i < users.length; i += batchSize) {
    const batchUsers = users.slice(i, i + batchSize);
    const batchValues = [];
    const batchPlaceholders = batchUsers.map((u, idx) => {
      const base = idx * 11;
      batchValues.push(
        u.id, u.email, u.password, u.name, u.phone, u.age_range,
        u.preferred_language, u.cultural_interests, u.dietary_preferences,
        u.loyalty_tier, u.loyalty_points
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11})`;
    });
    await pgPool.query(
      `INSERT INTO users (id, email, password, name, phone, age_range, preferred_language, cultural_interests, dietary_preferences, loyalty_tier, loyalty_points)
       VALUES ${batchPlaceholders.join(',')}
       ON CONFLICT (id) DO NOTHING`,
      batchValues
    );
    inserted += batchUsers.length;
  }
  return inserted;
}

async function insertOrders(orders) {
  if (orders.length === 0) return 0;
  // Insert orders + items in batches per user
  let totalOrders = 0;
  let totalItems = 0;
  const batchSize = 50;
  for (let i = 0; i < orders.length; i += batchSize) {
    const batch = orders.slice(i, i + batchSize);
    // Orders
    const orderValues = [];
    const orderPlaceholders = batch.map((o, idx) => {
      const base = idx * 10;
      orderValues.push(
        o.id, o.user_id, o.status, o.subtotal, o.discount,
        o.loyalty_points_earned, o.total, o.shipping_address,
        o.payment_method, o.created_at
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10})`;
    });
    await pgPool.query(
      `INSERT INTO orders (id, user_id, status, subtotal, discount, loyalty_points_earned, total, shipping_address, payment_method, created_at)
       VALUES ${orderPlaceholders.join(',')}
       ON CONFLICT (id) DO NOTHING`,
      orderValues
    );
    totalOrders += batch.length;

    // Order items
    const allItems = batch.flatMap((o) =>
      o.items.map((it) => ({ ...it, order_id: o.id }))
    );
    if (allItems.length > 0) {
      const itemValues = [];
      const itemPlaceholders = allItems.map((it, idx) => {
        const base = idx * 5;
        itemValues.push(it.order_id, it.product_id, it.name, it.quantity, it.price);
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`;
      });
      await pgPool.query(
        `INSERT INTO order_items (order_id, product_id, name, quantity, price)
         VALUES ${itemPlaceholders.join(',')}`,
        itemValues
      );
      totalItems += allItems.length;
    }
  }
  return { orders: totalOrders, items: totalItems };
}

async function insertActivityEvents(events) {
  if (events.length === 0) return 0;
  const db = getDb();
  const col = db.collection('user_activity_logs');
  await col.insertMany(events, { ordered: false });
  return events.length;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  // eslint-disable-next-line no-console
  console.log(`Seeding ${args.users} synthetic users, ${args.ordersPerUser} orders/user, ${args.eventsPerUser} events/user`);

  await connectMongo();
  const products = await fetchProductCatalog();
  // eslint-disable-next-line no-console
  console.log(`Found ${products.length} products to draw from.`);
  if (products.length === 0) {
    throw new Error('No products in MongoDB. Run `npm run seed:products` first.');
  }

  if (args.reset) {
    // eslint-disable-next-line no-console
    console.log('Clearing previous synthetic users + their orders...');
    await pgPool.query(`DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id LIKE 'user_synth_%')`);
    await pgPool.query(`DELETE FROM orders WHERE user_id LIKE 'user_synth_%'`);
    await pgPool.query(`DELETE FROM users WHERE id LIKE 'user_synth_%'`);
    await getDb().collection('user_activity_logs').deleteMany({ user_id: /^user_synth_/ });
  }

  const start = Date.now();
  const users = generateUsers(args.users);
  // eslint-disable-next-line no-console
  console.log(`Generated ${users.length} users.`);

  const insertedUsers = await insertUsers(users);
  // eslint-disable-next-line no-console
  console.log(`  Inserted ${insertedUsers} users (PG).`);

  // Generate + insert orders + events in batches per user
  let allOrders = [];
  let allEvents = [];
  for (const user of users) {
    allOrders.push(...generateOrdersForUser(user, products, { count: args.ordersPerUser }));
    allEvents.push(...generateActivityForUser(user, products, { count: args.eventsPerUser }));
  }

  const orderResult = await insertOrders(allOrders);
  // eslint-disable-next-line no-console
  console.log(`  Inserted ${orderResult.orders} orders, ${orderResult.items} items (PG).`);

  const eventCount = await insertActivityEvents(allEvents);
  // eslint-disable-next-line no-console
  console.log(`  Inserted ${eventCount} activity events (Mongo).`);

  // eslint-disable-next-line no-console
  console.log(`✓ Synthetic seed complete in ${((Date.now() - start) / 1000).toFixed(1)}s`);
}

if (require.main === module) {
  main()
    .then(async () => {
      await mongoClient.close();
      await pgPool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      // eslint-disable-next-line no-console
      console.error('Seed failed:', err);
      try {
        await mongoClient.close();
        await pgPool.end();
      } catch (_) { /* ignore */ }
      process.exit(1);
    });
}

module.exports = { fetchProductCatalog, insertUsers, insertOrders, insertActivityEvents, parseArgs };
