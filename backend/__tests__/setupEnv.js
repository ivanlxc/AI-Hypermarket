// Test environment setup — runs before every test file.
// Sets NODE_ENV=test and overrides DB names so unit/integration tests
// never accidentally touch the dev databases.

process.env.NODE_ENV = 'test';

// Test database names — distinct from dev "hypermarket"
process.env.DB_NAME = process.env.DB_NAME_TEST || 'hypermarket_test';
process.env.MONGO_URI =
  process.env.MONGO_URI_TEST || 'mongodb://localhost:27017/hypermarket_test';

// Disable external service calls in tests by default; tests that need them
// can opt in by overriding these.
process.env.EMBEDDING_ENABLED = 'false';
process.env.TAG_EXTRACTION_ENABLED = 'false';
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || 'test-key-not-real';

// Quiet logs during tests
process.env.LOG_LEVEL = 'silent';
