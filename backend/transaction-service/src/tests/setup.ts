import dotenv from 'dotenv';

// Load test environment variables
dotenv.config({ path: '.env.test' });

// Global test setup
beforeAll(async () => {
  // Setup test database
  // This would typically involve:
  // 1. Creating a test database
  // 2. Running migrations
  // 3. Setting up test data
  
  console.log('🧪 Setting up test environment...');
});

afterAll(async () => {
  // Cleanup test database
  // This would typically involve:
  // 1. Dropping test data
  // 2. Closing connections
  
  console.log('🧪 Cleaning up test environment...');
});

// Global test timeout
jest.setTimeout(30000);

// Mock external services for tests
beforeEach(() => {
  // Reset all mocks before each test
  jest.clearAllMocks();
});

// Custom matchers
expect.extend({
  toBeValidTransaction(received) {
    const pass = received &&
      typeof received.id === 'string' &&
      typeof received.amount === 'string' &&
      typeof received.currency === 'string' &&
      ['pending', 'processing', 'completed', 'failed', 'cancelled'].includes(received.status);
    
    if (pass) {
      return {
        message: () => `expected ${received} not to be a valid transaction`,
        pass: true
      };
    } else {
      return {
        message: () => `expected ${received} to be a valid transaction`,
        pass: false
      };
    }
  }
});
