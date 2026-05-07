/**
 * Inventory service — pure business logic for stock management.
 *
 * Operates on plain inventory state objects:
 *   { product_id, stock, reserved, low_stock_threshold }
 *
 * `stock` is the physical count.
 * `reserved` is the count locked by in-progress checkouts.
 * `available = stock - reserved` is what new orders can claim.
 *
 * All functions are pure: they never mutate inputs. They return new
 * state objects or throw on invalid operations. Persistence is the
 * caller's responsibility (see `repositories/inventoryRepo.js`).
 */

const DEFAULT_LOW_STOCK_THRESHOLD = 10;

class InsufficientStockError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InsufficientStockError';
    this.code = 'INSUFFICIENT_STOCK';
  }
}

class InvalidQuantityError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InvalidQuantityError';
    this.code = 'INVALID_QUANTITY';
  }
}

class ReservationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ReservationError';
    this.code = 'RESERVATION_ERROR';
  }
}

function assertPositiveQuantity(quantity) {
  if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0) {
    throw new InvalidQuantityError(`Invalid quantity: ${quantity}. Must be a positive number.`);
  }
}

function availableStock(state) {
  return Math.max(0, (state.stock ?? 0) - (state.reserved ?? 0));
}

function canFulfill(state, requestedQuantity) {
  if (typeof requestedQuantity !== 'number' || requestedQuantity <= 0) return false;
  return availableStock(state) >= requestedQuantity;
}

function reserve(state, quantity) {
  assertPositiveQuantity(quantity);
  if (!canFulfill(state, quantity)) {
    throw new InsufficientStockError(
      `Insufficient stock for product ${state.product_id}: requested ${quantity}, available ${availableStock(state)}`
    );
  }
  return {
    ...state,
    reserved: (state.reserved ?? 0) + quantity,
  };
}

function release(state, quantity) {
  assertPositiveQuantity(quantity);
  return {
    ...state,
    reserved: Math.max(0, (state.reserved ?? 0) - quantity),
  };
}

function finalize(state, quantity) {
  assertPositiveQuantity(quantity);
  if ((state.reserved ?? 0) < quantity) {
    throw new ReservationError(
      `Cannot finalize ${quantity} units; only ${state.reserved ?? 0} reserved for product ${state.product_id}`
    );
  }
  return {
    ...state,
    stock: state.stock - quantity,
    reserved: state.reserved - quantity,
  };
}

function isLowStock(state) {
  const threshold = state.low_stock_threshold ?? DEFAULT_LOW_STOCK_THRESHOLD;
  const available = availableStock(state);
  return available > 0 && available < threshold;
}

function isOutOfStock(state) {
  return availableStock(state) === 0;
}

module.exports = {
  availableStock,
  canFulfill,
  reserve,
  release,
  finalize,
  isLowStock,
  isOutOfStock,
  // Errors exposed for callers that want to discriminate
  InsufficientStockError,
  InvalidQuantityError,
  ReservationError,
};
