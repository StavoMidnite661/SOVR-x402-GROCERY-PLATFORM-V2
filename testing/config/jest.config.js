module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/..'],
  testMatch: [
    '**/__tests__/**/*.+(ts|tsx|js)',
    '**/*.(test|spec).+(ts|tsx|js)'
  ],
  transform: {
    '^.+\\.(ts|tsx)$': 'ts-jest'
  },
  collectCoverageFrom: [
    '../**/*.ts',
    '!../testing/**/*.ts',
    '!../node_modules/**/*',
    '!**/*.d.ts',
    '!../**/*.config.*',
    '!../**/node_modules/**/*',
    '!../**/coverage/**/*',
    '!../**/dist/**/*'
  ],
  coverageDirectory: '../reports/coverage',
  coverageReporters: [
    'text',
    'text-summary',
    'lcov',
    'html',
    'json-summary'
  ],
  coverageThreshold: {
    global: {
      branches: 85,
      functions: 85,
      lines: 85,
      statements: 85
    }
  },
  setupFilesAfterEnv: ['<rootDir>/setup.ts'],
  testTimeout: 60000,
  verbose: true,
  forceExit: true,
  clearMocks: true,
  restoreMocks: true,
  maxWorkers: '50%',
  projects: [
    {
      displayName: 'unit-tests',
      testMatch: ['<rootDir>/../unit/**/__tests__/**/*.(test|spec).+(ts|tsx|js)'],
      testTimeout: 30000
    },
    {
      displayName: 'integration-tests',
      testMatch: ['<rootDir>/../integration/**/__tests__/**/*.(test|spec).+(ts|tsx|js)'],
      testTimeout: 60000
    },
    {
      displayName: 'security-tests',
      testMatch: ['<rootDir>/../security/**/__tests__/**/*.(test|spec).+(ts|tsx|js)'],
      testTimeout: 30000
    },
    {
      displayName: 'compliance-tests',
      testMatch: ['<rootDir>/../compliance/**/__tests__/**/*.(test|spec).+(ts|tsx|js)'],
      testTimeout: 60000
    },
    {
      displayName: 'contract-tests',
      testMatch: ['<rootDir>/../contracts/**/__tests__/**/*.(test|spec).+(ts|tsx|js)'],
      testTimeout: 60000
    },
    {
      displayName: 'database-tests',
      testMatch: ['<rootDir>/../database/**/__tests__/**/*.(test|spec).+(ts|tsx|js)'],
      testTimeout: 60000
    }
  ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/../$1'
  }
};
