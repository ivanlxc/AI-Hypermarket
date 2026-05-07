/**
 * Sanity tests for the test infrastructure itself.
 *
 * Confirms:
 *  - NODE_ENV is set to 'test' so prod DBs are never touched
 *  - Test PG database can be created and connected
 *  - Test Mongo database can be connected
 *  - Schema is applied to test PG
 *  - Fixtures generate sensible data
 */

const {
  setupTestDatabases,
  teardownTestDatabases,
  getTestPgPool,
  getTestMongoDb,
  resetTestData,
} = require('./helpers/db');
const { makeProduct, makeUser, makeInventory } = require('./fixtures');

describe('test infrastructure', () => {
  beforeAll(async () => {
    await setupTestDatabases();
  });

  afterAll(async () => {
    await teardownTestDatabases();
  });

  describe('environment', () => {
    it('should have NODE_ENV=test', () => {
      expect(process.env.NODE_ENV).toBe('test');
    });

    it('should target hypermarket_test database (not production hypermarket)', () => {
      expect(process.env.DB_NAME).toMatch(/test/);
      expect(process.env.MONGO_URI).toMatch(/test/);
    });
  });

  describe('postgres test database', () => {
    it('should connect and run a trivial query', async () => {
      const pg = getTestPgPool();
      const { rows } = await pg.query('SELECT 1 AS ok');
      expect(rows[0].ok).toBe(1);
    });

    it('should have applied the schema (users table exists)', async () => {
      const pg = getTestPgPool();
      const { rows } = await pg.query(`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'users'
      `);
      expect(rows.length).toBe(1);
    });

    it('should be empty after resetTestData()', async () => {
      const pg = getTestPgPool();
      // Insert dummy row
      await pg.query(
        `INSERT INTO users (id, email, password, name) VALUES ('u_test', 'a@b.c', 'x', 'Test')`
      );
      const before = await pg.query('SELECT count(*) FROM users');
      expect(Number(before.rows[0].count)).toBeGreaterThan(0);

      await resetTestData();

      const after = await pg.query('SELECT count(*) FROM users');
      expect(Number(after.rows[0].count)).toBe(0);
    });
  });

  describe('mongo test database', () => {
    it('should connect and run a ping', async () => {
      const mongo = getTestMongoDb();
      const result = await mongo.command({ ping: 1 });
      expect(result.ok).toBe(1);
    });

    it('should target a test database name', () => {
      const mongo = getTestMongoDb();
      expect(mongo.databaseName).toMatch(/test/);
    });
  });

  describe('fixtures', () => {
    it('makeProduct returns an object with required fields', () => {
      const p = makeProduct();
      expect(p).toMatchObject({
        id: expect.stringMatching(/^prod_/),
        name: expect.any(String),
        category: expect.any(String),
        price: expect.any(Number),
        rating: expect.any(Number),
      });
      expect(p.price).toBeGreaterThan(0);
    });

    it('makeProduct accepts overrides', () => {
      const p = makeProduct({ price: 9.99, category: 'Bakery' });
      expect(p.price).toBe(9.99);
      expect(p.category).toBe('Bakery');
    });

    it('makeUser returns a user with role=customer by default', () => {
      const u = makeUser();
      expect(u.role).toBe('customer');
      expect(u.email).toMatch(/@/);
    });

    it('makeInventory has stock and reserved fields', () => {
      const inv = makeInventory({ product_id: 'prod_x', stock: 50 });
      expect(inv.stock).toBe(50);
      expect(inv.reserved).toBe(0);
    });
  });
});
