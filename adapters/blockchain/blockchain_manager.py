"""
Blockchain Network Manager
Provides unified interface for multiple blockchain adapters
"""

import asyncio
import logging
from typing import Dict, List, Optional, Any, Union, Type
from enum import Enum

from .base_adapter import (
    BaseBlockchainAdapter, NetworkInfo, NetworkType, Wallet, WalletType,
    Transaction, BridgeTransaction, BlockchainAdapterError, ConnectionError
)

from .ethereum_adapter import EthereumAdapter
from .solana_adapter import SolanaAdapter
from .bitcoin_adapter import BitcoinAdapter
from .polygon_bsc_adapter import PolygonBSCAdapter

logger = logging.getLogger(__name__)


class SupportedChain(Enum):
    """Supported blockchain networks"""
    ETHEREUM = "ethereum"
    SOLANA = "solana"
    BITCOIN = "bitcoin"
    POLYGON = "polygon"
    BSC = "bsc"


class BlockchainManager:
    """
    Unified blockchain manager for multi-chain support
    Provides consistent API across all supported blockchains
    """
    
    def __init__(self):
        self.adapters: Dict[str, BaseBlockchainAdapter] = {}
        self.connected_wallets: Dict[str, Dict[str, Wallet]] = {}  # chain -> address -> wallet
        self.subscriptions: Dict[str, Any] = {}
        
        logger.info("Blockchain manager initialized")
    
    def get_adapter(self, chain: Union[SupportedChain, str], 
                   network_type: NetworkType = NetworkType.MAINNET,
                   custom_rpc_url: Optional[str] = None) -> BaseBlockchainAdapter:
        """Get blockchain adapter for specified chain"""
        try:
            chain_key = chain.value if isinstance(chain, SupportedChain) else chain.lower()
            
            # Generate adapter key
            adapter_key = f"{chain_key}_{network_type.value}"
            
            if adapter_key in self.adapters:
                return self.adapters[adapter_key]
            
            # Create new adapter
            if chain_key == SupportedChain.ETHEREUM.value:
                adapter = EthereumAdapter(network_type, custom_rpc_url)
            elif chain_key == SupportedChain.SOLANA.value:
                adapter = SolanaAdapter(network_type, custom_rpc_url)
            elif chain_key == SupportedChain.BITCOIN.value:
                adapter = BitcoinAdapter(network_type, custom_rpc_url)
            elif chain_key == SupportedChain.POLYGON.value:
                adapter = PolygonBSCAdapter("polygon", network_type, custom_rpc_url)
            elif chain_key == SupportedChain.BSC.value:
                adapter = PolygonBSCAdapter("bsc", network_type, custom_rpc_url)
            else:
                raise ValueError(f"Unsupported blockchain: {chain}")
            
            self.adapters[adapter_key] = adapter
            return adapter
            
        except Exception as e:
            logger.error(f"Failed to get adapter for {chain}: {e}")
            raise BlockchainAdapterError(f"Adapter creation failed: {e}")
    
    async def connect_chain(self, chain: Union[SupportedChain, str], 
                           network_type: NetworkType = NetworkType.MAINNET,
                           custom_rpc_url: Optional[str] = None) -> bool:
        """Connect to a specific blockchain"""
        try:
            adapter = self.get_adapter(chain, network_type, custom_rpc_url)
            
            if adapter.is_connected():
                logger.info(f"Already connected to {chain}")
                return True
            
            success = await adapter.connect()
            
            if success:
                chain_key = chain.value if isinstance(chain, SupportedChain) else chain.lower()
                logger.info(f"Connected to {chain_key} {network_type.value}")
                
                # Initialize wallet storage for this chain
                if chain_key not in self.connected_wallets:
                    self.connected_wallets[chain_key] = {}
            
            return success
            
        except Exception as e:
            logger.error(f"Failed to connect to {chain}: {e}")
            raise ConnectionError(f"Chain connection failed: {e}")
    
    async def disconnect_chain(self, chain: Union[SupportedChain, str], 
                              network_type: NetworkType = NetworkType.MAINNET) -> bool:
        """Disconnect from a specific blockchain"""
        try:
            chain_key = chain.value if isinstance(chain, SupportedChain) else chain.lower()
            adapter_key = f"{chain_key}_{network_type.value}"
            
            if adapter_key in self.adapters:
                adapter = self.adapters[adapter_key]
                success = await adapter.disconnect()
                
                if success:
                    # Clean up wallet storage
                    if chain_key in self.connected_wallets:
                        del self.connected_wallets[chain_key]
                
                return success
            
            return True
            
        except Exception as e:
            logger.error(f"Failed to disconnect from {chain}: {e}")
            return False
    
    async def disconnect_all(self) -> bool:
        """Disconnect from all connected blockchains"""
        try:
            success = True
            for adapter_key in list(self.adapters.keys()):
                try:
                    adapter = self.adapters[adapter_key]
                    if adapter.is_connected():
                        await adapter.disconnect()
                except Exception as e:
                    logger.error(f"Error disconnecting adapter {adapter_key}: {e}")
                    success = False
            
            self.adapters.clear()
            self.connected_wallets.clear()
            self.subscriptions.clear()
            
            logger.info("Disconnected from all blockchains")
            return success
            
        except Exception as e:
            logger.error(f"Failed to disconnect all chains: {e}")
            return False
    
    async def create_wallet(self, chain: Union[SupportedChain, str], 
                           wallet_type: WalletType = WalletType.SOFTWARE,
                           network_type: NetworkType = NetworkType.MAINNET) -> Wallet:
        """Create wallet on specified chain"""
        try:
            adapter = self.get_adapter(chain, network_type)
            
            if not adapter.is_connected():
                await adapter.connect()
            
            wallet = await adapter.create_wallet(wallet_type)
            
            # Store wallet
            chain_key = chain.value if isinstance(chain, SupportedChain) else chain.lower()
            self.connected_wallets[chain_key][wallet.address] = wallet
            
            logger.info(f"Created wallet on {chain}: {wallet.address}")
            return wallet
            
        except Exception as e:
            logger.error(f"Failed to create wallet on {chain}: {e}")
            raise BlockchainAdapterError(f"Wallet creation failed: {e}")
    
    async def import_wallet(self, chain: Union[SupportedChain, str], 
                           private_key: str, wallet_type: WalletType,
                           network_type: NetworkType = NetworkType.MAINNET) -> Wallet:
        """Import wallet on specified chain"""
        try:
            adapter = self.get_adapter(chain, network_type)
            
            if not adapter.is_connected():
                await adapter.connect()
            
            wallet = await adapter.import_wallet(private_key, wallet_type)
            
            # Store wallet
            chain_key = chain.value if isinstance(chain, SupportedChain) else chain.lower()
            self.connected_wallets[chain_key][wallet.address] = wallet
            
            logger.info(f"Imported wallet on {chain}: {wallet.address}")
            return wallet
            
        except Exception as e:
            logger.error(f"Failed to import wallet on {chain}: {e}")
            raise BlockchainAdapterError(f"Wallet import failed: {e}")
    
    async def connect_wallet(self, chain: Union[SupportedChain, str], 
                            wallet_type: WalletType, network_type: NetworkType,
                            **kwargs) -> Wallet:
        """Connect wallet on specified chain"""
        try:
            adapter = self.get_adapter(chain, network_type)
            
            if not adapter.is_connected():
                await adapter.connect()
            
            wallet = await adapter.connect_wallet(wallet_type, **kwargs)
            
            # Store wallet
            chain_key = chain.value if isinstance(chain, SupportedChain) else chain.lower()
            self.connected_wallets[chain_key][wallet.address] = wallet
            
            logger.info(f"Connected wallet on {chain}: {wallet.address}")
            return wallet
            
        except Exception as e:
            logger.error(f"Failed to connect wallet on {chain}: {e}")
            raise BlockchainAdapterError(f"Wallet connection failed: {e}")
    
    def get_wallet(self, chain: Union[SupportedChain, str], 
                  address: str, network_type: NetworkType = NetworkType.MAINNET) -> Optional[Wallet]:
        """Get stored wallet by address"""
        try:
            chain_key = chain.value if isinstance(chain, SupportedChain) else chain.lower()
            
            if chain_key in self.connected_wallets:
                return self.connected_wallets[chain_key].get(address)
            
            return None
            
        except Exception as e:
            logger.error(f"Failed to get wallet {address}: {e}")
            return None
    
    def list_wallets(self, chain: Union[SupportedChain, str]) -> List[Wallet]:
        """List all wallets for a chain"""
        try:
            chain_key = chain.value if isinstance(chain, SupportedChain) else chain.lower()
            
            if chain_key in self.connected_wallets:
                return list(self.connected_wallets[chain_key].values())
            
            return []
            
        except Exception as e:
            logger.error(f"Failed to list wallets for {chain}: {e}")
            return []
    
    async def get_balance(self, chain: Union[SupportedChain, str], 
                         address: str, network_type: NetworkType = NetworkType.MAINNET) -> str:
        """Get native token balance"""
        try:
            adapter = self.get_adapter(chain, network_type)
            
            if not adapter.is_connected():
                await adapter.connect()
            
            return await adapter.get_balance(address)
            
        except Exception as e:
            logger.error(f"Failed to get balance on {chain}: {e}")
            raise BlockchainAdapterError(f"Balance retrieval failed: {e}")
    
    async def get_token_balance(self, chain: Union[SupportedChain, str], 
                               address: str, token_address: str,
                               network_type: NetworkType = NetworkType.MAINNET) -> str:
        """Get token balance"""
        try:
            adapter = self.get_adapter(chain, network_type)
            
            if not adapter.is_connected():
                await adapter.connect()
            
            return await adapter.get_token_balance(address, token_address)
            
        except Exception as e:
            logger.error(f"Failed to get token balance on {chain}: {e}")
            raise BlockchainAdapterError(f"Token balance retrieval failed: {e}")
    
    async def send_transaction(self, chain: Union[SupportedChain, str], 
                              wallet_address: str, to_address: str, 
                              value: str, data: Optional[str] = None,
                              network_type: NetworkType = NetworkType.MAINNET) -> Transaction:
        """Send transaction on specified chain"""
        try:
            adapter = self.get_adapter(chain, network_type)
            
            if not adapter.is_connected():
                await adapter.connect()
            
            wallet = self.get_wallet(chain, wallet_address, network_type)
            if not wallet:
                raise ValueError(f"Wallet not found: {wallet_address}")
            
            return await adapter.send_transaction(wallet, to_address, value, data)
            
        except Exception as e:
            logger.error(f"Failed to send transaction on {chain}: {e}")
            raise BlockchainAdapterError(f"Transaction failed: {e}")
    
    async def get_transaction_status(self, chain: Union[SupportedChain, str], 
                                    tx_hash: str, network_type: NetworkType = NetworkType.MAINNET) -> Transaction:
        """Get transaction status on specified chain"""
        try:
            adapter = self.get_adapter(chain, network_type)
            
            if not adapter.is_connected():
                await adapter.connect()
            
            return await adapter.get_transaction_status(tx_hash)
            
        except Exception as e:
            logger.error(f"Failed to get transaction status on {chain}: {e}")
            raise BlockchainAdapterError(f"Transaction status retrieval failed: {e}")
    
    async def bridge_tokens(self, source_chain: Union[SupportedChain, str], 
                           target_chain: Union[SupportedChain, str],
                           wallet_address: str, token_address: str,
                           amount: str, target_address: str,
                           source_network_type: NetworkType = NetworkType.MAINNET,
                           target_network_type: NetworkType = NetworkType.MAINNET) -> BridgeTransaction:
        """Bridge tokens between chains"""
        try:
            # Get source adapter
            source_adapter = self.get_adapter(source_chain, source_network_type)
            
            if not source_adapter.is_connected():
                await source_adapter.connect()
            
            wallet = self.get_wallet(source_chain, wallet_address, source_network_type)
            if not wallet:
                raise ValueError(f"Wallet not found: {wallet_address}")
            
            return await source_adapter.bridge_tokens(
                wallet, target_chain.value if isinstance(target_chain, SupportedChain) else target_chain,
                token_address, amount, target_address
            )
            
        except Exception as e:
            logger.error(f"Failed to bridge tokens: {e}")
            raise BlockchainAdapterError(f"Bridge operation failed: {e}")
    
    async def cross_chain_transfer(self, source_chain: Union[SupportedChain, str],
                                  target_chain: Union[SupportedChain, str],
                                  source_wallet_address: str,
                                  target_address: str,
                                  amount: str,
                                  source_network_type: NetworkType = NetworkType.MAINNET,
                                  target_network_type: NetworkType = NetworkType.MAINNET) -> Dict[str, Any]:
        """Execute cross-chain transfer"""
        try:
            # Step 1: Send tokens to bridge on source chain
            source_adapter = self.get_adapter(source_chain, source_network_type)
            if not source_adapter.is_connected():
                await source_adapter.connect()
            
            source_wallet = self.get_wallet(source_chain, source_wallet_address, source_network_type)
            if not source_wallet:
                raise ValueError(f"Source wallet not found: {source_wallet_address}")
            
            # Bridge native token (no specific token address)
            bridge_tx = await source_adapter.bridge_tokens(
                source_wallet,
                target_chain.value if isinstance(target_chain, SupportedChain) else target_chain,
                None,  # native token
                amount,
                target_address
            )
            
            # Step 2: Return bridge information
            result = {
                "bridge_transaction": bridge_tx,
                "source_chain": source_chain,
                "target_chain": target_chain,
                "amount": amount,
                "target_address": target_address,
                "status": "initiated"
            }
            
            logger.info(f"Initiated cross-chain transfer from {source_chain} to {target_chain}")
            return result
            
        except Exception as e:
            logger.error(f"Failed cross-chain transfer: {e}")
            raise BlockchainAdapterError(f"Cross-chain transfer failed: {e}")
    
    async def compare_balances(self, address: str, chains: List[Union[SupportedChain, str]]) -> Dict[str, str]:
        """Get balances across multiple chains"""
        try:
            balances = {}
            
            for chain in chains:
                try:
                    chain_key = chain.value if isinstance(chain, SupportedChain) else chain.lower()
                    adapter = self.get_adapter(chain)
                    
                    if adapter.is_connected():
                        balance = await adapter.get_balance(address)
                        balances[chain_key] = balance
                    else:
                        balances[chain_key] = "0"
                        
                except Exception as e:
                    logger.warning(f"Failed to get balance on {chain}: {e}")
                    balances[chain_key] = "error"
            
            return balances
            
        except Exception as e:
            logger.error(f"Failed to compare balances: {e}")
            raise BlockchainAdapterError(f"Balance comparison failed: {e}")
    
    async def get_network_status(self, chain: Union[SupportedChain, str], 
                                network_type: NetworkType = NetworkType.MAINNET) -> Dict[str, Any]:
        """Get network status for a chain"""
        try:
            adapter = self.get_adapter(chain, network_type)
            
            status = {
                "chain": chain,
                "network_type": network_type.value,
                "connected": adapter.is_connected(),
                "network_info": adapter.get_network_info()
            }
            
            if adapter.is_connected():
                try:
                    status["block_height"] = await adapter.get_block_height()
                except Exception as e:
                    status["block_height"] = f"error: {e}"
            
            return status
            
        except Exception as e:
            logger.error(f"Failed to get network status for {chain}: {e}")
            raise BlockchainAdapterError(f"Network status retrieval failed: {e}")
    
    async def batch_operations(self, operations: List[Dict[str, Any]]) -> List[Any]:
        """Execute batch operations across chains"""
        try:
            results = []
            
            for operation in operations:
                try:
                    op_type = operation.get("type")
                    
                    if op_type == "transaction":
                        result = await self.send_transaction(
                            operation["chain"],
                            operation["wallet_address"],
                            operation["to_address"],
                            operation["value"],
                            operation.get("data"),
                            operation.get("network_type", NetworkType.MAINNET)
                        )
                    elif op_type == "balance":
                        result = await self.get_balance(
                            operation["chain"],
                            operation["address"],
                            operation.get("network_type", NetworkType.MAINNET)
                        )
                    else:
                        result = f"Unknown operation type: {op_type}"
                    
                    results.append(result)
                    
                except Exception as e:
                    logger.error(f"Batch operation failed: {e}")
                    results.append(f"Error: {e}")
            
            return results
            
        except Exception as e:
            logger.error(f"Failed batch operations: {e}")
            raise BlockchainAdapterError(f"Batch operations failed: {e}")
    
    def get_supported_chains(self) -> List[SupportedChain]:
        """Get list of supported blockchain networks"""
        return list(SupportedChain)
    
    def get_supported_bridge_protocols(self, chain: Union[SupportedChain, str]) -> List[str]:
        """Get supported bridge protocols for a chain"""
        try:
            adapter = self.get_adapter(chain)
            
            if adapter.is_connected():
                return adapter.get_supported_bridge_protocols()
            else:
                # Connect temporarily to get protocols
                return asyncio.run(adapter.get_supported_bridge_protocols())
                
        except Exception as e:
            logger.warning(f"Failed to get bridge protocols for {chain}: {e}")
            return []
    
    async def health_check(self) -> Dict[str, Dict[str, Any]]:
        """Perform health check on all adapters"""
        try:
            health_status = {}
            
            for chain in SupportedChain:
                try:
                    adapter = self.get_adapter(chain)
                    
                    if adapter.is_connected():
                        block_height = await adapter.get_block_height()
                        status = "healthy"
                    else:
                        block_height = None
                        status = "disconnected"
                    
                    health_status[chain.value] = {
                        "status": status,
                        "block_height": block_height,
                        "last_check": asyncio.get_event_loop().time()
                    }
                    
                except Exception as e:
                    health_status[chain.value] = {
                        "status": "error",
                        "error": str(e),
                        "last_check": asyncio.get_event_loop().time()
                    }
            
            return health_status
            
        except Exception as e:
            logger.error(f"Health check failed: {e}")
            raise BlockchainAdapterError(f"Health check failed: {e}")
    
    async def close(self):
        """Clean up all resources"""
        await self.disconnect_all()
        logger.info("Blockchain manager closed")


# Global instance
blockchain_manager = BlockchainManager()


# Convenience functions
async def create_multi_chain_wallet(wallets: Dict[str, WalletType]) -> Dict[str, Wallet]:
    """Create wallets on multiple chains"""
    wallets_created = {}
    
    for chain, wallet_type in wallets.items():
        try:
            chain_enum = SupportedChain(chain)
            wallet = await blockchain_manager.create_wallet(chain_enum, wallet_type)
            wallets_created[chain] = wallet
        except Exception as e:
            logger.error(f"Failed to create wallet on {chain}: {e}")
    
    return wallets_created


async def get_multi_chain_balances(address: str, chains: List[str]) -> Dict[str, str]:
    """Get balances on multiple chains"""
    return await blockchain_manager.compare_balances(address, [SupportedChain(c) for c in chains])


async def execute_cross_chain_swap(source_chain: str, target_chain: str,
                                 source_wallet: str, target_address: str,
                                 amount: str) -> Dict[str, Any]:
    """Execute cross-chain swap (simplified)"""
    return await blockchain_manager.cross_chain_transfer(
        source_chain=source_chain,
        target_chain=target_chain,
        source_wallet_address=source_wallet,
        target_address=target_address,
        amount=amount
    )