import { jest } from '@jest/globals';

// Global test setup
beforeAll(async () => {
  // Set test environment variables
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'error';
  process.env.DB_HOST = 'localhost';
  process.env.DB_PORT = '5432';
  process.env.DB_NAME = 'sovr_test';
  process.env.DB_USER = 'test';
  process.env.DB_PASSWORD = 'test';
  
  // Disable external network calls in tests
  jest.mock('axios');
  
  // Setup test database connection
  console.log('Setting up test environment...');
});

// Global test cleanup
afterAll(async () => {
  console.log('Cleaning up test environment...');
  // Close database connections
});

// Mock external services
jest.mock('ioredis', () => {
  return jest.fn().mockImplementation(() => ({
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
    disconnect: jest.fn(),
  }));
});

jest.mock('pg', () => {
  const mockPool = {
    connect: jest.fn(),
    query: jest.fn(),
    end: jest.fn(),
  };
  return {
    Pool: jest.fn(() => mockPool),
  };
});

jest.mock('web3', () => ({
  Web3: jest.fn().mockImplementation(() => ({
   .eth: {
      getBalance: jest.fn(),
      getBlockNumber: jest.fn(),
      sendTransaction: jest.fn(),
      contract: jest.fn(),
    },
  })),
}));

// Global test utilities
global.mockLogger = {
  info: jest.fn(),
  error: jest.fn(),
  warn: jest.fn(),
  debug: jest.fn(),
};

global.sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Custom matchers
expect.extend({
  toBeValidTx(received: any) {
    const pass = received && typeof received.hash === 'string' && received.hash.startsWith('0x');
    if (pass) {
      return {
        message: () => `expected ${received} not to be a valid transaction`,
        pass: true,
      };
    } else {
      return {
        message: () => `expected ${received} to be a valid transaction`,
        pass: false,
      };
    }
  },
});
