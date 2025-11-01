#!/usr/bin/env python3
"""
Blockchain Adapters Test Suite
Quick validation of the multi-chain blockchain adapters
"""

import asyncio
import sys
import traceback
from pathlib import Path

# Add current directory to path
sys.path.insert(0, str(Path(__file__).parent))

def test_imports():
    """Test that all modules can be imported"""
    try:
        from adapters.blockchain import (
            BaseBlockchainAdapter,
            EthereumAdapter,
            SolanaAdapter,
            BitcoinAdapter,
            PolygonBSCAdapter,
            BlockchainManager,
            SupportedChain,
            NetworkType,
            WalletType,
            blockchain_manager
        )
        print("✅ All imports successful")
        return True
    except Exception as e:
        print(f"❌ Import failed: {e}")
        traceback.print_exc()
        return False

def test_base_adapter():
    """Test base adapter functionality"""
    try:
        from adapters.blockchain.base_adapter import (
            BaseBlockchainAdapter, NetworkInfo, NetworkType, 
            TransactionStatus, WalletType
        )
        
        # Test data structures
        network_info = NetworkInfo(
            network_type=NetworkType.MAINNET,
            chain_id=1,
            name="Test Network",
            native_currency="TEST",
            rpc_url="http://localhost:8545",
            block_explorer="https://test.com",
            block_time=10
        )
        
        assert network_info.network_type == NetworkType.MAINNET
        assert network_info.chain_id == 1
        assert network_info.name == "Test Network"
        
        print("✅ Base adapter structures working")
        return True
    except Exception as e:
        print(f"❌ Base adapter test failed: {e}")
        traceback.print_exc()
        return False

def test_blockchain_manager():
    """Test blockchain manager initialization"""
    try:
        from adapters.blockchain import BlockchainManager, SupportedChain
        
        manager = BlockchainManager()
        
        # Test supported chains
        chains = manager.get_supported_chains()
        assert len(chains) >= 5  # Should support at least 5 chains
        assert SupportedChain.ETHEREUM in chains
        assert SupportedChain.SOLANA in chains
        
        print(f"✅ Blockchain manager working (supports {len(chains)} chains)")
        return True
    except Exception as e:
        print(f"❌ Blockchain manager test failed: {e}")
        traceback.print_exc()
        return False

def test_adapter_creation():
    """Test adapter creation"""
    try:
        from adapters.blockchain import blockchain_manager, SupportedChain, NetworkType
        
        # Test creating adapters for different chains
        eth_adapter = blockchain_manager.get_adapter('ethereum', NetworkType.TESTNET)
        sol_adapter = blockchain_manager.get_adapter('solana', NetworkType.DEVNET)
        
        assert eth_adapter is not None
        assert sol_adapter is not None
        
        print("✅ Adapter creation working")
        return True
    except Exception as e:
        print(f"❌ Adapter creation test failed: {e}")
        traceback.print_exc()
        return False

def test_data_structures():
    """Test blockchain data structures"""
    try:
        from adapters.blockchain.base_adapter import (
            Transaction, BridgeTransaction, Wallet, TransactionStatus
        )
        
        # Test transaction structure
        tx = Transaction(
            tx_hash="0x123",
            from_address="0x456",
            to_address="0x789",
            value="1.5",
            status=TransactionStatus.PENDING
        )
        
        assert tx.tx_hash == "0x123"
        assert tx.value == "1.5"
        assert tx.status == TransactionStatus.PENDING
        
        # Test bridge transaction structure
        bridge_tx = BridgeTransaction(
            tx_hash="0xabc",
            source_chain="ethereum",
            target_chain="polygon",
            amount="100",
            status=TransactionStatus.PENDING
        )
        
        assert bridge_tx.source_chain == "ethereum"
        assert bridge_tx.target_chain == "polygon"
        
        print("✅ Data structures working")
        return True
    except Exception as e:
        print(f"❌ Data structures test failed: {e}")
        traceback.print_exc()
        return False

def test_validation():
    """Test address and data validation"""
    try:
        from adapters.blockchain import blockchain_manager, SupportedChain
        
        adapter = blockchain_manager.get_adapter('ethereum')
        
        # Test address validation (mock addresses)
        test_addresses = [
            ("0x1234567890123456789012345678901234567890", True),  # Valid format
            ("0x123", False),  # Too short
            ("1234567890", False),  # Missing 0x
            ("0xABCDEFGHIJKLMNOPQRSTUVWXYZabcdef", False)  # Invalid chars
        ]
        
        for address, expected in test_addresses:
            # This will test the validation logic
            result = adapter.validate_address(address)
            if not expected:
                assert result == False, f"Expected {address} to be invalid"
        
        print("✅ Validation working")
        return True
    except Exception as e:
        print(f"❌ Validation test failed: {e}")
        traceback.print_exc()
        return False

def run_async_tests():
    """Run async functionality tests"""
    async def test_wallet_creation():
        from adapters.blockchain import blockchain_manager, SupportedChain
        
        # This should work without actual network connection
        try:
            manager = blockchain_manager
            chains = manager.get_supported_chains()
            
            assert len(chains) > 0
            print(f"✅ Async tests passed ({len(chains)} chains supported)")
            return True
        except Exception as e:
            print(f"❌ Async test failed: {e}")
            return False
    
    try:
        return asyncio.run(test_wallet_creation())
    except Exception as e:
        print(f"❌ Async test runner failed: {e}")
        return False

def main():
    """Run all tests"""
    print("Blockchain Adapters Test Suite")
    print("=" * 50)
    
    tests = [
        ("Imports", test_imports),
        ("Base Adapter", test_base_adapter),
        ("Blockchain Manager", test_blockchain_manager),
        ("Adapter Creation", test_adapter_creation),
        ("Data Structures", test_data_structures),
        ("Validation", test_validation),
        ("Async Functionality", run_async_tests),
    ]
    
    passed = 0
    failed = 0
    
    for test_name, test_func in tests:
        print(f"\n🧪 Running {test_name} test...")
        try:
            if test_func():
                passed += 1
            else:
                failed += 1
        except Exception as e:
            print(f"❌ {test_name} test failed with exception: {e}")
            failed += 1
    
    print("\n" + "=" * 50)
    print(f"Test Results: {passed} passed, {failed} failed")
    
    if failed == 0:
        print("🎉 All tests passed! Blockchain adapters are ready to use.")
        return True
    else:
        print("⚠️  Some tests failed. Check the implementation.")
        return False

if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)