/**
 * Blockchain provider management for Ethereum, Polygon, and BSC
 * Handles Web3 connections, provider management, and network operations
 */

import { ethers } from 'ethers';
import Web3 from 'web3';
import { HTTPProvider, WebsocketProvider } from 'web3-providers';
import NodeCache from 'node-cache';
import { auditLogger } from '../security/audit';
import {
  Web3ProviderConfig,
  BlockchainType,
  TransactionRequest,
  TransactionResponse,
  WalletBalance,
  TokenBalance
} from '../types';

export interface NetworkConfig {
  name: string;
  chainId: number;
  rpcUrls: string[];
  blockExplorerUrls: string[];
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  status: 'active' | 'deprecated' | 'testnet';
}

export interface GasPriceInfo {
  slow: string;
  standard: string;
  fast: string;
  instant: string;
  timestamp: Date;
}

export interface BlockInfo {
  number: number;
  hash: string;
  timestamp: Date;
  transactions: number;
  gasUsed: string;
  gasLimit: string;
}

export class BlockchainProviderManager {
  private static instance: BlockchainProviderManager;
  private providers: Map<BlockchainType, Map<string, ethers.JsonRpcProvider>> = new Map();
  private web3Instances: Map<BlockchainType, Web3> = new Map();
  private gasPriceCache: NodeCache;
  private blockCache: NodeCache;
  private transactionCache: NodeCache;

  private constructor() {
    this.gasPriceCache = new NodeCache({ stdTTL: 30 }); // 30 seconds
    this.blockCache = new NodeCache({ stdTTL: 10 }); // 10 seconds
    this.transactionCache = new NodeCache({ stdTTL: 60 }); // 1 minute
    this.initializeProviders();
  }

  public static getInstance(): BlockchainProviderManager {
    if (!BlockchainProviderManager.instance) {
      BlockchainProviderManager.instance = new BlockchainProviderManager();
    }
    return BlockchainProviderManager.instance;
  }

  private initializeProviders(): void {
    // Initialize Ethereum mainnet and testnet
    this.setupBlockchainProvider(BlockchainType.ETHEREUM, 'mainnet', process.env.ETHEREUM_RPC_URL);
    this.setupBlockchainProvider(BlockchainType.ETHEREUM, 'testnet', process.env.ETHEREUM_TESTNET_RPC_URL);

    // Initialize Polygon mainnet and testnet
    this.setupBlockchainProvider(BlockchainType.POLYGON, 'mainnet', process.env.POLYGON_RPC_URL);
    this.setupBlockchainProvider(BlockchainType.POLYGON, 'testnet', process.env.POLYGON_TESTNET_RPC_URL);

    // Initialize BSC mainnet and testnet
    this.setupBlockchainProvider(BlockchainType.BSC, 'mainnet', process.env.BSC_RPC_URL);
    this.setupBlockchainProvider(BlockchainType.BSC, 'testnet', process.env.BSC_TESTNET_RPC_URL);

    auditLogger.logSystemEvent({
      component: 'blockchain',
      action: 'providers_initialized',
      status: 'success',
      message: 'All blockchain providers initialized'
    });
  }

  private setupBlockchainProvider(
    blockchain: BlockchainType,
    network: string,
    rpcUrl?: string
  ): void {
    if (!rpcUrl) {
      console.warn(`No RPC URL provided for ${blockchain} ${network}`);
      return;
    }

    try {
      // Initialize ethers provider
      const provider = new ethers.JsonRpcProvider(rpcUrl);
      
      if (!this.providers.has(blockchain)) {
        this.providers.set(blockchain, new Map());
      }
      
      this.providers.get(blockchain)!.set(network, provider);

      // Initialize Web3 instance
      const web3 = new Web3(rpcUrl);
      this.web3Instances.set(blockchain, web3);

      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'provider_setup',
        status: 'success',
        message: `${blockchain} ${network} provider initialized`,
        metadata: { blockchain, network, rpcUrl }
      });

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'provider_setup_error',
        status: 'failure',
        message: `Failed to setup ${blockchain} ${network} provider: ${error.message}`,
        metadata: { blockchain, network, error: error.message }
      });
    }
  }

  /**
   * Get provider for specific blockchain and network
   */
  public getProvider(blockchain: BlockchainType, network: 'mainnet' | 'testnet'): ethers.JsonRpcProvider | null {
    const blockchainProviders = this.providers.get(blockchain);
    return blockchainProviders ? blockchainProviders.get(network) || null : null;
  }

  /**
   * Get Web3 instance for specific blockchain
   */
  public getWeb3Instance(blockchain: BlockchainType): Web3 | null {
    return this.web3Instances.get(blockchain) || null;
  }

  /**
   * Get current gas price for blockchain
   */
  public async getGasPrice(blockchain: BlockchainType, network: 'mainnet' | 'testnet'): Promise<GasPriceInfo> {
    const cacheKey = `gasprice:${blockchain}:${network}`;
    const cached = this.gasPriceCache.get<GasPriceInfo>(cacheKey);
    
    if (cached) {
      return cached;
    }

    try {
      const provider = this.getProvider(blockchain, network);
      if (!provider) {
        throw new Error(`Provider not available for ${blockchain} ${network}`);
      }

      const gasPrice = await provider.getFeeData();
      
      const gasPriceInfo: GasPriceInfo = {
        slow: gasPrice.gasPrice ? ethers.formatUnits(gasPrice.gasPrice, 'gwei') : '0',
        standard: gasPrice.gasPrice ? ethers.formatUnits(gasPrice.gasPrice.mul(120).div(100), 'gwei') : '0',
        fast: gasPrice.gasPrice ? ethers.formatUnits(gasPrice.gasPrice.mul(150).div(100), 'gwei') : '0',
        instant: gasPrice.gasPrice ? ethers.formatUnits(gasPrice.gasPrice.mul(200).div(100), 'gwei') : '0',
        timestamp: new Date()
      };

      this.gasPriceCache.set(cacheKey, gasPriceInfo);
      return gasPriceInfo;

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'gasprice_error',
        status: 'failure',
        message: `Failed to get gas price for ${blockchain} ${network}: ${error.message}`,
        metadata: { blockchain, network, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Get current block information
   */
  public async getBlockInfo(blockchain: BlockchainType, network: 'mainnet' | 'testnet'): Promise<BlockInfo> {
    const cacheKey = `block:${blockchain}:${network}`;
    const cached = this.blockCache.get<BlockInfo>(cacheKey);
    
    if (cached) {
      return cached;
    }

    try {
      const provider = this.getProvider(blockchain, network);
      if (!provider) {
        throw new Error(`Provider not available for ${blockchain} ${network}`);
      }

      const blockNumber = await provider.getBlockNumber();
      const block = await provider.getBlock(blockNumber);
      
      if (!block) {
        throw new Error('Block not found');
      }

      const blockInfo: BlockInfo = {
        number: block.number || 0,
        hash: block.hash || '',
        timestamp: new Date(block.timestamp * 1000),
        transactions: block.transactions?.length || 0,
        gasUsed: block.gasUsed?.toString() || '0',
        gasLimit: block.gasLimit?.toString() || '0'
      };

      this.blockCache.set(cacheKey, blockInfo);
      return blockInfo;

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'block_info_error',
        status: 'failure',
        message: `Failed to get block info for ${blockchain} ${network}: ${error.message}`,
        metadata: { blockchain, network, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Get account balance
   */
  public async getBalance(
    address: string,
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet',
    includeTokens: boolean = false
  ): Promise<WalletBalance> {
    try {
      const provider = this.getProvider(blockchain, network);
      if (!provider) {
        throw new Error(`Provider not available for ${blockchain} ${network}`);
      }

      // Get native token balance
      const balanceWei = await provider.getBalance(address);
      const balance = ethers.formatEther(balanceWei);

      const result: WalletBalance = {
        walletAddress: address,
        blockchain,
        network,
        nativeBalance: balance,
        tokenBalances: [],
        lastUpdated: new Date()
      };

      // Get token balances if requested
      if (includeTokens) {
        result.tokenBalances = await this.getTokenBalances(address, blockchain, network);
      }

      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'balance_check',
        status: 'success',
        message: `Balance check for ${address} on ${blockchain} ${network}`,
        metadata: { address, blockchain, network, balance }
      });

      return result;

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'balance_check_error',
        status: 'failure',
        message: `Failed to get balance for ${address} on ${blockchain} ${network}: ${error.message}`,
        metadata: { address, blockchain, network, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Get token balances for an address
   */
  public async getTokenBalances(
    address: string,
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet'
  ): Promise<TokenBalance[]> {
    try {
      // This is a simplified implementation
      // In a real implementation, you would query multiple token contracts
      const commonTokens = this.getCommonTokens(blockchain, network);
      const tokenBalances: TokenBalance[] = [];

      const provider = this.getProvider(blockchain, network);
      if (!provider) {
        return tokenBalances;
      }

      for (const token of commonTokens) {
        try {
          // This would typically involve calling ERC20 balanceOf method
          // For now, returning empty array
          // tokenBalances.push({
          //   tokenAddress: token.address,
          //   tokenSymbol: token.symbol,
          //   tokenName: token.name,
          //   decimals: token.decimals,
          //   balance: '0'
          // });
        } catch (error) {
          // Continue with next token
          continue;
        }
      }

      return tokenBalances;

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'token_balances_error',
        status: 'failure',
        message: `Failed to get token balances for ${address}: ${error.message}`,
        metadata: { address, blockchain, network, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Estimate gas for transaction
   */
  public async estimateGas(
    transaction: TransactionRequest,
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet'
  ): Promise<string> {
    try {
      const provider = this.getProvider(blockchain, network);
      if (!provider) {
        throw new Error(`Provider not available for ${blockchain} ${network}`);
      }

      const tx: ethers.TransactionRequest = {
        to: transaction.to,
        value: ethers.parseEther(transaction.value),
        data: transaction.data || '0x'
      };

      if (transaction.gasLimit) {
        tx.gasLimit = BigInt(transaction.gasLimit);
      }

      if (transaction.gasPrice) {
        tx.gasPrice = BigInt(transaction.gasPrice);
      }

      const gasEstimate = await provider.estimateGas(tx);
      return gasEstimate.toString();

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'gas_estimate_error',
        status: 'failure',
        message: `Failed to estimate gas: ${error.message}`,
        metadata: { transaction, blockchain, network, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Send transaction
   */
  public async sendTransaction(
    transaction: TransactionRequest,
    privateKey: string,
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet'
  ): Promise<TransactionResponse> {
    try {
      const provider = this.getProvider(blockchain, network);
      if (!provider) {
        throw new Error(`Provider not available for ${blockchain} ${network}`);
      }

      const wallet = new ethers.Wallet(privateKey, provider);

      const tx: ethers.TransactionRequest = {
        to: transaction.to,
        value: ethers.parseEther(transaction.value),
        data: transaction.data || '0x'
      };

      // Set gas parameters if provided
      if (transaction.gasLimit) {
        tx.gasLimit = BigInt(transaction.gasLimit);
      }

      if (transaction.gasPrice) {
        tx.gasPrice = BigInt(transaction.gasPrice);
      }

      if (transaction.maxFeePerGas && transaction.maxPriorityFeePerGas) {
        tx.maxFeePerGas = BigInt(transaction.maxFeePerGas);
        tx.maxPriorityFeePerGas = BigInt(transaction.maxPriorityFeePerGas);
      }

      const transactionResponse = await wallet.sendTransaction(tx);
      
      // Wait for confirmation
      const receipt = await transactionResponse.wait();

      const result: TransactionResponse = {
        hash: transactionResponse.hash,
        status: receipt?.status === 1 ? 'confirmed' : 'failed',
        blockchain,
        network,
        from: transaction.from,
        to: transaction.to,
        value: transaction.value,
        gasUsed: receipt?.gasUsed?.toString(),
        gasPrice: receipt?.gasPrice?.toString(),
        blockNumber: receipt?.blockNumber,
        confirmations: receipt?.confirmations || 1,
        timestamp: new Date(),
        fees: receipt?.gasUsed && receipt?.gasPrice ? 
          ethers.formatEther(receipt.gasUsed * receipt.gasPrice) : '0'
      };

      auditLogger.logTransactionEvent({
        userId: 'system',
        walletId: 'system',
        transactionHash: result.hash,
        type: 'initiated',
        from: result.from,
        to: result.to,
        value: result.value,
        blockchain,
        success: result.status === 'confirmed',
        ipAddress: 'system',
        userAgent: 'blockchain-provider'
      });

      return result;

    } catch (error) {
      auditLogger.logTransactionEvent({
        userId: 'system',
        walletId: 'system',
        type: 'failed',
        from: transaction.from,
        to: transaction.to,
        value: transaction.value,
        blockchain,
        success: false,
        ipAddress: 'system',
        userAgent: 'blockchain-provider'
      });

      throw error;
    }
  }

  /**
   * Get transaction by hash
   */
  public async getTransaction(
    hash: string,
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet'
  ): Promise<TransactionResponse | null> {
    try {
      const provider = this.getProvider(blockchain, network);
      if (!provider) {
        throw new Error(`Provider not available for ${blockchain} ${network}`);
      }

      const tx = await provider.getTransaction(hash);
      if (!tx) {
        return null;
      }

      const receipt = await provider.getTransactionReceipt(hash);

      return {
        hash: tx.hash,
        status: receipt?.status === 1 ? 'confirmed' : 'pending',
        blockchain,
        network,
        from: tx.from || '',
        to: tx.to || '',
        value: ethers.formatEther(tx.value),
        gasUsed: receipt?.gasUsed?.toString(),
        gasPrice: tx.gasPrice?.toString(),
        blockNumber: receipt?.blockNumber,
        confirmations: receipt?.confirmations || 0,
        timestamp: new Date(),
        fees: receipt?.gasUsed && tx.gasPrice ? 
          ethers.formatEther(receipt.gasUsed * tx.gasPrice) : '0'
      };

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'transaction_fetch_error',
        status: 'failure',
        message: `Failed to get transaction ${hash}: ${error.message}`,
        metadata: { hash, blockchain, network, error: error.message }
      });
      return null;
    }
  }

  /**
   * Get transaction history for an address
   */
  public async getTransactionHistory(
    address: string,
    blockchain: BlockchainType,
    network: 'mainnet' | 'testnet',
    limit: number = 50,
    offset: number = 0
  ): Promise<TransactionResponse[]> {
    try {
      // This would typically query a block explorer API
      // For now, return empty array
      // In a real implementation, you would use services like:
      // - Etherscan API for Ethereum
      // - Polygonscan API for Polygon
      // - BscScan API for BSC
      
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'transaction_history',
        status: 'success',
        message: `Retrieved transaction history for ${address}`,
        metadata: { address, blockchain, network, limit, offset }
      });

      return [];

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'transaction_history_error',
        status: 'failure',
        message: `Failed to get transaction history for ${address}: ${error.message}`,
        metadata: { address, blockchain, network, error: error.message }
      });
      throw error;
    }
  }

  /**
   * Validate address format
   */
  public isValidAddress(address: string, blockchain: BlockchainType): boolean {
    try {
      switch (blockchain) {
        case BlockchainType.ETHEREUM:
        case BlockchainType.POLYGON:
        case BlockchainType.BSC:
          return ethers.isAddress(address);
        case BlockchainType.BITCOIN:
          // Bitcoin address validation would go here
          return false;
        default:
          return false;
      }
    } catch {
      return false;
    }
  }

  /**
   * Get network configuration
   */
  public getNetworkConfig(blockchain: BlockchainType, network: 'mainnet' | 'testnet'): NetworkConfig | null {
    const configs: Record<string, NetworkConfig> = {
      'ethereum:mainnet': {
        name: 'Ethereum Mainnet',
        chainId: 1,
        rpcUrls: [process.env.ETHEREUM_RPC_URL || ''],
        blockExplorerUrls: ['https://etherscan.io'],
        nativeCurrency: {
          name: 'Ether',
          symbol: 'ETH',
          decimals: 18
        },
        status: 'active'
      },
      'ethereum:testnet': {
        name: 'Ethereum Sepolia',
        chainId: 11155111,
        rpcUrls: [process.env.ETHEREUM_TESTNET_RPC_URL || ''],
        blockExplorerUrls: ['https://sepolia.etherscan.io'],
        nativeCurrency: {
          name: 'Sepolia Ether',
          symbol: 'ETH',
          decimals: 18
        },
        status: 'testnet'
      },
      'polygon:mainnet': {
        name: 'Polygon Mainnet',
        chainId: 137,
        rpcUrls: [process.env.POLYGON_RPC_URL || ''],
        blockExplorerUrls: ['https://polygonscan.com'],
        nativeCurrency: {
          name: 'MATIC',
          symbol: 'MATIC',
          decimals: 18
        },
        status: 'active'
      },
      'polygon:testnet': {
        name: 'Polygon Mumbai',
        chainId: 80001,
        rpcUrls: [process.env.POLYGON_TESTNET_RPC_URL || ''],
        blockExplorerUrls: ['https://mumbai.polygonscan.com'],
        nativeCurrency: {
          name: 'MATIC',
          symbol: 'MATIC',
          decimals: 18
        },
        status: 'testnet'
      },
      'bsc:mainnet': {
        name: 'Binance Smart Chain',
        chainId: 56,
        rpcUrls: [process.env.BSC_RPC_URL || ''],
        blockExplorerUrls: ['https://bscscan.com'],
        nativeCurrency: {
          name: 'BNB',
          symbol: 'BNB',
          decimals: 18
        },
        status: 'active'
      },
      'bsc:testnet': {
        name: 'BSC Testnet',
        chainId: 97,
        rpcUrls: [process.env.BSC_TESTNET_RPC_URL || ''],
        blockExplorerUrls: ['https://testnet.bscscan.com'],
        nativeCurrency: {
          name: 'tBNB',
          symbol: 'BNB',
          decimals: 18
        },
        status: 'testnet'
      }
    };

    return configs[`${blockchain}:${network}`] || null;
  }

  /**
   * Health check for all blockchain providers
   */
  public async healthCheck(): Promise<{
    status: 'healthy' | 'unhealthy' | 'degraded';
    providers: Record<string, { status: 'online' | 'offline'; latency: number }>;
    errors: string[];
  }> {
    const providerStatuses: Record<string, { status: 'online' | 'offline'; latency: number }> = {};
    const errors: string[] = [];
    let onlineCount = 0;
    let totalCount = 0;

    for (const [blockchain, networks] of this.providers.entries()) {
      for (const [network, provider] of networks.entries()) {
        totalCount++;
        const key = `${blockchain}:${network}`;
        
        try {
          const startTime = Date.now();
          const blockNumber = await provider.getBlockNumber();
          const latency = Date.now() - startTime;
          
          providerStatuses[key] = {
            status: 'online',
            latency
          };
          onlineCount++;

        } catch (error) {
          providerStatuses[key] = {
            status: 'offline',
            latency: 0
          };
          errors.push(`${key}: ${error.message}`);
        }
      }
    }

    let overallStatus: 'healthy' | 'unhealthy' | 'degraded';
    if (onlineCount === totalCount) {
      overallStatus = 'healthy';
    } else if (onlineCount === 0) {
      overallStatus = 'unhealthy';
    } else {
      overallStatus = 'degraded';
    }

    return {
      status: overallStatus,
      providers: providerStatuses,
      errors
    };
  }

  private getCommonTokens(blockchain: BlockchainType, network: 'mainnet' | 'testnet'): Array<{
    address: string;
    symbol: string;
    name: string;
    decimals: number;
  }> {
    // This would contain common token addresses for each network
    // For now, returning empty arrays
    return [];
  }

  /**
   * Cleanup method
   */
  public async cleanup(): Promise<void> {
    try {
      // Close all provider connections
      for (const [blockchain, networks] of this.providers.entries()) {
        for (const [network, provider] of networks.entries()) {
          await provider.destroy();
        }
      }
      
      this.providers.clear();
      this.web3Instances.clear();
      
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'cleanup',
        status: 'success',
        message: 'Blockchain providers cleaned up'
      });

    } catch (error) {
      auditLogger.logSystemEvent({
        component: 'blockchain',
        action: 'cleanup_error',
        status: 'failure',
        message: `Failed to cleanup providers: ${error.message}`,
        metadata: { error: error.message }
      });
    }
  }
}

export default BlockchainProviderManager;