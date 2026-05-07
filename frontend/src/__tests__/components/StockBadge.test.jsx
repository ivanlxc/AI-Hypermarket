/**
 * Component test for the stock badge.
 *
 * Renders one of three states based on stock count:
 *   - "Out of Stock"      when stock <= 0
 *   - "Low Stock - X left" when 0 < stock <= threshold (default 10)
 *   - "In Stock"          when stock > threshold
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import StockBadge from '../../components/common/StockBadge';

describe('StockBadge', () => {
  it('renders "Out of Stock" when stock is 0', () => {
    render(<StockBadge stock={0} />);
    expect(screen.getByText(/out of stock/i)).toBeInTheDocument();
    expect(screen.getByTestId('stock-badge')).toHaveAttribute('data-state', 'out');
  });

  it('renders "Out of Stock" when stock is negative (clamped)', () => {
    render(<StockBadge stock={-5} />);
    expect(screen.getByText(/out of stock/i)).toBeInTheDocument();
  });

  it('renders "Low Stock" warning with count when stock < threshold', () => {
    render(<StockBadge stock={3} lowStockThreshold={10} />);
    expect(screen.getByText(/low stock/i)).toBeInTheDocument();
    expect(screen.getByText(/3 left/i)).toBeInTheDocument();
    expect(screen.getByTestId('stock-badge')).toHaveAttribute('data-state', 'low');
  });

  it('renders "In Stock" when stock is well above threshold', () => {
    render(<StockBadge stock={50} lowStockThreshold={10} />);
    expect(screen.getByText(/in stock/i)).toBeInTheDocument();
    expect(screen.getByTestId('stock-badge')).toHaveAttribute('data-state', 'available');
  });

  it('respects custom threshold', () => {
    render(<StockBadge stock={15} lowStockThreshold={20} />);
    expect(screen.getByText(/low stock/i)).toBeInTheDocument();
  });

  it('treats stock at exactly threshold as low', () => {
    render(<StockBadge stock={10} lowStockThreshold={10} />);
    expect(screen.getByText(/low stock/i)).toBeInTheDocument();
  });

  it('renders nothing when stock is undefined (no badge for unknown state)', () => {
    const { container } = render(<StockBadge />);
    expect(container.firstChild).toBeNull();
  });
});
