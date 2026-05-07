/**
 * Seeds the catalog with ~5,000 products from Open Food Facts.
 *
 * For each of our 13 categories, fetches up to ~400 products from OFF,
 * normalizes them, augments with in-store location and festival tags,
 * writes to MongoDB `products` collection, and creates matching
 * inventory rows in PostgreSQL.
 *
 * Usage:
 *   npm run seed:products
 *   npm run seed:products -- --limit=200    # 200 per category (smaller dataset)
 *   npm run seed:products -- --reset        # drop existing products first
 */

require('dotenv').config();
const axios = require('axios');
const { connectMongo, getDb, client: mongoClient } = require('./mongo');
const pgPool = require('./postgres');
const inventoryRepo = require('../repositories/inventoryRepo');
const {
  CATEGORY_QUERIES,
  fetchByCategory,
} = require('../scripts/fetchOpenFoodFacts');
const { augment } = require('../scripts/augmentProduct');
const { generateBatch: generateSyntheticBatch } = require('../scripts/generateSyntheticProducts');

function parseArgs(argv) {
  const args = { limit: 400, reset: false };
  for (const a of argv) {
    if (a.startsWith('--limit=')) args.limit = parseInt(a.slice(8), 10) || 400;
    if (a === '--reset') args.reset = true;
  }
  return args;
}

async function fetchAllCategories(httpClient, perCategory, { allowSynthetic = true } = {}) {
  const all = [];
  for (const [ourCategory, offTags] of Object.entries(CATEGORY_QUERIES)) {
    let categoryProducts = [];
    // Try each OFF tag for the category until we have enough
    for (const offTag of offTags) {
      if (categoryProducts.length >= perCategory) break;
      const need = perCategory - categoryProducts.length;
      const products = await fetchByCategory(httpClient, offTag, ourCategory, need);
      categoryProducts.push(...products);
      // eslint-disable-next-line no-console
      console.log(`  [${ourCategory}] +${products.length} from "${offTag}" (total ${categoryProducts.length})`);
    }
    // Fallback: top up with synthetic products if OFF didn't return enough
    if (allowSynthetic && categoryProducts.length < perCategory) {
      const need = perCategory - categoryProducts.length;
      const synthetic = generateSyntheticBatch(ourCategory, need);
      categoryProducts.push(...synthetic);
      // eslint-disable-next-line no-console
      console.log(`  [${ourCategory}] +${synthetic.length} synthetic (total ${categoryProducts.length})`);
    }
    all.push(...categoryProducts);
  }
  return all;
}

async function writeMongoProducts(products) {
  const db = getDb();
  const col = db.collection('products');
  // Upsert by id to allow re-runs
  const ops = products.map((p) => ({
    updateOne: {
      filter: { id: p.id },
      update: { $set: p },
      upsert: true,
    },
  }));
  if (ops.length === 0) return { upserted: 0 };
  const result = await col.bulkWrite(ops, { ordered: false });
  return {
    upserted: (result.upsertedCount || 0) + (result.modifiedCount || 0),
  };
}

async function writeInventory(products) {
  const rows = products.map((p) => ({
    product_id: p.id,
    stock: 50 + Math.floor(Math.random() * 200), // 50-250 random initial stock
    reserved: 0,
    low_stock_threshold: 10,
  }));
  // Insert in batches of 500 to keep query size sane
  const batchSize = 500;
  let total = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    await inventoryRepo.bulkUpsert(pgPool, batch);
    total += batch.length;
  }
  return { upserted: total };
}

async function ensureMongoIndexes() {
  const db = getDb();
  const col = db.collection('products');
  // Check existing indexes
  const existing = await col.indexes();
  const indexKeys = new Set(existing.map((i) => JSON.stringify(i.key)));
  const hasIdIndex = existing.some((i) => i.key && i.key.id === 1);
  const hasTextIndex = existing.some((i) =>
    i.key && Object.values(i.key).includes('text')
  );

  if (!hasIdIndex) {
    await col.createIndex({ id: 1 }, { unique: true, name: 'id_unique_1' });
  }
  if (!indexKeys.has(JSON.stringify({ category: 1 }))) {
    await col.createIndex({ category: 1 });
  }
  if (!indexKeys.has(JSON.stringify({ tags: 1 }))) {
    await col.createIndex({ tags: 1 });
  }
  if (!indexKeys.has(JSON.stringify({ featured: 1 }))) {
    await col.createIndex({ featured: 1 });
  }
  if (!hasTextIndex) {
    await col.createIndex(
      { name: 'text', description: 'text', brand: 'text' },
      {
        weights: { name: 10, brand: 5, description: 1 },
        name: 'product_text_index',
      }
    );
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  // eslint-disable-next-line no-console
  console.log(`Seeding ~${args.limit * 13} products from Open Food Facts...`);
  // eslint-disable-next-line no-console
  console.log(`Reset existing: ${args.reset}`);

  await connectMongo();

  if (args.reset) {
    // eslint-disable-next-line no-console
    console.log('Dropping products collection...');
    await getDb().collection('products').deleteMany({});
    await pgPool.query('TRUNCATE inventory');
  }

  // OFF API can be slow/flaky; configure generous timeouts
  const httpClient = axios.create({
    timeout: 30000,
    headers: { 'User-Agent': 'AI-Hypermarket/1.0 (educational project)' },
  });

  const startTime = Date.now();
  const rawProducts = await fetchAllCategories(httpClient, args.limit);
  // eslint-disable-next-line no-console
  console.log(`Fetched ${rawProducts.length} products in ${((Date.now() - startTime) / 1000).toFixed(1)}s`);

  const augmented = rawProducts.map(augment);

  // eslint-disable-next-line no-console
  console.log(`Writing ${augmented.length} products to MongoDB...`);
  const mongoResult = await writeMongoProducts(augmented);
  // eslint-disable-next-line no-console
  console.log(`  Mongo upserted: ${mongoResult.upserted}`);

  // eslint-disable-next-line no-console
  console.log(`Writing inventory rows to PostgreSQL...`);
  const pgResult = await writeInventory(augmented);
  // eslint-disable-next-line no-console
  console.log(`  PG inventory upserted: ${pgResult.upserted}`);

  await ensureMongoIndexes();
  // eslint-disable-next-line no-console
  console.log(`✓ Seed complete in ${((Date.now() - startTime) / 1000).toFixed(1)}s`);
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
      } catch (_) {
        /* ignore */
      }
      process.exit(1);
    });
}

module.exports = { fetchAllCategories, writeMongoProducts, writeInventory, parseArgs };
