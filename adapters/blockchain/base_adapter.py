"""
Base Blockchain Adapter Interface
Provides consistent API for all blockchain integrations
"""

from abc import ABC, abstractmethod
from typing import Dict, List, Optional, Any, Union
from dataclasses import dataclass
from enum import Enum
import asyncio
import logging

logger = logging.getLogger(__name__)


class NetworkType(Enum):
    """Blockchain network types"""
    MAINNET = "mainnet"
    TESTNET = "testnet"
    DEVNET = "devnet"


class TransactionStatus(Enum):
    """Transaction status enum"""
    PENDING = "pending"
    CONFIRMED = "confirmed"
    FAILED = "failed"
    REVERTED = "reverted"


class WalletType(Enum):
    """Supported wallet types"""
    SOFTWARE = "software"
    HARDWARE = "hardware"
    CUSTODIAL = "custodial"
    MULTISIG = "multisig"
    WEB3_CONNECTOR = "web3_connector"


@dataclass
class NetworkInfo:
    """Blockchain network information"""
    network_type: NetworkType
    chain_id: int
    name: str
    native_currency: str
    rpc_url: str
    block_explorer: str
    block_time: int  # seconds


@dataclass
class Transaction:
    """Base transaction data structure"""
    tx_hash: str
    from_address: str
    to_address: str
    value: str
    gas_fee: Optional[str] = None
    status: TransactionStatus = TransactionStatus.PENDING
    block_number: Optional[int] = None
    gas_used: Optional[int] = None
    confirmation_count: int = 0
    data: Optional[str] = None


@dataclass
class Wallet:
    """Wallet information"""
    address: str
    wallet_type: WalletType
    public_key: str
    is_connected: bool = False
    balance: Optional[str] = None


@dataclass
class BridgeTransaction:
    """Cross-chain bridge transaction"""
    tx_hash: str
    source_chain: str
    target_chain: str
    amount: str
    token_address: Optional[str] = None
    status: TransactionStatus = TransactionStatus.PENDING
    bridge_contract: Optional[str] = None
    lock_transaction_hash: Optional[str] = None
    unlock_transaction_hash: Optional[str] = None


class BlockchainAdapterError(Exception):
    """Base exception for blockchain adapter errors"""
    pass


class ConnectionError(BlockchainAdapterError):
    """Connection-related errors"""
    pass


class TransactionError(BlockchainAdapterError):
    """Transaction-related errors"""
    pass


class WalletError(BlockchainAdapterError):
    """Wallet-related errors"""
    pass


class BaseBlockchainAdapter(ABC):
    """
    Base blockchain adapter interface
    All blockchain adapters must implement these methods
    """
    
    def __init__(self, network_info: NetworkInfo):
        self.network_info = network_info
        self.connected = False
        self.logger = logging.getLogger(f"{self.__class__.__name__}")
    
    @abstractmethod
    async def connect(self) -> bool:
        """Connect to blockchain network"""
        pass
    
    @abstractmethod
    async def disconnect(self) -> bool:
        """Disconnect from blockchain network"""
        pass
    
    @abstractmethod
    async def get_balance(self, address: str) -> str:
        """Get native token balance for address"""
        pass
    
    @abstractmethod
    async def get_token_balance(self, address: str, token_address: str) -> str:
        """Get token balance for address"""
        pass
    
    @abstractmethod
    async def send_transaction(self, wallet: Wallet, to_address: str, 
                             value: str, data: Optional[str] = None) -> Transaction:
        """Send transaction"""
        pass
    
    @abstractmethod
    async def get_transaction_status(self, tx_hash: str) -> Transaction:
        """Get transaction status"""
        pass
    
    @abstractmethod
    async def get_block_height(self) -> int:
        """Get current block height"""
        pass
    
    @abstractmethod
    async def get_transaction_receipt(self, tx_hash: str) -> Dict[str, Any]:
        """Get transaction receipt"""
        pass
    
    # Wallet Management
    @abstractmethod
    async def create_wallet(self, wallet_type: WalletType) -> Wallet:
        """Create a new wallet"""
        pass
    
    @abstractmethod
    async def import_wallet(self, private_key: str, wallet_type: WalletType) -> Wallet:
        """Import existing wallet"""
        pass
    
    @abstractmethod
    async def connect_wallet(self, wallet_type: WalletType, **kwargs) -> Wallet:
        """Connect to existing wallet"""
        pass
    
    # Cross-chain Operations
    @abstractmethod
    async def bridge_tokens(self, source_wallet: Wallet, target_chain: str, 
                          token_address: str, amount: str, 
                          target_address: str) -> BridgeTransaction:
        """Bridge tokens to another blockchain"""
        pass
    
    @abstractmethod
    async def get_bridge_status(self, bridge_tx: BridgeTransaction) -> BridgeTransaction:
        """Get bridge transaction status"""
        pass
    
    @abstractmethod
    async def get_supported_bridge_protocols(self) -> List[str]:
        """Get supported bridge protocols"""
        pass
    
    # Smart Contract Operations
    @abstractmethod
    async def call_contract_method(self, contract_address: str, method_name: str,
                                 params: List[Any], wallet: Optional[Wallet] = None) -> Any:
        """Call smart contract method (read-only)"""
        pass
    
    @abstractmethod
    async def send_contract_transaction(self, contract_address: str, method_name: str,
                                      params: List[Any], wallet: Wallet) -> Transaction:
        """Send smart contract transaction"""
        pass
    
    # Real-time Operations
    @abstractmethod
    async def subscribe_to_address_transactions(self, address: str, 
                                              callback: callable) -> str:
        """Subscribe to address transactions"""
        pass
    
    @abstractmethod
    async def unsubscribe_from_address_transactions(self, subscription_id: str) -> bool:
        """Unsubscribe from address transactions"""
        pass
    
    @abstractmethod
    async def subscribe_to_new_blocks(self, callback: callable) -> str:
        """Subscribe to new blocks"""
        pass
    
    @abstractmethod
    async def unsubscribe_from_new_blocks(self, subscription_id: str) -> bool:
        """Unsubscribe from new blocks"""
        pass
    
    # Validation Methods
    def validate_address(self, address: str) -> bool:
        """Validate blockchain address format"""
        try:
            # Default implementation - should be overridden by specific adapters
            return bool(address and len(address) > 0)
        except Exception as e:
            self.logger.error(f"Address validation failed: {e}")
            return False
    
    def validate_transaction_data(self, tx_data: Dict[str, Any]) -> bool:
        """Validate transaction data"""
        required_fields = ['to', 'value']
        return all(field in tx_data for field in required_fields)
    
    def format_amount(self, amount: str, decimals: int = 18) -> str:
        """Format amount to proper decimal representation"""
        try:
            # Default implementation - should be overridden by specific adapters
            return amount
        except Exception as e:
            self.logger.error(f"Amount formatting failed: {e}")
            return amount
    
    # Utility Methods
    def get_network_info(self) -> NetworkInfo:
        """Get network information"""
        return self.network_info
    
    def is_connected(self) -> bool:
        """Check if adapter is connected"""
        return self.connected
    
    def estimate_transaction_fee(self, tx_data: Dict[str, Any]) -> str:
        """Estimate transaction fee"""
        # Default implementation - should be overridden by specific adapters
        return "0"
    
    async def wait_for_confirmation(self, tx_hash: str, confirmations: int = 3) -> Transaction:
        """Wait for transaction confirmation"""
        timeout = 300  # 5 minutes
        start_time = asyncio.get_event_loop().time()
        
        while asyncio.get_event_loop().time() - start_time < timeout:
            tx = await self.get_transaction_status(tx_hash)
            if tx.confirmation_count >= confirmations:
                return tx
            await asyncio.sleep(5)
        
        raise TransactionError(f"Transaction {tx_hash} did not reach {confirmations} confirmations within timeout")
    
    async def batch_transactions(self, wallet: Wallet, transactions: List[Dict[str, Any]]) -> List[Transaction]:
        """Execute batch transactions"""
        results = []
        for tx_data in transactions:
            try:
                tx = await self.send_transaction(
                    wallet,
                    tx_data['to'],
                    tx_data['value'],
                    tx_data.get('data')
                )
                results.append(tx)
            except Exception as e:
                self.logger.error(f"Batch transaction failed: {e}")
                results.append(None)
        
        return results
    
    def close(self):
        """Clean up resources"""
        self.connected = False
        self.logger.info("Adapter closed")