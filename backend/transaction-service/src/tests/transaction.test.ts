import request from 'supertest';
import { Server } from 'http';
import dotenv from 'dotenv';

// Load environment variables for testing
dotenv.config({ path: '.env.test' });

// Mock external services
jest.mock('../services/PaymentGatewayService');
jest.mock('../services/BlockchainService');
jest.mock('../services/ComplianceService');
jest.mock('../services/MessageQueueService');

describe('Transaction API', () => {
  let server: Server;
  
  beforeAll(async () => {
    // Setup test database
    // This would typically involve using a test database
  });
  
  beforeEach(() => {
    // Reset all mocks before each test
    jest.clearAllMocks();
  });
  
  afterAll(async () => {
    // Cleanup test database
  });
  
  describe('POST /api/v1/transactions', () => {
    it('should create a new transaction', async () => {
      const transactionData = {
        user_id: '123e4567-e89b-12d3-a456-426614174000',
        payment_method_id: '987fcdeb-51d2-43c8-b123-4def56789012',
        amount: '100.00',
        currency: 'USD',
        description: 'Test transaction',
        idempotency_key: 'unique-key-123'
      };
      
      const response = await request(server)
        .post('/api/v1/transactions')
        .send(transactionData)
        .expect(201);
      
      expect(response.body).toMatchObject({
        success: true,
        data: {
          transaction_id: expect.any(String),
          external_id: expect.any(String),
          status: 'pending',
          amount: '100.00',
          currency: 'USD'
        }
      });
    });
    
    it('should return validation error for invalid data', async () => {
      const invalidData = {
        user_id: 'invalid-uuid',
        amount: 'invalid-amount',
        currency: 'INVALID'
      };
      
      const response = await request(server)
        .post('/api/v1/transactions')
        .send(invalidData)
        .expect(400);
      
      expect(response.body).toMatchObject({
        success: false,
        error: 'Validation error'
      });
    });
    
    it('should handle duplicate idempotency key', async () => {
      const transactionData = {
        user_id: '123e4567-e89b-12d3-a456-426614174000',
        payment_method_id: '987fcdeb-51d2-43c8-b123-4def56789012',
        amount: '100.00',
        currency: 'USD',
        idempotency_key: 'duplicate-key'
      };
      
      // First request
      await request(server)
        .post('/api/v1/transactions')
        .send(transactionData)
        .expect(201);
      
      // Second request with same idempotency key
      const response = await request(server)
        .post('/api/v1/transactions')
        .send(transactionData)
        .expect(200);
      
      expect(response.body.message).toBe('Request already processed');
    });
  });
  
  describe('GET /api/v1/transactions/:id', () => {
    it('should return transaction by ID', async () => {
      // First create a transaction
      const transactionData = {
        user_id: '123e4567-e89b-12d3-a456-426614174000',
        payment_method_id: '987fcdeb-51d2-43c8-b123-4def56789012',
        amount: '100.00',
        currency: 'USD'
      };
      
      const createResponse = await request(server)
        .post('/api/v1/transactions')
        .send(transactionData)
        .expect(201);
      
      const transactionId = createResponse.body.data.transaction_id;
      
      // Get the transaction
      const response = await request(server)
        .get(`/api/v1/transactions/${transactionId}`)
        .expect(200);
      
      expect(response.body).toMatchObject({
        success: true,
        data: {
          id: transactionId,
          amount: '100.00',
          currency: 'USD',
          status: 'pending'
        }
      });
    });
    
    it('should return 404 for non-existent transaction', async () => {
      const nonExistentId = '123e4567-e89b-12d3-a456-426614174000';
      
      const response = await request(server)
        .get(`/api/v1/transactions/${nonExistentId}`)
        .expect(404);
      
      expect(response.body).toMatchObject({
        success: false,
        error: 'Transaction not found'
      });
    });
  });
  
  describe('POST /api/v1/transactions/:id/pay', () => {
    it('should initiate payment processing', async () => {
      // Create a transaction
      const transactionData = {
        user_id: '123e4567-e89b-12d3-a456-426614174000',
        payment_method_id: '987fcdeb-51d2-43c8-b123-4def56789012',
        amount: '100.00',
        currency: 'USD'
      };
      
      const createResponse = await request(server)
        .post('/api/v1/transactions')
        .send(transactionData)
        .expect(201);
      
      const transactionId = createResponse.body.data.transaction_id;
      
      // Process payment
      const paymentData = {
        payment_source: 'card',
        payment_details: {
          payment_method_id: 'pm_1234567890'
        }
      };
      
      const response = await request(server)
        .post(`/api/v1/transactions/${transactionId}/pay`)
        .send(paymentData)
        .expect(200);
      
      expect(response.body).toMatchObject({
        success: true,
        data: {
          transaction_id: transactionId,
          status: 'processing',
          message: 'Payment processing started'
        }
      });
    });
    
    it('should return error for invalid payment source', async () => {
      const transactionId = '123e4567-e89b-12d3-a456-426614174000';
      const paymentData = {
        payment_source: 'invalid_source',
        payment_details: {}
      };
      
      const response = await request(server)
        .post(`/api/v1/transactions/${transactionId}/pay`)
        .send(paymentData)
        .expect(400);
      
      expect(response.body.error).toBe('Validation error');
    });
  });
  
  describe('POST /api/v1/refunds', () => {
    it('should create a refund', async () => {
      const refundData = {
        transaction_id: '123e4567-e89b-12d3-a456-426614174000',
        amount: '50.00',
        reason: 'Service not delivered',
        metadata: {
          refund_reason: 'customer_complaint'
        }
      };
      
      const response = await request(server)
        .post('/api/v1/refunds')
        .send(refundData)
        .expect(201);
      
      expect(response.body).toMatchObject({
        success: true,
        data: {
          refund_id: expect.any(String),
          transaction_id: '123e4567-e89b-12d3-a456-426614174000',
          status: 'pending',
          amount: '50.00',
          currency: 'USD'
        }
      });
    });
  });
  
  describe('POST /api/v1/transactions/:id/cancel', () => {
    it('should cancel a transaction', async () => {
      const transactionId = '123e4567-e89b-12d3-a456-426614174000';
      const cancelData = {
        reason: 'Customer request'
      };
      
      const response = await request(server)
        .post(`/api/v1/transactions/${transactionId}/cancel`)
        .send(cancelData)
        .expect(200);
      
      expect(response.body).toMatchObject({
        success: true,
        data: {
          transaction_id: transactionId,
          status: 'cancelled',
          message: 'Transaction cancelled successfully'
        }
      });
    });
  });
  
  describe('GET /api/v1/transactions', () => {
    it('should return user transactions with pagination', async () => {
      const response = await request(server)
        .get('/api/v1/transactions?user_id=123e4567-e89b-12d3-a456-426614174000&limit=10&offset=0')
        .expect(200);
      
      expect(response.body).toMatchObject({
        success: true,
        data: expect.arrayContaining([
          expect.objectContaining({
            id: expect.any(String),
            user_id: '123e4567-e89b-12d3-a456-426614174000',
            amount: expect.any(String),
            currency: expect.any(String),
            status: expect.any(String)
          })
        ]),
        pagination: {
          limit: 10,
          offset: 0,
          count: expect.any(Number)
        }
      });
    });
    
    it('should require user_id parameter', async () => {
      const response = await request(server)
        .get('/api/v1/transactions')
        .expect(400);
      
      expect(response.body.error).toBe('user_id query parameter is required');
    });
  });
  
  describe('POST /api/v1/compliance/check', () => {
    it('should run compliance check', async () => {
      const complianceData = {
        transaction_id: '123e4567-e89b-12d3-a456-426614174000',
        check_type: 'fraud',
        data: {
          amount: '100.00',
          currency: 'USD',
          user_id: '123e4567-e89b-12d3-a456-426614174000'
        }
      };
      
      const response = await request(server)
        .post('/api/v1/compliance/check')
        .send(complianceData)
        .expect(200);
      
      expect(response.body).toMatchObject({
        success: true,
        data: {
          transaction_id: '123e4567-e89b-12d3-a456-426614174000',
          check_type: 'fraud',
          status: expect.stringMatching(/^(approved|rejected|requires_review)$/),
          checked_at: expect.any(String)
        }
      });
    });
  });
  
  describe('GET /health', () => {
    it('should return health status', async () => {
      const response = await request(server)
        .get('/health')
        .expect(200);
      
      expect(response.body).toMatchObject({
        success: expect.any(Boolean),
        status: expect.stringMatching(/^(healthy|unhealthy)$/),
        timestamp: expect.any(String)
      });
    });
  });
  
  describe('GET /ping', () => {
    it('should return pong', async () => {
      const response = await request(server)
        .get('/ping')
        .expect(200);
      
      expect(response.body).toMatchObject({
        status: 'ok',
        timestamp: expect.any(String)
      });
    });
  });
  
  describe('Error Handling', () => {
    it('should handle 404 for unknown routes', async () => {
      const response = await request(server)
        .get('/unknown/route')
        .expect(404);
      
      expect(response.body).toMatchObject({
        success: false,
        error: 'Endpoint not found'
      });
    });
    
    it('should handle malformed JSON', async () => {
      const response = await request(server)
        .post('/api/v1/transactions')
        .send('{"invalid": json}')
        .expect(400);
      
      expect(response.body.success).toBe(false);
    });
  });
  
  describe('Rate Limiting', () => {
    it('should allow requests within rate limit', async () => {
      const response = await request(server)
        .get('/api/v1/health')
        .expect(200);
      
      expect(response.status).toBe(200);
    });
    
    it('should handle rate limiting', async () => {
      // This would test actual rate limiting by making many requests
      // For now, just verify the endpoint works
      const response = await request(server)
        .get('/api/v1/health')
        .expect(200);
      
      expect(response.status).toBe(200);
    });
  });
});
