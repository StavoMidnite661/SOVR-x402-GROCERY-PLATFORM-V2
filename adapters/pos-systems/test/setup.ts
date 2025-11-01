/**
 * Test setup and utilities for POS adapter tests
 */

import dotenv from 'dotenv';

// Load test environment variables
dotenv.config({ path: '.env.test' });

// Mock console.log for tests
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn()
};

// Mock winston logger
jest.mock('winston', () => ({
  createLogger: jest.fn(() => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn()
  }))
}));

// Mock axios
jest.mock('axios');
const mockAxios = jest.requireMock('axios');

// Mock SerialPort for traditional POS tests
jest.mock('serialport', () => ({
  SerialPort: jest.fn().mockImplementation(() => ({
    write: jest.fn(),
    on: jest.fn(),
    close: jest.fn()
  }))
}));

// Mock net module for TCP connections
jest.mock('net', () => ({
  createConnection: jest.fn(() => ({
    write: jest.fn(),
    on: jest.fn(),
    end: jest.fn()
  }))
}));

// Setup global test timeout
jest.setTimeout(30000);

// Clean up after each test
afterEach(() => {
  jest.clearAllMocks();
});