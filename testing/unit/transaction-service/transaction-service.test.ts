import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { TransactionService } from '../../../backend/transaction-service/src/services/transaction-service';
import { BlockchainAdapter } from '../../../backend/transaction-service/src/adapters/blockchain-adapter';

describe('Transaction Service Unit Tests', () => {
  let transactionService: TransactionService;
  const mockBlockchainAdapter = {
    sendTransaction: jest.fn(),
    getTransaction: jest.fn(),
    getBalance: jest.fn(),
    estimateGas: jest.fn(),
  };
  const mockDatabase = {
    createTransaction: jest.fn(),
    getTransaction: jest.fn(),
    updateTransaction: jest.fn(),
    getTransactionsByAccount: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    transactionService = new TransactionService(mockBlockchainAdapter as any, mockDatabase as any);
  });

  describe('Transaction Creation', () => {
    it('should create a valid transaction', async () => {
      const transactionData = {
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: '100.50',
        currency: 'BTC',
        fee: '0.001',
        memo: 'Test transaction',
      };

      const createdTransaction = {
        id: 'tx-123',
        ...transactionData,
        status: 'pending',
        createdAt: new Date(),
        txHash: null,
      };

      mockDatabase.createTransaction.mockResolvedValue(createdTransaction);

      const result = await transactionService.createTransaction(transactionData);

      expect(result).toBeDefined();
      expect(result.id).toBe('tx-123');
      expect(result.status).toBe('pending');
      expect(mockDatabase.createTransaction).toHaveBeenCalledWith(transactionData);
    });

    it('should validate required fields', async () => {
      const invalidData = {
        from: '0x1234567890123456789012345678901234567890',
        // missing to, amount, currency
      };

      await expect(transactionService.createTransaction(invalidData as any))
        .rejects.toThrow('Missing required field');
    });

    it('should validate wallet address format', async () => {
      const invalidData = {
        from: 'invalid-address',
        to: '0x0987654321098765432109876543210987654321',
        amount: '100',
        currency: 'BTC',
      };

      await expect(transactionService.createTransaction(invalidData))
        .rejects.toThrow('Invalid wallet address format');
    });

    it('should validate amount is positive', async () => {
      const invalidData = {
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: '-100',
        currency: 'BTC',
      };

      await expect(transactionService.createTransaction(invalidData))
        .rejects.toThrow('Amount must be positive');
    });
  });

  describe('Transaction Processing', () => {
    it('should process transaction successfully', async () => {
      const txId = 'tx-123';
      const txHash = '0xabcdef1234567890abcdef1234567890abcdef12';
      
      const mockTransaction = {
        id: txId,
        status: 'pending',
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: '100',
        currency: 'BTC',
      };

      const processedTx = {
        ...mockTransaction,
        status: 'confirmed',
        txHash,
        confirmedAt: new Date(),
      };

      mockDatabase.getTransaction.mockResolvedValue(mockTransaction);
      mockBlockchainAdapter.sendTransaction.mockResolvedValue({ hash: txHash });
      mockDatabase.updateTransaction.mockResolvedValue(processedTx);

      const result = await transactionService.processTransaction(txId);

      expect(result.status).toBe('confirmed');
      expect(result.txHash).toBe(txHash);
      expect(mockBlockchainAdapter.sendTransaction).toHaveBeenCalled();
    });

    it('should handle transaction failure', async () => {
      const txId = 'tx-123';
      const error = new Error('Insufficient balance');
      
      const mockTransaction = {
        id: txId,
        status: 'pending',
        amount: '1000',
      };

      mockDatabase.getTransaction.mockResolvedValue(mockTransaction);
      mockBlockchainAdapter.sendTransaction.mockRejectedValue(error);
      mockDatabase.updateTransaction.mockResolvedValue({
        ...mockTransaction,
        status: 'failed',
        error: error.message,
      });

      const result = await transactionService.processTransaction(txId);

      expect(result.status).toBe('failed');
      expect(result.error).toBe('Insufficient balance');
    });
  });

  describe('Transaction Validation', () => {
    it('should validate sufficient balance', async () => {
      const address = '0x1234567890123456789012345678901234567890';
      const amount = '100';
      const currency = 'BTC';
      
      mockBlockchainAdapter.getBalance.mockResolvedValue('50');

      const isValid = await transactionService.validateBalance(address, amount, currency);

      expect(isValid).toBe(false);
    });

    it('should validate transaction limits', async () => {
      const transactionData = {
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: '1000000', // 1 million
        currency: 'BTC',
      };

      await expect(transactionService.createTransaction(transactionData))
        .rejects.toThrow('Transaction amount exceeds daily limit');
    });

    it('should validate currency support', async () => {
      const transactionData = {
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: '100',
        currency: 'INVALID_CURRENCY',
      };

      await expect(transactionService.createTransaction(transactionData))
        .rejects.toThrow('Unsupported currency');
    });
  });

  describe('Transaction Status Management', () => {
    it('should update transaction status', async () => {
      const txId = 'tx-123';
      const status = 'confirmed';
      const txHash = '0xabcdef1234567890abcdef1234567890abcdef12';

      const mockTransaction = { id: txId, status: 'pending' };
      const updatedTransaction = { ...mockTransaction, status, txHash };

      mockDatabase.getTransaction.mockResolvedValue(mockTransaction);
      mockDatabase.updateTransaction.mockResolvedValue(updatedTransaction);

      const result = await transactionService.updateTransactionStatus(txId, status, txHash);

      expect(result.status).toBe(status);
      expect(result.txHash).toBe(txHash);
    });

    it('should track transaction confirmation', async () => {
      const txId = 'tx-123';
      const txHash = '0xabcdef1234567890abcdef1234567890abcdef12';
      
      mockBlockchainAdapter.getTransaction.mockResolvedValue({
        hash: txHash,
        confirmations: 12,
        status: 'confirmed',
      });

      const mockTransaction = {
        id: txId,
        txHash,
        status: 'pending',
      };

      mockDatabase.getTransaction.mockResolvedValue(mockTransaction);

      const confirmation = await transactionService.checkConfirmation(txHash);

      expect(confirmation).toBeDefined();
      expect(confirmation.status).toBe('confirmed');
      expect(confirmation.confirmations).toBe(12);
    });
  });

  describe('Transaction Fees', () => {
    it('should calculate transaction fee', async () => {
      const from = '0x1234567890123456789012345678901234567890';
      const to = '0x0987654321098765432109876543210987654321';
      const amount = '100';
      const currency = 'BTC';
      const estimatedFee = '0.001';

      mockBlockchainAdapter.estimateGas.mockResolvedValue(estimatedFee);

      const fee = await transactionService.calculateFee(from, to, amount, currency);

      expect(fee).toBe(estimatedFee);
      expect(mockBlockchainAdapter.estimateGas).toHaveBeenCalled();
    });

    it('should validate fee calculation', async () => {
      const transactionData = {
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: '100',
        currency: 'BTC',
        fee: '0.001',
      };

      mockBlockchainAdapter.estimateGas.mockResolvedValue('0.002');

      await expect(transactionService.createTransaction(transactionData))
        .rejects.toThrow('Fee calculation mismatch');
    });
  });

  describe('Transaction History', () => {
    it('should get transaction history for account', async () => {
      const accountId = 'account-123';
      const mockTransactions = [
        { id: 'tx-1', accountId, amount: '100', status: 'confirmed' },
        { id: 'tx-2', accountId, amount: '200', status: 'pending' },
      ];

      mockDatabase.getTransactionsByAccount.mockResolvedValue(mockTransactions);

      const history = await transactionService.getTransactionHistory(accountId);

      expect(history).toHaveLength(2);
      expect(history[0].id).toBe('tx-1');
      expect(history[1].id).toBe('tx-2');
    });

    it('should filter transactions by status', async () => {
      const accountId = 'account-123';
      const status = 'confirmed';
      
      const allTransactions = [
        { id: 'tx-1', status: 'confirmed' },
        { id: 'tx-2', status: 'pending' },
        { id: 'tx-3', status: 'confirmed' },
      ];

      mockDatabase.getTransactionsByAccount.mockResolvedValue(allTransactions);

      const filtered = await transactionService.getTransactionsByStatus(accountId, status);

      expect(filtered).toHaveLength(2);
      expect(filtered.every(tx => tx.status === status)).toBe(true);
    });
  });

  describe('Transaction Security', () => {
    it('should validate transaction signature', async () => {
      const transaction = {
        id: 'tx-123',
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: '100',
        signature: '0xsignature123',
      };

      const isValid = await transactionService.validateSignature(transaction);

      expect(isValid).toBe(true);
    });

    it('should detect suspicious transactions', async () => {
      const suspiciousTransaction = {
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: '1000000', // Very large amount
        velocity: 50, // High velocity
      };

      const riskLevel = await transactionService.assessTransactionRisk(suspiciousTransaction);

      expect(riskLevel).toBe('high');
    });

    it('should enforce velocity limits', async () => {
      const address = '0x1234567890123456789012345678901234567890';
      const recentTransactions = 15; // Exceeds limit of 10 per hour

      const canTransact = await transactionService.checkVelocityLimit(address);

      expect(canTransact).toBe(false);
    });
  });

  describe('Multi-signature Transactions', () => {
    it('should create multi-sig transaction', async () => {
      const multiSigData = {
        from: '0x1234567890123456789012345678901234567890',
        to: '0x0987654321098765432109876543210987654321',
        amount: '1000',
        requiredSignatures: 2,
        signers: ['0x1111111111111111111111111111111111111111', '0x2222222222222222222222222222222222222222'],
      };

      const result = await transactionService.createMultiSigTransaction(multiSigData);

      expect(result.requiredSignatures).toBe(2);
      expect(result.signers).toEqual(multiSigData.signers);
    });

    it('should collect signatures', async () => {
      const txId = 'tx-123';
      const signer = '0x1111111111111111111111111111111111111111';
      const signature = '0xsignature123';

      const result = await transactionService.addSignature(txId, signer, signature);

      expect(result.signatures).toContain(signature);
    });

    it('should execute when all signatures collected', async () => {
      const txId = 'tx-123';
      const requiredSignatures = 2;
      const collectedSignatures = 2;

      const canExecute = await transactionService.checkSignatureThreshold(txId, collectedSignatures, requiredSignatures);

      expect(canExecute).toBe(true);
    });
  });
});
