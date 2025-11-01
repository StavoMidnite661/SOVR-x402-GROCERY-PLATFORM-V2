/**
 * Comprehensive Examples for Web3 Wallet Adapters
 * Demonstrates usage patterns for all supported wallets
 */

import {
  WalletAdapterFactory,
  createMetaMaskAdapter,
  createWalletConnectAdapter,
  createRainbowAdapter,
  createCoinbaseAdapter,
  createTrustAdapter,
  createPhantomAdapter,
  UniversalWalletManager,
  WalletType,
  WalletAdapterConfig
} from './index';

// Example 1: MetaMask Integration
async function metaMaskExample() {
  console.log('=== MetaMask Example ===');
  
  try {
    const metamaskAdapter = createMetaMaskAdapter({
      network: 'mainnet',
      supportedChains: ['ethereum', 'polygon', 'bsc'],
      autoConnect: true,
      debug: true
    });

    // Check if MetaMask is available
    if (!metamaskAdapter.isAvailable()) {
      console.log('MetaMask not available');
      return;
    }

    // Connect to wallet
    const connectionState = await metamaskAdapter.connect();
    console.log('Connected to MetaMask:', connectionState);

    // Get account and balance
    const account = await metamaskAdapter.getAccount();
    console.log('Account:', account);

    const balance = await metamaskAdapter.getBalance();
    console.log('Balance:', balance);

    // Send a transaction
    if (account) {
      const tx = await metamaskAdapter.sendTransaction({
        from: account,
        to: '0x1234567890123456789012345678901234567890',
        value: '0x1', // 1 Wei (small test amount)
        blockchain: 'ethereum',
        network: 'mainnet'
      });
      console.log('Transaction hash:', tx.hash);
    }

    // Listen for events
    metamaskAdapter.on('accountChanged', (newAccount) => {
      console.log('Account changed:', newAccount);
    });

    metamaskAdapter.on('chainChanged', (chainId) => {
      console.log('Chain changed:', chainId);
    });

    // Disconnect when done
    // await metamaskAdapter.disconnect();

  } catch (error) {
    console.error('MetaMask example failed:', error);
  }
}

// Example 2: WalletConnect v2 Integration
async function walletConnectExample() {
  console.log('\n=== WalletConnect v2 Example ===');
  
  try {
    const walletConnectAdapter = createWalletConnectAdapter({
      network: 'mainnet',
      supportedChains: ['ethereum', 'polygon', 'bsc'],
      projectConfig: {
        projectId: 'your-walletconnect-project-id',
        appName: 'My DApp',
        appDescription: 'A sample decentralized application',
        appUrl: 'https://my-dapp.com',
        appIcon: 'https://my-dapp.com/icon.png',
        chains: [1, 137, 56], // Ethereum, Polygon, BSC
        optionalChains: [11155111], // Sepolia testnet
        methods: ['eth_sendTransaction', 'eth_signTransaction', 'personal_sign'],
        events: ['chainChanged', 'accountsChanged']
      }
    });

    // Generate QR code for mobile wallets
    const connectionState = await walletConnectAdapter.connect();
    console.log('WalletConnect session established');

    if (walletConnectAdapter.getQRCodeUrl()) {
      const qrCode = await walletConnectAdapter.generateQRCode();
      console.log('QR Code generated for mobile connection');
    }

    // Get connected wallets
    const wallets = await walletConnectAdapter.getConnectedWallets();
    console.log('Connected wallets:', wallets);

    // Use the adapter for transactions
    const account = await walletConnectAdapter.getAccount();
    if (account) {
      const tx = await walletConnectAdapter.sendTransaction({
        from: account,
        to: '0x1234567890123456789012345678901234567890',
        value: '0x1',
        blockchain: 'ethereum',
        network: 'mainnet'
      });
      console.log('WalletConnect transaction:', tx.hash);
    }

  } catch (error) {
    console.error('WalletConnect example failed:', error);
  }
}

// Example 3: Mobile-First Rainbow Integration
async function rainbowExample() {
  console.log('\n=== Rainbow Example ===');
  
  try {
    const rainbowAdapter = createRainbowAdapter({
      network: 'mainnet',
      supportedChains: ['ethereum', 'polygon'],
      autoConnect: true,
      debug: true
    });

    // Rainbow works great on mobile
    if (rainbowAdapter.isMobile()) {
      console.log('Detected mobile environment - Rainbow is perfect!');
    }

    // Connect (works via provider or deep link)
    const connectionState = await rainbowAdapter.connect();
    console.log('Connected to Rainbow:', connectionState);

    // Rainbow-specific features
    const accounts = rainbowAdapter.getAccounts();
    const networks = rainbowAdapter.getNetworks();
    const currentNetwork = rainbowAdapter.getCurrentNetwork();
    
    console.log('Rainbow accounts:', accounts);
    console.log('Available networks:', networks);
    console.log('Current network:', currentNetwork);

    // Sign message (Rainbow handles this beautifully)
    if (connectionState.account) {
      const signature = await rainbowAdapter.signMessage('Hello from Rainbow!');
      console.log('Message signed:', signature);
    }

  } catch (error) {
    console.error('Rainbow example failed:', error);
  }
}

// Example 4: Universal Wallet Manager
async function universalManagerExample() {
  console.log('\n=== Universal Manager Example ===');
  
  try {
    const walletManager = new UniversalWalletManager({
      network: 'mainnet',
      supportedChains: ['ethereum', 'polygon', 'bsc'],
      autoDetect: true,
      priority: 'metamask',
      fallbackEnabled: true
    });

    // Initialize all available adapters
    const availableWallets = await walletManager.initialize();
    console.log('Available wallets:', availableWallets);

    // Get best available wallet
    const { adapter, connectionState } = await walletManager.connectBest();
    console.log('Connected to best wallet:', adapter.name);

    // Perform transactions
    if (connectionState.account) {
      // Get balance
      const balance = await adapter.getBalance();
      console.log('Balance:', balance);

      // Send transaction
      const tx = await adapter.sendTransaction({
        from: connectionState.account,
        to: '0x1234567890123456789012345678901234567890',
        value: '0x1',
        blockchain: 'ethereum',
        network: 'mainnet'
      });
      console.log('Transaction sent:', tx.hash);
    }

    // Switch between wallets
    if (availableWallets.length > 1) {
      const otherWallet = availableWallets.find(type => type !== 'metamask');
      if (otherWallet) {
        const { adapter: newAdapter } = await walletManager.switchAdapter(otherWallet);
        console.log('Switched to:', newAdapter.name);
      }
    }

    // Clean up when done
    // await walletManager.destroy();

  } catch (error) {
    console.error('Universal manager example failed:', error);
  }
}

// Example 5: React Component Pattern
function createReactComponent() {
  console.log('\n=== React Component Pattern ===');
  
  // This would be a real React component in practice
  const WalletConnectorComponent = {
    state: {
      adapter: null,
      account: null,
      balance: null,
      connected: false,
      error: null
    },

    async connectWallet() {
      try {
        const walletManager = new UniversalWalletManager({
          network: 'mainnet',
          supportedChains: ['ethereum'],
          autoDetect: true
        });

        const { adapter, connectionState } = await walletManager.connectBest();
        
        this.state.adapter = adapter;
        this.state.account = connectionState.account;
        this.state.connected = true;
        this.state.error = null;

        // Set up event listeners
        adapter.on('accountChanged', (account) => {
          this.state.account = account;
          console.log('Account updated:', account);
        });

        adapter.on('balanceChanged', (balance) => {
          this.state.balance = balance.nativeBalance;
          console.log('Balance updated:', balance.nativeBalance);
        });

        adapter.on('disconnected', () => {
          this.state.connected = false;
          this.state.adapter = null;
          console.log('Wallet disconnected');
        });

        // Get initial balance
        const balance = await adapter.getBalance();
        this.state.balance = balance.nativeBalance;

      } catch (error) {
        this.state.error = error.message;
        this.state.connected = false;
        console.error('Connection failed:', error);
      }
    },

    async sendTransaction(toAddress: string, amount: string) {
      if (!this.state.adapter || !this.state.account) {
        throw new Error('Wallet not connected');
      }

      const tx = await this.state.adapter.sendTransaction({
        from: this.state.account,
        to: toAddress,
        value: amount,
        blockchain: 'ethereum',
        network: 'mainnet'
      });

      console.log('Transaction sent:', tx.hash);
      return tx;
    },

    async disconnect() {
      if (this.state.adapter) {
        await this.state.adapter.disconnect();
        this.state.connected = false;
        this.state.adapter = null;
        this.state.account = null;
      }
    }
  };

  return WalletConnectorComponent;
}

// Example 6: Batch Operations
async function batchOperationsExample() {
  console.log('\n=== Batch Operations Example ===');
  
  try {
    const walletManager = new UniversalWalletManager({
      network: 'mainnet',
      supportedChains: ['ethereum'],
      autoDetect: true
    });

    const { adapter } = await walletManager.connectBest();
    
    // Get multiple balances
    if (adapter) {
      // Native token balance
      const nativeBalance = await adapter.getBalance();
      console.log('Native balance:', nativeBalance.nativeBalance);

      // Get token balances (if supported)
      if (adapter.getTokenBalances) {
        const tokenBalances = await adapter.getTokenBalances();
        console.log('Token balances:', tokenBalances);
      }

      // Get transaction history
      const transactions = await adapter.getTransactionHistory(10);
      console.log('Recent transactions:', transactions.length);

      // Sign multiple messages
      const messages = [
        'Hello Web3!',
        'This is a test signature',
        'Building the future of finance'
      ];

      for (const message of messages) {
        const signature = await adapter.signMessage(message);
        console.log(`Signed "${message}":`, signature.signature);
      }
    }

  } catch (error) {
    console.error('Batch operations failed:', error);
  }
}

// Example 7: Multi-Chain Operations
async function multiChainExample() {
  console.log('\n=== Multi-Chain Example ===');
  
  try {
    const walletManager = new UniversalWalletManager({
      network: 'mainnet',
      supportedChains: ['ethereum', 'polygon', 'bsc'],
      autoDetect: true
    });

    const { adapter, connectionState } = await walletManager.connectBest();
    
    if (adapter && connectionState.account) {
      // Switch between chains
      const chains = [
        { id: '0x1', name: 'Ethereum' },
        { id: '0x89', name: 'Polygon' },
        { id: '0x38', name: 'BSC' }
      ];

      for (const chain of chains) {
        try {
          await adapter.switchChain(chain.id);
          console.log(`Switched to ${chain.name}`);
          
          const balance = await adapter.getBalance();
          console.log(`${chain.name} balance:`, balance.nativeBalance);
          
        } catch (chainError) {
          console.log(`Failed to switch to ${chain.name}:`, chainError.message);
        }
      }

      // Add a custom chain
      const customChain = {
        chainId: 137,
        chainName: 'Polygon Mainnet',
        symbol: 'MATIC',
        decimals: 18,
        rpcUrl: 'https://polygon-rpc.com',
        blockExplorerUrl: 'https://polygonscan.com'
      };

      await adapter.addChain(customChain);
      console.log('Added custom chain:', customChain.chainName);
    }

  } catch (error) {
    console.error('Multi-chain example failed:', error);
  }
}

// Example 8: Error Handling and Fallbacks
async function errorHandlingExample() {
  console.log('\n=== Error Handling Example ===');
  
  try {
    const walletManager = new UniversalWalletManager({
      network: 'mainnet',
      supportedChains: ['ethereum'],
      autoDetect: true,
      fallbackEnabled: true
    });

    // Try to connect with detailed error handling
    let connected = false;
    let lastError: Error | null = null;

    const walletTypes: WalletType[] = [
      'metamask',
      'coinbase', 
      'trust',
      'phantom',
      'rainbow'
    ];

    for (const walletType of walletTypes) {
      try {
        console.log(`Attempting to connect to ${walletType}...`);
        
        if (walletManager.isAvailable(walletType)) {
          const { adapter, connectionState } = await walletManager.connect(walletType);
          console.log(`Successfully connected to ${walletType}`);
          
          // Test basic operations
          const account = await adapter.getAccount();
          const balance = await adapter.getBalance();
          
          console.log(`${walletType} account:`, account);
          console.log(`${walletType} balance:`, balance.nativeBalance);
          
          connected = true;
          break;
        }
      } catch (error) {
        console.log(`Failed to connect to ${walletType}:`, error.message);
        lastError = error as Error;
        continue;
      }
    }

    if (!connected) {
      console.error('All wallet connections failed');
      if (lastError) {
        console.error('Last error:', lastError.message);
      }
    }

    // Graceful cleanup
    await walletManager.destroy();

  } catch (error) {
    console.error('Error handling example failed:', error);
  }
}

// Example 9: Advanced Transaction Features
async function advancedTransactionExample() {
  console.log('\n=== Advanced Transaction Example ===');
  
  try {
    const walletManager = new UniversalWalletManager({
      network: 'mainnet',
      supportedChains: ['ethereum'],
      autoDetect: true
    });

    const { adapter, connectionState } = await walletManager.connectBest();
    
    if (adapter && connectionState.account) {
      // Advanced transaction with custom gas settings
      const advancedTx = await adapter.sendTransaction({
        from: connectionState.account,
        to: '0x1234567890123456789012345678901234567890',
        value: '0x2386f26fc10000', // 0.01 ETH
        data: '0x', // Contract interaction data
        gasLimit: '0x5208', // 21000 gas
        maxFeePerGas: '0x1f', // Priority fee
        blockchain: 'ethereum',
        network: 'mainnet',
        memo: 'Advanced transaction test'
      });

      console.log('Advanced transaction:', advancedTx);

      // Sign different types of messages
      const simpleMessage = await adapter.signMessage('Hello, Web3!');
      console.log('Simple message signature:', simpleMessage.signature);

      const typedData = {
        types: {
          EIP712Domain: [
            { name: 'name', type: 'string' },
            { name: 'version', type: 'string' },
            { name: 'chainId', type: 'uint256' },
            { name: 'verifyingContract', type: 'address' }
          ],
          Person: [
            { name: 'name', type: 'string' },
            { name: 'wallet', type: 'address' }
          ],
          Mail: [
            { name: 'from', type: 'Person' },
            { name: 'to', type: 'Person' },
            { name: 'contents', type: 'string' }
          ]
        },
        domain: {
          name: 'Ether Mail',
          version: '1',
          chainId: 1,
          verifyingContract: '0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC'
        },
        primaryType: 'Mail',
        message: {
          from: {
            name: 'Cow',
            wallet: '0xCD2a3d9F938E13CD947Ec05AbC7FEfDf0F836c58'
          },
          to: {
            name: 'Bob',
            wallet: '0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB'
          },
          contents: 'Hello, Bob!'
        }
      };

      const typedSignature = await adapter.signTypedData(typedData);
      console.log('Typed data signature:', typedSignature.signature);
    }

  } catch (error) {
    console.error('Advanced transaction example failed:', error);
  }
}

// Main execution function
async function runAllExamples() {
  console.log('Starting Web3 Wallet Adapter Examples...\n');
  
  try {
    // Run individual examples
    await metaMaskExample();
    await walletConnectExample();
    await rainbowExample();
    await universalManagerExample();
    
    // Show component pattern
    createReactComponent();
    await batchOperationsExample();
    await multiChainExample();
    await errorHandlingExample();
    await advancedTransactionExample();
    
    console.log('\n✅ All examples completed successfully!');
    
  } catch (error) {
    console.error('\n❌ Examples failed:', error);
  }
}

// Export examples for individual testing
export {
  metaMaskExample,
  walletConnectExample,
  rainbowExample,
  universalManagerExample,
  createReactComponent,
  batchOperationsExample,
  multiChainExample,
  errorHandlingExample,
  advancedTransactionExample
};

// Run examples if this file is executed directly
if (require.main === module) {
  runAllExamples().catch(console.error);
}