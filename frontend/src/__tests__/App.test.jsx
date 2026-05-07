/**
 * Smoke test — confirms the app shell renders without throwing.
 * If this test passes, RTL + Jest are correctly wired and React rendering works.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';

// Mock axios for any API calls triggered during initial render (HomePage etc.)
jest.mock('axios', () => ({
  __esModule: true,
  default: {
    create: () => ({
      get: jest.fn().mockResolvedValue({ data: [] }),
      post: jest.fn().mockResolvedValue({ data: {} }),
      put: jest.fn().mockResolvedValue({ data: {} }),
      delete: jest.fn().mockResolvedValue({ data: {} }),
      interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
    }),
    get: jest.fn().mockResolvedValue({ data: [] }),
    post: jest.fn().mockResolvedValue({ data: {} }),
  },
}));

// Mock all page components to keep this a true shell smoke test —
// we only verify the App boots, not that every page renders correctly.
jest.mock('../pages/HomePage', () => () => <div data-testid="home-page">Home</div>);
jest.mock('../pages/LoginPage', () => () => <div>Login</div>);
jest.mock('../pages/RegisterPage', () => () => <div>Register</div>);
jest.mock('../pages/ProductDetailPage', () => () => <div>Product</div>);
jest.mock('../pages/CartPage', () => () => <div>Cart</div>);
jest.mock('../pages/CheckoutPage', () => () => <div>Checkout</div>);
jest.mock('../pages/AccountPage', () => () => <div>Account</div>);
jest.mock('../pages/FestivalSpecialsPage', () => () => <div>Festival</div>);
jest.mock('../pages/AIRecommendationsPage', () => () => <div>Recos</div>);
jest.mock('../pages/MyListsPage', () => () => <div>Lists</div>);
jest.mock('../pages/SearchResultsPage', () => () => <div>Search</div>);
jest.mock('../pages/OrderConfirmationPage', () => () => <div>Confirmation</div>);

// Layout includes ChatBot which makes API calls — stub it out for the smoke test.
jest.mock('../components/layout/Layout', () => {
  const { Outlet } = require('react-router-dom');
  return () => (
    <div data-testid="layout">
      <Outlet />
    </div>
  );
});

import App from '../App';

describe('App shell', () => {
  it('renders without crashing on the index route', () => {
    render(<App />);
    expect(screen.getByTestId('home-page')).toBeInTheDocument();
  });
});
