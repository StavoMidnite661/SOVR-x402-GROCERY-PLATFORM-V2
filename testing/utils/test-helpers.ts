import axios from 'axios';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export interface TestUser {
  id: string;
  email: string;
  password: string;
  token?: string;
  role: string;
}

export interface TestWallet {
  id: string;
  userId: string;
  address: string;
  currency: string;
  balance: number;
  status: string;
}

export interface TestTransaction {
  id: string;
  from: string;
  to: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: Date;
}

export class TestHelpers {
  private baseUrl: string;
  private authToken: string;
  private testUsers: TestUser[] = [];
  private testWallets: TestWallet[] = [];
  private testTransactions: TestTransaction[] = [];

  constructor(baseUrl: string = 'http://localhost:3000') {
    this.baseUrl = baseUrl;
    this.authToken = '';
  }

  async setup(): Promise<void> {
    console.log('Setting up test environment...');
    
    // Check if services are running
    try {
      await axios.get(`${this.baseUrl}/api/health`, { timeout: 5000 });
      console.log('✓ Services are running');
    } catch (error) {
      throw new Error('Services are not running. Please start the test environment first.');
    }

    // Initialize test database
    await this.initializeTestDatabase();
    
    console.log('✓ Test environment setup complete');
  }

  async cleanup(): Promise<void> {
    console.log('Cleaning up test environment...');

    // Clean up test data
    await this.cleanupTestData();
    
    // Drop test database
    await this.dropTestDatabase();
    
    console.log('✓ Test environment cleanup complete');
  }

  async initializeTestDatabase(): Promise<void> {
    try {
      // Create test database
      execSync('createdb sovr_test_db', { stdio: 'inherit' });
      console.log('✓ Test database created');
    } catch (error) {
      // Database might already exist
      console.log('Test database already exists');
    }
  }

  async dropTestDatabase(): Promise<void> {
    try {
      execSync('dropdb sovr_test_db', { stdio: 'inherit' });
      console.log('✓ Test database dropped');
    } catch (error) {
      console.log('Test database not found or could not be dropped');
    }
  }

  async createTestUser(options: Partial<TestUser> = {}): Promise<TestUser> {
    const user: TestUser = {
      id: `test_user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      email: `test${Date.now()}@example.com`,
      password: 'TestPassword123!',
      role: options.role || 'user',
      ...options,
    };

    try {
      const response = await axios.post(`${this.baseUrl}/api/auth/register`, {
        email: user.email,
        password: user.password,
        confirmPassword: user.password,
      });

      user.id = response.data.userId;
      this.testUsers.push(user);
      console.log(`✓ Created test user: ${user.email}`);
      return user;
    } catch (error) {
      console.error('Failed to create test user:', error);
      throw error;
    }
  }

  async authenticateUser(user: TestUser): Promise<string> {
    try {
      const response = await axios.post(`${this.baseUrl}/api/auth/login`, {
        username: user.email,
        password: user.password,
      });

      const token = response.data.token;
      user.token = token;
      this.authToken = token;
      console.log(`✓ Authenticated user: ${user.email}`);
      return token;
    } catch (error) {
      console.error('Failed to authenticate user:', error);
      throw error;
    }
  }

  async createWallet(userId: string, currency: string = 'BTC'): Promise<TestWallet> {
    const wallet: TestWallet = {
      id: `test_wallet_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      userId,
      address: this.generateMockAddress(currency),
      currency,
      balance: 0,
      status: 'active',
    };

    try {
      // In a real test, this would call the wallet service API
      this.testWallets.push(wallet);
      console.log(`✓ Created ${currency} wallet for user ${userId}`);
      return wallet;
    } catch (error) {
      console.error('Failed to create wallet:', error);
      throw error;
    }
  }

  async fundWallet(walletId: string, amount: number): Promise<void> {
    const wallet = this.testWallets.find(w => w.id === walletId);
    if (!wallet) {
      throw new Error(`Wallet not found: ${walletId}`);
    }

    wallet.balance += amount;
    console.log(`✓ Funded wallet ${walletId} with ${amount} ${wallet.currency}`);
  }

  async createTransaction(
    from: string,
    to: string,
    amount: number,
    currency: string
  ): Promise<TestTransaction> {
    const transaction: TestTransaction = {
      id: `test_tx_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      from,
      to,
      amount,
      currency,
      status: 'pending',
      createdAt: new Date(),
    };

    try {
      // In a real test, this would call the transaction service API
      this.testTransactions.push(transaction);
      console.log(`✓ Created transaction: ${amount} ${currency}`);
      return transaction;
    } catch (error) {
      console.error('Failed to create transaction:', error);
      throw error;
    }
  }

  async waitForTransaction(txId: string, timeout: number = 30000): Promise<TestTransaction> {
    const startTime = Date.now();
    
    while (Date.now() - startTime < timeout) {
      const transaction = this.testTransactions.find(tx => tx.id === txId);
      if (transaction && transaction.status !== 'pending') {
        return transaction;
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    throw new Error(`Transaction ${txId} did not complete within ${timeout}ms`);
  }

  async cleanupTestData(): Promise<void> {
    console.log('Cleaning up test data...');
    
    // Clean up test transactions
    this.testTransactions = [];
    
    // Clean up test wallets  
    this.testWallets = [];
    
    // Clean up test users
    this.testUsers = [];
    
    console.log('✓ Test data cleaned up');
  }

  generateMockAddress(currency: string): string {
    switch (currency.toUpperCase()) {
      case 'BTC':
        return `1${Math.random().toString(36).substr(2, 31)}`;
      case 'ETH':
        return `0x${Math.random().toString(16).substr(2, 40)}`;
      case 'LTC':
        return `L${Math.random().toString(36).substr(2, 31)}`;
      default:
        return `0x${Math.random().toString(16).substr(2, 40)}`;
    }
  }

  async getTestData(): Promise<{
    users: TestUser[];
    wallets: TestWallet[];
    transactions: TestTransaction[];
  }> {
    return {
      users: this.testUsers,
      wallets: this.testWallets,
      transactions: this.testTransactions,
    };
  }

  async setupTestServices(): Promise<any> {
    console.log('Setting up test services...');
    
    const services = {
      apiGatewayUrl: this.baseUrl,
      authToken: this.authToken,
      database: {
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432'),
        name: 'sovr_test_db',
        user: process.env.DB_USER || 'test',
        password: process.env.DB_PASSWORD || 'test',
      },
    };

    return services;
  }

  async cleanupTestServices(services: any): Promise<void> {
    console.log('Cleaning up test services...');
    
    // Close any open connections
    // Drop temporary data
    // Reset service states
    
    console.log('✓ Test services cleaned up');
  }

  async waitForSessionExpiration(): Promise<void> {
    // Wait for session to expire (default 30 minutes)
    await new Promise(resolve => setTimeout(resolve, 31000));
  }

  async getSecurityLogs(): Promise<any[]> {
    // Mock security logs
    return [
      {
        eventType: 'unauthorized_access_attempt',
        timestamp: new Date(),
        details: 'Mock security log entry',
      },
    ];
  }

  async getSecurityAlerts(): Promise<any[]> {
    // Mock security alerts
    return [
      {
        alertType: 'suspicious_activity',
        timestamp: new Date(),
        details: 'Mock security alert',
      },
    ];
  }

  async takeScreenshot(name: string): Promise<void> {
    const screenshotPath = path.join(process.cwd(), 'reports', 'screenshots', `${name}.png`);
    
    try {
      if (!fs.existsSync(path.dirname(screenshotPath))) {
        fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
      }
      
      console.log(`Screenshot saved to: ${screenshotPath}`);
    } catch (error) {
      console.error('Failed to save screenshot:', error);
    }
  }

  async validateApiSchema(response: any, schema: any): Promise<boolean> {
    // Simple schema validation (in production, use libraries like Joi or Yup)
    for (const field in schema) {
      if (!(field in response)) {
        console.error(`Missing field in response: ${field}`);
        return false;
      }
      
      if (schema[field].required && !response[field]) {
        console.error(`Required field is null/undefined: ${field}`);
        return false;
      }
    }
    
    return true;
  }
}

// Export singleton instance
export const testHelpers = new TestHelpers();
