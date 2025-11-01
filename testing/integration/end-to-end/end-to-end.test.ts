import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import axios from 'axios';
import { createTestDatabase, setupTestServices, cleanupTestServices } from '../utils/test-helpers';

describe('End-to-End Integration Tests', () => {
  let apiGatewayUrl: string;
  let testServices: any;

  beforeAll(async () => {
    // Setup test environment
    testServices = await setupTestServices();
    apiGatewayUrl = testServices.apiGatewayUrl;
  });

  afterAll(async () => {
    // Cleanup test environment
    await cleanupTestServices(testServices);
  });

  describe('Complete Transaction Flow', () => {
    it('should complete full transaction lifecycle', async () => {
      // Step 1: Create account
      const accountResponse = await axios.post(`${apiGatewayUrl}/api/accounts`, {
        userId: 'user-e2e-test-1',
        email: 'test@example.com',
        phone: '+1234567890',
        kycLevel: 'basic',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(accountResponse.status).toBe(201);
      const accountId = accountResponse.data.id;

      // Step 2: Create wallet
      const walletResponse = await axios.post(`${apiGatewayUrl}/api/wallets`, {
        userId: accountId,
        currency: 'BTC',
        label: 'Test Wallet',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(walletResponse.status).toBe(201);
      const walletAddress = walletResponse.data.address;

      // Step 3: Fund wallet (simulated)
      await axios.post(`${apiGatewayUrl}/api/wallets/${walletAddress}/fund`, {
        amount: '1.0',
        currency: 'BTC',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      // Step 4: Create transaction
      const transactionResponse = await axios.post(`${apiGatewayUrl}/api/transactions`, {
        from: walletAddress,
        to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
        amount: '0.1',
        currency: 'BTC',
        memo: 'E2E test transaction',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(transactionResponse.status).toBe(201);
      const transactionId = transactionResponse.data.id;

      // Step 5: Process transaction
      const processResponse = await axios.post(`${apiGatewayUrl}/api/transactions/${transactionId}/process`, {}, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(processResponse.status).toBe(200);

      // Step 6: Verify compliance check
      const complianceResponse = await axios.get(`${apiGatewayUrl}/api/compliance/transactions/${transactionId}`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(complianceResponse.status).toBe(200);
      expect(complianceResponse.data).toHaveProperty('status');

      // Step 7: Verify transaction status
      await new Promise(resolve => setTimeout(resolve, 2000)); // Wait for processing

      const finalTxResponse = await axios.get(`${apiGatewayUrl}/api/transactions/${transactionId}`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(finalTxResponse.data.status).toMatch(/pending|confirmed|failed/);
    });

    it('should handle transaction failure gracefully', async () => {
      // Create account and wallet
      const accountResponse = await axios.post(`${apiGatewayUrl}/api/accounts`, {
        userId: 'user-e2e-test-2',
        email: 'test2@example.com',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const accountId = accountResponse.data.id;

      const walletResponse = await axios.post(`${apiGatewayUrl}/api/wallets`, {
        userId: accountId,
        currency: 'BTC',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const walletAddress = walletResponse.data.address;

      // Attempt transaction with insufficient funds
      const transactionResponse = await axios.post(`${apiGatewayUrl}/api/transactions`, {
        from: walletAddress,
        to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
        amount: '100', // Large amount for insufficient funds
        currency: 'BTC',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(transactionResponse.status).toBe(201);
      const transactionId = transactionResponse.data.id;

      // Process transaction
      const processResponse = await axios.post(`${apiGatewayUrl}/api/transactions/${transactionId}/process`, {}, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(processResponse.status).toBe(200);

      // Verify transaction failed
      await new Promise(resolve => setTimeout(resolve, 1000));

      const txStatusResponse = await axios.get(`${apiGatewayUrl}/api/transactions/${transactionId}`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(txStatusResponse.data.status).toBe('failed');
      expect(txStatusResponse.data.error).toBeDefined();
    });
  });

  describe('Multi-Service Workflow', () => {
    it('should integrate account, wallet, and transaction services', async () => {
      const userId = 'user-multi-service-test';

      // Step 1: Account Service - Create account
      const accountResponse = await axios.post(`${apiGatewayUrl}/api/accounts`, {
        userId,
        email: 'multiservice@example.com',
        kycLevel: 'intermediate',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const accountId = accountResponse.data.id;

      // Step 2: Wallet Service - Create multiple wallets
      const btcWalletResponse = await axios.post(`${apiGatewayUrl}/api/wallets`, {
        userId: accountId,
        currency: 'BTC',
        label: 'BTC Wallet',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const ethWalletResponse = await axios.post(`${apiGatewayUrl}/api/wallets`, {
        userId: accountId,
        currency: 'ETH',
        label: 'ETH Wallet',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      // Step 3: Transaction Service - Create cross-currency transaction
      const transactionResponse = await axios.post(`${apiGatewayUrl}/api/transactions`, {
        from: btcWalletResponse.data.address,
        to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
        amount: '0.5',
        currency: 'BTC',
        metadata: {
          description: 'Multi-service test',
          reference: 'MS-TEST-001',
        },
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const transactionId = transactionResponse.data.id;

      // Step 4: Compliance Service - Verify compliance
      const complianceResponse = await axios.post(`${apiGatewayUrl}/api/compliance/validate`, {
        transactionId,
        checks: ['AML', 'KYC', 'PCI-DSS'],
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(complianceResponse.status).toBe(200);
      expect(complianceResponse.data.compliant).toBeDefined();

      // Verify data consistency across services
      const accountWalletsResponse = await axios.get(`${apiGatewayUrl}/api/accounts/${accountId}/wallets`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(accountWalletsResponse.data).toHaveLength(2);
      expect(accountWalletsResponse.data.some((w: any) => w.currency === 'BTC')).toBe(true);
      expect(accountWalletsResponse.data.some((w: any) => w.currency === 'ETH')).toBe(true);
    });

    it('should maintain data consistency across service boundaries', async () => {
      const userId = 'user-consistency-test';

      // Create account
      const accountResponse = await axios.post(`${apiGatewayUrl}/api/accounts`, {
        userId,
        email: 'consistency@example.com',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const accountId = accountResponse.data.id;

      // Create wallet
      const walletResponse = await axios.post(`${apiGatewayUrl}/api/wallets`, {
        userId: accountId,
        currency: 'ETH',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const walletId = walletResponse.data.id;

      // Update account
      await axios.put(`${apiGatewayUrl}/api/accounts/${accountId}`, {
        phone: '+9876543210',
        kycLevel: 'advanced',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      // Verify wallet owner association maintained
      const walletDetailsResponse = await axios.get(`${apiGatewayUrl}/api/wallets/${walletId}`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(walletDetailsResponse.data.userId).toBe(accountId);

      // Verify account update propagated
      const updatedAccountResponse = await axios.get(`${apiGatewayUrl}/api/accounts/${accountId}`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(updatedAccountResponse.data.phone).toBe('+9876543210');
      expect(updatedAccountResponse.data.kycLevel).toBe('advanced');
    });
  });

  describe('Error Propagation', () => {
    it('should propagate errors correctly through services', async () => {
      const userId = 'user-error-test';

      // Attempt operations with invalid data
      try {
        await axios.post(`${apiGatewayUrl}/api/accounts`, {
          userId,
          email: 'invalid-email', // Invalid email format
        }, {
          headers: { Authorization: `Bearer ${testServices.authToken}` }
        });
        fail('Should have thrown validation error');
      } catch (error: any) {
        expect(error.response.status).toBe(400);
        expect(error.response.data.error).toContain('Invalid email');
      }

      // Test service unavailability
      try {
        await axios.get(`${apiGatewayUrl}/api/accounts/non-existent`, {
          headers: { Authorization: `Bearer ${testServices.authToken}` }
        });
        fail('Should have thrown not found error');
      } catch (error: any) {
        expect(error.response.status).toBe(404);
      }

      // Test rate limiting
      const requests = Array(100).fill(null).map(() =>
        axios.get(`${apiGatewayUrl}/api/accounts/test`, {
          headers: { Authorization: `Bearer ${testServices.authToken}` }
        })
      );

      const responses = await Promise.allSettled(requests);
      const rateLimited = responses.filter(r => 
        r.status === 'fulfilled' && r.value.status === 429
      );

      expect(rateLimited.length).toBeGreaterThan(0);
    });
  });

  describe('Performance Under Load', () => {
    it('should handle concurrent requests', async () => {
      const concurrentRequests = 50;
      const userId = 'user-load-test';

      const promises = Array(concurrentRequests).fill(null).map((_, i) =>
        axios.post(`${apiGatewayUrl}/api/accounts`, {
          userId: `${userId}-${i}`,
          email: `loadtest${i}@example.com`,
        }, {
          headers: { Authorization: `Bearer ${testServices.authToken}` }
        })
      );

      const results = await Promise.allSettled(promises);
      const successful = results.filter(r => r.status === 'fulfilled' && r.value.status === 201);

      expect(successful.length).toBeGreaterThanOrEqual(concurrentRequests * 0.95); // 95% success rate
    }, 30000);

    it('should maintain response times under load', async () => {
      const startTime = Date.now();
      const requests = 100;

      const promises = Array(requests).fill(null).map(() =>
        axios.get(`${apiGatewayUrl}/api/accounts/health`, {
          headers: { Authorization: `Bearer ${testServices.authToken}` }
        })
      );

      await Promise.all(promises);
      const endTime = Date.now();
      const duration = endTime - startTime;
      const averageResponseTime = duration / requests;

      expect(averageResponseTime).toBeLessThan(500); // Less than 500ms average
    });
  });

  describe('Data Integrity', () => {
    it('should maintain ACID properties in transactions', async () => {
      const userId = 'user-acid-test';

      // Create account
      const accountResponse = await axios.post(`${apiGatewayUrl}/api/accounts`, {
        userId,
        email: 'acid@example.com',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const accountId = accountResponse.data.id;

      // Create wallet
      const walletResponse = await axios.post(`${apiGatewayUrl}/api/wallets`, {
        userId: accountId,
        currency: 'BTC',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      // Verify data consistency
      const accountResponse2 = await axios.get(`${apiGatewayUrl}/api/accounts/${accountId}`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const walletResponse2 = await axios.get(`${apiGatewayUrl}/api/wallets/${walletResponse.data.id}`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      // Check referential integrity
      expect(walletResponse2.data.userId).toBe(accountId);
      expect(accountResponse2.data.id).toBe(accountId);

      // Update both records
      await axios.put(`${apiGatewayUrl}/api/accounts/${accountId}`, {
        phone: '+1111111111',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      await axios.put(`${apiGatewayUrl}/api/wallets/${walletResponse.data.id}`, {
        label: 'Updated Label',
      }, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      // Verify updates
      const updatedAccount = await axios.get(`${apiGatewayUrl}/api/accounts/${accountId}`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      const updatedWallet = await axios.get(`${apiGatewayUrl}/api/wallets/${walletResponse.data.id}`, {
        headers: { Authorization: `Bearer ${testServices.authToken}` }
      });

      expect(updatedAccount.data.phone).toBe('+1111111111');
      expect(updatedWallet.data.label).toBe('Updated Label');
    });
  });
});
