import { ethers } from 'ethers';
import winston from 'winston';
import Database from '../database/config';
import MessageQueueService from './MessageQueueService';
import { Transaction, Refund } from '../models/interfaces';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'blockchain-service' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/blockchain.log' })
  ]
});

export interface BlockchainConfig {
  name: string;
  chainId: number;
  rpcUrl: string;
  gasPrice: string;
  gasLimit: number;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
}

export interface TransactionResult {
  success: boolean;
  tx_hash?: string;
  status?: 'pending' | 'confirmed' | 'failed';
  confirmation_count?: number;
  gas_used?: string;
  gas_fee?: string;
  error?: string;
}

export interface SmartContract {
  address: string;
  abi: any[];
}

export class BlockchainService {
  private providers: Map<string, ethers.JsonRpcProvider> = new Map();
  private wallets: Map<string, ethers.Wallet> = new Map();
  private contracts: Map<string, SmartContract> = new Map();
  
  constructor(private mqService: MessageQueueService) {
    this.initializeBlockchains();
  }
  
  private initializeBlockchains(): void {
    // Initialize blockchain providers
    this.providers.set('ethereum', new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL));
    this.providers.set('polygon', new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL));
    this.providers.set('bsc', new ethers.JsonRpcProvider(process.env.BSC_RPC_URL));
    
    // Initialize wallets (would use actual private keys in production)
    const privateKey = process.env.BLOCKCHAIN_PRIVATE_KEY;
    if (privateKey) {
      for (const [name, provider] of this.providers) {
        this.wallets.set(name, new ethers.Wallet(privateKey, provider));
      }
    }
    
    // Initialize smart contracts
    this.initializeContracts();
    
    logger.info('Blockchain service initialized', {
      networks: Array.from(this.providers.keys())
    });
  }
  
  private initializeContracts(): void {
    // Payment contract ABI (simplified ERC-20 compatible)
    const paymentContractABI = [
      "function transfer(address to, uint256 amount) returns (bool)",
      "function transferFrom(address from, address to, uint256 amount) returns (bool)",
      "function approve(address spender, uint256 amount) returns (bool)",
      "function balanceOf(address account) view returns (uint256)",
      "function allowance(address owner, address spender) view returns (uint256)",
      "event Transfer(address indexed from, address indexed to, uint256 value)"
    ];
    
    // Add contract addresses for different networks
    const contracts = {
      ethereum: {
        address: process.env.ETHEREUM_PAYMENT_CONTRACT_ADDRESS || '',
        abi: paymentContractABI
      },
      polygon: {
        address: process.env.POLYGON_PAYMENT_CONTRACT_ADDRESS || '',
        abi: paymentContractABI
      },
      bsc: {
        address: process.env.BSC_PAYMENT_CONTRACT_ADDRESS || '',
        abi: paymentContractABI
      }
    };
    
    Object.entries(contracts).forEach(([network, contract]) => {
      if (contract.address) {
        this.contracts.set(network, contract);
      }
    });
  }
  
  async processTransaction(transactionId: string): Promise<TransactionResult> {
    const transaction = await this.getTransactionById(transactionId);
    if (!transaction) {
      throw new Error('Transaction not found');
    }
    
    if (!transaction.blockchain) {
      throw new Error('No blockchain specified for transaction');
    }
    
    logger.info('Processing blockchain transaction', {
      transaction_id: transactionId,
      blockchain: transaction.blockchain
    });
    
    try {
      let result: TransactionResult;
      
      switch (transaction.blockchain) {
        case 'ethereum':
          result = await this.processEthereumTransaction(transaction);
          break;
        case 'polygon':
          result = await this.processPolygonTransaction(transaction);
          break;
        case 'bsc':
          result = await this.processBSCTransaction(transaction);
          break;
        default:
          throw new Error(`Unsupported blockchain: ${transaction.blockchain}`);
      }
      
      // Update transaction with blockchain details
      await this.updateTransactionBlockchainData(transactionId, result);
      
      if (result.success) {
        // Publish success event
        await this.mqService.publish(
          'blockchain.events',
          'transaction.confirmed',
          this.mqService.createMessage('transaction.confirmed', {
            transaction_id: transactionId,
            blockchain: transaction.blockchain,
            tx_hash: result.tx_hash,
            confirmation_count: result.confirmation_count
          })
        );
      }
      
      return result;
      
    } catch (error) {
      logger.error('Blockchain transaction processing failed', {
        transaction_id: transactionId,
        error: error instanceof Error ? error.message : error
      });
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Transaction processing failed'
      };
    }
  }
  
  private async processEthereumTransaction(transaction: Transaction): Promise<TransactionResult> {
    try {
      const provider = this.providers.get('ethereum');
      const wallet = this.wallets.get('ethereum');
      const contract = this.contracts.get('ethereum');
      
      if (!provider || !wallet || !contract) {
        throw new Error('Ethereum service not properly configured');
      }
      
      // Simulate transaction processing
      // In reality, this would interact with actual smart contracts
      
      const gasPrice = await provider.getFeeData();
      const nonce = await provider.getTransactionCount(wallet.address);
      
      // Simulate transaction submission
      const mockTxHash = this.generateMockTransactionHash('ethereum');
      
      return {
        success: true,
        tx_hash: mockTxHash,
        status: 'pending',
        confirmation_count: 0,
        gas_fee: '0.01' // Mock gas fee
      };
      
    } catch (error) {
      logger.error('Ethereum transaction failed', error);
      throw error;
    }
  }
  
  private async processPolygonTransaction(transaction: Transaction): Promise<TransactionResult> {
    try {
      const provider = this.providers.get('polygon');
      const wallet = this.wallets.get('polygon');
      const contract = this.contracts.get('polygon');
      
      if (!provider || !wallet || !contract) {
        throw new Error('Polygon service not properly configured');
      }
      
      // Similar processing logic for Polygon
      const mockTxHash = this.generateMockTransactionHash('polygon');
      
      return {
        success: true,
        tx_hash: mockTxHash,
        status: 'pending',
        confirmation_count: 0,
        gas_fee: '0.001' // Polygon has lower gas fees
      };
      
    } catch (error) {
      logger.error('Polygon transaction failed', error);
      throw error;
    }
  }
  
  private async processBSCTransaction(transaction: Transaction): Promise<TransactionResult> {
    try {
      const provider = this.providers.get('bsc');
      const wallet = this.wallets.get('bsc');
      const contract = this.contracts.get('bsc');
      
      if (!provider || !wallet || !contract) {
        throw new Error('BSC service not properly configured');
      }
      
      const mockTxHash = this.generateMockTransactionHash('bsc');
      
      return {
        success: true,
        tx_hash: mockTxHash,
        status: 'pending',
        confirmation_count: 0,
        gas_fee: '0.005' // BSC gas fees
      };
      
    } catch (error) {
      logger.error('BSC transaction failed', error);
      throw error;
    }
  }
  
  async processRefund(transaction: Transaction, refund: Refund): Promise<TransactionResult> {
    logger.info('Processing blockchain refund', {
      transaction_id: transaction.id,
      refund_id: refund.id,
      amount: refund.amount,
      blockchain: transaction.blockchain
    });
    
    try {
      // For blockchain refunds, we would typically send tokens back
      // This is a simplified implementation
      
      const mockRefundTxHash = this.generateMockTransactionHash(
        transaction.blockchain || 'ethereum'
      );
      
      return {
        success: true,
        tx_hash: mockRefundTxHash,
        status: 'confirmed',
        confirmation_count: 1
      };
      
    } catch (error) {
      logger.error('Blockchain refund failed', {
        transaction_id: transaction.id,
        refund_id: refund.id,
        error: error instanceof Error ? error.message : error
      });
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Refund processing failed'
      };
    }
  }
  
  async getTransactionStatus(blockchain: string, txHash: string): Promise<any> {
    try {
      const provider = this.providers.get(blockchain);
      if (!provider) {
        throw new Error(`Unsupported blockchain: ${blockchain}`);
      }
      
      // For demo purposes, simulate transaction status
      // In reality, you'd use provider.getTransactionReceipt(txHash)
      
      const mockStatus = {
        hash: txHash,
        status: Math.random() > 0.1 ? 1 : 0, // 90% success rate
        confirmations: Math.floor(Math.random() * 10) + 1,
        blockNumber: Math.floor(Math.random() * 1000000) + 18000000
      };
      
      return mockStatus;
      
    } catch (error) {
      logger.error('Failed to get transaction status', {
        blockchain,
        tx_hash: txHash,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async waitForConfirmation(
    blockchain: string, 
    txHash: string, 
    requiredConfirmations: number = 3
  ): Promise<boolean> {
    logger.info('Waiting for transaction confirmation', {
      blockchain,
      tx_hash: txHash,
      required_confirmations: requiredConfirmations
    });
    
    const provider = this.providers.get(blockchain);
    if (!provider) {
      throw new Error(`Unsupported blockchain: ${blockchain}`);
    }
    
    let confirmations = 0;
    const maxAttempts = 30; // 5 minutes with 10-second intervals
    let attempts = 0;
    
    while (attempts < maxAttempts && confirmations < requiredConfirmations) {
      try {
        const receipt = await provider.getTransactionReceipt(txHash);
        
        if (receipt) {
          const currentBlock = await provider.getBlockNumber();
          confirmations = currentBlock - receipt.blockNumber;
          
          if (confirmations >= requiredConfirmations) {
            logger.info('Transaction confirmed', {
              blockchain,
              tx_hash: txHash,
              confirmations
            });
            
            return receipt.status === 1;
          }
        }
        
        await new Promise(resolve => setTimeout(resolve, 10000)); // Wait 10 seconds
        attempts++;
        
      } catch (error) {
        logger.warn('Error checking transaction status', {
          blockchain,
          tx_hash: txHash,
          attempt: attempts,
          error: error instanceof Error ? error.message : error
        });
        
        attempts++;
      }
    }
    
    logger.warn('Timeout waiting for transaction confirmation', {
      blockchain,
      tx_hash: txHash,
      attempts
    });
    
    return false;
  }
  
  async getBalance(address: string, blockchain: string): Promise<string> {
    try {
      const provider = this.providers.get(blockchain);
      if (!provider) {
        throw new Error(`Unsupported blockchain: ${blockchain}`);
      }
      
      const balance = await provider.getBalance(address);
      return ethers.formatEther(balance);
      
    } catch (error) {
      logger.error('Failed to get balance', {
        address,
        blockchain,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async estimateGas(
    to: string, 
    value: string, 
    blockchain: string
  ): Promise<string> {
    try {
      const provider = this.providers.get(blockchain);
      if (!provider) {
        throw new Error(`Unsupported blockchain: ${blockchain}`);
      }
      
      const wallet = this.wallets.get(blockchain);
      if (!wallet) {
        throw new Error('Wallet not configured for blockchain');
      }
      
      const gasEstimate = await provider.estimateGas({
        to,
        value: ethers.parseEther(value)
      });
      
      const gasPrice = await provider.getFeeData();
      const gasUsed = gasEstimate;
      const gasCost = gasUsed * gasPrice.gasPrice!;
      
      return ethers.formatEther(gasCost);
      
    } catch (error) {
      logger.error('Gas estimation failed', {
        to,
        value,
        blockchain,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async getNetworkInfo(blockchain: string): Promise<any> {
    try {
      const provider = this.providers.get(blockchain);
      if (!provider) {
        throw new Error(`Unsupported blockchain: ${blockchain}`);
      }
      
      const [network, gasPrice, blockNumber] = await Promise.all([
        provider.getNetwork(),
        provider.getFeeData(),
        provider.getBlockNumber()
      ]);
      
      return {
        name: network.name,
        chainId: network.chainId,
        blockNumber,
        gasPrice: gasPrice.gasPrice ? gasPrice.gasPrice.toString() : '0'
      };
      
    } catch (error) {
      logger.error('Failed to get network info', {
        blockchain,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  private async updateTransactionBlockchainData(
    transactionId: string, 
    result: TransactionResult
  ): Promise<void> {
    try {
      await Database.query(
        `UPDATE transactions 
         SET blockchain_transaction_id = $1,
             confirmation_count = $2,
             gas_fee = $3,
             updated_at = NOW()
         WHERE id = $4`,
        [
          result.tx_hash || null,
          result.confirmation_count || 0,
          result.gas_fee || null,
          transactionId
        ]
      );
      
      logger.info('Transaction blockchain data updated', {
        transaction_id: transactionId,
        tx_hash: result.tx_hash
      });
      
    } catch (error) {
      logger.error('Failed to update transaction blockchain data', {
        transaction_id: transactionId,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  private async getTransactionById(transactionId: string): Promise<Transaction | null> {
    const result = await Database.query(
      'SELECT * FROM transactions WHERE id = $1',
      [transactionId]
    );
    return result.rows[0] || null;
  }
  
  private generateMockTransactionHash(blockchain: string): string {
    const prefix = blockchain.substring(0, 2).toLowerCase();
    const hash = Array(64).fill(0).map(() => 
      Math.floor(Math.random() * 16).toString(16)
    ).join('');
    return `0x${hash}`;
  }
  
  async crossChainTransfer(
    sourceBlockchain: string,
    targetBlockchain: string,
    amount: string,
    recipientAddress: string
  ): Promise<TransactionResult> {
    logger.info('Initiating cross-chain transfer', {
      source_blockchain: sourceBlockchain,
      target_blockchain: targetBlockchain,
      amount,
      recipient_address: recipientAddress
    });
    
    try {
      // This would implement actual cross-chain bridge functionality
      // For now, simulate the process
      
      const bridgeTxHash = this.generateMockTransactionHash('bridge');
      
      return {
        success: true,
        tx_hash: bridgeTxHash,
        status: 'pending',
        confirmation_count: 0
      };
      
    } catch (error) {
      logger.error('Cross-chain transfer failed', {
        source_blockchain: sourceBlockchain,
        target_blockchain: targetBlockchain,
        error: error instanceof Error ? error.message : error
      });
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Cross-chain transfer failed'
      };
    }
  }
  
  async getSupportedNetworks(): Promise<string[]> {
    return Array.from(this.providers.keys());
  }
  
  async healthCheck(): Promise<boolean> {
    try {
      const checks = await Promise.allSettled(
        Array.from(this.providers.entries()).map(async ([name, provider]) => {
          const blockNumber = await provider.getBlockNumber();
          return { name, blockNumber };
        })
      );
      
      const healthyNetworks = checks.filter(check => 
        check.status === 'fulfilled'
      ).length;
      
      logger.info('Blockchain service health check', {
        total_networks: this.providers.size,
        healthy_networks: healthyNetworks
      });
      
      return healthyNetworks > 0;
      
    } catch (error) {
      logger.error('Blockchain service health check failed', error);
      return false;
    }
  }
}

export default new BlockchainService();
