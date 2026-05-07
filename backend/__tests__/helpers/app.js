/**
 * Test Express app builder.
 *
 * Usage in integration tests:
 *   const request = require('supertest');
 *   const { buildTestApp } = require('../helpers/app');
 *   const app = buildTestApp({ routes: { products: productsRouter } });
 *   await request(app).get('/api/products').expect(200);
 *
 * The test app does NOT call .listen() — supertest binds to an ephemeral port.
 */

const express = require('express');
const cors = require('cors');

/**
 * Builds a minimal Express app for testing specific routes.
 * @param {object} opts
 * @param {object} opts.routes  - Map of mount path → router (e.g. { '/api/products': router })
 * @param {Array<Function>} [opts.middleware] - Extra middleware to install
 */
function buildTestApp({ routes = {}, middleware = [] } = {}) {
  const app = express();
  app.use(express.json());
  app.use(cors());
  for (const mw of middleware) app.use(mw);
  for (const [mountPath, router] of Object.entries(routes)) {
    app.use(mountPath, router);
  }
  // Generic error handler so tests can assert on error responses
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    res.status(status).json({
      message: err.message || 'Internal Server Error',
      ...(err.details ? { details: err.details } : {}),
    });
  });
  return app;
}

module.exports = { buildTestApp };
