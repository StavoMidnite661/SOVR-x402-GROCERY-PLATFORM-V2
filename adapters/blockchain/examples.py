"""
Blockchain Adapters Example Usage
Demonstrates various capabilities of the multi-chain blockchain adapters
"""

import asyncio
import logging
from decimal import Decimal

# Import blockchain adapters
from adapters.blockchain import (
    create_adapter, connect_chain, create_wallet, blockchain_manager,
    SupportedChain, NetworkType, WalletType,
    get_multi_chain_balances, execute_cross_chain_swap
)

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


async def example_basic_operations():
    """Demonstrate basic blockchain operations"""
    print("\n" + "="*50)
    print("BASIC BLOCKCHAIN OPERATIONS")
    print("="*50)
    
    # 1. Create Ethereum wallet
    print("\n1. Creating Ethereum wallet...")
    eth_wallet = await create_wallet('ethereum', 'software')
    print(f"   Created wallet: {eth_wallet.address}")
    print(f"   Public key: {eth_wallet.public_key}")
    
    # 2. Connect to Solana
    print("\n2. Connecting to Solana...")
    await connect_chain('solana', 'devnet')
    print("   Connected to Solana Devnet")
    
    # 3. Create Solana wallet
    print("\n3. Creating Solana wallet...")
    sol_wallet = await create_wallet('solana', 'software')
    print(f"   Created wallet: {sol_wallet.address}")
    
    # 4. Check balances (will be 0 for new wallets)
    print("\n4. Checking balances...")
    try:
        eth_balance = await blockchain_manager.get_balance('ethereum', eth_wallet.address)
        print(f"   ETH balance: {eth_balance}")
    except Exception as e:
        print(f"   ETH balance check: {e}")
    
    try:
        sol_balance = await blockchain_manager.get_balance('solana', sol_wallet.address)
        print(f"   SOL balance: {sol_balance}")
    except Exception as e:
        print(f"   SOL balance check: {e}")


async def example_cross_chain_operations():
    """Demonstrate cross-chain operations"""
    print("\n" + "="*50)
    print("CROSS-CHAIN OPERATIONS")
    print("="*50)
    
    # 1. Create wallets on multiple chains
    print("\n1. Creating wallets on multiple chains...")
    wallets = {}
    
    for chain in ['ethereum', 'polygon', 'bsc']:
        try:
            wallet = await create_wallet(chain, 'software')
            wallets[chain] = wallet
            print(f"   {chain.title()}: {wallet.address}")
        except Exception as e:
            print(f"   {chain.title()}: Failed to create wallet - {e}")
    
    # 2. Connect to all chains
    print("\n2. Connecting to chains...")
    for chain in ['ethereum', 'polygon', 'bsc']:
        try:
            await connect_chain(chain, 'testnet')  # Using testnet to avoid real transactions
            print(f"   Connected to {chain}")
        except Exception as e:
            print(f"   Failed to connect to {chain}: {e}")
    
    # 3. Multi-chain balance check
    print("\n3. Checking balances across chains...")
    if wallets.get('ethereum'):
        balances = await get_multi_chain_balances(
            wallets['ethereum'].address,
            ['ethereum', 'polygon', 'bsc']
        )
        for chain, balance in balances.items():
            print(f"   {chain.title()}: {balance}")
    
    # 4. Cross-chain transfer (simulation)
    print("\n4. Cross-chain transfer simulation...")
    if wallets.get('ethereum'):
        try:
            # This would initiate a bridge transaction
            transfer_result = await execute_cross_chain_swap(
                'ethereum', 'polygon',
                wallets['ethereum'].address,
                '0x742d35Cc6634C0532925a3b8D4e9FAD0',  # Example address
                '1.0'
            )
            print(f"   Transfer initiated: {transfer_result}")
        except Exception as e:
            print(f"   Cross-chain transfer: {e}")


async def example_smart_contract_interactions():
    """Demonstrate smart contract interactions"""
    print("\n" + "="*50)
    print("SMART CONTRACT INTERACTIONS")
    print("="*50)
    
    try:
        # 1. Connect to Ethereum
        print("\n1. Connecting to Ethereum...")
        await connect_chain('ethereum', 'testnet')
        
        # 2. Create wallet
        print("\n2. Creating Ethereum wallet for contract interaction...")
        wallet = await create_wallet('ethereum', 'software')
        
        # 3. Smart contract operations (USDC token example)
        print("\n3. Demonstrating token interactions...")
        adapter = blockchain_manager.get_adapter('ethereum', 'testnet')
        
        # Common USDC token address on testnet
        usdc_address = "0x2058A9D7613eEE744279e3856Ef0eAda5FCbaA7e"  # Sepolia USDC
        
        try:
            # Get token balance
            token_balance = await adapter.get_token_balance(wallet.address, usdc_address)
            print(f"   USDC balance: {token_balance}")
            
            # Get token info
            symbol = await adapter.call_contract_method(usdc_address, "symbol", [])
            decimals = await adapter.call_contract_method(usdc_address, "decimals", [])
            print(f"   Token symbol: {symbol}")
            print(f"   Token decimals: {decimals}")
            
        except Exception as e:
            print(f"   Token interaction: {e}")
    
    except Exception as e:
        print(f"Smart contract example error: {e}")


async def example_transaction_monitoring():
    """Demonstrate transaction monitoring and status tracking"""
    print("\n" + "="*50)
    print("TRANSACTION MONITORING")
    print("="*50)
    
    try:
        # 1. Connect to chain
        await connect_chain('polygon', 'testnet')
        
        # 2. Create wallet
        wallet = await create_wallet('polygon', 'software')
        print(f"Created wallet: {wallet.address}")
        
        # 3. Monitor transaction status (simulation)
        print("\n3. Transaction monitoring simulation...")
        
        # Mock transaction hash for demonstration
        mock_tx_hash = "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef"
        
        try:
            tx_status = await blockchain_manager.get_transaction_status('polygon', mock_tx_hash)
            print(f"   Transaction status: {tx_status.status.value}")
            print(f"   From: {tx_status.from_address}")
            print(f"   To: {tx_status.to_address}")
            print(f"   Value: {tx_status.value}")
        except Exception as e:
            print(f"   Transaction status check: {e}")
    
    except Exception as e:
        print(f"Transaction monitoring error: {e}")


async def example_bridge_operations():
    """Demonstrate bridge protocol integrations"""
    print("\n" + "="*50)
    print("BRIDGE OPERATIONS")
    print("="*50)
    
    # 1. List supported bridge protocols
    print("\n1. Supported bridge protocols:")
    
    for chain in ['ethereum', 'solana', 'bitcoin', 'polygon']:
        try:
            protocols = blockchain_manager.get_supported_bridge_protocols(chain)
            print(f"   {chain.title()}: {', '.join(protocols)}")
        except Exception as e:
            print(f"   {chain.title()}: Error - {e}")
    
    # 2. Bridge operation simulation
    print("\n2. Bridge operation simulation...")
    
    try:
        await connect_chain('ethereum', 'testnet')
        wallet = await create_wallet('ethereum', 'software')
        
        # Initiate bridge transaction
        bridge_tx = await blockchain_manager.bridge_tokens(
            'ethereum',
            'polygon',
            wallet.address,
            '0x0000000000000000000000000000000000000000',  # Native token
            '0.1',
            '0x742d35Cc6634C0532925a3b8D4e9FAD0'
        )
        
        print(f"   Bridge transaction: {bridge_tx.tx_hash}")
        print(f"   Source chain: {bridge_tx.source_chain}")
        print(f"   Target chain: {bridge_tx.target_chain}")
        print(f"   Amount: {bridge_tx.amount}")
        print(f"   Status: {bridge_tx.status.value}")
    
    except Exception as e:
        print(f"   Bridge operation: {e}")


async def example_multi_chain_management():
    """Demonstrate multi-chain management features"""
    print("\n" + "="*50)
    print("MULTI-CHAIN MANAGEMENT")
    print("="*50)
    
    # 1. Network status check
    print("\n1. Network status across chains:")
    
    for chain in ['ethereum', 'solana', 'polygon', 'bsc']:
        try:
            status = await blockchain_manager.get_network_status(chain, 'testnet')
            print(f"   {chain.title()}:")
            print(f"     Connected: {status['connected']}")
            if status.get('block_height'):
                print(f"     Block height: {status['block_height']}")
            print(f"     Network type: {status['network_type']}")
        except Exception as e:
            print(f"   {chain.title()}: Error - {e}")
    
    # 2. List all wallets
    print("\n2. Wallet management:")
    
    for chain in ['ethereum', 'solana', 'polygon']:
        try:
            wallets = blockchain_manager.list_wallets(chain)
            print(f"   {chain.title()} wallets: {len(wallets)}")
            for wallet in wallets:
                print(f"     - {wallet.address} ({wallet.wallet_type.value})")
        except Exception as e:
            print(f"   {chain.title()} wallet listing: {e}")
    
    # 3. Health check
    print("\n3. System health check:")
    
    try:
        health = await blockchain_manager.health_check()
        for chain, status in health.items():
            print(f"   {chain.title()}: {status['status']}")
    except Exception as e:
        print(f"   Health check: {e}")


async def example_error_handling():
    """Demonstrate error handling and validation"""
    print("\n" + "="*50)
    print("ERROR HANDLING AND VALIDATION")
    print("="*50)
    
    # 1. Invalid address handling
    print("\n1. Address validation:")
    
    try:
        adapter = create_adapter('ethereum')
        invalid_address = "0x123"  # Invalid address
        is_valid = adapter.validate_address(invalid_address)
        print(f"   Address '{invalid_address}' is valid: {is_valid}")
    except Exception as e:
        print(f"   Validation error: {e}")
    
    # 2. Network connection errors
    print("\n2. Network connection handling:")
    
    try:
        # Try to connect with invalid RPC URL
        invalid_adapter = create_adapter('ethereum', network='mainnet', custom_rpc='invalid-url')
        await invalid_adapter.connect()
    except Exception as e:
        print(f"   Connection error handled: {type(e).__name__}")
    
    # 3. Transaction validation
    print("\n3. Transaction validation:")
    
    try:
        adapter = create_adapter('polygon')
        invalid_tx_data = {
            'to': '0x123',  # Invalid address
            'value': '-1'   # Negative value
        }
        is_valid = adapter.validate_transaction_data(invalid_tx_data)
        print(f"   Transaction data validation: {is_valid}")
    except Exception as e:
        print(f"   Transaction validation: {e}")


async def main():
    """Run all examples"""
    print("BLOCKCHAIN ADAPTERS - COMPREHENSIVE EXAMPLES")
    print("="*60)
    print("This demonstrates the capabilities of the multi-chain blockchain adapters")
    print("including Ethereum, Solana, Bitcoin, Polygon, and BSC integration.")
    
    try:
        # Run examples
        await example_basic_operations()
        await example_cross_chain_operations()
        await example_smart_contract_interactions()
        await example_transaction_monitoring()
        await example_bridge_operations()
        await example_multi_chain_management()
        await example_error_handling()
        
        print("\n" + "="*60)
        print("ALL EXAMPLES COMPLETED SUCCESSFULLY!")
        print("="*60)
        
    except Exception as e:
        logger.error(f"Example execution failed: {e}")
    
    finally:
        # Cleanup
        print("\n4. Cleaning up connections...")
        try:
            await blockchain_manager.close()
            print("   All connections closed successfully")
        except Exception as e:
            print(f"   Cleanup error: {e}")


if __name__ == "__main__":
    # Run the examples
    asyncio.run(main())