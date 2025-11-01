# Web3 Wallet Adapters

Universal Web3 wallet integration adapters for seamless connectivity across multiple wallet providers. This comprehensive adapter system supports MetaMask, WalletConnect v2, Rainbow, Coinbase Wallet, Trust Wallet, and Phantom with TypeScript/Node.js integration.

## Features

- 🔌 **Universal Connection**: Support for major Web3 wallets
- 🏗️ **Modular Design**: Base adapter interface with extensible implementations
- 🔄 **Auto-Detection**: Automatic wallet detection and connection
- 📱 **Cross-Platform**: Browser, mobile, and React Native support
- ⚡ **Real-time Updates**: Event-driven balance and transaction updates
- 🔒 **Security-First**: Proper signature validation and transaction handling
- 🌐 **Multi-Chain**: Support for Ethereum, Polygon, BSC networks
- 🎯 **TypeScript**: Full type safety and IntelliSense support

## Supported Wallets

| Wallet | Browser | Mobile | React Native | Networks |
|--------|---------|--------|--------------|----------|
| MetaMask | ✅ | ✅ | ✅ | Ethereum, Polygon, BSC |
| WalletConnect v2 | ✅ | ✅ | ✅ | All EVM chains |
| Rainbow | ✅ | ✅ | ✅ | Ethereum, Polygon, BSC |
| Coinbase Wallet | ✅ | ✅ | ✅ | Ethereum, Polygon, BSC |
| Trust Wallet | ✅ | ✅ | ✅ | Ethereum, Polygon, BSC |
| Phantom | ✅ | ✅ | ✅ | Ethereum, Solana |

## Quick Start

### Basic Usage

```typescript
import { 
  WalletAdapterFactory,
  createMetaMaskAdapter,
  UniversalWalletManager 
} from './adapters/wallets';

// Option 1: Direct adapter creation
const metamaskAdapter = createMetaMaskAdapter({
  network: 'mainnet',
  supportedChains: ['ethereum', 'polygon'],
  autoConnect: true,
  debug: true
});

// Option 2: Universal wallet manager
const walletManager = new UniversalWalletManager({
  network: 'mainnet',
  supportedChains: ['ethereum', 'polygon'],
  autoDetect: true,
  priority: 'metamask'
});

// Initialize and connect
const walletTypes = await walletManager.initialize();
console.log('Available wallets:', walletTypes);

const { adapter, connectionState } = await walletManager.connectBest();
console.log('Connected to:', adapter.name);
console.log('Account:', connectionState.account);
```

### React Integration

```typescript
import React, { useState, useEffect } from 'react';
import { UniversalWalletManager } from './adapters/wallets';

export const WalletConnector: React.FC = () => {
  const [adapter, setAdapter] = useState(null);
  const [account, setAccount] = useState(null);
  const [balance, setBalance] = useState(null);
  const [walletManager, setWalletManager] = useState(null);

  useEffect(() => {
    const manager = new UniversalWalletManager({
      network: 'mainnet',
      supportedChains: ['ethereum'],
      autoDetect: true
    });
    
    setWalletManager(manager);
  }, []);

  const connectWallet = async () => {
    try {
      const { adapter, connectionState } = await walletManager.connectBest();
      
      setAdapter(adapter);
      setAccount(connectionState.account);

      // Listen for account changes
      adapter.on('accountChanged', (newAccount) => {
        setAccount(newAccount);
      });

      // Listen for balance updates
      adapter.on('balanceChanged', (balanceData) => {
        setBalance(balanceData.nativeBalance);
      });

    } catch (error) {
      console.error('Connection failed:', error);
    }
  };

  const sendTransaction = async () => {
    if (!adapter || !account) return;

    try {
      const transaction = await adapter.sendTransaction({
        from: account,
        to: '0x1234567890123456789012345678901234567890',
        value: '0x1',
        blockchain: 'ethereum',
        network: 'mainnet'
      });

      console.log('Transaction hash:', transaction.hash);
    } catch (error) {
      console.error('Transaction failed:', error);
    }
  };

  return (
    <div>
      {!account ? (
        <button onClick={connectWallet}>
          Connect Wallet
        </button>
      ) : (
        <div>
          <p>Connected: {adapter?.name}</p>
          <p>Account: {account}</p>
          <p>Balance: {balance} ETH</p>
          <button onClick={sendTransaction}>
            Send Test Transaction
          </button>
        </div>
      )}
    </div>
  );
};
```

## Configuration

### Base Configuration

```typescript
interface WalletAdapterConfig {
  network: 'mainnet' | 'testnet';
  supportedChains: BlockchainType[];
  reconnectAttempts?: number;
  autoConnect?: boolean;
  timeout?: number;
  debug?: boolean;
}
```

### WalletConnect Configuration

```typescript
import { createWalletConnectAdapter } from './adapters/wallets';

const walletConnectAdapter = createWalletConnectAdapter({
  network: 'mainnet',
  supportedChains: ['ethereum', 'polygon'],
  projectConfig: {
    projectId: 'your-project-id',
    appName: 'Your DApp',
    appDescription: 'Your DApp description',
    appUrl: 'https://your-dapp.com',
    appIcon: 'https://your-dapp.com/icon.png',
    chains: [1, 137], // Ethereum, Polygon
    optionalChains: [56], // BSC
    methods: ['eth_sendTransaction', 'eth_signTransaction'],
    events: ['chainChanged', 'accountsChanged']
  }
});
```

## API Reference

### Base Adapter Interface

All wallet adapters implement the `WalletAdapter` interface:

```typescript
interface WalletAdapter extends EventEmitter {
  // Connection Management
  connect(): Promise<WalletConnectionState>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  
  // Account Management
  getAccount(): Promise<string | null>;
  getAccounts(): Promise<string[]>;
  switchAccount?(account: string): Promise<void>;
  
  // Network Management
  getChainId(): Promise<string>;
  switchChain(chainId: string): Promise<void>;
  
  // Transaction Management
  sendTransaction(request: TransactionRequest): Promise<TransactionResponse>;
  signMessage?(message: string): Promise<WalletSignature>;
  
  // Balance Management
  getBalance(address?: string): Promise<WalletBalance>;
}
```

### Event System

All adapters emit events for real-time updates:

```typescript
// Connection events
adapter.on('connected', (account: string, chainId: string) => {
  console.log('Wallet connected:', account, chainId);
});

adapter.on('disconnected', () => {
  console.log('Wallet disconnected');
});

// Account and chain changes
adapter.on('accountChanged', (account: string) => {
  console.log('Account changed:', account);
});

adapter.on('chainChanged', (chainId: string) => {
  console.log('Chain changed:', chainId);
});

// Transaction events
adapter.on('transactionConfirmed', (transaction: TransactionResponse) => {
  console.log('Transaction confirmed:', transaction.hash);
});

adapter.on('transactionFailed', (error: Error, transaction?: TransactionRequest) => {
  console.error('Transaction failed:', error);
});

// Balance updates
adapter.on('balanceChanged', (balance: WalletBalance) => {
  console.log('Balance changed:', balance.nativeBalance);
});
```

### Transaction Handling

```typescript
// Basic transaction
const tx = await adapter.sendTransaction({
  from: '0x123...',
  to: '0x456...',
  value: '0xde0b6b3a7640000', // 1 ETH in hex
  blockchain: 'ethereum',
  network: 'mainnet'
});

// Advanced transaction with custom data
const advancedTx = await adapter.sendTransaction({
  from: '0x123...',
  to: '0x456...',
  value: '0x0',
  data: '0x...', // Contract interaction data
  gasLimit: '0x5208',
  maxFeePerGas: '0x...',
  blockchain: 'ethereum',
  network: 'mainnet',
  memo: 'Payment for services'
});
```

### Multi-Chain Support

```typescript
// Switch to Polygon
await adapter.switchChain('0x89'); // Polygon chain ID

// Add custom chain
await adapter.addChain({
  chainId: 137,
  chainName: 'Polygon Mainnet',
  symbol: 'MATIC',
  decimals: 18,
  rpcUrl: 'https://polygon-rpc.com',
  blockExplorerUrl: 'https://polygonscan.com'
});

// Get balance on specific chain
const balance = await adapter.getBalance();
console.log(balance.blockchain, balance.nativeBalance);
```

## Integration Examples

### Next.js Integration

```typescript
// pages/_app.tsx
import { useEffect } from 'react';
import { UniversalWalletManager } from '../adapters/wallets';

export default function App({ Component, pageProps }) {
  useEffect(() => {
    // Initialize wallet manager
    const walletManager = new UniversalWalletManager({
      network: process.env.NODE_ENV === 'production' ? 'mainnet' : 'testnet',
      supportedChains: ['ethereum', 'polygon'],
      autoDetect: true
    });

    // Store in global context or state management
    (window as any).walletManager = walletManager;
  }, []);

  return <Component {...pageProps} />;
}
```

### React Native Integration

```typescript
// components/WalletConnector.tsx
import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { RainbowAdapter } from '../adapters/wallets';

export const WalletConnector = () => {
  const [adapter, setAdapter] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    // Detect mobile environment and use Rainbow
    const rainbowAdapter = new RainbowAdapter({
      network: 'mainnet',
      supportedChains: ['ethereum']
    });

    setAdapter(rainbowAdapter);

    // Set up event listeners
    rainbowAdapter.on('connected', () => setConnected(true));
    rainbowAdapter.on('disconnected', () => setConnected(false));
  }, []);

  const connect = async () => {
    if (!adapter) return;
    
    try {
      await adapter.connect();
    } catch (error) {
      console.error('Connection failed:', error);
    }
  };

  return (
    <View>
      {connected ? (
        <Text>Wallet Connected!</Text>
      ) : (
        <TouchableOpacity onPress={connect}>
          <Text>Connect Wallet</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};
```

### Node.js Backend Integration

```typescript
// services/WalletService.ts
import { WalletAdapterFactory } from '../adapters/wallets';

export class WalletService {
  private walletManager: UniversalWalletManager;

  constructor() {
    this.walletManager = new UniversalWalletManager({
      network: 'mainnet',
      supportedChains: ['ethereum', 'polygon'],
      autoDetect: true
    });
  }

  async connectWallet(walletType: WalletType) {
    try {
      const { adapter, connectionState } = await this.walletManager.connect(walletType);
      
      return {
        adapter,
        account: connectionState.account,
        chainId: connectionState.chainId,
        connected: true
      };
    } catch (error) {
      throw new Error(`Failed to connect to ${walletType}: ${error.message}`);
    }
  }

  async getWalletBalance(adapter: WalletAdapter) {
    try {
      return await adapter.getBalance();
    } catch (error) {
      throw new Error(`Failed to get balance: ${error.message}`);
    }
  }

  async sendTransaction(adapter: WalletAdapter, transaction: TransactionRequest) {
    try {
      return await adapter.sendTransaction(transaction);
    } catch (error) {
      throw new Error(`Transaction failed: ${error.message}`);
    }
  }
}
```

## Security Considerations

### Key Management
- Private keys never leave the wallet application
- All signing operations happen in the user's wallet
- Adapter only facilitates communication between dApp and wallet

### Transaction Validation
- All transactions are validated before submission
- Gas estimation is performed automatically
- Users must explicitly approve all transactions

### Session Management
- Connection state is tracked locally
- Users can disconnect at any time
- Automatic cleanup on page unload

### Error Handling
- Comprehensive error handling for all operations
- Detailed error messages for debugging
- Graceful fallbacks for network issues

## Best Practices

### Connection Flow
1. **Detect Available Wallets**: Use auto-detection to find installed wallets
2. **Prioritize User Choice**: Let users choose their preferred wallet
3. **Handle Errors Gracefully**: Provide clear error messages and fallbacks
4. **Clean Up Resources**: Always disconnect and clean up event listeners

### Event Handling
```typescript
// Always clean up event listeners
useEffect(() => {
  if (!adapter) return;

  const handleAccountChange = (account: string) => {
    setAccount(account);
  };

  adapter.on('accountChanged', handleAccountChange);

  return () => {
    adapter.off('accountChanged', handleAccountChange);
  };
}, [adapter]);
```

### Transaction Management
```typescript
// Always validate transactions before sending
try {
  const tx = await adapter.sendTransaction(request);
  console.log('Transaction sent:', tx.hash);
  
  // Monitor for confirmation
  adapter.on('transactionConfirmed', (confirmedTx) => {
    if (confirmedTx.hash === tx.hash) {
      console.log('Transaction confirmed!');
    }
  });
} catch (error) {
  console.error('Transaction failed:', error);
}
```

## Troubleshooting

### Common Issues

**Wallet Not Detected**
- Ensure the wallet extension/app is installed
- Check if the wallet is on the correct network
- Verify browser permissions for wallet access

**Connection Failed**
- Check wallet is unlocked
- Ensure dApp domain is whitelisted in wallet settings
- Verify network connectivity

**Transaction Rejected**
- Check wallet has sufficient balance for gas fees
- Verify transaction parameters are correct
- Ensure wallet is on the correct network

### Debug Mode

Enable debug logging to troubleshoot issues:

```typescript
const adapter = new MetaMaskAdapter({
  network: 'mainnet',
  debug: true, // Enable detailed logging
  supportedChains: ['ethereum']
});
```

## Contributing

The wallet adapter system is designed to be extensible. To add support for a new wallet:

1. Extend the `BaseWalletAdapter` class
2. Implement the required methods
3. Add wallet-specific event handling
4. Include comprehensive tests
5. Update documentation

### Adding a New Wallet Adapter

```typescript
import { BaseWalletAdapter } from '../base';

export class NewWalletAdapter extends BaseWalletAdapter {
  public readonly name = 'New Wallet';
  public readonly version = '1.0.0';
  public readonly provider: any;

  constructor(config: WalletAdapterConfig) {
    super(config);
    this.provider = this.getProvider();
    this.setupEventHandlers();
  }

  public async connect(): Promise<WalletConnectionState> {
    // Implementation
  }

  // ... implement other required methods
}
```

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Support

For issues and questions:
- Check the documentation
- Review the examples
- Open an issue on GitHub
- Contact the development team