/**
 * Inventory repository — thin wrapper around the inventory table.
 *
 * All atomic methods rely on SQL WHERE constraints to prevent races.
 * Phase 6 will layer Redis distributed locks on top for cross-request
 * locking semantics.
 *
 * The first argument to every function is a `pg` Pool / Client. This
 * lets tests pass in a per-suite pool, and callers can pass a transaction
 * client when running multi-step operations.
 */

const DEFAULT_LOW_STOCK_THRESHOLD = 10;

async function upsert(pg, { product_id, stock = 0, reserved = 0, low_stock_threshold = DEFAULT_LOW_STOCK_THRESHOLD }) {
  await pg.query(
    `
    INSERT INTO inventory (product_id, stock, reserved, low_stock_threshold, updated_at)
    VALUES ($1, $2, $3, $4, NOW())
    ON CONFLICT (product_id) DO UPDATE SET
      stock = EXCLUDED.stock,
      reserved = EXCLUDED.reserved,
      low_stock_threshold = EXCLUDED.low_stock_threshold,
      updated_at = NOW()
    `,
    [product_id, stock, reserved, low_stock_threshold]
  );
}

async function bulkUpsert(pg, rows) {
  if (!rows.length) return;
  const values = [];
  const placeholders = rows.map((r, i) => {
    const base = i * 4;
    values.push(
      r.product_id,
      r.stock ?? 0,
      r.reserved ?? 0,
      r.low_stock_threshold ?? DEFAULT_LOW_STOCK_THRESHOLD
    );
    return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, NOW())`;
  });
  const sql = `
    INSERT INTO inventory (product_id, stock, reserved, low_stock_threshold, updated_at)
    VALUES ${placeholders.join(',')}
    ON CONFLICT (product_id) DO UPDATE SET
      stock = EXCLUDED.stock,
      reserved = EXCLUDED.reserved,
      low_stock_threshold = EXCLUDED.low_stock_threshold,
      updated_at = NOW()
  `;
  await pg.query(sql, values);
}

async function findByProductId(pg, productId) {
  const { rows } = await pg.query(
    `SELECT product_id, stock, reserved, low_stock_threshold, updated_at
     FROM inventory WHERE product_id = $1`,
    [productId]
  );
  return rows[0] || null;
}

/**
 * Atomically reserve `quantity` units. Returns true if reservation
 * succeeded, false if there wasn't enough available stock.
 *
 * The WHERE clause `(stock - reserved) >= $2` prevents overselling
 * under concurrent updates: only one transaction can win the row lock
 * at a time, and the WHERE re-evaluates with current values.
 */
async function atomicallyReserve(pg, productId, quantity) {
  const { rowCount } = await pg.query(
    `UPDATE inventory
       SET reserved = reserved + $2, updated_at = NOW()
     WHERE product_id = $1
       AND (stock - reserved) >= $2`,
    [productId, quantity]
  );
  return rowCount === 1;
}

/**
 * Atomically finalize a purchase: decrement both stock and reserved.
 * Returns true if successful, false if reserved < quantity.
 */
async function atomicallyFinalize(pg, productId, quantity) {
  const { rowCount } = await pg.query(
    `UPDATE inventory
       SET stock = stock - $2, reserved = reserved - $2, updated_at = NOW()
     WHERE product_id = $1
       AND reserved >= $2
       AND stock >= $2`,
    [productId, quantity]
  );
  return rowCount === 1;
}

/**
 * Atomically release a reservation without affecting stock.
 * Used when a checkout is abandoned or cancelled.
 * Clamps at 0 to handle release-more-than-reserved gracefully.
 */
async function atomicallyRelease(pg, productId, quantity) {
  const { rowCount } = await pg.query(
    `UPDATE inventory
       SET reserved = GREATEST(0, reserved - $2), updated_at = NOW()
     WHERE product_id = $1`,
    [productId, quantity]
  );
  return rowCount === 1;
}

/**
 * Find products whose available stock (stock - reserved) is at or
 * below their threshold. Used by admin dashboard for restock alerts.
 */
async function findLowStock(pg) {
  const { rows } = await pg.query(
    `SELECT product_id, stock, reserved, low_stock_threshold
     FROM inventory
     WHERE (stock - reserved) <= low_stock_threshold
     ORDER BY (stock - reserved) ASC`
  );
  return rows;
}

module.exports = {
  upsert,
  bulkUpsert,
  findByProductId,
  atomicallyReserve,
  atomicallyFinalize,
  atomicallyRelease,
  findLowStock,
};
