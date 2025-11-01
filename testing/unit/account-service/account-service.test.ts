import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { AccountService } from '../../../backend/account-service/src/services/account-service';
import { Database } from '../../../backend/account-service/src/database/db-connection';

describe('Account Service Unit Tests', () => {
  let accountService: AccountService;
  const mockDatabase = {
    query: jest.fn(),
    getAccount: jest.fn(),
    createAccount: jest.fn(),
    updateAccount: jest.fn(),
    deleteAccount: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    accountService = new AccountService(mockDatabase as any);
  });

  describe('Account Creation', () => {
    it('should create a valid account', async () => {
      const accountData = {
        userId: 'user-123',
        email: 'test@example.com',
        phone: '+1234567890',
        kycLevel: 'basic',
      };

      const createdAccount = {
        id: 'account-123',
        ...accountData,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockDatabase.createAccount.mockResolvedValue(createdAccount);

      const result = await accountService.createAccount(accountData);

      expect(result).toBeDefined();
      expect(result.id).toBe('account-123');
      expect(result.userId).toBe(accountData.userId);
      expect(mockDatabase.createAccount).toHaveBeenCalledWith(accountData);
    });

    it('should validate required fields', async () => {
      const invalidData = {
        email: 'test@example.com',
        // missing required userId
      };

      await expect(accountService.createAccount(invalidData))
        .rejects.toThrow('Missing required field: userId');
    });

    it('should validate email format', async () => {
      const invalidData = {
        userId: 'user-123',
        email: 'invalid-email',
      };

      await expect(accountService.createAccount(invalidData))
        .rejects.toThrow('Invalid email format');
    });

    it('should prevent duplicate accounts', async () => {
      const accountData = {
        userId: 'user-123',
        email: 'test@example.com',
      };

      mockDatabase.getAccount.mockResolvedValue({ id: 'existing-account' });

      await expect(accountService.createAccount(accountData))
        .rejects.toThrow('Account already exists');
    });
  });

  describe('Account Retrieval', () => {
    it('should get account by ID', async () => {
      const accountId = 'account-123';
      const mockAccount = {
        id: accountId,
        userId: 'user-123',
        email: 'test@example.com',
        createdAt: new Date(),
      };

      mockDatabase.getAccount.mockResolvedValue(mockAccount);

      const result = await accountService.getAccount(accountId);

      expect(result).toBeDefined();
      expect(result.id).toBe(accountId);
      expect(mockDatabase.getAccount).toHaveBeenCalledWith(accountId);
    });

    it('should return null for non-existent account', async () => {
      const accountId = 'non-existent';
      mockDatabase.getAccount.mockResolvedValue(null);

      const result = await accountService.getAccount(accountId);

      expect(result).toBeNull();
    });

    it('should get accounts by user ID', async () => {
      const userId = 'user-123';
      const mockAccounts = [
        { id: 'account-1', userId },
        { id: 'account-2', userId },
      ];

      mockDatabase.query.mockResolvedValue({ rows: mockAccounts });

      const result = await accountService.getAccountsByUserId(userId);

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('account-1');
      expect(result[1].id).toBe('account-2');
    });
  });

  describe('Account Updates', () => {
    it('should update account information', async () => {
      const accountId = 'account-123';
      const updateData = {
        phone: '+9876543210',
        kycLevel: 'advanced',
      };

      const updatedAccount = {
        id: accountId,
        userId: 'user-123',
        email: 'test@example.com',
        phone: '+9876543210',
        kycLevel: 'advanced',
        updatedAt: new Date(),
      };

      mockDatabase.getAccount.mockResolvedValue({ id: accountId });
      mockDatabase.updateAccount.mockResolvedValue(updatedAccount);

      const result = await accountService.updateAccount(accountId, updateData);

      expect(result.phone).toBe(updateData.phone);
      expect(result.kycLevel).toBe(updateData.kycLevel);
      expect(mockDatabase.updateAccount).toHaveBeenCalledWith(accountId, updateData);
    });

    it('should prevent updates to non-existent account', async () => {
      const accountId = 'non-existent';
      const updateData = { phone: '+1234567890' };

      mockDatabase.getAccount.mockResolvedValue(null);

      await expect(accountService.updateAccount(accountId, updateData))
        .rejects.toThrow('Account not found');
    });

    it('should validate update data', async () => {
      const accountId = 'account-123';
      const invalidData = {
        email: 'invalid-email',
      };

      mockDatabase.getAccount.mockResolvedValue({ id: accountId });

      await expect(accountService.updateAccount(accountId, invalidData))
        .rejects.toThrow('Invalid email format');
    });
  });

  describe('Account Deletion', () => {
    it('should soft delete account', async () => {
      const accountId = 'account-123';
      const mockAccount = { id: accountId, deletedAt: null };

      mockDatabase.getAccount.mockResolvedValue(mockAccount);
      mockDatabase.updateAccount.mockResolvedValue({ ...mockAccount, deletedAt: new Date() });

      await accountService.deleteAccount(accountId);

      expect(mockDatabase.updateAccount).toHaveBeenCalledWith(
        accountId,
        expect.objectContaining({ deletedAt: expect.any(Date) })
      );
    });

    it('should prevent deletion of non-existent account', async () => {
      const accountId = 'non-existent';
      mockDatabase.getAccount.mockResolvedValue(null);

      await expect(accountService.deleteAccount(accountId))
        .rejects.toThrow('Account not found');
    });
  });

  describe('KYC Compliance', () => {
    it('should validate KYC levels', async () => {
      const validLevels = ['basic', 'intermediate', 'advanced'];
      
      for (const level of validLevels) {
        const isValid = await accountService.validateKYCLevel(level);
        expect(isValid).toBe(true);
      }
    });

    it('should reject invalid KYC levels', async () => {
      const isValid = await accountService.validateKYCLevel('invalid');
      expect(isValid).toBe(false);
    });

    it('should update KYC level', async () => {
      const accountId = 'account-123';
      const kycLevel = 'advanced';
      const mockAccount = { id: accountId, kycLevel: 'basic' };

      mockDatabase.getAccount.mockResolvedValue(mockAccount);
      mockDatabase.updateAccount.mockResolvedValue({ ...mockAccount, kycLevel });

      const result = await accountService.updateKYCLevel(accountId, kycLevel);

      expect(result.kycLevel).toBe(kycLevel);
    });
  });

  describe('Account Status Management', () => {
    it('should activate account', async () => {
      const accountId = 'account-123';
      const mockAccount = { id: accountId, status: 'pending' };

      mockDatabase.getAccount.mockResolvedValue(mockAccount);
      mockDatabase.updateAccount.mockResolvedValue({ ...mockAccount, status: 'active' });

      const result = await accountService.activateAccount(accountId);

      expect(result.status).toBe('active');
    });

    it('should suspend account', async () => {
      const accountId = 'account-123';
      const reason = 'Suspicious activity';
      const mockAccount = { id: accountId, status: 'active' };

      mockDatabase.getAccount.mockResolvedValue(mockAccount);
      mockDatabase.updateAccount.mockResolvedValue({ 
        ...mockAccount, 
        status: 'suspended',
        suspensionReason: reason 
      });

      const result = await accountService.suspendAccount(accountId, reason);

      expect(result.status).toBe('suspended');
      expect(result.suspensionReason).toBe(reason);
    });

    it('should close account', async () => {
      const accountId = 'account-123';
      const mockAccount = { id: accountId, status: 'active' };

      mockDatabase.getAccount.mockResolvedValue(mockAccount);
      mockDatabase.updateAccount.mockResolvedValue({ ...mockAccount, status: 'closed' });

      const result = await accountService.closeAccount(accountId);

      expect(result.status).toBe('closed');
    });
  });

  describe('Account Validation', () => {
    it('should validate account exists and is active', async () => {
      const accountId = 'account-123';
      const mockAccount = { id: accountId, status: 'active', deletedAt: null };

      mockDatabase.getAccount.mockResolvedValue(mockAccount);

      const isValid = await accountService.validateAccount(accountId);

      expect(isValid).toBe(true);
    });

    it('should reject inactive accounts', async () => {
      const accountId = 'account-123';
      const mockAccount = { id: accountId, status: 'suspended' };

      mockDatabase.getAccount.mockResolvedValue(mockAccount);

      const isValid = await accountService.validateAccount(accountId);

      expect(isValid).toBe(false);
    });

    it('should reject deleted accounts', async () => {
      const accountId = 'account-123';
      const mockAccount = { id: accountId, status: 'active', deletedAt: new Date() };

      mockDatabase.getAccount.mockResolvedValue(mockAccount);

      const isValid = await accountService.validateAccount(accountId);

      expect(isValid).toBe(false);
    });
  });
});
