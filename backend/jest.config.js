module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.js'],
  // setupFiles runs before the test framework loads — used here to set NODE_ENV=test
  // and override DB names so tests never touch the dev databases.
  setupFiles: ['<rootDir>/__tests__/setupEnv.js'],
  testPathIgnorePatterns: ['/node_modules/', '/__tests__/fixtures/', '/__tests__/helpers/'],
  collectCoverageFrom: [
    'src/**/*.js',
    '!src/db/seed*.js',
    '!src/db/mongo-seed.js',
    '!src/scripts/**',
    '!src/app.js',
  ],
  coverageThreshold: {
    'src/services/': {
      branches: 80,
      functions: 90,
      lines: 90,
      statements: 90,
    },
  },
  // Force serial test execution to avoid DB conflicts
  maxWorkers: 1,
};
