# Blockchain Network Integration Adapters

A comprehensive multi-chain blockchain integration library providing unified APIs for Ethereum, Solana, Bitcoin, Polygon, and Binance Smart Chain. Built with cross-chain support, real-time verification, and bridge protocol integration.

## 🚀 Features

- **Multi-Chain Support**: Ethereum, Solana, Bitcoin, Polygon, BSC
- **Unified API Interface**: Consistent interface across all blockchains
- **Cross-Chain Operations**: Bridge tokens and assets between networks
- **Real-Time Verification**: Subscribe to blocks and transactions
- **Multiple Wallet Types**: Software, hardware, custodial, multisig support
- **Smart Contract Integration**: Read and write operations for contracts
- **Bridge Protocol Support**: Integration with major bridge protocols
- **Comprehensive Error Handling**: Robust error handling and validation

## 📦 Installation

```bash
# Clone the repository
git clone <repository-url>
cd adapters/blockchain

# Install dependencies
pip install -r requirements.txt
```

## 🏗️ Architecture

The adapter system consists of:

- **Base Adapter Interface**: Common interface for all blockchain adapters
- **Blockchain Adapters**: Specific implementations for each blockchain
- **Blockchain Manager**: Unified interface for managing multiple chains
- **Cross-Chain Bridge**: Support for inter-blockchain operations

### Supported Blockchains

| Blockchain | Native Token | Contract Support | Block Time | Explorer |
|------------|--------------|------------------|------------|----------|
| Ethereum   | ETH          | ✅ Smart Contracts | ~12s    | Etherscan |
| Solana     | SOL          | ✅ Programs      | ~0.4s   | Solana Explorer |
| Bitcoin    | BTC          | ❌ (Layer 2 only) | ~10m   | Blockstream |
| Polygon    | MATIC        | ✅ Smart Contracts | ~2.1s  | Polygonscan |
| BSC        | BNB          | ✅ Smart Contracts | ~3s    | BscScan |

## 🔧 Basic Usage

### 1. Create Wallets

```python
from adapters.blockchain import create_wallet, blockchain_manager

# Create wallets on multiple chains
wallets = await blockchain_manager.create_wallet('ethereum', 'software')
sol_wallet = await blockchain_manager.create_wallet('solana', 'software')
btc_wallet = await blockchain_manager.create_wallet('bitcoin', 'hardware')
```

### 2. Get Balances

```python
from adapters.blockchain import get_multi_chain_balances

# Check balances across multiple chains
balances = await get_multi_chain_balances(
    wallet_address,
    ['ethereum', 'polygon', 'bsc']
)
print(f"ETH: {balances['ethereum']}")
print(f"MATIC: {balances['polygon']}")
print(f"BNB: {balances['bsc']}")
```

### 3. Send Transactions

```python
# Send ETH transaction
tx = await blockchain_manager.send_transaction(
    'ethereum',
    sender_wallet.address,
    recipient_address,
    '1.5',  # 1.5 ETH
    data=None
)

# Check transaction status
status = await blockchain_manager.get_transaction_status('ethereum', tx.tx_hash)
print(f"Status: {status.status.value}")
```

### 4. Smart Contract Interactions

```python
# Read from contract
adapter = blockchain_manager.get_adapter('ethereum')
balance = await adapter.call_contract_method(
    contract_address='0xTokenContract...',
    method_name='balanceOf',
    params=[wallet_address]
)

# Write to contract
tx = await adapter.send_contract_transaction(
    contract_address='0xTokenContract...',
    method_name='transfer',
    params=[recipient_address, '1000000000000000000'],  # 1 token
    wallet=sender_wallet
)
```

### 5. Cross-Chain Operations

```python
# Bridge tokens between chains
result = await execute_cross_chain_swap(
    source_chain='ethereum',
    target_chain='polygon',
    source_wallet=sender_wallet.address,
    target_address=recipient_address,
    amount='0.1'
)

# Bridge tokens using specific protocol
from adapters.blockchain import blockchain_manager
bridge_tx = await blockchain_manager.bridge_tokens(
    'ethereum',
    'polygon',
    wallet_address,
    token_address,
    '100',
    target_address
)
```

## 🔌 Advanced Usage

### Custom RPC Configuration

```python
from adapters.blockchain import blockchain_manager, NetworkType

# Connect with custom RPC endpoint
await blockchain_manager.connect_chain(
    'ethereum',
    NetworkType.MAINNET,
    custom_rpc_url='https://your-custom-rpc.example.com'
)
```

### Wallet Import and Connection

```python
# Import wallet from private key
imported_wallet = await blockchain_manager.import_wallet(
    'ethereum',
    '0xYourPrivateKey',
    'software'
)

# Connect hardware wallet
hardware_wallet = await blockchain_manager.connect_wallet(
    'ethereum',
    'hardware',
    address='0xYourHardwareWalletAddress',
    connector='ledger'
)
```

### Real-Time Subscriptions

```python
# Subscribe to address transactions
subscription_id = await adapter.subscribe_to_address_transactions(
    wallet_address,
    callback=lambda tx: print(f"New transaction: {tx.tx_hash}")
)

# Subscribe to new blocks
subscription_id = await adapter.subscribe_to_new_blocks(
    callback=lambda block: print(f"New block: {block.number}")
)
```

### Batch Operations

```python
# Execute multiple operations
operations = [
    {"type": "transaction", "chain": "ethereum", "wallet_address": "0x...", "to_address": "0x...", "value": "1.0"},
    {"type": "balance", "chain": "polygon", "address": "0x..."},
    {"type": "transaction", "chain": "bsc", "wallet_address": "0x...", "to_address": "0x...", "value": "0.5"}
]

results = await blockchain_manager.batch_operations(operations)
```

## 🌉 Bridge Protocols

### Supported Bridges

- **Ethereum**: Canonical Bridge, Hop Bridge, Polygon Bridge, Synapse
- **Solana**: Wormhole, Allbridge, Celer Bridge, Marinade
- **Bitcoin**: Lightning Network, Rootstock, Liquid Network
- **Polygon**: PoS Bridge, Plasma Bridge, Multichain
- **BSC**: AnySwap, Multichain, Synapse, Celer Bridge

### Bridge Usage

```python
# Get supported protocols for a chain
protocols = blockchain_manager.get_supported_bridge_protocols('ethereum')
print(f"Supported bridges: {protocols}")

# Check bridge status
status = await blockchain_manager.get_bridge_status(bridge_transaction)
print(f"Bridge status: {status.status.value}")
```

## 🛡️ Security Features

### Address Validation

```python
adapter = blockchain_manager.get_adapter('ethereum')
is_valid = adapter.validate_address('0x123...')
print(f"Valid address: {is_valid}")
```

### Transaction Fee Estimation

```python
# Estimate transaction fees
fee = adapter.estimate_transaction_fee({
    'to': recipient_address,
    'value': '1.0',
    'gas': 21000
})
print(f"Estimated fee: {fee} ETH")
```

### Private Key Security

- **No storage**: Private keys are never stored permanently
- **Memory only**: Keys are kept in memory during operations
- **Hardware support**: Integration with hardware wallets
- **Secure imports**: Validation and encryption of imported keys

## 🔍 Error Handling

### Exception Types

```python
from adapters.blockchain import (
    BlockchainAdapterError,
    ConnectionError,
    TransactionError,
    WalletError
)

try:
    tx = await blockchain_manager.send_transaction(...)
except TransactionError as e:
    print(f"Transaction failed: {e}")
except ConnectionError as e:
    print(f"Network connection error: {e}")
except WalletError as e:
    print(f"Wallet operation error: {e}")
```

### Validation

```python
# Validate transaction data
is_valid = adapter.validate_transaction_data({
    'to': recipient_address,
    'value': '1.0'
})

if not is_valid:
    print("Invalid transaction data")
```

## 📊 Monitoring and Health Checks

### Network Status

```python
# Check network status
status = await blockchain_manager.get_network_status('ethereum')
print(f"Connected: {status['connected']}")
print(f"Block height: {status['block_height']}")
```

### Health Check

```python
# System-wide health check
health = await blockchain_manager.health_check()
for chain, status in health.items():
    print(f"{chain}: {status['status']}")
```

## 🧪 Examples

Run the comprehensive examples:

```bash
python examples.py
```

This includes:
- Basic blockchain operations
- Cross-chain transfers
- Smart contract interactions
- Transaction monitoring
- Bridge operations
- Error handling

## 📋 API Reference

### Base Adapter Methods

```python
# Connection
await adapter.connect() -> bool
await adapter.disconnect() -> bool
adapter.is_connected() -> bool

# Balances
await adapter.get_balance(address) -> str
await adapter.get_token_balance(address, token_address) -> str

# Transactions
await adapter.send_transaction(wallet, to, value, data) -> Transaction
await adapter.get_transaction_status(tx_hash) -> Transaction
await adapter.get_transaction_receipt(tx_hash) -> dict

# Wallets
await adapter.create_wallet(wallet_type) -> Wallet
await adapter.import_wallet(private_key, wallet_type) -> Wallet
await adapter.connect_wallet(wallet_type, **kwargs) -> Wallet

# Contracts
await adapter.call_contract_method(address, method, params) -> Any
await adapter.send_contract_transaction(address, method, params, wallet) -> Transaction

# Real-time
await adapter.subscribe_to_address_transactions(address, callback) -> str
await adapter.subscribe_to_new_blocks(callback) -> str

# Cross-chain
await adapter.bridge_tokens(wallet, target_chain, token_address, amount, target_address) -> BridgeTransaction
adapter.get_supported_bridge_protocols() -> List[str]
```

### Blockchain Manager Methods

```python
# Management
manager.get_adapter(chain, network_type, custom_rpc) -> BaseAdapter
await manager.connect_chain(chain, network_type, custom_rpc) -> bool
await manager.disconnect_chain(chain, network_type) -> bool
await manager.disconnect_all() -> bool

# Wallets
await manager.create_wallet(chain, wallet_type, network_type) -> Wallet
await manager.import_wallet(chain, private_key, wallet_type, network_type) -> Wallet
await manager.connect_wallet(chain, wallet_type, network_type, **kwargs) -> Wallet

# Operations
await manager.get_balance(chain, address, network_type) -> str
await manager.send_transaction(chain, wallet_address, to_address, value, data, network_type) -> Transaction
await manager.get_transaction_status(chain, tx_hash, network_type) -> Transaction

# Cross-chain
await manager.bridge_tokens(source_chain, target_chain, wallet_address, token_address, amount, target_address) -> BridgeTransaction
await manager.cross_chain_transfer(source_chain, target_chain, source_wallet, target_address, amount) -> dict

# Batch operations
await manager.batch_operations(operations) -> List[Any]
await manager.compare_balances(address, chains) -> Dict[str, str]
```

## 🏗️ Development

### Adding New Blockchains

1. Create new adapter class inheriting from `BaseBlockchainAdapter`
2. Implement all abstract methods
3. Add to `BlockchainManager` supported chains
4. Update documentation and examples

### Testing

```bash
# Run tests
pytest tests/

# Run with coverage
pytest --cov=adapters.blockchain tests/
```

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## 📞 Support

For support and questions:
- Create an issue on GitHub
- Check the examples in `examples.py`
- Review the API documentation

## 🔄 Changelog

### v1.0.0
- Initial release
- Support for Ethereum, Solana, Bitcoin, Polygon, BSC
- Cross-chain bridge integration
- Real-time monitoring
- Multiple wallet types
- Smart contract interactions

---

**Built with ❤️ for the decentralized future**