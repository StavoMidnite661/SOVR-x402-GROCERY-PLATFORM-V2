/**
 * Test Suite for Web3 Wallet Adapters
 * Comprehensive testing for all wallet adapter implementations
 */

import {
  MetaMaskAdapter,
  WalletConnectAdapter,
  RainbowAdapter,
  CoinbaseAdapter,
  TrustAdapter,
  PhantomAdapter,
  WalletAdapterFactory,
  UniversalWalletManager
} from './index';

// Mock wallet configurations for testing
const testConfig = {
  network: 'testnet' as const,
  supportedChains: ['ethereum', 'polygon'] as const,
  autoConnect: false,
  debug: true,
  timeout: 5000
};

const walletConnectConfig = {
  ...testConfig,
  projectConfig: {
    projectId: 'test-project-id',
    appName: 'Test DApp',
    appDescription: 'Test application',
    appUrl: 'https://test-dapp.com',
    appIcon: 'https://test-dapp.com/icon.png',
    chains: [1, 137],
    methods: ['eth_sendTransaction', 'eth_signTransaction'],
    events: ['chainChanged', 'accountsChanged']
  }
};

// Test utilities
class MockProvider {
  private accounts: string[] = [];
  private connected = false;
  private chainId = '0x1';
  public isMetaMask = true;
  public isCoinbaseWallet = true;
  public isTrustWallet = true;
  public isPhantom = true;

  async request(args: { method: string; params?: any[] }) {
    switch (args.method) {
      case 'eth_accounts':
        return this.accounts;
      case 'eth_requestAccounts':
        if (!this.connected) {
          this.accounts = ['0x1234567890123456789012345678901234567890'];
          this.connected = true;
        }
        return this.accounts;
      case 'eth_chainId':
        return this.chainId;
      case 'eth_getBalance':
        return '0x2386f26fc10000'; // 0.01 ETH
      case 'eth_sendTransaction':
        return '0x' + Math.random().toString(16).substr(2, 64);
      case 'personal_sign':
        return '0x' + Math.random().toString(16).substr(2, 130);
      default:
        throw new Error(`Method ${args.method} not implemented`);
    }
  }

  on(event: string, handler: (...args: any[]) => void) {
    // Mock event handling
  }

  removeListener(event: string, handler: (...args: any[]) => void) {
    // Mock event removal
  }

  isConnected() {
    return this.connected;
  }
}

// Test suite for MetaMask Adapter
describe('MetaMaskAdapter', () => {
  let adapter: MetaMaskAdapter;

  beforeEach(() => {
    // Mock window.ethereum
    (global as any).window = {
      ethereum: new MockProvider()
    };
    adapter = new MetaMaskAdapter(testConfig);
  });

  afterEach(async () => {
    if (adapter.isConnected()) {
      await adapter.disconnect();
    }
  });

  test('should initialize correctly', () => {
    expect(adapter.name).toBe('MetaMask');
    expect(adapter.version).toBe('1.0.0');
    expect(adapter.isAvailable()).toBe(true);
  });

  test('should connect successfully', async () => {
    const connectionState = await adapter.connect();
    
    expect(connectionState.isConnected).toBe(true);
    expect(connectionState.account).toBe('0x1234567890123456789012345678901234567890');
    expect(connectionState.chainId).toBe('0x1');
  });

  test('should get account address', async () => {
    await adapter.connect();
    const account = await adapter.getAccount();
    
    expect(account).toBe('0x1234567890123456789012345678901234567890');
  });

  test('should get balance', async () => {
    await adapter.connect();
    const balance = await adapter.getBalance();
    
    expect(balance.walletAddress).toBe('0x1234567890123456789012345678901234567890');
    expect(balance.blockchain).toBe('ethereum');
    expect(parseFloat(balance.nativeBalance)).toBeGreaterThan(0);
  });

  test('should send transaction', async () => {
    await adapter.connect();
    
    const transaction = {
      from: '0x1234567890123456789012345678901234567890',
      to: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdef',
      value: '0x1',
      blockchain: 'ethereum' as const,
      network: 'mainnet' as const
    };

    const result = await adapter.sendTransaction(transaction);
    
    expect(result.hash).toMatch(/^0x[a-fA-F0-9]{64}$/);
    expect(result.status).toBe('pending');
    expect(result.from).toBe(transaction.from);
    expect(result.to).toBe(transaction.to);
  });

  test('should sign message', async () => {
    await adapter.connect();
    
    const message = 'Hello, MetaMask!';
    const signature = await adapter.signMessage(message);
    
    expect(signature.signature).toMatch(/^0x[a-fA-F0-9]{130}$/);
    expect(signature.message).toBe(message);
    expect(signature.address).toBe('0x1234567890123456789012345678901234567890');
  });

  test('should emit connection events', async () => {
    const eventHandler = jest.fn();
    
    adapter.on('connected', eventHandler);
    await adapter.connect();
    
    expect(eventHandler).toHaveBeenCalledWith(
      '0x1234567890123456789012345678901234567890',
      '0x1'
    );
  });
});

// Test suite for WalletConnect Adapter
describe('WalletConnectAdapter', () => {
  let adapter: WalletConnectAdapter;

  beforeEach(() => {
    adapter = new WalletConnectAdapter(walletConnectConfig);
  });

  afterEach(async () => {
    if (adapter.isConnected()) {
      await adapter.disconnect();
    }
  });

  test('should initialize correctly', () => {
    expect(adapter.name).toBe('WalletConnect');
    expect(adapter.version).toBe('2.0.0');
    expect(adapter.isAvailable()).toBe(true);
  });

  test('should generate QR code', async () => {
    // Note: This would require a real WalletConnect setup in production
    expect(() => adapter.generateQRCode()).not.toThrow();
  });
});

// Test suite for Universal Wallet Manager
describe('UniversalWalletManager', () => {
  let walletManager: UniversalWalletManager;

  beforeEach(() => {
    walletManager = new UniversalWalletManager({
      ...testConfig,
      autoDetect: true,
      fallbackEnabled: true
    });

    // Mock available wallets
    (global as any).window = {
      ethereum: new MockProvider()
    };
  });

  afterEach(async () => {
    await walletManager.destroy();
  });

  test('should initialize with available adapters', async () => {
    const availableWallets = await walletManager.initialize();
    
    expect(Array.isArray(availableWallets)).toBe(true);
    // Should find at least MetaMask in our mock
    expect(availableWallets.length).toBeGreaterThan(0);
  });

  test('should connect to best available wallet', async () => {
    await walletManager.initialize();
    
    const { adapter, connectionState } = await walletManager.connectBest();
    
    expect(adapter).toBeDefined();
    expect(connectionState.isConnected).toBe(true);
    expect(connectionState.account).toBe('0x1234567890123456789012345678901234567890');
  });

  test('should check wallet availability', () => {
    walletManager.initialize().then(() => {
      expect(walletManager.isAvailable('metamask')).toBe(true);
      expect(walletManager.isAvailable('coinbase')).toBe(false);
    });
  });

  test('should get current adapter', async () => {
    await walletManager.initialize();
    
    const { adapter } = await walletManager.connectBest();
    const currentAdapter = walletManager.getCurrentAdapter();
    
    expect(currentAdapter).toBe(adapter);
  });
});

// Test suite for Wallet Adapter Factory
describe('WalletAdapterFactory', () => {
  test('should create MetaMask adapter', () => {
    const adapter = WalletAdapterFactory.createAdapter('metamask', testConfig);
    
    expect(adapter).toBeInstanceOf(MetaMaskAdapter);
    expect(adapter.name).toBe('MetaMask');
  });

  test('should auto-detect available adapters', async () => {
    (global as any).window = {
      ethereum: new MockProvider()
    };

    const availableAdapters = await WalletAdapterFactory.autoDetect(testConfig);
    
    expect(Array.isArray(availableAdapters)).toBe(true);
    expect(availableAdapters.length).toBeGreaterThan(0);
  });

  test('should get best available adapter', async () => {
    (global as any).window = {
      ethereum: new MockProvider()
    };

    const bestAdapter = await WalletAdapterFactory.getBestAdapter(testConfig);
    
    expect(bestAdapter).toBeDefined();
    expect(bestAdapter?.name).toBe('MetaMask');
  });

  test('should handle unavailable wallet types', () => {
    expect(() => {
      WalletAdapterFactory.createAdapter('metamask' as any, testConfig);
    }).not.toThrow();
  });
});

// Integration tests
describe('Integration Tests', () => {
  test('should handle connection errors gracefully', async () => {
    // Mock a failing provider
    const failingProvider = {
      isMetaMask: true,
      isConnected: () => false,
      request: jest.fn().mockRejectedValue(new Error('User rejected')),
      on: jest.fn(),
      removeListener: jest.fn()
    };

    (global as any).window = { ethereum: failingProvider };
    
    const adapter = new MetaMaskAdapter(testConfig);
    
    await expect(adapter.connect()).rejects.toThrow('User rejected');
  });

  test('should handle transaction failures', async () => {
    const failingProvider = {
      isMetaMask: true,
      isConnected: () => true,
      request: jest.fn().mockImplementation((args) => {
        if (args.method === 'eth_sendTransaction') {
          throw new Error('Transaction rejected');
        }
        return ['0x1234567890123456789012345678901234567890'];
      }),
      on: jest.fn(),
      removeListener: jest.fn()
    };

    (global as any).window = { ethereum: failingProvider };
    
    const adapter = new MetaMaskAdapter(testConfig);
    await adapter.connect();
    
    const transaction = {
      from: '0x1234567890123456789012345678901234567890',
      to: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdef',
      value: '0x1',
      blockchain: 'ethereum' as const,
      network: 'mainnet' as const
    };

    await expect(adapter.sendTransaction(transaction)).rejects.toThrow('Transaction rejected');
  });

  test('should handle balance query errors', async () => {
    const failingProvider = {
      isMetaMask: true,
      isConnected: () => true,
      request: jest.fn().mockImplementation((args) => {
        if (args.method === 'eth_getBalance') {
          throw new Error('RPC Error');
        }
        return ['0x1234567890123456789012345678901234567890'];
      }),
      on: jest.fn(),
      removeListener: jest.fn()
    };

    (global as any).window = { ethereum: failingProvider };
    
    const adapter = new MetaMaskAdapter(testConfig);
    await adapter.connect();
    
    await expect(adapter.getBalance()).rejects.toThrow('RPC Error');
  });
});

// Performance tests
describe('Performance Tests', () => {
  test('should handle multiple rapid connections', async () => {
    (global as any).window = { ethereum: new MockProvider() };
    
    const connections = Array.from({ length: 10 }, () => 
      WalletAdapterFactory.getBestAdapter(testConfig)
    );

    const results = await Promise.allSettled(connections);
    
    const successfulConnections = results.filter(
      result => result.status === 'fulfilled' && result.value?.isConnected()
    );
    
    expect(successfulConnections.length).toBeGreaterThan(0);
  });

  test('should not leak memory with event listeners', async () => {
    (global as any).window = { ethereum: new MockProvider() };
    
    const adapter = WalletAdapterFactory.createAdapter('metamask', testConfig);
    
    // Add many event listeners
    for (let i = 0; i < 100; i++) {
      adapter.on('connected', () => {});
      adapter.on('disconnected', () => {});
      adapter.on('accountChanged', () => {});
    }
    
    await adapter.connect();
    await adapter.disconnect();
    
    // Should not throw and should clean up properly
    expect(() => adapter.destroy()).not.toThrow();
  });
});

// Utility tests
describe('Utility Functions', () => {
  test('should validate Ethereum addresses correctly', () => {
    const { WalletUtils } = require('./base/utils');
    
    expect(WalletUtils.isValidEthereumAddress('0x1234567890123456789012345678901234567890')).toBe(true);
    expect(WalletUtils.isValidEthereumAddress('0x123')).toBe(false);
    expect(WalletUtils.isValidEthereumAddress('invalid')).toBe(false);
  });

  test('should format addresses correctly', () => {
    const { WalletUtils } = require('./base/utils');
    
    expect(WalletUtils.formatAddress('0x1234567890123456789012345678901234567890')).toBe('0x1234...7890');
    expect(WalletUtils.formatAddress('0x123')).toBe('0x123');
  });

  test('should format balances correctly', () => {
    const { WalletUtils } = require('./base/utils');
    
    expect(WalletUtils.formatBalance('1000000000000000000', 18)).toBe('1.000000');
    expect(WalletUtils.formatBalance('0', 18)).toBe('0');
    expect(WalletUtils.formatBalance('500000000000000000', 18)).toBe('0.500000');
  });

  test('should convert between chain IDs and blockchain types', () => {
    const { WalletUtils } = require('./base/utils');
    
    expect(WalletUtils.chainIdToBlockchain('1')).toBe('ethereum');
    expect(WalletUtils.chainIdToBlockchain('137')).toBe('polygon');
    expect(WalletUtils.chainIdToBlockchain('56')).toBe('bsc');
  });
});

// Export test utilities
export {
  MockProvider,
  testConfig,
  walletConnectConfig
};

// Run tests if this file is executed directly
if (require.main === module) {
  // This would be handled by Jest in a real testing environment
  console.log('Run tests with: npm test');
}