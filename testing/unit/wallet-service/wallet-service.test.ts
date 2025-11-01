import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { WalletService } from '../../../backend/wallet-service/src/services/wallet-service';
import { CryptoManager } from '../../../backend/wallet-service/src/security/crypto-manager';

describe('Wallet Service Unit Tests', () => {
  let walletService: WalletService;
  const mockDatabase = {
    createWallet: jest.fn(),
    getWallet: jest.fn(),
    updateWallet: jest.fn(),
    deleteWallet: jest.fn(),
    getWalletsByUser: jest.fn(),
  };
  const mockCryptoManager = {
    generateWallet: jest.fn(),
    derivePrivateKey: jest.fn(),
    derivePublicKey: jest.fn(),
    encryptPrivateKey: jest.fn(),
    decryptPrivateKey: jest.fn(),
    signTransaction: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    walletService = new WalletService(mockDatabase as any, mockCryptoManager as any);
  });

  describe('Wallet Creation', () => {
    it('should create a new wallet', async () => {
      const walletData = {
        userId: 'user-123',
        currency: 'BTC',
        label: 'Main Wallet',
      };

      const mockKeys = {
        privateKey: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
        publicKey: '0x0987654321098765432109876543210987654321',
        address: '0xabcdef1234567890abcdef1234567890abcdef12',
      };

      const createdWallet = {
        id: 'wallet-123',
        ...walletData,
        address: mockKeys.address,
        publicKey: mockKeys.publicKey,
        encryptedPrivateKey: 'encrypted-key',
        createdAt: new Date(),
      };

      mockCryptoManager.generateWallet.mockResolvedValue(mockKeys);
      mockCryptoManager.encryptPrivateKey.mockResolvedValue('encrypted-key');
      mockDatabase.createWallet.mockResolvedValue(createdWallet);

      const result = await walletService.createWallet(walletData);

      expect(result).toBeDefined();
      expect(result.id).toBe('wallet-123');
      expect(result.address).toBe(mockKeys.address);
      expect(result.encryptedPrivateKey).toBeDefined();
      expect(mockCryptoManager.encryptPrivateKey).toHaveBeenCalled();
    });

    it('should generate different addresses for different currencies', async () => {
      const btcWalletData = { userId: 'user-123', currency: 'BTC', label: 'BTC Wallet' };
      const ethWalletData = { userId: 'user-123', currency: 'ETH', label: 'ETH Wallet' };

      const mockBTCKeys = {
        privateKey: 'btc-private-key',
        publicKey: 'btc-public-key',
        address: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
      };

      const mockETHKeys = {
        privateKey: 'eth-private-key',
        publicKey: 'eth-public-key',
        address: '0x742d35Cc6634C0532925a3b8D4d9c1eD8b3C3F3e',
      };

      const btcWallet = { id: 'btc-wallet', ...btcWalletData, address: mockBTCKeys.address };
      const ethWallet = { id: 'eth-wallet', ...ethWalletData, address: mockETHKeys.address };

      mockCryptoManager.generateWallet
        .mockResolvedValueOnce(mockBTCKeys)
        .mockResolvedValueOnce(mockETHKeys);
      mockCryptoManager.encryptPrivateKey.mockReturnValue('encrypted');
      mockDatabase.createWallet
        .mockResolvedValueOnce(btcWallet)
        .mockResolvedValueOnce(ethWallet);

      const btcResult = await walletService.createWallet(btcWalletData);
      const ethResult = await walletService.createWallet(ethWalletData);

      expect(btcResult.address).not.toBe(ethResult.address);
      expect(btcResult.currency).toBe('BTC');
      expect(ethResult.currency).toBe('ETH');
    });

    it('should validate wallet creation parameters', async () => {
      const invalidData = {
        // missing userId
        currency: 'BTC',
      };

      await expect(walletService.createWallet(invalidData as any))
        .rejects.toThrow('Missing required field: userId');
    });

    it('should validate supported currencies', async () => {
      const invalidData = {
        userId: 'user-123',
        currency: 'INVALID_CURRENCY',
      };

      await expect(walletService.createWallet(invalidData))
        .rejects.toThrow('Unsupported currency');
    });
  });

  describe('Wallet Retrieval', () => {
    it('should get wallet by ID', async () => {
      const walletId = 'wallet-123';
      const mockWallet = {
        id: walletId,
        userId: 'user-123',
        currency: 'BTC',
        address: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
        createdAt: new Date(),
      };

      mockDatabase.getWallet.mockResolvedValue(mockWallet);

      const result = await walletService.getWallet(walletId);

      expect(result).toBeDefined();
      expect(result.id).toBe(walletId);
      expect(mockDatabase.getWallet).toHaveBeenCalledWith(walletId);
    });

    it('should return null for non-existent wallet', async () => {
      const walletId = 'non-existent';
      mockDatabase.getWallet.mockResolvedValue(null);

      const result = await walletService.getWallet(walletId);

      expect(result).toBeNull();
    });

    it('should get wallets by user ID', async () => {
      const userId = 'user-123';
      const mockWallets = [
        { id: 'wallet-1', userId, currency: 'BTC' },
        { id: 'wallet-2', userId, currency: 'ETH' },
        { id: 'wallet-3', userId, currency: 'BTC' },
      ];

      mockDatabase.getWalletsByUser.mockResolvedValue(mockWallets);

      const result = await walletService.getWalletsByUser(userId);

      expect(result).toHaveLength(3);
      expect(result.every(w => w.userId === userId)).toBe(true);
    });
  });

  describe('Wallet Operations', () => {
    it('should update wallet label', async () => {
      const walletId = 'wallet-123';
      const newLabel = 'Updated Wallet Label';
      
      const mockWallet = { id: walletId, label: 'Old Label' };
      const updatedWallet = { ...mockWallet, label: newLabel };

      mockDatabase.getWallet.mockResolvedValue(mockWallet);
      mockDatabase.updateWallet.mockResolvedValue(updatedWallet);

      const result = await walletService.updateWalletLabel(walletId, newLabel);

      expect(result.label).toBe(newLabel);
      expect(mockDatabase.updateWallet).toHaveBeenCalledWith(
        walletId,
        { label: newLabel }
      );
    });

    it('should activate wallet', async () => {
      const walletId = 'wallet-123';
      const mockWallet = { id: walletId, status: 'pending' };
      const activatedWallet = { ...mockWallet, status: 'active' };

      mockDatabase.getWallet.mockResolvedValue(mockWallet);
      mockDatabase.updateWallet.mockResolvedValue(activatedWallet);

      const result = await walletService.activateWallet(walletId);

      expect(result.status).toBe('active');
    });

    it('should deactivate wallet', async () => {
      const walletId = 'wallet-123';
      const mockWallet = { id: walletId, status: 'active' };
      const deactivatedWallet = { ...mockWallet, status: 'inactive' };

      mockDatabase.getWallet.mockResolvedValue(mockWallet);
      mockDatabase.updateWallet.mockResolvedValue(deactivatedWallet);

      const result = await walletService.deactivateWallet(walletId);

      expect(result.status).toBe('inactive');
    });

    it('should prevent deactivation of wallet with pending transactions', async () => {
      const walletId = 'wallet-123';
      const mockWallet = { 
        id: walletId, 
        status: 'active',
        pendingTransactions: 5,
      };

      mockDatabase.getWallet.mockResolvedValue(mockWallet);

      await expect(walletService.deactivateWallet(walletId))
        .rejects.toThrow('Cannot deactivate wallet with pending transactions');
    });
  });

  describe('Private Key Management', () => {
    it('should encrypt private key during wallet creation', async () => {
      const walletData = {
        userId: 'user-123',
        currency: 'BTC',
        label: 'Test Wallet',
      };

      const mockKeys = {
        privateKey: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
        publicKey: '0x0987654321098765432109876543210987654321',
        address: '0xabcdef1234567890abcdef1234567890abcdef12',
      };

      const createdWallet = {
        id: 'wallet-123',
        ...walletData,
        address: mockKeys.address,
        encryptedPrivateKey: 'encrypted-private-key',
      };

      mockCryptoManager.generateWallet.mockResolvedValue(mockKeys);
      mockCryptoManager.encryptPrivateKey.mockResolvedValue('encrypted-private-key');
      mockDatabase.createWallet.mockResolvedValue(createdWallet);

      await walletService.createWallet(walletData);

      expect(mockCryptoManager.encryptPrivateKey).toHaveBeenCalledWith(
        mockKeys.privateKey,
        expect.any(String)
      );
    });

    it('should decrypt private key for transaction signing', async () => {
      const walletId = 'wallet-123';
      const encryptedPrivateKey = 'encrypted-private-key';
      const decryptedKey = '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef';
      const password = 'user-password';

      const mockWallet = {
        id: walletId,
        encryptedPrivateKey,
        status: 'active',
      };

      mockDatabase.getWallet.mockResolvedValue(mockWallet);
      mockCryptoManager.decryptPrivateKey.mockResolvedValue(decryptedKey);

      const result = await walletService.getPrivateKey(walletId, password);

      expect(mockCryptoManager.decryptPrivateKey).toHaveBeenCalledWith(
        encryptedPrivateKey,
        password
      );
      expect(result).toBe(decryptedKey);
    });

    it('should reject invalid password for private key', async () => {
      const walletId = 'wallet-123';
      const password = 'wrong-password';
      const encryptedPrivateKey = 'encrypted-private-key';

      const mockWallet = { id: walletId, encryptedPrivateKey };
      mockDatabase.getWallet.mockResolvedValue(mockWallet);
      mockCryptoManager.decryptPrivateKey.mockRejectedValue(new Error('Invalid password'));

      await expect(walletService.getPrivateKey(walletId, password))
        .rejects.toThrow('Invalid password');
    });
  });

  describe('Wallet Security', () => {
    it('should validate wallet ownership', async () => {
      const walletId = 'wallet-123';
      const userId = 'user-123';

      const mockWallet = { id: walletId, userId, status: 'active' };
      mockDatabase.getWallet.mockResolvedValue(mockWallet);

      const isOwner = await walletService.validateWalletOwnership(walletId, userId);

      expect(isOwner).toBe(true);
    });

    it('should reject wallet access from non-owner', async () => {
      const walletId = 'wallet-123';
      const userId = 'different-user';

      const mockWallet = { id: walletId, userId: 'owner-user', status: 'active' };
      mockDatabase.getWallet.mockResolvedValue(mockWallet);

      const isOwner = await walletService.validateWalletOwnership(walletId, userId);

      expect(isOwner).toBe(false);
    });

    it('should detect compromised wallets', async () => {
      const walletId = 'wallet-123';
      const suspiciousActivity = {
        failedLoginAttempts: 50,
        unusualTransactions: 10,
        lastAccessIP: '192.168.1.100',
        normalIP: '10.0.0.1',
      };

      const riskLevel = await walletService.assessWalletRisk(walletId, suspiciousActivity);

      expect(riskLevel).toBe('high');
    });

    it('should implement rate limiting for wallet operations', async () => {
      const walletId = 'wallet-123';
      const operations = Array(100).fill(null);

      const canPerform = await Promise.all(
        operations.map(() => walletService.checkRateLimit(walletId))
      );

      const allowedOperations = canPerform.filter(result => result.allowed);
      const rateLimitedOperations = canPerform.filter(result => !result.allowed);

      expect(allowedOperations.length).toBeLessThan(100);
      expect(rateLimitedOperations.length).toBeGreaterThan(0);
    });
  });

  describe('Multi-signature Wallet', () => {
    it('should create multi-sig wallet', async () => {
      const multiSigData = {
        userId: 'user-123',
        currency: 'ETH',
        requiredSignatures: 2,
        signers: [
          '0x1111111111111111111111111111111111111111',
          '0x2222222222222222222222222222222222222222',
          '0x3333333333333333333333333333333333333333',
        ],
      };

      const mockKeys = {
        privateKey: 'multi-sig-private-key',
        publicKey: 'multi-sig-public-key',
        address: '0xmultiSigWalletAddress',
      };

      const createdWallet = {
        id: 'multi-sig-wallet',
        ...multiSigData,
        address: mockKeys.address,
        encryptedPrivateKey: 'encrypted-multi-sig-key',
      };

      mockCryptoManager.generateWallet.mockResolvedValue(mockKeys);
      mockCryptoManager.encryptPrivateKey.mockResolvedValue('encrypted');
      mockDatabase.createWallet.mockResolvedValue(createdWallet);

      const result = await walletService.createMultiSigWallet(multiSigData);

      expect(result.requiredSignatures).toBe(2);
      expect(result.signers).toEqual(multiSigData.signers);
      expect(result.address).toBe(mockKeys.address);
    });

    it('should validate minimum signer requirements', async () => {
      const invalidData = {
        userId: 'user-123',
        currency: 'ETH',
        requiredSignatures: 1,
        signers: ['0x1111111111111111111111111111111111111111'],
      };

      await expect(walletService.createMultiSigWallet(invalidData))
        .rejects.toThrow('Minimum 2 signers required for multi-sig wallet');
    });
  });

  describe('Wallet Backup and Recovery', () => {
    it('should generate backup phrase', async () => {
      const walletId = 'wallet-123';
      const mockWallet = {
        id: walletId,
        encryptedPrivateKey: 'encrypted-key',
      };

      const backupPhrase = 'word1 word2 word3 word4 word5 word6 word7 word8 word9 word10 word11 word12';

      mockDatabase.getWallet.mockResolvedValue(mockWallet);
      mockCryptoManager.generateBackupPhrase.mockResolvedValue(backupPhrase);

      const result = await walletService.generateBackupPhrase(walletId);

      expect(result).toBe(backupPhrase);
      expect(result.split(' ')).toHaveLength(12);
    });

    it('should recover wallet from backup phrase', async () => {
      const backupPhrase = 'word1 word2 word3 word4 word5 word6 word7 word8 word9 word10 word11 word12';
      const userId = 'user-123';
      const currency = 'BTC';

      const recoveredKeys = {
        privateKey: 'recovered-private-key',
        publicKey: 'recovered-public-key',
        address: 'recovered-address',
      };

      mockCryptoManager.recoverFromBackupPhrase.mockResolvedValue(recoveredKeys);

      const result = await walletService.recoverWalletFromBackup(backupPhrase, userId, currency);

      expect(result.privateKey).toBe(recoveredKeys.privateKey);
      expect(result.address).toBe(recoveredKeys.address);
    });
  });
});
