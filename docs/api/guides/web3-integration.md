# Web3 Integration Guide

## Overview

SOVR provides comprehensive Web3 integration capabilities, enabling cryptocurrency payments, multi-chain support, and DeFi protocol connectivity. This guide covers cryptocurrency payment processing, smart contract integration, and blockchain connectivity.

## Supported Blockchains

### Networks
- **Ethereum** (Mainnet, Sepolia, Goerli)
- **Polygon** (Mainnet, Mumbai)
- **Arbitrum** (Mainnet, Arbitrum Goerli)
- **Optimism** (Mainnet, Optimism Goerli)
- **Base** (Mainnet, Base Goerli)

### Supported Tokens
- **Native Cryptocurrencies**: ETH, MATIC, ETH (Arbitrum), ETH (Optimism)
- **ERC-20 Tokens**: USDC, USDT, DAI, WBTC, and custom tokens
- **Stablecoins**: USDC, USDT, DAI, BUSD

## Core Web3 APIs

### Wallet Integration

#### MetaMask Integration
```javascript
// Connect to MetaMask and process crypto payment
async function connectMetaMaskAndPay(amount, recipientAddress) {
    // Check if MetaMask is installed
    if (typeof window.ethereum === 'undefined') {
        throw new Error('MetaMask is not installed');
    }
    
    // Request account access
    const accounts = await window.ethereum.request({
        method: 'eth_requestAccounts'
    });
    
    const userAddress = accounts[0];
    
    // Get current gas price
    const gasPrice = await window.ethereum.request({
        method: 'eth_gasPrice'
    });
    
    // Prepare transaction
    const transaction = {
        from: userAddress,
        to: recipientAddress,
        value: '0x' + Math.floor(amount * 1e18).toString(16), // Convert to wei
        gasPrice: gasPrice,
        gas: '21000', // Standard gas limit for ETH transfer
    };
    
    // Send transaction
    const txHash = await window.ethereum.request({
        method: 'eth_sendTransaction',
        params: [transaction]
    });
    
    return txHash;
}
```

#### SOVR Web3 API Integration
```javascript
const SovhrWeb3 = require('@sovhr/web3-sdk');

// Initialize SOVR Web3 client
const sovhrWeb3 = new SovhrWeb3({
    apiKey: process.env.SOVR_API_KEY,
    network: 'ethereum', // or 'polygon', 'arbitrum', etc.
    environment: 'mainnet' // or 'testnet'
});

// Get wallet balance
async function getWalletBalance(walletAddress, blockchain = 'ethereum', tokenAddress = null) {
    try {
        const balance = await sovhrWeb3.getBalance({
            walletAddress,
            blockchain,
            contractAddress: tokenAddress // optional, for ERC-20 tokens
        });
        
        return balance;
    } catch (error) {
        console.error('Failed to get balance:', error);
        throw error;
    }
}

// Example usage
getWalletBalance('0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1', 'ethereum')
    .then(balance => {
        console.log('ETH Balance:', balance.balance);
        console.log('USD Value:', balance.balanceInUSD);
    });
```

### Cryptocurrency Payment Processing

#### Create Crypto Payment
```javascript
async function createCryptoPayment(paymentData) {
    const {
        amount,
        currency,
        fromAddress,
        toAddress,
        blockchain,
        description,
        metadata
    } = paymentData;
    
    // Create payment through SOVR
    const payment = await sovhrWeb3.payments.create({
        amount: amount.toString(), // Amount in wei/smallest unit
        currency: currency, // e.g., 'ETH', 'USDC'
        fromAddress: fromAddress,
        toAddress: toAddress,
        blockchain: blockchain,
        description: description,
        metadata: metadata,
        gasPrice: 'auto', // or specific gas price in wei
        gasLimit: 'auto' // or specific gas limit
    });
    
    return payment;
}

// Example usage
const cryptoPayment = await createCryptoPayment({
    amount: 0.1, // 0.1 ETH
    currency: 'ETH',
    fromAddress: '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
    toAddress: '0x8ba1f109551bD432803012645Hac136c22b82b20',
    blockchain: 'ethereum',
    description: 'Premium subscription payment',
    metadata: {
        customerId: 'cust_1234567890',
        subscriptionId: 'sub_9876543210'
    }
});

console.log('Crypto Payment Created:', cryptoPayment);
```

#### ERC-20 Token Payments
```javascript
async function createERC20Payment(paymentData) {
    const {
        tokenAddress, // ERC-20 token contract address
        amount, // Amount in token units (not wei)
        decimals, // Token decimals (e.g., 6 for USDC)
        fromAddress,
        toAddress,
        blockchain
    } = paymentData;
    
    // Convert amount to wei
    const amountInWei = (BigInt(amount) * BigInt(10 ** decimals)).toString();
    
    const payment = await sovhrWeb3.payments.createTokenPayment({
        tokenAddress: tokenAddress,
        amount: amountInWei,
        fromAddress: fromAddress,
        toAddress: toAddress,
        blockchain: blockchain
    });
    
    return payment;
}

// Example: Pay with USDC
const usdcPayment = await createERC20Payment({
    tokenAddress: '0xA0b86a33E6B39eb79ce029c6aDc257B1D5B7e0a1', // USDC contract
    amount: 100, // 100 USDC
    decimals: 6, // USDC has 6 decimals
    fromAddress: '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
    toAddress: '0x8ba1f109551bD432803012645Hac136c22b82b20',
    blockchain: 'ethereum'
});
```

### Smart Contract Integration

#### Contract Interaction
```javascript
const { ethers } = require('ethers');

// ABI for common payment contract
const PaymentContractABI = [
    "function makePayment(address token, uint256 amount, string description) public returns (bool)",
    "function getPayment(uint256 paymentId) public view returns (address, uint256, uint256, string)",
    "event PaymentMade(address indexed payer, address indexed token, uint256 amount, uint256 paymentId)"
];

class SmartContractPayment {
    constructor(contractAddress, privateKey, rpcUrl) {
        this.provider = new ethers.providers.JsonRpcProvider(rpcUrl);
        this.wallet = new ethers.Wallet(privateKey, this.provider);
        this.contract = new ethers.Contract(contractAddress, PaymentContractABI, this.wallet);
    }
    
    async makePayment(tokenAddress, amount, description) {
        // Convert amount to wei if necessary
        const amountInWei = ethers.utils.parseUnits(amount.toString(), 18);
        
        // Call smart contract method
        const tx = await this.contract.makePayment(tokenAddress, amountInWei, description);
        const receipt = await tx.wait();
        
        return {
            transactionHash: receipt.transactionHash,
            blockNumber: receipt.blockNumber,
            gasUsed: receipt.gasUsed.toString()
        };
    }
    
    async getPayment(paymentId) {
        const payment = await this.contract.getPayment(paymentId);
        return {
            payer: payment[0],
            token: payment[1],
            amount: payment[2].toString(),
            description: payment[3]
        };
    }
    
    // Listen for payment events
    onPaymentMade(callback) {
        this.contract.on('PaymentMade', (payer, token, amount, paymentId, event) => {
            callback({
                payer: payer,
                token: token,
                amount: amount.toString(),
                paymentId: paymentId.toString(),
                transactionHash: event.transactionHash,
                blockNumber: event.blockNumber
            });
        });
    }
}

// Usage example
const paymentContract = new SmartContractPayment(
    '0x1234567890123456789012345678901234567890', // Contract address
    'your_private_key', // Wallet private key
    'https://mainnet.infura.io/v3/YOUR_PROJECT_ID' // RPC URL
);

// Make a payment through smart contract
const result = await paymentContract.makePayment(
    '0xA0b86a33E6B39eb79ce029c6aDc257B1D5B7e0a1', // USDC token
    100, // 100 tokens
    'Premium subscription'
);

console.log('Smart Contract Payment:', result);
```

#### DeFi Integration

##### Uniswap V3 Integration
```javascript
const { ethers } = require('ethers');
const IUniswapV3Router = require('@uniswap/v3-core/contracts/interfaces/IUniswapV3Router.sol/IUniswapV3Router.json');
const IERC20 = require('@openzeppelin/contracts/token/ERC20/IERC20.sol/IERC20.json');

class UniswapIntegration {
    constructor(routerAddress, privateKey, provider) {
        this.router = new ethers.Contract(routerAddress, IUniswapV3Router.abi, provider);
        this.provider = provider;
        this.wallet = new ethers.Wallet(privateKey, provider);
    }
    
    async swapTokens(tokenIn, tokenOut, amountIn, minAmountOut, deadline) {
        // Approve token spending
        const tokenInContract = new ethers.Contract(tokenIn, IERC20.abi, this.wallet);
        await tokenInContract.approve(this.router.address, amountIn);
        
        // Prepare swap parameters
        const swapParams = {
            tokenIn: tokenIn,
            tokenOut: tokenOut,
            fee: 3000, // 0.3% fee tier
            recipient: this.wallet.address,
            deadline: deadline,
            amountIn: amountIn,
            amountOutMinimum: minAmountOut,
            sqrtPriceLimitX96: 0
        };
        
        // Execute swap
        const tx = await this.router.exactInputSingle(swapParams);
        const receipt = await tx.wait();
        
        return {
            transactionHash: receipt.transactionHash,
            amountIn: amountIn.toString(),
            amountOutMinimum: minAmountOut.toString()
        };
    }
    
    async getQuote(tokenIn, tokenOut, amountIn) {
        const quote = await this.router.quoteExactInputSingle(
            tokenIn,
            tokenOut,
            3000, // 0.3% fee
            amountIn,
            0
        );
        
        return quote.toString();
    }
}

// Usage example
const uniswap = new UniswapIntegration(
    '0xE592427A0AEce92De3Edee1F18E0157C05861564', // Uniswap V3 Router
    'your_private_key',
    'https://mainnet.infura.io/v3/YOUR_PROJECT_ID'
);

// Swap ETH for USDC
const result = await uniswap.swapTokens(
    ethers.constants.AddressZero, // ETH address (zero address)
    '0xA0b86a33E6B39eb79ce029c6aDc257B1D5B7e0a1', // USDC
    ethers.utils.parseEther('0.1'), // 0.1 ETH
    ethers.utils.parseUnits('180', 6), // Minimum 180 USDC
    Math.floor(Date.now() / 1000) + 300 // 5 minute deadline
);
```

### Multi-Chain Support

#### Cross-Chain Payments
```javascript
class CrossChainPayment {
    constructor(sovhrWeb3) {
        this.sovhr = sovhrWeb3;
        this.bridges = {
            ethereumToPolygon: '0xa0c68c638235ee32657e8f720a23cecfc8fc78d8', // Polygon Bridge
            ethereumToArbitrum: '0x72ec1969a8b4ffc3afd4c650fd2df52e058c7d23' // Arbitrum Bridge
        };
    }
    
    async bridgePayment(sourceChain, targetChain, tokenAddress, amount) {
        // Create bridge transaction
        const bridgeTx = await this.sovhr.bridge.createBridgeTransaction({
            sourceChain: sourceChain,
            targetChain: targetChain,
            tokenAddress: tokenAddress,
            amount: amount,
            recipient: await this.sovhr.getWalletAddress() // Your wallet on target chain
        });
        
        return bridgeTx;
    }
    
    async synchronizePayment(sourceTxHash, targetChain) {
        // Wait for source transaction confirmation
        await this.sovhr.waitForConfirmation(sourceTxHash);
        
        // Process on target chain
        const synchronizedPayment = await this.sovhr.processSynchronizedPayment({
            sourceTransaction: sourceTxHash,
            targetChain: targetChain
        });
        
        return synchronizedPayment;
    }
}

// Usage: Bridge ETH from Ethereum to Polygon
const crossChain = new CrossChainPayment(sovhrWeb3);

const bridgeTx = await crossChain.bridgePayment(
    'ethereum',
    'polygon',
    '0x0000000000000000000000000000000000001010', // MATIC token
    ethers.utils.parseEther('1') // 1 MATIC
);

console.log('Bridge Transaction:', bridgeTx);
```

### Web3 Compliance & Security

#### Transaction Validation
```javascript
class Web3ComplianceValidator {
    constructor(sovhrClient) {
        this.sovhr = sovhrClient;
        this.blacklistedAddresses = new Set([
            '0x123...', // Add known blacklisted addresses
            '0x456...'
        ]);
    }
    
    async validateTransaction(txData) {
        const validations = [];
        
        // Check address blacklist
        if (this.blacklistedAddresses.has(txData.from) || this.blacklistedAddresses.has(txData.to)) {
            validations.push({
                type: 'blacklist_violation',
                severity: 'critical',
                message: 'Transaction involves blacklisted address'
            });
        }
        
        // Check transaction amount (AML compliance)
        if (parseFloat(txData.amount) > 10000) { // $10k threshold
            validations.push({
                type: 'large_transaction',
                severity: 'high',
                message: 'Large transaction requires enhanced due diligence'
            });
        }
        
        // Check smart contract safety
        if (txData.to && txData.data) {
            const contractCheck = await this.validateSmartContract(txData.to);
            if (!contractCheck.isSafe) {
                validations.push({
                    type: 'unsafe_contract',
                    severity: 'medium',
                    message: 'Transaction interacts with unverified or unsafe contract'
                });
            }
        }
        
        return {
            isValid: validations.length === 0,
            validations: validations
        };
    }
    
    async validateSmartContract(contractAddress) {
        try {
            // Check if contract is verified on Etherscan
            const verification = await this.sovhr.getContractVerification(contractAddress);
            
            // Check contract age (newer contracts may be riskier)
            const contractAge = await this.sovhr.getContractAge(contractAddress);
            
            // Check for common vulnerability patterns
            const securityScan = await this.sovhr.scanContractSecurity(contractAddress);
            
            return {
                isVerified: verification.isVerified,
                ageInDays: contractAge.days,
                securityScore: securityScan.score,
                vulnerabilities: securityScan.vulnerabilities,
                isSafe: verification.isVerified && securityScan.score > 80
            };
        } catch (error) {
            return {
                isVerified: false,
                isSafe: false,
                error: error.message
            };
        }
    }
}
```

#### Wallet Screening
```javascript
class WalletScreening {
    constructor(sovhrClient) {
        this.sovhr = sovhrClient;
        this.sanctionsList = ['0x123...', '0x456...']; // OFAC sanctions list
        this.exchangeWallets = new Set(['0x789...']); // Known exchange wallets
    }
    
    async screenWallet(walletAddress) {
        const screening = {
            walletAddress: walletAddress,
            isSanctioned: false,
            riskLevel: 'low',
            flags: []
        };
        
        // Check sanctions list
        if (this.sanctionsList.includes(walletAddress.toLowerCase())) {
            screening.isSanctioned = true;
            screening.riskLevel = 'critical';
            screening.flags.push('sanctioned_entity');
        }
        
        // Check for exchange wallet
        if (this.exchangeWallets.has(walletAddress.toLowerCase())) {
            screening.flags.push('exchange_wallet');
        }
        
        // Analyze transaction history
        const history = await this.sovhr.getTransactionHistory(walletAddress);
        screening.transactionCount = history.length;
        screening.totalVolume = history.reduce((sum, tx) => sum + parseFloat(tx.value), 0);
        
        // Check for mixer/tumbler usage (red flag)
        const mixerTransactions = history.filter(tx => this.isMixerTransaction(tx));
        if (mixerTransactions.length > 0) {
            screening.flags.push('mixer_usage');
            screening.riskLevel = 'high';
        }
        
        // Calculate risk score
        screening.riskScore = this.calculateRiskScore(screening);
        
        return screening;
    }
    
    isMixerTransaction(tx) {
        // Check if transaction involves known mixers
        const mixers = ['0x123...', '0x456...'];
        return mixers.includes(tx.to?.toLowerCase()) || mixers.includes(tx.from?.toLowerCase());
    }
    
    calculateRiskScore(screening) {
        let score = 0;
        
        if (screening.flags.includes('sanctioned_entity')) score += 100;
        if (screening.flags.includes('mixer_usage')) score += 30;
        if (screening.flags.includes('exchange_wallet')) score += 5;
        
        return Math.min(score, 100);
    }
}
```

### Web3 Webhooks

#### Handling Web3 Events
```javascript
// Web3 webhook endpoint
app.post('/webhooks/web3', async (req, res) => {
    const event = req.body;
    
    switch (event.type) {
        case 'crypto.payment.completed':
            await handleCryptoPaymentCompleted(event.data);
            break;
            
        case 'crypto.payment.failed':
            await handleCryptoPaymentFailed(event.data);
            break;
            
        case 'smart.contract.interaction':
            await handleSmartContractInteraction(event.data);
            break;
            
        case 'bridge.transaction':
            await handleBridgeTransaction(event.data);
            break;
            
        case 'compliance.violation.web3':
            await handleWeb3ComplianceViolation(event.data);
            break;
    }
    
    res.status(200).send('OK');
});

async function handleCryptoPaymentCompleted(paymentData) {
    // Update order status
    const order = await updateOrderFromCryptoPayment(paymentData);
    
    // Log transaction for audit
    await logCryptoTransaction({
        transactionHash: paymentData.transactionHash,
        blockNumber: paymentData.blockNumber,
        amount: paymentData.amount,
        currency: paymentData.currency,
        fromAddress: paymentData.fromAddress,
        toAddress: paymentData.toAddress,
        status: 'completed'
    });
    
    // Send confirmation to customer
    await sendPaymentConfirmation({
        customerId: order.customerId,
        paymentId: paymentData.id,
        transactionHash: paymentData.transactionHash,
        amount: paymentData.amount,
        currency: paymentData.currency,
        explorerUrl: `https://etherscan.io/tx/${paymentData.transactionHash}`
    });
}
```

### Testing Web3 Integration

#### Test Environment Setup
```javascript
// Test configuration for Web3
const testConfig = {
    ethereum: {
        rpcUrl: 'https://sepolia.infura.io/v3/YOUR_PROJECT_ID',
        explorer: 'https://sepolia.etherscan.io',
        usdcContract: '0x94b008aA00579c1307B0EF2c499aD98a8ce58e58', // Sepolia USDC
        wethContract: '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14' // Sepolia WETH
    },
    polygon: {
        rpcUrl: 'https://polygon-mumbai.g.alchemy.com/v2/YOUR_PROJECT_ID',
        explorer: 'https://mumbai.polygonscan.com',
        usdcContract: '0x2058A9D7613eEE744279e3856Ef0eAda5FCbaA7e' // Mumbai USDC
    }
};

// Test functions
async function testWeb3Integration() {
    console.log('🧪 Testing Web3 Integration...');
    
    // Test 1: Get wallet balance
    const balance = await sovhrWeb3.getBalance({
        walletAddress: '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
        blockchain: 'ethereum'
    });
    console.log('✅ Wallet Balance Test:', balance);
    
    // Test 2: Create crypto payment
    const payment = await sovhrWeb3.payments.create({
        amount: '100000000000000000', // 0.1 ETH in wei
        currency: 'ETH',
        fromAddress: '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
        toAddress: '0x8ba1f109551bD432803012645Hac136c22b82b20',
        blockchain: 'ethereum',
        testMode: true
    });
    console.log('✅ Crypto Payment Test:', payment);
    
    // Test 3: ERC-20 token payment
    const erc20Payment = await sovhrWeb3.payments.createTokenPayment({
        tokenAddress: testConfig.ethereum.usdcContract,
        amount: '1000000', // 1 USDC (6 decimals)
        fromAddress: '0x742d35Cc6634C0532925a3b8D47B87b7dE82b2F1',
        toAddress: '0x8ba1f109551bD432803012645Hac136c22b82b20',
        blockchain: 'ethereum',
        testMode: true
    });
    console.log('✅ ERC-20 Payment Test:', erc20Payment);
}

// Run tests
testWeb3Integration().catch(console.error);
```

## Best Practices

### Security
1. **Never expose private keys** in client-side code
2. **Use hardware wallets** for production payments
3. **Validate all addresses** before sending transactions
4. **Implement transaction signing** on secure backend

### Gas Optimization
1. **Estimate gas** before sending transactions
2. **Use appropriate gas limits** to prevent overpayment
3. **Monitor gas prices** and time transactions accordingly
4. **Consider L2 solutions** for lower fees

### User Experience
1. **Provide clear transaction status** updates
2. **Show estimated confirmation time** to users
3. **Handle network congestion** gracefully
4. **Support multiple wallets** (MetaMask, WalletConnect, etc.)

### Compliance
1. **Screen all addresses** for sanctions compliance
2. **Monitor transaction patterns** for AML compliance
3. **Maintain audit logs** for all blockchain interactions
4. **Implement KYC** for high-value transactions

## Support

For Web3 integration support:
- **Email**: web3-support@sovhr.financial
- **Documentation**: https://docs.sovhr.financial/web3
- **Discord**: https://discord.gg/sovhr-web3
- **GitHub**: https://github.com/sovhr/web3-integrations

## Additional Resources

- **Web3 Libraries**: ethers.js, web3.js, viem
- **WalletConnect**: https://walletconnect.org/
- **MetaMask Integration**: https://docs.metamask.io/
- **Chainlink Price Feeds**: https://docs.chain.link/
- **OpenZeppelin Contracts**: https://docs.openzeppelin.com/