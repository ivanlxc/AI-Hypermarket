/**
 * Integration test for ProductDetailPage stock display.
 *
 * Mocks the API client and AuthContext/CartContext, confirms that
 * the stock badge shows the right state and that the Add-to-Cart
 * button is disabled when out of stock.
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

// Mock API
jest.mock('../../services/api', () => ({
  productsAPI: {
    getById: jest.fn(),
  },
  recommendationsAPI: {
    getSimilar: jest.fn(() => Promise.resolve({ data: { similar: [] } })),
  },
  listsAPI: {
    getLists: jest.fn(() => Promise.resolve({ data: { lists: [] } })),
    addItem: jest.fn(),
  },
}));

// Mock contexts to keep test simple
jest.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));
jest.mock('../../context/CartContext', () => ({
  useCart: () => ({ addToCart: jest.fn() }),
}));

import ProductDetailPage from '../../pages/ProductDetailPage';
import { productsAPI } from '../../services/api';

const renderWithRoute = (productId) =>
  render(
    <MemoryRouter initialEntries={[`/products/${productId}`]}>
      <Routes>
        <Route path="/products/:id" element={<ProductDetailPage />} />
      </Routes>
    </MemoryRouter>
  );

const baseProduct = {
  id: 'prod_001',
  name: 'Test Product',
  brand: 'TestBrand',
  category: 'Bakery',
  price: 9.99,
  originalPrice: 9.99,
  rating: 4.5,
  reviewCount: 100,
  description: 'A test product.',
  emoji: '🍞',
  loyaltyPoints: 0,
  dietaryInfo: [],
};

describe('ProductDetailPage stock display', () => {
  it('shows In Stock badge when stock is plenty', async () => {
    productsAPI.getById.mockResolvedValueOnce({
      data: { product: { ...baseProduct, stock: 50 } },
    });
    renderWithRoute('prod_001');
    await waitFor(() => expect(screen.getByText('Test Product')).toBeInTheDocument());
    expect(screen.getByTestId('stock-badge')).toHaveAttribute('data-state', 'available');
    expect(screen.getByText(/in stock/i)).toBeInTheDocument();
  });

  it('shows Low Stock warning when stock is low', async () => {
    productsAPI.getById.mockResolvedValueOnce({
      data: { product: { ...baseProduct, stock: 3 } },
    });
    renderWithRoute('prod_001');
    await waitFor(() => expect(screen.getByText('Test Product')).toBeInTheDocument());
    expect(screen.getByTestId('stock-badge')).toHaveAttribute('data-state', 'low');
    expect(screen.getByText(/3 left/i)).toBeInTheDocument();
  });

  it('shows Out of Stock badge and disables add-to-cart when stock is 0', async () => {
    productsAPI.getById.mockResolvedValueOnce({
      data: { product: { ...baseProduct, stock: 0 } },
    });
    renderWithRoute('prod_001');
    await waitFor(() => expect(screen.getByText('Test Product')).toBeInTheDocument());
    expect(screen.getByTestId('stock-badge')).toHaveAttribute('data-state', 'out');
    const button = screen.getByRole('button', { name: /out of stock/i });
    expect(button).toBeDisabled();
  });
});
