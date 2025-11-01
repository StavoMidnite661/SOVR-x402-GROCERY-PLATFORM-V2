import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import { apiGateway } from '../../../backend/api-gateway/src/app';

describe('API Gateway Unit Tests', () => {
  let app: express.Application;
  const mockRateLimit = jest.fn();
  const mockAuth = jest.fn();
  const mockLogger = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    app = apiGateway.app;
  });

  describe('Request Routing', () => {
    it('should route account requests to account service', async () => {
      const response = await request(app)
        .get('/api/accounts/test-account')
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should route transaction requests to transaction service', async () => {
      const response = await request(app)
        .get('/api/transactions/test-tx')
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should route wallet requests to wallet service', async () => {
      const response = await request(app)
        .get('/api/wallets/test-wallet')
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should route compliance requests to compliance service', async () => {
      const response = await request(app)
        .post('/api/compliance/validate')
        .send({ transactionId: 'test-tx' })
        .expect(200);

      expect(response.body).toBeDefined();
    });
  });

  describe('Authentication', () => {
    it('should reject requests without valid token', async () => {
      const response = await request(app)
        .get('/api/accounts/test-account')
        .expect(401);

      expect(response.body.error).toBe('Unauthorized');
    });

    it('should accept requests with valid token', async () => {
      const response = await request(app)
        .get('/api/accounts/test-account')
        .set('Authorization', 'Bearer valid-token')
        .expect(200);

      expect(response.body).toBeDefined();
    });

    it('should validate token format', async () => {
      const response = await request(app)
        .get('/api/accounts/test-account')
        .set('Authorization', 'InvalidFormat')
        .expect(401);

      expect(response.body.error).toBe('Invalid token format');
    });
  });

  describe('Rate Limiting', () => {
    it('should allow requests within rate limit', async () => {
      const requests = Array(10).fill(null).map(() =>
        request(app).get('/api/accounts/test-account')
      );

      const responses = await Promise.all(requests);
      expect(responses.filter(r => r.status === 200)).toHaveLength(10);
    });

    it('should block requests exceeding rate limit', async () => {
      const requests = Array(100).fill(null).map(() =>
        request(app).get('/api/accounts/test-account')
      );

      const responses = await Promise.all(requests);
      const rateLimited = responses.filter(r => r.status === 429);
      
      expect(rateLimited.length).toBeGreaterThan(0);
    });
  });

  describe('Request Validation', () => {
    it('should validate required fields in request body', async () => {
      const response = await request(app)
        .post('/api/transactions')
        .send({})
        .expect(400);

      expect(response.body.error).toContain('Validation failed');
    });

    it('should validate transaction amount format', async () => {
      const response = await request(app)
        .post('/api/transactions')
        .send({
          from: 'test-from',
          to: 'test-to',
          amount: 'invalid-amount'
        })
        .expect(400);

      expect(response.body.error).toContain('Invalid amount');
    });

    it('should validate wallet address format', async () => {
      const response = await request(app)
        .post('/api/wallets')
        .send({
          address: 'invalid-address',
          currency: 'BTC'
        })
        .expect(400);

      expect(response.body.error).toContain('Invalid wallet address');
    });
  });

  describe('Error Handling', () => {
    it('should handle service unavailability', async () => {
      const response = await request(app)
        .get('/api/accounts/unavailable-service')
        .expect(503);

      expect(response.body.error).toContain('Service unavailable');
    });

    it('should handle timeout errors', async () => {
      const response = await request(app)
        .get('/api/accounts/slow-service')
        .expect(504);

      expect(response.body.error).toContain('Gateway timeout');
    });

    it('should provide consistent error format', async () => {
      const response = await request(app)
        .get('/api/accounts/error-test')
        .expect(500);

      expect(response.body).toHaveProperty('error');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('requestId');
    });
  });

  describe('Response Caching', () => {
    it('should cache GET requests', async () => {
      const firstRequest = request(app).get('/api/accounts/test-cache');
      const secondRequest = request(app).get('/api/accounts/test-cache');

      const [firstResponse, secondResponse] = await Promise.all([
        firstRequest,
        secondRequest
      ]);

      expect(firstResponse.headers['x-cache']).toBeDefined();
      expect(secondResponse.headers['x-cache']).toBe('HIT');
    });

    it('should not cache POST requests', async () => {
      const response = await request(app)
        .post('/api/transactions')
        .send({ from: 'test', to: 'test', amount: 100 });

      expect(response.headers['x-cache']).toBeUndefined();
    });
  });

  describe('HTTPS Redirect', () => {
    it('should redirect HTTP to HTTPS in production', async () => {
      const oldEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';

      const response = await request(app)
        .get('/api/accounts/test')
        .expect(301);

      expect(response.headers.location).toStartWith('https://');

      process.env.NODE_ENV = oldEnv;
    });
  });

  describe('CORS Configuration', () => {
    it('should allow specified origins', async () => {
      const response = await request(app)
        .get('/api/accounts/test')
        .set('Origin', 'https://allowed-domain.com');

      expect(response.headers['access-control-allow-origin']).toBe('https://allowed-domain.com');
    });

    it('should block unauthorized origins', async () => {
      const response = await request(app)
        .get('/api/accounts/test')
        .set('Origin', 'https://unauthorized-domain.com');

      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('should handle OPTIONS requests', async () => {
      const response = await request(app)
        .options('/api/accounts/test')
        .expect(204);

      expect(response.headers['access-control-allow-methods']).toBeDefined();
      expect(response.headers['access-control-allow-headers']).toBeDefined();
    });
  });
});
