// Jest setup file — runs before each test in the frontend.
// Imports jest-dom for extra DOM-related matchers (toBeInTheDocument, etc.)
import '@testing-library/jest-dom';

// Default base URL for axios calls in tests; routes that need real
// network calls should mock axios per-test.
process.env.REACT_APP_API_URL = 'http://localhost:5001/api';

// Silence React Router future flag warnings during tests
const originalWarn = console.warn;
console.warn = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('React Router Future Flag')) return;
  originalWarn(...args);
};
