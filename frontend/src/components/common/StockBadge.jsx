import React from 'react';

/**
 * Small badge showing stock status.
 *
 * States:
 *   - "available" — stock > threshold
 *   - "low"       — 0 < stock <= threshold
 *   - "out"       — stock <= 0
 *
 * Returns null when stock is undefined (caller didn't supply data).
 */
const STYLES = {
  base: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.4rem',
    padding: '0.3rem 0.7rem',
    borderRadius: 8,
    fontSize: '0.85rem',
    fontWeight: 600,
  },
  available: { background: '#e8f5e9', color: '#2e7d32', border: '1px solid #c8e6c9' },
  low: { background: '#fff8e1', color: '#f57f17', border: '1px solid #ffe082' },
  out: { background: '#ffebee', color: '#c62828', border: '1px solid #ffcdd2' },
};

const ICONS = {
  available: '●',
  low: '⚠',
  out: '✕',
};

const LABELS = {
  available: 'In Stock',
  low: (n) => `Low Stock — ${n} left`,
  out: 'Out of Stock',
};

export default function StockBadge({ stock, lowStockThreshold = 10 }) {
  if (stock === undefined || stock === null) return null;
  const safeStock = Math.max(0, stock);
  let state;
  let label;
  if (safeStock <= 0) {
    state = 'out';
    label = LABELS.out;
  } else if (safeStock <= lowStockThreshold) {
    state = 'low';
    label = LABELS.low(safeStock);
  } else {
    state = 'available';
    label = LABELS.available;
  }
  const style = { ...STYLES.base, ...STYLES[state] };
  return (
    <span style={style} data-testid="stock-badge" data-state={state}>
      <span aria-hidden="true">{ICONS[state]}</span>
      {label}
    </span>
  );
}
