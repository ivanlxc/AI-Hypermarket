/**
 * Test database lifecycle helpers.
 *
 * Integration tests (anything touching real PG or Mongo) should call
 * `setupTestDatabases()` in beforeAll and `teardownTestDatabases()` in afterAll.
 *
 * Pure unit tests (logic in src/services, src/scripts) do NOT need this —
 * they rely on setupEnv.js for env vars only.
 */

const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { MongoClient } = require('mongodb');

let pgPool = null;
let mongoClient = null;
let mongoDb = null;

/**
 * Create the test PG database if it doesn't exist (admin connection),
 * then connect a pool to it and apply the schema.
 */
async function setupTestPostgres() {
  const adminConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    database: 'postgres', // admin DB
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  };

  const adminPool = new Pool(adminConfig);
  const dbName = process.env.DB_NAME || 'hypermarket_test';

  try {
    // Drop & recreate test DB for a clean slate
    await adminPool.query(
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
      [dbName]
    );
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.query(`CREATE DATABASE ${dbName}`);
  } finally {
    await adminPool.end();
  }

  // Connect to test DB and apply schema
  pgPool = new Pool({
    ...adminConfig,
    database: dbName,
  });

  const schemaPath = path.join(__dirname, '..', '..', 'src', 'db', 'schema.sql');
  if (fs.existsSync(schemaPath)) {
    const schema = fs.readFileSync(schemaPath, 'utf8');
    await pgPool.query(schema);
  }

  return pgPool;
}

async function setupTestMongo() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/hypermarket_test';
  mongoClient = new MongoClient(uri, { family: 4 });
  await mongoClient.connect();
  mongoDb = mongoClient.db();
  // Drop all collections for a clean slate
  const collections = await mongoDb.listCollections().toArray();
  for (const c of collections) {
    await mongoDb.collection(c.name).drop().catch(() => {});
  }
  return mongoDb;
}

async function setupTestDatabases() {
  const pg = await setupTestPostgres();
  const mongo = await setupTestMongo();
  return { pg, mongo };
}

async function teardownTestDatabases() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (mongoClient) {
    await mongoClient.close();
    mongoClient = null;
    mongoDb = null;
  }
}

/**
 * Truncate all tables in PG and drop all docs in Mongo (faster than
 * full setup; use between tests within the same file).
 */
async function resetTestData() {
  if (pgPool) {
    const { rows } = await pgPool.query(`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename NOT LIKE 'pg_%'
    `);
    for (const r of rows) {
      await pgPool.query(`TRUNCATE TABLE ${r.tablename} RESTART IDENTITY CASCADE`);
    }
  }
  if (mongoDb) {
    const collections = await mongoDb.listCollections().toArray();
    for (const c of collections) {
      await mongoDb.collection(c.name).deleteMany({});
    }
  }
}

function getTestPgPool() {
  if (!pgPool) throw new Error('Test PG not initialized. Call setupTestDatabases() first.');
  return pgPool;
}

function getTestMongoDb() {
  if (!mongoDb) throw new Error('Test Mongo not initialized. Call setupTestDatabases() first.');
  return mongoDb;
}

module.exports = {
  setupTestDatabases,
  teardownTestDatabases,
  resetTestData,
  getTestPgPool,
  getTestMongoDb,
};
