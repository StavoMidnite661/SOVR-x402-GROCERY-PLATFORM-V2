"""
Blockchain Network Adapters Package
Provides multi-chain support for Ethereum, Solana, Bitcoin, and Polygon/BSC
"""

# Base classes and interfaces
from .base_adapter import (
    BaseBlockchainAdapter,
    NetworkInfo,
    NetworkType,
    Wallet,
    WalletType,
    Transaction,
    TransactionStatus,
    BridgeTransaction,
    BlockchainAdapterError,
    ConnectionError,
    TransactionError,
    WalletError
)

# Individual blockchain adapters
from .ethereum_adapter import EthereumAdapter
from .solana_adapter import SolanaAdapter
from .bitcoin_adapter import BitcoinAdapter
from .polygon_bsc_adapter import PolygonBSCAdapter

# Blockchain manager
from .blockchain_manager import (
    BlockchainManager,
    SupportedChain,
    blockchain_manager,
    create_multi_chain_wallet,
    get_multi_chain_balances,
    execute_cross_chain_swap
)

# Package version
__version__ = "1.0.0"
__author__ = "Blockchain Adapter Team"
__description__ = "Multi-chain blockchain integration adapters"

# Package metadata
__all__ = [
    # Base classes
    "BaseBlockchainAdapter",
    "NetworkInfo",
    "NetworkType",
    "Wallet",
    "WalletType",
    "Transaction",
    "TransactionStatus",
    "BridgeTransaction",
    "BlockchainAdapterError",
    "ConnectionError",
    "TransactionError",
    "WalletError",
    
    # Blockchain adapters
    "EthereumAdapter",
    "SolanaAdapter",
    "BitcoinAdapter",
    "PolygonBSCAdapter",
    
    # Blockchain manager
    "BlockchainManager",
    "SupportedChain",
    "blockchain_manager",
    
    # Convenience functions
    "create_multi_chain_wallet",
    "get_multi_chain_balances",
    "execute_cross_chain_swap"
]

# Package information
PACKAGE_INFO = {
    "version": __version__,
    "author": __author__,
    "description": __description__,
    "supported_chains": [
        "Ethereum (ETH)",
        "Solana (SOL)",
        "Bitcoin (BTC)",
        "Polygon (MATIC)",
        "Binance Smart Chain (BNB)"
    ],
    "features": [
        "Multi-chain transaction processing",
        "Cross-chain bridge integration",
        "Real-time blockchain verification",
        "Multiple wallet type support",
        "Smart contract interactions",
        "Unified API interface",
        "Web3 provider integration",
        "Hardware wallet support"
    ],
    "dependencies": {
        "ethereum": ["web3", "eth-account", "hexbytes"],
        "solana": ["solders"],
        "bitcoin": ["bitcore-python", "ecdsa"],
        "common": ["aiohttp", "asyncio"]
    }
}


def get_package_info():
    """Get package information"""
    return PACKAGE_INFO


def get_supported_chains():
    """Get list of supported blockchain networks"""
    return [chain.value for chain in SupportedChain]


def get_chain_info(chain_name: str):
    """Get detailed information about a specific chain"""
    chain_info = {
        "ethereum": {
            "name": "Ethereum",
            "symbol": "ETH",
            "decimals": 18,
            "networks": ["mainnet", "sepolia", "goerli"],
            "block_explorer": "https://etherscan.io",
            "features": ["smart_contracts", "defi", "nfts", "tokens"]
        },
        "solana": {
            "name": "Solana",
            "symbol": "SOL",
            "decimals": 9,
            "networks": ["mainnet", "testnet", "devnet"],
            "block_explorer": "https://explorer.solana.com",
            "features": ["high_throughput", "defi", "nfts", "programs"]
        },
        "bitcoin": {
            "name": "Bitcoin",
            "symbol": "BTC",
            "decimals": 8,
            "networks": ["mainnet", "testnet"],
            "block_explorer": "https://blockstream.info",
            "features": ["payments", "store_of_value", "lightning"]
        },
        "polygon": {
            "name": "Polygon",
            "symbol": "MATIC",
            "decimals": 18,
            "networks": ["mainnet", "mumbai"],
            "block_explorer": "https://polygonscan.com",
            "features": ["layer2", "defi", "gaming", "scalability"]
        },
        "bsc": {
            "name": "Binance Smart Chain",
            "symbol": "BNB",
            "decimals": 18,
            "networks": ["mainnet", "testnet"],
            "block_explorer": "https://bscscan.com",
            "features": ["defi", "dex", "tokens", "gaming"]
        }
    }
    
    return chain_info.get(chain_name.lower(), {})


def create_adapter(chain: str, network: str = "mainnet", custom_rpc: str = None):
    """
    Convenience function to create a blockchain adapter
    
    Args:
        chain: Blockchain name ('ethereum', 'solana', 'bitcoin', 'polygon', 'bsc')
        network: Network type ('mainnet', 'testnet', 'devnet')
        custom_rpc: Custom RPC URL (optional)
    
    Returns:
        BaseBlockchainAdapter instance
    """
    chain_enum = SupportedChain(chain)
    network_enum = NetworkType(network)
    
    return blockchain_manager.get_adapter(chain_enum, network_enum, custom_rpc)


async def connect_chain(chain: str, network: str = "mainnet", custom_rpc: str = None):
    """
    Convenience function to connect to a blockchain
    
    Args:
        chain: Blockchain name
        network: Network type
        custom_rpc: Custom RPC URL
    
    Returns:
        bool: Connection success status
    """
    chain_enum = SupportedChain(chain)
    network_enum = NetworkType(network)
    
    return await blockchain_manager.connect_chain(chain_enum, network_enum, custom_rpc)


async def create_wallet(chain: str, wallet_type: str = "software", network: str = "mainnet"):
    """
    Convenience function to create a wallet
    
    Args:
        chain: Blockchain name
        wallet_type: Wallet type ('software', 'hardware', 'web3_connector')
        network: Network type
    
    Returns:
        Wallet instance
    """
    chain_enum = SupportedChain(chain)
    wallet_type_enum = WalletType(wallet_type)
    network_enum = NetworkType(network)
    
    return await blockchain_manager.create_wallet(chain_enum, wallet_type_enum, network_enum)


# Usage examples and documentation
USAGE_EXAMPLES = """
# Basic Usage Examples

# 1. Create Ethereum wallet
from adapters.blockchain import create_wallet
eth_wallet = await create_wallet('ethereum', 'software')

# 2. Send transaction
from adapters.blockchain import blockchain_manager
await blockchain_manager.connect_chain('ethereum')
tx = await blockchain_manager.send_transaction(
    'ethereum', 
    eth_wallet.address, 
    'recipient_address', 
    '1.0'
)

# 3. Cross-chain transfer
result = await execute_cross_chain_swap(
    'ethereum', 'polygon',
    eth_wallet.address, 'target_address',
    '1.0'
)

# 4. Multi-chain balance check
balances = await get_multi_chain_balances(
    'address',
    ['ethereum', 'polygon', 'bsc']
)

# 5. Direct adapter usage
from adapters.blockchain import create_adapter
adapter = create_adapter('solana')
await adapter.connect()
balance = await adapter.get_balance('solana_address')
"""

if __name__ == "__main__":
    # Display package information when run as script
    import json
    
    print(f"Blockchain Adapters Package v{__version__}")
    print(f"Author: {__author__}")
    print(f"Description: {__description__}")
    print("\nSupported Chains:")
    for chain in get_supported_chains():
        print(f"  - {chain.title()}")
    
    print("\nFeatures:")
    for feature in PACKAGE_INFO["features"]:
        print(f"  - {feature}")
    
    print(f"\nFor usage examples, see: {USAGE_EXAMPLES}")