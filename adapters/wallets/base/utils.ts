/**
 * Common Utilities for Wallet Adapters
 */

import { ethers } from 'ethers';
import { BlockchainType, TransactionRequest } from '../../../backend/wallet-service/src/types';

export interface NetworkConfig {
  chainId: number;
  name: string;
  symbol: string;
  decimals: number;
  rpcUrl: string;
  blockExplorerUrl: string;
  logo?: string;
}

export interface TokenInfo {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  logoURI?: string;
}

export class WalletUtils {
  /**
   * Check if a provider is available in the current environment
   */
  static isProviderAvailable(providerName: string): boolean {
    if (typeof window === 'undefined') return false;
    
    switch (providerName) {
      case 'metamask':
        return typeof (window as any).ethereum !== 'undefined';
      case 'walletconnect':
        return true; // WalletConnect is more complex to detect
      case 'coinbase':
        return typeof (window as any).coinbaseWalletExtension !== 'undefined';
      case 'trust':
        return typeof (window as any).trustWallet !== 'undefined';
      case 'phantom':
        return typeof (window as any).phantom !== 'undefined';
      default:
        return false;
    }
  }

  /**
   * Validate Ethereum address format
   */
  static isValidEthereumAddress(address: string): boolean {
    return /^0x[a-fA-F0-9]{40}$/.test(address);
  }

  /**
   * Validate Bitcoin address format
   */
  static isValidBitcoinAddress(address: string): boolean {
    return /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$|^bc1[a-z0-9]{39,59}$/.test(address);
  }

  /**
   * Format address for display (e.g., 0x1234...abcd)
   */
  static formatAddress(address: string, chars: number = 4): string {
    if (!address || address.length <= chars * 2 + 3) {
      return address;
    }
    return `${address.slice(0, chars + 2)}...${address.slice(-chars)}`;
  }

  /**
   * Format balance with appropriate units
   */
  static formatBalance(balance: string | number, decimals: number = 18): string {
    const num = typeof balance === 'string' ? parseFloat(balance) : balance;
    const formatted = num / Math.pow(10, decimals);
    
    if (formatted === 0) return '0';
    if (formatted < 0.000001) return formatted.toExponential(2);
    if (formatted < 0.01) return formatted.toFixed(6);
    if (formatted < 1) return formatted.toFixed(4);
    if (formatted < 1000) return formatted.toFixed(2);
    
    return formatted.toLocaleString();
  }

  /**
   * Convert Wei to Ether
   */
  static weiToEther(wei: string | number): string {
    return this.formatBalance(wei, 18);
  }

  /**
   * Convert Ether to Wei
   */
  static etherToWei(ether: string | number): string {
    const num = typeof ether === 'string' ? parseFloat(ether) : ether;
    return ethers.utils.parseEther(num.toString()).toString();
  }

  /**
   * Get network configuration by chain ID
   */
  static getNetworkConfig(chainId: number): NetworkConfig | null {
    const networks: Record<number, NetworkConfig> = {
      1: {
        chainId: 1,
        name: 'Ethereum Mainnet',
        symbol: 'ETH',
        decimals: 18,
        rpcUrl: 'https://mainnet.infura.io/v3/',
        blockExplorerUrl: 'https://etherscan.io'
      },
      137: {
        chainId: 137,
        name: 'Polygon Mainnet',
        symbol: 'MATIC',
        decimals: 18,
        rpcUrl: 'https://polygon-rpc.com',
        blockExplorerUrl: 'https://polygonscan.com'
      },
      56: {
        chainId: 56,
        name: 'Binance Smart Chain',
        symbol: 'BNB',
        decimals: 18,
        rpcUrl: 'https://bsc-dataseed.binance.org',
        blockExplorerUrl: 'https://bscscan.com'
      },
      80001: {
        chainId: 80001,
        name: 'Polygon Mumbai',
        symbol: 'MATIC',
        decimals: 18,
        rpcUrl: 'https://rpc-mumbai.maticvigil.com',
        blockExplorerUrl: 'https://mumbai.polygonscan.com'
      },
      11155111: {
        chainId: 11155111,
        name: 'Sepolia',
        symbol: 'ETH',
        decimals: 18,
        rpcUrl: 'https://rpc.sepolia.org',
        blockExplorerUrl: 'https://sepolia.etherscan.io'
      }
    };

    return networks[chainId] || null;
  }

  /**
   * Estimate gas for a transaction
   */
  static async estimateGas(
    provider: any,
    from: string,
    to: string,
    value: string = '0x0',
    data: string = '0x'
  ): Promise<string> {
    try {
      return await provider.request({
        method: 'eth_estimateGas',
        params: [{ from, to, value, data }]
      });
    } catch (error) {
      throw new Error(`Gas estimation failed: ${error.message}`);
    }
  }

  /**
   * Get gas price
   */
  static async getGasPrice(provider: any): Promise<string> {
    try {
      return await provider.request({
        method: 'eth_gasPrice',
        params: []
      });
    } catch (error) {
      throw new Error(`Failed to get gas price: ${error.message}`);
    }
  }

  /**
   * Parse transaction request and add gas estimates if missing
   */
  static async enrichTransactionRequest(
    provider: any,
    request: TransactionRequest
  ): Promise<TransactionRequest> {
    const enriched = { ...request };

    try {
      // Estimate gas if not provided
      if (!enriched.gasLimit) {
        enriched.gasLimit = await this.estimateGas(
          provider,
          enriched.from,
          enriched.to,
          enriched.value,
          enriched.data || '0x'
        );
      }

      // Get gas price if not provided (legacy)
      if (!enriched.maxFeePerGas && !enriched.gasPrice) {
        enriched.gasPrice = await this.getGasPrice(provider);
      }
    } catch (error) {
      console.warn('Failed to enrich transaction request:', error.message);
    }

    return enriched;
  }

  /**
   * Calculate transaction fee
   */
  static calculateTransactionFee(
    gasUsed: string,
    gasPrice: string,
    decimals: number = 18
  ): string {
    const fee = parseFloat(gasUsed) * parseFloat(gasPrice);
    return this.formatBalance(fee, decimals);
  }

  /**
   * Generate random session ID for wallet connections
   */
  static generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Debounce function for rate limiting
   */
  static debounce<T extends (...args: any[]) => any>(
    func: T,
    wait: number
  ): (...args: Parameters<T>) => void {
    let timeout: NodeJS.Timeout;
    return (...args: Parameters<T>) => {
      clearTimeout(timeout);
      timeout = setTimeout(() => func(...args), wait);
    };
  }

  /**
   * Retry function with exponential backoff
   */
  static async retry<T>(
    fn: () => Promise<T>,
    retries: number = 3,
    delay: number = 1000
  ): Promise<T> {
    let lastError: Error;
    
    for (let i = 0; i <= retries; i++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error as Error;
        if (i === retries) break;
        await new Promise(resolve => setTimeout(resolve, delay * Math.pow(2, i)));
      }
    }
    
    throw lastError!;
  }

  /**
   * Check if a transaction is pending
   */
  static isTransactionPending(tx: any): boolean {
    return tx?.status === 'pending' || tx?.confirmations === 0;
  }

  /**
   * Get transaction status
   */
  static getTransactionStatus(tx: any): 'pending' | 'confirmed' | 'failed' {
    if (tx?.status === '0x0' || tx?.status === 'failed') return 'failed';
    if (tx?.confirmations > 0) return 'confirmed';
    return 'pending';
  }

  /**
   * Convert blockchain type to standard chain ID
   */
  static blockchainToChainId(blockchain: BlockchainType): number {
    const mapping: Record<BlockchainType, number> = {
      [BlockchainType.ETHEREUM]: 1,
      [BlockchainType.POLYGON]: 137,
      [BlockchainType.BSC]: 56,
      [BlockchainType.BITCOIN]: 0 // Bitcoin doesn't use chain IDs
    };
    
    return mapping[blockchain] || 1;
  }

  /**
   * Convert chain ID to blockchain type
   */
  static chainIdToBlockchain(chainId: string): BlockchainType {
    const id = parseInt(chainId);
    
    if (id === 1) return BlockchainType.ETHEREUM;
    if (id === 137 || id === 80001) return BlockchainType.POLYGON;
    if (id === 56) return BlockchainType.BSC;
    
    return BlockchainType.ETHEREUM; // Default
  }

  /**
   * Validate and format transaction data
   */
  static validateTransactionRequest(request: TransactionRequest): void {
    if (!request.from || !WalletUtils.isValidEthereumAddress(request.from)) {
      throw new Error('Invalid sender address');
    }
    
    if (!request.to || !WalletUtils.isValidEthereumAddress(request.to)) {
      throw new Error('Invalid recipient address');
    }
    
    if (request.value && isNaN(parseFloat(request.value))) {
      throw new Error('Invalid transaction value');
    }
  }

  /**
   * Create a safe delay promise
   */
  static delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Check if the current environment supports Web3
   */
  static isWeb3Environment(): boolean {
    return typeof window !== 'undefined' && typeof window.ethereum !== 'undefined';
  }

  /**
   * Get user agent information
   */
  static getUserAgent(): string {
    return typeof navigator !== 'undefined' ? navigator.userAgent : '';
  }

  /**
   * Check if running in mobile environment
   */
  static isMobile(): boolean {
    return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      this.getUserAgent()
    );
  }

  /**
   * Generate QR code data URL (placeholder - would need qrcode library)
   */
  static async generateQRCode(data: string): Promise<string> {
    // This is a placeholder - in a real implementation, you'd use a QR code library
    return `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="white"/><text x="100" y="100" text-anchor="middle" font-size="12">QR Code: ${data.substring(0, 20)}...</text></svg>`)}`;
  }
}

export default WalletUtils;